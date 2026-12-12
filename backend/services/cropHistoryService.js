if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const axios = require('axios');
const { query } = require('../config/db');

const CROP_PROD_RESOURCE_ID = '35be999b-0208-4354-b557-f6ca9a5355de';
const CROP_PROD_URL = `https://api.data.gov.in/resource/${CROP_PROD_RESOURCE_ID}`;

let schemaEnsured = false;
const inflightDistrictSyncs = new Map();

/**
 * Normalize common modern/historical Indian district spelling variations so
 * live user profile districts match the 1997+ Census/DACNET names in 35be999b.
 */
const DISTRICT_ALIAS_MAP = {
  'bengaluru urban': ['BENGALURU URBAN', 'BANGALORE URBAN'],
  'bengaluru rural': ['BANGALORE RURAL', 'BENGALURU RURAL'],
  'bengaluru north': ['BENGALURU URBAN', 'BANGALORE URBAN'],
  'bengaluru south': ['BENGALURU URBAN', 'BANGALORE URBAN'],
  'bangalore': ['BENGALURU URBAN', 'BANGALORE URBAN', 'BANGALORE RURAL'],
  'mysuru': ['MYSORE', 'MYSURU'],
  'belagavi': ['BELGAUM', 'BELAGAVI'],
  'kalaburagi': ['GULBARGA', 'KALABURAGI'],
  'vijayapura': ['BIJAPUR', 'VIJAYAPURA'],
  'shivamogga': ['SHIMOGA', 'SHIVAMOGGA'],
  'tumakuru': ['TUMKUR', 'TUMAKURU'],
  'ballari': ['BELLARY', 'BALLARI'],
  'chikkamagaluru': ['CHIKMAGALUR', 'CHIKKAMAGALURU'],
  'chikkaballapura': ['CHIKBALLAPUR', 'CHIKKABALLAPURA', 'KOLAR'],
  'chikkaballapur': ['CHIKBALLAPUR', 'CHIKKABALLAPURA', 'KOLAR'],
  'hubballi': ['DHARWAD'],
  'manipal': ['UDUPI'],
  'thiruchirappalli': ['TIRUCHIRAPPALLI'],
  'tiruchirappalli': ['TIRUCHIRAPPALLI'],
  'thiruvannamalai': ['TIRUVANNAMALAI'],
  'thiruppur': ['TIRUPPUR', 'COIMBATORE'],
  'tiruppur': ['TIRUPPUR', 'COIMBATORE'],
  'thoothukudi': ['THOOTHUKUDI', 'TUTICORIN'],
  'prayagraj': ['ALLAHABAD', 'PRAYAGRAJ'],
  'varanasi': ['VARANASI'],
  'ayodhya': ['FAIZABAD', 'AYODHYA'],
  'gurugram': ['GURGAON', 'GURUGRAM'],
  'narmadapuram': ['HOSHANGABAD', 'NARMADAPURAM'],
  'chhatrapati sambhajinagar': ['AURANGABAD', 'CHHATRAPATI SAMBHAJINAGAR'],
  'dharashiv': ['OSMANABAD', 'DHARASHIV'],
  'ahilyanagar': ['AHMEDNAGAR', 'AHILYANAGAR']
};

const STATE_ALIAS_MAP = {
  'telangana': ['Telangana', 'Andhra Pradesh'],
  'uttarakhand': ['Uttarakhand', 'Uttar Pradesh'],
  'chhattisgarh': ['Chhattisgarh', 'Madhya Pradesh'],
  'jharkhand': ['Jharkhand', 'Bihar']
};

/**
 * Canonical crop mapping from DACNET/data.gov.in crop strings into
 * Krishi Vaani categories, slugs, weather bands, and localized names.
 */
