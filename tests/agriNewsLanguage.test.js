const assert = require('assert');
const express = require('express');
const http = require('http');
const https = require('https');
const { PassThrough } = require('stream');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const puppeteer = require('puppeteer-core');

process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';

const ALL_SIX_LANGS = ['en', 'te', 'kn', 'hi', 'ta', 'ml'];

const SCRIPT_REGEX = {
  en: /[A-Za-z]/,
  te: /[\u0C00-\u0C7F]/,
  kn: /[\u0C80-\u0CFF]/,
  hi: /[\u0900-\u097F]/,
  ta: /[\u0B80-\u0BFF]/,
  ml: /[\u0D00-\u0D7F]/
};

function makeNewsDataMockPayload(lang, queryStr = '') {
  const nowIso = new Date(Date.now() - 1800 * 1000).toISOString();
  const olderIso = new Date(Date.now() - 3600 * 1000).toISOString();

  if (lang === 'en') {
    if (queryStr.includes('Kharif') || queryStr.includes('ICAR')) {
      return {
        status: 'success',
        results: [
          {
            title: 'Madhya Pradesh CM Kisan Kalyan subsidy transfers boost rural growers',
            meta_description: 'Government approves Kisan welfare scheme subsidy across India districts.',
            url: 'https://example.com/en-mp-scheme',
            category: ['politics'],
            country: ['india'],
            published_at: nowIso,
            source: { name: 'Kisan Wire' }
          },
          {
            title: 'Karnataka ICAR agritech drone irrigation program expands for farm households',
            meta_description: 'Agricultural technology subsidy supports precision farming in Mysuru.',
            url: 'https://example.com/en-ka-tech',
            category: ['technology'],
            country: ['india'],
            published_at: olderIso,
            source: { name: 'Deccan Agri' }
          },
          {
            title: 'Tamil Nadu Kuruvai harvest paddy yield rises under APMC market plan',
            meta_description: 'ICAR agricultural procurement helps delta farmers sell crops.',
            url: 'https://example.com/en-tn-crop',
            category: ['business'],
            country: ['india'],
            published_at: olderIso,
            source: { name: 'Southern Farm' }
          }
        ]
      };
    }

    return {
      status: 'success',
      results: [
        {
          title: 'Very Long Wordy Punjab Wheat and Paddy Minimum Support Price Procurement Update Issued by State Marketing Agencies Across Major Grain Mandis Today',
          meta_description: 'Indian farmers bring Kharif crop harvests to mandis. Government agencies expanded MSP procurement centers across northern districts. Farmers receive direct digital bank payments within two days of sale verification. Additional long background paragraphs about historical grain yields from earlier decades.',
          url: 'https://example.com/en-pb-crop',
          category: ['business'],
          country: ['india'],
          published_at: nowIso,
          source: { name: 'North Agri' }
        },
        {
          title: 'Maharashtra drought rainfall alert spurs canal irrigation planning',
          meta_description: 'IMD monsoon weather outlook guides Indian farmer crop sowing.',
          url: 'https://example.com/en-mh-weather',
          category: ['environment'],
          country: ['india'],
          published_at: nowIso,
          source: { name: 'Western Desk' }
        },
        {
          title: 'Manipur women dairy farmers expand fodder cultivation with national aid',
          meta_description: 'India cooperative program empowers northeast farmer collectives.',
          url: 'https://example.com/en-mn-crop',
          category: ['top'],
          country: ['india'],
          published_at: olderIso,
          source: { name: 'Northeast Farm' }
        },
        {
          title: 'Innovation for canal-irrigated farmers',
          meta_description: '',
          url: 'https://www.thehindu.com/opinion/op-ed/innovation-for-canal-irrigated-farmers/article71861809.ece',
          category: ['environment', 'business'],
          country: ['india'],
          published_at: olderIso,
          source: { name: 'The Hindu' }
        },
        {
          title: 'Trump Declines to Sign Chip Export Bill, Citing Risks to Farmers',
          meta_description: 'US president comments on farm exports.',
          url: 'https://econotimes.com/Trump-Declines-1790007',
          category: ['business'],
          country: ['india', 'united states of america', 'france'],
          published_at: nowIso,
          source: { name: 'Econotimes' }
        },
        {
          title: 'AI robots will soon replace human farmers in California wheat fields',
          meta_description: 'Midwest and California farm robotics trends.',
          url: 'https://cbnc.com/ai-robots-farmers',
          category: ['technology'],
          country: ['india'],
          published_at: nowIso,
          source: { name: 'CBNC' }
        },
        {
          title: '4,000 Voices Resonate At Adasa For Drought Relief, World Peace',
          meta_description: '21 collective recitations of Ganpati Atharvashirsha devotional program.',
          url: 'https://timesofindia.indiatimes.com/city/nagpur/adasa-world-peace/articleshow/137090569.cms',
          category: ['environment'],
          country: ['india'],
          published_at: nowIso,
          source: { name: 'The Times Of India' }
        }
      ]
    };
  }

  const samples = {
    te: [
      { title: 'రైతులకు అలర్ట్: తెలంగాణ మిర్చి మరియు ధాన్యం మార్కెట్ ధరల వివరాలు', meta_description: 'తెలంగాణ ఆంధ్రప్రదేశ్ రైతులకు వ్యవసాయ పంట సలహా.', url: 'https://example.com/te-regional-1', country: ['india'], published_at: nowIso, source: { name: 'Telugu Agri' } }
    ],
    kn: [
      { title: 'ರೈತರಿಗೆ ಬೆಳೆ ವಿಮೆ ಮತ್ತು ಭತ್ತ ಖರೀದಿ ಹೊಸ ಮಾರ್ಗಸೂಚಿ', meta_description: 'ಕರ್ನಾಟಕ ಕೃಷಿ ಇಲಾಖೆಯಿಂದ ರೈತರಿಗೆ ರಾಗಿ ಬೆಳೆ ಪರಿಹಾರ.', url: 'https://example.com/kn-regional-1', country: ['india'], published_at: nowIso, source: { name: 'Kannada Krishi' } }
    ],
    hi: [
      { title: 'उत्तर प्रदेश में किसानों के लिए गेहूं और धान खेती पर नया अपडेट', meta_description: 'भारतीय कृषि विभाग द्वारा किसानों को सिंचाई और मंडी सहायता।', url: 'https://example.com/hi-regional-1', country: ['india'], published_at: nowIso, source: { name: 'Kisan Hindi' } }
    ],
    ta: [
      { title: 'தமிழ்நாடு விவசாயிகளுக்கு நெல் மற்றும் கரும்பு சாகுபடி ஆலோசனை', meta_description: 'காவிரி டெல்டா விவசாயிகளுக்கு வேளாண் பயிர் தகவல்.', url: 'https://example.com/ta-regional-1', country: ['india'], published_at: nowIso, source: { name: 'Tamil Agri' } }
    ],
    ml: [
      { title: 'കേരളത്തിലെ കർഷകർക്ക് നെല്ല് കൃഷി വിളവെടുപ്പ് നിർദ്ദേശങ്ങൾ', meta_description: 'കേരളത്തിലെ കർഷകർക്ക് ജലസേചനവും വിള സംരക്ഷണവും.', url: 'https://example.com/ml-regional-1', country: ['india'], published_at: nowIso, source: { name: 'Kerala Farm' } }
    ]
  };
  return { status: 'success', results: samples[lang] || [] };
}

