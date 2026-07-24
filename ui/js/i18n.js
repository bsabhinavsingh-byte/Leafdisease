/* ===========================================================================
   ui/js/i18n.js
   ---------------------------------------------------------------------------
   Two languages, one toggle, no library.

   Translation notes (we did these with our Hindi teacher's help, not Google
   Translate, and it mattered):
     - "Scan" stayed as "स्कैन" because everyone in the village already says
       "scan" for anything a phone does to a photo. Translating it to
       "अवलोकन" made it LESS clear, which we only found out by asking.
     - The coaching messages are imperative and short. "रोशनी कम है" not
       "प्रकाश की मात्रा अपर्याप्त है". People do not read formal Hindi at
       speed while standing in a field.
     - We put the crop and disease names in the disease DB, not here, because
       they belong with the rest of that record.

   The strings marked (placeholder) below are where Marathi / Punjabi /
   Bhojpuri would slot in. Structure supports them today; we just do not speak
   them well enough to write them ourselves, and shipping a bad translation of
   a pesticide dose is dangerous.
   =========================================================================== */

export const LANGS = ['en', 'hi'];

const STRINGS = {
  en: {
    'app.name': 'KrishiNetra',
    'app.tag': 'crop doctor · works offline',

    'status.online': 'ONLINE',
    'status.offline': 'OFFLINE',
    'status.queued': 'queued',

    'cam.idle': 'Point the camera at one leaf',
    'cam.idleHint': 'Tap below to start. Nothing is uploaded — it all runs on this phone.',
    'cam.start': 'Start camera',
    'cam.starting': 'Starting camera…',

    'tele.sharp': 'sharp',
    'tele.light': 'light',
    'tele.leaf': 'leaf',
    'tele.loop': 'loop',

    'crop.auto': 'Auto', 'crop.tomato': 'Tomato', 'crop.potato': 'Potato',
    'crop.rice': 'Rice', 'crop.wheat': 'Wheat', 'crop.maize': 'Maize', 'crop.cotton': 'Cotton',

    'ctl.upload': 'Gallery',
    'ctl.scan': 'SCAN',
    'ctl.flash': 'Flash',
    'ctl.flip': 'Flip',
    'ctl.guide': 'Guide box',
    'ctl.stop': 'Stop',

    'privacy': '🔒 Photos never leave this phone. No internet needed after the first load.',

    /* --- live coaching. These are the humanised error states. --- */
    'coach.ready': 'Looks good — press SCAN',
    'coach.soft': 'A little soft — hold steady for a second',
    'coach.blurry': 'Too blurry — hold still, come 20 cm closer',
    'coach.too_dark': 'Lighting too dim — turn on the flash',
    'coach.overexposed': 'Too much glare — stand so your shadow falls on the leaf',
    'coach.no_leaf': 'No leaf found — fill the box with one leaf',
    'coach.closer': 'Come closer — fill the white box with the leaf',
    'coach.working': 'Reading the leaf…',

    /* --- camera errors, one per failure mode --- */
    'err.denied': 'Camera permission was refused. Open the 🔒 icon next to the address bar → Permissions → allow Camera, then tap Start again.',
    'err.no_camera': 'No camera found on this device. You can still upload a photo from the gallery.',
    'err.busy': 'Another app is using the camera. Close WhatsApp or the Camera app, then try again.',
    'err.insecure': 'The camera only works over https:// or localhost. Run: python serve.py --https',
    'err.unsupported': 'This browser cannot open the camera. Try Chrome, or use Gallery upload.',
    'err.constraints': 'This camera does not support the requested settings. Trying a simpler mode…',
    'err.aborted': 'The camera stopped unexpectedly. Tap Start to try again.',
    'err.timeout': 'The camera opened but sent no picture. Tap Start to try again.',
    'err.unknown': 'Could not open the camera. Tap Start to try again, or use Gallery upload.',
    'err.readfile': 'Could not read that image file. Try a different photo.',
    'err.toobig': 'That image is very large and could not be opened on this phone.',

    /* --- results --- */
    'res.confidence': 'Confidence',
    'res.alts': 'Other possibilities the model considered',
    'res.again': 'Scan again',
    'res.save': 'Save',
    'res.saved': 'Saved to this phone',
    'res.unsureT': 'Not confident about this one.',
    'res.unsureB': 'Take a closer photo of a single leaf, or show it to your KVK officer.',
    'res.why': 'What the app measured:',

    'sev.0': 'No action needed',
    'sev.1': 'Mild',
    'sev.2': 'Serious',
    'sev.3': 'Act today',

    'tab.symptoms': 'Signs',
    'tab.organic': 'Low-cost',
    'tab.chemical': 'Spray',
    'tab.prevention': 'Next time',
    'tab.none': 'Nothing needed for this one.',

    'nav.scan': 'Scan',
    'nav.history': 'Saved',
    'nav.help': 'Help',

    'hist.title': 'Previous scans',
    'hist.empty': 'No scans yet. Every scan you take is saved here on the phone.',
    'hist.clear': 'Clear all saved scans',
    'hist.cleared': 'All saved scans deleted',
    'hist.confirm': 'Delete all saved scans from this phone?',

    'help.title': 'How to take a good photo',
    'help.s1t': 'One leaf, not the whole plant',
    'help.s1b': 'Hold the leaf flat. Fill the white box with it.',
    'help.s2t': 'Stand with your back to the sun',
    'help.s2b': 'Let your shadow fall on the leaf. Direct glare hides the spots.',
    'help.s3t': 'Come close — about 20 cm',
    'help.s3b': 'Wait for the SHARP number to go green before you press scan.',
    'help.s4t': 'Photograph the sick leaf, not a dead one',
    'help.s4b': 'A fully dried brown leaf tells us nothing. Pick one that is half-affected.',
    'guide.title': 'Confirm it yourself — 6 field tests',
    'guide.intro': 'The app suggests one answer. These no-equipment tests help you confirm it, or catch a look-alike — so you never spray the wrong thing.',
    'confirm.title': 'Confirm in the field',

    'help.aboutTitle': 'About this app',
    'help.about1': 'KrishiNetra recognises 12 leaf conditions across tomato, potato, rice, wheat, maize and cotton. It is an advisory tool, not a replacement for your Krishi Vigyan Kendra officer.',
    'help.about2': 'Always confirm chemical names and dosage with your local agriculture officer before spraying.',

    'toast.engineHeuristic': 'Running in HEURISTIC mode — no trained model file found. See README §3.',
    'toast.engineModel': 'Quantized CNN loaded and warmed up.',
  },

  hi: {
    'app.name': 'कृषि नेत्र',
    'app.tag': 'फ़सल डॉक्टर · बिना इंटरनेट',

    'status.online': 'ऑनलाइन',
    'status.offline': 'ऑफ़लाइन',
    'status.queued': 'बाक़ी',

    'cam.idle': 'कैमरा एक पत्ती पर रखें',
    'cam.idleHint': 'नीचे दबाकर शुरू करें। कोई तस्वीर कहीं नहीं भेजी जाती — सब कुछ इसी फ़ोन में होता है।',
    'cam.start': 'कैमरा चालू करें',
    'cam.starting': 'कैमरा चालू हो रहा है…',

    'tele.sharp': 'साफ़',
    'tele.light': 'रोशनी',
    'tele.leaf': 'पत्ती',
    'tele.loop': 'गति',

    'crop.auto': 'स्वतः', 'crop.tomato': 'टमाटर', 'crop.potato': 'आलू',
    'crop.rice': 'धान', 'crop.wheat': 'गेहूँ', 'crop.maize': 'मक्का', 'crop.cotton': 'कपास',

    'ctl.upload': 'गैलरी',
    'ctl.scan': 'स्कैन',
    'ctl.flash': 'फ़्लैश',
    'ctl.flip': 'बदलें',
    'ctl.guide': 'डिब्बा',
    'ctl.stop': 'बंद',

    'privacy': '🔒 तस्वीरें इसी फ़ोन में रहती हैं। पहली बार खुलने के बाद इंटरनेट की ज़रूरत नहीं।',

    'coach.ready': 'बढ़िया — स्कैन दबाएँ',
    'coach.soft': 'थोड़ा धुंधला — एक पल स्थिर रखें',
    'coach.blurry': 'बहुत धुंधला — फ़ोन स्थिर रखें, थोड़ा पास आएँ',
    'coach.too_dark': 'रोशनी बहुत कम है — फ़्लैश चालू करें',
    'coach.overexposed': 'बहुत तेज़ धूप — पत्ती पर अपनी छाया करें',
    'coach.no_leaf': 'पत्ती नहीं मिली — डिब्बे में एक पत्ती भरें',
    'coach.closer': 'और पास आएँ — डिब्बा पत्ती से भरें',
    'coach.working': 'पत्ती पढ़ी जा रही है…',

    'err.denied': 'कैमरे की अनुमति नहीं मिली। पते वाली पट्टी के 🔒 चिह्न पर दबाएँ → अनुमति → कैमरा चालू करें, फिर दोबारा शुरू करें।',
    'err.no_camera': 'इस फ़ोन में कैमरा नहीं मिला। आप गैलरी से तस्वीर चुन सकते हैं।',
    'err.busy': 'कोई दूसरा ऐप कैमरा चला रहा है। व्हाट्सएप या कैमरा ऐप बंद करके दोबारा कोशिश करें।',
    'err.insecure': 'कैमरा सिर्फ़ https:// या localhost पर चलता है। चलाएँ: python serve.py --https',
    'err.unsupported': 'यह ब्राउज़र कैमरा नहीं खोल सकता। क्रोम चलाएँ, या गैलरी से तस्वीर चुनें।',
    'err.constraints': 'यह कैमरा माँगी गई सेटिंग नहीं दे सकता। आसान सेटिंग से कोशिश जारी…',
    'err.aborted': 'कैमरा अचानक बंद हो गया। दोबारा शुरू करें।',
    'err.timeout': 'कैमरा खुला पर तस्वीर नहीं भेजी। दोबारा शुरू करें।',
    'err.unknown': 'कैमरा नहीं खुल सका। दोबारा कोशिश करें, या गैलरी से तस्वीर चुनें।',
    'err.readfile': 'यह तस्वीर पढ़ी नहीं जा सकी। कोई दूसरी तस्वीर चुनें।',
    'err.toobig': 'यह तस्वीर बहुत बड़ी है, इस फ़ोन में नहीं खुल पाई।',

    'res.confidence': 'भरोसा',
    'res.alts': 'और कौन-से रोग हो सकते थे',
    'res.again': 'दोबारा स्कैन',
    'res.save': 'सहेजें',
    'res.saved': 'फ़ोन में सहेज लिया',
    'res.unsureT': 'इस पर पूरा भरोसा नहीं है।',
    'res.unsureB': 'एक पत्ती की और पास से तस्वीर लें, या कृषि विज्ञान केंद्र के अधिकारी को दिखाएँ।',
    'res.why': 'ऐप ने यह मापा:',

    'sev.0': 'कुछ करने की ज़रूरत नहीं',
    'sev.1': 'हल्का',
    'sev.2': 'गंभीर',
    'sev.3': 'आज ही करें',

    'tab.symptoms': 'पहचान',
    'tab.organic': 'सस्ता उपाय',
    'tab.chemical': 'दवा',
    'tab.prevention': 'अगली बार',
    'tab.none': 'इसके लिए कुछ नहीं चाहिए।',

    'nav.scan': 'स्कैन',
    'nav.history': 'सहेजे',
    'nav.help': 'मदद',

    'hist.title': 'पिछले स्कैन',
    'hist.empty': 'अभी कोई स्कैन नहीं। हर स्कैन इसी फ़ोन में सहेजा जाता है।',
    'hist.clear': 'सभी सहेजे स्कैन मिटाएँ',
    'hist.cleared': 'सभी सहेजे स्कैन मिटा दिए गए',
    'hist.confirm': 'इस फ़ोन से सभी सहेजे स्कैन मिटा दें?',

    'help.title': 'अच्छी तस्वीर कैसे लें',
    'help.s1t': 'एक पत्ती, पूरा पौधा नहीं',
    'help.s1b': 'पत्ती सीधी पकड़ें। सफ़ेद डिब्बे को उससे भर दें।',
    'help.s2t': 'सूरज की तरफ़ पीठ करके खड़े हों',
    'help.s2b': 'आपकी छाया पत्ती पर पड़े। सीधी धूप में धब्बे छिप जाते हैं।',
    'help.s3t': 'पास आएँ — लगभग 20 सेंटीमीटर',
    'help.s3b': 'स्कैन दबाने से पहले "साफ़" वाला अंक हरा होने दें।',
    'help.s4t': 'बीमार पत्ती की तस्वीर लें, सूखी हुई की नहीं',
    'help.s4b': 'पूरी सूखी भूरी पत्ती से कुछ पता नहीं चलता। आधी ख़राब पत्ती चुनें।',
    'guide.title': 'खुद पुष्टि करें — 6 खेत जाँचें',
    'guide.intro': 'ऐप एक उत्तर सुझाता है। बिना किसी उपकरण की ये जाँचें उसकी पुष्टि करने या मिलते-जुलते रोग पकड़ने में मदद करती हैं — ताकि आप ग़लत दवा कभी न छिड़कें।',
    'confirm.title': 'खेत में पुष्टि करें',

    'help.aboutTitle': 'इस ऐप के बारे में',
    'help.about1': 'कृषि नेत्र टमाटर, आलू, धान, गेहूँ, मक्का और कपास की 12 पत्ती-अवस्थाएँ पहचानता है। यह सलाह देने वाला औज़ार है, कृषि विज्ञान केंद्र के अधिकारी का विकल्प नहीं।',
    'help.about2': 'छिड़काव से पहले दवा का नाम और मात्रा अपने कृषि अधिकारी से ज़रूर पक्की करें।',

    'toast.engineHeuristic': 'हूरिस्टिक मोड में चल रहा है — प्रशिक्षित मॉडल फ़ाइल नहीं मिली। README §3 देखें।',
    'toast.engineModel': 'क्वांटाइज़्ड CNN लोड हो गया।',
  },

  /* Placeholders. Copy the 'hi' block, translate, add the code to LANGS, and
     the toggle picks it up with no other change.
     mr: {...}   pa: {...}   bho: {...}                                     */
};

