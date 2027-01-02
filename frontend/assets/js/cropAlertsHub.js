(function (window, document) {
    'use strict';

    const ALL_SUPPORTED_CROPS = [
        { key: 'rice', icon: '/assets/icons/wheat.png' },
        { key: 'wheat', icon: '/assets/icons/wheat.png' },
        { key: 'tomato', icon: '/assets/icons/seedling.png' },
        { key: 'potato', icon: '/assets/icons/seedling.png' },
        { key: 'onion', icon: '/assets/icons/seedling.png' },
        { key: 'cotton', icon: '/assets/icons/leaf.png' },
        { key: 'sugarcane', icon: '/assets/icons/seedling.png' },
        { key: 'chilli', icon: '/assets/icons/leaf.png' },
        { key: 'ragi', icon: '/assets/icons/wheat.png' },
        { key: 'groundnut', icon: '/assets/icons/seedling.png' },
        { key: 'maize', icon: '/assets/icons/wheat.png' },
        { key: 'mustard', icon: '/assets/icons/leaf.png' },
        { key: 'soybean', icon: '/assets/icons/seedling.png' },
        { key: 'banana', icon: '/assets/icons/leaf.png' },
        { key: 'sunflower', icon: '/assets/icons/seedling.png' },
        { key: 'coconut', icon: '/assets/icons/leaf.png' },
        { key: 'turmeric', icon: '/assets/icons/seedling.png' },
        { key: 'pepper', icon: '/assets/icons/leaf.png' },
        { key: 'arecanut', icon: '/assets/icons/leaf.png' },
        { key: 'pomegranate', icon: '/assets/icons/seedling.png' }
    ];

    const CROP_NAMES = {
        en: {
            rice: 'Rice (Paddy)', wheat: 'Wheat', tomato: 'Tomato', potato: 'Potato', onion: 'Onion',
            cotton: 'Cotton', sugarcane: 'Sugarcane', chilli: 'Chilli', ragi: 'Ragi', groundnut: 'Groundnut',
            maize: 'Maize', mustard: 'Mustard', soybean: 'Soybean', banana: 'Banana',
            sunflower: 'Sunflower', coconut: 'Coconut', turmeric: 'Turmeric', pepper: 'Black Pepper', arecanut: 'Arecanut', pomegranate: 'Pomegranate'
        },
        te: {
            rice: 'వరి (ధాన్యం)', wheat: 'గోధుమ', tomato: 'టమోటా', potato: 'బంగాళాదుంప', onion: 'ఉల్లిపాయ',
            cotton: 'పత్తి', sugarcane: 'చెరకు', chilli: 'మిర్చి', ragi: 'రాగి', groundnut: 'వేరుశెనగ',
            maize: 'మొక్కజొన్న', mustard: 'ఆవాలు', soybean: 'సోయాబీన్', banana: 'అరటి',
            sunflower: 'పొద్దుతిరుగుడు', coconut: 'కొబ్బరి', turmeric: 'పసుపు', pepper: 'మిరియాలు', arecanut: 'పోక (వక్క)', pomegranate: 'దానిమ్మ'
        },
        kn: {
            rice: 'ಭತ್ತ', wheat: 'ಗೋಧಿ', tomato: 'ಟೊಮೆಟೊ', potato: 'ಆಲೂಗಡ್ಡೆ', onion: 'ಈರುಳ್ಳಿ',
            cotton: 'ಹತ್ತಿ', sugarcane: 'ಕಬ್ಬು', chilli: 'ಮೆಣಸಿನಕಾಯಿ', ragi: 'ರಾಗಿ', groundnut: 'ಶೇಂಗಾ',
            maize: 'ಮೆಕ್ಕೆಜೋಳ', mustard: 'ಸಾಸಿವೆ', soybean: 'ಸೋಯಾಬೀನ್', banana: 'ಬಾಳೆ',
            sunflower: 'ಸೂರ್ಯಕಾಂತಿ', coconut: 'ತೆಂಗು', turmeric: 'ಅರಿಶಿನ', pepper: 'ಕಾಳುಮೆಣಸು', arecanut: 'ಅಡಿಕೆ', pomegranate: 'ದಾಳಿಂಬೆ'
        },
        hi: {
            rice: 'धान (चावल)', wheat: 'गेहूँ', tomato: 'टमाटर', potato: 'आलू', onion: 'प्याज',
            cotton: 'कपास', sugarcane: 'गन्ना', chilli: 'मिर्च', ragi: 'रागी', groundnut: 'मूंगफली',
            maize: 'मक्का', mustard: 'सरसों', soybean: 'सोयाबीन', banana: 'केला',
            sunflower: 'सूरजमुखी', coconut: 'नारियल', turmeric: 'हल्दी', pepper: 'काली मिर्च', arecanut: 'सुपारी', pomegranate: 'अनार'
        },
        ta: {
            rice: 'நெல்', wheat: 'கோதுமை', tomato: 'தக்காளி', potato: 'உருளைக்கிழங்கு', onion: 'வெங்காயம்',
            cotton: 'பருத்தி', sugarcane: 'கரும்பு', chilli: 'மிளகாய்', ragi: 'கேழ்வரகு', groundnut: 'நிலக்கடலை',
            maize: 'மக்காச்சோளம்', mustard: 'கடுகு', soybean: 'சோயாபீன்', banana: 'வாழை',
            sunflower: 'சூரியகாந்தி', coconut: 'தேங்காய்', turmeric: 'மஞ்சள்', pepper: 'மிளகு', arecanut: 'பாக்கு', pomegranate: 'மாதுளை'
        },
        ml: {
            rice: 'നെല്ല്', wheat: 'ഗോതമ്പ്', tomato: 'തക്കാളി', potato: 'ഉരുളക്കിഴങ്ങ്', onion: 'സവാള',
            cotton: 'പരുത്തി', sugarcane: 'കരിമ്പ്', chilli: 'മുളക്', ragi: 'റാഗി', groundnut: 'നിലക്കടല',
            maize: 'ചോളം', mustard: 'കടുക്', soybean: 'സോയാബീൻ', banana: 'വാഴ',
            sunflower: 'സൂര്യകാന്തി', coconut: 'തേങ്ങ', turmeric: 'മഞ്ഞൾ', pepper: 'കുരുമുളക്', arecanut: 'അടയ്ക്ക', pomegranate: 'മാതളനാരങ്ങ'
        }
    };

    const UI_COPY = {
        en: {
            pinnedTag: 'My Crop', allClear: 'All Clear', noRiskDesc: 'No immediate weather threats detected for {crop} at your location.',
            listen: 'Listen Alerts', stop: 'Stop', share: 'Share', copied: 'Copied', sendNow: 'Send Alert Now',
            sprayTitle: '48h Spray Window', sprayGood: 'Safe window: {window} (low wind & dry)', sprayAvoid: 'Avoid spraying — high wind or rain expected',
            irrigTitle: 'Irrigation Advice', irrigDefer: 'Defer irrigation — rain likely within 24h', irrigMorning: 'Safe to irrigate in early morning or evening',
            riskTitle: 'Crop Protection Status', riskHigh: 'HIGH RISK ({count})', riskMod: 'CAUTION ({count})', riskLow: 'LOW RISK ({count})', riskSafe: 'ALL CLEAR',
            timelineTitle: '5-Day Field Outlook', timelineSub: 'Daily summary so you can plan spraying, irrigation & harvest at a glance',
            today: 'Today', tomorrow: 'Tomorrow', safeDay: 'Safe', cautionDay: 'Caution', highDay: 'High Risk',
            guarding: 'AlertGuard Active:', rainOnTag: 'Rain Alerts On', notConfigured: 'AlertGuard thresholds not saved yet', customCrop: 'Custom Thresholds',
            editRules: 'Edit Rules', channelsTitle: 'Alert Delivery Channels', pushChan: 'Push Alert', smsChan: 'SMS Alert', voiceChan: 'Voice Call',
            testBtn: 'Send Test Alert', testing: 'Sending Test Alert...', historyTitle: 'Recent Triggered & Test Alerts',
            historyEmpty: 'No recent weather or crop alerts recorded in the last 5 days.',
            testSaved: 'Test alert queued & saved for {crop} ({city}).',
            testChecked: 'AlertGuard check dispatched.',
            testLogged: 'Test alert logged in Alert History.',
            sources: { SYSTEM: 'System', ADVISORY: 'Advisory', AGRI_INTEL: 'Crop Intel', ALERT_GUARD: 'AlertGuard', FARMER_CHECK: 'Farm Check', USER_TEST: 'Test Alert', MANDI_MARKET: 'Mandi', SUBSIDIES_LIFECYCLE: 'Subsidy' },
            priorities: { HIGH: 'HIGH', MEDIUM: 'MEDIUM', LOW: 'LOW' }
        },
        te: {
            pinnedTag: 'నా పంట', allClear: 'అంతా సురక్షితం', noRiskDesc: 'మీ ప్రాంతంలో {crop} పంటకు ప్రస్తుత వాతావరణ ముప్పు లేదు.',
            listen: 'అలర్ట్ వినండి', stop: 'ఆపు', share: 'షేర్', copied: 'కాపీ అయింది', sendNow: 'వెంటనే అలర్ట్ పంపు',
            sprayTitle: '48గం స్ప్రే సమయం', sprayGood: 'అనుకూలం: {window} (తక్కువ గాలి)', sprayAvoid: 'స్ప్రే వద్దు — గాలి లేదా వర్షం సూచన',
            irrigTitle: 'నీటి పారుదల సలహా', irrigDefer: 'నీరు వాయిదా వేయండి — 24గం లో వర్షం', irrigMorning: 'ఉదయం లేదా సాయంత్రం నీరు పెట్టవచ్చు',
            riskTitle: 'పంట రక్షణ స్థితి', riskHigh: 'అధిక ప్రమాదం ({count})', riskMod: 'జాగ్రత్త ({count})', riskLow: 'స్వల్ప ప్రమాదం ({count})', riskSafe: 'సురక్షితం',
            timelineTitle: '5-రోజుల క్షేత్ర సూచన', timelineSub: 'స్ప్రే, నీటి పారుదల మరియు కోత ప్రణాళికకు రోజువారీ సారాంశం',
            today: 'ఈరోజు', tomorrow: 'రేపు', safeDay: 'సురక్షితం', cautionDay: 'జాగ్రత్త', highDay: 'అధిక రిస్క్',
            guarding: 'అలర్ట్‌గార్డ్ యాక్టివ్:', rainOnTag: 'వర్షపు అలర్ట్ ఆన్', notConfigured: 'అలర్ట్‌గార్డ్ పరిమితులు ఇంకా సేవ్ కాలేదు', customCrop: 'కస్టమ్ నియమాలు',
            editRules: 'మార్చండి', channelsTitle: 'అలర్ట్ పంపే మార్గాలు', pushChan: 'పుష్ నోటిఫికేషన్', smsChan: 'SMS అలర్ట్', voiceChan: 'వాయిస్ కాల్',
            testBtn: 'టెస్ట్ అలర్ట్ పంపండి', testing: 'టెస్ట్ అలర్ట్ పంపుతోంది...', historyTitle: 'ఇటీవలి అలర్ట్ చరిత్ర',
            historyEmpty: 'గత 5 రోజులలో పంట లేదా వాతావరణ అలర్ట్‌లు లేవు.',
            testSaved: '{crop} ({city}) కోసం టెస్ట్ అలర్ట్ సేవ్ చేయబడింది.',
            testChecked: 'అలర్ట్‌గార్డ్ తనిఖీ పంపబడింది.',
            testLogged: 'అలర్ట్ చరిత్రలో టెస్ట్ అలర్ట్ నమోదైంది.',
            sources: { SYSTEM: 'సిస్టమ్', ADVISORY: 'సలహా', AGRI_INTEL: 'పంట నిఘా', ALERT_GUARD: 'అలర్ట్‌గార్డ్', FARMER_CHECK: 'పొలం తనిఖీ', USER_TEST: 'టెస్ట్ అలర్ట్', MANDI_MARKET: 'మండీ', SUBSIDIES_LIFECYCLE: 'సబ్సిడీ' },
            priorities: { HIGH: 'అధికం', MEDIUM: 'మధ్యస్థం', LOW: 'తక్కువ' }
        },
        kn: {
            pinnedTag: 'ನನ್ನ ಬೆಳೆ', allClear: 'ಎಲ್ಲವೂ ಸುರಕ್ಷಿತ', noRiskDesc: 'ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {crop} ಬೆಳೆಗೆ ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಅಪಾಯವಿಲ್ಲ.',
            listen: 'ಅಲರ್ಟ್ ಕೇಳಿ', stop: 'ನಿಲ್ಲಿಸಿ', share: 'ಹಂಚಿ', copied: 'ಕಾಪಿ ಆಯಿತು', sendNow: 'ಈಗಲೇ ಅಲರ್ಟ್ ಕಳುಹಿಸಿ',
            sprayTitle: '48ಗಂ ಸಿಂಪಡಣೆ ಸಮಯ', sprayGood: 'ಸುರಕ್ಷಿತ: {window} (ಕಡಿಮೆ ಗಾಳಿ)', sprayAvoid: 'ಸಿಂಪಡಣೆ ಬೇಡ — ಮಳೆ ಅಥವಾ ಗಾಳಿ ಸಾಧ್ಯತೆ',
            irrigTitle: 'ನೀರಾವರಿ ಸಲಹೆ', irrigDefer: 'ನೀರಾವರಿ ಮುಂದೂಡಿ — 24ಗಂ ಒಳಗೆ ಮಳೆ ಸಾಧ್ಯತೆ', irrigMorning: 'ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ನೀರು ಹಾಯಿಸಿ',
            riskTitle: 'ಬೆಳೆ ರಕ್ಷಣಾ ಸ್ಥಿತಿ', riskHigh: 'ಹೆಚ್ಚು ಅಪಾಯ ({count})', riskMod: 'ಎಚ್ಚರಿಕೆ ({count})', riskLow: 'ಕಡಿಮೆ ಅಪಾಯ ({count})', riskSafe: 'ಸುರಕ್ಷಿತ',
            timelineTitle: '5-ದಿನಗಳ ಹೊಲದ ಮುನ್ಸೂಚನೆ', timelineSub: 'ಸಿಂಪಡಣೆ, ನೀರಾವರಿ ಮತ್ತು ಕೊಯ್ಲು ಯೋಜನೆಗೆ ದೈನಂದಿನ ಸಾರಾಂಶ',
            today: 'ಇಂದು', tomorrow: 'ನಾಳೆ', safeDay: 'ಸುರಕ್ಷಿತ', cautionDay: 'ಎಚ್ಚರಿಕೆ', highDay: 'ಹೆಚ್ಚು ಅಪಾಯ',
            guarding: 'ಅಲರ್ಟ್‌ಗಾರ್ಡ್ ಸಕ್ರಿಯ:', rainOnTag: 'ಮಳೆ ಎಚ್ಚರಿಕೆ ಆನ್', notConfigured: 'ಅಲರ್ಟ್‌ಗಾರ್ಡ್ ಮಿತಿಗಳನ್ನು ಇನ್ನೂ ಉಳಿಸಿಲ್ಲ', customCrop: 'ಕಸ್ಟಮ್ ನಿಯಮಗಳು',
            editRules: 'ಬದಲಿಸಿ', channelsTitle: 'ಅಲರ್ಟ್ ಚಾನೆಲ್‌ಗಳು', pushChan: 'ಪುಶ್ ಅಲರ್ಟ್', smsChan: 'SMS ಅಲರ್ಟ್', voiceChan: 'ಧ್ವನಿ ಕರೆ',
            testBtn: 'ಪರೀಕ್ಷಾ ಅಲರ್ಟ್ ಕಳುಹಿಸಿ', testing: 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...', historyTitle: 'ಇತ್ತೀಚಿನ ಅಲರ್ಟ್ ಇತಿಹಾಸ',
            historyEmpty: 'ಕಳೆದ 5 ದಿನಗಳಲ್ಲಿ ಯಾವುದೇ ಹವಾಮಾನ ಅಲರ್ಟ್ ದಾಖಲಾಗಿಲ್ಲ.',
            testSaved: '{crop} ({city}) ಗಾಗಿ ಪರೀಕ್ಷಾ ಅಲರ್ಟ್ ಉಳಿಸಲಾಗಿದೆ.',
            testChecked: 'ಅಲರ್ಟ್‌ಗಾರ್ಡ್ ಪರಿಶೀಲನೆ ಕಳುಹಿಸಲಾಗಿದೆ.',
            testLogged: 'ಅಲರ್ಟ್ ಇತಿಹಾಸದಲ್ಲಿ ಪರೀಕ್ಷಾ ಅಲರ್ಟ್ ದಾಖಲಾಗಿದೆ.',
            sources: { SYSTEM: 'ಸಿಸ್ಟಮ್', ADVISORY: 'ಸಲಹೆ', AGRI_INTEL: 'ಬೆಳೆ ಮಾಹಿತಿ', ALERT_GUARD: 'ಅಲರ್ಟ್‌ಗಾರ್ಡ್', FARMER_CHECK: 'ಹೊಲ ಪರಿಶೀಲನೆ', USER_TEST: 'ಪರೀಕ್ಷಾ ಅಲರ್ಟ್', MANDI_MARKET: 'ಮಂಡಿ', SUBSIDIES_LIFECYCLE: 'ಸಬ್ಸಿಡಿ' },
            priorities: { HIGH: 'ಹೆಚ್ಚು', MEDIUM: 'ಮಧ್ಯಮ', LOW: 'ಕಡಿಮೆ' }
        },
        hi: {
            pinnedTag: 'मेरी फसल', allClear: 'सब सुरक्षित', noRiskDesc: 'आपके क्षेत्र में {crop} फसल के लिए अभी कोई मौसम खतरा नहीं है।',
            listen: 'अलर्ट सुनें', stop: 'रोकें', share: 'शेयर करें', copied: 'कॉपी हुआ', sendNow: 'अभी अलर्ट भेजें',
            sprayTitle: '48 घंटे छिड़काव समय', sprayGood: 'सुरक्षित समय: {window} (धीमी हवा)', sprayAvoid: 'छिड़काव टालें — तेज़ हवा या बारिश की संभावना',
            irrigTitle: 'सिंचाई सलाह', irrigDefer: 'सिंचाई रोकें — अगले 24 घंटे में बारिश संभावित', irrigMorning: 'सुबह जल्दी या शाम को सिंचाई करें',
            riskTitle: 'फसल सुरक्षा स्थिति', riskHigh: 'उच्च जोखिम ({count})', riskMod: 'सावधानी ({count})', riskLow: 'कम जोखिम ({count})', riskSafe: 'सुरक्षित',
            timelineTitle: '5-दिन मौसम सारांश', timelineSub: 'छिड़काव, सिंचाई और कटाई की योजना के लिए दैनिक जोखिम स्तर',
            today: 'आज', tomorrow: 'कल', safeDay: 'सुरक्षित', cautionDay: 'सावधानी', highDay: 'उच्च जोखिम',
            guarding: 'अलर्टगार्ड सक्रिय:', rainOnTag: 'बारिश अलर्ट चालू', notConfigured: 'अलर्टगार्ड सीमा अभी सेव नहीं है', customCrop: 'कस्टम नियम',
            editRules: 'बदलें', channelsTitle: 'अलर्ट भेजने के माध्यम', pushChan: 'पुश अलर्ट', smsChan: 'SMS अलर्ट', voiceChan: 'वॉइस कॉल',
            testBtn: 'टेस्ट अलर्ट भेजें', testing: 'भेजा जा रहा है...', historyTitle: 'हाल के अलर्ट इतिहास',
            historyEmpty: 'पिछले 5 दिनों में कोई फसल या मौसम अलर्ट नहीं मिला।',
            testSaved: '{crop} ({city}) के लिए टेस्ट अलर्ट सहेजा गया।',
            testChecked: 'अलर्टगार्ड जांच भेजी गई।',
            testLogged: 'अलर्ट इतिहास में टेस्ट अलर्ट दर्ज किया गया।',
            sources: { SYSTEM: 'सिस्टम', ADVISORY: 'सलाह', AGRI_INTEL: 'फसल जांच', ALERT_GUARD: 'अलर्टगार्ड', FARMER_CHECK: 'खेत जांच', USER_TEST: 'टेस्ट अलर्ट', MANDI_MARKET: 'मंडी', SUBSIDIES_LIFECYCLE: 'सब्सिडी' },
            priorities: { HIGH: 'उच्च', MEDIUM: 'मध्यम', LOW: 'कम' }
        },
        ta: {
            pinnedTag: 'என் பயிர்', allClear: 'பாதுகாப்பானது', noRiskDesc: 'உங்கள் பகுதியில் {crop} பயிருக்கு தற்போது வானிலை அபாயம் இல்லை.',
            listen: 'எச்சரிக்கை கேட்க', stop: 'நிறுத்து', share: 'பகிர்', copied: 'நகலெடுக்கப்பட்டது', sendNow: 'உடனே எச்சரிக்கை அனுப்பு',
            sprayTitle: '48மணி தெளிப்பு நேரம்', sprayGood: 'சிறந்த நேரம்: {window}', sprayAvoid: 'தெளிக்க வேண்டாம் — காற்று/மழை வாய்ப்பு',
            irrigTitle: 'நீர்ப்பாசன ஆலோசனை', irrigDefer: 'நீர்ப்பாசனம் தள்ளிப்போடவும் — 24மணியில் மழை', irrigMorning: 'காலை அல்லது மாலை நீர்ப்பாசனம் செய்யலாம்',
            riskTitle: 'பயிர் பாதுகாப்பு நிலை', riskHigh: 'அதிக அபாயம் ({count})', riskMod: 'கவனம் ({count})', riskLow: 'குறைந்த அபாயம் ({count})', riskSafe: 'பாதுகாப்பு',
            timelineTitle: '5-நாள் வானிலை சுருக்கம்', timelineSub: 'மருந்து தெளிப்பு மற்றும் அறுவடை திட்டமிட தினசரி நிலை',
            today: 'இன்று', tomorrow: 'நாளை', safeDay: 'பாதுகாப்பு', cautionDay: 'கவனம்', highDay: 'அதிக அபாயம்',
            guarding: 'அலர்ட்கார்டு செயலில்:', rainOnTag: 'மழை எச்சரிக்கை ஆன்', notConfigured: 'வரம்புகள் இன்னும் சேமிக்கப்படவில்லை', customCrop: 'விருப்ப விதிகள்',
            editRules: 'திருத்து', channelsTitle: 'எச்சரிக்கை வழிகள்', pushChan: 'புஷ்', smsChan: 'SMS', voiceChan: 'குரல் அழைப்பு',
            testBtn: 'சோதனை எச்சரிக்கை அனுப்பு', testing: 'அனுப்புகிறது...', historyTitle: 'சமீபத்திய எச்சரிக்கைகள்',
            historyEmpty: 'கடந்த 5 நாட்களில் எச்சரிக்கைகள் இல்லை.',
            testSaved: '{crop} ({city}) க்கான சோதனை எச்சரிக்கை சேமிக்கப்பட்டது.',
            testChecked: 'அலர்ட்கார்டு சோதனை அனுப்பப்பட்டது.',
            testLogged: 'எச்சரிக்கை வரலாற்றில் சோதனை பதிவு செய்யப்பட்டது.',
            sources: { SYSTEM: 'கணினி', ADVISORY: 'ஆலோசனை', AGRI_INTEL: 'பயிர் தகவல்', ALERT_GUARD: 'அலர்ட்கார்டு', FARMER_CHECK: 'வயல் சோதனை', USER_TEST: 'சோதனை', MANDI_MARKET: 'சந்தை', SUBSIDIES_LIFECYCLE: 'மானியம்' },
            priorities: { HIGH: 'அதிகம்', MEDIUM: 'நடுத்தரம்', LOW: 'குறைவு' }
        },
        ml: {
            pinnedTag: 'എന്റെ വിള', allClear: 'സുരക്ഷിതം', noRiskDesc: 'നിങ്ങളുടെ പ്രദേശത്ത് {crop} വിളയ്ക്ക് നിലവിൽ കാലാവസ്ഥാ ഭീഷണിയില്ല.',
            listen: 'കേൾക്കുക', stop: 'നിർത്തുക', share: 'പങ്കിടുക', copied: 'പകർത്തി', sendNow: 'അലർട്ട് അയയ്ക്കുക',
            sprayTitle: '48മണി സ്പ്രേ സമയം', sprayGood: 'അനുയോജ്യം: {window}', sprayAvoid: 'സ്പ്രേ ഒഴിവാക്കുക — മഴയോ കാറ്റോ സാധ്യത',
            irrigTitle: 'ജലസേചന നിർദ്ദേശം', irrigDefer: 'നനയ്ക്കുന്നത് മാറ്റിവയ്ക്കുക — മഴ സാധ്യത', irrigMorning: 'രാവിലെയോ വൈകുന്നേരമോ നനയ്ക്കാം',
            riskTitle: 'വിള സംരക്ഷണ നില', riskHigh: 'ഉയർന്ന അപകടം ({count})', riskMod: 'ജാഗ്രത ({count})', riskLow: 'കുറഞ്ഞ അപകടം ({count})', riskSafe: 'സുരക്ഷിതം',
            timelineTitle: '5-ദിവസത്തെ അവലോകനം', timelineSub: 'കൃഷിപ്പണികൾ ആസൂത്രണം ചെയ്യാൻ ദൈനംദിന അപകട സൂചന',
            today: 'ഇന്ന്', tomorrow: 'നാളെ', safeDay: 'സുരക്ഷിതം', cautionDay: 'ജാഗ്രത', highDay: 'അപകടം',
            guarding: 'അലർട്ട്ഗാർഡ് സജീവം:', rainOnTag: 'മഴ അലർട്ട് ഓൺ', notConfigured: 'അലർട്ട് പരിധികൾ സേവ് ചെയ്തിട്ടില്ല', customCrop: 'കസ്റ്റം പരിധി',
            editRules: 'മാറ്റുക', channelsTitle: 'അലർട്ട് മാർഗ്ഗങ്ങൾ', pushChan: 'പുഷ്', smsChan: 'SMS', voiceChan: 'വോയ്സ് കോൾ',
            testBtn: 'ടെസ്റ്റ് അലർട്ട് അയയ്ക്കുക', testing: 'അയയ്ക്കുന്നു...', historyTitle: 'സമീപകാല അലർട്ടുകൾ',
            historyEmpty: 'കഴിഞ്ഞ 5 ദിവസത്തിനുള്ളിൽ അലർട്ടുകൾ ഒന്നും ഇല്ല.',
            testSaved: '{crop} ({city}) യ്ക്കുള്ള ടെസ്റ്റ് അലേർട്ട് സേവ് ചെയ്തു.',
            testChecked: 'അലേർട്ട്ഗാർഡ് പരിശോധന അയച്ചു.',
            testLogged: 'അലേർട്ട് ചരിത്രത്തിൽ ടെസ്റ്റ് അലേർട്ട് രേഖപ്പെടുത്തി.',
            sources: { SYSTEM: 'സിസ്റ്റം', ADVISORY: 'ഉപദേശം', AGRI_INTEL: 'വിള വിവരം', ALERT_GUARD: 'അലേർട്ട്ഗാർഡ്', FARMER_CHECK: 'കൃഷി പരിശോധന', USER_TEST: 'ടെസ്റ്റ്', MANDI_MARKET: 'വിപണി', SUBSIDIES_LIFECYCLE: 'സബ്സിഡി' },
            priorities: { HIGH: 'ഉയർന്നത്', MEDIUM: 'മിതമായത്', LOW: 'കുറഞ്ഞത്' }
        }
    };

    const CONDITION_TEMPLATES = {
        te: {
            heavy_rain: '{crop} పంటకు భారీ వర్ష సూచన ఉంది. పొలంలో నీరు నిల్వ ఉండకుండా డ్రైనేజీ కాలువలు శుభ్రం చేయండి.',
            humidity_high: '{crop} పంటపై అధిక తేమ వల్ల ఫంగస్ మరియు తెగుళ్ల ముప్పు పెరుగుతుంది. పొలాన్ని పరిశీలించి నివారణ చర్యలు తీసుకోండి.',
            temp_high: '{crop} పంటకు అధిక ఉష్ణోగ్రత ఒత్తిడి ఉంది. ఉదయం లేదా సాయంత్రం తక్కువ నీరు పెట్టండి.',
            temp_low: '{crop} పంటకు చలి గాలుల ప్రభావం ఉండవచ్చు. రాత్రి వేళల్లో రక్షణ చర్యలు తీసుకోండి.',
            wind_high: '{crop} పంటకు బలమైన గాలుల వల్ల పడిపోయే ముప్పు ఉంది. కర్రల ఆసరా ఇవ్వండి.',
            waterlogging: '{crop} పొలంలో నీరు నిలిచే ప్రమాదం ఉంది. వెంటనే బయటకు పంపే ఏర్పాట్లు చేయండి.'
        },
        kn: {
            heavy_rain: '{crop} ಬೆಳೆಗೆ ಭಾರಿ ಮಳೆ ಮುನ್ಸೂಚನೆ ಇದೆ. ಹೊಲದಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಬಸಿಗಾಲುವೆ ಸರಿಪಡಿಸಿ.',
            humidity_high: 'ಹೆಚ್ಚಿನ ತೇವಾಂಶದಿಂದ {crop} ಬೆಳೆಯಲ್ಲಿ ಶಿಲೀಂಧ್ರ ರೋಗದ ಅಪಾಯ ಹೆಚ್ಚಿದೆ. ಮುನ್ನೆಚ್ಚರಿಕೆ ಸಿಂಪಡಣೆ ಪರಿಶೀಲಿಸಿ.',
            temp_high: 'ಅತಿಯಾದ ಬಿಸಿಲಿನಿಂದ {crop} ಬೆಳೆಗೆ ಒತ್ತಡವಿದೆ. ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ಲಘು ನೀರಾವರಿ ನೀಡಿ.',
            temp_low: 'ಚಳಿಯಿಂದ {crop} ಸಸಿಗಳಿಗೆ ಹಾನಿಯಾಗಬಹುದು. ರಾತ್ರಿ ರಕ್ಷಣಾ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.',
            wind_high: 'ಜೋರು ಗಾಳಿಯಿಂದ {crop} ಬೆಳೆ ಬೀಳುವ ಸಾಧ್ಯತೆ ಇದೆ. ಆಧಾರ ನೀಡಿ.',
            waterlogging: '{crop} ಹೊಲದಲ್ಲಿ ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ. ತಕ್ಷಣ ನೀರು ಹರಿದುಹೋಗುವಂತೆ ಮಾಡಿ.'
        },
        hi: {
            heavy_rain: '{crop} फसल के लिए भारी बारिश की चेतावनी है। खेत में जलभराव रोकने के लिए नाली साफ रखें।',
            humidity_high: 'अधिक नमी से {crop} में फफूंद व कीट रोग का खतरा बढ़ गया है। फसल की निगरानी कर उचित छिड़काव करें।',
            temp_high: 'तेज़ गर्मी से {crop} में तनाव बढ़ सकता है। सुबह या शाम हल्की सिंचाई करें।',
            temp_low: 'ठंड के कारण {crop} को नुकसान हो सकता है। रात में पौधों की सुरक्षा करें।',
            wind_high: 'तेज़ हवा से {crop} के गिरने का खतरा है। सहारे व मेड़ की जांच करें।',
            waterlogging: '{crop} खेत में पानी भरने का खतरा है। तुरंत जल निकासी सुनिश्चित करें।'
        },
        ta: {
            heavy_rain: '{crop} பயிருக்கு கனமழை எச்சரிக்கை உள்ளது. வயலில் நீர் தேங்காமல் வடிகால் அமைக்கவும்.',
            humidity_high: 'அதிக ஈரப்பதத்தால் {crop} பயிரில் பூஞ்சை மற்றும் பூச்சித் தாக்குதல் அபாயம் உள்ளது.',
            temp_high: 'அதிக வெப்பத்தால் {crop} பயிர் பாதிக்கப்படலாம். காலை அல்லது மாலை லேசாக நீர்ப்பாசனம் செய்யவும்.',
            temp_low: 'குளிர் காற்றால் {crop} இளம் பயிர்கள் பாதிக்கப்படலாம். பாதுகாப்பு நடவடிக்கை எடுக்கவும்.',
            wind_high: 'பலத்த காற்றால் {crop} பயிர் சாயும் அபாயம் உள்ளது. முட்டு கொடுக்கவும்.',
            waterlogging: '{crop} வயலில் நீர் தேங்கும் அபாயம் உள்ளது. உடனே நீரை வெளியேற்றவும்.'
        },
        ml: {
            heavy_rain: '{crop} വിളയ്ക്ക് കനത്ത മഴ മുന്നറിയിപ്പുണ്ട്. വെള്ളം കെട്ടിനിൽക്കാതെ നീർവാർച്ച ഉറപ്പാക്കുക.',
            humidity_high: 'ഉയർന്ന ഈർപ്പം കാരണം {crop} വിളയിൽ കുമിൾ രോഗസാധ്യത കൂടുതലാണ്. പ്രതിരോധ നടപടി സ്വീകരിക്കുക.',
            temp_high: 'കടുത്ത ചൂട് {crop} വിളയെ ബാധിക്കാം. രാവിലെയോ വൈകുന്നേരമോ നേരിയ നന നൽകുക.',
            temp_low: 'തണുപ്പ് {crop} തൈകളെ ബാധിക്കാം. രാത്രി സംരക്ഷണം നൽകുക.',
            wind_high: 'ശക്തമായ കാറ്റിൽ {crop} വീഴാൻ സാധ്യതയുണ്ട്. താങ്ങുകൾ പരിശോധിക്കുക.',
            waterlogging: '{crop} കൃഷിയിടത്തിൽ വെള്ളക്കെട്ട് അപകടമുണ്ട്. ഉടൻ വെള്ളം ഒഴുക്കിക്കളയുക.'
        }
    };

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function getUi(lang) {
        return UI_COPY[lang] || UI_COPY.en;
    }

    function getCropName(cropKey, lang) {
        const safeKey = resolveCropKey(cropKey) || String(cropKey || '').toLowerCase();
        const dict = CROP_NAMES[lang] || CROP_NAMES.en;
        return dict[safeKey] || CROP_NAMES.en[safeKey] || String(cropKey || '');
    }

    function resolveCropKey(rawName) {
        const s = String(rawName || '').trim().toLowerCase();
        if (!s) return null;
        if (s === 'paddy' || s.includes('rice')) return 'rice';
        if (s.includes('ragi') || s.includes('finger millet')) return 'ragi';
        if (s.includes('maize') || s.includes('corn')) return 'maize';
        if (s.includes('chilli') || s.includes('chili')) return 'chilli';
        for (const c of ALL_SUPPORTED_CROPS) {
            if (s === c.key || s.includes(c.key)) return c.key;
        }
        return null;
    }

    function getPinnedCropKeys() {
        try {
            const dbCached = (typeof window.getScopedFarmerCropsCache === 'function')
                ? window.getScopedFarmerCropsCache()
                : [];
            if (Array.isArray(dbCached) && dbCached.length > 0) {
                const dbKeys = dbCached.map(c => resolveCropKey(c?.crop_name || c?.cropName || c)).filter(Boolean);
                return [...new Set(dbKeys)];
            }
            const raw = JSON.parse(localStorage.getItem('kv_pinned_crops') || '[]');
            if (!Array.isArray(raw)) return [];
            const keys = raw.map(resolveCropKey).filter(Boolean);
            return [...new Set(keys)];
        } catch (_) {
            return [];
        }
    }

    function localizeAlertMessage(alert, cropKey, lang) {
        if (!alert) return '';
        if (!lang || lang === 'en') return alert.message || '';
        const langMap = CONDITION_TEMPLATES[lang];
        const template = langMap && langMap[alert.condition];
        if (!template) return alert.message || '';
        return template.replace(/\{crop\}/g, getCropName(cropKey, lang));
    }

    function renderCropChips(opts) {
        const container = document.getElementById('cropSelector');
        if (!container) return;
        const { selectedCrop, lang, onSelect } = opts;
        const pinnedKeys = getPinnedCropKeys();
        const copy = getUi(lang);

        // Show pinned crops first, followed by standard crops
        const ordered = [
            ...ALL_SUPPORTED_CROPS.filter((c) => pinnedKeys.includes(c.key)),
            ...ALL_SUPPORTED_CROPS.filter((c) => !pinnedKeys.includes(c.key))
        ];

        container.innerHTML = ordered.map((c) => {
            const isActive = c.key === selectedCrop;
            const isPinned = pinnedKeys.includes(c.key);
            const label = getCropName(c.key, lang);
            return `
                <button type="button" class="crop-btn ${isActive ? 'active' : ''} ${isPinned ? 'is-pinned-crop' : ''}" data-crop="${escapeHtml(c.key)}">
                    <img src="${escapeHtml(c.icon)}" alt="${escapeHtml(label)}" class="kv-icon kv-icon-xs">
                    <span>${escapeHtml(label)}</span>
                    ${isPinned ? `<span class="crop-pin-tag" title="${escapeHtml(copy.pinnedTag)}"><i class="fas fa-thumbtack"></i></span>` : ''}
                </button>
            `;
        }).join('');

        container.querySelectorAll('.crop-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (typeof onSelect === 'function') onSelect(btn.dataset.crop);
            });
        });
    }

    function renderActiveGuardingBanner(opts) {
        const el = document.getElementById('activeGuardingBanner');
        if (!el) return;
        const { farmer, lang, onOpenGuard } = opts;
        const copy = getUi(lang);
        const prefs = farmer?.alertPreferences || {};
        const guardKey = resolveCropKey(prefs.selectedCrop);
        const cropLabel = guardKey ? getCropName(guardKey, lang) : (prefs.selectedCrop || copy.customCrop);
        const temp = prefs.temperatureThreshold ?? 35;
        const hum = prefs.humidityThreshold ?? 80;
        const wind = prefs.windSpeedThreshold ?? 15;
        const rainOn = prefs.rainAlert !== false;
        const channels = prefs.channels || { push: true, sms: true, voice: false };
        const chanList = [
            channels.push !== false ? copy.pushChan : null,
            channels.sms !== false ? copy.smsChan : null,
            channels.voice ? copy.voiceChan : null
        ].filter(Boolean);

        const configured = Boolean(farmer?.alertPreferences && (prefs.selectedCrop || prefs.temperatureThreshold));
        el.innerHTML = `
            <div class="guard-status-left">
                <span class="guard-shield-pulse"><i class="fas fa-shield-halved"></i></span>
                <div class="guard-status-text">
                    <strong>${escapeHtml(copy.guarding)}</strong>
                    <span>${configured ? `${escapeHtml(cropLabel)} (${temp}°C • ${hum}% • ${wind} m/s${rainOn ? ` • ${escapeHtml(copy.rainOnTag || 'Rain Alerts On')}` : ''})` : escapeHtml(copy.notConfigured)}</span>
                </div>
            </div>
            <div class="guard-status-right">
                ${chanList.length ? `<span class="guard-chan-summary">${chanList.map((c) => `<span class="guard-chan-pill">${escapeHtml(c)}</span>`).join('')}</span>` : ''}
                <button type="button" class="guard-edit-inline-btn" id="guardBannerEditBtn">
                    <i class="fas fa-sliders"></i> ${escapeHtml(copy.editRules)}
                </button>
            </div>
        `;
        const editBtn = document.getElementById('guardBannerEditBtn');
        if (editBtn && typeof onOpenGuard === 'function') {
            editBtn.addEventListener('click', onOpenGuard);
        }
    }

    function computeDecisionSummary(items, alerts, lang) {
        const copy = getUi(lang);
        const next48 = Array.isArray(items) ? items.slice(0, 16) : [];
        const next24 = Array.isArray(items) ? items.slice(0, 8) : [];

        // Find best daytime low-wind dry slot in next 48h
        let bestSpraySlot = null;
        for (const slot of next48) {
            const dt = new Date(slot.dt_txt || (slot.dt * 1000));
            const hr = dt.getHours();
            const isDaylight = hr >= 6 && hr <= 18;
            const wind = Number(slot.wind?.speed || 0);
            const pop = Number(slot.pop || 0);
            if (isDaylight && wind <= 4.1 && pop < 0.35) {
                bestSpraySlot = dt;
                break;
            }
        }

        let sprayMsg = copy.sprayAvoid;
        let sprayTone = 'caution';
        if (bestSpraySlot) {
            const now = new Date();
            const isToday = bestSpraySlot.toDateString() === now.toDateString();
            const dayWord = isToday ? copy.today : copy.tomorrow;
            const hr = bestSpraySlot.getHours();
            const startLabel = hr === 12 ? '12 PM' : hr > 12 ? `${hr - 12} PM` : `${hr} AM`;
            const endHr = (hr + 2) % 24;
            const endLabel = endHr === 12 ? '12 PM' : endHr > 12 ? `${endHr - 12} PM` : `${endHr} AM`;
            sprayMsg = copy.sprayGood.replace('{window}', `${dayWord} ${startLabel}–${endLabel}`);
            sprayTone = 'good';
        }

        const rain24hTotal = next24.reduce((sum, s) => sum + Number(s.rain?.['3h'] || 0), 0);
        const maxPop24h = next24.reduce((mx, s) => Math.max(mx, Number(s.pop || 0)), 0);
        const shouldDeferIrrig = rain24hTotal >= 5 || maxPop24h >= 0.5;
        const irrigMsg = shouldDeferIrrig ? copy.irrigDefer : copy.irrigMorning;
        const irrigTone = shouldDeferIrrig ? 'info' : 'good';

        const count = Array.isArray(alerts) ? alerts.length : 0;
        const highCount = (alerts || []).filter((a) => a.priority === 'HIGH').length;
        const medCount = (alerts || []).filter((a) => a.priority === 'MEDIUM').length;
        let riskMsg = copy.riskSafe;
        let riskTone = 'good';
        if (highCount > 0) {
            riskMsg = copy.riskHigh.replace('{count}', String(count));
            riskTone = 'danger';
        } else if (medCount > 0) {
            riskMsg = copy.riskMod.replace('{count}', String(count));
            riskTone = 'caution';
        } else if (count > 0) {
            riskMsg = copy.riskLow.replace('{count}', String(count));
            riskTone = 'info';
        }

        return { sprayMsg, sprayTone, irrigMsg, irrigTone, riskMsg, riskTone, copy };
    }

    function renderDecisionStrip(items, alerts, lang) {
        const container = document.getElementById('decisionActionStrip');
        if (!container) return null;
        const summary = computeDecisionSummary(items, alerts, lang);
        const { sprayMsg, sprayTone, irrigMsg, irrigTone, riskMsg, riskTone, copy } = summary;

        container.innerHTML = `
            <div class="decision-card tone-${sprayTone}">
                <div class="decision-card-head"><i class="fas fa-spray-can-sparkles"></i> <span>${escapeHtml(copy.sprayTitle)}</span></div>
                <div class="decision-card-val">${escapeHtml(sprayMsg)}</div>
            </div>
            <div class="decision-card tone-${irrigTone}">
                <div class="decision-card-head"><i class="fas fa-faucet-drip"></i> <span>${escapeHtml(copy.irrigTitle)}</span></div>
                <div class="decision-card-val">${escapeHtml(irrigMsg)}</div>
            </div>
            <div class="decision-card tone-${riskTone}">
                <div class="decision-card-head"><i class="fas fa-shield-virus"></i> <span>${escapeHtml(copy.riskTitle)}</span></div>
                <div class="decision-card-val">${escapeHtml(riskMsg)}</div>
            </div>
        `;
        return summary;
    }

    function renderFiveDayTimeline(items, cropKey, lang) {
        const wrap = document.getElementById('fiveDayTimelineSection');
        const grid = document.getElementById('fiveDayTimelineGrid');
        if (!wrap || !grid) return;

        const copy = getUi(lang);
        const titleEl = document.getElementById('fiveDayTimelineTitle');
        const subEl = document.getElementById('fiveDayTimelineSub');
        if (titleEl) titleEl.innerHTML = `<i class="fas fa-calendar-days" style="color: #38bdf8;"></i> ${escapeHtml(copy.timelineTitle)}`;
        if (subEl) subEl.innerText = copy.timelineSub;

        if (!Array.isArray(items) || items.length === 0) {
            grid.innerHTML = '';
            wrap.style.display = 'none';
            return;
        }
        wrap.style.display = 'block';

        const byDay = new Map();
        for (const item of items) {
            const d = new Date(item.dt_txt || (item.dt * 1000));
            const dayKey = d.toISOString().slice(0, 10);
            if (!byDay.has(dayKey)) byDay.set(dayKey, { date: d, slots: [] });
            byDay.get(dayKey).slots.push(item);
        }

        const days = Array.from(byDay.values()).slice(0, 5);
        const todayStr = new Date().toISOString().slice(0, 10);
        const tmrwStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

        grid.innerHTML = days.map(({ date, slots }) => {
            const iso = date.toISOString().slice(0, 10);
            const dayTitle = iso === todayStr
                ? copy.today
                : iso === tmrwStr
                    ? copy.tomorrow
                    : date.toLocaleDateString(lang === 'en' ? 'en-IN' : `${lang}-IN`, { weekday: 'short', day: 'numeric', month: 'short' });

            const maxTemp = Math.round(Math.max(...slots.map((s) => Number(s.main?.temp || 0))));
            const minTemp = Math.round(Math.min(...slots.map((s) => Number(s.main?.temp || 0))));
            const maxHum = Math.round(Math.max(...slots.map((s) => Number(s.main?.humidity || 0))));
            const maxPop = Math.round(Math.max(...slots.map((s) => Number(s.pop || 0) * 100)));
            const maxWind = Math.round(Math.max(...slots.map((s) => Number(s.wind?.speed || 0))) * 10) / 10;

            let level = 'safe';
            let badgeText = copy.safeDay;
            let icon = 'fa-sun';
            if (maxPop >= 60 || maxTemp >= 38 || maxWind >= 11) {
                level = 'high';
                badgeText = copy.highDay;
                icon = maxPop >= 60 ? 'fa-cloud-showers-heavy' : maxTemp >= 38 ? 'fa-temperature-high' : 'fa-wind';
            } else if (maxPop >= 30 || maxHum >= 80 || maxWind >= 7.5) {
                level = 'caution';
                badgeText = copy.cautionDay;
                icon = maxPop >= 30 ? 'fa-cloud-rain' : 'fa-cloud-sun';
            }

            return `
                <div class="timeline-day-card tone-${level}">
                    <div class="timeline-day-top">
                        <span class="timeline-day-name">${escapeHtml(dayTitle)}</span>
                        <i class="fas ${icon} timeline-day-icon"></i>
                    </div>
                    <div class="timeline-day-temps">${maxTemp}° <span class="timeline-min">/ ${minTemp}°C</span></div>
                    <div class="timeline-day-meta">
                        <span><i class="fas fa-droplet"></i> ${maxPop}%</span>
                        <span><i class="fas fa-wind"></i> ${maxWind} m/s</span>
                    </div>
                    <div class="timeline-day-risk">${escapeHtml(badgeText)}</div>
                </div>
            `;
        }).join('');
    }

    function speakAlertsBrief({ lang, city, weather, cropKey, localizedAlerts, decisionSummary, btnEl }) {
        const copy = getUi(lang);
        const cropName = getCropName(cropKey, lang);
        const tempTxt = weather?.temp !== undefined ? `${Math.round(Number(weather.temp))}°C` : '';
        const humTxt = weather?.humidity !== undefined ? `${Math.round(Number(weather.humidity))}%` : '';

        const alertLines = (localizedAlerts || []).slice(0, 3).map((a) => a.localizedMessage || a.message);
        const sprayLine = decisionSummary?.sprayMsg || '';
        const speechParts = [
            `${cropName}, ${city || ''}. ${tempTxt} ${humTxt}.`,
            alertLines.length ? alertLines.join(' ') : copy.noRiskDesc.replace('{crop}', cropName),
            sprayLine
        ].filter(Boolean);

        const text = speechParts.join(' ');
        const idleHtml = `<i class="fas fa-volume-high"></i> ${escapeHtml(copy.listen)}`;
        const stopHtml = `<i class="fas fa-stop"></i> ${escapeHtml(copy.stop)}`;

        if (window.KrishiVoice && typeof window.KrishiVoice.speak === 'function') {
            window.KrishiVoice.speak({ text, lang, buttonEl: btnEl, idleHtml, stopHtml });
            return;
        }
        if ('speechSynthesis' in window) {
            const utter = new SpeechSynthesisUtterance(text);
            utter.rate = 0.94;
            window.speechSynthesis.speak(utter);
        }
    }

    async function shareAlertText({ cropName, city, weather, message, priority, btnEl, lang }) {
        const copy = getUi(lang);
        const tempStr = weather?.temp !== undefined ? `${weather.temp}°C` : '';
        const text = `🌾 ${cropName} Alert [${priority}] — ${city || 'Farm'} (${tempStr})\n${message}\n— via Krishi Vaani`;

        if (navigator.share) {
            try {
                await navigator.share({ title: `${cropName} Alert`, text });
                return;
            } catch (_) {}
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                if (btnEl) {
                    const orig = btnEl.innerHTML;
                    btnEl.innerHTML = `<i class="fas fa-check"></i> ${escapeHtml(copy.copied)}`;
                    setTimeout(() => { btnEl.innerHTML = orig; }, 1800);
                }
                return;
            } catch (_) {}
        }
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }

    let alertHistoryInFlight = null;
    let lastAlertHistoryAt = 0;
    let lastAlertHistoryToken = '';
    let lastAlertHistoryLang = '';

    async function loadAlertHistory(lang, options = {}) {
        const container = document.getElementById('alertHistoryList');
        if (!container) return;
        const copy = getUi(lang);
        const titleEl = document.getElementById('alertHistoryTitle');
        if (titleEl) titleEl.innerHTML = `<i class="fas fa-clock-rotate-left" style="color: #60a5fa;"></i> ${escapeHtml(copy.historyTitle)}`;

        const token = localStorage.getItem('token');
        if (!token) {
            container.innerHTML = `<div class="history-empty">${escapeHtml(copy.historyEmpty)}</div>`;
            return;
        }

        const force = Boolean(options && options.force);
        if (!force && lastAlertHistoryAt > 0 && (Date.now() - lastAlertHistoryAt) < 5000 && lastAlertHistoryToken === token && lastAlertHistoryLang === (lang || 'en')) {
            return;
        }
        if (alertHistoryInFlight) {
            return alertHistoryInFlight;
        }

        alertHistoryInFlight = (async () => {
        try {
            const res = await fetch(`${window.API_BASE_URL || '/api'}/notifications/history?limit=6&lang=${encodeURIComponent(lang || 'en')}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            lastAlertHistoryAt = Date.now();
            lastAlertHistoryToken = token;
            lastAlertHistoryLang = lang || 'en';
            const rows = Array.isArray(data.notifications) ? data.notifications : [];
            if (rows.length === 0) {
                container.innerHTML = `<div class="history-empty">${escapeHtml(copy.historyEmpty)}</div>`;
                return;
            }

            const dateLocale = (!lang || lang === 'en') ? 'en-IN' : `${lang}-IN`;
            container.innerHTML = rows.map((n) => {
                const pr = (n.priority || 'LOW').toUpperCase();
                const prLabel = (copy.priorities && copy.priorities[pr]) ? copy.priorities[pr] : pr;
                const when = n.createdAt ? new Date(n.createdAt).toLocaleString(dateLocale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                const srcKey = String(n.source || 'SYSTEM').toUpperCase();
                const srcLabel = (copy.sources && copy.sources[srcKey]) ? copy.sources[srcKey] : (n.source || 'SYSTEM');
                return `
                    <div class="history-item">
                        <div class="history-item-head">
                            <strong>${escapeHtml(n.title || copy.historyTitle)}</strong>
                            <span class="priority-badge badge-${escapeHtml(pr === 'CRITICAL' ? 'HIGH' : pr)}">${escapeHtml(prLabel)}</span>
                        </div>
                        <div class="history-item-msg">${escapeHtml(n.message || '')}</div>
                        <div class="history-item-time"><i class="far fa-clock"></i> ${escapeHtml(when)} • ${escapeHtml(srcLabel)}</div>
                    </div>
                `;
            }).join('');
        } catch (_) {
            container.innerHTML = `<div class="history-empty">${escapeHtml(copy.historyEmpty)}</div>`;
        } finally {
            alertHistoryInFlight = null;
        }
        })();

        return alertHistoryInFlight;
    }

    async function sendTestGuardAlert({ selectedCropKey, lang, city, onDone }) {
        const copy = getUi(lang);
        const cropLabel = getCropName(selectedCropKey || 'rice', lang);
        const canonicalCrop = selectedCropKey || 'rice';
        const token = localStorage.getItem('token');
        const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };

        let ok = false;
        let detail = '';
        try {
            const res = await fetch(`${window.API_BASE_URL || '/api'}/notifications/test-weather-alert`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ templateKey: 'CROP_DISEASE_RISK', crop: canonicalCrop, district: city || null })
            });
            if (res.ok) {
                ok = true;
                detail = (copy.testSaved || 'Test alert queued & saved for {crop} ({city}).').replace('{crop}', cropLabel).replace('{city}', city || 'Farm');
            }
        } catch (_) {}

        if (!ok) {
            try {
                const res2 = await fetch(`${window.API_BASE_URL || '/api'}/crop-alerts/send-alert`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        crop: canonicalCrop,
                        condition: 'humidity_high',
                        district: city || 'Farm',
                        message: `AlertGuard test check for ${cropLabel} in ${city || 'your farm'} — delivery active.`,
                        priority: 'MEDIUM'
                    })
                });
                const d2 = await res2.json().catch(() => ({}));
                if (res2.ok && d2.success) {
                    ok = true;
                    detail = copy.testChecked || 'AlertGuard check dispatched.';
                }
            } catch (_) {}
        }

        await loadAlertHistory(lang, { force: true });
        if (typeof onDone === 'function') onDone({ ok, detail: detail || copy.testLogged || 'Test alert logged in Alert History.' });
    }

    window.CropAlertsHub = {
        ALL_SUPPORTED_CROPS,
        getUi,
        getCropName,
        resolveCropKey,
        getPinnedCropKeys,
        localizeAlertMessage,
        renderCropChips,
        renderActiveGuardingBanner,
        renderDecisionStrip,
        renderFiveDayTimeline,
        speakAlertsBrief,
        shareAlertText,
        loadAlertHistory,
        sendTestGuardAlert
    };
})(window, document);