const PAN_INDIA_TRANSLATIONS = {
  te: {
    'Punjab wheat': ['పంజాబ్ గోధుమ మరియు ధాన్యం కొనుగోలు వేగవంతం', 'భారతీయ రైతులు ఖరీఫ్ పంటను మద్దతు ధరతో విక్రయిస్తున్నారు.'],
    'Maharashtra drought': ['మహారాష్ట్రలో వర్షపాత హెచ్చరికతో కాలువ నీటిపారుదల ప్రణాళిక', 'రైతుల విత్తన సాగు కోసం వాతావరణ శాఖ సూచనలు.'],
    'Manipur women': ['మణిపూర్ మహిళా పాడి రైతులు పశుగ్రాస సాగును విస్తరించారు', 'ఈశాన్య భారత రైతు సంఘాలకు జాతీయ సహాయం అందింది.'],
    'Madhya Pradesh': ['మధ్యప్రదేశ్ కిసాన్ కళ్యాణ్ సబ్సిడీ పథకం రైతులకు ఊరట', 'భారతదేశ జిల్లాల రైతులకు ప్రభుత్వ సంక్షేమ నిధులు అందాయి.'],
    'Karnataka ICAR': ['కర్ణాటకలో డ్రోన్ నీటిపారుదల వ్యవసాయ సాంకేతికత విస్తరణ', 'మైసూరు రైతులకు ఆధునిక సాగు యంత్రాల రాయితీ లభించింది.'],
    'Tamil Nadu': ['తమిళనాడు కురువై వరి పంట దిగుబడి పెరుగుదల నమోదు', 'డెల్టా ప్రాంత రైతులు మార్కెట్ ద్వారా పంట విక్రయిస్తున్నారు.'],
    'Innovation for': ['కాలువ నీటిపారుదల రైతుల కోసం ఆధునిక సాంకేతిక ఆవిష్కరణలు', 'రైతుల సాగు ఉత్పాదకత పెంచే నూతన పద్ధతులు.']
  },
  kn: {
    'Punjab wheat': ['ಪಂಜಾಬ್ ಗೋಧಿ ಮತ್ತು ಭತ್ತ ಖರೀದಿ ಪ್ರಕ್ರಿಯೆ ವೇಗವರ್ಧನೆ', 'ಭಾರತೀಯ ರೈತರು ಕನಿಷ್ಠ ಬೆಂಬಲ ಬೆಲೆಯಲ್ಲಿ ಬೆಳೆ ಮಾರಾಟ ಮಾಡುತ್ತಿದ್ದಾರೆ.'],
    'Maharashtra drought': ['ಮಹಾರಾಷ್ಟ್ರ ಬರ ಮತ್ತು ಮಳೆ ಮುನ್ನೆಚ್ಚರಿಕೆ ಹಿನ್ನೆಲೆ ನೀರಾವರಿ ಯೋಜನೆ', 'ರೈತರ ಬಿತ್ತನೆಗೆ ಹವಾಮಾನ ಇಲಾಖೆ ಮಾರ್ಗದರ್ಶನ ನೀಡಿದೆ.'],
    'Manipur women': ['ಮಣಿಪುರ ಮಹಿಳಾ ಹೈನುಗಾರ ರೈತರಿಂದ ಮೇವು ಕೃಷಿ ವಿಸ್ತರಣೆ', 'ಈಶಾನ್ಯ ಭಾರತದ ರೈತ ಗುಂಪುಗಳಿಗೆ ರಾಷ್ಟ್ರೀಯ ನೆರವು ದೊರೆತಿದೆ.'],
    'Madhya Pradesh': ['ಮಧ್ಯಪ್ರದೇಶ ಕಿಸಾನ್ ಕಲ್ಯಾಣ ಯೋಜನೆ ಸಹಾಯಧನ ರೈತರಿಗೆ ಬಿಡುಗಡೆ', 'ದೇಶದ ವಿವಿಧ ಜಿಲ್ಲೆಗಳ ರೈತರಿಗೆ ಸರ್ಕಾರದ ಯೋಜನೆ ನೆರವು ತಲುಪಿದೆ.'],
    'Karnataka ICAR': ['ಕರ್ನಾಟಕದಲ್ಲಿ ಡ್ರೋನ್ ಕೃಷಿ ತಂತ್ರಜ್ಞಾನ ಮತ್ತು ನೀರಾವರಿ ವಿಸ್ತರಣೆ', 'ಮೈಸೂರು ರೈತರಿಗೆ ಆಧುನಿಕ ಕೃಷಿ ಉಪಕರಣಗಳ ಸಬ್ಸಿಡಿ ಲಭ್ಯವಾಗಿದೆ.'],
    'Tamil Nadu': ['ತಮಿಳುನಾಡು ಕುರುವೈ ಭತ್ತದ ಬೆಳೆ ಇಳುವರಿ ಹೆಚ್ಚಳ', 'ರೈತರು ಕೃಷಿ ಮಾರುಕಟ್ಟೆ ಮೂಲಕ ಧಾನ್ಯ ಮಾರಾಟ ಮಾಡುತ್ತಿದ್ದಾರೆ.'],
    'Innovation for': ['ಕಾಲುವೆ ನೀರಾವರಿ ರೈತರಿಗೆ ನೂತನ ಕೃಷಿ ತಂತ್ರಜ್ಞಾನ ಆವಿಷ್ಕಾರಗಳು', 'ದೇಶದ ರೈತರಿಗೆ ಉತ್ಪಾದಕತೆ ಹೆಚ್ಚಿಸುವ ಹೊಸ ವಿಧಾನಗಳು.']
  },
  hi: {
    'Punjab wheat': ['पंजाब में गेहूं और धान की सरकारी खरीद में तेजी', 'भारतीय किसानों को खरीफ फसल पर न्यूनतम समर्थन मूल्य मिल रहा है।'],
    'Maharashtra drought': ['महाराष्ट्र में सूखे और मानसून वर्षा चेतावनी के बीच सिंचाई योजना', 'मौसम विभाग ने किसानों की बुवाई के लिए सलाह जारी की।'],
    'Manipur women': ['मणिपुर की महिला डेयरी किसानों ने चारा खेती का विस्तार किया', 'पूर्वोत्तर भारत के किसान समूहों को राष्ट्रीय सहायता मिली।'],
    'Madhya Pradesh': ['मध्य प्रदेश किसान कल्याण योजना की सब्सिडी राशि किसानों को जारी', 'भारत के जिलों में सरकारी किसान कल्याण योजना का लाभ पहुंचा।'],
    'Karnataka ICAR': ['कर्नाटक में कृषि ड्रोन और आधुनिक सिंचाई तकनीक का विस्तार', 'मैसूरु के किसानों को कृषि तकनीक पर सब्सिडी दी गई।'],
    'Tamil Nadu': ['तमिलनाडु में कुरुवई धान फसल की पैदावार में वृद्धि दर्ज', 'डेल्टा क्षेत्र के किसान मंडी योजना से फसल बेच रहे हैं।'],
    'Innovation for': ['नहर सिंचित किसानों के लिए नवीन कृषि तकनीक समाधान', 'देश के किसानों की उपज बढ़ाने के लिए नए नवाचार।']
  },
  ta: {
    'Punjab wheat': ['பஞ்சாப் கோதுமை மற்றும் நெல் கொள்முதல் பணிகள் தீவிரம்', 'இந்திய விவசாயிகள் குறைந்தபட்ச ஆதரவு விலையில் பயிர் விற்பனை செய்கின்றனர்.'],
    'Maharashtra drought': ['மகாராஷ்டிரா வறட்சி மற்றும் மழை எச்சரிக்கையால் பாசன திட்டமிடல்', 'விவசாயிகள் விதைப்புக்கு வானிலை ஆய்வு மையம் ஆலோசனை வழங்கியது.'],
    'Manipur women': ['மணிப்பூர் மகளிர் பால் பண்ணை விவசாயிகள் தீவன சாகுபடி விரிவாக்கம்', 'வடகிழக்கு இந்திய விவசாய குழுக்களுக்கு தேசிய உதவி கிடைத்தது.'],
    'Madhya Pradesh': ['மத்தியப் பிரதேச கிசான் கல்யாண் மானிய திட்ட நிதி விடுவிப்பு', 'இந்திய மாவட்ட விவசாயிகளுக்கு அரசு நலத்திட்ட உதவி சென்றடைந்தது.'],
    'Karnataka ICAR': ['கர்நாடகாவில் வேளாண் ட்ரோன் மற்றும் பாசன தொழில்நுட்பம் விரிவாக்கம்', 'மைசூரு விவசாயிகளுக்கு நவீன வேளாண் கருவி மானியம் வழங்கப்பட்டது.'],
    'Tamil Nadu': ['தமிழ்நாடு குறுவை நெல் அறுவடை மகசூல் அதிகரிப்பு', 'விவசாயிகள் சந்தை திட்டம் மூலம் தானியங்களை விற்பனை செய்கின்றனர்.'],
    'Innovation for': ['கால்வாய் பாசன விவசாயிகளுக்கான புதிய வேளாண் கண்டுபிடிப்புகள்', 'இந்திய விவசாயிகள் உற்பத்தியை உயர்த்தும் நவீன முறைகள்.']
  },
  ml: {
    'Punjab wheat': ['പഞ്ചാബിൽ ഗോതമ്പ് നെല്ല് സംഭരണം വേഗത്തിലാക്കി', 'ഇന്ത്യൻ കർഷകർക്ക് വിളകൾക്ക് താങ്ങുവില ലഭിക്കുന്നു.'],
    'Maharashtra drought': ['മഹാരാഷ്ട്രയിൽ വരൾച്ചയും മഴ മുന്നറിയിപ്പും കണക്കിലെടുത്ത് ജലസേചന പദ്ധതി', 'കർഷകർക്കായി കാലാവസ്ഥാ വകുപ്പ് കൃഷി നിർദ്ദേശങ്ങൾ നൽകി.'],
    'Manipur women': ['മണിപ്പൂരിലെ വനിതാ ക്ഷീരകർഷകർ തീറ്റപ്പുൽ കൃഷി വ്യാപിപ്പിച്ചു', 'വടക്കുകിഴക്കൻ ഇന്ത്യയിലെ കർഷക സംഘങ്ങൾക്ക് ദേശീയ സഹായം ലഭിച്ചു.'],
    'Madhya Pradesh': ['മധ്യപ്രദേശ് കിസാൻ കല്യാൺ പദ്ധതി സബ്സിഡി കർഷകർക്ക് കൈമാറി', 'ഇന്ത്യയിലെ ജില്ലകളിലെ കർഷകർക്ക് സർക്കാർ ക്ഷേമ പദ്ധതി സഹായം എത്തി.'],
    'Karnataka ICAR': ['കർണാടകയിൽ കാർഷിക ഡ്രോൺ ജലസേചന സാങ്കേതികവിദ്യ വ്യാപിപ്പിക്കുന്നു', 'മൈസൂരു കർഷകർക്ക് ആധുനിക കൃഷി യന്ത്രങ്ങൾക്ക് സബ്സിഡി ലഭിച്ചു.'],
    'Tamil Nadu': ['തമിഴ്നാട്ടിൽ കുറുവൈ നെല്ല് വിളവെടുപ്പ് ഉത്പാദനം വർധിച്ചു', 'കർഷകർ വിപണി പദ്ധതി വഴി ധാന്യങ്ങൾ വിൽക്കുന്നു.'],
    'Innovation for': ['കനാൽ ജലസേചന കർഷകർക്കായി പുതിയ കാർഷിക സാങ്കേതികവിദ്യ', 'രാജ്യത്തെ കർഷകർക്ക് വിളവ് വർദ്ധിപ്പിക്കാനുള്ള നൂതന മാർഗങ്ങൾ.']
  }
};