let current = 'en';

export function getLang() { return current; }

export function setLang(code) {
  if (!LANGS.includes(code)) code = 'en';
  current = code;
  document.documentElement.setAttribute('lang', code);
  document.documentElement.setAttribute('data-lang', code);
  try { localStorage.setItem('kn.lang', code); } catch { /* private mode */ }
  applyToDOM();
  return code;
}

export function initLang() {
  let saved = null;
  try { saved = localStorage.getItem('kn.lang'); } catch { /* private mode */ }
  // If we have never been told, guess from the phone's own language setting.
  // A phone set to Hindi almost certainly belongs to someone who would rather
  // read Hindi, and making them hunt for a toggle first is a bad welcome.
  const guess = (navigator.language || 'en').toLowerCase().startsWith('hi') ? 'hi' : 'en';
  return setLang(saved || guess);
}

export function t(key, fallback = '') {
  const table = STRINGS[current] || STRINGS.en;
  return table[key] !== undefined ? table[key] : (STRINGS.en[key] !== undefined ? STRINGS.en[key] : (fallback || key));
}

/** Replaces the text of every [data-i18n] element. */
export function applyToDOM(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const val = t(key, null);
    if (val !== null) el.textContent = val;
  });
}

/** Pull the right language fields out of a disease record from data.js. */
export function localiseDisease(d) {
  const s = current === 'hi' ? 'hi' : 'en';
  return {
    id: d.id,
    index: d.index,
    crop: d[`crop_${s}`],
    name: d[`name_${s}`],
    pathogen: d.pathogen,
    urgency: d.urgency,
    severity: d.severity_default,
    symptoms: d[`symptoms_${s}`] || [],
    organic: d[`organic_${s}`] || [],
    chemical: d[`chemical_${s}`] || [],
    prevention: d[`prevention_${s}`] || [],
  };
}

/** BCP-47 tag for SpeechSynthesis. hi-IN falls back to en-IN if no Hindi
    voice is installed - we check for that in app.js before speaking. */
export function speechLang() {
  return current === 'hi' ? 'hi-IN' : 'en-IN';
}
