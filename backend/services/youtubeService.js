const axios = require('axios');
const { query } = require('../config/db');

const YOUTUBE_SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search';
const YOUTUBE_VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours in-memory
const DB_CACHE_INTERVAL = '12 hours';
const searchCache = new Map();
const inFlightSearches = new Map();

let quotaCooldownUntil = 0; // Avoid hitting API repeatedly when daily quota is exhausted

const SUPPORTED_YT_LANGS = {
    kn: { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', scriptRegex: /[\u0C80-\u0CFF]/g },
    te: { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', scriptRegex: /[\u0C00-\u0C7F]/g },
    hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', scriptRegex: /[\u0900-\u097F]/g },
    en: { code: 'en', label: 'English', nativeLabel: 'English', scriptRegex: /[A-Za-z]/g },
    ta: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', scriptRegex: /[\u0B80-\u0BFF]/g },
    ml: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', scriptRegex: /[\u0D00-\u0D7F]/g },
    mr: { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', scriptRegex: /[\u0900-\u097F]/g }
};

// Localized crop search terms for concise YouTube agricultural queries
const CROP_LOCALIZED_TERMS = {
    tomato: { en: 'tomato', kn: 'ಟೊಮೆಟೊ', te: 'టమోటా', hi: 'टमाटर', ta: 'தக்காளி', ml: 'തക്കാളി', mr: 'टोमॅटो' },
    paddy: { en: 'paddy rice', kn: 'ಭತ್ತ', te: 'వరి', hi: 'धान', ta: 'நெல்', ml: 'നെല്ല്', mr: 'भात' },
    rice: { en: 'paddy rice', kn: 'ಭತ್ತ', te: 'వరి', hi: 'धान', ta: 'நெல்', ml: 'നെല്ല്', mr: 'भात' },
    wheat: { en: 'wheat crop', kn: 'ಗೋಧಿ', te: 'గోధుమ', hi: 'गेहूं', ta: 'கோதுமை', ml: 'ഗോതമ്പ്', mr: 'गहू' },
    onion: { en: 'onion crop', kn: 'ಈರುಳ್ಳಿ', te: 'ఉల్లిపాయ', hi: 'प्याज', ta: 'வெங்காயம்', ml: 'ഉള്ളി', mr: 'कांदा' },
    potato: { en: 'potato crop', kn: 'ಆಲೂಗಡ್ಡೆ', te: 'బంగాళాదుంప', hi: 'आलू', ta: 'உருளைக்கிழங்கு', ml: 'ഉരുളക്കിഴങ്ങ്', mr: 'बटाटा' },
    chilli: { en: 'chilli crop', kn: 'ಮೆಣಸಿನಕಾಯಿ', te: 'మిరప', hi: 'मिर्च', ta: 'மிளகாய்', ml: 'മുളക്', mr: 'मिरची' },
    cotton: { en: 'cotton crop', kn: 'ಹತ್ತಿ', te: 'పత్తి', hi: 'कपास', ta: 'பருத்தி', ml: 'പരുത്തി', mr: 'कापूस' },
    maize: { en: 'maize corn', kn: 'ಮೆಕ್ಕೆಜೋಳ', te: 'మొక్కజొన్న', hi: 'मक्का', ta: 'மக்காச்சோளம்', ml: 'ചോളം', mr: 'मका' },
    sugarcane: { en: 'sugarcane', kn: 'ಕಬ್ಬು', te: 'చెరకు', hi: 'गन्ना', ta: 'கரும்பு', ml: 'കரும்பு', mr: 'ऊस' },
    ragi: { en: 'ragi finger millet', kn: 'ರಾಗಿ', te: 'రాగులు', hi: 'रागी', ta: 'கேழ்வரகு', ml: 'രാഗി', mr: 'नाचणी' },
    groundnut: { en: 'groundnut peanut', kn: 'ಕಡಲೆಕಾಯಿ', te: 'వేరుశనగ', hi: 'मूंगफली', ta: 'நிலக்கடலை', ml: 'നിലക്കടല', mr: 'भुईमूग' },
    banana: { en: 'banana farming', kn: 'ಬಾಳೆ', te: 'అరటి', hi: 'केला खेती', ta: 'வாழை', ml: 'വാഴ', mr: 'केळी' },
    turmeric: { en: 'turmeric', kn: 'ಅರಿಶಿನ', te: 'పసుపు', hi: 'हल्दी', ta: 'மஞ்சள்', ml: 'മഞ്ഞൾ', mr: 'हळद' },
    soybean: { en: 'soybean crop', kn: 'ಸೋಯಾಬೀನ್', te: 'సోయాబీన్', hi: 'सोयाबीन', ta: 'சோயாபீன்', ml: 'സോയാബീൻ', mr: 'सोयाबीन' },
    brinjal: { en: 'brinjal eggplant', kn: 'ಬದನೆಕಾಯಿ', te: 'వంకాయ', hi: 'बैंगन', ta: 'கத்திரிக்காய்', ml: 'വഴുതന', mr: 'वांगी' },
    okra: { en: 'okra bhindi', kn: 'ಬೆಂಡೆಕಾಯಿ', te: 'బెండకాయ', hi: 'भिंडी', ta: 'வெண்டைக்காய்', ml: 'വെണ്ടയ്ക്ക', mr: 'भेंडी' },
    redgram: { en: 'red gram toor dal', kn: 'ತೊಗರಿ', te: 'కంది', hi: 'अरहर तुअर', ta: 'துவரை', ml: 'തുവര', mr: 'तूर' },
    mustard: { en: 'mustard crop', kn: 'ಸಾಸಿವೆ', te: 'ఆవాలు', hi: 'सरसों', ta: 'கடுகு', ml: 'കടുക്', mr: 'मोहरी' },
    mango: { en: 'mango orchard', kn: 'ಮಾವು', te: 'మామిడి', hi: 'आम बागवानी', ta: 'மாம்பழம்', ml: 'മാങ്ങ', mr: 'आंबा' },
    coconut: { en: 'coconut farming', kn: 'ತೆಂಗು', te: 'కొబ్బరి', hi: 'नारियल खेती', ta: 'தென்னை', ml: 'തെങ്ങ്', mr: 'नारळ' },
    dragonfruit: { en: 'dragon fruit farming', kn: 'ಡ್ರ್ಯಾಗನ್ ಫ್ರೂಟ್ ಕೃಷಿ', te: 'డ్రాగన్ ఫ్రూట్ సాగు', hi: 'ड्रैगन फ्रूट की खेती', ta: 'டிராகன் பழம் சாகுபடி', ml: 'ഡ്രാഗൺ ഫ്രൂട്ട് കൃഷി', mr: 'ड्रॅगन फ्रूट लागवड' },
    avocado: { en: 'avocado cultivation farming', kn: 'ಅವಕಾಡೊ ಕೃಷಿ', te: 'అవకాడో సాగు', hi: 'एवोकाडो की खेती', mr: 'अ‍ॅव्होकॅडो लागवड' },
    strawberry: { en: 'strawberry farming cultivation', kn: 'ಸ್ಟ್ರಾಬೆರಿ ಕೃಷಿ', te: 'స్ట్రాబెర్రీ సాగు', hi: 'स्ट्रॉबेरी की खेती', mr: 'स्ट्रॉबेरी लागवड' },
    kiwi: { en: 'kiwi fruit farming cultivation', kn: 'ಕಿವಿ ಹಣ್ಣು ಕೃಷಿ', te: 'కివీ సాగు', hi: 'कीवी की खेती' },
    garlic: { en: 'garlic cultivation farming', kn: 'ಬೆಳ್ಳುಳ್ಳಿ ಕೃಷಿ', te: 'వెల్లుల్లి సాగు', hi: 'लहसुन की खेती', mr: 'लसूण लागवड' },
    grapes: { en: 'grapevine farming vineyard', kn: 'ದ್ರಾಕ್ಷಿ ಕೃಷಿ', te: 'ద్రాక్ష సాగు', hi: 'अंगूर की खेती', mr: 'द्राक्ष लागवड' },
    pomegranate: { en: 'pomegranate farming', kn: 'ದಾಳಿಂಬೆ ಕೃಷಿ', te: 'దానిమ్మ సాగు', hi: 'अनार की खेती', mr: 'डाळिंब लागवड' },
    apple: { en: 'apple orchard farming', kn: 'ಸೇಬು ಕೃಷಿ', te: 'ఆపిల్ సాగు', hi: 'सेब की खेती' }
};

// Concise topic keyword detection -> localized search terms
const TOPIC_RULES = [
    {
        key: 'pesticide_safety',
        pattern: /(cibrc|label\s*(?:safety|instructions?|waiting|phi)?|pre[\s-]*harvest|\bphi\b|waiting\s*period|safety\s*gear|\bppe\b|protective\s*(?:gear|clothing|equipment)|pesticide\s*safety|chemical\s*safety|safe\s*(?:spray|spraying|harvest|handl)|(?:wear|use).{0,20}(?:while|when).{0,20}spray|(?:precautions?|safety|care).{0,35}(?:after|during|when|while)\s*spray|కీటకనాశని\s*సురక్ష|మందు\s*లేబుల్|ಕೀಟನಾಶಕ\s*ಸುರಕ್ಷ|कीटनाशक\s*सुरक्षा|लेबल|பூச்சிக்கொல்லி\s*பாதுகாப்பு|കീടനാശിനി\s*സുരക്ഷ|कीटकनाशक\s*सुरक्षा)/i,
        terms: { en: 'pesticide spraying PPE safety gear precautions agriculture', kn: 'ಕೀಟನಾಶಕ ಸಿಂಪಡಣೆ ಸುರಕ್ಷತೆ PPE ಕೃಷಿ', te: 'పురుగుమందు పిచికారీ భద్రతా జాగ్రత్తలు PPE', hi: 'कीटनाशक छिड़काव सुरक्षा सावधानियां PPE', ta: 'பூச்சிக்கொல்லி தெளிப்பு பாதுகாப்பு PPE', ml: 'കീടനാശിനി തളിക്കൽ സുരക്ഷാ മുൻകരുതൽ', mr: 'कीटकनाशक फवारणी सुरक्षा साधने PPE' }
    },
    {
        key: 'leaf_curl',
        pattern: /(leaf\s*curl|curl|ಆಕು\s*ಮುದುರು|ಎಲೆ\s*ಮುದುರು|ఆకుముడత|ఆకు\s*ముడత|पत्ता\s*मरोड़|लीफ\s*कर्ल|कुंचन)/i,
        terms: { en: 'leaf curl disease management', kn: 'ಎಲೆ ಮುದುರು ರೋಗ ನಿಯಂತ್ರಣ', te: 'ఆకుముడత వైరస్ నివారణ', hi: 'पत्ता मरोड़ रोग नियंत्रण', mr: 'पर्णगुच्छ रोग नियंत्रण' }
    },
    {
        key: 'blight',
        pattern: /(blight|fungal|spot|rust|wilt|rot|ಮಚ್ಚೆ|ಬೂದು|ಅಂಗಮಾರಿ|రొ|కుళ్ళు|ఆకు\s*మచ్చ|झुलसा|फफूंद|गलन)/i,
        terms: { en: 'disease blight fungus control', kn: 'ರೋಗ ಬೂದು ಮಚ್ಚೆ ನಿಯಂತ್ರಣ', te: 'ఆకు మచ్చ తెగులు నివారణ', hi: 'झुलसा रोग फफूंद नियंत्रण', mr: 'करपा रोग नियंत्रण' }
    },
    {
        key: 'pest',
        pattern: /(\bpests?\b|insect|worm|borer|aphid|thrips|whitefly|mite|ಕೀಟ|ಹುಳು|ಹೇನು|ನುಸಿ|ರೋಗ|తెగుల|తెగుళ్ల|తెగులు|పురుగు|దోమ|నల్లి|రసం\s*పీల్చే|कीट|सुंडी|सफेद\s*मक्खी|माहू|इल्ली|कीड़े)/i,
        terms: { en: 'pest control management', kn: 'ಕೀಟ ನಿಯಂತ್ರಣ ಕ್ರಮಗಳು', te: 'తెగుళ్ల నివారణ పురుగు సస్యరక్షణ', hi: 'कीट नियंत्रण उपाय', mr: 'कीड नियंत्रण उपाय' }
    },
    {
        key: 'fertilizer',
        pattern: /(fertilizer|urea|dap|potash|npk|nutrient|deficiency|yellow|ಗೊಬ್ಬರ|ಪೋಷಕಾಂಶ|ಹಳದಿ|ఎరువు|బలం|పసుపు|खाद|उर्वरक|पीलापन)/i,
        terms: { en: 'fertilizer nutrient management', kn: 'ಗೊಬ್ಬರ ಪೋಷಕಾಂಶ ನಿರ್ವಹಣೆ', te: 'ఎరువులు పోషక యాజమాన్యం', hi: 'खाद उर्वरक प्रबंधन', mr: 'खत व्यवस्थापन' }
    },
    {
        key: 'irrigation',
        pattern: /(irrigat|water|drip|sprinkler|moisture|drought|ನೀರಾವರಿ|ನೀರು|నీటిపారుదల|తడి|నీరు|సిం|सिंचाई|पानी|टपक)/i,
        terms: { en: 'irrigation water management', kn: 'ನೀರಾವರಿ ನಿರ್ವಹಣೆ ಕೃಷಿ', te: 'నీటి యాజమాన్యం డ్రిప్', hi: 'सिंचाई जल प्रबंधन खेती', mr: 'सिंचन व्यवस्थापन' }
    },
    {
        key: 'mandi',
        pattern: /(mandi|market|price|rate|sell|storage|ಬೆಲೆ|ಮಾರುಕಟ್ಟೆ|ధర|మార్కెట్|मंडी|भाव|दाम|बाजार)/i,
        terms: { en: 'mandi price harvesting storage', kn: 'ಕೃಷಿ ಮಾರುಕಟ್ಟೆ ಕೊಯ್ಲು', te: 'మార్కెట్ ధరలు కోత తర్వాత', hi: 'मंडी भाव फसल भंडारण', mr: 'बाजारभाव साठवणूक' }
    },
    {
        key: 'farming_general',
        pattern: /(grow|sow|plant|seed|cultivat|harvest|organic|crop|ಬಿತ್ತನೆ|ಬೆಳೆ|ಸಾವಯವ|సాగు|విత్తన|పంట|సేంద్రీయ|खेती|बुवाई|बीज|फसल|कटाई)/i,
        terms: { en: 'farming cultivation guide', kn: 'ಕೃಷಿ ಬೇಸಾಯ ಮಾರ್ಗದರ್ಶಿ', te: 'సాగు పద్ధతులు వ్యవసాయం', hi: 'खेती की जानकारी तरीका', mr: 'शेती माहिती लागवड' }
    }
];

const REPUTABLE_CHANNEL_PATTERNS = [
    /\bicar\b/i,
    /\biihr\b/i,
    /\biari\b/i,
    /\biivr\b/i,
    /\bicrisat\b/i,
    /\bkvk\b/i,
    /krishi\s*vigyan/i,
    /\bdd\s*kisan\b/i,
    /\bpjtsau\b/i,
    /\bangrau\b/i,
    /\bysrhu\b/i,
    /\btanu\b|\btnau\b/i,
    /\buas\b|\bgkvk\b/i,
    /\bpau\b|\bkau\b|\bmpuat\b/i,
    /agricultural\s*university/i,
    /krishi\s*vishwavidyalaya/i,
    /department\s*of\s*agriculture/i,
    /raitha\s*samparka|rythu\s*bharosa|etv\s*annadata|annadata/i,
    /\braitha\b|\brythu\b|\bkisan\b|\bagri/i,
    /(కృషి|రైతు|వ్యవసాయ|ಕೃಷಿ|ರೈತ|कृषि|किसान)/
];

const NON_AGRI_CHITCHAT_RE = /^(hi|hello|hey|namaste|namaskara|namaskaram|good morning|good evening|thanks|thank you|ok|okay|bye|who are you|what is your name|హలో|నమస్కారం|ధన్యవాదాలు|ನಮಸ್ಕಾರ|ಧನ್ಯವಾದ|नमस्ते|धन्यवाद)[!.\s?]*$/i;
const MANDI_PRICE_QUERY_RE = /(mandi|prices?|rates?|cost|bhav|market|quintal|బెಲೆ|ಬೆಲೆ|ದರ|ದರಗಳು|ಧಾರಣೆ|भाव|दर|ధర|ధరలు|விலை|വില|बाजारभाव)/i;
const PHI_WAITING_QUERY_RE = /(waiting\s*period|pre[\s-]*harvest\s*interval|\bphi\b|safe\s*to\s*(?:harvest|pluck|pick|eat|consume|sell)|(?:when|how\s*long|how\s*many\s*days|can\s*i|before).{0,55}(?:harvest|pluck|pick|eat|consume).{0,55}(?:spray|pesticide|chemical|treatment|neem)|(?:how\s*many\s*days|how\s*long).{0,45}wait.{0,35}(?:spray|spraying|pesticide|chemical|treatment)|(?:precautions?|safety|care).{0,40}(?:after|post)\s*(?:apply(?:ing)?|spray(?:ing)?|using)\s*(?:this|that|the)?\s*(?:treatment|pesticide|chemical|spray)|(?:precautions?|safety|care).{0,40}(?:after|post)\s*spraying\b|days?\s*after\s*(?:spray|pesticide|chemical)|days?\s*before\s*harvest|(?:పిచికారీ|మందు).{0,45}(?:తర్వాత|ఎన్ని\s*రోజుల?|కోయ|తిన|వేచి|జాగ్రత్తలు)|(?:ಸಿಂಪಡ|ಔಷಧ).{0,45}(?:ನಂತರ|ಬಳಿಕ|ಎಷ್ಟು\s*ದಿನ|ಕೊಯ್ಲು|ಕೀಳ|ಕಾಯ)|(?:दवा|कीटनाशक|छिड़क).{0,45}(?:कटाई|काट|तोड़|खाने|कितने\s*दिन|प्रतीक्षा|इंतजार)|(?:தெளி|மருந்து).{0,45}(?:அறுவடை|பறி|எத்தனை\s*நாள்|எத்தனை\s*நாட்கள்|காத்திரு)|(?:തളിച്ച|കീടനാശിനി).{0,45}(?:വിളവെടു|പറിക്ക|എത്ര\s*ദിവസം|കാത്തിരിപ്പ്)|(?:फवारणी|कीटकनाशक).{0,45}(?:काढणी|तोडणी|किती\s*दिवस|किती\s*दिवसांनी|प्रतीक्षा))/i;
const EXPLICIT_VIDEO_RE = /(video|videos|youtube|tutorial|watch|demo|వీడియో|వెబినార్|ವೀಡಿಯೊ|वीडियो|यूट्यूब|வீடியோ|വീഡിയോ|व्हिडिओ)/i;

const COMPETING_CROP_ALIASES = {
    tomato: ['tomato', 'tomatoes', 'టమోటా', 'టమాట', 'ಟೊಮೆಟೊ', 'ಟೊಮೇಟೊ', 'टमाटर', 'टोमॅटो', 'தக்காளி', 'തക്കാളി'],
    paddy: ['paddy', 'rice', 'వరి', 'భత్త', 'ಭತ್ತ', 'धान', 'भात', 'நெல்', 'നെല്ല്'],
    potato: ['potato', 'potatoes', 'బంగాళదుంప', 'బంగాళాదుంప', 'ಆಲೂಗಡ್ಡೆ', 'आलू', 'बटाटा', 'உருளைக்கிழங்கு', 'ഉരുളക്കിഴങ്ങ്'],
    'sweet potato': ['sweet potato', 'shakarkand', 'చిలగడదుంప', 'ಗೆಣಸು', 'शकरकंद', 'रताळे'],
    onion: ['onion', 'onions', 'ఉల్లిపాయ', 'ఉల్లి', 'ಈರುಳ್ಳಿ', 'प्याज', 'कांदा', 'வெங்காயம்', 'ഉള്ളി'],
    chilli: ['chilli', 'chillies', 'chili', 'mirchi', 'మిరప', 'ಮೆಣಸಿನಕಾಯಿ', 'मिर्च', 'मिरची', 'மிளகாய்', 'മുളക്'],
    wheat: ['wheat', 'గోధుమ', 'ಗೋಧಿ', 'गेहूं', 'गहू', 'கோதுமை', 'ഗോതമ്പ്'],
    cotton: ['cotton', 'పత్తి', 'ಹತ್ತಿ', 'कपास', 'कापूस', 'பருத்தி', 'പരുത്തി'],
    maize: ['maize', 'corn', 'మొక్కజొన్న', 'ಮೆಕ್ಕೆಜೋಳ', 'मक्का', 'मका', 'மக்காச்சோளம்'],
    sugarcane: ['sugarcane', 'చెరకు', 'ಕಬ್ಬು', 'गन्ना', 'ऊस', 'கரும்பு'],
    banana: ['banana', 'అరటి', 'ಬಾಳೆ', 'केला', 'केळी', 'வாழை', 'വാഴ'],
    groundnut: ['groundnut', 'peanut', 'వేరుశనగ', 'ಕಡಲೆಕಾಯಿ', 'मूंगफली', 'भुईमूग'],
    brinjal: ['brinjal', 'eggplant', 'వంకాయ', 'ಬದನೆಕಾಯಿ', 'बैंगन', 'वांगी', 'கத்திரிக்காய்', 'വഴുതന'],
    okra: ['okra', 'bhindi', 'బెండకాయ', 'ಬೆಂಡೆಕಾಯಿ', 'भिंडी', 'भेंडी'],
    mango: ['mango', 'మామిడి', 'ಮಾವು', 'आम', 'आंबा', 'மாம்பழம்'],
    coconut: ['coconut', 'కొబ్బరి', 'ತೆಂಗು', 'नारियल', 'नारळ', 'தென்னை', 'തെങ്ങ്'],
    cabbage: ['cabbage', 'முட்டைக்கோஸ்', 'गोभी', 'पत्तागोभी', 'कोबी', 'ಕ್ಯಾಬೇಜ್'],
    dragonfruit: ['dragonfruit', 'dragon fruit', 'pitaya', 'డ్రాగన్ ఫ్రూట్', 'ಡ್ರ್ಯಾಗನ್ ಫ್ರೂಟ್', 'ड्रैगन फ्रूट'],
    avocado: ['avocado'],
    strawberry: ['strawberry', 'strawberries'],
    kiwi: ['kiwi', 'kiwifruit', 'kiwi fruit'],
    garlic: ['garlic', 'వెల్లుల్లి', 'ಬೆಳ್ಳುಳ್ಳಿ', 'लहसुन', 'लसूण'],
    grapes: ['grape', 'grapes', 'ద్రాక్ష', 'ದ್ರಾಕ್ಷಿ', 'अंगूर', 'द्राक्षे']
};

function hasWordMatch(textLower, term) {
    if (!textLower || !term) return false;
    if (/^[a-z0-9\s-]+$/i.test(term)) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i').test(textLower);
    }
    return textLower.includes(term);
}

function detectsDifferentCropThanTarget(combinedTextLower, targetCropId) {
    if (!targetCropId || !combinedTextLower) return false;
    const cleanTarget = String(targetCropId).toLowerCase().trim();
    const targetAliases = COMPETING_CROP_ALIASES[cleanTarget] || [cleanTarget];
    if (targetAliases.some(a => hasWordMatch(combinedTextLower, a))) {
        return false; // Explicitly discusses target crop
    }
    for (const [otherId, aliases] of Object.entries(COMPETING_CROP_ALIASES)) {
        if (otherId === cleanTarget) continue;
        // Potato vs Sweet Potato share substrings; skip overlap only for compatible root names
        if ((cleanTarget === 'sweet potato' && otherId === 'potato') || (cleanTarget === 'potato' && otherId === 'sweet potato')) continue;
        if (aliases.some(a => hasWordMatch(combinedTextLower, a))) {
            return true;
        }
    }
    return false;
}

function normalizeLang(lang) {
    const clean = String(lang || 'en').trim().toLowerCase();
    return SUPPORTED_YT_LANGS[clean] ? clean : 'en';
}

function isAgricultureRelated(text, matchedCrop) {
    if (!text || typeof text !== 'string') return false;
    const trimmed = text.trim();
    if (trimmed.length < 4 || NON_AGRI_CHITCHAT_RE.test(trimmed)) return false;
    if (!EXPLICIT_VIDEO_RE.test(trimmed) && (MANDI_PRICE_QUERY_RE.test(trimmed) || PHI_WAITING_QUERY_RE.test(trimmed))) {
        return false;
    }
    if (matchedCrop) return true;

    for (const rule of TOPIC_RULES) {
        if (rule.pattern.test(trimmed)) return true;
    }

    const broadAgri = /(crop|farm|soil|seed|pest|disease|insect|fungus|spray|fertilizer|compost|manure|harvest|weather|rain|monsoon|yield|tractor|drip|mulch|weed|nursery|sapling|polyhouse|greenhouse|dairy|cattle|poultry|ಕೃಷಿ|ಬೆಳೆ|ಮಣ್ಣು|ರೋಗ|ಕೀಟ|ಗೊಬ್ಬರ|ಬೀಜ|ನೀರು|ಪంట|పంట|నేల|తెగులు|పురుగు|ఎరువు|విత్తనం|వ్యవసాయం|రైతు|खेती|फसल|मिट्टी|रोग|कीट|खाद|बीज|सिंचाई|किसान|पशुपालन|शेत)/i;
    return broadAgri.test(trimmed);
}

function buildAgriSearchQuery(question, lang, matchedCrop) {
    const safeLang = normalizeLang(lang);
    const cropId = matchedCrop ? String(matchedCrop.id || matchedCrop.slug || '').toLowerCase() : '';
    const cropMap = CROP_LOCALIZED_TERMS[cropId];
    const localizedCrop = cropMap
        ? (cropMap[safeLang] || cropMap.en)
        : (matchedCrop?.names?.[safeLang] || matchedCrop?.names?.en || '');

    let topicPhrase = '';
    let matchedTopicKey = '';
    for (const rule of TOPIC_RULES) {
        if (rule.pattern.test(question)) {
            matchedTopicKey = rule.key;
            topicPhrase = rule.terms[safeLang] || rule.terms.en;
            break;
        }
    }

    const agriContextWord = {
        kn: 'ಕೃಷಿ',
        te: 'వ్యవసాయం',
        hi: 'खेती',
        en: 'agriculture farming India',
        ta: 'விவசாயம்',
        ml: 'കൃഷി',
        mr: 'शेती'
    }[safeLang] || 'farming India';

    if (localizedCrop && topicPhrase) {
        return {
            query: `${localizedCrop} ${topicPhrase}`.trim().slice(0, 90),
            topicKey: matchedTopicKey,
            cropTerm: localizedCrop
        };
    }

    if (localizedCrop) {
        const defaultCropSuffix = {
            kn: 'ಬೇಸಾಯ ಮತ್ತು ರೋಗ ನಿಯಂತ್ರಣ',
            te: 'సాగు మరియు సస్యరక్షణ',
            hi: 'खेती और रोग नियंत्रण',
            en: 'crop farming management guide',
            ta: 'சாகுபடி மற்றும் பயிர் பாதுகாப்பு',
            ml: 'കൃഷി രീതിയും സംരക്ഷണവും',
            mr: 'लागवड आणि पीक संरक्षण'
        }[safeLang] || 'farming guide';
        return {
            query: `${localizedCrop} ${defaultCropSuffix}`.trim().slice(0, 90),
            topicKey: 'crop_care',
            cropTerm: localizedCrop
        };
    }

    if (topicPhrase) {
        return {
            query: `${topicPhrase} ${agriContextWord}`.trim().slice(0, 90),
            topicKey: matchedTopicKey,
            cropTerm: ''
        };
    }

    // Fallback: concise cleaned user keywords + localized farming suffix
    const cleanedWords = String(question || '')
        .replace(/[?!.,;:()[\]{}"']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 6)
        .join(' ');
    return {
        query: `${cleanedWords} ${agriContextWord}`.trim().slice(0, 90),
        topicKey: 'general_agri',
        cropTerm: ''
    };
}

function parseIsoDuration(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!m) return '';
    const h = parseInt(m[1] || '0', 10);
    const min = parseInt(m[2] || '0', 10);
    const sec = parseInt(m[3] || '0', 10);
    if (h === 0 && min === 0 && sec === 0) return '';
    const secStr = String(sec).padStart(2, '0');
    if (h > 0) return `${h}:${String(min).padStart(2, '0')}:${secStr}`;
    return `${min}:${secStr}`;
}

function parseDurationSeconds(iso) {
    if (!iso || typeof iso !== 'string') return 0;
    const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!m) return 0;
    return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
}

function getCropMatchPatterns(matchedCrop, cropTerm) {
    const cropId = matchedCrop ? String(matchedCrop.id || matchedCrop.slug || '').toLowerCase() : '';
    const terms = new Set();
    if (cropId) terms.add(cropId);
    if (cropTerm) terms.add(cropTerm.toLowerCase());
    if (cropId && CROP_LOCALIZED_TERMS[cropId]) {
        Object.values(CROP_LOCALIZED_TERMS[cropId]).forEach(t => {
            if (t) String(t).toLowerCase().split(/\s+/).forEach(p => { if (p.length >= 3) terms.add(p); });
        });
    }
    if (cropId === 'tomato') {
        ['టమాట', 'టమోటా', 'టొమాటో', 'ಟೊಮೇಟೊ', 'ಟೊಮ್ಯಾಟೊ', 'ಟೊಮೊಟೊ', 'टमाटर'].forEach(t => terms.add(t));
    } else if (cropId === 'potato') {
        ['బంగాళదుంప', 'బంగాళాదుంప', 'ఆలుగడ్డ', 'ಆಲೂಗಡ್ಡೆ', 'ಆಲೂಗೆಡ್ಡೆ', 'आलू'].forEach(t => terms.add(t));
    }
    return Array.from(terms);
}

function scoreAndFilterVideos(rawItems, detailsMap, { targetLang, cropTerm, matchedCrop, question }) {
    const meta = SUPPORTED_YT_LANGS[targetLang] || SUPPORTED_YT_LANGS.en;
    const seenIds = new Set();
    const seenTitles = new Set();
    const seenChannelTitles = new Set();
    const scored = [];
    const cropAliases = getCropMatchPatterns(matchedCrop, cropTerm);
    const targetCropId = matchedCrop ? String(matchedCrop.id || matchedCrop.slug || '').toLowerCase() : '';
    const isGeneralSafetyVideoQuery = !targetCropId && /(?:safety\s*gear|\bppe\b|protective\s*(?:gear|clothing|equipment)|safe\s*(?:spray|spraying|handl)|cibrc|label|waiting\s*period|\bphi\b)/i.test(String(question || ''));
    const maxFutureCutoffMs = Date.now() + (24 * 60 * 60 * 1000); // Reject anomalous future-dated videos

    const qTokens = String(question || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 3);

    for (const item of (rawItems || [])) {
        const videoId = item?.id?.videoId;
        const snippet = item?.snippet;
        if (!videoId || !snippet || seenIds.has(videoId)) continue;
        seenIds.add(videoId);

        const title = String(snippet.title || '').trim();
        const description = String(snippet.description || '').trim();
        const channelTitle = String(snippet.channelTitle || '').trim();
        const thumbnail =
            snippet.thumbnails?.medium?.url ||
            snippet.thumbnails?.high?.url ||
            snippet.thumbnails?.default?.url ||
            '';

        if (!title || !thumbnail) continue;

        const cleanTitleNorm = decodeHtmlEntities(title)
            .toLowerCase()
            .replace(/\|.*$/, '')
            .replace(/[^\p{L}\p{N}]/gu, '')
            .slice(0, 60);
        const channelNorm = decodeHtmlEntities(channelTitle).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 30);
        const channelTitleSig = `${channelNorm}::${cleanTitleNorm.slice(0, 32)}`;
        if (cleanTitleNorm && (seenTitles.has(cleanTitleNorm) || seenChannelTitles.has(channelTitleSig))) continue;

        const detail = detailsMap.get(videoId) || {};
        const rawPublishedAt = detail.publishedAt || snippet.publishedAt || '';
        if (rawPublishedAt) {
            const pubTs = Date.parse(rawPublishedAt);
            if (!Number.isNaN(pubTs) && pubTs > maxFutureCutoffMs) {
                continue;
            }
        }

        const audioLang = String(detail.audioLanguage || detail.defaultLanguage || '').toLowerCase();
        const isoDuration = detail.duration || '';
        const durSec = parseDurationSeconds(isoDuration);
        const durationFormatted = parseIsoDuration(isoDuration);

        const combinedText = `${title} ${description} ${channelTitle}`.toLowerCase();

        // Exclude obvious non-educational spam, music, gaming, unrelated land/real-estate legal clips, or trader promotions
        if (/(funny video|prank|dj remix|full movie|ringtone|gaming|status video|tiktok|#salar\d*|order on whatsapp|buy seeds online|shorts?\b|buying land|land purchase|property law|real estate|socialpost legal)/i.test(combinedText)) {
            continue;
        }

        // Exclude ultra-short Shorts (< 45s) and overly long recordings/streams (> 20m)
        if (durSec > 0 && (durSec < 45 || durSec > 1200)) {
            continue;
        }

        // Reject videos clearly focused on a DIFFERENT crop than requested (e.g., prevent Tomato videos on Paddy/Onion queries)
        if (targetCropId && detectsDifferentCropThanTarget(combinedText, targetCropId)) {
            continue;
        }
        // For crop-agnostic pesticide PPE / safety queries, reject videos that lack safety/PPE/label relevance
        if (isGeneralSafetyVideoQuery && !/(?:safety|\bppe\b|protective|mask|gloves|goggles|precaution|cibrc|label|waiting|\bphi\b|safe\s*spray|సುರಕ್ಷ|సురక్ష|జాగ్రత్తలు|ಸುರಕ್ಷ|ಮುನ್ನೆಚ್ಚರಿಕೆ|सुरक्षा|सावधानी|लेबल|பாதுகாப்பு|സുരക്ഷ|सुरक्षा|काळजी)/i.test(combinedText)) {
            continue;
        }

        let score = 0;

        // 1. Agriculture & farm-safety domain check
        const hasAgriSignal =
            /(farm|crop|agri|pest|disease|soil|fertilizer|spray|irrigation|harvest|seed|cibrc|label|chemical|kvk|icar|safety|\bppe\b|protective|\bphi\b|waiting|tomato|paddy|rice|wheat|onion|cotton|chilli|potato|dragonfruit|dragon\s*fruit|pitaya|avocado|strawberry|kiwi|garlic|grapes|pomegranate|cabbage|banana|mango|krishi|kisan|rythu|raitha)/i.test(combinedText) ||
            /(ಕೃಷಿ|ಬೆಳೆ|ರೋಗ|ಕೀಟ|ಟೊಮೆಟೊ|ಭತ್ತ|ಗೊಬ್ಬರ|ಸುರಕ್ಷ|వె|వ్యవసాయం|పంట|తెగులు|టమోటా|పురుగు|మందు|వరి|లేబుల్|భద్రత|कृषि|खेती|फसल|रोग|कीट|टमाटर|खाद|धान|लेबल|सुरक्षा|பூச்சிக்கொல்லி|பாதுகாப்பு|കീടനാശിനി|സുരക്ഷ|कीटकनाशक)/.test(combinedText);

        if (!hasAgriSignal) continue;
        score += 25;

        // 2. Language match verification (beyond relevanceLanguage ranking hint)
        if (targetLang !== 'en') {
            const scriptMatches = (title + ' ' + description).match(meta.scriptRegex) || [];
            if (scriptMatches.length >= 6) score += 40;
            else if (scriptMatches.length >= 2) score += 20;
            else if (audioLang && !audioLang.startsWith(targetLang)) continue;

            if (audioLang.startsWith(targetLang)) score += 30;
            else if (audioLang && !audioLang.startsWith('en') && !audioLang.startsWith(targetLang)) {
                score -= 40;
            }
        } else {
            // Avoid Hindi/regional script videos slipping into English video results
            const regionalInTitle = (title.match(/[\u0900-\u0D7F]/g) || []).length;
            if (regionalInTitle >= 3 || (audioLang && !audioLang.startsWith('en'))) {
                continue;
            }
            if (!audioLang || audioLang.startsWith('en')) score += 25;
            const asciiMatches = title.match(/[A-Za-z]/g) || [];
            if (asciiMatches.length >= 10) score += 20;
        }

        // 3. Crop & topic specificity match (prevent off-crop promos from passing on language alone)
        if (cropAliases.length > 0) {
            const hasCropMatch = cropAliases.some(alias => combinedText.includes(alias));
            if (hasCropMatch) {
                score += 35;
            } else {
                score -= 35;
            }
        }
        let tokenHits = 0;
        for (const tk of qTokens.slice(0, 6)) {
            if (combinedText.includes(tk)) tokenHits++;
        }
        score += Math.min(20, tokenHits * 7);

        // 4. Institutional / Educational Agriculture source priority (ICAR, KVK, SAUs, Dept of Agriculture)
        const isReputableSource = REPUTABLE_CHANNEL_PATTERNS.some(rx => rx.test(channelTitle) || rx.test(title));
        if (isReputableSource) score += 25;

        // 5. Educational duration priority: strongly favor 3-8 minute practical farming guides (180s-480s)
        if (durSec >= 180 && durSec <= 480) score += 30;
        else if ((durSec >= 90 && durSec < 180) || (durSec > 480 && durSec <= 900)) score += 12;
        else if (durSec > 1200) score -= 15;
        else if (durSec > 0 && durSec < 60) score -= 25;

        // Strict threshold ensures unrelated or weak clips return [] instead of force-filling irrelevant recommendations
        if (score < 50) continue;
        if (cleanTitleNorm) seenTitles.add(cleanTitleNorm);
        if (cleanTitleNorm) seenChannelTitles.add(channelTitleSig);

        scored.push({
            score,
            videoId,
            title: decodeHtmlEntities(title),
            description: decodeHtmlEntities(description).slice(0, 180),
            channelName: decodeHtmlEntities(channelTitle),
            thumbnailUrl: thumbnail,
            videoUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
            duration: durationFormatted,
            publishedAt: rawPublishedAt || undefined,
            language: targetLang,
            languageLabel: meta.label,
            languageNativeLabel: meta.nativeLabel
        });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 5).map(({ score, ...video }) => video);
}

function decodeHtmlEntities(str) {
    return String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
}

function pruneMemoryCache() {
    if (searchCache.size <= 150) return;
    const now = Date.now();
    for (const [k, v] of searchCache.entries()) {
        if ((now - v.timestamp) >= CACHE_TTL_MS) searchCache.delete(k);
    }
    if (searchCache.size > 150) {
        const firstKey = searchCache.keys().next().value;
        if (firstKey) searchCache.delete(firstKey);
    }
}

/**
 * Search relevant agricultural YouTube videos using backend YOUTUBE_API_KEY.
 * Enforces caching, deduplication, quota cooldown, and language relevance filtering.
 */
async function searchAgriculturalVideos({ question, language = 'en', matchedCrop = null }) {
    const cleanQ = String(question || '').trim();
    const targetLang = normalizeLang(language);
    const meta = SUPPORTED_YT_LANGS[targetLang] || SUPPORTED_YT_LANGS.en;

    if (!isAgricultureRelated(cleanQ, matchedCrop)) {
        return {
            available: false,
            skipped: true,
            reason: 'non_agricultural_query',
            language: targetLang,
            languageLabel: meta.label,
            videos: []
        };
    }

    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
        return {
            available: false,
            reason: 'not_configured',
            language: targetLang,
            languageLabel: meta.label,
            videos: []
        };
    }

    if (Date.now() < quotaCooldownUntil) {
        return {
            available: false,
            reason: 'quota_cooldown',
            language: targetLang,
            languageLabel: meta.label,
            videos: []
        };
    }

    const { query: ytQuery, topicKey, cropTerm } = buildAgriSearchQuery(cleanQ, targetLang, matchedCrop);
    const cacheKey = `yt3_${targetLang}_${ytQuery.toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]/gi, '_').slice(0, 90)}`;

    // 1. In-memory cache hit
    const memHit = searchCache.get(cacheKey);
    if (memHit && (Date.now() - memHit.timestamp) < CACHE_TTL_MS) {
        return { ...memHit.data, cached: 'memory' };
    }

    // 2. Persistent DB cache hit (across cold starts / restarts)
    try {
        const dbHit = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
            [cacheKey]
        );
        if (dbHit.rows[0]?.payload && Array.isArray(dbHit.rows[0].payload.videos)) {
            const payload = { ...dbHit.rows[0].payload, cached: 'db' };
            searchCache.set(cacheKey, { data: payload, timestamp: Date.now() });
            return payload;
        }
    } catch (_) {}

    // 3. Deduplicate identical concurrent requests
    if (inFlightSearches.has(cacheKey)) {
        return await inFlightSearches.get(cacheKey);
    }

    const execSearch = async () => {
        try {
            const searchRes = await axios.get(YOUTUBE_SEARCH_URL, {
                params: {
                    part: 'snippet',
                    type: 'video',
                    maxResults: 10,
                    q: ytQuery,
                    relevanceLanguage: meta.code,
                    regionCode: 'IN',
                    safeSearch: 'strict',
                    key: apiKey
                },
                timeout: 5500
            });

            const rawItems = Array.isArray(searchRes.data?.items) ? searchRes.data.items : [];
            const ids = rawItems.map(i => i?.id?.videoId).filter(Boolean);
            const detailsMap = new Map();

            if (ids.length > 0) {
                try {
                    const detailRes = await axios.get(YOUTUBE_VIDEOS_URL, {
                        params: {
                            part: 'contentDetails,snippet',
                            id: ids.join(','),
                            key: apiKey
                        },
                        timeout: 4500
                    });
                    for (const v of (detailRes.data?.items || [])) {
                        detailsMap.set(v.id, {
                            duration: v.contentDetails?.duration || '',
                            audioLanguage: v.snippet?.defaultAudioLanguage || '',
                            defaultLanguage: v.snippet?.defaultLanguage || '',
                            publishedAt: v.snippet?.publishedAt || ''
                        });
                    }
                } catch (detErr) {
                    console.warn('YouTube video details lookup warning:', detErr.response?.status || detErr.message);
                }
            }

            const videos = scoreAndFilterVideos(rawItems, detailsMap, {
                targetLang,
                cropTerm,
                matchedCrop,
                question: cleanQ
            });

            const payload = {
                available: true,
                language: targetLang,
                languageLabel: meta.label,
                languageNativeLabel: meta.nativeLabel,
                queryUsed: ytQuery,
                topicKey,
                videos
            };

            pruneMemoryCache();
            searchCache.set(cacheKey, { data: payload, timestamp: Date.now() });
            query(
                `INSERT INTO seasonal_cache (key, payload, expires_at)
                 VALUES ($1, $2::jsonb, NOW() + INTERVAL '${DB_CACHE_INTERVAL}')
                 ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                [cacheKey, JSON.stringify(payload)]
            ).catch(() => {});

            return payload;
        } catch (err) {
            const status = err.response?.status;
            const errReason = err.response?.data?.error?.errors?.[0]?.reason || '';
            if (status === 403 && /quota/i.test(errReason || err.message)) {
                quotaCooldownUntil = Date.now() + 15 * 60 * 1000; // 15 min backoff cleanly
                console.warn('YouTube Data API quota exceeded; entering 15m cooldown.');
                return { available: false, reason: 'quota_exceeded', language: targetLang, languageLabel: meta.label, videos: [] };
            }
            console.warn('YouTube search warning:', status || err.code || err.message);
            return { available: false, reason: 'api_error', language: targetLang, languageLabel: meta.label, videos: [] };
        }
    };

    const promise = execSearch();
    inFlightSearches.set(cacheKey, promise);
    try {
        return await promise;
    } finally {
        inFlightSearches.delete(cacheKey);
    }
}

module.exports = {
    SUPPORTED_YT_LANGS,
    normalizeLang,
    isAgricultureRelated,
    buildAgriSearchQuery,
    parseIsoDuration,
    parseDurationSeconds,
    scoreAndFilterVideos,
    searchAgriculturalVideos,
    _clearYoutubeCacheForTests: () => {
        searchCache.clear();
        inFlightSearches.clear();
        quotaCooldownUntil = 0;
    }
};
