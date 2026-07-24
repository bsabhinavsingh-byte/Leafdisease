// ===========================================================================
//  ui/js/data.js   ***  GENERATED FILE - DO NOT EDIT BY HAND  ***
//  Source      : data/diseases.json
//  Regenerate  : python tools/build_ui_data.py
//  Generated   : 2026-07-24T06:51:27
// ===========================================================================

export const DB_META = {
  "version": "1.3.0",
  "updated": "2026-01-18",
  "classes": 12,
  "note": "Single source of truth. Python reads this directly; ui/js/data.js is GENERATED from it by tools/build_ui_data.py - do not hand-edit the JS.",
  "signature_dims": [
    "green_ratio",
    "yellow_ratio",
    "brown_ratio",
    "dark_ratio",
    "orange_speckle",
    "lesion_area_frac",
    "edge_density"
  ],
  "signature_note": "Hand-tuned centroid of each class in our 7-D feature space, used ONLY by the heuristic fallback backend. The real CNN does not use these. We got them by running tools/feature_stats.py over the training folders and taking the median.",
  "remedy_sources": [
    "ICAR Package of Practices 2023",
    "Krishi Vigyan Kendra (KVK) district advisory pamphlets",
    "TNAU Agritech Portal crop protection pages"
  ],
  "disclaimer_en": "Advisory only. For chemical dosage always confirm with your local KVK or Agriculture Officer.",
  "disclaimer_hi": "यह सिर्फ़ सलाह है। दवा की मात्रा हमेशा अपने कृषि विज्ञान केंद्र से पक्की करें।"
};