const CROP_CATALOG = [
  {
    patterns: [/^rice$/i, /^paddy$/i],
    slug: 'paddy',
    displayName: 'Paddy (Rice)',
    category: 'cereals',
    idealTemp: [20, 35],
    minHumidity: 50,
    sowing: { kharif: 'Jun - Jul', rabi: 'Nov - Dec', zaid: 'Feb - Mar' },
    names: { en: 'Paddy (Rice)', kn: 'ಭತ್ತ (Paddy)', te: 'వరి (Paddy)', hi: 'धान (Paddy)', ta: 'நெல் (Paddy)', ml: 'നെല്ല് (Paddy)', mr: 'भात (Paddy)' }
  },
  {
    patterns: [/^ragi$/i, /finger\s*millet/i],
    slug: 'ragi',
    displayName: 'Finger Millet (Ragi)',
    category: 'cereals',
    idealTemp: [18, 34],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Sep - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Finger Millet (Ragi)', kn: 'ರಾಗಿ (Ragi)', te: 'రాగులు (Ragi)', hi: 'रागी (Ragi)', ta: 'கேழ்வரகு (Ragi)', ml: 'റാഗി (Ragi)', mr: 'नाचणी (Ragi)' }
  },
  {
    patterns: [/^maize$/i, /^corn$/i],
    slug: 'maize',
    displayName: 'Maize',
    category: 'cereals',
    idealTemp: [18, 34],
    minHumidity: 40,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Maize', kn: 'ಮೆಕ್ಕೆಜೋಳ (Maize)', te: 'మొక్కజొన్న (Maize)', hi: 'मक्का (Maize)', ta: 'மக்காச்சோளம் (Maize)', ml: 'ചോളം (Maize)', mr: 'मका (Maize)' }
  },
  {
    patterns: [/^wheat$/i],
    slug: 'wheat',
    displayName: 'Wheat',
    category: 'cereals',
    idealTemp: [10, 26],
    minHumidity: 30,
    sowing: { kharif: 'Oct - Nov', rabi: 'Oct - Dec', zaid: 'Feb - Mar' },
    names: { en: 'Wheat', kn: 'ಗೋಧಿ (Wheat)', te: 'గోధుమలు (Wheat)', hi: 'गेहूं (Wheat)', ta: 'கோதுமை (Wheat)', ml: 'ഗോതമ്പ് (Wheat)', mr: 'गहू (Wheat)' }
  },
  {
    patterns: [/^jowar$/i, /sorghum/i],
    slug: 'jowar',
    displayName: 'Sorghum (Jowar)',
    category: 'cereals',
    idealTemp: [20, 38],
    minHumidity: 25,
    sowing: { kharif: 'Jun - Jul', rabi: 'Sep - Oct', zaid: 'Feb - Mar' },
    names: { en: 'Sorghum (Jowar)', kn: 'ಜೋಳ (Jowar)', te: 'జొన్నలు (Jowar)', hi: 'ज्वार (Jowar)', ta: 'சோளம் (Jowar)', ml: 'ചോളം (Jowar)', mr: 'ज्वारी (Jowar)' }
  },
  {
    patterns: [/^bajra$/i, /pearl\s*millet/i],
    slug: 'bajra',
    displayName: 'Pearl Millet (Bajra)',
    category: 'cereals',
    idealTemp: [22, 40],
    minHumidity: 25,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Pearl Millet (Bajra)', kn: 'ಸಜ್ಜೆ (Bajra)', te: 'సజ్జలు (Bajra)', hi: 'बाजरा (Bajra)', ta: 'கம்பு (Bajra)', ml: 'കമ്പ് (Bajra)', mr: 'बाजरी (Bajra)' }
  },
  {
    patterns: [/arhar|tur/i, /pigeon\s*pea/i],
    slug: 'tur',
    displayName: 'Tur / Arhar (Pigeon Pea)',
    category: 'pulses',
    idealTemp: [20, 35],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Tur / Arhar (Pigeon Pea)', kn: 'ತೊಗರಿ (Tur)', te: 'కందులు (Red Gram)', hi: 'अरहर / तुअर (Tur)', ta: 'துவரை (Tur)', ml: 'തുവര (Tur)', mr: 'तूर (Tur)' }
  },
  {
    patterns: [/moong|green\s*gram/i],
    slug: 'moong',
    displayName: 'Green Gram (Moong)',
    category: 'pulses',
    idealTemp: [20, 36],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Mar - Apr' },
    names: { en: 'Green Gram (Moong)', kn: 'ಹೆಸರು ಕಾಳು (Moong)', te: 'పెసలు (Green Gram)', hi: 'मूंग (Moong)', ta: 'பாசிப்பயறு (Moong)', ml: 'ചെറുപയർ (Moong)', mr: 'मूग (Moong)' }
  },
  {
    patterns: [/urad|black\s*gram/i],
    slug: 'urad',
    displayName: 'Black Gram (Urad)',
    category: 'pulses',
    idealTemp: [20, 36],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Black Gram (Urad)', kn: 'ಉದ್ದಿನ ಕಾಳು (Urad)', te: 'మినుములు (Black Gram)', hi: 'उड़द (Urad)', ta: 'உளுந்து (Urad)', ml: 'ഉഴുന്ന് (Urad)', mr: 'उडीद (Urad)' }
  },
  {
    patterns: [/^gram$/i, /bengal\s*gram/i, /chickpea/i, /chana/i],
    slug: 'chana',
    displayName: 'Bengal Gram (Chickpea)',
    category: 'pulses',
    idealTemp: [14, 28],
    minHumidity: 25,
    sowing: { kharif: 'Oct - Nov', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Bengal Gram (Chana)', kn: 'ಕಡಲೆ ಕಾಳು (Chana)', te: 'శనగలు (Bengal Gram)', hi: 'चना (Chana)', ta: 'கொண்டைக்கடலை (Chana)', ml: 'കടല (Chana)', mr: 'हरभरा (Chana)' }
  },
  {
    patterns: [/horse[-\s]*gram/i],
    slug: 'horsegram',
    displayName: 'Horse Gram (Kulthi)',
    category: 'pulses',
    idealTemp: [18, 32],
    minHumidity: 30,
    sowing: { kharif: 'Aug - Sep', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Horse Gram (Kulthi)', kn: 'ಹುರುಳಿ (Horse Gram)', te: 'ఉలవలు (Horse Gram)', hi: 'कुलथी (Horse Gram)', ta: 'கொள்ளு (Horse Gram)', ml: 'മുതിര (Horse Gram)', mr: 'कुळीथ (Horse Gram)' }
  },
  {
    patterns: [/cowpea/i, /lobia/i],
    slug: 'cowpea',
    displayName: 'Cowpea (Lobia)',
    category: 'pulses',
    idealTemp: [20, 35],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Apr' },
    names: { en: 'Cowpea (Lobia)', kn: 'ಅಲಸಂದೆ (Cowpea)', te: 'అలసందలు (Cowpea)', hi: 'लोबिया (Cowpea)', ta: 'தட்டைப்பயறு (Cowpea)', ml: 'വൻപയർ (Cowpea)', mr: 'चवळी (Cowpea)' }
  },
  {
    patterns: [/groundnut/i, /peanut/i],
    slug: 'groundnut',
    displayName: 'Groundnut',
    category: 'oilseeds',
    idealTemp: [20, 35],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Jan - Mar' },
    names: { en: 'Groundnut', kn: 'ಶೇಂಗಾ / ನೆಲಗಡಲೆ (Groundnut)', te: 'వేరుశనగ (Groundnut)', hi: 'मूंगफली (Groundnut)', ta: 'நிலக்கடலை (Groundnut)', ml: 'നിലക്കടല (Groundnut)', mr: 'भुईमूग (Groundnut)' }
  },
  {
    patterns: [/soyabean|soybean/i],
    slug: 'soybean',
    displayName: 'Soybean',
    category: 'oilseeds',
    idealTemp: [20, 34],
    minHumidity: 45,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Soybean', kn: 'ಸೋಯಾಬೀನ್ (Soybean)', te: 'సోయాబీన్ (Soybean)', hi: 'सोयाबीन (Soybean)', ta: 'சோயாபீன்ஸ் (Soybean)', ml: 'സോയാബീൻ (Soybean)', mr: 'सोयाबीन (Soybean)' }
  },
  {
    patterns: [/sunflower/i],
    slug: 'sunflower',
    displayName: 'Sunflower',
    category: 'oilseeds',
    idealTemp: [18, 34],
    minHumidity: 30,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Sunflower', kn: 'ಸೂರ್ಯಕಾಂತಿ (Sunflower)', te: 'పొద్దుతిరుగుడు (Sunflower)', hi: 'सूरजमुखी (Sunflower)', ta: 'சூரியகாந்தி (Sunflower)', ml: 'സൂര്യകാന്തി (Sunflower)', mr: 'सूर्यफूल (Sunflower)' }
  },
  {
    patterns: [/sesamum|sesame|gingelly/i],
    slug: 'sesame',
    displayName: 'Sesame (Til)',
    category: 'oilseeds',
    idealTemp: [22, 38],
    minHumidity: 25,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Sesame (Til)', kn: 'ಎಳ್ಳು (Sesame)', te: 'నువ్వులు (Sesame)', hi: 'तिल (Sesame)', ta: 'எள் (Sesame)', ml: 'എള്ള് (Sesame)', mr: 'तीळ (Sesame)' }
  },
  {
    patterns: [/mustard|rapeseed/i],
    slug: 'mustard',
    displayName: 'Mustard',
    category: 'oilseeds',
    idealTemp: [12, 26],
    minHumidity: 30,
    sowing: { kharif: 'Oct - Nov', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Mustard', kn: 'ಸಾಸಿವೆ (Mustard)', te: 'ఆవాలు (Mustard)', hi: 'सरसों (Mustard)', ta: 'கடுகு (Mustard)', ml: 'കടുക് (Mustard)', mr: 'मोहरी (Mustard)' }
  },
  {
    patterns: [/castor/i],
    slug: 'castor',
    displayName: 'Castor',
    category: 'oilseeds',
    idealTemp: [20, 36],
    minHumidity: 30,
    sowing: { kharif: 'Jun - Aug', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Castor', kn: 'ಹರಳು (Castor)', te: 'ఆముదాలు (Castor)', hi: 'अरंडी (Castor)', ta: 'ஆமணக்கு (Castor)', ml: 'ആവണക്ക് (Castor)', mr: 'एरंडी (Castor)' }
  },
  {
    patterns: [/tomato/i],
    slug: 'tomato',
    displayName: 'Tomato',
    category: 'vegetables',
    idealTemp: [16, 32],
    minHumidity: 40,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Dec', zaid: 'Feb - Mar' },
    names: { en: 'Tomato', kn: 'ಟೊಮೆಟೊ (Tomato)', te: 'టమోటా (Tomato)', hi: 'टमाटर (Tomato)', ta: 'தக்காளி (Tomato)', ml: 'തക്കാളി (Tomato)', mr: 'टोमॅटो (Tomato)' }
  },
  {
    patterns: [/potato/i],
    slug: 'potato',
    displayName: 'Potato',
    category: 'vegetables',
    idealTemp: [12, 26],
    minHumidity: 40,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Jan - Feb' },
    names: { en: 'Potato', kn: 'ಆಲೂಗಡ್ಡೆ (Potato)', te: 'బంగాళాదుంప (Potato)', hi: 'आलू (Potato)', ta: 'உருளைக்கிழங்கு (Potato)', ml: 'ഉരുളക്കിഴങ്ങ് (Potato)', mr: 'बटाटा (Potato)' }
  },
  {
    patterns: [/onion/i],
    slug: 'onion',
    displayName: 'Onion',
    category: 'vegetables',
    idealTemp: [15, 32],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Dec', zaid: 'Jan - Feb' },
    names: { en: 'Onion', kn: 'ಈರುಳ್ಳಿ (Onion)', te: 'ఉల్లిపాయ (Onion)', hi: 'प्याज (Onion)', ta: 'வெங்காயம் (Onion)', ml: 'സവാള (Onion)', mr: 'कांदा (Onion)' }
  },
  {
    patterns: [/chill/i],
    slug: 'chilli',
    displayName: 'Chilli',
    category: 'vegetables',
    idealTemp: [18, 35],
    minHumidity: 40,
    sowing: { kharif: 'Jun - Aug', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Chilli', kn: 'ಮೆಣಸಿನಕಾಯಿ (Chilli)', te: 'మిరప (Chilli)', hi: 'मिर्च (Chilli)', ta: 'மிளகாய் (Chilli)', ml: 'മുളക് (Chilli)', mr: 'मिरची (Chilli)' }
  },
  {
    patterns: [/brinjal|eggplant/i],
    slug: 'brinjal',
    displayName: 'Brinjal',
    category: 'vegetables',
    idealTemp: [18, 34],
    minHumidity: 45,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Brinjal', kn: 'ಬದನೆಕಾಯಿ (Brinjal)', te: 'వంకాయ (Brinjal)', hi: 'बैंगन (Brinjal)', ta: 'கத்திரிக்காய் (Brinjal)', ml: 'വഴുതനങ്ങ (Brinjal)', mr: 'वांगी (Brinjal)' }
  },
  {
    patterns: [/okra|bhindi|ladies\s*finger/i],
    slug: 'okra',
    displayName: 'Okra (Bhindi)',
    category: 'vegetables',
    idealTemp: [22, 38],
    minHumidity: 40,
    sowing: { kharif: 'Jun - Aug', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Okra (Bhindi)', kn: 'ಬೆಂಡೆಕಾಯಿ (Okra)', te: 'బెండకాయ (Okra)', hi: 'भिंडी (Okra)', ta: 'வெண்டைக்காய் (Okra)', ml: 'വെണ്ടയ്ക്ക (Okra)', mr: 'भेंडी (Okra)' }
  },
  {
    patterns: [/banana/i],
    slug: 'banana',
    displayName: 'Banana',
    category: 'fruits',
    idealTemp: [20, 36],
    minHumidity: 50,
    sowing: { kharif: 'Jun - Aug', rabi: 'Oct - Dec', zaid: 'Feb - Mar' },
    names: { en: 'Banana', kn: 'ಬಾಳೆಹಣ್ಣು (Banana)', te: 'అరటి (Banana)', hi: 'केला (Banana)', ta: 'வாழை (Banana)', ml: 'വാഴപ്പഴം (Banana)', mr: 'केळी (Banana)' }
  },
  {
    patterns: [/mango/i],
    slug: 'mango',
    displayName: 'Mango',
    category: 'fruits',
    idealTemp: [20, 38],
    minHumidity: 35,
    sowing: { kharif: 'Jul - Aug', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Mango', kn: 'ಮಾವಿನಹಣ್ಣು (Mango)', te: 'మామిడి (Mango)', hi: 'आम (Mango)', ta: 'மாம்பழம் (Mango)', ml: 'മാമ്പഴം (Mango)', mr: 'आंबा (Mango)' }
  },
  {
    patterns: [/papaya/i],
    slug: 'papaya',
    displayName: 'Papaya',
    category: 'fruits',
    idealTemp: [20, 36],
    minHumidity: 45,
    sowing: { kharif: 'Jun - Aug', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Papaya', kn: 'ಪಪ್ಪಾಯಿ (Papaya)', te: 'బొప్పాయి (Papaya)', hi: 'पपीता (Papaya)', ta: 'பப்பாளி (Papaya)', ml: 'പപ്പായ (Papaya)', mr: 'पपई (Papaya)' }
  },
  {
    patterns: [/coconut|arecanut/i],
    slug: 'coconut',
    displayName: 'Coconut',
    category: 'fruits',
    idealTemp: [20, 36],
    minHumidity: 55,
    sowing: { kharif: 'Jun - Sep', rabi: 'Oct - Nov', zaid: 'Year-round' },
    names: { en: 'Coconut', kn: 'ತೆಂಗು (Coconut)', te: 'కొబ్బరి (Coconut)', hi: 'नारियल (Coconut)', ta: 'தேங்காய் (Coconut)', ml: 'തെങ്ങ് (Coconut)', mr: 'नारळ (Coconut)' }
  },
  {
    patterns: [/sugarcane/i],
    slug: 'sugarcane',
    displayName: 'Sugarcane',
    category: 'fodder',
    idealTemp: [20, 36],
    minHumidity: 45,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Sugarcane', kn: 'ಕಬ್ಬು (Sugarcane)', te: 'చెరకు (Sugarcane)', hi: 'गन्ना (Sugarcane)', ta: 'கரும்பு (Sugarcane)', ml: 'കരിമ്പ് (Sugarcane)', mr: 'ऊस (Sugarcane)' }
  },
  {
    patterns: [/cotton/i],
    slug: 'cotton',
    displayName: 'Cotton',
    category: 'oilseeds',
    idealTemp: [21, 38],
    minHumidity: 35,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Mar' },
    names: { en: 'Cotton', kn: 'ಹತ್ತಿ (Cotton)', te: 'పత్తి (Cotton)', hi: 'कपास (Cotton)', ta: 'பருத்தி (Cotton)', ml: 'പരുത്തി (Cotton)', mr: 'कापूस (Cotton)' }
  },
  {
    patterns: [/turmeric/i],
    slug: 'turmeric',
    displayName: 'Turmeric',
    category: 'vegetables',
    idealTemp: [20, 34],
    minHumidity: 55,
    sowing: { kharif: 'May - Jul', rabi: 'Oct - Nov', zaid: 'Apr - May' },
    names: { en: 'Turmeric', kn: 'ಅರಿಶಿನ (Turmeric)', te: 'పసుపు (Turmeric)', hi: 'हल्दी (Turmeric)', ta: 'மஞ்சள் (Turmeric)', ml: 'മഞ്ഞൾ (Turmeric)', mr: 'हळद (Turmeric)' }
  },
  {
    patterns: [/ginger/i],
    slug: 'ginger',
    displayName: 'Ginger',
    category: 'vegetables',
    idealTemp: [18, 32],
    minHumidity: 55,
    sowing: { kharif: 'May - Jun', rabi: 'Oct - Nov', zaid: 'Apr - May' },
    names: { en: 'Ginger', kn: 'ಶುಂಠಿ (Ginger)', te: 'అల్లం (Ginger)', hi: 'अदरक (Ginger)', ta: 'இஞ்சி (Ginger)', ml: 'ഇഞ്ചി (Ginger)', mr: 'आले (Ginger)' }
  },
  {
    patterns: [/fodder|oat|berseem|napier|lucerne|sorghum/i],
    slug: 'fodder',
    displayName: 'Fodder Crop',
    category: 'fodder',
    idealTemp: [15, 36],
    minHumidity: 30,
    sowing: { kharif: 'Jun - Jul', rabi: 'Oct - Nov', zaid: 'Feb - Apr' },
    names: { en: 'Fodder Sorghum', kn: 'ಮೇವು ಜೋಳ (Fodder)', te: 'పశుగ్రాసం (Fodder)', hi: 'चारा फसल (Fodder)', ta: 'தீவன சோளம் (Fodder)', ml: 'തീറ്റപ്പുല്ല് (Fodder)', mr: 'चारा पिके (Fodder)' }
  }
];

function matchCatalogCrop(rawCrop) {
  const s = String(rawCrop || '').trim();
  for (const item of CROP_CATALOG) {
    if (item.patterns.some((re) => re.test(s))) {
      return item;
    }
  }
  return null;
}

function getActiveSeasonInfo(monthNum = new Date().getMonth()) {
  if (monthNum >= 5 && monthNum <= 8) {
    return { key: 'kharif', apiSeasons: ['Kharif', 'Whole Year'] };
  }
  if (monthNum >= 2 && monthNum <= 4) {
    return { key: 'zaid', apiSeasons: ['Summer', 'Whole Year'] };
  }
  return { key: 'rabi', apiSeasons: ['Rabi', 'Whole Year'] };
}

async function ensureCropHistorySchema() {
  if (schemaEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS crop_production_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      state_name VARCHAR(120) NOT NULL,
      district_name VARCHAR(120) NOT NULL,
      crop_year INTEGER NOT NULL,
      season VARCHAR(60) NOT NULL,
      crop VARCHAR(150) NOT NULL,
      area NUMERIC(14, 2) DEFAULT 0,
      production NUMERIC(16, 2) DEFAULT 0,
      yield_per_ha NUMERIC(12, 4) DEFAULT 0,
      source VARCHAR(100) DEFAULT 'data.gov.in:35be999b',
      synced_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT uq_crop_prod_hist UNIQUE (state_name, district_name, crop_year, season, crop)
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_crop_prod_state_dist_season ON crop_production_history(LOWER(state_name), LOWER(district_name), LOWER(season));`);
  await query(`CREATE INDEX IF NOT EXISTS idx_crop_prod_year ON crop_production_history(crop_year DESC);`);

  await query(`
    CREATE TABLE IF NOT EXISTS district_crop_summary (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      state_name VARCHAR(120) NOT NULL,
      district_name VARCHAR(120) NOT NULL,
      season VARCHAR(60) NOT NULL,
      crop VARCHAR(150) NOT NULL,
      crop_slug VARCHAR(80),
      category VARCHAR(40),
      avg_area NUMERIC(14, 2) DEFAULT 0,
      max_area NUMERIC(14, 2) DEFAULT 0,
      total_production NUMERIC(16, 2) DEFAULT 0,
      avg_yield NUMERIC(12, 4) DEFAULT 0,
      years_recorded INTEGER DEFAULT 1,
      min_year INTEGER,
      max_year INTEGER,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT uq_district_crop_summary UNIQUE (state_name, district_name, season, crop)
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_dist_crop_summary_lookup ON district_crop_summary(LOWER(state_name), LOWER(district_name), LOWER(season));`);
  schemaEnsured = true;
}

function resolveStateCandidates(state) {
  const s = String(state || '').trim();
  if (!s) return [];
  const lower = s.toLowerCase();
  if (STATE_ALIAS_MAP[lower]) return STATE_ALIAS_MAP[lower];
  return [s];
}

function resolveDistrictCandidates(district) {
  const d = String(district || '').trim();
  if (!d) return [];
  const lower = d.toLowerCase();
  const candidates = new Set();
  if (DISTRICT_ALIAS_MAP[lower]) {
    DISTRICT_ALIAS_MAP[lower].forEach((c) => candidates.add(c));
  }
  candidates.add(d.toUpperCase());
  const stripped = d
    .replace(/\b(district|city|urban|rural|north|south|east|west)\b/gi, '')
    .trim()
    .toUpperCase();
  if (stripped && stripped.length >= 3) candidates.add(stripped);
  return Array.from(candidates);
}

/**
 * Upsert fetched data.gov.in crop production records in chunks and refresh district_crop_summary.
 */
async function storeProductionRecords(records = []) {
  if (!Array.isArray(records) || records.length === 0) return { stored: 0 };
  await ensureCropHistorySchema();

  const deduped = new Map();
  for (const r of records) {
    const stateName = String(r.state_name || '').trim();
    const districtName = String(r.district_name || '').trim().toUpperCase();
    const cropYear = parseInt(r.crop_year, 10);
    const season = String(r.season || '').trim();
    const crop = String(r.crop || '').trim();
    if (!stateName || !districtName || !crop || !season || !Number.isFinite(cropYear)) continue;

    const area = Math.max(0, parseFloat(r.area_ ?? r.area) || 0);
    const production = Math.max(0, parseFloat(r.production_ ?? r.production) || 0);
    const yieldPerHa = area > 0 ? Math.min(99999, +(production / area).toFixed(4)) : 0;

    const k = `${stateName}|${districtName}|${cropYear}|${season}|${crop}`;
    deduped.set(k, { stateName, districtName, cropYear, season, crop, area, production, yieldPerHa });
  }

  const rows = Array.from(deduped.values());
  let stored = 0;
  const CHUNK = 100;
  const touchedDistricts = new Set();

  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const tuples = [];
    const params = [];
    let p = 1;
    for (const item of slice) {
      tuples.push(`($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`);
      params.push(
        item.stateName,
        item.districtName,
        item.cropYear,
        item.season,
        item.crop,
        item.area,
        item.production,
        item.yieldPerHa
      );
      touchedDistricts.add(`${item.stateName}|||${item.districtName}`);
    }
    await query(`
      INSERT INTO crop_production_history (
        state_name, district_name, crop_year, season, crop, area, production, yield_per_ha
      ) VALUES ${tuples.join(', ')}
      ON CONFLICT (state_name, district_name, crop_year, season, crop)
      DO UPDATE SET
        area = EXCLUDED.area,
        production = EXCLUDED.production,
        yield_per_ha = EXCLUDED.yield_per_ha,
        synced_at = NOW();
    `, params);
    stored += slice.length;
  }

  for (const key of touchedDistricts) {
    const [st, dt] = key.split('|||');
    await rebuildDistrictSummary(st, dt);
  }

  return { stored, districtsUpdated: touchedDistricts.size };
}

async function rebuildDistrictSummary(stateName, districtName) {
  const aggRes = await query(`
    SELECT
      state_name,
      district_name,
      TRIM(season) AS season,
      TRIM(crop) AS crop,
      ROUND(AVG(area)::numeric, 2) AS avg_area,
      ROUND(MAX(area)::numeric, 2) AS max_area,
      ROUND(SUM(production)::numeric, 2) AS total_production,
      ROUND(AVG(CASE WHEN area > 0 THEN production / area ELSE 0 END)::numeric, 4) AS avg_yield,
      COUNT(DISTINCT crop_year)::int AS years_recorded,
      MIN(crop_year)::int AS min_year,
      MAX(crop_year)::int AS max_year
    FROM crop_production_history
    WHERE LOWER(state_name) = LOWER($1) AND LOWER(district_name) = LOWER($2)
    GROUP BY state_name, district_name, TRIM(season), TRIM(crop)
  `, [stateName, districtName]);

  if (!aggRes.rows || aggRes.rows.length === 0) return;

  const tuples = [];
  const params = [];
  let p = 1;
  for (const r of aggRes.rows) {
    const catInfo = matchCatalogCrop(r.crop);
    tuples.push(`($${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},NOW())`);
    params.push(
      r.state_name,
      r.district_name,
      r.season,
      r.crop,
      catInfo ? catInfo.slug : null,
      catInfo ? catInfo.category : 'other',
      r.avg_area || 0,
      r.max_area || 0,
      r.total_production || 0,
      r.avg_yield || 0,
      r.years_recorded || 1,
      r.min_year,
      r.max_year
    );
  }

  await query(`
    INSERT INTO district_crop_summary (
      state_name, district_name, season, crop, crop_slug, category,
      avg_area, max_area, total_production, avg_yield, years_recorded, min_year, max_year, updated_at
    ) VALUES ${tuples.join(', ')}
    ON CONFLICT (state_name, district_name, season, crop)
    DO UPDATE SET
      crop_slug = EXCLUDED.crop_slug,
      category = EXCLUDED.category,
      avg_area = EXCLUDED.avg_area,
      max_area = EXCLUDED.max_area,
      total_production = EXCLUDED.total_production,
      avg_yield = EXCLUDED.avg_yield,
      years_recorded = EXCLUDED.years_recorded,
      min_year = EXCLUDED.min_year,
      max_year = EXCLUDED.max_year,
      updated_at = NOW();
  `, params);
}

async function fetchFromDataGov(params = {}) {
  const apiKey = process.env.DATA_GOV_API_KEY;
  if (!apiKey) return [];
  try {
    const res = await axios.get(CROP_PROD_URL, {
      params: { 'api-key': apiKey, format: 'json', ...params },
      timeout: 7000
    });
    if (res.data && res.data.status === 'error') return [];
    return Array.isArray(res.data?.records) ? res.data.records : [];
  } catch (err) {
    const safeMsg = String(err.message || 'fetch error').replace(/[a-zA-Z0-9]{20,}/g, '[MASKED]');
    console.warn('⚠️ Crop history API fetch notice:', safeMsg);
    return [];
  }
}

/**
 * Hydrate a specific state/district on-demand (<1s) if not already in PostgreSQL.
 */
async function ensureDistrictHydrated(state, district) {
  await ensureCropHistorySchema();
  const stateCandidates = resolveStateCandidates(state);
  const districtCandidates = resolveDistrictCandidates(district);
  if (stateCandidates.length === 0) return { hydrated: false };

  const lockKey = `${stateCandidates[0].toLowerCase()}|${(districtCandidates[0] || 'state').toLowerCase()}`;
  if (inflightDistrictSyncs.has(lockKey)) {
    return inflightDistrictSyncs.get(lockKey);
  }

  const job = (async () => {
    try {
      // 1. Check DB first using candidate district names
      if (districtCandidates.length > 0) {
        const existing = await query(`
          SELECT district_name, state_name, COUNT(*)::int AS cnt
          FROM district_crop_summary
          WHERE LOWER(state_name) = ANY($1) AND UPPER(district_name) = ANY($2)
          GROUP BY district_name, state_name
          ORDER BY cnt DESC
          LIMIT 1
        `, [stateCandidates.map(s => s.toLowerCase()), districtCandidates]);

        if (existing.rows.length > 0) {
          return {
            hydrated: true,
            fromDb: true,
            matchedState: existing.rows[0].state_name,
            matchedDistrict: existing.rows[0].district_name
          };
        }

        // 2. Fetch targeted district records from data.gov.in (max 800 rows across 2 quick calls)
        for (const st of stateCandidates) {
          for (const dt of districtCandidates) {
            const page1 = await fetchFromDataGov({
              'filters[state_name]': st,
              'filters[district_name]': dt,
              limit: 500,
              offset: 0
            });
            if (page1.length > 0) {
              let allRecs = page1;
              if (page1.length === 500) {
                const page2 = await fetchFromDataGov({
                  'filters[state_name]': st,
                  'filters[district_name]': dt,
                  limit: 500,
                  offset: 500
                });
                allRecs = page1.concat(page2);
              }
              await storeProductionRecords(allRecs);
              return { hydrated: true, fromDb: false, matchedState: st, matchedDistrict: dt, rowsSynced: allRecs.length };
            }
          }
        }
      }

      // 3. Fallback: ensure at least a state-level slice exists in DB
      const existingState = await query(`
        SELECT state_name, COUNT(*)::int AS cnt
        FROM district_crop_summary
        WHERE LOWER(state_name) = ANY($1)
        GROUP BY state_name
        LIMIT 1
      `, [stateCandidates.map(s => s.toLowerCase())]);

      if (existingState.rows.length > 0) {
        return { hydrated: true, fromDb: true, matchedState: existingState.rows[0].state_name, matchedDistrict: null };
      }

      for (const st of stateCandidates) {
        const stateRecs = await fetchFromDataGov({ 'filters[state_name]': st, limit: 800, offset: 0 });
        if (stateRecs.length > 0) {
          await storeProductionRecords(stateRecs);
          return { hydrated: true, fromDb: false, matchedState: st, matchedDistrict: null, rowsSynced: stateRecs.length };
        }
      }

      return { hydrated: false };
    } finally {
      inflightDistrictSyncs.delete(lockKey);
    }
  })();

  inflightDistrictSyncs.set(lockKey, job);
  return job;
}

/**
 * Bulk background sync across pages (e.g., for manual admin pre-warming).
 */
async function syncCropProductionBatch({ maxRecords = 5000, offset = 0 } = {}) {
  await ensureCropHistorySchema();
  let curOffset = offset;
  let received = 0;
  let stored = 0;
  const pageSize = 500;
  while (received < maxRecords) {
    const limit = Math.min(pageSize, maxRecords - received);
    const recs = await fetchFromDataGov({ limit, offset: curOffset });
    if (recs.length === 0) break;
    received += recs.length;
    curOffset += recs.length;
    const res = await storeProductionRecords(recs);
    stored += res.stored;
    if (recs.length < limit) break;
  }
  return { success: true, received, stored, nextOffset: curOffset };
}

function computeWeatherScore(catalogItem, temp, humidity) {
  if (!catalogItem) return 78;
  const [minT, maxT] = catalogItem.idealTemp || [15, 35];
  let score = 88;
  if (temp >= minT && temp <= maxT) {
    score += 7;
  } else {
    const dist = temp < minT ? (minT - temp) : (temp - maxT);
    score -= Math.min(18, Math.round(dist * 2.2));
  }
  if (humidity < (catalogItem.minHumidity || 30)) {
    score -= 4;
  }
  return Math.max(66, Math.min(97, score));
}

/**
 * Query live local APMC mandi prices from market_prices for the farmer's state/district.
 */
async function getLocalMandiSignals(state, district) {
  const districtCandidates = resolveDistrictCandidates(district).map(d => d.toLowerCase());
  const stateCandidates = resolveStateCandidates(state).map(s => s.toLowerCase());
  try {
    const res = await query(`
      SELECT
        TRIM(commodity) AS commodity,
        MAX(market) AS sample_market,
        MAX(district) AS district,
        ROUND(AVG(modal_price)::numeric, 0)::int AS avg_modal_price,
        COUNT(*)::int AS listings_count,
        CASE WHEN LOWER(district) = ANY($1) THEN 1 ELSE 2 END AS scope_rank
      FROM market_prices
      WHERE modal_price > 0
        AND (LOWER(district) = ANY($1) OR LOWER(state) = ANY($2))
      GROUP BY TRIM(commodity), scope_rank
      ORDER BY scope_rank ASC, listings_count DESC, avg_modal_price DESC
      LIMIT 40
    `, [districtCandidates, stateCandidates]);
    return res.rows || [];
  } catch (e) {
    return [];
  }
}

/**
 * Core Grounded Seasonal Recommendation Builder:
 * Combines District Historical Crop Production (35be999b), Live APMC Prices (market_prices),
 * and Weather conditions into a ranked crop shortlist.
 */
async function getLocationSeasonalRecommendations({
  state = '',
  district = '',
  weatherData = null,
  monthNum = new Date().getMonth(),
  lang = 'en'
} = {}) {
  const cleanState = String(state || '').trim();
  const cleanDistrict = String(district || '').trim();
  const seasonInfo = getActiveSeasonInfo(monthNum);
  const seasonOrder = seasonInfo.apiSeasons.map(s => s.toLowerCase());
  const temp = weatherData?.main?.temp ? Math.round(weatherData.main.temp) : 28;
  const humidity = weatherData?.main?.humidity || 60;

  const hydration = cleanState ? await ensureDistrictHydrated(cleanState, cleanDistrict).catch(() => ({ hydrated: false })) : { hydrated: false };
  const matchedState = hydration.matchedState || cleanState;
  const matchedDistrict = hydration.matchedDistrict || null;

  let historicalRows = [];
  let scopeLevel = 'national';

  if (matchedState && matchedDistrict) {
    const r = await query(`
      SELECT crop, season, avg_area, max_area, avg_yield, total_production, years_recorded, min_year, max_year
      FROM district_crop_summary
      WHERE LOWER(state_name) = LOWER($1)
        AND LOWER(district_name) = LOWER($2)
        AND LOWER(season) = ANY($3)
        AND avg_area > 0
      ORDER BY
        CASE WHEN LOWER(season) = $4 THEN 0 ELSE 1 END ASC,
        avg_area DESC
      LIMIT 40
    `, [matchedState, matchedDistrict, seasonOrder, seasonOrder[0]]).catch(() => ({ rows: [] }));

    if (r.rows && r.rows.length > 0) {
      historicalRows = r.rows;
      scopeLevel = 'district';
    }
  }

  if (historicalRows.length === 0 && matchedState) {
    const rState = await query(`
      SELECT
        crop,
        season,
        ROUND(AVG(avg_area)::numeric, 2) AS avg_area,
        ROUND(MAX(max_area)::numeric, 2) AS max_area,
        ROUND(AVG(avg_yield)::numeric, 4) AS avg_yield,
        ROUND(SUM(total_production)::numeric, 2) AS total_production,
        MAX(years_recorded)::int AS years_recorded,
        MIN(min_year)::int AS min_year,
        MAX(max_year)::int AS max_year
      FROM district_crop_summary
      WHERE LOWER(state_name) = LOWER($1)
        AND LOWER(season) = ANY($2)
        AND avg_area > 0
      GROUP BY crop, season
      ORDER BY avg_area DESC
      LIMIT 35
    `, [matchedState, seasonOrder]).catch(() => ({ rows: [] }));

    if (rState.rows && rState.rows.length > 0) {
      historicalRows = rState.rows;
      scopeLevel = 'state';
    }
  }

  const mandiSignals = await getLocalMandiSignals(cleanState, cleanDistrict);
  const mandiBySlug = new Map();
  for (const m of mandiSignals) {
    const cat = matchCatalogCrop(m.commodity);
    const key = cat ? cat.slug : m.commodity.toLowerCase().trim();
    if (!mandiBySlug.has(key)) {
      mandiBySlug.set(key, m);
    }
  }

  const bySlug = new Map();
  const maxHistoricalArea = historicalRows.reduce((mx, r) => Math.max(mx, parseFloat(r.avg_area) || 0), 1);

  for (const row of historicalRows) {
    const cat = matchCatalogCrop(row.crop);
    if (!cat) continue;
    if (bySlug.has(cat.slug)) continue; // keep highest season-priority / area record

    const avgArea = parseFloat(row.avg_area) || 0;
    const avgYield = parseFloat(row.avg_yield) || 0;
    const yearsRecorded = parseInt(row.years_recorded, 10) || 1;
    const areaRatio = Math.min(1, Math.log10(avgArea + 10) / Math.log10(maxHistoricalArea + 10));
    const weatherScore = computeWeatherScore(cat, temp, humidity);
    const mandiMatch = mandiBySlug.get(cat.slug) || null;
    const marketBoost = mandiMatch ? (mandiMatch.scope_rank === 1 ? 5 : 3) : 0;

    // Grounded hybrid suitability score (68 - 97)
    const compositeScore = Math.max(
      68,
      Math.min(97, Math.round(weatherScore * 0.52 + (62 + areaRatio * 34) * 0.43 + marketBoost))
    );

    const locText = matchedDistrict ? toTitleCase(matchedDistrict) : (matchedState || 'Region');
    bySlug.set(cat.slug, {
      id: `grounded-${cat.slug}`,
      slug: cat.slug,
      name: cat.displayName,
      names: cat.names,
      category: cat.category,
      sowingWindow: cat.sowing[seasonInfo.key] || 'Seasonal',
      reason: buildGroundedReason(cat, { avgArea, avgYield, yearsRecorded, locText, mandiMatch, seasonName: seasonInfo.key, lang }),
      evaluation: {
        score: compositeScore,
        weatherScore,
        areaRatio: +areaRatio.toFixed(2)
      },
      evidence: {
        source: scopeLevel === 'district' ? 'district_history' : 'state_history',
        district: matchedDistrict ? toTitleCase(matchedDistrict) : cleanDistrict,
        state: matchedState || cleanState,
        season: row.season,
        avgAreaHa: Math.round(avgArea),
        avgYieldTph: +avgYield.toFixed(2),
        yearsRecorded,
        minYear: row.min_year,
        maxYear: row.max_year,
        mandiModalPrice: mandiMatch ? mandiMatch.avg_modal_price : null,
        mandiMarket: mandiMatch ? mandiMatch.sample_market : null,
        badgeType: areaRatio >= 0.72 ? 'top_district' : (mandiMatch ? 'strong_apmc' : 'historical_fit')
      }
    });
  }

  // Blend active regional APMC horticulture/vegetables not yet represented (so Vegetables/Fruits aren't empty)
  for (const m of mandiSignals) {
    if (bySlug.size >= 14) break;
    const cat = matchCatalogCrop(m.commodity);
    if (!cat || bySlug.has(cat.slug)) continue;
    if (cat.category !== 'vegetables' && cat.category !== 'fruits' && bySlug.size >= 8) continue;

    const weatherScore = computeWeatherScore(cat, temp, humidity);
    const mandiScore = Math.min(94, Math.max(74, Math.round(weatherScore * 0.85 + (m.scope_rank === 1 ? 10 : 7))));
    const locText = cleanDistrict || cleanState || 'Regional APMC';

    bySlug.set(cat.slug, {
      id: `mandi-${cat.slug}`,
      slug: cat.slug,
      name: cat.displayName,
      names: cat.names,
      category: cat.category,
      sowingWindow: cat.sowing[seasonInfo.key] || 'Seasonal',
      reason: buildMandiReason(cat, m, locText, seasonInfo.key, lang),
      evaluation: {
        score: mandiScore,
        weatherScore,
        areaRatio: 0
      },
      evidence: {
        source: 'apmc_mandi',
        district: m.district || cleanDistrict,
        state: cleanState,
        season: seasonInfo.key,
        avgAreaHa: null,
        avgYieldTph: null,
        yearsRecorded: null,
        mandiModalPrice: m.avg_modal_price,
        mandiMarket: m.sample_market,
        badgeType: 'strong_apmc'
      }
    });
  }

  const ranked = Array.from(bySlug.values()).sort((a, b) => (b.evaluation?.score || 0) - (a.evaluation?.score || 0));

  return {
    scopeLevel,
    seasonKey: seasonInfo.key,
    matchedState,
    matchedDistrict: matchedDistrict ? toTitleCase(matchedDistrict) : cleanDistrict,
    crops: ranked.slice(0, 12),
    summary: buildGroundedSummary({
      scopeLevel,
      seasonKey: seasonInfo.key,
      district: matchedDistrict ? toTitleCase(matchedDistrict) : cleanDistrict,
      state: matchedState || cleanState,
      topCrops: ranked.slice(0, 3),
      lang
    })
  };
}

function toTitleCase(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function buildGroundedReason(cat, { avgArea, avgYield, yearsRecorded, locText, mandiMatch, seasonName, lang }) {
  const priceBit = mandiMatch ? ` · Local APMC ₹${mandiMatch.avg_modal_price}/Qtl` : '';
  const areaStr = avgArea >= 1 ? `${Math.round(avgArea).toLocaleString('en-IN')} ha` : 'proven acreage';
  const yieldStr = avgYield > 0 ? `, avg yield ${avgYield.toFixed(1)} t/ha` : '';
  const localizedTemplates = {
    kn: `${locText} ಜಿಲ್ಲೆಯಲ್ಲಿ ${yearsRecorded} ವರ್ಷಗಳ ${seasonName} ದಾಖಲೆ (${areaStr}${yieldStr})${priceBit}.`,
    te: `${locText} ప్రాంతంలో ${yearsRecorded} సంవత్సరాల ${seasonName} పంట డేటా (${areaStr}${yieldStr})${priceBit}.`,
    hi: `${locText} में ${yearsRecorded} वर्षों के ${seasonName} आंकड़ों (${areaStr}${yieldStr}) के आधार पर उपयुक्त${priceBit}.`,
    ta: `${locText} பகுதியில் ${yearsRecorded} ஆண்டு ${seasonName} சாகுபடி தரவு (${areaStr}${yieldStr})${priceBit}.`,
    ml: `${locText} മേഖലയിലെ ${yearsRecorded} വർഷത്തെ ${seasonName} വിള വിവരങ്ങൾ (${areaStr}${yieldStr})${priceBit}.`,
    mr: `${locText} मध्ये ${yearsRecorded} वर्षांच्या ${seasonName} नोंदींवर आधारित (${areaStr}${yieldStr})${priceBit}.`,
    en: `Proven across ${yearsRecorded} season(s) in ${locText} (${areaStr} avg${yieldStr})${priceBit}.`
  };
  return localizedTemplates[lang] || localizedTemplates.en;
}

function buildMandiReason(cat, mandi, locText, seasonName, lang) {
  const mkt = mandi.sample_market || locText;
  const price = mandi.avg_modal_price || 0;
  const localizedTemplates = {
    kn: `${mkt} APMC ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಸಕ್ರಿಯ ಬೇಡಿಕೆ (ಸರಾಸರಿ ದರ ₹${price}/ಕ್ವಿಂಟಾಲ್, ${seasonName}).`,
    te: `${mkt} APMC మార్కెట్‌లో చురుకైన డిమాండ్ (సగటు ధర ₹${price}/క్వింటాల్, ${seasonName}).`,
    hi: `${mkt} मंडी में सक्रिय मांग और अच्छा भाव (औसत ₹${price}/क्विंटल, ${seasonName}).`,
    ta: `${mkt} சந்தையில் வலுவான தேவை (சராசரி விலை ₹${price}/குவிண்டால்).`,
    ml: `${mkt} വിപണിയിൽ മികച്ച ഡിമാൻഡ് (ശരാശരി വില ₹${price}/ക്വിന്റൽ).`,
    mr: `${mkt} बाजार समितीत चांगली मागणी (सरासरी दर ₹${price}/क्विंटल).`,
    en: `Active regional APMC demand in ${mkt} (avg ₹${price}/Qtl during ${seasonName}).`
  };
  return localizedTemplates[lang] || localizedTemplates.en;
}

function buildGroundedSummary({ scopeLevel, seasonKey, district, state, topCrops, lang }) {
  const loc = [district, state].filter(Boolean).join(', ') || 'India';
  const topNames = topCrops.map(c => (c.names && c.names[lang]) || c.name).join(', ');
  const seasonUpper = seasonKey.charAt(0).toUpperCase() + seasonKey.slice(1);
  if (scopeLevel === 'district' && topNames) {
    const tpl = {
      kn: `${loc} ಜಿಲ್ಲೆಯ ಐತಿಹಾಸಿಕ ಬೆಳೆ ದಾಖಲೆ ಮತ್ತು APMC ದರಗಳ ಆಧಾರದ ${seasonUpper} ಶಿಫಾರಸುಗಳು: ${topNames}.`,
      te: `${loc} జిల్లా పంట గణాంకాలు మరియు APMC ధరల ఆధారంగా ${seasonUpper} సూచనలు: ${topNames}.`,
      hi: `${loc} के ऐतिहासिक फसल उत्पादन व मंडी भाव के आधार पर ${seasonUpper} सिफारिशें: ${topNames}.`,
      en: `Data-backed ${seasonUpper} crops for ${loc} using historical district yield & live APMC demand: ${topNames}.`
    };
    return (tpl[lang] || tpl.en).slice(0, 200);
  }
  return `Location-grounded ${seasonUpper} crop recommendations for ${loc} using historical stats & live APMC data.`.slice(0, 200);
}

/**
 * Historical Crop Production Explorer endpoint helper for research module.
 */
async function queryCropHistory({ state = '', district = '', crop = '', season = '' } = {}) {
  await ensureCropHistorySchema();
  if (state) {
    await ensureDistrictHydrated(state, district).catch(() => {});
  }

  const stateCandidates = resolveStateCandidates(state).map(s => s.toLowerCase());
  const districtCandidates = resolveDistrictCandidates(district).map(d => d.toLowerCase());

  const conds = [];
  const params = [];
  let idx = 1;

  if (stateCandidates.length > 0) {
    conds.push(`LOWER(state_name) = ANY($${idx++})`);
    params.push(stateCandidates);
  }
  if (districtCandidates.length > 0) {
    conds.push(`LOWER(district_name) = ANY($${idx++})`);
    params.push(districtCandidates);
  }
  if (season && season.trim()) {
    conds.push(`LOWER(season) = LOWER($${idx++})`);
    params.push(season.trim());
  }
  if (crop && crop.trim()) {
    const clean = crop.trim();
    const catMatch = matchCatalogCrop(clean);
    if (catMatch && catMatch.slug) {
      conds.push(`(LOWER(crop) LIKE $${idx} OR LOWER(crop) = LOWER($${idx + 1}) OR crop IN (SELECT DISTINCT crop FROM district_crop_summary WHERE crop_slug = $${idx + 2}))`);
      params.push(`%${clean.toLowerCase()}%`, clean.toLowerCase(), catMatch.slug);
      idx += 3;
    } else {
      conds.push(`(LOWER(crop) LIKE $${idx} OR LOWER(crop) = LOWER($${idx + 1}))`);
      params.push(`%${clean.toLowerCase()}%`, clean.toLowerCase());
      idx += 2;
    }
  }

  const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const summaryWhere = conds.length ? whereSql : '';

  const [seriesRes, topRes] = await Promise.all([
    query(`
      SELECT
        crop_year AS year,
        season,
        crop,
        state_name,
        district_name,
        ROUND(area::numeric, 2) AS area,
        ROUND(production::numeric, 2) AS production,
        ROUND(yield_per_ha::numeric, 2) AS yield_per_ha
      FROM crop_production_history
      ${whereSql}
      ORDER BY crop_year ASC, area DESC
      LIMIT 250
    `, params),
    query(`
      SELECT
        state_name,
        district_name,
        season,
        crop,
        category,
        avg_area,
        avg_yield,
        total_production,
        years_recorded,
        min_year,
        max_year
      FROM district_crop_summary
      ${summaryWhere}
      ORDER BY avg_area DESC
      LIMIT 30
    `, params)
  ]);

  return {
    records: seriesRes.rows || [],
    summary: topRes.rows || []
  };
}

module.exports = {
  ensureCropHistorySchema,
  ensureDistrictHydrated,
  syncCropProductionBatch,
  getLocationSeasonalRecommendations,
  getActiveSeasonInfo,
  queryCropHistory,
  resolveDistrictCandidates,
  resolveStateCandidates,
  matchCatalogCrop
};