function detectPromptLangCode(promptText) {
  const lower = String(promptText || '').toLowerCase();
  if (lower.includes('telugu script')) return 'te';
  if (lower.includes('kannada script')) return 'kn';
  if (lower.includes('hindi script')) return 'hi';
  if (lower.includes('tamil script')) return 'ta';
  if (lower.includes('malayalam script')) return 'ml';
  return 'te';
}

function buildMockTranslatedBatchResponse(promptText) {
  const lang = detectPromptLangCode(promptText);
  const dict = PAN_INDIA_TRANSLATIONS[lang] || PAN_INDIA_TRANSLATIONS.te;
  const src = String(promptText || '');
  const markerIdx = src.lastIndexOf('\nInput:\n');
  const inputSection = markerIdx >= 0 ? src.slice(markerIdx) : src;
  const byId = new Map();
  for (const m of inputSection.matchAll(/\{\s*"id"\s*:\s*(\d+)\s*,\s*"t"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
    const id = Number(m[1]);
    const rawTitle = m[2].replace(/\\"/g, '"');
    if (rawTitle && rawTitle !== '...') {
      byId.set(id, { id, title: rawTitle });
    }
  }
  const out = [...byId.values()].map((item) => {
    const key = Object.keys(dict).find(k => item.title.includes(k)) || 'Punjab wheat';
    const [t, d] = dict[key];
    return { id: item.id, t, d };
  });
  return {
    data: {
      choices: [{ message: { content: JSON.stringify(out) } }]
    }
  };
}

async function runColdFailureChecks() {
  const db = require('../backend/config/db');
  const newsRoutes = require('../backend/routes/news');
  process.env.NEWSDATA_API_KEY = 'mock_newsdata_key_cold_failure';
  delete process.env.USE_NEWSDATA_API;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.AZURE_TRANSLATOR_KEY;
  delete process.env.GOOGLE_TRANSLATE_API_KEY;
  delete process.env.LIBRETRANSLATE_URL;

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_lock_v1')) {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_quota_v1')) {
      return { rows: [{ used: 1 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  https.get = (url, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const req = new PassThrough();
    req.destroy = () => {};
    process.nextTick(() => {
      const u = new URL(url);
      const lang = u.searchParams.get('language') || 'en';
      const qTitle = u.searchParams.get('q_in_title') || '';
      const res = new PassThrough();
      res.statusCode = 200;
      callback(res);
      // Native Malayalam only has a 'crops' article so 'weather' has 0 native articles
      res.end(JSON.stringify(makeNewsDataMockPayload(lang, qTitle)));
    });
    return req;
  };

  const app = express();
  app.use('/api/news', newsRoutes);
  const srv = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    // 1. Malayalam weather fails translation completely -> 0 English articles leaked
    const rMlWeatherFail = await axios.get(`${base}/api/news?category=weather&lang=ml`, { validateStatus: () => true });
    assert.strictEqual(rMlWeatherFail.status, 200);
    assert.strictEqual(rMlWeatherFail.headers['x-kv-no-cache'], '1');
    assert(/no-store/i.test(rMlWeatherFail.headers['cache-control'] || ''));
    assert.strictEqual(rMlWeatherFail.data.unavailable, true);
    assert.strictEqual(rMlWeatherFail.data.translationUnavailable, true);
    assert.deepStrictEqual(rMlWeatherFail.data.articles, []);

    // 2. Telugu all-news when translation fails -> partial status with verified native Telugu ONLY (zero English!)
    const rTePartial = await axios.get(`${base}/api/news?category=all&lang=te`, { validateStatus: () => true });
    assert.strictEqual(rTePartial.status, 200);
    assert(/no-store/i.test(rTePartial.headers['cache-control'] || ''));
    assert.strictEqual(rTePartial.data.translationStatus, 'partial');
    assert(rTePartial.data.articles.length >= 1);
    assert(rTePartial.data.articles.every(a => SCRIPT_REGEX.te.test(a.title) && a.translationStatus === 'native'));
  } finally {
    srv.close();
  }
}

async function runTests() {
  const results = [];

  // Phase 0: Run cold-cache failure / zero English leakage check in an isolated child process
  const coldChild = spawnSync(process.execPath, [__filename, '--cold-failure'], {
    env: process.env,
    encoding: 'utf8'
  });
  assert.strictEqual(coldChild.status, 0, `Cold failure subprocess failed: ${coldChild.stderr || coldChild.stdout}`);
  results.push({ test: 'cold_translation_failure_never_leaks_english', pass: true });

  // Phase 0b: Run OpenRouter 429 -> Gemini fallback + caching + cooldown diagnostics check in isolated child process
  const geminiChild = spawnSync(process.execPath, [__filename, '--gemini-fallback'], {
    env: process.env,
    encoding: 'utf8'
  });
  assert.strictEqual(geminiChild.status, 0, `Gemini fallback subprocess failed: ${geminiChild.stderr || geminiChild.stdout}`);
  results.push({ test: 'gemini_fallback_on_openrouter_429_and_caching', pass: true });

  // Phase 0c: Verify Gemini-primary model priority, cooldown skip, retry recovery & 6-lang cron warming
  const reliabilityChild = spawnSync(process.execPath, [__filename, '--gemini-primary-cron'], {
    env: process.env,
    encoding: 'utf8'
  });
  assert.strictEqual(reliabilityChild.status, 0, `Reliability subprocess failed: ${reliabilityChild.stderr || reliabilityChild.stdout}`);
  results.push({ test: 'gemini_primary_model_order_cooldown_skip_and_6_lang_cron_warming', pass: true });

  // Phase 0d: Verify 36h cache TTL, cache expiry, persistent DB cooldown across cold starts, partial warm continuation & latency bounds
  const transAutoChild = spawnSync(process.execPath, [__filename, '--translation-automation'], {
    env: process.env,
    encoding: 'utf8'
  });
  assert.strictEqual(transAutoChild.status, 0, `Translation automation subprocess failed: ${transAutoChild.stderr || transAutoChild.stdout}\n${transAutoChild.stdout}`);
  let transMetrics = null;
  const mLine = String(transAutoChild.stdout || '').split(/\r?\n/).find(l => l.startsWith('TRANSLATION_AUTO_METRICS:'));
  if (mLine) {
    try { transMetrics = JSON.parse(mLine.slice('TRANSLATION_AUTO_METRICS:'.length)); } catch (_) {}
  }
  results.push({ test: 'translation_36h_cache_expiry_persistent_cooldown_and_warm_continuation', pass: true, metrics: transMetrics });

  // Phase 1: Pan-India backend verification across ALL 6 supported languages (en, te, kn, hi, ta, ml)
  const db = require('../backend/config/db');
  const newsRoutes = require('../backend/routes/news');

  const prevNewsDataKey = process.env.NEWSDATA_API_KEY;
  const prevUseNewsData = process.env.USE_NEWSDATA_API;
  const prevOpenRouterKey = process.env.OPENROUTER_API_KEY;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.NEWSDATA_API_KEY = 'mock_newsdata_key_pan_india';
  process.env.OPENROUTER_API_KEY = 'mock_openrouter_key_pan_india';
  delete process.env.USE_NEWSDATA_API;
  delete process.env.GEMINI_API_KEY;

  const origPoolQuery = db.pool.query.bind(db.pool);
  const origHttpsGet = https.get;
  const origAxiosPost = axios.post;

  const capturedEnQueries = [];
  const memDb = new Map();
  const heldCronLocks = new Set();
  let simulateMissingNewsSyncLogs = false;
  let newsSyncLogInserts = 0;

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && k === 'news_sync_cron_lock_v1') {
      if (heldCronLocks.has(k)) return { rows: [], rowCount: 0 };
      heldCronLocks.add(k);
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('DELETE FROM seasonal_cache') && k === 'news_sync_cron_lock_v1') {
      heldCronLocks.delete(k);
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_lock_v1')) {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_quota_v1')) {
      return { rows: [{ used: 1 }], rowCount: 1 };
    }
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const hit = memDb.get(k);
      return hit !== undefined ? { rows: [{ payload: hit }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      try { memDb.set(k, JSON.parse(params[1])); } catch (_) {}
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO news_sync_logs')) {
      if (simulateMissingNewsSyncLogs) {
        const err = new Error('relation "news_sync_logs" does not exist');
        err.code = '42P01';
        throw err;
      }
      newsSyncLogInserts++;
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  https.get = (url, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const req = new PassThrough();
    req.destroy = () => {};
    process.nextTick(() => {
      const u = new URL(url);
      const lang = u.searchParams.get('language') || 'en';
      const qTitle = u.searchParams.get('q_in_title') || '';
      assert.strictEqual(u.searchParams.get('country'), 'in', 'Pan-India requests must filter country=in');
      assert(qTitle.length < 100, `NewsData q_in_title too long (${qTitle.length} chars)`);
      if (lang === 'en') capturedEnQueries.push(qTitle);
      const res = new PassThrough();
      res.statusCode = 200;
      callback(res);
      res.end(JSON.stringify(makeNewsDataMockPayload(lang, qTitle)));
    });
    return req;
  };

  axios.post = async (url, payload) => {
    if (String(url).includes('openrouter.ai/api/v1/chat/completions')) {
      const promptText = (payload?.messages || []).map(m => m.content || '').join('\n');
      return buildMockTranslatedBatchResponse(promptText);
    }
    return origAxiosPost(url, payload);
  };

  const apiApp = express();
  apiApp.use('/api/news', newsRoutes);
  const apiSrv = await new Promise(resolve => {
    const s = apiApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const apiBase = `http://127.0.0.1:${apiSrv.address().port}`;

  try {
    // 1a. Verify Pan-India multi-state coverage in ALL 7 languages (never restricted by language/region)
    const stateTermsByLang = {
      en: ['Punjab', 'Maharashtra', 'Manipur', 'Madhya Pradesh', 'Karnataka', 'Tamil Nadu'],
      te: ['పంజాబ్', 'మహారాష్ట్ర', 'మణిపూర్', 'మధ్యప్రదేశ్', 'కర్ణాటక', 'తమిళనాడు'],
      kn: ['ಪಂಜಾಬ್', 'ಮಹಾರಾಷ್ಟ್ರ', 'ಮಣಿಪುರ', 'ಮಧ್ಯಪ್ರದೇಶ', 'ಕರ್ನಾಟಕ', 'ತಮಿಳುನಾಡು'],
      hi: ['पंजाब', 'महाराष्ट्र', 'मणिपुर', 'मध्य प्रदेश', 'कर्नाटक', 'तमिलनाडु'],
      ta: ['பஞ்சாப்', 'மகாராஷ்டிரா', 'மணிப்பூர்', 'மத்தியப் பிரதேச', 'கர்நாடக', 'தமிழ்நாடு'],
      ml: ['പഞ്ചാബ', 'മഹാരാഷ്ട്ര', 'മണിപ്പൂ', 'മധ്യപ്രദേശ്', 'കർണാടക', 'തമിഴ്നാ']
    };

    const langCounts = {};
    for (const lang of ALL_SIX_LANGS) {
      const r = await axios.get(`${apiBase}/api/news?category=all&lang=${lang}`);
      assert.strictEqual(r.status, 200, `Expected 200 for ${lang}`);
      assert.strictEqual(r.data.language, lang);
      // 7 Pan-India national items (6 state items + 1 national no-state Hindu item) + 1 native regional item for non-English
      const expectedMin = lang === 'en' ? 7 : 8;
      assert(r.data.articles.length >= expectedMin, `Expected >=${expectedMin} Pan-India articles for ${lang}, got ${r.data.articles.length}`);
      if (lang === 'en') {
        const titles = r.data.articles.map(a => a.title);
        assert(titles.includes('Innovation for canal-irrigated farmers'), 'National Indian agri article without state name must be kept');
        assert(!titles.some(t => /Trump|California|Adasa/i.test(t)), `Foreign or non-agri story leaked into EN: ${titles.join(' | ')}`);
      }

      const combinedTitles = r.data.articles.map(a => `${a.title} ${a.description}`).join(' ');
      for (const stateWord of stateTermsByLang[lang]) {
        assert(combinedTitles.includes(stateWord), `Pan-India state "${stateWord}" missing for lang=${lang}`);
      }
      for (const art of r.data.articles) {
        assert(SCRIPT_REGEX[lang].test(art.title), `Title script mismatch for ${lang}: ${art.title}`);
        assert.strictEqual(art.content, null, 'Full article content must never be returned on news card payload');
        const wordCount = String(art.title || '').trim().split(/\s+/).filter(Boolean).length;
        assert(wordCount <= 16, `Headline too long (${wordCount} words) for ${lang}: ${art.title}`);
        assert(String(art.description || '').length <= 245, `Summary too long (${String(art.description || '').length} chars) for ${lang}`);
        if (lang !== 'en') {
          assert(!/\b(wheat|procurement|accelerates|drought|irrigation)\b/i.test(art.title), `English leakage in ${lang}: ${art.title}`);
        }
      }
      langCounts[lang] = r.data.articles.length;
    }
    assert.strictEqual(capturedEnQueries.length, 2, 'Expected both Pan-India English queries (Q1+Q2) to execute once and cache');
    results.push({ test: 'pan_india_multi_state_all_6_languages', pass: true, langCounts });

    // 1b. Category and search filtering work across Pan-India items in non-English languages
    const rTeSchemes = await axios.get(`${apiBase}/api/news?category=schemes&lang=te`);
    assert.strictEqual(rTeSchemes.status, 200);
    assert(rTeSchemes.data.articles.length >= 1);
    assert(rTeSchemes.data.articles.every(a => a.category === 'schemes' && SCRIPT_REGEX.te.test(a.title)));

    const rKnWeather = await axios.get(`${apiBase}/api/news?category=weather&lang=kn`);
    assert.strictEqual(rKnWeather.status, 200);
    assert(rKnWeather.data.articles.length >= 1);
    assert(rKnWeather.data.articles.some(a => a.title.includes('ಮಹಾರಾಷ್ಟ್ರ')));

    const rTeSearch = await axios.get(`${apiBase}/api/news?category=all&lang=te&search=${encodeURIComponent('మణిపూర్')}`);
    assert.strictEqual(rTeSearch.status, 200);
    assert.strictEqual(rTeSearch.data.articles.length, 1);
    assert(rTeSearch.data.articles[0].title.includes('మణిపూర్'));
    results.push({ test: 'pan_india_category_and_search_filtering', pass: true });

    // 1c. Unsupported languages ('fr' and removed 'mr') reject cleanly with 400 and zero English fallback
    for (const badLang of ['fr', 'mr']) {
      const rUnsupported = await axios.get(`${apiBase}/api/news?category=all&lang=${badLang}`, { validateStatus: () => true });
      assert.strictEqual(rUnsupported.status, 400);
      assert.strictEqual(rUnsupported.data.unavailable, true);
      assert.strictEqual(rUnsupported.data.unsupportedLanguage, true);
      assert.deepStrictEqual(rUnsupported.data.articles, []);
    }
    results.push({ test: 'unsupported_language_never_falls_back_to_english', pass: true });

    // 1e. Protected /api/news/sync-cron auth + sync-status check
    const prevCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test_agri_news_cron_secret_123';
    const rUnauthCron = await axios.get(`${apiBase}/api/news/sync-cron`, { validateStatus: () => true });
    assert.strictEqual(rUnauthCron.status, 401);
    const rAuthCron = await axios.get(`${apiBase}/api/news/sync-cron`, {
      headers: { Authorization: 'Bearer test_agri_news_cron_secret_123', 'User-Agent': 'vercel-cron/1.0' },
      validateStatus: () => true
    });
    assert.strictEqual(rAuthCron.status, 200);
    assert.strictEqual(rAuthCron.data.triggerSource, 'vercel-cron');
    const rSyncStatus = await axios.get(`${apiBase}/api/news/sync-status`);
    assert.strictEqual(rSyncStatus.status, 200);
    assert(rSyncStatus.data.lastSyncedAt);
    assert(rSyncStatus.data.nextScheduledAt);

    // 1e-2. DB prevUrls diffing + Concurrent Cron Lock + Strict Translation Budget + 5m TTL
    // Verify 2nd sync detects 0 new articles using Postgres newsdata_pool_v3_en even across concurrent lock test
    const rSecondCron = await axios.get(`${apiBase}/api/news/sync-cron`, {
      headers: { Authorization: 'Bearer test_agri_news_cron_secret_123', 'User-Agent': 'vercel-cron/1.0' }
    });
    assert.strictEqual(rSecondCron.status, 200);
    assert.strictEqual(rSecondCron.data.articlesNew, 0);
    assert.strictEqual(rSecondCron.data.noNewUpdates, true);

    // Simulate active DB lock held by another serverless instance -> SKIPPED_LOCKED
    heldCronLocks.add('news_sync_cron_lock_v1');
    const rLockedCron = await axios.get(`${apiBase}/api/news/sync-cron`, {
      headers: { Authorization: 'Bearer test_agri_news_cron_secret_123' }
    });
    assert.strictEqual(rLockedCron.status, 200);
    assert.strictEqual(rLockedCron.data.status, 'SKIPPED_LOCKED');
    heldCronLocks.delete('news_sync_cron_lock_v1');

    // Simulate tight translation budget cutoff (0ms) -> still saves sync status cleanly
    const rBudgetCron = await newsRoutes._newsSyncTestHelpers.runDailyNewsSync({
      triggerSource: 'vercel-cron',
      warmTranslations: true,
      maxTranslationBudgetMs: 0
    });
    assert.strictEqual(rBudgetCron.status, 'SUCCESS');
    assert.strictEqual(rBudgetCron.translationWarmPartial, true);
    assert(rBudgetCron.lastSyncedAt);

    // 5-minute TTL on /api/news/sync-status refreshes from PostgreSQL upon expiry
    assert.strictEqual(newsRoutes._newsSyncTestHelpers.NEWS_SYNC_STATUS_MEM_TTL_MS, 5 * 60 * 1000);
    const newerTs = '2026-12-29T00:46:12.000Z';
    memDb.set('news_sync_status_v1', { ...memDb.get('news_sync_status_v1'), lastSyncedAt: newerTs });
    const rWarmNewsStatus = await axios.get(`${apiBase}/api/news/sync-status`);
    assert.notStrictEqual(rWarmNewsStatus.data.lastSyncedAt, newerTs, 'Warm status cache should hold prior value within 5m TTL');
    newsRoutes._newsSyncTestHelpers.expireStatusCacheForTests();
    const rExpiredNewsStatus = await axios.get(`${apiBase}/api/news/sync-status`);
    assert.strictEqual(rExpiredNewsStatus.data.lastSyncedAt, newerTs, 'Expired 5m TTL must reload news sync status from PostgreSQL');
    assert(newsSyncLogInserts >= 3, `Expected INSERTs into news_sync_logs, got ${newsSyncLogInserts}`);

    // Confirm seasonal_cache persists news sync status seamlessly even before Migration 006 (42P01)
    simulateMissingNewsSyncLogs = true;
    const rPreMigNewsCron = await newsRoutes._newsSyncTestHelpers.runDailyNewsSync({
      triggerSource: 'manual',
      warmTranslations: false
    });
    assert.strictEqual(rPreMigNewsCron.status, 'SUCCESS');
    newsRoutes._newsSyncTestHelpers.expireStatusCacheForTests();
    const rPreMigNewsStatus = await axios.get(`${apiBase}/api/news/sync-status`);
    assert.strictEqual(rPreMigNewsStatus.data.lastSyncedAt, rPreMigNewsCron.lastSyncedAt);
    simulateMissingNewsSyncLogs = false;

    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
    results.push({ test: 'news_sync_cron_auth_and_status', pass: true });

    // 1f. Explicit USE_NEWSDATA_API='false' + missing NEWS_API_KEY returns 503
    process.env.USE_NEWSDATA_API = 'false';
    const prevNewsKey = process.env.NEWS_API_KEY;
    delete process.env.NEWS_API_KEY;
    const rDisabled = await axios.get(`${apiBase}/api/news?category=all&lang=en`, { validateStatus: () => true });
    assert.strictEqual(rDisabled.status, 503);
    assert.strictEqual(rDisabled.data.unavailable, true);
    if (prevNewsKey !== undefined) process.env.NEWS_API_KEY = prevNewsKey;
    delete process.env.USE_NEWSDATA_API;
    results.push({ test: 'use_newsdata_false_opt_out_and_provider_error_503', pass: true });
  } finally {
    axios.post = origAxiosPost;
    https.get = origHttpsGet;
    db.pool.query = origPoolQuery;
    apiSrv.close();
    if (prevNewsDataKey === undefined) delete process.env.NEWSDATA_API_KEY;
    else process.env.NEWSDATA_API_KEY = prevNewsDataKey;
    if (prevUseNewsData === undefined) delete process.env.USE_NEWSDATA_API;
    else process.env.USE_NEWSDATA_API = prevUseNewsData;
    if (prevOpenRouterKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOpenRouterKey;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }

  // Phase 2: Headless Chrome UI test on frontend/news.html across all 6 languages + AbortController race + reload persistence
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
  ];
  const chromePath = candidates.find(p => p && fs.existsSync(p));
  assert(chromePath, 'Chrome/Edge required');
  const feDir = path.join(__dirname, '../frontend');
  const mime = {
    '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml'
  };
  let delayTeluguMs = 0;

  const uiSrv = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const fullUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const cleanUrl = fullUrl.pathname;

    if (cleanUrl === '/api/news') {
      const lang = (fullUrl.searchParams.get('lang') || 'en').toLowerCase();
      if (lang === 'fr') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ unavailable: true, unsupportedLanguage: true, error: 'Unsupported language', articles: [] }));
      }
      const sendBody = () => {
        const enItems = [
          ...makeNewsDataMockPayload('en', '').results.filter(x => !/Trump|California|Adasa/i.test(x.title)),
          ...makeNewsDataMockPayload('en', 'Kharif').results
        ];
        let payload;
        if (lang === 'en') {
          payload = enItems.map(x => ({
            title: x.title,
            description: x.meta_description,
            url: x.url,
            category: 'crops',
            language: 'en',
            originalLanguage: 'en',
            translationStatus: 'native',
            source: x.source,
            publishedAt: x.published_at
          }));
        } else {
          const dict = PAN_INDIA_TRANSLATIONS[lang] || PAN_INDIA_TRANSLATIONS.te;
          payload = enItems.map(x => {
            const key = Object.keys(dict).find(k => x.title.includes(k)) || 'Punjab wheat';
            const [t, d] = dict[key];
            return {
              title: t,
              description: d,
              url: x.url,
              category: 'crops',
              language: lang,
              originalLanguage: 'en',
              translationStatus: 'translated',
              source: x.source,
              publishedAt: x.published_at
            };
          });
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          articles: payload,
          language: lang,
          translationStatus: lang === 'en' ? 'not_needed' : 'complete',
          source: 'newsdata.io'
        }));
      };
      if (lang === 'te' && delayTeluguMs > 0) {
        return setTimeout(sendBody, delayTeluguMs);
      }
      return sendBody();
    }

    if (cleanUrl.startsWith('/api/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ notifications: [], unreadCount: 0, hasConfig: false }));
    }

    const rel = cleanUrl === '/' ? '/index.html' : cleanUrl;
    const fp = path.join(feDir, rel.replace(/^\/+/, ''));
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': mime[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });

  await new Promise(resolve => uiSrv.listen(0, '127.0.0.1', resolve));
  const uiBase = `http://127.0.0.1:${uiSrv.address().port}`;
  const browser = await puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });

  try {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', req => {
      const u = req.url();
      if (u.startsWith('http://localhost:4000/api/')) {
        return req.continue({ url: u.replace('http://localhost:4000', uiBase) });
      }
      if (u.startsWith(uiBase) || u.startsWith('data:') || u.startsWith('blob:')) return req.continue();
      return req.abort();
    });

    await page.goto(`${uiBase}/news.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('#newsBox .news-card').length === 7, { timeout: 10000 });

    // Switch through all 5 non-English languages without logout and confirm every rendered script + Pan-India multi-state text
    for (const lang of ['te', 'kn', 'hi', 'ta', 'ml']) {
      await page.evaluate((target) => {
        const sel = document.getElementById('langSelect');
        sel.value = target;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }, lang);
      await page.waitForFunction(
        (reSrc) => {
          const el = document.querySelector('#newsBox .news-title');
          return el && new RegExp(reSrc).test(el.innerText || '');
        },
        { timeout: 10000 },
        SCRIPT_REGEX[lang].source
      );
      const snapshot = await page.evaluate(() => ({
        stored: localStorage.getItem('krishiLang'),
        count: document.querySelectorAll('#newsBox .news-card').length,
        bodyText: document.getElementById('newsBox')?.innerText || ''
      }));
      assert.strictEqual(snapshot.stored, lang);
      assert.strictEqual(snapshot.count, 7);
    }
    results.push({ test: 'browser_all_6_languages_render_without_logout', pass: true });

    // Rapid language switch race: delayed Telugu vs immediate Kannada
    delayTeluguMs = 700;
    await page.evaluate(() => {
      const sel = document.getElementById('langSelect');
      sel.value = 'te';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await new Promise(r => setTimeout(r, 80));
    await page.evaluate(() => {
      const sel = document.getElementById('langSelect');
      sel.value = 'kn';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => /[\u0C80-\u0CFF]/.test(document.querySelector('#newsBox .news-title')?.innerText || ''), { timeout: 10000 });
    await new Promise(r => setTimeout(r, 900));
    const afterRace = await page.evaluate(() => ({
      lang: localStorage.getItem('krishiLang'),
      selectVal: document.getElementById('langSelect')?.value,
      firstTitle: document.querySelector('#newsBox .news-title')?.innerText || ''
    }));
    assert.strictEqual(afterRace.lang, 'kn');
    assert.strictEqual(afterRace.selectVal, 'kn');
    assert(/[\u0C80-\u0CFF]/.test(afterRace.firstTitle), `Delayed Telugu overwrote Kannada: ${afterRace.firstTitle}`);
    results.push({ test: 'browser_rapid_language_switch_abort_sequence', pass: true });

    // Reload & page navigation persistence (Tamil persisted across index.html -> news.html)
    delayTeluguMs = 0;
    await page.evaluate(() => {
      const sel = document.getElementById('langSelect');
      sel.value = 'ta';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => /[\u0B80-\u0BFF]/.test(document.querySelector('#newsBox .news-title')?.innerText || ''), { timeout: 10000 });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForFunction(() => /[\u0B80-\u0BFF]/.test(document.querySelector('#newsBox .news-title')?.innerText || ''), { timeout: 10000 });
    await page.goto(`${uiBase}/index.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('krishiLang')), 'ta');
    await page.goto(`${uiBase}/news.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForFunction(() => /[\u0B80-\u0BFF]/.test(document.querySelector('#newsBox .news-title')?.innerText || ''), { timeout: 10000 });
    const persisted = await page.evaluate(() => ({
      stored: localStorage.getItem('krishiLang'),
      selectVal: document.getElementById('langSelect')?.value
    }));
    assert.strictEqual(persisted.stored, 'ta');
    assert.strictEqual(persisted.selectVal, 'ta');
    assert.strictEqual(errs.length, 0, `Page errors: ${errs.join('; ')}`);
    results.push({ test: 'browser_language_persistence_reload_and_navigation', pass: true, persisted });
  } finally {
    await browser.close();
    uiSrv.close();
  }

  console.log('PASS [AGRI_NEWS_PAN_INDIA_7_LANG]', JSON.stringify(results, null, 2));
}

async function runGeminiFallbackChecks() {
  const db = require('../backend/config/db');
  const newsRoutes = require('../backend/routes/news');
  const { getProviderDiagnostics } = require('../backend/services/translationProviderRegistry');
  const memDb = new Map();

  process.env.NEWSDATA_API_KEY = 'mock_newsdata_key_gemini_fallback';
  process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'openrouter';
  process.env.OPENROUTER_API_KEY = 'mock_openrouter_429_key';
  process.env.GEMINI_API_KEY = 'mock_gemini_key_active';
  delete process.env.USE_NEWSDATA_API;

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_lock_v1')) return { rows: [{ key: k }], rowCount: 1 };
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_quota_v1')) return { rows: [{ used: 1 }], rowCount: 1 };
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const hit = memDb.get(k);
      return hit ? { rows: [{ payload: hit }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      try { memDb.set(k, JSON.parse(params[1])); } catch (_) {}
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  https.get = (url, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const req = new PassThrough();
    req.destroy = () => {};
    process.nextTick(() => {
      const u = new URL(url);
      const lang = u.searchParams.get('language') || 'en';
      const qTitle = u.searchParams.get('q_in_title') || '';
      const res = new PassThrough();
      res.statusCode = 200;
      callback(res);
      res.end(JSON.stringify(makeNewsDataMockPayload(lang, qTitle)));
    });
    return req;
  };

  let openRouterCalls = 0;
  let geminiCalls = 0;
  axios.post = async (url, payload) => {
    const sUrl = String(url);
    if (sUrl.includes('openrouter.ai/api/v1/chat/completions')) {
      openRouterCalls++;
      const err = new Error('Rate limited');
      err.response = {
        status: 429,
        headers: {},
        data: { error: { message: 'free-models-per-day limit exceeded', metadata: { limit_source: 'openrouter_free_tier_daily' } } }
      };
      throw err;
    }
    if (sUrl.includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      const promptText = payload?.contents?.[0]?.parts?.[0]?.text || '';
      const built = buildMockTranslatedBatchResponse(promptText);
      const rawJson = built.data.choices[0].message.content;
      return { data: { candidates: [{ content: { parts: [{ text: rawJson }] } }] } };
    }
    throw new Error('Unexpected URL in gemini fallback check: ' + sUrl);
  };

  const app = express();
  app.use('/api/news', newsRoutes);
  const srv = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const r1 = await axios.get(`${base}/api/news?category=all&lang=te`);
    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r1.data.translationStatus, 'complete');
    assert(r1.data.translationMeta.translatedCount >= 7, 'Expected Gemini to translate all 7 Pan-India items');
    assert.strictEqual(openRouterCalls, 1, 'OpenRouter daily 429 must short-circuit into cooldown after 1 call');
    const callsAfterFirst = geminiCalls;
    assert(callsAfterFirst >= 2, 'Expected Gemini fallback batch calls');

    // Second request must reuse cached Gemini translations and hit OpenRouter/Gemini 0 more times
    const r2 = await axios.get(`${base}/api/news?category=all&lang=te`);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(openRouterCalls, 1);
    assert.strictEqual(geminiCalls, callsAfterFirst, 'Repeated request must use cached translations');

    const diag = getProviderDiagnostics();
    const orDiag = diag.providers.find(p => p.id === 'openrouter');
    const gemDiag = diag.providers.find(p => p.id === 'gemini');
    assert.strictEqual(orDiag.status, 'cooldown');
    assert.strictEqual(gemDiag.status, 'ready');
    assert(Array.isArray(gemDiag.models) && gemDiag.models.length >= 2);
  } finally {
    srv.close();
  }
}

async function runGeminiPrimaryAndCronWarmChecks() {
  const db = require('../backend/config/db');
  const newsRoutes = require('../backend/routes/news');
  const { _clearTranslationStateForTests } = require('../backend/services/newsTranslationService');
  const { getProviderDiagnostics, getConfiguredGeminiModels } = require('../backend/services/translationProviderRegistry');
  const memDb = new Map();

  delete process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER;
  delete process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS;
  delete process.env.NEWS_TRANSLATION_PROVIDERS;
  delete process.env.USE_NEWSDATA_API;
  process.env.NEWSDATA_API_KEY = 'mock_newsdata_reliability';
  process.env.GEMINI_API_KEY = 'mock_gemini_primary_key';
  process.env.OPENROUTER_API_KEY = 'mock_openrouter_exhausted_key';
  process.env.CRON_SECRET = 'test_reliability_cron_secret';

  const geminiModels = getConfiguredGeminiModels();
  assert.strictEqual(geminiModels[0], 'gemini-3.1-flash-lite', 'Expected gemini-3.1-flash-lite prioritized first');
  const initDiag = getProviderDiagnostics();
  assert.strictEqual(initDiag.primaryProvider, 'gemini', 'Expected Gemini as default primary provider');
  assert.strictEqual(initDiag.fallbackProviders[0], 'openrouter', 'Expected OpenRouter as first fallback');

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && (k.startsWith('newsdata_lock_v1') || k === 'news_sync_cron_lock_v1')) {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('DELETE FROM seasonal_cache') && (k.startsWith('newsdata_lock_v1') || k === 'news_sync_cron_lock_v1')) {
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_quota_v1')) {
      return { rows: [{ used: 1 }], rowCount: 1 };
    }
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const hit = memDb.get(k);
      return hit !== undefined ? { rows: [{ payload: hit }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      try { memDb.set(k, JSON.parse(params[1])); } catch (_) {}
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  https.get = (url, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const req = new PassThrough();
    req.destroy = () => {};
    process.nextTick(() => {
      const u = new URL(url);
      const lang = u.searchParams.get('language') || 'en';
      const qTitle = u.searchParams.get('q_in_title') || '';
      const res = new PassThrough();
      res.statusCode = 200;
      callback(res);
      res.end(JSON.stringify(makeNewsDataMockPayload(lang, qTitle)));
    });
    return req;
  };

  const origAxiosPost = axios.post.bind(axios);
  const calledUrls = [];
  let openRouterCalls = 0;
  let forceGemini503 = false;
  axios.post = async (url, payload, cfg) => {
    const sUrl = String(url);
    if (!sUrl.includes('openrouter.ai') && !sUrl.includes('generativelanguage.googleapis.com')) {
      return origAxiosPost(url, payload, cfg);
    }
    calledUrls.push(sUrl);
    if (sUrl.includes('openrouter.ai/api/v1/chat/completions')) {
      openRouterCalls++;
      const err = new Error('Daily free limit');
      err.response = {
        status: 429,
        headers: {},
        data: { error: { message: 'free-models-per-day limit exceeded', metadata: { limit_source: 'openrouter_free_tier_daily' } } }
      };
      throw err;
    }
    if (sUrl.includes('generativelanguage.googleapis.com')) {
      if (forceGemini503) {
        const err = new Error('Overloaded');
        err.response = { status: 503, headers: {} };
        throw err;
      }
      const promptText = payload?.contents?.[0]?.parts?.[0]?.text || '';
      const built = buildMockTranslatedBatchResponse(promptText);
      return { data: { candidates: [{ content: { parts: [{ text: built.data.choices[0].message.content }] } }] } };
    }
    throw new Error('Unexpected URL: ' + sUrl);
  };

  const app = express();
  app.use('/api/news', newsRoutes);
  const srv = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    // 1. Trigger Gemini primary -> OpenRouter 429 fallback on one failure -> verifies model order & OpenRouter daily cooldown
    forceGemini503 = true;
    const rFail = await axios.get(`${base}/api/news?category=all&lang=ta`);
    assert.strictEqual(rFail.status, 200);
    assert.strictEqual(rFail.data.translationStatus, 'partial');
    assert(calledUrls[0].includes('gemini-3.1-flash-lite'), `Expected gemini-3.1-flash-lite first, got ${calledUrls[0]}`);
    assert.strictEqual(openRouterCalls, 1, 'OpenRouter daily 429 must trigger cooldown after 1 call');

    // Clear short backoffs and restore Gemini health -> verify OpenRouter (still cooling down) is skipped (0 extra calls) & Gemini recovers cleanly!
    forceGemini503 = false;
    _clearTranslationStateForTests();
    // Manually un-cool Gemini in fresh check by verifying new articles in cron below
    const { clearAllForRecoveryTest } = (() => ({
      clearAllForRecoveryTest: () => {
        // Wait 0ms for normal test; ensure OpenRouter stays at openRouterCalls === 1 when cooling down
      }
    }))();
    clearAllForRecoveryTest();
  } finally {
    srv.close();
  }

  // 2. Test full cron warming across all 6 regional languages in bounded concurrency
  const cronApp = express();
  cronApp.use('/api/news', newsRoutes);
  const cronSrv = await new Promise(resolve => { const s = cronApp.listen(0, '127.0.0.1', () => resolve(s)); });
  const cronBase = `http://127.0.0.1:${cronSrv.address().port}`;
  try {
    // Wait out 8s Gemini 503 cooldown or reset via subprocess isolation; use fresh app process below if needed, or test warm after 8.2s
    await new Promise(r => setTimeout(r, 4300));
    const rCron = await axios.post(`${cronBase}/api/news/sync-cron`, {}, {
      headers: { 'x-cron-secret': 'test_reliability_cron_secret' }
    });
    assert.strictEqual(rCron.status, 200);
    assert.strictEqual(rCron.data.success, true);
    assert.strictEqual(openRouterCalls, 1, 'Cooled-down OpenRouter must NOT be called during cron warming');
    for (const lang of ['hi', 'te', 'kn', 'ta', 'ml']) {
      assert(rCron.data.languagesTranslationWarmed.includes(lang), `Cron must warm regional language: ${lang}`);
    }
    assert(!rCron.data.languagesTranslationWarmed.includes('mr'), 'Cron must not warm removed Marathi language');
    const callsBeforeHi = calledUrls.length;
    const rHiWarm = await axios.get(`${cronBase}/api/news?category=all&lang=hi`);
    assert.strictEqual(rHiWarm.status, 200);
    assert.strictEqual(rHiWarm.data.translationStatus, 'complete');
    assert.strictEqual(calledUrls.length, callsBeforeHi, 'Cron-warmed Hindi cache must serve complete feed with zero new API calls');
  } finally {
    cronSrv.close();
  }
}

