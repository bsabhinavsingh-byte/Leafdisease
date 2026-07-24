/* ===========================================================================
   ui/js/store.js
   ---------------------------------------------------------------------------
   Local persistence: saved scans + the offline sync queue.

   Storage choice: localStorage, not IndexedDB. IndexedDB is the technically
   correct answer and we started there, but:
     - it is asynchronous, which spread promises through code that did not
       otherwise need them, for a feature that stores 30 small records
     - one of our test phones (Android 8, Chrome 79) had IndexedDB disabled by
       a battery-saver ROM and the whole history feature just vanished
     - localStorage is synchronous, universally available, and 5 MB is plenty
       once thumbnails are capped
   The tradeoff is the 5 MB quota, which is exactly why MAX_RECORDS exists and
   why thumbnails are 96px JPEGs at quality 0.55 (~3 KB each).

   Everything is wrapped in try/catch because localStorage THROWS in Chrome's
   Incognito on some Android builds, and an uncaught exception here would take
   down the whole app over a nice-to-have feature.
   =========================================================================== */

const KEY_HISTORY = 'kn.history.v1';
const KEY_QUEUE   = 'kn.queue.v1';
const MAX_RECORDS = 30;
const THUMB_PX    = 96;

/* ---------------------------------------------------------------- helpers */

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const val = JSON.parse(raw);
    return Array.isArray(val) ? val : fallback;
  } catch {
    return fallback;                    // corrupt or blocked - start clean
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    // QuotaExceededError. Drop the oldest half and retry once - losing old
    // scans is far better than the Save button silently doing nothing.
    if (Array.isArray(value) && value.length > 2) {
      try {
        const half = value.slice(0, Math.floor(value.length / 2));
        localStorage.setItem(key, JSON.stringify(half));
        return true;
      } catch { /* fall through */ }
    }
    console.warn('[store] write failed:', e && e.name);
    return false;
  }
}

/** Small JPEG data URL from any canvas. Cheap enough to keep 30 of them. */
export function makeThumb(canvas, px = THUMB_PX) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const ctx = c.getContext('2d');
    // Centre-crop to a square so the history list is a tidy grid rather than
    // a ragged column of different aspect ratios.
    const s = Math.min(canvas.width, canvas.height);
    const sx = (canvas.width - s) >> 1, sy = (canvas.height - s) >> 1;
    ctx.drawImage(canvas, sx, sy, s, s, 0, 0, px, px);
    return c.toDataURL('image/jpeg', 0.55);
  } catch {
    return '';
  }
}

/* ---------------------------------------------------------------- history */

export function getHistory() {
  return readJSON(KEY_HISTORY, []);
}

/**
 * @param {object} rec {diseaseId, name, crop, confidence, ms, backend, thumb, features}
 */
export function saveScan(rec) {
  const list = getHistory();
  list.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    synced: false,
    ...rec,
  });
  // Newest first, capped. Slicing rather than shifting because a corrupted
  // longer array (from an older app version) should also get trimmed.
  const trimmed = list.slice(0, MAX_RECORDS);
  writeJSON(KEY_HISTORY, trimmed);
  return trimmed[0];
}

export function clearHistory() {
  try { localStorage.removeItem(KEY_HISTORY); } catch {}
  try { localStorage.removeItem(KEY_QUEUE); } catch {}
}

/* ------------------------------------------------------------- sync queue */
/* Nothing is uploaded in this build - there is no server, and by design there
   does not need to be one. The queue exists because the district agriculture
   office asked whether they could get anonymous counts of "what disease was
   detected where" to spot an outbreak early, and we said yes but only with
   the user's consent and only the disease id + a coarse district code, never
   the photo. This is the plumbing for that, unwired, with the consent gate
   still to be built. It is honest about being incomplete.               */

export function getQueue() { return readJSON(KEY_QUEUE, []); }

export function queueForSync(rec) {
  const q = getQueue();
  q.push({
    diseaseId: rec.diseaseId,
    confidence: Math.round(rec.confidence * 100),
    at: rec.at || Date.now(),
    // deliberately NO image, NO GPS, NO device id
  });
  writeJSON(KEY_QUEUE, q.slice(-100));
  return q.length;
}

export function queueSize() { return getQueue().length; }

export function clearQueue() {
  try { localStorage.removeItem(KEY_QUEUE); } catch {}
}

/* ---------------------------------------------------------------- format */

/** "2 min ago" / "3 दिन पहले" style relative time, without a date library. */
export function timeAgo(ts, lang = 'en') {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  const units = lang === 'hi'
    ? [[60, 'सेकंड'], [3600, 'मिनट'], [86400, 'घंटे'], [Infinity, 'दिन']]
    : [[60, 'sec'], [3600, 'min'], [86400, 'hr'], [Infinity, 'day']];
  const divs = [1, 60, 3600, 86400];
  for (let i = 0; i < units.length; i++) {
    if (s < units[i][0]) {
      const n = Math.floor(s / divs[i]) || (i === 0 ? Math.floor(s) : 1);
      return lang === 'hi' ? `${n} ${units[i][1]} पहले` : `${n} ${units[i][1]} ago`;
    }
  }
  return '';
}
