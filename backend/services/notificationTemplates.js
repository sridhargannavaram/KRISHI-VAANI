// =============================================================
// KRISHI VAANI — Multi-Language Notification Templates (6 Languages)
// Supported: English (en), Hindi (hi), Kannada (kn), Telugu (te),
//            Tamil (ta), Malayalam (ml)
//
// Design Standards (Task 18C):
//   1. No invented numbers (temp, rainfall, wind, price, humidity, change)
//   2. Missing crop: uses crop-free variant, NEVER prints the literal word "crop"
//   3. Missing district: uses "your area", NEVER starts a sentence with a lowercase word
//   4. Safer advice wording: advise "See recommended steps in the app"
//   5. Standard Unicode Malayalam chillus (ൺ, ൻ, ർ, ൽ, ൾ, ൿ)
//   6. Title <= 45 chars, Body <= 140 chars across all combinations
// =============================================================

const SUPPORTED_LANGUAGES = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];

function resolveEffectiveLanguage(lang) {
    const clean = String(lang || '').trim().toLowerCase();
    return SUPPORTED_LANGUAGES.includes(clean) ? clean : 'en';
}

const DISTRICT_FALLBACKS = {
    en: 'your area',
    hi: 'आपके क्षेत्र',
    kn: 'ನಿಮ್ಮ ಪ್ರದೇಶ',
    te: 'మీ ప్రాంతం',
    ta: 'உங்கள் பகுதி',
    ml: 'നിങ്ങളുടെ പ്രദേശം'
};

const RISK_FALLBACKS = {
    en: 'disease',
    hi: 'रोग',
    kn: 'ರೋಗ',
    te: 'తెగులు',
    ta: 'நோய்',
    ml: 'രോഗം'
};

const MANDI_FALLBACKS = {
    en: 'local mandi',
    hi: 'स्थानीय मंडी',
    kn: 'ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ',
    te: 'స్థానిక మార్కెట్',
    ta: 'உள்ளூர் சந்தை',
    ml: 'പ്രാദേശിക വിപണി'
};

const SCHEME_FALLBACKS = {
    en: 'Agricultural Scheme',
    hi: 'कृषि योजना',
    kn: 'ಕೃಷಿ ಯೋಜನೆ',
    te: 'రైతు పథకం',
    ta: 'விவசாயத் திட்டம்',
    ml: 'കർഷക പദ്ധതി'
};

const SUBSIDY_SCHEDULE_FALLBACKS = {
    en: 'official portal schedule',
    hi: 'आधिकारिक पोर्टल कार्यक्रम',
    kn: 'ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ವೇಳಾಪಟ್ಟಿ',
    te: 'అధికారిక పోర్టల్ షెడ్యూల్',
    ta: 'அதிகாரப்பூர்வ இணையதள அட்டவணை',
    ml: 'ഔദ്യോഗിക പോർട്ടൽ ഷെഡ്യൂൾ'
};

const SUBSIDY_NOTICE_FALLBACKS = {
    en: 'latest official notice',
    hi: 'नवीनतम आधिकारिक सूचना',
    kn: 'ಇತ್ತೀಚಿನ ಅಧಿಕೃತ ಪ್ರಕಟಣೆ',
    te: 'తాజా అధికారిక ప్రకటన',
    ta: 'சமீபத்திய அதிகாரப்பூர்வ அறிவிப்பு',
    ml: 'ഏറ്റവും പുതിയ ഔദ്യോഗിക അറിയിപ്പ്'
};

const SUBSIDY_FEW_DAYS_FALLBACKS = {
    en: 'few',
    hi: 'कुछ',
    kn: 'ಕೆಲವು',
    te: 'కొన్ని',
    ta: 'சில',
    ml: 'കുറച്ച്'
};

const BRAND_PREFIX_I18N = {
    en: 'Krishi Vaani',
    hi: 'कृषि वाणी',
    kn: 'ಕೃಷಿ ವಾಣಿ',
    te: 'కృషి వాణి',
    ta: 'கிருஷி வாணி',
    ml: 'കൃഷി വാണി'
};

const SW_ACTION_LABELS = {
    en: [
        { action: 'view', title: 'View Details' },
        { action: 'dismiss', title: 'Dismiss' }
    ],
    hi: [
        { action: 'view', title: 'विवरण देखें' },
        { action: 'dismiss', title: 'खारिज' }
    ],
    kn: [
        { action: 'view', title: 'ವಿವರ ನೋಡಿ' },
        { action: 'dismiss', title: 'ವಜಾ' }
    ],
    te: [
        { action: 'view', title: 'వివరాలు చూడండి' },
        { action: 'dismiss', title: 'తోసిపుచ్చు' }
    ],
    ta: [
        { action: 'view', title: 'விவரங்கள் பார்க்க' },
        { action: 'dismiss', title: 'நிராகரி' }
    ],
    ml: [
        { action: 'view', title: 'വിശദാംശങ്ങൾ' },
        { action: 'dismiss', title: 'നിരസിക്കുക' }
    ]
};

function getBrandPrefix(lang = 'en') {
    const valid = resolveEffectiveLanguage(lang);
    return BRAND_PREFIX_I18N[valid] || BRAND_PREFIX_I18N.en;
}

function getSwActionLabels(lang = 'en') {
    const valid = resolveEffectiveLanguage(lang);
    return SW_ACTION_LABELS[valid] || SW_ACTION_LABELS.en;
}

const CROP_NAMES_I18N = {
    rice: { en: 'Rice (Paddy)', hi: 'धान', kn: 'ಭತ್ತ', te: 'వరి (ధాన్యం)', ta: 'நெல்', ml: 'നെല്ല്' },
    paddy: { en: 'Paddy', hi: 'धान', kn: 'ಭತ್ತ', te: 'వరి', ta: 'நெல்', ml: 'നെല്ല്' },
    tomato: { en: 'Tomato', hi: 'टमाटर', kn: 'ಟೊಮೆಟೊ', te: 'టమోటా', ta: 'தக்காளி', ml: 'തക്കാളി' },
    wheat: { en: 'Wheat', hi: 'गेहूं', kn: 'ಗೋಧಿ', te: 'గోధుమ', ta: 'கோதுமை', ml: 'ഗോതമ്പ്' },
    potato: { en: 'Potato', hi: 'आलू', kn: 'ಆಲೂಗಡ್ಡೆ', te: 'బంగాళాదుంప', ta: 'உருளைக்கிழங்கு', ml: 'ഉരുളക്കിഴങ്ങ്' },
    onion: { en: 'Onion', hi: 'प्याज', kn: 'ಈರುಳ್ಳಿ', te: 'ఉల్లిపాయ', ta: 'வெங்காயம்', ml: 'സവാള' },
    cotton: { en: 'Cotton', hi: 'कपास', kn: 'ಹತ್ತಿ', te: 'పత్తి', ta: 'பருத்தி', ml: 'പരുത്തി' },
    sugarcane: { en: 'Sugarcane', hi: 'गन्ना', kn: 'ಕಬ್ಬು', te: 'చెరకు', ta: 'கரும்பு', ml: 'കരിമ്പ്' },
    chilli: { en: 'Chilli', hi: 'मिर्च', kn: 'ಮೆಣಸಿನಕಾಯಿ', te: 'మిర్చి', ta: 'மிளகாய்', ml: 'മുളക്' },
    dry_chillies: { en: 'Dry Chillies', hi: 'सूखी मिर्च', kn: 'ಒಣ ಮೆಣಸಿನಕಾಯಿ', te: 'ఎండుమిర్చి', ta: 'காய்ந்த மிளகாய்', ml: 'ഉണക്കമുളക്' },
    ragi: { en: 'Ragi', hi: 'रागी', kn: 'ರಾಗಿ', te: 'రాగి', ta: 'கேழ்வரகு', ml: 'റാഗി' },
    groundnut: { en: 'Groundnut', hi: 'मूंगफली', kn: 'ಶೇಂಗಾ', te: 'వేరుశెనಗ', ta: 'நிலக்கடலை', ml: 'നിലക്കടല' },
    maize: { en: 'Maize', hi: 'मक्का', kn: 'ಮೆಕ್ಕೆಜೋಳ', te: 'మొక్కజొన్న', ta: 'மக்காச்சோளம்', ml: 'ചോളം' },
    mustard: { en: 'Mustard', hi: 'सरसों', kn: 'ಸಾಸಿವೆ', te: 'ఆవాలు', ta: 'கடுகு', ml: 'കടുക്' },
    soybean: { en: 'Soybean', hi: 'सोयाबीन', kn: 'ಸೋಯಾಬೀನ್', te: 'సోయాబీన్', ta: 'சோயாபீன்', ml: 'സോയാബീൻ' },
    banana: { en: 'Banana', hi: 'केला', kn: 'ಬಾಳೆ', te: 'అరటి', ta: 'வாழை', ml: 'വാഴ' },
    sunflower: { en: 'Sunflower', hi: 'सूरजमुखी', kn: 'ಸೂರ್ಯಕಾಂತಿ', te: 'పొద్దుతిరుగుడు', ta: 'சூரியகாந்தி', ml: 'സൂര്യകാന്തി' },
    coconut: { en: 'Coconut', hi: 'नारियल', kn: 'ತೆಂಗು', te: 'కొబ్బరి', ta: 'தேங்காய்', ml: 'തേങ്ങ' },
    turmeric: { en: 'Turmeric', hi: 'हल्दी', kn: 'ಅರಿಶಿನ', te: 'పసుపు', ta: 'மஞ்சள்', ml: 'മഞ്ഞൾ' },
    pepper: { en: 'Black Pepper', hi: 'काली मिर्च', kn: 'ಕಾಳುಮೆಣಸು', te: 'మిరియాలు', ta: 'மிளகு', ml: 'കുരുമുളക്' },
    arecanut: { en: 'Arecanut', hi: 'सुपारी', kn: 'ಅಡಿಕೆ', te: 'పోక (వక్క)', ta: 'பாக்கு', ml: 'അടയ്ക്ക' },
    pomegranate: { en: 'Pomegranate', hi: 'अनार', kn: 'ದಾಳಿಂಬೆ', te: 'దానిమ్మ', ta: 'மாதுளை', ml: 'മാതളനാരങ്ങ' },
    jowar: { en: 'Jowar', hi: 'ज्वार', kn: 'ಜೋಳ', te: 'జొన్నలు', ta: 'சோளம்', ml: 'ചോളം' },
    bajra: { en: 'Bajra', hi: 'बाजरा', kn: 'ಸಜ್ಜೆ', te: 'సజ్జలు', ta: 'கம்பு', ml: 'കമ്പ്' },
    gram: { en: 'Bengal Gram', hi: 'चना', kn: 'ಕಡಲೆ', te: 'శనగలు', ta: 'கொண்டைக்கடலை', ml: 'കടല' },
    garlic: { en: 'Garlic', hi: 'लहसुन', kn: 'ಬೆಳ್ಳುಳ್ಳಿ', te: 'వెల్లుల్లి', ta: 'பூண்டு', ml: 'വെളുത്തുള്ളി' },
    ginger: { en: 'Ginger', hi: 'अदरक', kn: 'ಶುಂಠಿ', te: 'అల్లం', ta: 'இஞ்சி', ml: 'ഇഞ്ചി' },
    brinjal: { en: 'Brinjal', hi: 'बैंगन', kn: 'ಬದನೆಕಾಯಿ', te: 'వంకాయ', ta: 'கத்திரிக்காய்', ml: 'വഴുതനങ്ങ' },
    cabbage: { en: 'Cabbage', hi: 'पत्ता गोभी', kn: 'ಎಲೆಕೋಸು', te: 'క్యాబేజీ', ta: 'முட்டைக்கோஸ்', ml: 'കാബേജ്' },
    cauliflower: { en: 'Cauliflower', hi: 'फूलगोभी', kn: 'ಹೂಕೋಸು', te: 'కాలిఫ్లవర్', ta: 'காலிஃபிளவர்', ml: 'കോളിഫ്ലവർ' },
    okra: { en: 'Okra (Bhindi)', hi: 'भिंडी', kn: 'ಬೆಂಡೆಕಾಯಿ', te: 'బెండకాయ', ta: 'வெண்டைக்காய்', ml: 'വെണ്ടയ്ക്ക' },
    arhar: { en: 'Arhar (Tur)', hi: 'अरहर (तूर)', kn: 'ತೊಗರಿ', te: 'కందులు', ta: 'துவரை', ml: 'തുവര' },
    moong: { en: 'Green Gram', hi: 'मूंग', kn: 'ಹೆಸರುಕಾಳು', te: 'పెసలు', ta: 'பச்சைப்பயறு', ml: 'ചെറുപയർ' },
    urad: { en: 'Black Gram', hi: 'उड़द', kn: 'ಉದ್ದಿನಕಾಳು', te: 'మినుములు', ta: 'உளுந்து', ml: 'ഉഴുന്ന്' },
    mango: { en: 'Mango', hi: 'आम', kn: 'ಮಾವು', te: 'మామిడి', ta: 'மாம்பழம்', ml: 'മാങ്ങ' },
    apple: { en: 'Apple', hi: 'सेब', kn: 'ಸೇಬು', te: 'ఆపిల్', ta: 'ஆப்பிள்', ml: 'ആപ്പിൾ' }
};

const CROP_ALIAS_MAP = {
    rice: 'rice',
    'rice (paddy)': 'rice',
    paddy: 'paddy',
    'paddy (dhan)': 'paddy',
    'paddy(dhan)(common)': 'paddy',
    tomato: 'tomato',
    wheat: 'wheat',
    potato: 'potato',
    onion: 'onion',
    cotton: 'cotton',
    sugarcane: 'sugarcane',
    chilli: 'chilli',
    chillies: 'chilli',
    'green chilli': 'chilli',
    'dry chillies': 'dry_chillies',
    'chilli red': 'dry_chillies',
    ragi: 'ragi',
    'ragi (finger millet)': 'ragi',
    groundnut: 'groundnut',
    peanut: 'groundnut',
    maize: 'maize',
    corn: 'maize',
    mustard: 'mustard',
    soybean: 'soybean',
    soyabean: 'soybean',
    banana: 'banana',
    sunflower: 'sunflower',
    coconut: 'coconut',
    turmeric: 'turmeric',
    pepper: 'pepper',
    'black pepper': 'pepper',
    arecanut: 'arecanut',
    'arecanut(betelnut/supari)': 'arecanut',
    pomegranate: 'pomegranate',
    jowar: 'jowar',
    bajra: 'bajra',
    gram: 'gram',
    'bengal gram': 'gram',
    garlic: 'garlic',
    ginger: 'ginger',
    brinjal: 'brinjal',
    cabbage: 'cabbage',
    cauliflower: 'cauliflower',
    okra: 'okra',
    bhindi: 'okra',
    arhar: 'arhar',
    moong: 'moong',
    urad: 'urad',
    mango: 'mango',
    apple: 'apple'
};

function localizeCropName(rawCrop, lang = 'en') {
    if (!rawCrop) return '';
    const clean = String(rawCrop).trim();
    if (!clean || clean.toLowerCase() === 'crop') return '';
    const validLang = resolveEffectiveLanguage(lang);
    const normFull = clean.toLowerCase();
    const normBase = normFull.replace(/\([^)]*\)/g, '').trim();
    const canonical = CROP_ALIAS_MAP[normFull] || CROP_ALIAS_MAP[normBase] || null;
    if (canonical && CROP_NAMES_I18N[canonical]) {
        if (validLang === 'en') {
            return clean;
        }
        return CROP_NAMES_I18N[canonical][validLang] || CROP_NAMES_I18N[canonical].en;
    }
    return clean;
}