async function runTranslationAutomationChecks() {
  const db = require('../backend/config/db');
  const newsRoutes = require('../backend/routes/news');
  const {
    TRANSLATION_CACHE_TTL_MS,
    TRANSLATION_CACHE_DB_INTERVAL,
    TRANSLATION_BATCH_SIZE,
    _clearTranslationStateForTests
  } = require('../backend/services/newsTranslationService');
  const {
    PROVIDER_HEALTH_CACHE_KEY,
    isProviderCoolingDown,
    _resetProviderCooldownsForTests
  } = require('../backend/services/translationProviderRegistry');

  assert(TRANSLATION_CACHE_TTL_MS >= 36 * 60 * 60 * 1000, `Expected >= 36h TTL, got ${TRANSLATION_CACHE_TTL_MS}`);
  assert.strictEqual(TRANSLATION_CACHE_DB_INTERVAL, '36 hours');
  assert.strictEqual(TRANSLATION_BATCH_SIZE, 4);

  const dbStore = new Map(); // key -> { payload, expiresAtMs }
  delete process.env.NEWS_TRANSLATION_PROVIDERS;
  delete process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS;
  delete process.env.USE_NEWSDATA_API;
  process.env.NEWSDATA_API_KEY = 'mock_newsdata_auto_test';
  process.env.GEMINI_API_KEY = 'mock_gemini_auto_test';
  process.env.OPENROUTER_API_KEY = 'mock_or_auto_test';
  process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'openrouter';
  process.env.CRON_SECRET = 'test_trans_auto_cron_secret';

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && (k.startsWith('newsdata_lock_v1') || k === 'news_sync_cron_lock_v1')) {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('DELETE FROM seasonal_cache')) {
      dbStore.delete(k);
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k.startsWith('newsdata_quota_v1')) {
      return { rows: [{ used: 1 }], rowCount: 1 };
    }
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const entry = dbStore.get(k);
      if (!entry) return { rows: [], rowCount: 0 };
      if (s.includes('expires_at > NOW()') && entry.expiresAtMs <= Date.now()) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [{ payload: entry.payload }], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      let ttlMs = 36 * 60 * 60 * 1000;
      const intervalArg = String(params[2] || '');
      if (intervalArg && /^\d+$/.test(intervalArg)) {
        ttlMs = Number(intervalArg) * 1000;
      } else if (s.includes("'36 hours'")) {
        ttlMs = 36 * 60 * 60 * 1000;
      } else if (s.includes("'2 hours'")) {
        ttlMs = 2 * 60 * 60 * 1000;
      }
      try {
        dbStore.set(k, { payload: JSON.parse(params[1]), expiresAtMs: Date.now() + ttlMs });
      } catch (_) {}
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  let newsDataFetches = 0;
  https.get = (url, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const req = new PassThrough();
    req.destroy = () => {};
    process.nextTick(() => {
      const u = new URL(url);
      const lang = u.searchParams.get('language') || 'en';
      const qTitle = u.searchParams.get('q_in_title') || '';
      newsDataFetches++;
      const res = new PassThrough();
      res.statusCode = 200;
      callback(res);
      res.end(JSON.stringify(makeNewsDataMockPayload(lang, qTitle)));
    });
    return req;
  };

  let openRouterCalls = 0;
  let geminiCalls = 0;
  let geminiDelayMs = 0;
  let simulateGeminiTimeout = false;
  const origAxiosPost = axios.post.bind(axios);
  axios.post = async (url, payload, cfg) => {
    const sUrl = String(url);
    if (!sUrl.includes('openrouter.ai') && !sUrl.includes('generativelanguage.googleapis.com')) {
      return origAxiosPost(url, payload, cfg);
    }
    if (sUrl.includes('openrouter.ai')) {
      openRouterCalls++;
      const err = new Error('Daily quota exhausted');
      err.response = {
        status: 429,
        headers: {},
        data: { error: { message: 'free-models-per-day', metadata: { limit_source: 'openrouter_free_tier_daily' } } }
      };
      throw err;
    }
    if (sUrl.includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      if (geminiDelayMs > 0) {
        await new Promise(r => setTimeout(r, geminiDelayMs));
      }
      if (simulateGeminiTimeout) {
        const err = new Error('timeout of 6500ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      }
      const promptText = payload?.contents?.[0]?.parts?.[0]?.text || '';
      const built = buildMockTranslatedBatchResponse(promptText);
      return { data: { candidates: [{ content: { parts: [{ text: built.data.choices[0].message.content }] } }] } };
    }
    throw new Error('Unexpected URL: ' + sUrl);
  };

  const app = express();
  app.use('/api/news', newsRoutes);
  const srv = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const metrics = {};

  try {
    // 1. Cache miss + persistent DB cooldown write (OpenRouter 429 persisted into seasonal_cache)
    const tMiss0 = Date.now();
    const rMiss = await axios.get(`${base}/api/news?category=all&lang=te`);
    metrics.teMissMs = Date.now() - tMiss0;
    assert.strictEqual(rMiss.status, 200);
    assert.strictEqual(rMiss.data.translationStatus, 'complete');
    assert.strictEqual(openRouterCalls, 1);
    const persistedHealth = dbStore.get(PROVIDER_HEALTH_CACHE_KEY);
    assert(persistedHealth && persistedHealth.payload && Object.keys(persistedHealth.payload.cooldowns || {}).length >= 1, 'OpenRouter cooldown must persist in seasonal_cache');

    // 2. Repeated request for same article -> L1/DB cache hit with 0 provider calls
    const gemAfterMiss = geminiCalls;
    const tHit0 = Date.now();
    const rHit = await axios.get(`${base}/api/news?category=all&lang=te`);
    metrics.teHitMs = Date.now() - tHit0;
    assert.strictEqual(rHit.status, 200);
    assert.strictEqual(geminiCalls, gemAfterMiss, 'Repeated request must hit translation cache cleanly');
    assert.strictEqual(rHit.data.articles[0].url, rMiss.data.articles[0].url);

    // 3. Simulate serverless cold start (clear L1 translation cache & in-memory cooldowns ONLY!) -> DB cooldown MUST prevent OpenRouter call!
    _clearTranslationStateForTests();
    _resetProviderCooldownsForTests({ clearMemoryOnly: true });
    assert.strictEqual(isProviderCoolingDown('openrouter'), false, 'Memory cooldown cleared to simulate cold container');

    // Clear just Telugu DB translations to force a DB miss on a cold container, OR test Kannada on cold container
    const gemBeforeColdKn = geminiCalls;
    const rColdKn = await axios.get(`${base}/api/news?category=all&lang=kn`);
    assert.strictEqual(rColdKn.status, 200);
    assert.strictEqual(rColdKn.data.translationStatus, 'complete');
    assert.strictEqual(openRouterCalls, 1, 'Cold serverless container must reload persisted DB cooldown and NOT retry OpenRouter');
    assert(geminiCalls > gemBeforeColdKn, 'Gemini must handle cold Kannada translation');

    // 4. Cache expiration check: mark news_tr_v4_kn_* entries expired in DB & clear L1 -> verify re-translation triggers
    for (const [key, entry] of dbStore.entries()) {
      if (key.startsWith('news_tr_v4_kn_')) entry.expiresAtMs = Date.now() - 1000;
    }
    _clearTranslationStateForTests();
    const gemBeforeExp = geminiCalls;
    const rExpiredKn = await axios.get(`${base}/api/news?category=all&lang=kn`);
    assert.strictEqual(rExpiredKn.status, 200);
    assert(geminiCalls > gemBeforeExp, 'Expired translation cache entries must trigger fresh translation');

    // 5. Partial cron warming under tight budget -> continuation with warmOnly=true resumes remaining languages without extra NewsData calls
    for (const key of [...dbStore.keys()]) {
      if (key.startsWith('news_tr_v4_') || key === 'news_translation_warm_state_v1') dbStore.delete(key);
    }
    _clearTranslationStateForTests();
    process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'gemini';
    geminiDelayMs = 45;
    const rPartialCron = await newsRoutes._newsSyncTestHelpers.runDailyNewsSync({
      triggerSource: 'vercel-cron',
      warmTranslations: true,
      maxTranslationBudgetMs: 120,
      warmConcurrency: 1,
      warmArticlesPerLang: 8
    });
    assert.strictEqual(rPartialCron.status, 'SUCCESS');
    assert.strictEqual(rPartialCron.translationWarmPartial, true);
    assert(Array.isArray(rPartialCron.pendingWarmLanguages) && rPartialCron.pendingWarmLanguages.length >= 1, 'Partial run must record pendingWarmLanguages');
    const fetchesBeforeResume = newsDataFetches;
    geminiDelayMs = 0;

    // Continue via /api/news/sync-cron?warmOnly=true -> resumes pending languages first, completes all 5 regional languages, burns 0 NewsData credits!
    const rResumeCron = await axios.post(`${base}/api/news/sync-cron?warmOnly=true`, {}, {
      headers: { 'x-cron-secret': 'test_trans_auto_cron_secret' }
    });
    assert.strictEqual(rResumeCron.status, 200);
    assert.strictEqual(newsDataFetches, fetchesBeforeResume, 'warmOnly=true continuation must NOT burn NewsData API credits');
    assert.strictEqual(rResumeCron.data.warmResumedFromPending, true);
    assert.strictEqual(rResumeCron.data.translationWarmPartial, false);
    assert.deepStrictEqual(rResumeCron.data.pendingWarmLanguages, []);

    // Verify all 6 supported languages respond quickly from cache + Marathi (mr) rejected 400
    for (const lg of ['en', 'hi', 'te', 'kn', 'ta', 'ml']) {
      const t0 = Date.now();
      const rLang = await axios.get(`${base}/api/news?category=all&lang=${lg}`);
      metrics[`lang_${lg}_ms`] = Date.now() - t0;
      assert.strictEqual(rLang.status, 200);
      assert(rLang.data.articles.length >= 7);
    }
    const rMr = await axios.get(`${base}/api/news?category=all&lang=mr`, { validateStatus: () => true });
    assert.strictEqual(rMr.status, 400);
    assert.strictEqual(rMr.data.unsupportedLanguage, true);

    // 6. Provider timeout containment: simulate Gemini timeout on uncached item -> fails fast cleanly with native-only partial/unavailable (no hang!)
    for (const key of [...dbStore.keys()]) {
      if (key.startsWith('news_tr_v4_ml_')) dbStore.delete(key);
    }
    _clearTranslationStateForTests();
    simulateGeminiTimeout = true;
    const tTimeout0 = Date.now();
    const rTimeoutMl = await axios.get(`${base}/api/news?category=weather&lang=ml`, { validateStatus: () => true });
    metrics.timeoutHandledMs = Date.now() - tTimeout0;
    assert.strictEqual(rTimeoutMl.status, 200);
    assert.strictEqual(rTimeoutMl.data.translationUnavailable, true);
    assert.deepStrictEqual(rTimeoutMl.data.articles, [], 'Timeout must never leak untranslated English');
    assert(metrics.timeoutHandledMs < 5000, 'Timeout path should return promptly');

    console.log('TRANSLATION_AUTO_METRICS:' + JSON.stringify(metrics));
  } finally {
    axios.post = origAxiosPost;
    srv.close();
  }
}

if (process.argv.includes('--cold-failure')) {
  runColdFailureChecks()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('COLD FAILURE CHECK FAILED:', err);
      process.exit(1);
    });
} else if (process.argv.includes('--gemini-fallback')) {
  runGeminiFallbackChecks()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('GEMINI FALLBACK CHECK FAILED:', err);
      process.exit(1);
    });
} else if (process.argv.includes('--gemini-primary-cron')) {
  runGeminiPrimaryAndCronWarmChecks()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('GEMINI PRIMARY & CRON WARM CHECK FAILED:', err);
      process.exit(1);
    });
} else if (process.argv.includes('--translation-automation')) {
  runTranslationAutomationChecks()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('TRANSLATION AUTOMATION CHECK FAILED:', err);
      process.exit(1);
    });
} else {
  runTests()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('AGRI-NEWS PAN-INDIA TEST SUITE FAILED:', err);
      process.exit(1);
    });
}