export const DISEASES = [
  {
    "id": "healthy",
    "index": 0,
    "crop_en": "Any crop",
    "crop_hi": "कोई भी फ़सल",
    "name_en": "Healthy leaf",
    "name_hi": "स्वस्थ पत्ती",
    "pathogen": "-",
    "urgency": "none",
    "severity_default": 0,
    "signature": [
      0.82,
      0.06,
      0.02,
      0.02,
      0.01,
      0.02,
      0.18
    ],
    "symptoms_en": [
      "Uniform green colour",
      "No spots or holes",
      "Firm, flat leaf surface"
    ],
    "symptoms_hi": [
      "एक जैसा हरा रंग",
      "कोई धब्बा या छेद नहीं",
      "पत्ती सीधी और मज़बूत"
    ],
    "organic_en": [
      "No treatment needed",
      "Keep checking every 4-5 days",
      "Photograph the same plant weekly to spot change early"
    ],
    "organic_hi": [
      "किसी इलाज की ज़रूरत नहीं",
      "हर 4-5 दिन में जाँच करते रहें",
      "हर हफ़्ते उसी पौधे की तस्वीर लें"
    ],
    "chemical_en": [],
    "chemical_hi": [],
    "prevention_en": [
      "Rotate crops each season",
      "Avoid overhead watering late in the day",
      "Remove weeds around the field bunds"
    ],
    "prevention_hi": [
      "हर मौसम में फ़सल बदलें",
      "शाम को ऊपर से पानी न दें",
      "मेड़ के आस-पास खरपतवार हटाएँ"
    ]
  },
  {
    "id": "tomato_early_blight",
    "index": 1,
    "crop_en": "Tomato",
    "crop_hi": "टमाटर",
    "name_en": "Early Blight",
    "name_hi": "अगेती झुलसा",
    "pathogen": "Alternaria solani (fungus)",
    "urgency": "high",
    "severity_default": 2,
    "signature": [
      0.46,
      0.2,
      0.22,
      0.05,
      0.02,
      0.2,
      0.44
    ],
    "symptoms_en": [
      "Dark brown spots with rings inside, like a target",
      "Yellow halo around each spot",
      "Starts on the oldest, lowest leaves"
    ],
    "symptoms_hi": [
      "गहरे भूरे धब्बे जिनमें गोल छल्ले दिखें",
      "हर धब्बे के चारों ओर पीला घेरा",
      "सबसे नीचे की पुरानी पत्तियों से शुरू"
    ],
    "organic_en": [
      "Pluck and burn affected lower leaves today - do not compost them",
      "Spray neem oil 5 ml + 2 ml soap per litre of water, every 7 days",
      "Mulch the soil with straw so rain cannot splash spores upward"
    ],
    "organic_hi": [
      "आज ही नीचे की बीमार पत्तियाँ तोड़कर जला दें - खाद में न डालें",
      "नीम तेल 5 मिली + 2 मिली साबुन प्रति लीटर पानी, हर 7 दिन छिड़कें",
      "मिट्टी पर पुआल बिछाएँ ताकि बारिश से बीजाणु ऊपर न उछलें"
    ],
    "chemical_en": [
      "Mancozeb 75% WP - 2 g per litre, spray on both sides of leaves",
      "If it spreads after 10 days switch to Azoxystrobin 23% SC - 1 ml per litre"
    ],
    "chemical_hi": [
      "मैंकोज़ेब 75% WP - 2 ग्राम प्रति लीटर, पत्ती के दोनों तरफ़ छिड़कें",
      "10 दिन बाद भी फैले तो एज़ॉक्सिस्ट्रोबिन 23% SC - 1 मिली प्रति लीटर"
    ],
    "prevention_en": [
      "Leave 60 cm between plants so air moves",
      "Water at the root, never on the leaves",
      "Do not plant tomato where tomato or potato grew last season"
    ],
    "prevention_hi": [
      "पौधों के बीच 60 सेमी दूरी रखें",
      "जड़ में पानी दें, पत्तियों पर नहीं",
      "जहाँ पिछली बार टमाटर या आलू था वहाँ दोबारा न लगाएँ"
    ]
  },
  {
    "id": "tomato_late_blight",
    "index": 2,
    "crop_en": "Tomato",
    "crop_hi": "टमाटर",
    "name_en": "Late Blight",
    "name_hi": "पछेती झुलसा",
    "pathogen": "Phytophthora infestans (oomycete)",
    "urgency": "critical",
    "severity_default": 3,
    "signature": [
      0.34,
      0.09,
      0.24,
      0.26,
      0.01,
      0.34,
      0.38
    ],
    "symptoms_en": [
      "Large grey-green patches that look water-soaked",
      "White fuzzy growth under the leaf in the morning",
      "Whole plant can collapse in 3-4 days of damp weather"
    ],
    "symptoms_hi": [
      "बड़े धूसर-हरे धब्बे जो गीले जैसे दिखें",
      "सुबह पत्ती के नीचे सफ़ेद रुई जैसी परत",
      "नम मौसम में 3-4 दिन में पूरा पौधा गिर सकता है"
    ],
    "organic_en": [
      "ACT TODAY. Uproot and burn badly hit plants away from the field",
      "Copper oxychloride 3 g per litre is the cheapest effective option",
      "Stop all overhead irrigation until the weather dries"
    ],
    "organic_hi": [
      "आज ही करें। बुरी तरह बीमार पौधे उखाड़कर खेत से दूर जलाएँ",
      "कॉपर ऑक्सीक्लोराइड 3 ग्राम प्रति लीटर सबसे सस्ता कारगर उपाय",
      "मौसम सूखने तक ऊपर से सिंचाई बंद करें"
    ],
    "chemical_en": [
      "Metalaxyl 8% + Mancozeb 64% WP - 2.5 g per litre, immediately",
      "Repeat after 8 days. Do not use the same chemical 3 times running - resistance builds fast in this pathogen"
    ],
    "chemical_hi": [
      "मेटालैक्सिल 8% + मैंकोज़ेब 64% WP - 2.5 ग्राम प्रति लीटर, तुरंत",
      "8 दिन बाद दोहराएँ। एक ही दवा लगातार 3 बार न दें - यह रोग जल्दी प्रतिरोधी हो जाता है"
    ],
    "prevention_en": [
      "Watch the weather - this disease explodes when nights are cool and humid",
      "Use certified disease-free seedlings",
      "Destroy leftover potato tubers in the field, they carry it over"
    ],
    "prevention_hi": [
      "मौसम पर नज़र रखें - ठंडी नम रातों में यह तेज़ी से फैलता है",
      "प्रमाणित रोगमुक्त पौध ही लगाएँ",
      "खेत में बचे आलू के कंद नष्ट करें, उनमें रोग बचा रहता है"
    ]
  },
  {
    "id": "tomato_leaf_curl_virus",
    "index": 3,
    "crop_en": "Tomato",
    "crop_hi": "टमाटर",
    "name_en": "Yellow Leaf Curl Virus",
    "name_hi": "पीला पत्ती मरोड़ विषाणु",
    "pathogen": "TYLCV, spread by whitefly (Bemisia tabaci)",
    "urgency": "high",
    "severity_default": 3,
    "signature": [
      0.42,
      0.44,
      0.03,
      0.02,
      0.01,
      0.05,
      0.52
    ],
    "symptoms_en": [
      "Leaf edges curl upward like a cup",
      "Yellowing between the veins, veins stay green",
      "New leaves come out small and crumpled; plant stops growing"
    ],
    "symptoms_hi": [
      "पत्ती के किनारे ऊपर की ओर मुड़ जाएँ",
      "नसों के बीच पीलापन, नसें हरी रहें",
      "नई पत्तियाँ छोटी और सिकुड़ी; पौधा बढ़ना बंद"
    ],
    "organic_en": [
      "There is no cure for the virus - remove infected plants so it stops spreading",
      "Control the whitefly: yellow sticky traps, 10 per bigha",
      "Spray neem seed kernel extract 5% on the underside of leaves where whitefly sits"
    ],
    "organic_hi": [
      "विषाणु का इलाज नहीं है - बीमार पौधे हटाएँ ताकि फैले नहीं",
      "सफ़ेद मक्खी रोकें: पीले चिपचिपे ट्रैप, 10 प्रति बीघा",
      "नीम बीज गिरी का 5% घोल पत्ती के नीचे छिड़कें जहाँ मक्खी बैठती है"
    ],
    "chemical_en": [
      "Imidacloprid 17.8% SL - 0.3 ml per litre, targets the whitefly not the virus",
      "Alternate with Spiromesifen 22.9% SC - 1 ml per litre to avoid resistance"
    ],
    "chemical_hi": [
      "इमिडाक्लोप्रिड 17.8% SL - 0.3 मिली प्रति लीटर, यह मक्खी मारता है, विषाणु नहीं",
      "प्रतिरोध से बचने के लिए स्पाइरोमेसिफ़ेन 22.9% SC - 1 मिली प्रति लीटर बदल-बदल कर दें"
    ],
    "prevention_en": [
      "Grow seedlings under 40-mesh nylon net for the first 30 days",
      "Plant 2 border rows of maize as a barrier crop",
      "Choose TYLCV-tolerant varieties like Arka Rakshak"
    ],
    "prevention_hi": [
      "पहले 30 दिन पौध को 40-मेश नायलॉन जाली में रखें",
      "बाड़ के रूप में मक्का की 2 कतारें लगाएँ",
      "अर्का रक्षक जैसी सहनशील किस्म चुनें"
    ]
  },
  {
    "id": "potato_late_blight",
    "index": 4,
    "crop_en": "Potato",
    "crop_hi": "आलू",
    "name_en": "Late Blight",
    "name_hi": "पछेती झुलसा",
    "pathogen": "Phytophthora infestans (oomycete)",
    "urgency": "critical",
    "severity_default": 3,
    "signature": [
      0.31,
      0.11,
      0.26,
      0.28,
      0.01,
      0.36,
      0.36
    ],
    "symptoms_en": [
      "Dark brown-black blotches starting at leaf tips and edges",
      "A pale green ring around each blotch",
      "Smells rotten if you crush an affected leaf"
    ],
    "symptoms_hi": [
      "पत्ती की नोक और किनारों से गहरे भूरे-काले धब्बे",
      "हर धब्बे के चारों ओर हल्का हरा घेरा",
      "बीमार पत्ती मसलने पर सड़ी गंध आती है"
    ],
    "organic_en": [
      "Cut and remove the entire haulm (top growth) if more than half the field is hit",
      "Copper oxychloride 3 g per litre before rain, not after",
      "Earth up the ridges high so spores cannot reach the tubers"
    ],
    "organic_hi": [
      "आधे से ज़्यादा खेत बीमार हो तो पूरी ऊपरी बेल काटकर हटाएँ",
      "कॉपर ऑक्सीक्लोराइड 3 ग्राम प्रति लीटर, बारिश से पहले छिड़कें",
      "मेड़ ऊँची करें ताकि बीजाणु कंद तक न पहुँचें"
    ],
    "chemical_en": [
      "Cymoxanil 8% + Mancozeb 64% WP - 3 g per litre",
      "Spray in the early morning when there is no wind, cover the underside of leaves"
    ],
    "chemical_hi": [
      "साइमोक्सानिल 8% + मैंकोज़ेब 64% WP - 3 ग्राम प्रति लीटर",
      "सुबह जल्दी बिना हवा वाले समय छिड़कें, पत्ती के नीचे भी"
    ],
    "prevention_en": [
      "Plant only certified seed tubers",
      "Do not irrigate in the evening during December-January fog",
      "Harvest 10-15 days after the haulm is cut so tuber skin sets"
    ],
    "prevention_hi": [
      "सिर्फ़ प्रमाणित बीज कंद बोएँ",
      "दिसंबर-जनवरी की धुंध में शाम को सिंचाई न करें",
      "बेल काटने के 10-15 दिन बाद खुदाई करें"
    ]
  },
  {
    "id": "rice_bacterial_blight",
    "index": 5,
    "crop_en": "Rice",
    "crop_hi": "धान",
    "name_en": "Bacterial Leaf Blight",
    "name_hi": "जीवाणु झुलसा",
    "pathogen": "Xanthomonas oryzae pv. oryzae",
    "urgency": "high",
    "severity_default": 2,
    "signature": [
      0.38,
      0.33,
      0.14,
      0.05,
      0.01,
      0.26,
      0.3
    ],
    "symptoms_en": [
      "Yellow-white streaks running along the leaf from the tip downward",
      "Wavy edges to the streak, not a sharp line",
      "Milky drops on the leaf in early morning"
    ],
    "symptoms_hi": [
      "पत्ती की नोक से नीचे तक पीली-सफ़ेद धारियाँ",
      "धारी के किनारे लहरदार, सीधी रेखा नहीं",
      "सुबह-सुबह पत्ती पर दूधिया बूँदें"
    ],
    "organic_en": [
      "Drain the field for 2-3 days - standing water spreads the bacteria",
      "Stop all nitrogen top-dressing immediately, excess N feeds this disease",
      "Spray fresh cow-dung slurry filtrate 10% as a folk remedy that KVKs still recommend"
    ],
    "organic_hi": [
      "खेत का पानी 2-3 दिन निकाल दें - भरा पानी जीवाणु फैलाता है",
      "यूरिया डालना तुरंत बंद करें, ज़्यादा नाइट्रोजन इस रोग को बढ़ाता है",
      "ताज़े गोबर के घोल का 10% छना पानी छिड़कें"
    ],
    "chemical_en": [
      "Streptocycline 300 ppm + Copper oxychloride 3 g per litre",
      "Two sprays, 10 days apart, at tillering and booting stage"
    ],
    "chemical_hi": [
      "स्ट्रेप्टोसाइक्लिन 300 ppm + कॉपर ऑक्सीक्लोराइड 3 ग्राम प्रति लीटर",
      "दो छिड़काव, 10 दिन के अंतर पर, कल्ले और गाभा अवस्था में"
    ],
    "prevention_en": [
      "Use resistant varieties - IR64, Improved Samba Mahsuri",
      "Do not clip seedling tips at transplanting, the wound lets bacteria in",
      "Keep field bunds weed-free"
    ],
    "prevention_hi": [
      "प्रतिरोधी किस्में लें - IR64, उन्नत सांबा मसूरी",
      "रोपाई के समय पौध की नोक न काटें, घाव से जीवाणु घुसते हैं",
      "मेड़ों को खरपतवार मुक्त रखें"
    ]
  },
  {
    "id": "rice_brown_spot",
    "index": 6,
    "crop_en": "Rice",
    "crop_hi": "धान",
    "name_en": "Brown Spot",
    "name_hi": "भूरा धब्बा",
    "pathogen": "Bipolaris oryzae (fungus)",
    "urgency": "medium",
    "severity_default": 2,
    "signature": [
      0.51,
      0.14,
      0.24,
      0.06,
      0.02,
      0.16,
      0.56
    ],
    "symptoms_en": [
      "Many small oval brown spots, like sesame seeds scattered on the leaf",
      "Grey centre with a dark brown edge on older spots",
      "Worse in fields short of potash or in dry, poor soil"
    ],
    "symptoms_hi": [
      "बहुत सारे छोटे अंडाकार भूरे धब्बे, तिल जैसे बिखरे",
      "पुराने धब्बों का बीच धूसर, किनारा गहरा भूरा",
      "पोटाश की कमी या सूखी कमज़ोर मिट्टी में ज़्यादा"
    ],
    "organic_en": [
      "This is often a hunger disease - apply potash (MOP) 20 kg per acre",
      "Seed treatment next season: soak seed in hot water at 53-54 C for 12 minutes",
      "Add well-rotted farmyard manure to build soil health"
    ],
    "organic_hi": [
      "यह अक्सर भूख का रोग है - पोटाश (MOP) 20 किलो प्रति एकड़ डालें",
      "अगले मौसम बीज उपचार: बीज को 53-54 C गर्म पानी में 12 मिनट भिगोएँ",
      "अच्छी सड़ी गोबर खाद डालें"
    ],
    "chemical_en": [
      "Propiconazole 25% EC - 1 ml per litre",
      "Or Mancozeb 75% WP - 2 g per litre if propiconazole is not available locally"
    ],
    "chemical_hi": [
      "प्रोपिकोनाज़ोल 25% EC - 1 मिली प्रति लीटर",
      "या मैंकोज़ेब 75% WP - 2 ग्राम प्रति लीटर अगर पहला न मिले"
    ],
    "prevention_en": [
      "Test the soil once every 2 years - this disease is a symptom of poor nutrition",
      "Keep 3-5 cm water in the field at tillering",
      "Burn or bury the stubble, the fungus survives on it"
    ],
    "prevention_hi": [
      "हर 2 साल में मिट्टी जाँच कराएँ - यह रोग कमज़ोर पोषण का संकेत है",
      "कल्ले फूटते समय खेत में 3-5 सेमी पानी रखें",
      "ठूँठ जला या दबा दें, फफूंद उसी पर बचती है"
    ]
  },
  {
    "id": "wheat_leaf_rust",
    "index": 7,
    "crop_en": "Wheat",
    "crop_hi": "गेहूँ",
    "name_en": "Leaf Rust (Brown Rust)",
    "name_hi": "भूरा रतुआ",
    "pathogen": "Puccinia triticina (fungus)",
    "urgency": "high",
    "severity_default": 2,
    "signature": [
      0.44,
      0.16,
      0.12,
      0.03,
      0.3,
      0.22,
      0.62
    ],
    "symptoms_en": [
      "Round orange-brown powdery dots, mostly on the upper leaf surface",
      "The powder rubs off orange on your thumb - that is the giveaway",
      "Dots are scattered, not in neat lines"
    ],
    "symptoms_hi": [
      "गोल नारंगी-भूरे पाउडर जैसे दाने, ज़्यादातर पत्ती के ऊपर",
      "अंगूठे से रगड़ने पर नारंगी रंग लगे - यही पक्की पहचान है",
      "दाने बिखरे हुए, सीधी कतार में नहीं"
    ],
    "organic_en": [
      "Rust spreads on wind - warn neighbouring farmers the same day",
      "Spray a 1% solution of sulphur (wettable) at first sign",
      "Cut irrigation slightly; a dense wet canopy is what rust wants"
    ],
    "organic_hi": [
      "रतुआ हवा से फैलता है - उसी दिन पड़ोसी किसानों को बताएँ",
      "पहली बार दिखते ही 1% गंधक (घुलनशील) का घोल छिड़कें",
      "सिंचाई थोड़ी कम करें; घनी गीली फ़सल में रतुआ बढ़ता है"
    ],
    "chemical_en": [
      "Propiconazole 25% EC - 1 ml per litre, 200 litres of water per acre",
      "Spray at first pustule. After 10% leaf area is covered you are only limiting loss, not preventing it"
    ],
    "chemical_hi": [
      "प्रोपिकोनाज़ोल 25% EC - 1 मिली प्रति लीटर, 200 लीटर पानी प्रति एकड़",
      "पहला दाना दिखते ही छिड़कें। 10% पत्ती ढँकने के बाद सिर्फ़ नुक़सान कम होता है, रोका नहीं जाता"
    ],
    "prevention_en": [
      "Sow on time - late-sown wheat gets hit much harder",
      "Use resistant varieties: HD 3086, DBW 187",
      "Remove volunteer wheat plants in the off-season, they keep the fungus alive"
    ],
    "prevention_hi": [
      "समय पर बुवाई करें - देर से बोया गेहूँ ज़्यादा प्रभावित होता है",
      "प्रतिरोधी किस्में: HD 3086, DBW 187",
      "बिना बोए उग आए गेहूँ के पौधे हटाएँ, उनमें फफूंद ज़िंदा रहती है"
    ]
  },
  {
    "id": "maize_common_rust",
    "index": 8,
    "crop_en": "Maize",
    "crop_hi": "मक्का",
    "name_en": "Common Rust",
    "name_hi": "सामान्य रतुआ",
    "pathogen": "Puccinia sorghi (fungus)",
    "urgency": "medium",
    "severity_default": 2,
    "signature": [
      0.47,
      0.13,
      0.14,
      0.04,
      0.27,
      0.2,
      0.58
    ],
    "symptoms_en": [
      "Cinnamon-brown raised bumps on BOTH sides of the leaf",
      "Bumps burst open and release brown powder",
      "Leaf may look dusty from a distance"
    ],
    "symptoms_hi": [
      "पत्ती के दोनों तरफ़ दालचीनी-भूरे उभरे दाने",
      "दाने फटकर भूरा पाउडर छोड़ते हैं",
      "दूर से पत्ती धूल भरी लगती है"
    ],
    "organic_en": [
      "Mild rust on a healthy crop rarely needs spraying - check again in 5 days",
      "Remove the lowest 2-3 badly infected leaves to improve airflow",
      "Do not plant maize next to an older maize field"
    ],
    "organic_hi": [
      "स्वस्थ फ़सल पर हल्के रतुआ में छिड़काव की ज़रूरत कम - 5 दिन बाद फिर देखें",
      "सबसे नीचे की 2-3 बीमार पत्तियाँ हटाएँ ताकि हवा लगे",
      "पुराने मक्का खेत के बग़ल में मक्का न बोएँ"
    ],
    "chemical_en": [
      "Only if more than 30% of leaf area is affected before tasselling",
      "Mancozeb 75% WP - 2.5 g per litre, or Propiconazole 1 ml per litre"
    ],
    "chemical_hi": [
      "तभी छिड़कें जब भुट्टा आने से पहले 30% से ज़्यादा पत्ती प्रभावित हो",
      "मैंकोज़ेब 75% WP - 2.5 ग्राम प्रति लीटर, या प्रोपिकोनाज़ोल 1 मिली प्रति लीटर"
    ],
    "prevention_en": [
      "Grow resistant hybrids",
      "Avoid very dense planting",
      "Sow early in the kharif season to escape peak rust weather"
    ],
    "prevention_hi": [
      "प्रतिरोधी संकर किस्में लगाएँ",
      "बहुत घनी बुवाई न करें",
      "खरीफ़ में जल्दी बोएँ ताकि रतुआ के मौसम से बच जाएँ"
    ]
  },
  {
    "id": "maize_northern_leaf_blight",
    "index": 9,
    "crop_en": "Maize",
    "crop_hi": "मक्का",
    "name_en": "Northern Leaf Blight",
    "name_hi": "पत्ती झुलसा (उत्तरी)",
    "pathogen": "Exserohilum turcicum (fungus)",
    "urgency": "high",
    "severity_default": 3,
    "signature": [
      0.36,
      0.12,
      0.27,
      0.18,
      0.02,
      0.38,
      0.28
    ],
    "symptoms_en": [
      "Long grey-green cigar-shaped lesions, 3 to 15 cm",
      "Lesions run parallel to the leaf veins",
      "Lower leaves first, then it climbs the plant"
    ],
    "symptoms_hi": [
      "लंबे धूसर-हरे सिगार जैसे धब्बे, 3 से 15 सेमी",
      "धब्बे पत्ती की नसों के साथ-साथ लंबे",
      "पहले नीचे की पत्तियाँ, फिर ऊपर चढ़ता है"
    ],
    "organic_en": [
      "Remove and burn the crop residue after harvest - this fungus overwinters on stubble",
      "Rotate with a legume like moong for one season",
      "Do not let the canopy stay wet - fix any leaking irrigation channel"
    ],
    "organic_hi": [
      "कटाई के बाद फ़सल अवशेष जलाकर हटाएँ - यह फफूंद ठूँठ में सर्दी बिताती है",
      "एक मौसम मूँग जैसी दलहन बोएँ",
      "फ़सल को गीला न रहने दें - रिसती नाली ठीक करें"
    ],
    "chemical_en": [
      "Mancozeb 75% WP - 2.5 g per litre at first lesion",
      "Repeat twice at 10-day intervals if the weather stays humid"
    ],
    "chemical_hi": [
      "पहला धब्बा दिखते ही मैंकोज़ेब 75% WP - 2.5 ग्राम प्रति लीटर",
      "नम मौसम रहे तो 10-10 दिन पर दो बार दोहराएँ"
    ],
    "prevention_en": [
      "Resistant hybrids are the cheapest control - ask your dealer for NLB-tolerant seed",
      "Plant with wider row spacing",
      "Balanced NPK; too much nitrogen makes soft leaves that infect easily"
    ],
    "prevention_hi": [
      "प्रतिरोधी संकर सबसे सस्ता उपाय - दुकानदार से NLB सहनशील बीज माँगें",
      "कतारों के बीच ज़्यादा दूरी रखें",
      "संतुलित NPK; ज़्यादा यूरिया से पत्तियाँ नरम होकर जल्दी संक्रमित होती हैं"
    ]
  },
  {
    "id": "cotton_bacterial_blight",
    "index": 10,
    "crop_en": "Cotton",
    "crop_hi": "कपास",
    "name_en": "Bacterial Blight (Angular Leaf Spot)",
    "name_hi": "जीवाणु झुलसा (कोणीय धब्बा)",
    "pathogen": "Xanthomonas citri pv. malvacearum",
    "urgency": "high",
    "severity_default": 2,
    "signature": [
      0.4,
      0.1,
      0.2,
      0.22,
      0.01,
      0.28,
      0.48
    ],
    "symptoms_en": [
      "Angular, sharp-cornered dark spots bounded by the leaf veins",
      "Spots look wet or oily when held against the light",
      "Black streaks may appear on the stem later"
    ],
    "symptoms_hi": [
      "कोणीय, नुकीले किनारों वाले गहरे धब्बे जो नसों तक सीमित",
      "रोशनी में देखने पर धब्बे गीले या तैलीय दिखें",
      "बाद में तने पर काली धारियाँ आ सकती हैं"
    ],
    "organic_en": [
      "Remove infected leaves and bolls, carry them out of the field in a bag",
      "Do not work in the field when the crop is wet - your clothes spread it",
      "Seed delinting with acid before sowing next season removes surface bacteria"
    ],
    "organic_hi": [
      "बीमार पत्तियाँ और घेंटी थैले में भरकर खेत से बाहर ले जाएँ",
      "फ़सल गीली हो तो खेत में काम न करें - कपड़ों से रोग फैलता है",
      "अगले मौसम बुवाई से पहले बीज का अम्ल उपचार करें"
    ],
    "chemical_en": [
      "Streptocycline 100 ppm + Copper oxychloride 3 g per litre",
      "Two sprays 12 days apart, starting at first symptom"
    ],
    "chemical_hi": [
      "स्ट्रेप्टोसाइक्लिन 100 ppm + कॉपर ऑक्सीक्लोराइड 3 ग्राम प्रति लीटर",
      "पहला लक्षण दिखते ही, 12 दिन के अंतर पर दो छिड़काव"
    ],
    "prevention_en": [
      "Use acid-delinted, certified seed",
      "Deep summer ploughing to expose crop residue to the sun",
      "Do not use sprinkler irrigation on cotton"
    ],
    "prevention_hi": [
      "अम्ल उपचारित प्रमाणित बीज लें",
      "गर्मी में गहरी जुताई करें ताकि अवशेष धूप में सूखें",
      "कपास में फ़व्वारा सिंचाई न करें"
    ]
  },
  {
    "id": "nitrogen_deficiency",
    "index": 11,
    "crop_en": "Any crop",
    "crop_hi": "कोई भी फ़सल",
    "name_en": "Nitrogen Deficiency (not a disease)",
    "name_hi": "नाइट्रोजन की कमी (रोग नहीं)",
    "pathogen": "Nutrient disorder",
    "urgency": "medium",
    "severity_default": 1,
    "signature": [
      0.4,
      0.52,
      0.03,
      0.02,
      0.01,
      0.03,
      0.16
    ],
    "symptoms_en": [
      "Even, all-over yellowing with NO spots anywhere",
      "Oldest leaves at the bottom turn yellow first",
      "Whole plant looks small and pale, not patchy"
    ],
    "symptoms_hi": [
      "पूरी पत्ती पर एक जैसा पीलापन, कहीं धब्बा नहीं",
      "सबसे नीचे की पुरानी पत्तियाँ पहले पीली",
      "पूरा पौधा छोटा और फीका, धब्बेदार नहीं"
    ],
    "organic_en": [
      "Not an infection - do not waste money on fungicide",
      "Top-dress urea 25-30 kg per acre, or vermicompost 2 quintal per acre",
      "Spray 2% urea solution on leaves for a fast green-up in 4-5 days"
    ],
    "organic_hi": [
      "यह संक्रमण नहीं है - फफूंदनाशक पर पैसा बर्बाद न करें",
      "यूरिया 25-30 किलो प्रति एकड़, या वर्मी कम्पोस्ट 2 क्विंटल प्रति एकड़ डालें",
      "जल्दी हरापन लाने के लिए 2% यूरिया घोल पत्तियों पर छिड़कें"
    ],
    "chemical_en": [],
    "chemical_hi": [],
    "prevention_en": [
      "Split the nitrogen dose into 3 applications instead of one",
      "Grow a green-manure crop like dhaincha before the main crop",
      "Get a soil health card made at the nearest KVK"
    ],
    "prevention_hi": [
      "नाइट्रोजन एक बार में नहीं, 3 बार में बाँटकर दें",
      "मुख्य फ़सल से पहले ढैंचा जैसी हरी खाद बोएँ",
      "नज़दीकी KVK से मृदा स्वास्थ्य कार्ड बनवाएँ"
    ]
  }
];

export const LABELS = DISEASES.map(d => d.id);
export const SIGNATURES = DISEASES.map(d => d.signature);
export const byId = id => DISEASES.find(d => d.id === id) || null;
export const byIndex = i => DISEASES[i] || null;