const RISK_LABELS_I18N = {
    humidity_high: {
        en: 'fungal / humidity disease',
        hi: 'फफूंद / नमी जनित रोग',
        kn: 'ಶಿಲೀಂಧ್ರ / ತೇವಾಂಶ ರೋಗ',
        te: 'శిలీంధ్ర / తేమ తెగులు',
        ta: 'பூஞ்சை / ஈரப்பத நோய்',
        ml: 'കുമിൾ / ഈർപ്പം മൂലമുള്ള രോഗം'
    },
    fungal_risk: {
        en: 'fungal disease',
        hi: 'फफूंद रोग',
        kn: 'ಶಿಲೀಂಧ್ರ ರೋಗ',
        te: 'శిలీంధ్ర తెగులు',
        ta: 'பூஞ்சை நோய்',
        ml: 'കുമിൾ രോഗ'
    },
    temp_high: {
        en: 'heat stress',
        hi: 'लू / गर्मी का तनाव',
        kn: 'ಉಷ್ಣ ಒತ್ತಡ',
        te: 'ఉష్ణోగ్రత ఒత్తిడి',
        ta: 'வெப்ப அழுத்தம்',
        ml: 'ഉഷ്ണ സമ്മർദ്ദം'
    },
    temp_low: {
        en: 'cold stress',
        hi: 'शीत तनाव',
        kn: 'ಶೀತ ಒತ್ತಡ',
        te: 'చలి ఒత్తిడి',
        ta: 'குளிர் அழுத்தம்',
        ml: 'ശൈത്യ സമ്മർദ്ദം'
    },
    wind_high: {
        en: 'wind lodging',
        hi: 'तेज़ हवा से गिरने',
        kn: 'ಗಾಳಿಯಿಂದ ಬೆಳೆ ಬೀಳುವ',
        te: 'గాలికి పంట పడిపోయే',
        ta: 'காற்றால் பயிர் சாயும்',
        ml: 'കാറ്റിൽ വിള വീഴുന്ന'
    },
    heavy_rain: {
        en: 'heavy rain / waterlogging',
        hi: 'भारी बारिश / जलभराव',
        kn: 'ಭಾರಿ ಮಳೆ / ನೀರು ನಿಲ್ಲುವ',
        te: 'భారీ వర్షం / నీటి నిల్వ',
        ta: 'கனமழை / நீர் தேங்கும்',
        ml: 'കനത്ത മഴ / വെള്ളക്കെട്ട്'
    },
    waterlogging: {
        en: 'waterlogging',
        hi: 'जलभराव',
        kn: 'ನೀರು ನಿಲ್ಲುವ',
        te: 'నీరు నిలిచే',
        ta: 'நீர் தேங்கும்',
        ml: 'വെള്ളക്കെട്ട്'
    },
    blast_disease: {
        en: 'blast disease',
        hi: 'ब्लास्ट रोग',
        kn: 'ಬೆಂಕಿ ರೋಗ',
        te: 'అగ్గి తెగులు',
        ta: 'குலை நோய்',
        ml: 'ബ്ലാസ്റ്റ് രോഗം'
    },
    rust_disease: {
        en: 'rust disease',
        hi: 'रतुआ रोग',
        kn: 'ತುಕ್ಕು ರೋಗ',
        te: 'తుప్పు తెగులు',
        ta: 'துரு நோய்',
        ml: 'തുരുമ്പ് രോഗം'
    },
    field_risk: {
        en: 'field stress',
        hi: 'खेत जोखिम',
        kn: 'ಬೆಳೆ ಅಪಾಯ',
        te: 'పంట ముప్పు',
        ta: 'பயிர் அபாயம்',
        ml: 'വിള അപകടം'
    },
    moderate_rain: {
        en: 'moderate rain',
        hi: 'मध्यम बारिश',
        kn: 'ಸಾಧಾರಣ ಮಳೆ',
        te: 'మోస్తరు వర్షం',
        ta: 'மிதமான மழை',
        ml: 'മിതമായ മഴ'
    },
    extreme_rain: {
        en: 'torrential rain',
        hi: 'अत्यधिक बारिश',
        kn: 'ಅತಿ ಭಾರಿ ಮಳೆ',
        te: 'అతి భారీ వర్షం',
        ta: 'மிக தீவிர மழை',
        ml: 'അതിതീവ്ര മഴ'
    },
    cyclone: {
        en: 'severe storm',
        hi: 'चक्रवात / तूफान',
        kn: 'ಚಂಡಮಾರುತ / ಬಿರುಗಾಳಿ',
        te: 'తుఫాను / తీవ్ర గాలుల',
        ta: 'புயல் / சூறாவளி',
        ml: 'ചുഴലിക്കാറ്റ് / കൊടുങ്കാറ്റ്'
    },
    irrigation_advice: {
        en: 'dry soil stress',
        hi: 'मिट्टी की नमी की कमी',
        kn: 'ಮಣ್ಣಿನ ತೇವಾಂಶ ಕೊರತೆ',
        te: 'నేల తేమ లోపం',
        ta: 'மண் ஈரப்பத குறைபாடு',
        ml: 'മണ്ണിലെ ഈർപ്പക്കുറവ്'
    },
    crop_disease_risk: {
        en: 'plant disease',
        hi: 'फसल रोग',
        kn: 'ಬೆಳೆ ರೋಗ',
        te: 'పంట తెగులు',
        ta: 'பயிர் நோய்',
        ml: 'വിള രോഗ'
    },
    blight_disease: {
        en: 'leaf blight',
        hi: 'पत्ती झुलसा रोग',
        kn: 'ಎಲೆ ಬ್ಲೈಟ್ ರೋಗ',
        te: 'ఆకు ఎండు తెగులు',
        ta: 'இலை கருகல் நோய்',
        ml: 'ഇലപ്പുള്ളി രോഗം'
    },
    pest_risk: {
        en: 'pest infestation',
        hi: 'कीट प्रकोप',
        kn: 'ಕೀಟ ಬಾಧೆ',
        te: 'పురుగు / కీటక',
        ta: 'பூச்சித் தாக்குதல்',
        ml: 'കീടബാധ'
    }
};

const RISK_ALIAS_TO_CANONICAL = {
    humidity_high: 'humidity_high',
    'fungal / humidity disease': 'humidity_high',
    'fungal/humidity disease': 'humidity_high',
    fungal_risk: 'fungal_risk',
    'fungal disease': 'fungal_risk',
    'fungal disease risk': 'fungal_risk',
    temp_high: 'temp_high',
    heat_stress: 'temp_high',
    heatwave: 'temp_high',
    weather_heat: 'temp_high',
    'heat stress': 'temp_high',
    temp_low: 'temp_low',
    cold_stress: 'temp_low',
    frost: 'temp_low',
    'cold stress': 'temp_low',
    wind_high: 'wind_high',
    wind_lodging: 'wind_high',
    strong_wind: 'wind_high',
    weather_wind: 'wind_high',
    'wind lodging': 'wind_high',
    heavy_rain: 'heavy_rain',
    rain_heavy: 'heavy_rain',
    weather_rain: 'heavy_rain',
    'heavy rain / waterlogging': 'heavy_rain',
    'heavy rain/waterlogging': 'heavy_rain',
    moderate_rain: 'moderate_rain',
    rain_moderate: 'moderate_rain',
    weather_rain_moderate: 'moderate_rain',
    extreme_rain: 'extreme_rain',
    rain_extreme: 'extreme_rain',
    torrential_rain: 'extreme_rain',
    weather_rain_extreme: 'extreme_rain',
    cyclone: 'cyclone',
    severe_storm: 'cyclone',
    weather_cyclone: 'cyclone',
    waterlogging: 'waterlogging',
    water_logging: 'waterlogging',
    irrigation: 'irrigation_advice',
    irrigation_advice: 'irrigation_advice',
    soil_moisture_low: 'irrigation_advice',
    dry_spell: 'irrigation_advice',
    crop_disease_risk: 'crop_disease_risk',
    disease_risk: 'crop_disease_risk',
    blast_disease: 'blast_disease',
    blast: 'blast_disease',
    'blast disease': 'blast_disease',
    rust_disease: 'rust_disease',
    rust: 'rust_disease',
    'rust disease': 'rust_disease',
    blight_disease: 'blight_disease',
    blight: 'blight_disease',
    'leaf blight': 'blight_disease',
    pest_risk: 'pest_risk',
    pest: 'pest_risk',
    'pest infestation': 'pest_risk',
    field_risk: 'field_risk',
    'field risk': 'field_risk',
    'field stress': 'field_risk'
};

/**
 * Detect internal enum-like tokens (UPPER_SNAKE_CASE or snake_case) that must never be shown raw to farmers.
 */
function isRawEnumIdentifier(val) {
    const s = val != null ? String(val).trim() : '';
    if (!s) return false;
    return /^(?:[A-Z][A-Z0-9_]{2,}|[a-z][a-z0-9]*(?:_[a-z0-9]+)+)$/.test(s);
}

/**
 * Resolve any canonical condition/risk/template enum into a structured notification templateKey.
 */
function resolveConditionTemplateKey(rawCondition, cleanMessage = '') {
    const norm = rawCondition != null ? String(rawCondition).trim().toUpperCase() : '';
    if (norm) {
        if (norm === 'IRRIGATION_ADVICE' || norm === 'IRRIGATION' || norm === 'SOIL_MOISTURE_LOW' || norm === 'DRY_SPELL') return 'IRRIGATION_ADVICE';
        if (norm === 'WEATHER_RAIN_MODERATE' || norm === 'MODERATE_RAIN' || norm === 'RAIN_MODERATE') return 'WEATHER_RAIN_MODERATE';
        if (norm === 'WEATHER_RAIN_EXTREME' || norm === 'EXTREME_RAIN' || norm === 'RAIN_EXTREME' || norm === 'TORRENTIAL_RAIN') return 'WEATHER_RAIN_EXTREME';
        if (norm === 'WEATHER_RAIN' || norm === 'HEAVY_RAIN' || norm === 'RAIN_HEAVY' || norm === 'RAINFALL') return 'WEATHER_RAIN';
        if (norm === 'WEATHER_HEAT' || norm === 'TEMP_HIGH' || norm === 'HEAT_STRESS' || norm === 'HEATWAVE') return 'WEATHER_HEAT';
        if (norm === 'WEATHER_WIND' || norm === 'WIND_HIGH' || norm === 'WIND_LODGING' || norm === 'STRONG_WIND') return 'WEATHER_WIND';
        if (norm === 'WEATHER_CYCLONE' || norm === 'CYCLONE' || norm === 'SEVERE_STORM') return 'WEATHER_CYCLONE';
        if (norm === 'CROP_DISEASE_RISK' || norm === 'HUMIDITY_HIGH' || norm === 'FUNGAL_RISK' || norm === 'BLAST_DISEASE' ||
            norm === 'RUST_DISEASE' || norm === 'BLIGHT_DISEASE' || norm === 'BLIGHT' || norm === 'PEST_RISK' || norm === 'PEST' ||
            norm === 'TEMP_LOW' || norm === 'COLD_STRESS' || norm === 'FROST' || norm === 'WATERLOGGING' || norm === 'WATER_LOGGING' ||
            norm === 'DISEASE_RISK' || norm === 'FIELD_RISK') {
            return 'CROP_DISEASE_RISK';
        }
        if (Object.prototype.hasOwnProperty.call(NOTIFICATION_TEMPLATES, norm)) {
            return norm;
        }
        if (isRawEnumIdentifier(rawCondition)) {
            return 'CROP_DISEASE_RISK';
        }
    }

    const msg = String(cleanMessage || '');
    if (/(irrigat|soil moisture)/i.test(msg)) return 'IRRIGATION_ADVICE';
    if (/(torrential|extreme rain)/i.test(msg)) return 'WEATHER_RAIN_EXTREME';
    if (/(moderate rain)/i.test(msg)) return 'WEATHER_RAIN_MODERATE';
    if (/(heavy rain)/i.test(msg)) return 'WEATHER_RAIN';
    if (/(cyclone|severe storm)/i.test(msg)) return 'WEATHER_CYCLONE';
    if (/(heatwave|extreme heat|high heat)/i.test(msg)) return 'WEATHER_HEAT';
    if (/(strong wind|wind speed|gale)/i.test(msg)) return 'WEATHER_WIND';
    if (/(leaf|blight|blast|rust|fungal|bacterial|spot|pest|disease|humidity|cold|frost|waterlog)/i.test(msg)) return 'CROP_DISEASE_RISK';
    return null;
}

/**
 * Replace any known internal enum tokens embedded inside custom text with natural translated phrases.
 */
