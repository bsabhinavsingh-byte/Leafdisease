/* ===========================================================================
   ui/js/fieldguide.js
   ---------------------------------------------------------------------------
   Offline differential-diagnosis guide. Six field tests a farmer can do with
   no equipment beyond their own eyes, a thumb, and sunlight, to CONFIRM or
   RULE OUT what the app suggested.

   Why this is in the app at all: our model gives ONE answer, but the biggest
   real-world error in plant diagnosis is confusing look-alikes - a bacterial
   spot treated with a fungicide (which does nothing to bacteria), or a
   nutrient deficiency sprayed with chemicals it will never fix. The pathology
   these tests come from is well established; we distilled the field-usable
   parts into yes/no checks. Sources are agricultural extension diagnostic
   manuals and plant-pathology references (see README credits). None of this is
   invented - it is standard diagnostic practice, compressed for a phone.

   Each test has a `key` so a diagnosis can point the farmer straight at the
   most relevant one (see resultRelevantTests()).
   =========================================================================== */

export const FIELD_TESTS = [
  {
    key: 'fungal_bacterial',
    icon: 'spot',
    title_en: 'Fungal spot or bacterial spot?',
    title_hi: 'फफूंद का धब्बा या जीवाणु का?',
    q_en: 'Look at the SHAPE of the spot edges and hold the leaf up to the sun.',
    q_hi: 'धब्बे के किनारों का आकार देखें और पत्ती को धूप की ओर उठाकर देखें।',
    a_en: [
      'Round spot that crosses over the leaf veins → FUNGAL. Fungicide (mancozeb, copper) will help.',
      'Angular spot with straight sides, stopped by the veins → BACTERIAL. Fungicide will NOT work; use copper + streptocycline.',
      'Held to the light, a wet "water-soaked" edge or a yellow halo → BACTERIAL.',
    ],
    a_hi: [
      'गोल धब्बा जो नसों को पार कर जाए → फफूंद। मैंकोज़ेब/कॉपर काम करेगा।',
      'कोणीय धब्बा, सीधे किनारे, नसों पर रुक जाए → जीवाणु। फफूंदनाशक बेअसर; कॉपर + स्ट्रेप्टोसाइक्लिन दें।',
      'रोशनी में गीला किनारा या पीला घेरा दिखे → जीवाणु।',
    ],
  },
  {
    key: 'target_board',
    icon: 'rings',
    title_en: 'Rings inside the spot? (target board)',
    title_hi: 'धब्बे के अंदर छल्ले? (निशाना जैसा)',
    q_en: 'Look closely inside a single spot for a pattern.',
    q_hi: 'एक धब्बे के अंदर ध्यान से पैटर्न देखें।',
    a_en: [
      'Dark and light rings, one inside the other, like a target board → Alternaria / Early Blight.',
      'A yellow ring around the outside of the spot supports this.',
      'This is a FUNGUS. Remove old lower leaves and spray mancozeb.',
    ],
    a_hi: [
      'गहरे-हल्के छल्ले, एक के अंदर एक, निशाने जैसे → अल्टरनेरिया / अगेती झुलसा।',
      'धब्बे के बाहर पीला घेरा हो तो पक्का।',
      'यह फफूंद है। नीचे की पुरानी पत्तियाँ हटाएँ, मैंकोज़ेब छिड़कें।',
    ],
  },
  {
    key: 'rust_rub',
    icon: 'rust',
    title_en: 'Rust test: rub with your thumb',
    title_hi: 'रतुआ जाँच: अंगूठे से रगड़ें',
    q_en: 'Rub the orange/brown dots with your thumb.',
    q_hi: 'नारंगी/भूरे दानों को अंगूठे से रगड़ें।',
    a_en: [
      'Orange or rusty powder comes off on your thumb → RUST fungus.',
      'Dots scattered randomly, powder on top of the leaf → leaf rust.',
      'Spray sulphur or propiconazole early. Warn nearby farmers — rust travels on wind.',
    ],
    a_hi: [
      'अंगूठे पर नारंगी पाउडर लगे → रतुआ फफूंद।',
      'दाने बिखरे, पाउडर पत्ती के ऊपर → पत्ती रतुआ।',
      'जल्दी गंधक/प्रोपिकोनाज़ोल छिड़कें। पड़ोसियों को बताएँ — रतुआ हवा से फैलता है।',
    ],
  },
  {
    key: 'symmetry',
    icon: 'leaf',
    title_en: 'Yellowing: disease or hunger?',
    title_hi: 'पीलापन: रोग या भूख?',
    q_en: 'Fold the leaf along its middle vein. Are both halves yellow the same way?',
    q_hi: 'पत्ती को बीच की नस पर मोड़ें। क्या दोनों तरफ़ एक जैसा पीलापन है?',
    a_en: [
      'Both sides equally yellow, no spots, oldest leaves first → NUTRIENT shortage (nitrogen). Add urea/compost, not medicine.',
      'Yellow in a random, one-sided, blotchy pattern → a DISEASE (virus or greening). Remove the plant.',
      'This one test saves the most money — never spray chemicals on a hunger problem.',
    ],
    a_hi: [
      'दोनों तरफ़ बराबर पीला, कोई धब्बा नहीं, पुरानी पत्तियाँ पहले → पोषण की कमी (नाइट्रोजन)। यूरिया/खाद दें, दवा नहीं।',
      'बेतरतीब, एक तरफ़, धब्बेदार पीलापन → रोग (विषाणु/ग्रीनिंग)। पौधा हटाएँ।',
      'यही एक जाँच सबसे ज़्यादा पैसा बचाती है — भूख पर कभी दवा न छिड़कें।',
    ],
  },
  {
    key: 'virus_herbicide',
    icon: 'curl',
    title_en: 'Curled / twisted leaves: virus or spray drift?',
    title_hi: 'मुड़ी/ऐंठी पत्तियाँ: विषाणु या दवा का असर?',
    q_en: 'Walk the field. How many plants, and which kinds, are affected?',
    q_hi: 'खेत में घूमें। कितने और कौन-से पौधे प्रभावित हैं?',
    a_en: [
      'Only a few scattered plants of ONE crop → VIRUS. Remove them; control whitefly/aphids that spread it.',
      'A whole strip or edge of the field, and even weeds/other crops affected → HERBICIDE drift, not a disease. No spray fixes it; the crop may grow out of it.',
    ],
    a_hi: [
      'सिर्फ़ एक ही फ़सल के कुछ बिखरे पौधे → विषाणु। हटाएँ; फैलाने वाली सफ़ेद मक्खी/माहू रोकें।',
      'खेत की पूरी पट्टी/किनारा, खरपतवार भी प्रभावित → खरपतवारनाशक का बहाव, रोग नहीं। कोई दवा काम नहीं करेगी; फ़सल संभल सकती है।',
    ],
  },
  {
    key: 'signs',
    icon: 'powder',
    title_en: 'Look for the pathogen itself (signs)',
    title_hi: 'रोगाणु को खुद ढूँढें (चिह्न)',
    q_en: 'Check the leaf underside in the morning, and the surface of the spots.',
    q_hi: 'सुबह पत्ती के नीचे और धब्बों की सतह देखें।',
    a_en: [
      'White powder that wipes off the top of the leaf → powdery mildew.',
      'White fuzzy growth on the UNDERSIDE in the morning → downy mildew / late blight (act fast).',
      'Tiny black dots (pimples) inside a dead spot → fungal fruiting bodies, confirms a fungus.',
      'Milky ooze from a cut stem/leaf in water → bacterial. No fungus does this.',
    ],
    a_hi: [
      'पत्ती के ऊपर सफ़ेद पाउडर जो पुँछ जाए → चूर्णिल आसिता (पाउडरी मिल्ड्यू)।',
      'सुबह पत्ती के नीचे सफ़ेद रुई जैसी परत → मृदुरोमिल आसिता / पछेती झुलसा (तुरंत कार्रवाई)।',
      'मरे धब्बे में छोटे काले बिंदु → फफूंद के फलनकाय, फफूंद की पुष्टि।',
      'कटे तने/पत्ती से पानी में दूधिया रिसाव → जीवाणु। कोई फफूंद ऐसा नहीं करती।',
    ],
  },
];

