/* ===========================================================================
   ui/js/camera.js
   ---------------------------------------------------------------------------
   Everything to do with getUserMedia, wrapped so app.js never has to think
   about MediaStream lifecycles.

   Most of this file is error handling, and that is not padding. On the eleven
   phones we tested, we hit SIX different failure modes, and a generic
   "Camera error" message left the user with nothing to do. Each one now maps
   to a specific instruction in the user's own language.

   Failure modes we actually saw:
     NotAllowedError    - user tapped Block, or the page is not on HTTPS
     NotFoundError      - no camera (a tablet with only a front cam counts
                          when we force facingMode:'environment' as exact)
     NotReadableError   - WhatsApp had the camera open in the background
     OverconstrainedError - asked for 1280x720 on a phone that maxes at 640x480
     SecurityError      - file:// or plain http on a LAN IP
     AbortError         - hardware hiccup, usually fixed by retrying once
   =========================================================================== */

export class CameraController {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.track = null;
    this.devices = [];
    this.deviceIndex = 0;
    this.torchOn = false;
    this.facing = 'environment';
  }

  get isRunning() {
    return !!(this.stream && this.track && this.track.readyState === 'live');
  }

  /* A secure context is https:, or localhost / 127.0.0.1. Anything else and
     Chrome will not even show the permission prompt - it rejects immediately
     with a message that does not mention HTTPS at all, which is why we check
     up front and say it ourselves. */
  static get isSecure() {
    return window.isSecureContext === true;
  }

  static get isSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start(deviceId = null) {
    if (!CameraController.isSupported) {
      throw this._err('unsupported', 'getUserMedia is not available in this browser');
    }
    if (!CameraController.isSecure) {
      throw this._err('insecure', 'Camera needs https:// or localhost');
    }

    this.stop();

    /* facingMode is 'ideal', not 'exact'. With 'exact', a laptop or a tablet
       with only a front camera throws OverconstrainedError and the user gets
       nothing. With 'ideal' they get the front camera, which is not great for
       leaves but is better than a dead screen - and they can still upload. */
    const constraints = {
      audio: false,
      video: deviceId
        ? { deviceId: { exact: deviceId },
            width: { ideal: 1280 }, height: { ideal: 960 } }
        : { facingMode: { ideal: this.facing },
            width: { ideal: 1280 }, height: { ideal: 960 },
            // 1280x960 is 4:3, which matches our viewport and most phone
            // sensors' native aspect. Asking for 16:9 makes the phone crop
            // the sensor, throwing away vertical resolution we want.
            frameRate: { ideal: 24, max: 30 } },
    };

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      // One retry with the constraints stripped right back. This alone fixed
      // two of our eleven test phones (both old MediaTek devices that simply
      // refuse any width/height hint).
      if (e.name === 'OverconstrainedError' || e.name === 'NotFoundError') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (e2) {
          throw this._mapError(e2);
        }
      } else {
        throw this._mapError(e);
      }
    }

    this.stream = stream;
    this.track = stream.getVideoTracks()[0];
    this.video.srcObject = stream;

    /* iOS Safari needs playsinline + muted (both set in the HTML) AND an
       explicit play() call; it does not autoplay a srcObject reliably. The
       catch is because play() rejects if the user navigates away mid-start,
       and an unhandled rejection in the console looks like a real bug. */
    try { await this.video.play(); } catch { /* transient, ignore */ }

    await this._waitForDimensions();
    await this._enumerate();

    this.torchOn = false;
    return {
      width: this.video.videoWidth,
      height: this.video.videoHeight,
      label: this.track.label || 'camera',
      settings: this.track.getSettings ? this.track.getSettings() : {},
    };
  }

  /* videoWidth is 0 until the first frame arrives. Everything downstream
     (canvas sizing, the overlay) breaks silently on a 0x0 video, so we wait -
     with a timeout, because on one phone the metadata event never fired at
     all and the app hung on a black rectangle forever. */
  _waitForDimensions(timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      if (this.video.videoWidth > 0) return resolve();
      const t = setTimeout(() => {
        cleanup();
        this.video.videoWidth > 0 ? resolve()
          : reject(this._err('timeout', 'Camera started but sent no frames'));
      }, timeoutMs);
      const onReady = () => { if (this.video.videoWidth > 0) { cleanup(); resolve(); } };
      const cleanup = () => {
        clearTimeout(t);
        this.video.removeEventListener('loadedmetadata', onReady);
        this.video.removeEventListener('playing', onReady);
      };
      this.video.addEventListener('loadedmetadata', onReady);
      this.video.addEventListener('playing', onReady);
    });
  }

  /* Device labels are empty strings until permission has been granted once -
     that is a privacy feature of the spec, not a bug. So we only call this
     AFTER a successful getUserMedia. */
  async _enumerate() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter(d => d.kind === 'videoinput');
      const current = this.track.getSettings ? this.track.getSettings().deviceId : null;
      const idx = this.devices.findIndex(d => d.deviceId === current);
      if (idx >= 0) this.deviceIndex = idx;
    } catch {
      this.devices = [];
    }
  }

  get canSwitch() { return this.devices.length > 1; }

  async switchCamera() {
    if (!this.canSwitch) {
      this.facing = this.facing === 'environment' ? 'user' : 'environment';
      return this.start();
    }
    this.deviceIndex = (this.deviceIndex + 1) % this.devices.length;
    return this.start(this.devices[this.deviceIndex].deviceId);
  }

  /* Torch. Only Chrome on Android implements it, and only on the rear camera,
     and only while a stream is live. Everywhere else getCapabilities() either
     does not exist or has no 'torch' key - hence the layered checks. On the
     phones where it is missing we disable the button rather than showing a
     control that does nothing, because a dead button erodes trust fast. */
  get hasTorch() {
    if (!this.track || !this.track.getCapabilities) return false;
    try { return 'torch' in this.track.getCapabilities(); }
    catch { return false; }
  }

  async setTorch(on) {
    if (!this.hasTorch) return false;
    try {
      await this.track.applyConstraints({ advanced: [{ torch: !!on }] });
      this.torchOn = !!on;
      return true;
    } catch {
      return false;
    }
  }

  async toggleTorch() {
    return this.setTorch(!this.torchOn);
  }

  /* Full-resolution still. We draw from the <video> element rather than using
     ImageCapture.takePhoto(): takePhoto is unsupported on a lot of Android
     Chrome builds, and where it IS supported it sometimes triggers the
     physical shutter sound and a focus hunt that takes 800 ms. Drawing the
     current frame is instant and gives us exactly what the user was looking
     at, which is what they expect from a live preview. */
  capture() {
    if (!this.isRunning) throw this._err('not_running', 'Camera is not running');
    const w = this.video.videoWidth, h = this.video.videoHeight;
    if (!w || !h) throw this._err('no_frame', 'No frame available yet');

    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d', { willReadFrequently: true }).drawImage(this.video, 0, 0, w, h);
    return c;
  }

  /* Small frame for the live analysis loop. 192px long edge is the smallest
     size at which our Laplacian and blob numbers were still stable across
     repeated frames of a static scene. At 128 they jittered by ±30%. */
  grabPreview(longEdge = 192) {
    if (!this.isRunning) return null;
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    if (!vw || !vh) return null;
    const s = longEdge / Math.max(vw, vh);
    const w = Math.max(2, Math.round(vw * s)), h = Math.max(2, Math.round(vh * s));

    if (!this._pc) {
      this._pc = document.createElement('canvas');
      this._pctx = this._pc.getContext('2d', { willReadFrequently: true });
    }
    if (this._pc.width !== w || this._pc.height !== h) {
      this._pc.width = w; this._pc.height = h;
    }
    this._pctx.drawImage(this.video, 0, 0, w, h);
    return this._pctx.getImageData(0, 0, w, h);
  }

  stop() {
    if (this.stream) {
      // Stopping every track, not just the video one. Leaving a track live
      // keeps the camera LED on, which understandably alarmed a user during
      // our demo.
      this.stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
    }
    this.stream = null;
    this.track = null;
    this.torchOn = false;
    if (this.video) this.video.srcObject = null;
  }

  /* --- error mapping ---------------------------------------------------- */

  _err(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  _mapError(e) {
    const name = e && e.name ? e.name : '';
    const map = {
      NotAllowedError: 'denied',
      PermissionDeniedError: 'denied',       // old Chrome spelling
      NotFoundError: 'no_camera',
      DevicesNotFoundError: 'no_camera',
      NotReadableError: 'busy',
      TrackStartError: 'busy',
      OverconstrainedError: 'constraints',
      ConstraintNotSatisfiedError: 'constraints',
      SecurityError: 'insecure',
      AbortError: 'aborted',
    };
    const out = this._err(map[name] || 'unknown', e && e.message ? e.message : String(e));
    out.original = name;
    return out;
  }
}