function replaceKnownEnumsInText(text, lang = 'en') {
    const validLang = resolveEffectiveLanguage(lang);
    let out = String(text || '');
    if (!out) return out;
    out = out.replace(/\b([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)\b/g, (token) => {
        const canonical = RISK_ALIAS_TO_CANONICAL[token.toLowerCase()];
        if (canonical && RISK_LABELS_I18N[canonical]) {
            return RISK_LABELS_I18N[canonical][validLang] || RISK_LABELS_I18N[canonical].en;
        }
        if (isRawEnumIdentifier(token)) {
            return RISK_LABELS_I18N.crop_disease_risk[validLang] || 'plant disease';
        }
        return token;
    });
    return out;
}

/**
 * Resolve a crop/weather risk label into the recipient's target language.
 * Preserves custom native-script labels if already localized and never leaks raw enum identifiers.
 */
function localizeRiskLabel(rawRisk, lang = 'en', condition = null) {
    const validLang = resolveEffectiveLanguage(lang);
    const cleanRisk = rawRisk != null ? String(rawRisk).trim() : '';
    const cleanCond = condition != null ? String(condition).trim().toLowerCase() : '';

    const canonical = (cleanRisk && RISK_ALIAS_TO_CANONICAL[cleanRisk.toLowerCase()])
        || (cleanCond && RISK_ALIAS_TO_CANONICAL[cleanCond])
        || null;

    if (canonical && RISK_LABELS_I18N[canonical]) {
        if (validLang === 'en' && cleanRisk && !RISK_LABELS_I18N[cleanRisk] &&
            !RISK_ALIAS_TO_CANONICAL[cleanRisk.toLowerCase()] && !isRawEnumIdentifier(cleanRisk)) {
            return cleanRisk;
        }
        return RISK_LABELS_I18N[canonical][validLang] || RISK_LABELS_I18N[canonical].en;
    }

    if (cleanRisk && cleanRisk.toLowerCase() !== 'disease' && !isRawEnumIdentifier(cleanRisk)) {
        return cleanRisk;
    }
    return (RISK_LABELS_I18N.crop_disease_risk && RISK_LABELS_I18N.crop_disease_risk[validLang]) || RISK_FALLBACKS[validLang] || 'disease';
}

// Raw base templates with variants
const NOTIFICATION_TEMPLATES = {
    // ---------------------------------------------------------
    // 1. Weather Alerts
    // ---------------------------------------------------------
    WEATHER_RAIN: {
        severity: 'WARNING',
        en: {
            title: '🌧️ Heavy Rain Alert',
            withRain: 'Heavy rain ({rainfall}mm) expected in {district} within {hours}h. Postpone spraying, cover harvested grain.',
            noRain: 'Heavy rain expected in {district} within {hours}h. Postpone spraying, cover harvested grain.',
            noDistrictWithRain: 'Heavy rain ({rainfall}mm) expected in your area within {hours}h. Postpone spraying, cover harvested grain.',
            noDistrictNoRain: 'Heavy rain expected in your area within {hours}h. Postpone spraying, cover harvested grain.',
            noDistrict: 'Heavy rain expected in your area within {hours}h. Postpone spraying, cover harvested grain.'
        },
        hi: {
            title: '🌧️ भारी बारिश की चेतावनी',
            withRain: '{district} में {hours} घंटे में भारी बारिश ({rainfall}mm) संभव। छिड़काव रोकें, कटी फसल ढकें।',
            noRain: '{district} में {hours} घंटे में भारी बारिश संभव। छिड़काव रोकें, कटी फसल ढकें।',
            noDistrictWithRain: 'आपके क्षेत्र में {hours} घंटे में भारी बारिश ({rainfall}mm) संभव। छिड़काव रोकें, कटी फसल ढकें।',
            noDistrictNoRain: 'आपके क्षेत्र में {hours} घंटे में भारी बारिश संभव। छिड़काव रोकें, कटी फसल ढकें।',
            noDistrict: 'आपके क्षेत्र में {hours} घंटे में भारी बारिश संभव। छिड़काव रोकें, कटी फसल ढकें।'
        },
        kn: {
            title: '🌧️ ಭಾರಿ ಮಳೆ ಎಚ್ಚರಿಕೆ',
            withRain: '{district} ನಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ({rainfall}mm) ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ.',
            noRain: '{district} ನಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ.',
            noDistrictWithRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ({rainfall}mm) ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ.',
            noDistrictNoRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ.'
        },
        te: {
            title: '🌧️ భారీ వర్ష హెచ్చరిక',
            withRain: '{district} లో {hours} గంటల్లో భారీ వర్షం ({rainfall}mm) అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి.',
            noRain: '{district} లో {hours} గంటల్లో భారీ వర్షం అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి.',
            noDistrictWithRain: 'మీ ప్రాంతంలో {hours} గంటల్లో భారీ వర్షం ({rainfall}mm) అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి.',
            noDistrictNoRain: 'మీ ప్రాంతంలో {hours} గంటల్లో భారీ వర్షం అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి.',
            noDistrict: 'మీ ప్రాంతంలో {hours} గంటల్లో భారీ వర్షం అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి.'
        },
        ta: {
            title: '🌧️ கனமழை எச்சரிக்கை',
            withRain: '{district} இல் {hours} மணி நேரத்தில் கனமழை ({rainfall}mm) வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்.',
            noRain: '{district} இல் {hours} மணி நேரத்தில் கனமழை வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்.',
            noDistrictWithRain: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் கனமழை ({rainfall}mm) வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்.',
            noDistrictNoRain: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் கனமழை வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்.',
            noDistrict: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் கனமழை வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்.'
        },
        ml: {
            title: '🌧️ കനത്ത മഴ മുന്നറിയിപ്പ്',
            withRain: '{district} ൽ {hours} മണിക്കൂറിൽ കനത്ത മഴ ({rainfall}mm) സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക.',
            noRain: '{district} ൽ {hours} മണിക്കൂറിൽ കനത്ത മഴ സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക.',
            noDistrictWithRain: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ കനത്ത മഴ ({rainfall}mm) സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക.',
            noDistrictNoRain: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ കനത്ത മഴ സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ കനത്ത മഴ സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക.'
        }
    },

    WEATHER_RAIN_MODERATE: {
        severity: 'ADVISORY',
        en: {
            title: '🌧️ Rain Expected',
            withRain: 'Rain ({rainfall}mm) expected in {district} within {hours}h. Plan irrigation and spraying accordingly.',
            noRain: 'Rain expected in {district} within {hours}h. Plan irrigation and spraying accordingly.',
            noDistrictWithRain: 'Rain ({rainfall}mm) expected in your area within {hours}h. Plan irrigation and spraying accordingly.',
            noDistrictNoRain: 'Rain expected in your area within {hours}h. Plan irrigation and spraying accordingly.',
            noDistrict: 'Rain expected in your area within {hours}h. Plan irrigation and spraying accordingly.'
        },
        hi: {
            title: '🌧️ बारिश की संभावना',
            withRain: '{district} में {hours} घंटे में बारिश ({rainfall}mm) संभव। सिंचाई और छिड़काव की योजना बनाएं।',
            noRain: '{district} में {hours} घंटे में बारिश संभव। सिंचाई और छिड़काव की योजना बनाएं।',
            noDistrictWithRain: 'आपके क्षेत्र में {hours} घंटे में बारिश ({rainfall}mm) संभव। सिंचाई और छिड़काव की योजना बनाएं।',
            noDistrictNoRain: 'आपके क्षेत्र में {hours} घंटे में बारिश संभव। सिंचाई और छिड़काव की योजना बनाएं।',
            noDistrict: 'आपके क्षेत्र में {hours} घंटे में बारिश संभव। सिंचाई और छिड़काव की योजना बनाएं।'
        },
        kn: {
            title: '🌧️ ಮಳೆ ಮುನ್ಸೂಚನೆ',
            withRain: '{district} ನಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಮಳೆ ({rainfall}mm) ನಿರೀಕ್ಷೆ. ನೀರಾವರಿ ಹಾಗೂ ಸಿಂಪಡಣೆಯನ್ನು ಯೋಜಿಸಿ.',
            noRain: '{district} ನಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ನೀರಾವರಿ ಹಾಗೂ ಸಿಂಪಡಣೆಯನ್ನು ಯೋಜಿಸಿ.',
            noDistrictWithRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಮಳೆ ({rainfall}mm) ನಿರೀಕ್ಷೆ. ನೀರಾವರಿ ಹಾಗೂ ಸಿಂಪಡಣೆಯನ್ನು ಯೋಜಿಸಿ.',
            noDistrictNoRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ನೀರಾವರಿ ಹಾಗೂ ಸಿಂಪಡಣೆಯನ್ನು ಯೋಜಿಸಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ನೀರಾವರಿ ಹಾಗೂ ಸಿಂಪಡಣೆಯನ್ನು ಯೋಜಿಸಿ.'
        },
        te: {
            title: '🌧️ వర్ష సూచన',
            withRain: '{district} లో {hours} గంటల్లో వర్షం ({rainfall}mm) అవకాశం. నీటిపారుదల మరియు పిచికారీ ప్రణాళిక చేయండి.',
            noRain: '{district} లో {hours} గంటల్లో వర్షం అవకాశం. నీటిపారుదల మరియు పిచికారీ ప్రణాళిక చేయండి.',
            noDistrictWithRain: 'మీ ప్రాంతంలో {hours} గంటల్లో వర్షం ({rainfall}mm) అవకాశం. నీటిపారుదల మరియు పిచికారీ ప్రణాళిక చేయండి.',
            noDistrictNoRain: 'మీ ప్రాంతంలో {hours} గంటల్లో వర్షం అవకాశం. నీటిపారుదల మరియు పిచికారీ ప్రణాళిక చేయండి.',
            noDistrict: 'మీ ప్రాంతంలో {hours} గంటల్లో వర్షం అవకాశం. నీటిపారుదల మరియు పిచికారీ ప్రణాళిక చేయండి.'
        },
        ta: {
            title: '🌧️ மழை எதிர்பார்ப்பு',
            withRain: '{district} இல் {hours} மணி நேரத்தில் மழை ({rainfall}mm) வாய்ப்பு. பாசனம் மற்றும் தெளிப்பை திட்டமிடுங்கள்.',
            noRain: '{district} இல் {hours} மணி நேரத்தில் மழை வாய்ப்பு. பாசனம் மற்றும் தெளிப்பை திட்டமிடுங்கள்.',
            noDistrictWithRain: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் மழை ({rainfall}mm) வாய்ப்பு. பாசனம் மற்றும் தெளிப்பை திட்டமிடுங்கள்.',
            noDistrictNoRain: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் மழை வாய்ப்பு. பாசனம் மற்றும் தெளிப்பை திட்டமிடுங்கள்.',
            noDistrict: 'உங்கள் பகுதியில் {hours} மணி நேரத்தில் மழை வாய்ப்பு. பாசனம் மற்றும் தெளிப்பை திட்டமிடுங்கள்.'
        },
        ml: {
            title: '🌧️ മഴ സാധ്യത',
            withRain: '{district} ൽ {hours} മണിക്കൂറിൽ മഴ ({rainfall}mm) സാധ്യത. നനയ്ക്കലും തളിക്കലും ക്രമീകരിക്കുക.',
            noRain: '{district} ൽ {hours} മണിക്കൂറിൽ മഴ സാധ്യത. നനയ്ക്കലും തളിക്കലും ക്രമീകരിക്കുക.',
            noDistrictWithRain: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ മഴ ({rainfall}mm) സാധ്യത. നനയ്ക്കലും തളിക്കലും ക്രമീകരിക്കുക.',
            noDistrictNoRain: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ മഴ സാധ്യത. നനയ്ക്കലും തളിക്കലും ക്രമീകരിക്കുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ മഴ സാധ്യത. നനയ്ക്കലും തളിക്കലും ക്രമീകരിക്കുക.'
        }
    },

    WEATHER_RAIN_EXTREME: {
        severity: 'CRITICAL',
        en: {
            title: '🚨 Torrential Rain Alert',
            withRain: 'Extreme rainfall ({rainfall}mm) expected in {district}. High risk of waterlogging. Secure crops and drainage immediately.',
            noRain: 'Extreme torrential rainfall expected in {district}. High risk of waterlogging. Secure crops and drainage immediately.',
            noDistrictWithRain: 'Extreme rainfall ({rainfall}mm) expected in your area. High risk of waterlogging. Secure crops and drainage immediately.',
            noDistrictNoRain: 'Extreme torrential rainfall expected in your area. High risk of waterlogging. Secure crops and drainage immediately.',
            noDistrict: 'Extreme torrential rainfall expected in your area. High risk of waterlogging. Secure crops and drainage immediately.'
        },
        hi: {
            title: '🚨 अत्यधिक भारी बारिश की चेतावनी',
            withRain: '{district} में अत्यधिक भारी बारिश ({rainfall}mm) की आशंका। जलभराव का खतरा। जल निकासी सुनिश्चित करें।',
            noRain: '{district} में अत्यधिक भारी बारिश की आशंका। जलभराव का खतरा। जल निकासी सुनिश्चित करें।',
            noDistrictWithRain: 'आपके क्षेत्र में अत्यधिक भारी बारिश ({rainfall}mm) की आशंका। जलभराव का खतरा। जल निकासी सुनिश्चित करें।',
            noDistrictNoRain: 'आपके क्षेत्र में अत्यधिक भारी बारिश की आशंका। जलभराव का खतरा। जल निकासी सुनिश्चित करें।',
            noDistrict: 'आपके क्षेत्र में अत्यधिक भारी बारिश की आशंका। जलभराव का खतरा। जल निकासी सुनिश्चित करें।'
        },
        kn: {
            title: '🚨 ಅತಿ ಭಾರಿ ಮಳೆ ಎಚ್ಚರಿಕೆ',
            withRain: '{district} ನಲ್ಲಿ ಅತಿ ಭಾರಿ ಮಳೆ ({rainfall}mm) ಸಾಧ್ಯತೆ. ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.',
            noRain: '{district} ನಲ್ಲಿ ಅತಿ ಭಾರಿ ಮಳೆ ಸಾಧ್ಯತೆ. ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.',
            noDistrictWithRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಅತಿ ಭಾರಿ ಮಳೆ ({rainfall}mm) ಸಾಧ್ಯತೆ. ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.',
            noDistrictNoRain: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಅತಿ ಭಾರಿ ಮಳೆ ಸಾಧ್ಯತೆ. ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಅತಿ ಭಾರಿ ಮಳೆ ಸಾಧ್ಯತೆ. ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.'
        },
        te: {
            title: '🚨 అతి భారీ వర్ష హెచ్చరిక',
            withRain: '{district} లో అతి భారీ వర్షం ({rainfall}mm) అవకాశం. పంట పొలాల్లో నీరు నిలవకుండా కాలువలు తీయండి.',
            noRain: '{district} లో అతి భారీ వర్షం అవకాశం. పంట పొలాల్లో నీరు నిలవకుండా కాలువలు తీయండి.',
            noDistrictWithRain: 'మీ ప్రాంతంలో అతి భారీ వర్షం ({rainfall}mm) అవకాశం. పంట పొలాల్లో నీరు నిలవకుండా కాలువలు తీయండి.',
            noDistrictNoRain: 'మీ ప్రాంతంలో అతి భారీ వర్షం అవకాశం. పంట పొలాల్లో నీరు నిలవకుండా కాలువలు తీయండి.',
            noDistrict: 'మీ ప్రాంతంలో అతి భారీ వర్షం అవకాశం. పంట పొలాల్లో నీరు నిలవకుండా కాలువలు తీయండి.'
        },
        ta: {
            title: '🚨 மிக தீவிர கனமழை எச்சரிக்கை',
            withRain: '{district} இல் மிக தீவிர கனமழை ({rainfall}mm) வாய்ப்பு. விளைநிலங்களில் வடிகால் வசதி செய்யுங்கள்.',
            noRain: '{district} இல் மிக தீவிர கனமழை வாய்ப்பு. விளைநிலங்களில் வடிகால் வசதி செய்யுங்கள்.',
            noDistrictWithRain: 'உங்கள் பகுதியில் மிக தீவிர கனமழை ({rainfall}mm) வாய்ப்பு. விளைநிலங்களில் வடிகால் வசதி செய்யுங்கள்.',
            noDistrictNoRain: 'உங்கள் பகுதியில் மிக தீவிர கனமழை வாய்ப்பு. விளைநிலங்களில் வடிகால் வசதி செய்யுங்கள்.',
            noDistrict: 'உங்கள் பகுதியில் மிக தீவிர கனமழை வாய்ப்பு. விளைநிலங்களில் வடிகால் வசதி செய்யுங்கள்.'
        },
        ml: {
            title: '🚨 അതിതീവ്ര മഴ മുന്നറിയിപ്പ്',
            withRain: '{district} ൽ അതിതീവ്ര മഴ ({rainfall}mm) സാധ്യത. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ കീറുക.',
            noRain: '{district} ൽ അതിതീവ്ര മഴ സാധ്യത. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ കീറുക.',
            noDistrictWithRain: 'നിങ്ങളുടെ പ്രദേശത്ത് അതിതീവ്ര മഴ ({rainfall}mm) സാധ്യത. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ കീറുക.',
            noDistrictNoRain: 'നിങ്ങളുടെ പ്രദേശത്ത് അതിതീവ്ര മഴ സാധ്യത. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ കീറുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് അതിതീവ്ര മഴ സാധ്യത. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ കീറുക.'
        }
    },

    WEATHER_HEAT: {
        severity: 'WARNING',
        en: {
            title: '🌡️ Extreme Heat Warning',
            withTemp: '{district}: temperature may reach {temp}°C today. See recommended steps in the app.',
            noTemp: '{district}: extreme heat expected today. See recommended steps in the app.',
            noDistrictWithTemp: 'Temperature may reach {temp}°C today in your area. See recommended steps in the app.',
            noDistrictNoTemp: 'Extreme heat expected today in your area. See recommended steps in the app.',
            noDistrict: 'Extreme heat expected today in your area. See recommended steps in the app.'
        },
        hi: {
            title: '🌡️ अत्यधिक गर्मी की चेतावनी',
            withTemp: '{district}: आज तापमान {temp}°C तक संभव। ऐप में अनुशंसित उपाय देखें।',
            noTemp: '{district}: आज अत्यधिक गर्मी संभव। ऐप में अनुशंसित उपाय देखें।',
            noDistrictWithTemp: 'आपके क्षेत्र में आज तापमान {temp}°C तक संभव। ऐप में अनुशंसित उपाय देखें।',
            noDistrictNoTemp: 'आपके क्षेत्र में आज अत्यधिक गर्मी संभव। ऐप में अनुशंसित उपाय देखें।',
            noDistrict: 'आपके क्षेत्र में आज अत्यधिक गर्मी संभव। ऐप में अनुशंसित उपाय देखें।'
        },
        kn: {
            title: '🌡️ ತೀವ್ರ ಶಾಖ ಎಚ್ಚರಿಕೆ',
            withTemp: '{district}: ಇಂದು {temp}°C ತಲುಪಬಹುದು. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noTemp: '{district}: ಇಂದು ತೀವ್ರ ಶಾಖದ ನಿರೀಕ್ಷೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictWithTemp: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು {temp}°C ತಲುಪಬಹುದು. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictNoTemp: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು ತೀವ್ರ ಶಾಖದ ನಿರೀಕ್ಷೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು ತೀವ್ರ ಶಾಖದ ನಿರೀಕ್ಷೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.'
        },
        te: {
            title: '🌡️ తీవ్ర ఉష్ణ హెచ్చరిక',
            withTemp: '{district}: ఈరోజు {temp}°C వరకు ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noTemp: '{district}: ఈరోజు తీవ్ర ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictWithTemp: 'మీ ప్రాంతంలో ఈరోజు {temp}°C వరకు ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictNoTemp: 'మీ ప్రాంతంలో ఈరోజు తీవ్ర ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrict: 'మీ ప్రాంతంలో ఈరోజు తీవ్ర ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.'
        },
        ta: {
            title: '🌡️ கடும் வெப்ப எச்சரிக்கை',
            withTemp: '{district}: இன்று {temp}°C வரை வெப்பம் அதிகரிக்கலாம். பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noTemp: '{district}: இன்று கடும் வெப்பம் எதிர்பார்க்கப்படுகிறது. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictWithTemp: 'உங்கள் பகுதியில் இன்று {temp}°C வரை வெப்பம் அதிகரிக்கலாம். பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictNoTemp: 'உங்கள் பகுதியில் இன்று கடும் வெப்பம் எதிர்பார்க்கப்படுகிறது. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrict: 'உங்கள் பகுதியில் இன்று கடும் வெப்பம் எதிர்பார்க்கப்படுகிறது. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.'
        },
        ml: {
            title: '🌡️ കഠിന ചൂട് മുന്നറിയിപ്പ്',
            withTemp: '{district}: ഇന്ന് {temp}°C വരെ ചൂട് ഉയരാം. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noTemp: '{district}: ഇന്ന് കഠിന ചൂട് സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictWithTemp: 'നിങ്ങളുടെ പ്രദേശത്ത് ഇന്ന് {temp}°C വരെ ചൂട് ഉയരാം. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictNoTemp: 'നിങ്ങളുടെ പ്രദേശത്ത് ഇന്ന് കഠിന ചൂട് സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് ഇന്ന് കഠിന ചൂട് സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.'
        }
    },

    WEATHER_WIND: {
        severity: 'WARNING',
        en: {
            title: '💨 Strong Wind Alert',
            withWind: 'Winds up to {wind}km/h expected in {district}. Stake tall crops like banana and sugarcane now.',
            noWind: 'Strong winds expected in {district}. Stake tall crops like banana and sugarcane now.',
            noDistrictWithWind: 'Winds up to {wind}km/h expected in your area. Stake tall crops like banana and sugarcane now.',
            noDistrictNoWind: 'Strong winds expected in your area. Stake tall crops like banana and sugarcane now.',
            noDistrict: 'Strong winds expected in your area. Stake tall crops like banana and sugarcane now.'
        },
        hi: {
            title: '💨 तेज हवा की चेतावनी',
            withWind: '{district} में {wind}km/h तक तेज हवा संभव। केले, गन्ने जैसी लंबी फसलों को सहारा दें।',
            noWind: '{district} में तेज हवा की संभावना। केले, गन्ने जैसी लंबी फसलों को सहारा दें।',
            noDistrictWithWind: 'आपके क्षेत्र में {wind}km/h तक तेज हवा संभव। केले, गन्ने जैसी लंबी फसलों को सहारा दें।',
            noDistrictNoWind: 'आपके क्षेत्र में तेज हवा की संभावना। केले, गन्ने जैसी लंबी फसलों को सहारा दें।',
            noDistrict: 'आपके क्षेत्र में तेज हवा की संभावना। केले, गन्ने जैसी लंबी फसलों को सहारा दें।'
        },
        kn: {
            title: '💨 ಬಲವಾದ ಗಾಳಿ ಎಚ್ಚರಿಕೆ',
            withWind: '{district} ನಲ್ಲಿ {wind}km/h ವೇಗದ ಗಾಳಿ ಸಾಧ್ಯ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ.',
            noWind: '{district} ನಲ್ಲಿ ಬಲವಾದ ಗಾಳಿ ಸಾಧ್ಯತೆ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ.',
            noDistrictWithWind: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {wind}km/h ವೇಗದ ಗಾಳಿ ಸಾಧ್ಯ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ.',
            noDistrictNoWind: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಬಲವಾದ ಗಾಳಿ ಸಾಧ್ಯತೆ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಬಲವಾದ ಗಾಳಿ ಸಾಧ್ಯತೆ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ.'
        },
        te: {
            title: '💨 ఈదురు గాలుల హెచ్చరిక',
            withWind: '{district} లో {wind}km/h వేగం గాలులు వీచవచ్చు. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి.',
            noWind: '{district} లో ఈదురు గాలుల అవకాశం. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి.',
            noDistrictWithWind: 'మీ ప్రాంతంలో {wind}km/h వేగం గాలులు వీచవచ్చు. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి.',
            noDistrictNoWind: 'మీ ప్రాంతంలో ఈదురు గాలుల అవకాశం. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి.',
            noDistrict: 'మీ ప్రాంతంలో ఈదురు గాలుల అవకాశం. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి.'
        },
        ta: {
            title: '💨 பலத்த காற்று எச்சரிக்கை',
            withWind: '{district} இல் {wind}km/h வேகத்தில் காற்று வீசலாம். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்.',
            noWind: '{district} இல் பலத்த காற்று வீசக்கூடும். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்.',
            noDistrictWithWind: 'உங்கள் பகுதியில் {wind}km/h வேகத்தில் காற்று வீசலாம். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்.',
            noDistrictNoWind: 'உங்கள் பகுதியில் பலத்த காற்று வீசக்கூடும். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்.',
            noDistrict: 'உங்கள் பகுதியில் பலத்த காற்று வீசக்கூடும். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்.'
        },
        ml: {
            title: '💨 ശക്തമായ കാറ്റ് മുന്നറിയിപ്പ്',
            withWind: '{district} ൽ {wind}km/h വരെ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക.',
            noWind: '{district} ൽ ശക്തമായ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക.',
            noDistrictWithWind: 'നിങ്ങളുടെ പ്രദേശത്ത് {wind}km/h വരെ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക.',
            noDistrictNoWind: 'നിങ്ങളുടെ പ്രദേശത്ത് ശക്തമായ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് ശക്തമായ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക.'
        }
    },

    WEATHER_CYCLONE: {
        severity: 'CRITICAL',
        en: {
            title: '🚨 Cyclone / Severe Storm Alert',
            body: 'Severe storm approaching {district}. Secure stored grain, move livestock to shelter immediately.',
            noDistrict: 'Severe storm approaching your area. Secure stored grain, move livestock to shelter immediately.',
            noDistrictBody: 'Severe storm approaching your area. Secure stored grain, move livestock to shelter immediately.'
        },
        hi: {
            title: '🚨 चक्रवात / गंभीर तूफान',
            body: '{district} में गंभीर तूफान आ रहा है। भंडारित अनाज सुरक्षित करें, पशुओं को आश्रय दें।',
            noDistrict: 'आपके क्षेत्र में गंभीर तूफान आ रहा है। भंडारित अनाज सुरक्षित करें, पशुओं को आश्रय दें।',
            noDistrictBody: 'आपके क्षेत्र में गंभीर तूफान आ रहा है। भंडारित अनाज सुरक्षित करें, पशुओं को आश्रय दें।'
        },
        kn: {
            title: '🚨 ಚಂಡಮಾರುತ / ತೀವ್ರ ಬಿರುಗಾಳಿ',
            body: '{district} ಗೆ ತೀವ್ರ ಬಿರುಗಾಳಿ ಸಮೀಪಿಸುತ್ತಿದೆ. ಧಾನ್ಯ ರಕ್ಷಿಸಿ, ಜಾನುವಾರುಗಳನ್ನು ಆಶ್ರಯಕ್ಕೆ ಸೇರಿಸಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶಕ್ಕೆ ತೀವ್ರ ಬಿರುಗಾಳಿ ಸಮೀಪಿಸುತ್ತಿದೆ. ಧಾನ್ಯ ರಕ್ಷಿಸಿ, ಜಾನುವಾರುಗಳನ್ನು ಆಶ್ರಯಕ್ಕೆ ಸೇರಿಸಿ.',
            noDistrictBody: 'ನಿಮ್ಮ ಪ್ರದೇಶಕ್ಕೆ ತೀವ್ರ ಬಿರುಗಾಳಿ ಸಮೀಪಿಸುತ್ತಿದೆ. ಧಾನ್ಯ ರಕ್ಷಿಸಿ, ಜಾನುವಾರುಗಳನ್ನು ಆಶ್ರಯಕ್ಕೆ ಸೇರಿಸಿ।'
        },
        te: {
            title: '🚨 తుఫాను / తీవ్ర వాతావరణం',
            body: '{district} కు తీవ్ర తుఫాను సమీపిస్తోంది. ధాన్యం భద్రపరచండి, పశువులను ఆశ్రయంలో ఉంచండి.',
            noDistrict: 'మీ ప్రాంతానికి తీవ్ర తుఫాను సమీపిస్తోంది. ధాన్యం భద్రపరచండి, పశువులను ఆశ్రయంలో ఉంచండి.',
            noDistrictBody: 'మీ ప్రాంతానికి తీవ్ర తుఫాను సమీపిస్తోంది. ధాన్యం భద్రపరచండి, పశువులను ఆశ్రయంలో ఉంచండి.'
        },
        ta: {
            title: '🚨 புயல் / தீவிர வானிலை',
            body: '{district} பகுதியில் கடும் புயல் நெருங்குகிறது. தானியங்களை பாதுகாக்கவும், கால்நடைகளை இடமாற்றவும்.',
            noDistrict: 'உங்கள் பகுதியில் கடும் புயல் நெருங்குகிறது. தானியங்களை பாதுகாக்கவும், கால்நடைகளை இடமாற்றவும்.',
            noDistrictBody: 'உங்கள் பகுதியில் கடும் புயல் நெருங்குகிறது. தானியங்களை பாதுகாக்கவும், கால்நடைகளை இடமாற்றவும்.'
        },
        ml: {
            title: '🚨 ചുഴലിക്കാറ്റ് / കൊടുങ്കാറ്റ്',
            body: '{district} ൽ കടുത്ത കൊടുങ്കാറ്റ് അടുക്കുന്നു. ധാന്യം സുരക്ഷിതമാക്കുക, കന്നുകാലികളെ മാറ്റുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് കടുത്ത കൊടുങ്കാറ്റ് അടുക്കുന്നു. ധാന്യം സുരക്ഷിതമാക്കുക, കന്നുകാലികളെ മാറ്റുക.',
            noDistrictBody: 'നിങ്ങളുടെ പ്രദേശത്ത് കടുത്ത കൊടുങ്കാറ്റ് അടുക്കുന്നു. ധാന്യം സുരക്ഷിതമാക്കുക, കന്നുകാലികളെ മാറ്റുക.'
        }
    },

    // ---------------------------------------------------------
    // 2. Crop & Pest Alerts (Safer wording: "See recommended steps in the app")
    // ---------------------------------------------------------
    CROP_DISEASE_RISK: {
        severity: 'ADVISORY',
        en: {
            titleCrop: '🔬 {crop} Disease Risk',
            titleNoCrop: '🔬 Disease Risk Alert',
            withCropHum: 'High {risk} risk for {crop} in {district} ({humidity}% humidity). See recommended steps in the app.',
            withCropNoHum: 'High {risk} risk for {crop} in {district}. See recommended steps in the app.',
            noCropHum: 'High {risk} risk in {district} ({humidity}% humidity). See recommended steps in the app.',
            noCropNoHum: 'High {risk} risk in {district}. See recommended steps in the app.',
            noDistrictWithCropHum: 'High {risk} risk for {crop} in your area ({humidity}% humidity). See recommended steps in the app.',
            noDistrictWithCropNoHum: 'High {risk} risk for {crop} in your area. See recommended steps in the app.',
            noDistrictNoCropHum: 'High {risk} risk in your area ({humidity}% humidity). See recommended steps in the app.',
            noDistrictNoCropNoHum: 'High {risk} risk in your area. See recommended steps in the app.',
            noDistrict: 'High {risk} risk in your area. See recommended steps in the app.'
        },
        hi: {
            titleCrop: '🔬 {crop} रोग का खतरा',
            titleNoCrop: '🔬 रोग चेतावनी',
            withCropHum: '{district} में {humidity}% नमी से {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            withCropNoHum: '{district} में {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noCropHum: '{district} में {humidity}% नमी से {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noCropNoHum: '{district} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noDistrictWithCropHum: 'आपके क्षेत्र में {humidity}% नमी से {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noDistrictWithCropNoHum: 'आपके क्षेत्र में {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noDistrictNoCropHum: 'आपके क्षेत्र में {humidity}% नमी से {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noDistrictNoCropNoHum: 'आपके क्षेत्र में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।',
            noDistrict: 'आपके क्षेत्र में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।'
        },
        kn: {
            titleCrop: '🔬 {crop} ರೋಗ ಅಪಾಯ',
            titleNoCrop: '🔬 ರೋಗ ಎಚ್ಚರಿಕೆ',
            withCropHum: '{district} ನಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            withCropNoHum: '{district} ನಲ್ಲಿ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noCropHum: '{district} ನಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noCropNoHum: '{district} ನಲ್ಲಿ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictWithCropHum: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictWithCropNoHum: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictNoCropHum: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictNoCropNoHum: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.'
        },
        te: {
            titleCrop: '🔬 {crop} తెగులు ప్రమాదం',
            titleNoCrop: '🔬 తెగులు హెచ్చరిక',
            withCropHum: '{district} లో {humidity}% తేమ వల్ల {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            withCropNoHum: '{district} లో {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noCropHum: '{district} లో {humidity}% తేమ వల్ల {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noCropNoHum: '{district} లో {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictWithCropHum: 'మీ ప్రాంతంలో {humidity}% తేమ వల్ల {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictWithCropNoHum: 'మీ ప్రాంతంలో {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictNoCropHum: 'మీ ప్రాంతంలో {humidity}% తేమ వల్ల {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictNoCropNoHum: 'మీ ప్రాంతంలో {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrict: 'మీ ప్రాంతంలో {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.'
        },
        ta: {
            titleCrop: '🔬 {crop} நோய் ஆபத்து',
            titleNoCrop: '🔬 நோய் எச்சரிக்கை',
            withCropHum: '{district} இல் {humidity}% ஈரப்பதத்தால் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            withCropNoHum: '{district} இல் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noCropHum: '{district} இல் {humidity}% ஈரப்பதத்தால் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noCropNoHum: '{district} இல் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictWithCropHum: 'உங்கள் பகுதியில் {humidity}% ஈரப்பதத்தால் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictWithCropNoHum: 'உங்கள் பகுதியில் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictNoCropHum: 'உங்கள் பகுதியில் {humidity}% ஈரப்பதத்தால் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictNoCropNoHum: 'உங்கள் பகுதியில் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrict: 'உங்கள் பகுதியில் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.'
        },
        ml: {
            titleCrop: '🔬 {crop} രോഗ സാധ്യത',
            titleNoCrop: '🔬 രോഗ മുന്നറിയിപ്പ്',
            withCropHum: '{district} ൽ {humidity}% ഈർപ്പം: {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            withCropNoHum: '{district} ൽ {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noCropHum: '{district} ൽ {humidity}% ഈർപ്പം: {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noCropNoHum: '{district} ൽ {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictWithCropHum: 'നിങ്ങളുടെ പ്രദേശത്ത് {humidity}% ഈർപ്പം: {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictWithCropNoHum: 'നിങ്ങളുടെ പ്രദേശത്ത് {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictNoCropHum: 'നിങ്ങളുടെ പ്രദേശത്ത് {humidity}% ഈർപ്പം: {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictNoCropNoHum: 'നിങ്ങളുടെ പ്രദേശത്ത് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.'
        }
    },

    IRRIGATION_ADVICE: {
        severity: 'ADVISORY',
        en: {
            title: '💧 Irrigation Reminder',
            withCrop: 'Soil moisture low for {crop} in {district}. See recommended steps in the app.',
            noCrop: 'Soil moisture low in {district}. See recommended steps in the app.',
            noDistrictWithCrop: 'Soil moisture low for {crop} in your area. See recommended steps in the app.',
            noDistrictNoCrop: 'Soil moisture low in your area. See recommended steps in the app.',
            noDistrict: 'Soil moisture low in your area. See recommended steps in the app.'
        },
        hi: {
            title: '💧 सिंचाई सलाह',
            withCrop: '{district} में {crop} के लिए मिट्टी नमी कम है। ऐप में अनुशंसित उपाय देखें।',
            noCrop: '{district} में मिट्टी की नमी कम है। ऐप में अनुशंसित उपाय देखें।',
            noDistrictWithCrop: 'आपके क्षेत्र में {crop} के लिए मिट्टी नमी कम है। ऐप में अनुशंसित उपाय देखें।',
            noDistrictNoCrop: 'आपके क्षेत्र में मिट्टी की नमी कम है। ऐप में अनुशंसित उपाय देखें।',
            noDistrict: 'आपके क्षेत्र में मिट्टी की नमी कम है। ऐप में अनुशंसित उपाय देखें।'
        },
        kn: {
            title: '💧 ನೀರಾವರಿ ಜ್ಞಾಪನೆ',
            withCrop: '{district} ನಲ್ಲಿ {crop} ಬೆಳೆಗೆ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noCrop: '{district} ನಲ್ಲಿ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictWithCrop: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {crop} ಬೆಳೆಗೆ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrictNoCrop: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.',
            noDistrict: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ.'
        },
        te: {
            title: '💧 నీటి తడి సలహా',
            withCrop: '{district} లో {crop} కు నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noCrop: '{district} లో నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictWithCrop: 'మీ ప్రాంతంలో {crop} కు నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrictNoCrop: 'మీ ప్రాంతంలో నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.',
            noDistrict: 'మీ ప్రాంతంలో నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి.'
        },
        ta: {
            title: '💧 பாசன நினைவூட்டல்',
            withCrop: '{district} இல் {crop} பயிருக்கு மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noCrop: '{district} இல் மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictWithCrop: 'உங்கள் பகுதியில் {crop} பயிருக்கு மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrictNoCrop: 'உங்கள் பகுதியில் மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.',
            noDistrict: 'உங்கள் பகுதியில் மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்.'
        },
        ml: {
            title: '💧 ജലസേചന ഓർമ',
            withCrop: '{district} ൽ {crop} വിളയ്ക്ക് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noCrop: '{district} ൽ മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictWithCrop: 'നിങ്ങളുടെ പ്രദേശത്ത് {crop} വിളയ്ക്ക് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrictNoCrop: 'നിങ്ങളുടെ പ്രദേശത്ത് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.',
            noDistrict: 'നിങ്ങളുടെ പ്രദേശത്ത് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക.'
        }
    },

    // ---------------------------------------------------------
    // 3. Mandi & Market Alerts (No invented prices, no literal "crop")
    // ---------------------------------------------------------
    MANDI_PRICE_SPIKE: {
        severity: 'INFO',
        en: {
            titleCrop: '📈 {crop} Price Up',
            titleNoCrop: '📈 Price Up in {mandi}',
            withCropPrice: '{crop} at {mandi}: ₹{price}/qtl ({change}% up). Consider selling if stock is ready for market.',
            withCropNoPrice: '{crop} prices rising at {mandi}. Consider selling if stock is ready for market.',
            noCropPrice: 'Prices rising at {mandi}: ₹{price}/qtl ({change}% up). Consider selling if stock is ready.',
            noCropNoPrice: 'Market prices rising at {mandi}. Consider selling if stock is ready for market.'
        },
        hi: {
            titleCrop: '📈 {crop} भाव बढ़ा',
            titleNoCrop: '📈 {mandi} में भाव बढ़ा',
            withCropPrice: '{mandi} में {crop}: ₹{price}/क्विंटल ({change}% वृद्धि)। स्टॉक तैयार हो तो बिक्री पर विचार करें।',
            withCropNoPrice: '{mandi} में {crop} के भाव बढ़ रहे हैं। स्टॉक तैयार हो तो बिक्री पर विचार करें।',
            noCropPrice: '{mandi} में भाव बढ़े: ₹{price}/क्विंटल ({change}% वृद्धि)। बिक्री पर विचार करें।',
            noCropNoPrice: '{mandi} में बाज़ार भाव बढ़ रहे हैं। बिक्री पर विचार करें।'
        },
        kn: {
            titleCrop: '📈 {crop} ದರ ಏರಿಕೆ',
            titleNoCrop: '📈 {mandi} ಯಲ್ಲಿ ದರ ಏರಿಕೆ',
            withCropPrice: '{mandi} ಯಲ್ಲಿ {crop}: ₹{price}/ಕ್ವಿಂ ({change}% ಏರಿಕೆ). ದಾಸ್ತಾನು ಸಿದ್ಧವಿದ್ದರೆ ಮಾರಾಟ ಪರಿಗಣಿಸಿ.',
            withCropNoPrice: '{mandi} ಯಲ್ಲಿ {crop} ದರ ಹೆಚ್ಚುತ್ತಿದೆ. ದಾಸ್ತಾನು ಸಿದ್ಧವಿದ್ದರೆ ಮಾರಾಟ ಪರಿಗಣಿಸಿ.',
            noCropPrice: '{mandi} ಯಲ್ಲಿ ದರ ಏರಿಕೆ: ₹{price}/ಕ್ವಿಂ ({change}% ಏರಿಕೆ). ಮಾರಾಟ ಪರಿಗಣಿಸಿ.',
            noCropNoPrice: '{mandi} ಯಲ್ಲಿ ಮಾರುಕಟ್ಟೆ ದರಗಳು ಹೆಚ್ಚುತ್ತಿವೆ. ಮಾರಾಟ ಪರಿಗಣಿಸಿ.'
        },
        te: {
            titleCrop: '📈 {crop} ధర పెరిగింది',
            titleNoCrop: '📈 {mandi} లో ధర పెరిగింది',
            withCropPrice: '{mandi} లో {crop}: ₹{price}/క్వింటాల్ ({change}% పెరుగుదల). స్టాక్ ఉంటే అమ్మకం ఆలోచించండి.',
            withCropNoPrice: '{mandi} లో {crop} ధర పెరుగుతోంది. స్టాక్ ఉంటే అమ్మకం ఆలోచించండి.',
            noCropPrice: '{mandi} లో ధరలు పెరిగాయి: ₹{price}/క్వింటాల్ ({change}% పెరుగుదల). అమ్మకం ఆలోచించండి.',
            noCropNoPrice: '{mandi} లో మార్కెట్ ధరలు పెరుగుతున్నాయి. అమ్మకం ఆలోచించండి.'
        },
        ta: {
            titleCrop: '📈 {crop} விலை உயர்வு',
            titleNoCrop: '📈 {mandi} இல் விலை உயர்வு',
            withCropPrice: '{mandi} இல் {crop}: ₹{price}/குவி ({change}% உயர்வு). கையிருப்பு இருந்தால் விற்பனை பரிசீலிக்கவும்.',
            withCropNoPrice: '{mandi} இல் {crop} விலை உயர்கிறது. கையிருப்பு இருந்தால் விற்பனை பரிசீலிக்கவும்.',
            noCropPrice: '{mandi} இல் விலை உயர்வு: ₹{price}/குவி ({change}% உயர்வு). விற்பனை பரிசீலிக்கவும்.',
            noCropNoPrice: '{mandi} இல் சந்தை விலைகள் உயர்கின்றன. விற்பனை பரிசீலிக்கவும்.'
        },
        ml: {
            titleCrop: '📈 {crop} വില ഉയർന്നു',
            titleNoCrop: '📈 {mandi} ൽ വില ഉയർന്നു',
            withCropPrice: '{mandi} ൽ {crop}: ₹{price}/ക്വിന്റൽ ({change}% വർധന). സ്റ്റോക്ക് ഉണ്ടെങ്കിൽ വിൽപ്പന ആലോചിക്കുക.',
            withCropNoPrice: '{mandi} ൽ {crop} വില ഉയരുന്നു. സ്റ്റോക്ക് ഉണ്ടെങ്കിൽ വിൽപ്പന ആലോചിക്കുക.',
            noCropPrice: '{mandi} ൽ വില വർധന: ₹{price}/ക്വിന്റൽ ({change}% വർധന). വിൽപ്പന ആലോചിക്കുക.',
            noCropNoPrice: '{mandi} ൽ വിപണി വിലകൾ ഉയരുന്നു. വിൽപ്പന ആലോചിക്കുക.'
        }
    },

    MANDI_PRICE_DROP: {
        severity: 'INFO',
        en: {
            titleCrop: '📉 {crop} Price Down',
            titleNoCrop: '📉 Price Drop in {mandi}',
            withCropPrice: '{crop} at {mandi}: ₹{price}/qtl ({change}% drop). Hold stock if storage is available.',
            withCropNoPrice: '{crop} prices falling at {mandi}. Hold stock if storage is available.',
            noCropPrice: 'Prices falling at {mandi}: ₹{price}/qtl ({change}% drop). Hold stock if storage is available.',
            noCropNoPrice: 'Market prices falling at {mandi}. Hold stock if storage is available.'
        },
        hi: {
            titleCrop: '📉 {crop} भाव गिरा',
            titleNoCrop: '📉 {mandi} में भाव गिरा',
            withCropPrice: '{mandi} में {crop}: ₹{price}/क्विंटल ({change}% गिरावट)। भंडारण हो तो स्टॉक रोकें।',
            withCropNoPrice: '{mandi} में {crop} के भाव गिर रहे हैं। भंडारण हो तो स्टॉक रोकें।',
            noCropPrice: '{mandi} में भाव गिरे: ₹{price}/क्विंटल ({change}% गिरावट)। भंडारण हो तो स्टॉक रोकें।',
            noCropNoPrice: '{mandi} में बाज़ार भाव गिर रहे हैं। भंडारण हो तो स्टॉक रोकें।'
        },
        kn: {
            titleCrop: '📉 {crop} ದರ ಇಳಿಕೆ',
            titleNoCrop: '📉 {mandi} ಯಲ್ಲಿ ದರ ಇಳಿಕೆ',
            withCropPrice: '{mandi} ಯಲ್ಲಿ {crop}: ₹{price}/ಕ್ವಿಂ ({change}% ಇಳಿಕೆ). ಸಂಗ್ರಹ ಸಾಧ್ಯವಿದ್ದರೆ ದಾಸ್ತಾನು ಇಟ್ಟುಕೊಳ್ಳಿ.',
            withCropNoPrice: '{mandi} ಯಲ್ಲಿ {crop} ದರ ಇಳಿಯುತ್ತಿದೆ. ಸಂಗ್ರಹ ಸಾಧ್ಯವಿದ್ದರೆ ದಾಸ್ತಾನು ಇಟ್ಟುಕೊಳ್ಳಿ.',
            noCropPrice: '{mandi} ಯಲ್ಲಿ ದರ ಇಳಿಕೆ: ₹{price}/ಕ್ವಿಂ ({change}% ಇಳಿಕೆ). ಸಂಗ್ರಹ ಸಾಧ್ಯವಿದ್ದರೆ ದಾಸ್ತಾನು ಇಟ್ಟುಕೊಳ್ಳಿ.',
            noCropNoPrice: '{mandi} ಯಲ್ಲಿ ಮಾರುಕಟ್ಟೆ ದರಗಳು ಇಳಿಯುತ್ತಿವೆ. ಸಂಗ್ರಹ ಸಾಧ್ಯವಿದ್ದರೆ ದಾಸ್ತಾನು ಇಟ್ಟುಕೊಳ್ಳಿ.'
        },
        te: {
            titleCrop: '📉 {crop} ధర తగ్గింది',
            titleNoCrop: '📉 {mandi} లో ధర తగ్గింది',
            withCropPrice: '{mandi} లో {crop}: ₹{price}/క్వింటాల్ ({change}% తగ్గుదల). నిల్వ సౌకర్యం ఉంటే ఉంచండి.',
            withCropNoPrice: '{mandi} లో {crop} ధర తగ్గుతోంది. నిల్వ సౌకర్యం ఉంటే ఉంచండి.',
            noCropPrice: '{mandi} లో ధరలు తగ్గాయి: ₹{price}/క్వింటాల్ ({change}% తగ్గుదల). నిల్వ ఉంటే ఉంచండి.',
            noCropNoPrice: '{mandi} లో మార్కెట్ ధరలు తగ్గుతున్నాయి. నిల్వ సౌకర్యం ఉంటే ఉంచండి.'
        },
        ta: {
            titleCrop: '📉 {crop} விலை இறக்கம்',
            titleNoCrop: '📉 {mandi} இல் விலை இறக்கம்',
            withCropPrice: '{mandi} இல் {crop}: ₹{price}/குவி ({change}% இறக்கம்). சேமிப்பு இருந்தால் காத்திருக்கவும்.',
            withCropNoPrice: '{mandi} இல் {crop} விலை இறங்குகிறது. சேமிப்பு இருந்தால் காத்திருக்கவும்.',
            noCropPrice: '{mandi} இல் விலை இறக்கம்: ₹{price}/குவி ({change}% இறக்கம்). சேமிப்பு இருந்தால் காத்திருக்கவும்.',
            noCropNoPrice: '{mandi} இல் சந்தை விலைகள் குறைகின்றன. சேமிப்பு இருந்தால் காத்திருக்கவும்.'
        },
        ml: {
            titleCrop: '📉 {crop} വില കുറഞ്ഞു',
            titleNoCrop: '📉 {mandi} ൽ വില കുറഞ്ഞു',
            withCropPrice: '{mandi} ൽ {crop}: ₹{price}/ക്വിന്റൽ ({change}% ഇടിവ്). സൂക്ഷിക്കാനാകുമെങ്കിൽ കൈവശം വയ്ക്കുക.',
            withCropNoPrice: '{mandi} ൽ {crop} വില കുറയുന്നു. സൂക്ഷിക്കാനാകുമെങ്കിൽ കൈവശം വയ്ക്കുക.',
            noCropPrice: '{mandi} ൽ വില ഇടിവ്: ₹{price}/ക്വിന്റൽ ({change}% ഇടിവ്). സൂക്ഷിക്കാനാകുമെങ്കിൽ കൈവശം വയ്ക്കുക.',
            noCropNoPrice: '{mandi} ൽ വിപണി വിലകൾ കുറയുന്നു. സൂക്ഷിക്കാനാകുമെങ്കിൽ കൈവശം വയ്ക്കുക.'
        }
    },

    // ---------------------------------------------------------
    // 4. Government Schemes & News
    // ---------------------------------------------------------
    GOVT_SCHEME: {
        severity: 'INFO',
        en: {
            title: '🏛️ New Scheme: {schemeName}',
            body: '{schemeName} — applications open. Tap to check eligibility and apply before the deadline.'
        },
        hi: {
            title: '🏛️ नई योजना: {schemeName}',
            body: '{schemeName} — आवेदन शुरू। पात्रता जांचें और समय से पहले आवेदन करें।'
        },
        kn: {
            title: '🏛️ ಹೊಸ ಯೋಜನೆ: {schemeName}',
            body: '{schemeName} — ಅರ್ಜಿ ಆರಂಭ. ಅರ್ಹತೆ ಪರಿಶೀಲಿಸಿ, ಕೊನೆ ದಿನಾಂಕದ ಮುನ್ನ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.'
        },
        te: {
            title: '🏛️ కొత్త పథకం: {schemeName}',
            body: '{schemeName} — దరఖాస్తులు ప్రారంభం. అర్హత తనిఖీ చేసి గడువులోగా దరఖాస్తు చేయండి.'
        },
        ta: {
            title: '🏛️ புதிய திட்டம்: {schemeName}',
            body: '{schemeName} — விண்ணப்பம் தொடங்கியது. தகுதியை சரிபார்த்து கெடுவுக்கு முன் விண்ணப்பிக்கவும்.'
        },
        ml: {
            title: '🏛️ പുതിയ പദ്ധതി: {schemeName}',
            body: '{schemeName} — അപേക്ഷ ആരംഭിച്ചു. യോഗ്യത പരിശോധിച്ച് സമയത്തിന് മുമ്പ് അപേക്ഷിക്കുക.'
        }
    },

    SUBSIDY_SCHEME_OPENED: {
        severity: 'INFO',
        en: {
            title: '🏛️ Applications Open: {schemeName}',
            body: '{schemeName} applications are now open ({deadlineText}). Check eligibility and required documents in Subsidies.'
        },
        hi: {
            title: '🏛️ आवेदन शुरू: {schemeName}',
            body: '{schemeName} के लिए आवेदन अब खुले हैं ({deadlineText})। पात्रता और दस्तावेज़ देखें।'
        },
        kn: {
            title: '🏛️ ಅರ್ಜಿ ಆರಂಭ: {schemeName}',
            body: '{schemeName} ಗೆ ಅರ್ಜಿ ಸಲ್ಲಿಕೆ ಆರಂಭವಾಗಿದೆ ({deadlineText}). ಅರ್ಹತೆ ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
        },
        te: {
            title: '🏛️ దరఖాస్తులు ప్రారంభం: {schemeName}',
            body: '{schemeName} దరఖాస్తులు తెరిచి ఉన్నాయి ({deadlineText}). అర్హత మరియు పత్రాలను చూడండి.'
        },
        ta: {
            title: '🏛️ விண்ணப்பம் தொடக்கம்: {schemeName}',
            body: '{schemeName} விண்ணப்பம் இப்போது திறந்துள்ளது ({deadlineText}). தகுதி மற்றும் ஆவணங்களைப் பார்க்கவும்.'
        },
        ml: {
            title: '🏛️ അപേക്ഷ തുറന്നു: {schemeName}',
            body: '{schemeName} അപേക്ഷകൾ ഇപ്പോൾ തുറന്നിരിക്കുന്നു ({deadlineText}). യോഗ്യതയും രേഖകളും പരിശോധിക്കുക.'
        }
    },

    SUBSIDY_DEADLINE_EXTENDED: {
        severity: 'INFO',
        en: {
            title: '📅 Deadline Extended: {schemeName}',
            body: 'Official deadline for {schemeName} has been extended to {deadlineText}. Apply before the updated cutoff.'
        },
        hi: {
            title: '📅 अंतिम तिथि बढ़ी: {schemeName}',
            body: '{schemeName} की आधिकारिक अंतिम तिथि {deadlineText} तक बढ़ा दी गई है। समय से पहले आवेदन करें।'
        },
        kn: {
            title: '📅 ಕೊನೆಯ ದಿನಾಂಕ ವಿಸ್ತರಣೆ: {schemeName}',
            body: '{schemeName} ಅಧಿಕೃತ ಕೊನೆಯ ದಿನಾಂಕವನ್ನು {deadlineText} ವರೆಗೆ ವಿಸ್ತರಿಸಲಾಗಿದೆ. ಮುನ್ನ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.'
        },
        te: {
            title: '📅 గడువు పొడిగింపు: {schemeName}',
            body: '{schemeName} అధికారిక గడువు {deadlineText} వరకు పొడిగించబడింది. గడువులోగా దరఖాస్తు చేయండి.'
        },
        ta: {
            title: '📅 கடைசி தேதி நீட்டிப்பு: {schemeName}',
            body: '{schemeName} அதிகாரப்பூர்வ கடைசி தேதி {deadlineText} வரை நீட்டிக்கப்பட்டுள்ளது. அதற்குள் விண்ணப்பிக்கவும்.'
        },
        ml: {
            title: '📅 അവസാന തീയതി നീട്ടി: {schemeName}',
            body: '{schemeName} ഔദ്യോഗിക അവസാന തീയതി {deadlineText} വരെ നീട്ടിയിട്ടുണ്ട്. അതിന് മുമ്പ് അപേക്ഷിക്കുക.'
        }
    },

    SUBSIDY_WINDOW_CLOSED: {
        severity: 'INFO',
        en: {
            title: '⏳ Applications Closed: {schemeName}',
            body: 'Verified deadline for {schemeName} ({deadlineText}) has passed. Check the official portal for next cycle updates.'
        },
        hi: {
            title: '⏳ आवेदन बंद: {schemeName}',
            body: '{schemeName} की सत्यापित अंतिम तिथि ({deadlineText}) समाप्त हो गई है। अगले चरण के लिए पोर्टल देखें।'
        },
        kn: {
            title: '⏳ ಅರ್ಜಿ ಮುಕ್ತಾಯ: {schemeName}',
            body: '{schemeName} ಪರಿಶೀಲಿತ ಕೊನೆಯ ದಿನಾಂಕ ({deadlineText}) ಮುಗಿದಿದೆ. ಮುಂದಿನ ಸುತ್ತಿಗಾಗಿ ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ನೋಡಿ.'
        },
        te: {
            title: '⏳ దరఖాస్తు గడువు ముగిసింది: {schemeName}',
            body: '{schemeName} ధృవీకరించిన గడువు ({deadlineText}) ముగిసింది. తదుపరి దశ కోసం అధికారిక పోర్టల్ చూడండి.'
        },
        ta: {
            title: '⏳ விண்ணப்பம் முடிந்தது: {schemeName}',
            body: '{schemeName} சரிபார்க்கப்பட்ட கடைசி தேதி ({deadlineText}) முடிந்தது. அடுத்த கட்டத்திற்கு அதிகாரப்பூர்வ தளத்தைப் பார்க்கவும்.'
        },
        ml: {
            title: '⏳ അപേക്ഷ അവസാനിച്ചു: {schemeName}',
            body: '{schemeName} സ്ഥിരീകരിച്ച അവസാന തീയതി ({deadlineText}) കഴിഞ്ഞു. അടുത്ത ഘട്ടത്തിന് ഔദ്യോഗിക പോർട്ടൽ നോക്കുക.'
        }
    },

    SUBSIDY_DEADLINE_REMINDER: {
        severity: 'WARNING',
        en: {
            title: '⏰ {daysRemaining} Days Left: {schemeName}',
            body: '{schemeName} application deadline is {deadlineText}. Review documents and apply on the official portal.'
        },
        hi: {
            title: '⏰ {daysRemaining} दिन शेष: {schemeName}',
            body: '{schemeName} आवेदन की अंतिम तिथि {deadlineText} है। दस्तावेज़ जांचें और आधिकारिक पोर्टल पर आवेदन करें।'
        },
        kn: {
            title: '⏰ {daysRemaining} ದಿನ ಬಾಕಿ: {schemeName}',
            body: '{schemeName} ಅರ್ಜಿ ಕೊನೆಯ ದಿನಾಂಕ {deadlineText}. ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಅಧಿಕೃತ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.'
        },
        te: {
            title: '⏰ {daysRemaining} రోజులు మాత్రమే: {schemeName}',
            body: '{schemeName} దరఖాస్తు గడువు {deadlineText}. పత్రాలను సిద్ధం చేసి అధికారిక పోర్టల్‌లో దరఖాస్తు చేయండి.'
        },
        ta: {
            title: '⏰ {daysRemaining} நாட்கள் உள்ளன: {schemeName}',
            body: '{schemeName} விண்ணப்பக் கடைசி தேதி {deadlineText}. ஆவணங்களைச் சரிபார்த்து அதிகாரப்பூர்வ தளத்தில் விண்ணப்பிக்கவும்.'
        },
        ml: {
            title: '⏰ {daysRemaining} ദിവസം ബാക്കി: {schemeName}',
            body: '{schemeName} അപേക്ഷാ അവസാന തീയതി {deadlineText} ആണ്. രേഖകൾ പരിശോധിച്ച് ഔദ്യോഗിക പോർട്ടലിൽ അപേക്ഷിക്കുക.'
        }
    },

    SUBSIDY_OFFICIAL_ANNOUNCEMENT: {
        severity: 'INFO',
        en: {
            title: '📢 Official Update: {schemeName}',
            body: '{schemeName} update published ({summary}). Open Subsidies for verified portal links.'
        },
        hi: {
            title: '📢 आधिकारिक अपडेट: {schemeName}',
            body: '{schemeName} पर नया आधिकारिक अपडेट जारी ({summary})। सत्यापित पोर्टल लिंक देखें।'
        },
        kn: {
            title: '📢 ಅಧಿಕೃತ ನವೀಕರಣ: {schemeName}',
            body: '{schemeName} ಕುರಿತು ಅಧಿಕೃತ ಪ್ರಕಟಣೆ ({summary}). ಪರಿಶೀಲಿತ ಪೋರ್ಟಲ್ ಲಿಂಕ್ ನೋಡಿ.'
        },
        te: {
            title: '📢 అధికారిక అప్‌డేట్: {schemeName}',
            body: '{schemeName} కొత్త అధికారిక ప్రకటన ({summary}). ధృవీకరించిన పోర్ಟల్ లింక్ చూడండి.'
        },
        ta: {
            title: '📢 அதிகாரப்பூர்வ அறிவிப்பு: {schemeName}',
            body: '{schemeName} குறித்த புதிய அறிவிப்பு ({summary}). சரிபார்க்கப்பட்ட இணையதள இணைப்பைப் பார்க்கவும்.'
        },
        ml: {
            title: '📢 ഔദ്യോഗിക അറിയിപ്പ്: {schemeName}',
            body: '{schemeName} പുതിയ ഔദ്യോഗിക അറിയിപ്പ് ({summary}). സ്ഥിരീകരിച്ച പോർട്ടൽ ലിങ്ക് പരിശോധിക്കുക.'
        }
    },

    // ---------------------------------------------------------
    // 5. System / Test Notifications
    // ---------------------------------------------------------
    TEST_NOTIFICATION: {
        severity: 'INFO',
        en: {
            title: '🌱 Notification Test Passed',
            body: 'Push alerts are working on your device. You will receive weather, crop and market alerts automatically.'
        },
        hi: {
            title: '🌱 सूचना परीक्षण सफल',
            body: 'पुश अलर्ट आपके डिवाइस पर कार्य कर रहे हैं। मौसम, फसल और बाज़ार अलर्ट स्वतः मिलेंगे।'
        },
        kn: {
            title: '🌱 ಅಧಿಸೂಚನೆ ಪರೀಕ್ಷೆ ಯಶಸ್ವಿ',
            body: 'ಪುಶ್ ಅಲರ್ಟ್ ನಿಮ್ಮ ಸಾಧನದಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತಿದೆ. ಹವಾಮಾನ, ಬೆಳೆ ಮತ್ತು ಮಾರುಕಟ್ಟೆ ಅಲರ್ಟ್ ಬರುತ್ತವೆ.'
        },
        te: {
            title: '🌱 నోటిఫికేషన్ పరీక్ష విజయం',
            body: 'పుష్ అలర్ట్‌లు మీ పరికరంలో పనిచేస్తున్నాయి. వాతావరణం, పంట, మార్కెట్ అలర్ట్‌లు వస్తాయి.'
        },
        ta: {
            title: '🌱 அறிவிப்பு சோதனை வெற்றி',
            body: 'புஷ் அலர்ட் உங்கள் சாதனத்தில் செயல்படுகிறது. வானிலை, பயிர், சந்தை அலர்ட்கள் தானாக வரும்.'
        },
        ml: {
            title: '🌱 അറിയിപ്പ് പരീക്ഷ വിജയം',
            body: 'പുഷ് അലേർട്ടുകൾ നിങ്ങളുടെ ഉപകരണത്തിൽ പ്രവർത്തിക്കുന്നു. കാലാവസ്ഥ, വിള, വിപണി അലേർട്ടുകൾ ലഭിക്കും.'
        }
    },

    // ---------------------------------------------------------
    // 6. Welcome (Onboarding)
    // ---------------------------------------------------------
    WELCOME: {
        severity: 'INFO',
        en: {
            title: '🙏 Welcome to Krishi Vaani',
            body: 'Your farm advisory is ready. Set your location and crops in settings for personalised alerts.'
        },
        hi: {
            title: '🙏 कृषि वाणी में आपका स्वागत',
            body: 'आपकी कृषि सलाह तैयार है। व्यक्तिगत अलर्ट के लिए सेटिंग में स्थान और फसल सेट करें।'
        },
        kn: {
            title: '🙏 ಕೃಷಿ ವಾಣಿಗೆ ಸ್ವಾಗತ',
            body: 'ನಿಮ್ಮ ಕೃಷಿ ಸಲಹೆ ಸಿದ್ಧ. ವೈಯಕ್ತಿಕ ಅಲರ್ಟ್‌ಗಳಿಗೆ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಸ್ಥಳ ಮತ್ತು ಬೆಳೆ ಹೊಂದಿಸಿ.'
        },
        te: {
            title: '🙏 కృషి వాణికి స్వాగతం',
            body: 'మీ వ్యవసాయ సలహా సిద్ధం. వ్యక్తిగత అలర్ట్‌ల కోసం సెట్టింగ్స్‌లో ప్రాంతం, పంట సెట్ చేయండి.'
        },
        ta: {
            title: '🙏 கிருஷி வாணிக்கு வரவேற்பு',
            body: 'விவசாய ஆலோசனை தயார். தனிப்பயன் அலர்ட்களுக்கு அமைப்புகளில் இடம், பயிர் அமையுங்கள்.'
        },
        ml: {
            title: '🙏 കൃഷി വാണിയിലേക്ക് സ്വാഗതം',
            body: 'നിങ്ങളുടെ കാർഷിക ഉപദേശം തയ്യാർ. വ്യക്തിഗത അലേർട്ടുകൾക്ക് ക്രമീകരണത്തിൽ സ്ഥലവും വിളയും സജ്ജമാക്കുക.'
        }
    },

    // ---------------------------------------------------------
    // 7. Generic Safe Fallback (Never Weather-Specific or Empty)
    // ---------------------------------------------------------
    GENERIC_ALERT: {
        severity: 'INFO',
        en: {
            title: '🔔 Krishi Vaani Update',
            body: 'You have a new farming advisory update. Open Krishi Vaani to view full details.'
        },
        hi: {
            title: '🔔 कृषि वाणी अपडेट',
            body: 'आपकी खेती से जुड़ी नई जानकारी उपलब्ध है। पूरा विवरण देखने के लिए कृषि वाणी खोलें।'
        },
        kn: {
            title: '🔔 ಕೃಷಿ ವಾಣಿ ಅಪ್‌ಡೇಟ್',
            body: 'ನಿಮ್ಮ ಕೃಷಿ ಸಲಹೆಗೆ ಹೊಸ ಮಾಹಿತಿ ಲಭ್ಯವಿದೆ. ವಿವರಗಳನ್ನು ನೋಡಲು ಕೃಷಿ ವಾಣಿ ತೆರೆಯಿರಿ.'
        },
        te: {
            title: '🔔 కృషి వాణి అప్‌డేట్',
            body: 'మీ వ్యవసాయ సలహాకు కొత్త సమాచారం అందుబాటులో ఉంది. వివరాల కోసం కృషి వాణి తెరవండి.'
        },
        ta: {
            title: '🔔 கிருஷி வாணி புதுப்பிப்பு',
            body: 'உங்கள் விவசாய ஆலோசனையில் புதிய தகவல் உள்ளது. முழு விவரங்களை கிருஷி வாணியில் பார்க்கவும்.'
        },
        ml: {
            title: '🔔 കൃഷി വാണി അപ്‌ഡേറ്റ്',
            body: 'നിങ്ങളുടെ കാർഷിക ഉപദേശത്തിൽ പുതിയ വിവരം ലഭ്യമാണ്. വിശദാംശങ്ങൾ കൃഷി വാണിയിൽ കാണുക.'
        }
    }
};

const TEMPLATE_VARIABLES = {
    WEATHER_RAIN:          ['district', 'hours'],
    WEATHER_RAIN_MODERATE: ['district', 'hours'],
    WEATHER_RAIN_EXTREME:  ['district'],
    WEATHER_HEAT:          ['district'],
    WEATHER_WIND:          ['district'],
    WEATHER_CYCLONE:       ['district'],
    CROP_DISEASE_RISK:     ['district'],
    IRRIGATION_ADVICE:     ['district'],
    MANDI_PRICE_SPIKE:     ['mandi'],
    MANDI_PRICE_DROP:      ['mandi'],
    GOVT_SCHEME:                   ['schemeName'],
    SUBSIDY_SCHEME_OPENED:         ['schemeName'],
    SUBSIDY_DEADLINE_EXTENDED:     ['schemeName'],
    SUBSIDY_WINDOW_CLOSED:         ['schemeName'],
    SUBSIDY_DEADLINE_REMINDER:     ['schemeName'],
    SUBSIDY_OFFICIAL_ANNOUNCEMENT: ['schemeName'],
    TEST_NOTIFICATION:             [],
    WELCOME:               []
};

// Normalize old-style decomposed Malayalam chillu forms into atomic Unicode chillus
function normalizeMalayalam(str) {
    if (!str || typeof str !== 'string') return str;
    return str
        .replace(/\u0D23\u0D4D\u200D/g, '\u0D7A') // ൺ
        .replace(/\u0D28\u0D4D\u200D/g, '\u0D7B') // ൻ
        .replace(/\u0D30\u0D4D\u200D/g, '\u0D7C') // ർ
        .replace(/\u0D32\u0D4D\u200D/g, '\u0D7D') // ൽ
        .replace(/\u0D33\u0D4D\u200D/g, '\u0D7E') // ൾ
        .replace(/\u0D15\u0D4D\u200D/g, '\u0D7F'); // ൿ
}

// Capitalize sentence beginnings (never start a sentence with a lowercase word)
function fixSentenceCapitalization(str) {
    if (!str || typeof str !== 'string') return '';
    return str
        .replace(/(^|[.!?]\s+)([a-z])/g, (match, prefix, char) => prefix + char.toUpperCase())
        .replace(/^your area/i, 'Your area')
        .replace(/([.!?]\s+)your area/gi, '$1Your area');
}

/**
 * Format template with variants for missing numbers and missing crop.
 * Guarantees:
 * 1. No invented numbers
 * 2. Never prints the literal word "crop"
 * 3. Never starts a sentence with a lowercase word
 * 4. Safe advice wording ("See recommended steps in the app")
 */
function formatTemplate(templateKey, lang = 'en', variables = {}) {
    const validLang = resolveEffectiveLanguage(lang);
    const isKnownTemplate = Boolean(templateKey && Object.prototype.hasOwnProperty.call(NOTIFICATION_TEMPLATES, templateKey));
    const effectiveKey = isKnownTemplate ? templateKey : 'GENERIC_ALERT';
    const group = NOTIFICATION_TEMPLATES[effectiveKey];
    const tpl = group[validLang] || group.en;
    const severity = group.severity || 'INFO';

    const cleanVal = (v) => {
        if (v == null) return null;
        const s = String(v).trim();
        if (s === '' || s === 'undefined' || s === 'null' || s === 'NaN') return null;
        return s;
    };

    // Strict numeric extraction - never accept missing, NaN, zero or non-numeric as valid measurement
    const isValidPositiveNumber = (v) => {
        if (v == null) return false;
        const s = String(v).trim();
        if (s === '' || s === 'undefined' || s === 'null' || s === 'NaN') return false;
        const n = Number(s);
        return !isNaN(n) && isFinite(n) && n > 0;
    };
    const isValidNumber = (v) => {
        if (v == null) return false;
        const s = String(v).trim();
        if (s === '' || s === 'undefined' || s === 'null' || s === 'NaN') return false;
        const n = Number(s);
        return !isNaN(n) && isFinite(n);
    };

    const hasRain = isValidPositiveNumber(variables.rainfall) ? String(variables.rainfall).trim()
                  : (isValidPositiveNumber(variables.rain_mm) ? String(variables.rain_mm).trim() : null);
    const hasTemp = isValidNumber(variables.temp) ? String(variables.temp).trim() : null;
    const hasWind = isValidPositiveNumber(variables.wind) ? String(variables.wind).trim()
                  : (isValidPositiveNumber(variables.wind_kmh) ? String(variables.wind_kmh).trim() : null);
    const hasHumidity = isValidPositiveNumber(variables.humidity) ? String(variables.humidity).trim() : null;
    const hasPrice = isValidPositiveNumber(variables.price) ? String(variables.price).trim() : null;
    const hasChange = isValidNumber(variables.change) ? String(variables.change).trim() : null;

    // Filter out literal "crop" if passed as fallback and translate known crop names for recipient language
    let rawCrop = cleanVal(variables.crop);
    if (rawCrop && rawCrop.toLowerCase() === 'crop') rawCrop = null;
    const hasCrop = !!rawCrop;
    const crop = hasCrop ? localizeCropName(rawCrop, validLang) : '';

    const rawDistrict = cleanVal(variables.district);
    const hasDistrict = !!rawDistrict;
    const district = rawDistrict || DISTRICT_FALLBACKS[validLang] || 'your area';
    const risk = localizeRiskLabel(cleanVal(variables.risk), validLang, cleanVal(variables.condition || variables.riskKey))
        || RISK_FALLBACKS[validLang]
        || 'disease';
    const mandi = cleanVal(variables.mandi) || MANDI_FALLBACKS[validLang] || 'local mandi';
    const hours = cleanVal(variables.hours) || '3';
    const schemeName = cleanVal(variables.schemeName) || SCHEME_FALLBACKS[validLang] || 'Agricultural Scheme';

    let title = '';
    let body = '';

    // Switch on effectiveKey (unknown keys already routed cleanly to GENERIC_ALERT)
    switch (effectiveKey) {
        case 'WEATHER_RAIN':
        case 'WEATHER_RAIN_MODERATE':
        case 'WEATHER_RAIN_EXTREME':
            title = tpl.title;
            if (!hasDistrict && tpl.noDistrictWithRain) {
                body = hasRain ? tpl.noDistrictWithRain : tpl.noDistrictNoRain;
            } else {
                body = hasRain ? tpl.withRain : tpl.noRain;
            }
            break;

        case 'WEATHER_HEAT':
            title = tpl.title;
            if (!hasDistrict && tpl.noDistrictWithTemp) {
                body = hasTemp ? tpl.noDistrictWithTemp : tpl.noDistrictNoTemp;
            } else {
                body = hasTemp ? tpl.withTemp : tpl.noTemp;
            }
            break;

        case 'WEATHER_WIND':
            title = tpl.title;
            if (!hasDistrict && tpl.noDistrictWithWind) {
                body = hasWind ? tpl.noDistrictWithWind : tpl.noDistrictNoWind;
            } else {
                body = hasWind ? tpl.withWind : tpl.noWind;
            }
            break;

        case 'WEATHER_CYCLONE':
            title = tpl.title;
            if (!hasDistrict && (tpl.noDistrict || tpl.noDistrictBody)) {
                body = tpl.noDistrict || tpl.noDistrictBody;
            } else {
                body = tpl.body;
            }
            break;

        case 'CROP_DISEASE_RISK':
            title = hasCrop ? tpl.titleCrop : tpl.titleNoCrop;
            if (!hasDistrict && tpl.noDistrictWithCropHum) {
                if (hasCrop && hasHumidity) body = tpl.noDistrictWithCropHum;
                else if (hasCrop && !hasHumidity) body = tpl.noDistrictWithCropNoHum;
                else if (!hasCrop && hasHumidity) body = tpl.noDistrictNoCropHum;
                else body = tpl.noDistrictNoCropNoHum;
            } else {
                if (hasCrop && hasHumidity) body = tpl.withCropHum;
                else if (hasCrop && !hasHumidity) body = tpl.withCropNoHum;
                else if (!hasCrop && hasHumidity) body = tpl.noCropHum;
                else body = tpl.noCropNoHum;
            }
            break;

        case 'IRRIGATION_ADVICE':
            title = tpl.title;
            if (!hasDistrict && tpl.noDistrictWithCrop) {
                body = hasCrop ? tpl.noDistrictWithCrop : tpl.noDistrictNoCrop;
            } else {
                body = hasCrop ? tpl.withCrop : tpl.noCrop;
            }
            break;

        case 'MANDI_PRICE_SPIKE':
            title = hasCrop ? tpl.titleCrop : tpl.titleNoCrop;
            if (hasCrop && hasPrice && hasChange) body = tpl.withCropPrice;
            else if (hasCrop && (!hasPrice || !hasChange)) body = tpl.withCropNoPrice;
            else if (!hasCrop && hasPrice && hasChange) body = tpl.noCropPrice;
            else body = tpl.noCropNoPrice;
            break;

        case 'MANDI_PRICE_DROP':
            title = hasCrop ? tpl.titleCrop : tpl.titleNoCrop;
            if (hasCrop && hasPrice && hasChange) body = tpl.withCropPrice;
            else if (hasCrop && (!hasPrice || !hasChange)) body = tpl.withCropNoPrice;
            else if (!hasCrop && hasPrice && hasChange) body = tpl.noCropPrice;
            else body = tpl.noCropNoPrice;
            break;

        case 'GOVT_SCHEME':
        case 'SUBSIDY_SCHEME_OPENED':
        case 'SUBSIDY_DEADLINE_EXTENDED':
        case 'SUBSIDY_WINDOW_CLOSED':
        case 'SUBSIDY_DEADLINE_REMINDER':
        case 'SUBSIDY_OFFICIAL_ANNOUNCEMENT':
        case 'TEST_NOTIFICATION':
        case 'WELCOME':
        case 'GENERIC_ALERT':
        default:
            title = tpl.title || 'Krishi Vaani Alert';
            body = tpl.body || '';
            break;
    }

    // Interpolate placeholders
    const cleanDeadlineInput = cleanVal(variables.deadlineText);
    const cleanDaysInput = cleanVal(variables.daysRemaining);
    const cleanSummaryInput = cleanVal(variables.summary);
    const localizedDeadline = (!cleanDeadlineInput || cleanDeadlineInput.toLowerCase() === 'official portal schedule')
        ? (SUBSIDY_SCHEDULE_FALLBACKS[validLang] || SUBSIDY_SCHEDULE_FALLBACKS.en)
        : cleanDeadlineInput;
    const localizedDays = (!cleanDaysInput || cleanDaysInput.toLowerCase() === 'few')
        ? (SUBSIDY_FEW_DAYS_FALLBACKS[validLang] || SUBSIDY_FEW_DAYS_FALLBACKS.en)
        : cleanDaysInput;
    const localizedSummary = (!cleanSummaryInput || /^(official portal notice|latest notice|latest official notice)$/i.test(cleanSummaryInput))
        ? (SUBSIDY_NOTICE_FALLBACKS[validLang] || SUBSIDY_NOTICE_FALLBACKS.en)
        : cleanSummaryInput;

    const replacements = {
        district,
        hours,
        rainfall: hasRain || '',
        temp: hasTemp || '',
        wind: hasWind || '',
        crop,
        risk,
        humidity: hasHumidity || '',
        mandi,
        price: hasPrice || '',
        change: hasChange || '',
        schemeName,
        deadlineText: localizedDeadline,
        daysRemaining: localizedDays,
        summary: localizedSummary
    };

    for (const [k, v] of Object.entries(replacements)) {
        const regex = new RegExp(`\\{${k}\\}`, 'g');
        title = title.replace(regex, v);
        body = body.replace(regex, v);
    }

    // Clean remaining unreplaced braces
    title = title.replace(/\{(\w+)\}/g, '');
    body = body.replace(/\{(\w+)\}/g, '');

    // Normalize spacing and grammar
    title = title.replace(/\s+/g, ' ').replace(/\s+([.,;:!?।])/g, '$1').trim();
    body = body.replace(/\s+/g, ' ').replace(/\s+([.,;:!?।])/g, '$1').trim();

    // Fix sentence capitalization (never start with lowercase word)
    title = fixSentenceCapitalization(title);
    body = fixSentenceCapitalization(body);

    // Guarantee non-empty localized title and body on any fallback path
    const fallbackGroup = NOTIFICATION_TEMPLATES.GENERIC_ALERT;
    const safeFallback = fallbackGroup[validLang] || fallbackGroup.en;
    if (!title) title = safeFallback.title;
    if (!body) body = safeFallback.body;

    // Normalize Malayalam chillus if Malayalam
    if (validLang === 'ml') {
        title = normalizeMalayalam(title);
        body = normalizeMalayalam(body);
    }

    return { title, body, severity };
}

function validateTemplateVariables(templateKey, variables = {}) {
    const expected = TEMPLATE_VARIABLES[templateKey];
    if (!expected) return { valid: true, missing: [] };

    const vars = { ...variables };
    if (vars.rain_mm !== undefined && vars.rainfall === undefined) vars.rainfall = vars.rain_mm;
    if (vars.wind_kmh !== undefined && vars.wind === undefined) vars.wind = vars.wind_kmh;

    const missing = expected.filter(k => !(k in vars) || vars[k] == null || vars[k] === '' || String(vars[k]) === 'undefined' || String(vars[k]) === 'null' || String(vars[k]) === 'NaN');
    return { valid: missing.length === 0, missing };
}

function getTemplateSeverity(templateKey) {
    const tpl = NOTIFICATION_TEMPLATES[templateKey];
    return tpl ? tpl.severity : 'INFO';
}

// Documented IMD Rainfall Severity Thresholds (mm/h)
const RAIN_THRESHOLDS = {
    LIGHT_MAX: 2.5,     // < 2.5 mm/h: Light rain => NO push alert
    MODERATE_MAX: 7.5,  // 2.5 to < 7.5 mm/h: Moderate rain => ADVISORY (Rain expected)
    HEAVY_MAX: 35.0     // 7.5 to < 35.0 mm/h: Heavy rain => WARNING (Heavy rain alert)
                        // >= 35.0 mm/h: Extreme rain => CRITICAL (Torrential alert)
};

/**
 * Evaluate rainfall against documented IMD thresholds:
 * - light < 2.5 mm/h => no push alert (sendAlert: false)
 * - moderate 2.5 to < 7.5 mm/h => ADVISORY (MEDIUM priority, "Rain Expected")
 * - heavy 7.5 to < 35 mm/h => WARNING (HIGH priority, "Heavy Rain Alert")
 * - extreme >= 35 mm/h => CRITICAL (CRITICAL priority, "Torrential Rain Alert")
 */
function evaluateRainAlert(rainfallMm) {
    if (rainfallMm == null || isNaN(rainfallMm) || Number(rainfallMm) < 0) {
        return {
            sendAlert: false,
            rainfall: null,
            classification: 'NONE',
            severity: 'NONE',
            templateKey: null,
            priority: null,
            titleText: '',
            reason: 'Missing or negative rainfall measurement'
        };
    }
    const mm = Number(rainfallMm);
    if (mm < RAIN_THRESHOLDS.LIGHT_MAX) {
        return {
            sendAlert: false,
            rainfall: mm,
            classification: 'LIGHT',
            severity: 'NONE',
            templateKey: null,
            priority: null,
            titleText: '',
            reason: `Rainfall ${mm} mm/h is light (< ${RAIN_THRESHOLDS.LIGHT_MAX} mm/h): push alert suppressed`
        };
    } else if (mm < RAIN_THRESHOLDS.MODERATE_MAX) {
        return {
            sendAlert: true,
            rainfall: mm,
            classification: 'MODERATE',
            severity: 'ADVISORY',
            templateKey: 'WEATHER_RAIN_MODERATE',
            priority: 'MEDIUM',
            titleText: 'Rain Expected',
            reason: `Rainfall ${mm} mm/h is moderate (2.5 - 7.5 mm/h)`
        };
    } else if (mm < RAIN_THRESHOLDS.HEAVY_MAX) {
        return {
            sendAlert: true,
            rainfall: mm,
            classification: 'HEAVY',
            severity: 'WARNING',
            templateKey: 'WEATHER_RAIN',
            priority: 'HIGH',
            titleText: 'Heavy Rain Alert',
            reason: `Rainfall ${mm} mm/h is heavy (7.5 - 35 mm/h)`
        };
    } else {
        return {
            sendAlert: true,
            rainfall: mm,
            classification: 'EXTREME',
            severity: 'CRITICAL',
            templateKey: 'WEATHER_RAIN_EXTREME',
            priority: 'CRITICAL',
            titleText: 'Torrential Rain Alert',
            reason: `Rainfall ${mm} mm/h is extreme/torrential (>= 35 mm/h)`
        };
    }
}

const LANG_NATIVE_SCRIPT_RE = {
    hi: /[\u0900-\u097F]/,
    kn: /[\u0C80-\u0CFF]/,
    te: /[\u0C00-\u0C7F]/,
    ta: /[\u0B80-\u0BFF]/,
    ml: /[\u0D00-\u0D7F]/
};

const CUSTOM_ALERT_I18N = {
    en: {
        priorities: { CRITICAL: 'CRITICAL', HIGH: 'HIGH', MEDIUM: 'MEDIUM', LOW: 'LOW' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} Alert` : '🌾 Crop Alert'),
            WEATHER: (crop, district) => (district ? `🌦️ Weather Alert (${district})` : '🌦️ Weather Alert'),
            MARKET: (crop) => (crop ? `📈 ${crop} Market Alert` : '📈 Mandi Alert'),
            MANDI: (crop) => (crop ? `📈 ${crop} Market Alert` : '📈 Mandi Alert'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ Scheme Update: ${scheme}` : '🏛️ Government Scheme Alert'),
            GENERAL: () => '🔔 Krishi Vaani Update'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} crop advisory:` : 'Crop advisory:'),
            WEATHER: (crop, district) => (district ? `Weather advisory for ${district}:` : 'Weather advisory:'),
            MARKET: (crop) => (crop ? `${crop} market update:` : 'Market update:'),
            MANDI: (crop) => (crop ? `${crop} market update:` : 'Market update:'),
            SCHEME: (crop, district, scheme) => (scheme ? `Scheme update (${scheme}):` : 'Scheme update:'),
            GENERAL: () => 'Farming advisory:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `AlertGuard check for ${crop} in ${area} — delivery active.`
            : `AlertGuard check in ${area} — delivery active.`)
    },
    hi: {
        priorities: { CRITICAL: 'गंभीर', HIGH: 'उच्च', MEDIUM: 'मध्यम', LOW: 'कम' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} फसल अलर्ट` : '🌾 फसल अलर्ट'),
            WEATHER: (crop, district) => (district ? `🌦️ मौसम अलर्ट (${district})` : '🌦️ मौसम अलर्ट'),
            MARKET: (crop) => (crop ? `📈 ${crop} मंडी अलर्ट` : '📈 मंडी अलर्ट'),
            MANDI: (crop) => (crop ? `📈 ${crop} मंडी अलर्ट` : '📈 मंडी अलर्ट'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ योजना अपडेट: ${scheme}` : '🏛️ सरकारी योजना अलर्ट'),
            GENERAL: () => '🔔 कृषि वाणी अपडेट'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} फसल सलाह:` : 'फसल सलाह:'),
            WEATHER: (crop, district) => (district ? `${district} के लिए मौसम सलाह:` : 'मौसम सलाह:'),
            MARKET: (crop) => (crop ? `${crop} बाज़ार अपडेट:` : 'बाज़ार अपडेट:'),
            MANDI: (crop) => (crop ? `${crop} बाज़ार अपडेट:` : 'बाज़ार अपडेट:'),
            SCHEME: (crop, district, scheme) => (scheme ? `योजना जानकारी (${scheme}):` : 'योजना जानकारी:'),
            GENERAL: () => 'कृषि सूचना:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `${area} में ${crop} के लिए AlertGuard जांच सक्रिय है।`
            : `${area} में AlertGuard जांच सक्रिय है।`)
    },
    kn: {
        priorities: { CRITICAL: 'ತುರ್ತು', HIGH: 'ಹೆಚ್ಚು', MEDIUM: 'ಮಧ್ಯಮ', LOW: 'ಕಡಿಮೆ' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} ಬೆಳೆ ಅಲರ್ಟ್` : '🌾 ಬೆಳೆ ಅಲರ್ಟ್'),
            WEATHER: (crop, district) => (district ? `🌦️ ಹವಾಮಾನ ಅಲರ್ಟ್ (${district})` : '🌦️ ಹವಾಮಾನ ಅಲರ್ಟ್'),
            MARKET: (crop) => (crop ? `📈 ${crop} ಮಾರುಕಟ್ಟೆ ಅಲರ್ಟ್` : '📈 ಮಾರುಕಟ್ಟೆ ಅಲರ್ಟ್'),
            MANDI: (crop) => (crop ? `📈 ${crop} ಮಾರುಕಟ್ಟೆ ಅಲರ್ಟ್` : '📈 ಮಾರುಕಟ್ಟೆ ಅಲರ್ಟ್'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ ಯೋಜನೆ ಅಪ್‌ಡೇಟ್: ${scheme}` : '🏛️ ಸರ್ಕಾರಿ ಯೋಜನೆ ಅಲರ್ಟ್'),
            GENERAL: () => '🔔 ಕೃಷಿ ವಾಣಿ ಅಪ್‌ಡೇಟ್'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} ಬೆಳೆ ಸಲಹೆ:` : 'ಬೆಳೆ ಸಲಹೆ:'),
            WEATHER: (crop, district) => (district ? `${district} ಹವಾಮಾನ ಸಲಹೆ:` : 'ಹವಾಮಾನ ಸಲಹೆ:'),
            MARKET: (crop) => (crop ? `${crop} ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:` : 'ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:'),
            MANDI: (crop) => (crop ? `${crop} ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:` : 'ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:'),
            SCHEME: (crop, district, scheme) => (scheme ? `ಯೋಜನೆ ಮಾಹಿತಿ (${scheme}):` : 'ಯೋಜನೆ ಮಾಹಿತಿ:'),
            GENERAL: () => 'ಕೃಷಿ ಮಾಹಿತಿ:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `${area} ನಲ್ಲಿ ${crop} ಗಾಗಿ AlertGuard ಪರಿಶೀಲನೆ ಸಕ್ರಿಯವಾಗಿದೆ.`
            : `${area} ನಲ್ಲಿ AlertGuard ಪರಿಶೀಲನೆ ಸಕ್ರಿಯವಾಗಿದೆ.`)
    },
    te: {
        priorities: { CRITICAL: 'అత్యవసర', HIGH: 'అధిక', MEDIUM: 'మధ్యస్థ', LOW: 'తక్కువ' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} పంట హెచ్చరిక` : '🌾 పంట హెచ్చరిక'),
            WEATHER: (crop, district) => (district ? `🌦️ వాతావరణ హెచ్చరిక (${district})` : '🌦️ వాతావరణ హెచ్చరిక'),
            MARKET: (crop) => (crop ? `📈 ${crop} మార్కెట్ హెచ్చరిక` : '📈 మార్కెట్ హెచ్చరిక'),
            MANDI: (crop) => (crop ? `📈 ${crop} మార్కెట్ హెచ్చరిక` : '📈 మార్కెట్ హెచ్చరిక'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ పథకం అప్‌డేట్: ${scheme}` : '🏛️ ప్రభుత్వ పథకం హెచ్చరిక'),
            GENERAL: () => '🔔 కృషి వాణి అప్‌డేట్'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} పంట సలహా:` : 'పంట సలహా:'),
            WEATHER: (crop, district) => (district ? `${district} వాతావరణ సలహా:` : 'వాతావరణ సలహా:'),
            MARKET: (crop) => (crop ? `${crop} మార్కెట్ సమాచారం:` : 'మార్కెట్ సమాచారం:'),
            MANDI: (crop) => (crop ? `${crop} మార్కెట్ సమాచారం:` : 'మార్కెట్ సమాచారం:'),
            SCHEME: (crop, district, scheme) => (scheme ? `పథకం సమాచారం (${scheme}):` : 'పథకం సమాచారం:'),
            GENERAL: () => 'వ్యవసాయ సమాచారం:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `${area} లో ${crop} కోసం AlertGuard తనిఖీ సక్రియంగా ఉంది.`
            : `${area} లో AlertGuard తనిఖీ సక్రియంగా ఉంది.`)
    },
    ta: {
        priorities: { CRITICAL: 'அவசரம்', HIGH: 'அதிகம்', MEDIUM: 'நடுத்தரம்', LOW: 'குறைவு' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} பயிர் எச்சரிக்கை` : '🌾 பயிர் எச்சரிக்கை'),
            WEATHER: (crop, district) => (district ? `🌦️ வானிலை எச்சரிக்கை (${district})` : '🌦️ வானிலை எச்சரிக்கை'),
            MARKET: (crop) => (crop ? `📈 ${crop} சந்தை எச்சரிக்கை` : '📈 சந்தை எச்சரிக்கை'),
            MANDI: (crop) => (crop ? `📈 ${crop} சந்தை எச்சரிக்கை` : '📈 சந்தை எச்சரிக்கை'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ திட்டம் புதுப்பிப்பு: ${scheme}` : '🏛️ அரசு திட்ட எச்சரிக்கை'),
            GENERAL: () => '🔔 கிருஷி வாணி புதுப்பிப்பு'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} பயிர் ஆலோசனை:` : 'பயிர் ஆலோசனை:'),
            WEATHER: (crop, district) => (district ? `${district} வானிலை ஆலோசனை:` : 'வானிலை ஆலோசனை:'),
            MARKET: (crop) => (crop ? `${crop} சந்தை தகவல்:` : 'சந்தை தகவல்:'),
            MANDI: (crop) => (crop ? `${crop} சந்தை தகவல்:` : 'சந்தை தகவல்:'),
            SCHEME: (crop, district, scheme) => (scheme ? `திட்ட தகவல் (${scheme}):` : 'திட்ட தகவல்:'),
            GENERAL: () => 'விவசாய தகவல்:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `${area} பகுதியில் ${crop} பயிருக்கான AlertGuard சோதனை செயலில் உள்ளது.`
            : `${area} பகுதியில் AlertGuard சோதனை செயலில் உள்ளது.`)
    },
    ml: {
        priorities: { CRITICAL: 'അടിയന്തരം', HIGH: 'ഉയർന്ന', MEDIUM: 'മിതമായ', LOW: 'കുറഞ്ഞ' },
        titleByType: {
            CROP: (crop) => (crop ? `🌾 ${crop} വിള മുന്നറിയിപ്പ്` : '🌾 വിള മുന്നറിയിപ്പ്'),
            WEATHER: (crop, district) => (district ? `🌦️ കാലാവസ്ഥ മുന്നറിയിപ്പ് (${district})` : '🌦️ കാലാവസ്ഥ മുന്നറിയിപ്പ്'),
            MARKET: (crop) => (crop ? `📈 ${crop} വിപണി മുന്നറിയിപ്പ്` : '📈 വിപണി മുന്നറിയിപ്പ്'),
            MANDI: (crop) => (crop ? `📈 ${crop} വിപണി മുന്നറിയിപ്പ്` : '📈 വിപണി മുന്നറിയിപ്പ്'),
            SCHEME: (crop, district, scheme) => (scheme ? `🏛️ പദ്ധതി അപ്‌ഡേറ്റ്: ${scheme}` : '🏛️ സർക്കാർ പദ്ധതി മുന്നറിയിപ്പ്'),
            GENERAL: () => '🔔 കൃഷി വാണി അപ്‌ഡേറ്റ്'
        },
        bodyLeadByType: {
            CROP: (crop) => (crop ? `${crop} വിള നിർദ്ദേശം:` : 'വിള നിർദ്ദേശം:'),
            WEATHER: (crop, district) => (district ? `${district} കാലാവസ്ഥ നിർദ്ദേശം:` : 'കാലാവസ്ഥ നിർദ്ദേശം:'),
            MARKET: (crop) => (crop ? `${crop} വിപണി വിവരം:` : 'വിപണി വിവരം:'),
            MANDI: (crop) => (crop ? `${crop} വിപണി വിവരം:` : 'വിപണി വിവരം:'),
            SCHEME: (crop, district, scheme) => (scheme ? `പദ്ധതി വിവരം (${scheme}):` : 'പദ്ധതി വിവരം:'),
            GENERAL: () => 'കാർഷിക വിവരം:'
        },
        alertGuardCheck: (crop, area) => (crop
            ? `${area} പ്രദേശത്ത് ${crop} വിളയ്ക്കായുള്ള AlertGuard പരിശോധന സജീവമാണ്.`
            : `${area} പ്രദേശത്ത് AlertGuard പരിശോധന സജീവമാണ്.`)
    }
};

/**
 * Localize custom notification title/message according to farmer's saved language
 * without altering dynamic entity names (crop, district, schemeName) or native text.
 */
function formatCustomNotification({
    lang = 'en',
    type = 'GENERAL',
    priority = 'MEDIUM',
    crop = null,
    district = null,
    schemeName = null,
    title = '',
    message = ''
} = {}) {
    const validLang = resolveEffectiveLanguage(lang);
    const dict = CUSTOM_ALERT_I18N[validLang] || CUSTOM_ALERT_I18N.en;
    const normType = String(type || 'GENERAL').toUpperCase();
    const normPriority = String(priority || 'MEDIUM').toUpperCase();

    const cleanCrop = (crop && String(crop).trim().toLowerCase() !== 'crop') ? String(crop).trim() : null;
    const localizedCrop = cleanCrop ? localizeCropName(cleanCrop, validLang) : null;
    const cleanDistrict = (district && String(district).trim()) ? String(district).trim() : null;
    const cleanScheme = (schemeName && String(schemeName).trim()) ? String(schemeName).trim() : null;
    const rawTitle = replaceKnownEnumsInText(String(title || '').trim(), validLang);
    const rawMessage = replaceKnownEnumsInText(String(message || '').trim(), validLang);

    if (validLang === 'en') {
        const titleFn = dict.titleByType[normType] || dict.titleByType.GENERAL;
        const fallbackTitle = `${titleFn(cleanCrop, cleanDistrict, cleanScheme)} [${normPriority}]`;
        const fallbackMsg = NOTIFICATION_TEMPLATES.GENERIC_ALERT.en.body;
        return {
            title: rawTitle || fallbackTitle,
            body: rawMessage || fallbackMsg
        };
    }

    const nativeRe = LANG_NATIVE_SCRIPT_RE[validLang];
    const titleHasNative = Boolean(nativeRe && rawTitle && nativeRe.test(rawTitle));
    const msgHasNative = Boolean(nativeRe && rawMessage && nativeRe.test(rawMessage));

    const prioLabel = dict.priorities[normPriority] || normPriority;
    const titleFn = dict.titleByType[normType] || dict.titleByType.GENERAL;
    const localizedTitle = titleHasNative
        ? rawTitle
        : `${titleFn(localizedCrop, cleanDistrict, cleanScheme)} [${prioLabel}]`;

    let localizedBody = rawMessage;
    const checkMatch = rawMessage.match(/^AlertGuard test check for (.+?) in (.+?)\s*[—-]\s*delivery active\.?$/i);
    const diseaseMatch = rawMessage.match(/^High\s+(.+?)\s+risk(?:\s+for\s+(.+?))?\s+in\s+(.+?)(?:\s*\((\d+(?:\.\d+)?)%\s*humidity\))?\.\s*(?:See recommended steps in the app\.?)?$/i);
    if (checkMatch) {
        const matchedCropRaw = cleanCrop || (checkMatch[1] && checkMatch[1].trim().toLowerCase() !== 'your crop' ? checkMatch[1].trim() : null);
        const matchedCrop = matchedCropRaw ? localizeCropName(matchedCropRaw, validLang) : null;
        const matchedArea = cleanDistrict || checkMatch[2].trim();
        localizedBody = dict.alertGuardCheck(matchedCrop, matchedArea);
    } else if (diseaseMatch) {
        const tplOut = formatTemplate('CROP_DISEASE_RISK', validLang, {
            crop: cleanCrop || (diseaseMatch[2] ? diseaseMatch[2].trim() : null),
            risk: diseaseMatch[1].trim(),
            district: cleanDistrict || (diseaseMatch[3] && diseaseMatch[3].trim().toLowerCase() !== 'your area' ? diseaseMatch[3].trim() : null),
            humidity: diseaseMatch[4] || null
        });
        return {
            title: titleHasNative ? rawTitle : tplOut.title,
            body: tplOut.body
        };
    } else if (!rawMessage) {
        localizedBody = (NOTIFICATION_TEMPLATES.GENERIC_ALERT[validLang] || NOTIFICATION_TEMPLATES.GENERIC_ALERT.en).body;
    } else if (!msgHasNative && normType === 'CROP' && /(irrigat|moisture|soil|water)/i.test(rawMessage)) {
        const tplOut = formatTemplate('IRRIGATION_ADVICE', validLang, {
            crop: cleanCrop,
            district: cleanDistrict
        });
        return {
            title: titleHasNative ? rawTitle : tplOut.title,
            body: tplOut.body
        };
    } else if (!msgHasNative && normType === 'CROP' && /(leaf|blight|blast|rust|fungal|bacterial|spot|pest|disease|humidity)/i.test(rawMessage)) {
        const inferredRisk = /blast/i.test(rawMessage)
            ? 'blast disease'
            : /rust/i.test(rawMessage)
                ? 'rust disease'
                : /(fungal|blight|spot|bacterial)/i.test(rawMessage)
                    ? 'fungal disease'
                    : 'field risk';
        const tplOut = formatTemplate('CROP_DISEASE_RISK', validLang, {
            crop: cleanCrop,
            risk: inferredRisk,
            district: cleanDistrict
        });
        return {
            title: titleHasNative ? rawTitle : tplOut.title,
            body: tplOut.body
        };
    } else if (!msgHasNative) {
        const leadFn = dict.bodyLeadByType[normType] || dict.bodyLeadByType.GENERAL;
        const lead = leadFn(localizedCrop, cleanDistrict, cleanScheme);
        localizedBody = `${lead} ${rawMessage}`;
    }

    if (validLang === 'ml') {
        return {
            title: normalizeMalayalam(localizedTitle),
            body: normalizeMalayalam(localizedBody)
        };
    }
    return {
        title: localizedTitle,
        body: localizedBody
    };
}

/**
 * Safely localize a stored notification record at read-time without mutating DB rows.
 * 1. Re-renders structured notifications carrying metadata.templateKey + metadata.templateVars.
 * 2. Safely reconstructs known legacy English notification records from metadata/content patterns.
 * 3. Preserves native-script records and falls back via formatCustomNotification without data loss.
 */
function localizeStoredNotification(record, targetLang = 'en') {
    if (!record || typeof record !== 'object') return record;
    const validLang = resolveEffectiveLanguage(targetLang);
    const meta = (record.metadata && typeof record.metadata === 'object') ? record.metadata : {};
    const rawTitle = String(record.title || '').trim();
    const rawMessage = String(record.message || '').trim();
    const normType = String(record.type || 'GENERAL').toUpperCase();
    const normPriority = String(record.priority || 'MEDIUM').toUpperCase();

    // 1. Structured template metadata (all newly created notifications)
    if (meta.templateKey && Object.prototype.hasOwnProperty.call(NOTIFICATION_TEMPLATES, meta.templateKey)) {
        const storedLang = meta.lang ? resolveEffectiveLanguage(meta.lang) : null;
        const hasRawEnumLeak = `${rawTitle} ${rawMessage}`
            .split(/\s+/)
            .some((w) => isRawEnumIdentifier(w.replace(/^[^A-Za-z0-9_]+|[^A-Za-z0-9_]+$/g, '')));
        if (storedLang === validLang && rawTitle && rawMessage && !hasRawEnumLeak) {
            return record;
        }
        const tplVars = (meta.templateVars && typeof meta.templateVars === 'object')
            ? { ...meta.templateVars }
            : {
                crop: meta.crop || null,
                district: meta.district || null,
                risk: meta.riskType || meta.risk || meta.condition || null,
                condition: meta.condition || null,
                humidity: meta.humidity != null ? String(meta.humidity) : null,
                temp: meta.temp != null ? String(meta.temp) : null,
                wind: meta.wind != null ? String(meta.wind) : null,
                rainfall: meta.rainfall != null ? String(meta.rainfall) : null,
                hours: meta.hours != null ? String(meta.hours) : '3',
                mandi: meta.mandi || null,
                price: meta.price != null ? String(meta.price) : null,
                change: meta.change != null ? String(meta.change) : null,
                schemeName: meta.schemeName || null
            };
        const localized = formatTemplate(meta.templateKey, validLang, tplVars);
        return {
            ...record,
            title: localized.title,
            message: localized.body
        };
    }

    // If stored notification is already in targetLang or non-English native script matches targetLang
    const nativeRe = LANG_NATIVE_SCRIPT_RE[validLang];
    if (validLang === 'en' && (!meta.lang || meta.lang === 'en')) {
        return record;
    }
    if (meta.lang === validLang && nativeRe && nativeRe.test(rawTitle) && nativeRe.test(rawMessage)) {
        return record;
    }

    // 2. Reconstruct legacy stored English notifications from metadata + known message/title shapes
    let inferredKey = null;
    const inferredVars = {
        crop: meta.crop || null,
        district: meta.district || null,
        humidity: meta.humidity != null ? String(meta.humidity) : null,
        temp: meta.temp != null ? String(meta.temp) : null,
        wind: meta.wind != null ? String(meta.wind) : null,
        rainfall: meta.rainfall != null ? String(meta.rainfall) : null,
        hours: meta.hours != null ? String(meta.hours) : '3',
        risk: meta.riskType || meta.risk || meta.condition || null,
        condition: meta.condition || null,
        mandi: meta.mandi || null,
        price: meta.price != null ? String(meta.price) : null,
        change: meta.change != null ? String(meta.change) : null,
        schemeName: meta.schemeName || null
    };

    const diseaseMsgMatch = rawMessage.match(/^High\s+(.+?)\s+risk(?:\s+for\s+(.+?))?\s+in\s+(.+?)(?:\s*\((\d+(?:\.\d+)?)%\s*humidity\))?\.\s*(?:See recommended steps in the app\.?)?$/i);
    if (diseaseMsgMatch || normType === 'CROP' && (meta.condition || /Disease Risk/i.test(rawTitle))) {
        inferredKey = 'CROP_DISEASE_RISK';
        if (diseaseMsgMatch) {
            inferredVars.risk = inferredVars.risk || diseaseMsgMatch[1].trim();
            inferredVars.crop = inferredVars.crop || (diseaseMsgMatch[2] ? diseaseMsgMatch[2].trim() : null);
            const parsedDist = diseaseMsgMatch[3] ? diseaseMsgMatch[3].trim() : null;
            if (!inferredVars.district && parsedDist && parsedDist.toLowerCase() !== 'your area') {
                inferredVars.district = parsedDist;
            }
            if (!inferredVars.humidity && diseaseMsgMatch[4]) {
                inferredVars.humidity = diseaseMsgMatch[4];
            }
        }
    } else if (normType === 'WEATHER') {
        const cond = String(meta.condition || '').toLowerCase();
        if (cond === 'temp_high' || /Extreme Heat Warning/i.test(rawTitle)) inferredKey = 'WEATHER_HEAT';
        else if (cond === 'wind_high' || /Strong Wind Alert/i.test(rawTitle)) inferredKey = 'WEATHER_WIND';
        else if (cond === 'humidity_high' || /Disease Risk/i.test(rawTitle)) {
            inferredKey = 'CROP_DISEASE_RISK';
            inferredVars.risk = inferredVars.risk || 'fungal disease risk';
        } else if (cond === 'moderate_rain' || /Rain Expected/i.test(rawTitle)) inferredKey = 'WEATHER_RAIN_MODERATE';
        else if (/Torrential Rain Alert/i.test(rawTitle)) inferredKey = 'WEATHER_RAIN_EXTREME';
        else if (/Cyclone|Severe Storm/i.test(rawTitle)) inferredKey = 'WEATHER_CYCLONE';
        else if (cond === 'heavy_rain' || /Heavy Rain Alert/i.test(rawTitle)) inferredKey = 'WEATHER_RAIN';
    } else if (normType === 'MANDI' || normType === 'MARKET') {
        const spikeMatch = rawMessage.match(/^(.+?)\s+at\s+(.+?):\s*₹?(\d+(?:\.\d+)?)\/qtl\s*\(([^)]+?)\s*(up|drop)\)/i);
        if (spikeMatch) {
            inferredVars.crop = inferredVars.crop || spikeMatch[1].trim();
            inferredVars.mandi = inferredVars.mandi || spikeMatch[2].trim();
            inferredVars.price = inferredVars.price || spikeMatch[3];
            inferredVars.change = inferredVars.change || spikeMatch[4].replace(/%/g, '').trim();
            inferredKey = spikeMatch[5].toLowerCase() === 'drop' ? 'MANDI_PRICE_DROP' : 'MANDI_PRICE_SPIKE';
        } else if (/Price Down|falling/i.test(rawTitle + ' ' + rawMessage)) {
            inferredKey = 'MANDI_PRICE_DROP';
        } else if (/Price Up|rising/i.test(rawTitle + ' ' + rawMessage)) {
            inferredKey = 'MANDI_PRICE_SPIKE';
        }
    } else if (normType === 'SCHEME') {
        const c = String(meta.condition || '').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(NOTIFICATION_TEMPLATES, c)) {
            inferredKey = c;
        }
    } else if (/Notification Test Passed|Krishi Vaani Test Notification/i.test(rawTitle)) {
        inferredKey = 'TEST_NOTIFICATION';
    } else if (/Welcome to Krishi Vaani/i.test(rawTitle)) {
        inferredKey = 'WELCOME';
    }

    if (inferredKey) {
        const localized = formatTemplate(inferredKey, validLang, inferredVars);
        return {
            ...record,
            title: localized.title,
            message: localized.body
        };
    }

    // 3. Safe read-time custom localization without losing original information
    if (validLang !== 'en') {
        const customOut = formatCustomNotification({
            lang: validLang,
            type: normType,
            priority: normPriority,
            crop: inferredVars.crop,
            district: inferredVars.district,
            schemeName: inferredVars.schemeName,
            title: rawTitle,
            message: rawMessage
        });
        return {
            ...record,
            title: customOut.title,
            message: customOut.body
        };
    }

    return record;
}

module.exports = {
    NOTIFICATION_TEMPLATES,
    SUPPORTED_LANGUAGES,
    resolveEffectiveLanguage,
    TEMPLATE_VARIABLES,
    DISTRICT_FALLBACKS,
    RISK_LABELS_I18N,
    CROP_NAMES_I18N,
    BRAND_PREFIX_I18N,
    SW_ACTION_LABELS,
    RAIN_THRESHOLDS,
    evaluateRainAlert,
    localizeRiskLabel,
    localizeCropName,
    resolveConditionTemplateKey,
    isRawEnumIdentifier,
    replaceKnownEnumsInText,
    getBrandPrefix,
    getSwActionLabels,
    formatTemplate,
    formatCustomNotification,
    localizeStoredNotification,
    validateTemplateVariables,
    getTemplateSeverity,
    normalizeMalayalam,
    fixSentenceCapitalization
};