/* Map a diagnosed disease id to the field tests most worth doing to confirm
   it. Keeps the result sheet's "confirm this" hint short and relevant instead
   of dumping all six every time. */
const RELEVANCE = {
  tomato_early_blight: ['target_board', 'fungal_bacterial'],
  tomato_late_blight: ['signs', 'fungal_bacterial'],
  potato_late_blight: ['signs', 'fungal_bacterial'],
  tomato_leaf_curl_virus: ['virus_herbicide', 'symmetry'],
  rice_bacterial_blight: ['fungal_bacterial', 'signs'],
  rice_brown_spot: ['target_board', 'symmetry'],
  wheat_leaf_rust: ['rust_rub'],
  maize_common_rust: ['rust_rub'],
  maize_northern_leaf_blight: ['fungal_bacterial', 'signs'],
  cotton_bacterial_blight: ['fungal_bacterial', 'signs'],
  nitrogen_deficiency: ['symmetry'],
  healthy: [],
};

export function relevantTests(diseaseId) {
  const keys = RELEVANCE[diseaseId] || [];
  return keys.map(k => FIELD_TESTS.find(t => t.key === k)).filter(Boolean);
}

export function localiseTest(test, lang) {
  const s = lang === 'hi' ? 'hi' : 'en';
  return {
    key: test.key, icon: test.icon,
    title: test[`title_${s}`], q: test[`q_${s}`], a: test[`a_${s}`],
  };
}
