/**
 * backend/services/advisoryTemplateService.js
 * 
 * Generates fully calibrated agricultural status card text in 7 Indian languages:
 * en, hi, kn, te, ta, ml, mr.
 * Integrates measured numbers into every description.
 * Adheres strictly to non-chemical advisory standards.
 * NO Latin words in non-English output other than units (mm, km/h, C, °C, %) and crop names.
 */

const DICTIONARY = {
    badges: {
        LOW: { en: 'LOW', hi: 'निम्न', kn: 'ಕಡಿಮೆ', te: 'తక్కువ', ta: 'குறைவு', ml: 'കുറഞ്ഞത്', mr: 'कमी' },
        MODERATE: { en: 'MODERATE', hi: 'मध्यम', kn: 'ಮಧ್ಯಮ', te: 'మధ్యస్థం', ta: 'மிதமான', ml: 'മിതമായത്', mr: 'मध्यम' },
        HIGH: { en: 'HIGH', hi: 'उच्च', kn: 'ಹೆಚ್ಚು', te: 'అధికం', ta: 'அதிகம்', ml: 'ഉയർന്നത്', mr: 'उच्च' },
        RECOMMENDED: { en: 'RECOMMENDED', hi: 'अनुशंसित', kn: 'ಶಿಫಾರಸು', te: 'సిఫార్సు', ta: 'பரிந்துரை', ml: 'നിർദ്ദേശം', mr: 'शिफारस' },
        CAUTION: { en: 'CAUTION', hi: 'सावधानी', kn: 'ಎಚ್ಚರಿಕೆ', te: 'హెచ్చరిక', ta: 'எச்சரிக்கை', ml: 'ജാഗ്രത', mr: 'सावधान' },
        URGENT: { en: 'URGENT', hi: 'अति आवश्यक', kn: 'ತುರ್ತು', te: 'అత్యవసరం', ta: 'அவசரம்', ml: 'അടിയന്തിരം', mr: 'तातडीचे' }
    },
    titles: {
        cropAlerts: {
            en: 'Crop Alerts',
            hi: 'फसल व रोग जोखिम',
            kn: 'ಬೆಳೆ ಮತ್ತು ರೋಗದ ಅಪಾಯ',
            te: 'పంట హెచ్చరికలు',
            ta: 'பயிர் எச்சரிக்கைகள்',
            ml: 'വിള മുന്നറിയിപ്പുകൾ',
            mr: 'पीक सावधानता'
        },
        weatherRisk: {
            en: 'Rain & Weather Risk',
            hi: 'मौसम व वर्षा जोखिम',
            kn: 'ಹವಾಮಾನ ಮತ್ತು ಮಳೆಯ ಅಪಾಯ',
            te: 'వర్షం & వాతావరణ ముప్పు',
            ta: 'மழை மற்றும் வானிலை ஆபத்து',
            ml: 'മഴയും കാലാവസ്ഥാ അപകടസാധ്യതയും',
            mr: 'पाऊस आणि हवामान धोका'
        },
        recAction: {
            en: 'Recommended Action',
            hi: 'अनुशंसित कार्य',
            kn: 'ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳು',
            te: 'సిఫార్సు చేసిన పనులు',
            ta: 'பரிந்துரைக்கப்பட்ட பணிகள்',
            ml: 'നിർദ്ദേശിച്ച കൃഷിപ്പണികൾ',
            mr: 'शिफारस केलेल्या कृती'
        }
    },
    days: {
        Sun: { en: 'Sun', hi: 'रविवार', kn: 'ಭಾನುವಾರ', te: 'ఆదివారం', ta: 'ஞாயிறு', ml: 'ഞായർ', mr: 'रविवार' },
        Mon: { en: 'Mon', hi: 'सोमवार', kn: 'ಸೋಮವಾರ', te: 'సోమవారం', ta: 'திங்கள்', ml: 'തിങ്കൾ', mr: 'सोमवार' },
        Tue: { en: 'Tue', hi: 'मंगलवार', kn: 'ಮಂಗಳವಾರ', te: 'మంగళవారం', ta: 'செவ்வாய்', ml: 'ചൊവ്വ', mr: 'मंगळवार' },
        Wed: { en: 'Wed', hi: 'बुधवार', kn: 'ಬುಧವಾರ', te: 'బుధవారం', ta: 'புதன்', ml: 'ബുധൻ', mr: 'बुधवार' },
        Thu: { en: 'Thu', hi: 'गुरुवार', kn: 'ಗುರುವಾರ', te: 'గురువారం', ta: 'வியாழன்', ml: 'വ്യാഴം', mr: 'गुरुवार' },
        Fri: { en: 'Fri', hi: 'शुक्रवार', kn: 'ಶುಕ್ರವಾರ', te: 'శుక్రవారం', ta: 'வெள்ளி', ml: 'വെള്ളി', mr: 'शुक्रवार' },
        Sat: { en: 'Sat', hi: 'शनिवार', kn: 'ಶನಿವಾರ', te: 'శనివారం', ta: 'சனி', ml: 'ശനി', mr: 'शनिवार' },
        Today: { en: 'Today', hi: 'आज', kn: 'ಇಂದು', te: 'ఈరోజు', ta: 'இன்று', ml: 'ഇന്ന്', mr: 'आज' }
    },
    terms: {
        wind: { en: 'Wind', hi: 'हवा', kn: 'ಗಾಳಿ', te: 'గాలి', ta: 'காற்று', ml: 'കാറ്റ്', mr: 'वारा' },
        dry: { en: 'Dry', hi: 'शुष्क', kn: 'ಒಣ', te: 'పొడి', ta: 'உலர்', ml: 'വരണ്ട', mr: 'कोरडे' },
        now: { en: 'Now', hi: 'वर्तमान', kn: 'ಪ್ರಸ್ತುತ', te: 'ప్రస్తుతం', ta: 'தற்போது', ml: 'ഇപ്പോൾ', mr: 'सध्या' },
        todayHigh: { en: "today's high", hi: 'आज का अधिकतम', kn: 'ಇಂದಿನ ಗರಿಷ್ಠ', te: 'నేటి గరిష్టం', ta: 'இன்றைய உச்சம்', ml: 'ഇന്നത്തെ ഉയർന്ന താപനില', mr: 'आजचे कमाल' },
        standingCrops: {
            en: 'standing crops',
            hi: 'खड़ी फसलों',
            kn: 'ಬೆಳೆಗಳಿಗೆ',
            te: 'పంటలకు',
            ta: 'பயிர்களுக்கு',
            ml: 'വിളകൾക്ക്',
            mr: 'पिकांना'
        }
    }
};

/**
 * Format localized spray window summary string
 */
function formatLocalizedSpraySummary(spw, lang) {
    if (!spw) return lang === 'kn' ? 'ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ' : 'No safe window';
    const dayKey = spw.summary?.split(' ')?.[0] || 'Today';
    const locDay = DICTIONARY.days[dayKey]?.[lang] || DICTIONARY.days.Today[lang] || dayKey;
    const locWind = DICTIONARY.terms.wind[lang] || 'Wind';
    const locDry = DICTIONARY.terms.dry[lang] || 'Dry';

    if (spw.hasWindow) {
        if (spw.isExtremeHeat) {
            const heatNote = {
                en: `${locDay} 6:00 AM - 8:00 AM (Early morning only; heat ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                hi: `${locDay} 6:00 AM - 8:00 AM (केवल सुबह; तापमान ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                kn: `${locDay} 6:00 AM - 8:00 AM (ಮುಂಜಾನೆ ಮಾತ್ರ; ಬಿಸಿಲು ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                te: `${locDay} 6:00 AM - 8:00 AM (ఉదయం మాత్రమే; వేడి ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                ta: `${locDay} 6:00 AM - 8:00 AM (அதிகாலை மட்டும்; வெப்பம் ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                ml: `${locDay} 6:00 AM - 8:00 AM (അതിരാവിലെ മാത്രം; ചൂട് ${spw.summary.match(/\d+°C/)?.[0] || ''})`,
                mr: `${locDay} 6:00 AM - 8:00 AM (फक्त पहाटे; उष्णता ${spw.summary.match(/\d+°C/)?.[0] || ''})`
            };
            return heatNote[lang] || heatNote.en;
        }

        const slotMatch = spw.summary.match(/\d+:\d+\s*(?:AM|PM)\s*-\s*\d+:\d+\s*(?:AM|PM)/i);
        const slotStr = slotMatch ? slotMatch[0] : '6:00 AM - 10:00 AM';
        return `${locDay} ${slotStr} (${locWind} < 15 km/h, ${locDry})`;
    }

    // No window: localize the reason
    const code = spw.reasonCode;
    const numMatch = spw.summary.match(/\d+(?:\.\d+)?(?:\s*(?:km\/h|mm|°C|%))?/i)?.[0] || '';

    const noWindowMap = {
        high_wind: {
            en: `No safe window: high wind (${numMatch})`,
            hi: `सुरक्षित विंडो नहीं: तेज हवा (${numMatch})`,
            kn: `ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ಬಿರುಗಾಳಿ (${numMatch})`,
            te: `సురక్షిత సమయం లేదు: బలమైన గాలి (${numMatch})`,
            ta: `பாதுகாப்பான நேரம் இல்லை: பலத்த காற்று (${numMatch})`,
            ml: `സുരക്ഷിതമായ സമയമില്ല: ശക്തമായ കാറ്റ് (${numMatch})`,
            mr: `सुरक्षित वेळ नाही: जोरदार वारा (${numMatch})`
        },
        heavy_rain: {
            en: `No safe window: heavy rain (${numMatch})`,
            hi: `सुरक्षित विंडो नहीं: भारी बारिश (${numMatch})`,
            kn: `ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ಭಾರೀ ಮಳೆ (${numMatch})`,
            te: `సురక్షిత సమయం లేదు: భారీ వర్షం (${numMatch})`,
            ta: `பாதுகாப்பான நேரம் இல்லை: கனமழை (${numMatch})`,
            ml: `സുരക്ഷിതമായ സമയമില്ല: കനത്ത മഴ (${numMatch})`,
            mr: `सुरक्षित वेळ नाही: मुसळधार पाऊस (${numMatch})`
        },
        active_rain: {
            en: 'No safe window: rainfall active',
            hi: 'सुरक्षित विंडो नहीं: बारिश जारी',
            kn: 'ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ಮಳೆ ಬೀಳುತ್ತಿದೆ',
            te: 'సురక్షిత సమయం లేదు: వర్షం పడుతోంది',
            ta: 'பாதுகாப்பான நேரம் இல்லை: மழை பெய்கிறது',
            ml: 'സുരക്ഷിതമായ സമയമില്ല: മഴ പെയ്യുന്നു',
            mr: 'सुरक्षित वेळ नाही: पाऊस सुरू आहे'
        },
        extreme_heat: {
            en: `No safe window: extreme heat (${numMatch})`,
            hi: `सुरक्षित विंडो नहीं: अत्यधिक गर्मी (${numMatch})`,
            kn: `ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ತೀವ್ರ ಬಿಸಿಲು (${numMatch})`,
            te: `సురక్షిత సమయం లేదు: తీవ్రమైన ఎండ (${numMatch})`,
            ta: `பாதுகாப்பான நேரம் இல்லை: கடும் வெப்பம் (${numMatch})`,
            ml: `സുരക്ഷിതമായ സമയമില്ല: കഠിനമായ ചൂട് (${numMatch})`,
            mr: `सुरक्षित वेळ नाही: तीव्र उष्णता (${numMatch})`
        },
        rain_expected: {
            en: `No safe window: rain expected (${numMatch})`,
            hi: `सुरक्षित विंडो नहीं: बारिश की संभावना (${numMatch})`,
            kn: `ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ಮಳೆಯ ಸಾಧ್ಯತೆ (${numMatch})`,
            te: `సురక్షిత సమయం లేదు: వర్ష సూచన (${numMatch})`,
            ta: `பாதுகாப்பான நேரம் இல்லை: மழை வாய்ப்பு (${numMatch})`,
            ml: `സുരക്ഷിതമായ സമയമില്ല: മഴ സാധ്യത (${numMatch})`,
            mr: `सुरक्षित वेळ नाही: पावसाची शक्यता (${numMatch})`
        },
        outside_hours: {
            en: 'No safe window: outside safe hours (6-10 AM / 4-6 PM)',
            hi: 'सुरक्षित विंडो नहीं: सुरक्षित समय से बाहर (6-10 AM / 4-6 PM)',
            kn: 'ಯಾವುದೇ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ: ಸೂಕ್ತ ಸಮಯವಲ್ಲ (6-10 AM / 4-6 PM)',
            te: 'సురక్షిత సమయం లేదు: సురక్షిత సమయం కాదు (6-10 AM / 4-6 PM)',
            ta: 'பாதுகாப்பான நேரம் இல்லை: தகுதியற்ற நேரம் (6-10 AM / 4-6 PM)',
            ml: 'സുരക്ഷിതമായ സമയമില്ല: അനുവദനീയമായ സമയമല്ല (6-10 AM / 4-6 PM)',
            mr: 'सुरक्षित वेळ नाही: सुरक्षित वेळेबाहेर (6-10 AM / 4-6 PM)'
        }
    };

    const entry = noWindowMap[code] || noWindowMap.outside_hours;
    return entry[lang] || entry.en;
}

/**
 * Build Card 1: Crop Alerts (Disease, Thermal, & Moisture Stress)
 */
function buildCropAlertCard(rules, lang) {
    const { crop, humidity_disease, heat, telemetry } = rules;
    const diseaseCat = humidity_disease.diseaseLevel;
    const humHours = humidity_disease.highHumHours;
    const avgHum = humidity_disease.avgHumidity;
    const curT = telemetry?.curTemp ?? 25;
    const maxT = heat.dayMaxTemp;
    const cropTarget = crop.hasSavedCrop ? crop.name : (DICTIONARY.terms.standingCrops[lang] || 'standing crops');

    let badgeKey = 'LOW';
    let badgeClass = 'status-pill-low';
    let sub = '';
    let desc = '';
    let action = '';

    if (diseaseCat === 'HIGH') {
        badgeKey = 'HIGH';
        badgeClass = 'status-pill-high';

        const humText = humHours >= 1 
            ? (lang === 'kn' ? `ಸತತ ${humHours} ಗಂಟೆಗಳಿಂದ ${avgHum}% ರಷ್ಟು ಹೆಚ್ಚಿನ ತೇವಾಂಶವಿದ್ದು` :
               lang === 'hi' ? `लगातार ${humHours} घंटे ${avgHum}% नमी से` :
               lang === 'te' ? `వరుసగా ${humHours} గంటల పాటు ${avgHum}% అధిక తేమతో` :
               lang === 'ta' ? `தொடர்ந்து ${humHours} மணி நேரம் ${avgHum}% அதிக ஈரப்பதத்தால்` :
               lang === 'ml' ? `തുടർച്ചയായി ${humHours} മണിക്കൂർ ${avgHum}% ഈർപ്പം കാരണം` :
               lang === 'mr' ? `सलग ${humHours} तास ${avgHum}% जास्त आर्द्रतेमुळे` :
               `Prolonged humidity (${avgHum}%) for ${humHours}h creates severe spore germination conditions for ${cropTarget}.`)
            : (lang === 'kn' ? `ಪ್ರಸ್ತುತ ${avgHum}% ರಷ್ಟು ಹೆಚ್ಚಿನ ತೇವಾಂಶವಿದ್ದು` :
               lang === 'hi' ? `वर्तमान ${avgHum}% उच्च नमी से` :
               lang === 'te' ? `ప్రస్తుత ${avgHum}% అధిక తేమతో` :
               lang === 'ta' ? `தற்போதைய ${avgHum}% அதிக ஈரப்பதத்தால்` :
               lang === 'ml' ? `നിലവിലെ ${avgHum}% ഉയർന്ന ഈർപ്പം കാരണം` :
               lang === 'mr' ? `सध्याच्या ${avgHum}% जास्त आर्द्रतेमुळे` :
               `High atmospheric moisture (${avgHum}%) creates spore germination conditions for ${cropTarget}.`);

        if (lang === 'kn') {
            sub = 'ಶಿಲೀಂಧ್ರ ರೋಗದ ತೀವ್ರ ಅಪಾಯ';
            desc = `${humText}, ${cropTarget} ಬೆಳೆಯಲ್ಲಿ ಶಿಲೀಂಧ್ರ ಹರಡುವ ಸಾಧ್ಯತೆ ಹೆಚ್ಚು.`;
            action = 'ಎಲೆಗಳ ಕೆಳಭಾಗವನ್ನು ಪರೀಕ್ಷಿಸಿ. ಅನುಮೋದಿತ ಜೈವಿಕ ನಿಯಂತ್ರಣ ಕ್ರಮಗಳಿಗೆ ಬೆಳೆ ಸಲಹೆ ವೀಕ್ಷಿಸಿ.';
        } else if (lang === 'hi') {
            sub = 'फफूंद रोग का उच्च जोखिम';
            desc = `${humText}, ${cropTarget} में फफूंद बीजाणु अंकुरण का गंभीर खतरा है।`;
            action = 'निचली पत्तियों की जांच करें। उपचार के लिए फसल सलाहकार देखें।';
        } else if (lang === 'te') {
            sub = 'ఫంగల్ తెగుళ్ల అధిక ముప్పు';
            desc = `${humText}, ${cropTarget} తెగుళ్లు వ్యాపించే ప్రమాదం ఉంది.`;
            action = 'ఆకుల అడుగు భాగాన్ని పరిశీలించండి. సిఫార్సుల కోసం పంట సలహా చూడండి.';
        } else if (lang === 'ta') {
            sub = 'பூஞ்சை நோய் அதிக ஆபத்து';
            desc = `${humText}, ${cropTarget} பூஞ்சை பரவும் ஆபத்து உள்ளது.`;
            action = 'இலைகளின் அடிப்பகுதியை ஆய்வு செய்யவும். பரிந்துரைக்கப்பட்ட முறைகளுக்கு பயிர் ஆலோசனையைப் பார்க்கவும்.';
        } else if (lang === 'ml') {
            sub = 'കുമിൾ രോഗ സാധ്യത';
            desc = `${humText}, ${cropTarget} രോഗം പടരാൻ സാധ്യതയുണ്ട്.`;
            action = 'ഇലകളുടെ അടിഭാഗം പരിശോധിക്കുക. കൂടുതൽ വിവരങ്ങൾക്ക് വിള ഉപദേശം കാണുക.';
        } else if (lang === 'mr') {
            sub = 'बुरशीजन्य रोगाचा मोठा धोका';
            desc = `${humText}, ${cropTarget} बुरशीजन्य बीजाणू वाढण्याचा गंभीर धोका आहे.`;
            action = 'पानांच्या खालच्या बाजूची तपासणी करा. उपायांसाठी पीक सल्लागार पहा.';
        } else {
            sub = crop.specificDisease ? `${crop.specificDisease} Risk` : 'High Fungal Spore Risk';
            desc = `${humText}`;
            action = 'Scout lower canopy for foliar lesions. For approved options, see crop advisory.';
        }
    } else if (heat.heatLevel === 'SEVERE') {
        badgeKey = 'HIGH';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ತೀವ್ರ ಶಾಖದ ಒತ್ತಡ';
            desc = `ಪ್ರಸ್ತುತ ${curT}°C, ಇಂದಿನ ಗರಿಷ್ಠ ${maxT}°C. ${cropTarget} ತೇವಾಂಶದ ಕೊರತೆ ಉಂಟಾಗಬಹುದು.`;
            action = 'ಬೆಳಗ್ಗೆ 8:00 ಗಂಟೆಗೆ ಮುಂಚಿತವಾಗಿ ಲಘು ನೀರಾವರಿ ಒದಗಿಸಿ ಮತ್ತು ಹೊದಿಕೆ ಕಾಪಾಡಿ.';
        } else if (lang === 'hi') {
            sub = 'अत्यधिक ताप तनाव';
            desc = `वर्तमान ${curT}°C, आज का अधिकतम ${maxT}°C। ${cropTarget} सूखने का गंभीर खतरा।`;
            action = 'सुबह 8:00 बजे से पहले हल्की सिंचाई करें और मल्चिंग बनाए रखें।';
        } else if (lang === 'te') {
            sub = 'తీవ్ర ఉష్ణ ఒత్తిడి';
            desc = `ప్రస్తుతం ${curT}°C, నేటి గరిష్టం ${maxT}°C. ${cropTarget} తేమ లోపం ఏర్పడవచ్చు.`;
            action = 'ఉదయం 8:00 లోపు తేలికపాటి తడులు ఇవ్వండి మరియు నేల తేమను కాపాడండి.';
        } else if (lang === 'ta') {
            sub = 'கடுமையான வெப்ப அழுத்தம்';
            desc = `தற்போது ${curT}°C, இன்றைய உச்சம் ${maxT}°C. ${cropTarget} வாடும் ஆபத்து.`;
            action = 'காலை 8:00 மணிக்குள் லேசான பாசனம் செய்து மண் ஈரப்பதத்தை பாதுகாக்கவும்.';
        } else if (lang === 'ml') {
            sub = 'കഠിനമായ ചൂട്';
            desc = `ഇപ്പോൾ ${curT}°C, ഇന്നത്തെ ഉയർന്ന താപനില ${maxT}°C. ${cropTarget} ഈർപ്പക്കുറവ് ഉണ്ടാകാം.`;
            action = 'രാവിലെ 8:00 മണിക്ക് മുൻപായി നനയ്ക്കുകയും പുതയിടൽ നിലനിർത്തുകയും ചെയ്യുക.';
        } else if (lang === 'mr') {
            sub = 'अतिउष्णतेचा ताण';
            desc = `सध्या ${curT}°C, आजचे कमाल ${maxT}°C. ${cropTarget} सुकण्याचा धोका.`;
            action = 'सकाळी 8:00 पूर्वी हलके पाणी द्या आणि आच्छादन राखून ठेवा.';
        } else {
            sub = 'Severe Thermal Stress';
            desc = `Now ${curT}°C, today's high ${maxT}°C. Desiccation risk for ${cropTarget}.`;
            action = 'Apply light early morning irrigation before 8:00 AM and conserve soil mulch.';
        }
    } else if (diseaseCat === 'MODERATE' || heat.heatLevel === 'CAUTION') {
        badgeKey = 'MODERATE';
        badgeClass = 'status-pill-moderate';
        if (lang === 'kn') {
            sub = 'ತೇವಾಂಶ ಮತ್ತು ತಾಪಮಾನ ನಿಗಾ';
            desc = `ಪ್ರಸ್ತುತ ${curT}°C, ಇಂದಿನ ಗರಿಷ್ಠ ${maxT}°C (ತೇವಾಂಶ ${avgHum}%). ನಿರಂತರ ನಿಗಾ ವಹಿಸಿ.`;
            action = `ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರಿಶೀಲಿಸಿ; ಗರಿಷ್ಠ ${maxT}°C ಬಿಸಿಲಿನಲ್ಲಿ ಮೇಲ್ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಲಘು ನೀರು ಹಾಯಿಸಿ.`;
        } else if (lang === 'hi') {
            sub = 'नमी व तापमान निगरानी';
            desc = `वर्तमान ${curT}°C, आज का अधिकतम ${maxT}°C (नमी ${avgHum}%)। नियमित निगरानी रखें।`;
            action = `मिट्टी की नमी जांचें; अधिकतम ${maxT}°C तापमान में ऊपरी सतह सूखी होने पर हल्की सिंचाई करें।`;
        } else if (lang === 'te') {
            sub = 'తేమ మరియు ఉష్ణోగ్రత పర్యవేక్షణ';
            desc = `ప్రస్తుతం ${curT}°C, నేటి గరిష్టం ${maxT}°C (తేమ ${avgHum}%)। క్రమం తప్పకుండా పర్యవేక్షించండి.`;
            action = `నేల తేమను పరిశీలించండి; గరిష్ట ${maxT}°C వద్ద పైపొర ఆరిపోతే తేలికపాటి తడి ఇవ్వండి.`;
        } else if (lang === 'ta') {
            sub = 'ஈரப்பதம் மற்றும் வெப்ப கண்காணிப்பு';
            desc = `தற்போது ${curT}°C, இன்றைய உச்சம் ${maxT}°C (ஈரப்பதம் ${avgHum}%)। தொடர் கண்காணிப்பு தேவை.`;
            action = `மண் ஈரப்பதத்தை ஆய்வு செய்யவும்; உச்ச ${maxT}°C வெப்பத்தில் மேல்மண் காய்ந்திருந்தால் லேசான பாசனம் செய்யவும்.`;
        } else if (lang === 'ml') {
            sub = 'ഈർപ്പവും താപനിലയും നിരീക്ഷിക്കുക';
            desc = `ഇപ്പോൾ ${curT}°C, ഇന്നത്തെ ഉയർന്ന താപനില ${maxT}°C (ഈർപ്പം ${avgHum}%)। നിരീക്ഷണം തുടരുക.`;
            action = `മണ്ണിലെ ഈർപ്പം പരിശോധിക്കുക; ${maxT}°C ചൂടിൽ മുകൾമണ്ണ് ഉണങ്ങിയാൽ ലഘുവായി നനയ്ക്കുക.`;
        } else if (lang === 'mr') {
            sub = 'ओलावा व तापमान निरीक्षण';
            desc = `सध्या ${curT}°C, आजचे कमाल ${maxT}°C (आर्द्रता ${avgHum}%)। नियमित लक्ष ठेवा.`;
            action = `मातीतील ओलावा तपासा; कमाल ${maxT}°C तापमानात वरची माती कोरडी असल्यास हलके सिंचन करा.`;
        } else {
            sub = 'Moisture & Temperature Watch';
            desc = `Now ${curT}°C, today's high ${maxT}°C (humidity ${avgHum}%). Regular crop monitoring warranted.`;
            action = `Inspect root-zone moisture; irrigate with protective light watering if top 5 cm soil is dry under ${maxT}°C high.`;
        }
    } else {
        badgeKey = 'LOW';
        badgeClass = 'status-pill-low';
        if (lang === 'kn') {
            sub = 'ಬೆಳೆಯ ಆರೋಗ್ಯ ಸಾಮಾನ್ಯವಾಗಿದೆ';
            desc = `ಪ್ರಸ್ತುತ ${curT}°C, ಇಂದಿನ ಗರಿಷ್ಠ ${maxT}°C, ತೇವಾಂಶ ${avgHum}% ಬೆಳವಣಿಗೆಗೆ ಪೂರಕವಾಗಿದೆ.`;
            action = `ಮಣ್ಣಿನ ತೇವಾಂಶ ಪರಿಶೀಲಿಸಿ; ಗರಿಷ್ಠ ${maxT}°C ಬಿಸಿಲಿನಲ್ಲಿ ಮೇಲ್ಮಣ್ಣು ಒಣಗಿದ್ದರೆ ಲಘು ನೀರು ಹಾಯಿಸಿ.`;
        } else if (lang === 'hi') {
            sub = 'सामान्य फसल स्वास्थ्य';
            desc = `वर्तमान ${curT}°C, आज का अधिकतम ${maxT}°C, नमी ${avgHum}% फसल विकास के लिए अनुकूल है।`;
            action = `मिट्टी की नमी जांचें; अधिकतम ${maxT}°C तापमान में ऊपरी सतह सूखी होने पर हल्की सिंचाई करें।`;
        } else if (lang === 'te') {
            sub = 'సాధారణ పంట ఆరోగ్యం';
            desc = `ప్రస్తుతం ${curT}°C, నేటి గరిష్టం ${maxT}°C, తేమ ${avgHum}% పంట పెరుగుదలకు అనుకూలంగా ఉంది.`;
            action = `నేల తేమను పరిశీలించండి; గరిష్ట ${maxT}°C వద్ద పైపొర ఆరిపోతే తేలికపాటి తడి ఇవ్వండి.`;
        } else if (lang === 'ta') {
            sub = 'வழக்கமான பயிர் வளர்ச்சி';
            desc = `தற்போது ${curT}°C, இன்றைய உச்சம் ${maxT}°C, ஈரப்பதம் ${avgHum}% ஆரோக்கியமான வளர்ச்சிக்கு உகந்தது.`;
            action = `மண் ஈரப்பதத்தை ஆய்வு செய்யவும்; உச்ச ${maxT}°C வெப்பத்தில் மேல்மண் காய்ந்திருந்தால் லேசான பாசனம் செய்யவும்.`;
        } else if (lang === 'ml') {
            sub = 'സാധാരണ വിള ആരോഗ്യം';
            desc = `ഇപ്പോൾ ${curT}°C, ഇന്നത്തെ ഉയർന്ന താപനില ${maxT}°C, ഈർപ്പം ${avgHum}% വളർച്ചയ്ക്ക് അനുകൂലമാണ്.`;
            action = `മണ്ണിലെ ഈർപ്പം പരിശോധിക്കുക; ${maxT}°C ചൂടിൽ മുകൾമണ്ണ് ഉണങ്ങിയാൽ ലഘുവായി നനയ്ക്കുക.`;
        } else if (lang === 'mr') {
            sub = 'सामान्य पीक आरोग्य';
            desc = `सध्या ${curT}°C, आजचे कमाल ${maxT}°C, आर्द्रता ${avgHum}% पीक वाढीसाठी पोषक आहे.`;
            action = `मातीतील ओलावा तपासा; कमाल ${maxT}°C तापमानात वरची माती कोरडी असल्यास हलके सिंचन करा.`;
        } else {
            sub = 'Normal Crop Health';
            desc = `Now ${curT}°C, today's high ${maxT}°C, humidity ${avgHum}% supporting steady growth.`;
            action = `Inspect root-zone moisture; irrigate with protective light watering if top 5 cm soil is dry under ${maxT}°C high.`;
        }
    }

    return {
        title: DICTIONARY.titles.cropAlerts[lang] || DICTIONARY.titles.cropAlerts.en,
        badge: DICTIONARY.badges[badgeKey]?.[lang] || badgeKey,
        badgeClass,
        sub,
        desc,
        action
    };
}

/**
 * Build Card 2: Weather & Rain Risk
 */
function buildWeatherRiskCard(rules, lang) {
    const { rain, wind, heat, telemetry } = rules;
    const r24 = rain.next24h;
    const r48 = rain.next48h;
    const curT = telemetry?.curTemp ?? 25;
    const maxT = heat.dayMaxTemp;

    let badgeKey = 'LOW';
    let badgeClass = 'status-pill-low';
    let sub = '';
    let desc = '';
    let action = '';

    if (rain.riskLevel === 'HIGH' || r24.totalMm >= 25) {
        badgeKey = 'HIGH';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ಭಾರೀ ಮಳೆಯ ಎಚ್ಚರಿಕೆ';
            desc = `ಅಂದಾಜು ಮಳೆ: ${r24.totalMm} mm (${r24.maxProb}% ಸಂಭವನೀಯತೆ). ಪ್ರಸ್ತುತ ${curT}°C, ಗರಿಷ್ಠ ${maxT}°C.`;
            action = 'ಬೇರುಗಳಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ತಕ್ಷಣವೇ ಜಮೀನಿನ ನೀರುಗಾಲುವೆಗಳನ್ನು ಸ್ವಚ್ಛಗೊಳಿಸಿ.';
        } else if (lang === 'hi') {
            sub = 'भारी बारिश की चेतावनी';
            desc = `अनुमानित वर्षा: ${r24.totalMm} मिमी (${r24.maxProb}% संभावना)। वर्तमान ${curT}°C, अधिकतम ${maxT}°C।`;
            action = 'खेतों में जलभराव रोकने के लिए तुरंत जल निकासी नालियों को साफ करें।';
        } else if (lang === 'te') {
            sub = 'భారీ వర్ష సూచన';
            desc = `అంచనా వర్షం: ${r24.totalMm} మి.మీ (${r24.maxProb}% అవకాశం). ప్రస్తుతం ${curT}°C, గరిష్టం ${maxT}°C.`;
            action = 'పొలంలో నీరు నిల్వకుండా వెంటనే డ్రైనేజీ కాలువలను శుభ్రం చేయండి.';
        } else if (lang === 'ta') {
            sub = 'கனமழை எச்சரிக்கை';
            desc = `எதிர்பார்க்கப்படும் மழை: ${r24.totalMm} மிமீ (${r24.maxProb}% வாய்ப்பு). தற்போது ${curT}°C, உச்சம் ${maxT}°C.`;
            action = 'வேர்ப்பகுதியில் நீர் தேங்குவதைத் தடுக்க உடனடியாக வடிகால் வாய்க்கால்களை சுத்தம் செய்யவும்.';
        } else if (lang === 'ml') {
            sub = 'കനത്ത മഴ മുന്നറിയിപ്പ്';
            desc = `പ്രതീക്ഷിക്കുന്ന മഴ: ${r24.totalMm} മി.മീ (${r24.maxProb}% സാധ്യത). ഇപ്പോൾ ${curT}°C, ഉയർന്നത് ${maxT}°C.`;
            action = 'വേരുകളിൽ വെള്ളം കെട്ടിനിൽക്കാതിരിക്കാൻ ഉടൻ തന്നെ നീരൊഴുക്ക് ചാലുകൾ വൃത്തിയാക്കുക.';
        } else if (lang === 'mr') {
            sub = 'मुसळधार पावसाचा इशारा';
            desc = `अंदाजित पाऊस: ${r24.totalMm} मिमी (${r24.maxProb}% शक्यता). सध्या ${curT}°C, कमाल ${maxT}°C.`;
            action = 'मुळांजवळ पाणी साचू नये म्हणून तातडीने शेतातील पाण्याचे चर स्वच्छ करा.';
        } else {
            sub = 'Heavy Rain Alert';
            desc = `Rainfall projected: ${r24.totalMm} mm (peak probability ${r24.maxProb}% expected ${r24.timeWindow}).`;
            action = 'Clear field drainage channels immediately to prevent root-zone waterlogging.';
        }
    } else if (wind.damageRisk) {
        badgeKey = 'HIGH';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ತೀವ್ರ ಬಿರುಗಾಳಿಯ ಎಚ್ಚರಿಕೆ';
            desc = `ಮುಂದಿನ 24-48 ಗಂಟೆಗಳಲ್ಲಿ ${wind.max48hKmH} km/h ಗೂ ಹೆಚ್ಚಿನ ಬಿರುಗಾಳಿ ಬೀಸುವ ಮುನ್ಸೂಚನೆ ಇದೆ.`;
            action = 'ಔಷಧ ಸಿಂಪಡಣೆ ಸ್ಥಗಿತಗೊಳಿಸಿ; ಕೃಷಿ ಸಲಕರಣೆಗಳನ್ನು ಸುರಕ್ಷಿತ ಸ್ಥಳದಲ್ಲಿರಿಸಿ.';
        } else if (lang === 'hi') {
            sub = 'तेज आंधी की चेतावनी';
            desc = `अगले 24-48 घंटों में ${wind.max48hKmH} किमी/घंटा से अधिक तेज हवाओं का पूर्वानुमान है।`;
            action = 'छिड़काव स्थगित करें और कमजोर संरचनाओं को सहारा दें।';
        } else if (lang === 'te') {
            sub = 'తీవ్ర గాలుల హెచ్చరిక';
            desc = `రాబోయే 24-48 గంటల్లో ${wind.max48hKmH} కి.మీ/గం కంటే ఎక్కువ వేగంతో బలమైన గాలులు వీస్తాయి.`;
            action = 'పిచికారీ పనులను నిలిపివేయండి మరియు పంటలకు రక్షణ కల్పించండి.';
        } else if (lang === 'ta') {
            sub = 'பலத்த காற்று எச்சரிக்கை';
            desc = `அடுத்த 24-48 மணி நேரத்தில் ${wind.max48hKmH} கிமீ/மணி வேகத்திற்கு மேல் பலத்த காற்று வீசக்கூடும்.`;
            action = 'தெளிப்பு பணிகளை நிறுத்திவிட்டு பயிர்களுக்கு பாதுகாப்பான ஆதரவு வழங்கவும்.';
        } else if (lang === 'ml') {
            sub = 'ശക്തമായ കാറ്റ് മുന്നറിയിപ്പ്';
            desc = `അടുത്ത 24-48 മണിക്കൂറിൽ ${wind.max48hKmH} കി.മീ/മണിക്കൂറിൽ കൂടുതൽ വേഗതയുള്ള കാറ്റിന് സാധ്യത.`;
            action = 'മരുന്ന് തളിക്കുന്നത് നിർത്തിവെക്കുക, വിളകൾക്ക് താങ്ങ് നൽകുക.';
        } else if (lang === 'mr') {
            sub = 'जोरदार वाऱ्याचा इशारा';
            desc = `पुढील 24-48 तासांत ${wind.max48hKmH} किमी/तासापेक्षा जास्त वेगाने वारे वाहण्याचा अंदाज आहे.`;
            action = 'फवारणीची कामे स्थगित करा आणि पिकांना आधार द्या.';
        } else {
            sub = 'High Wind Warning';
            desc = `Strong winds exceeding ${wind.max48hKmH} km/h forecast across the next 24-48 hours.`;
            action = 'Suspend foliar spray applications and secure vulnerable field structures.';
        }
    } else if (heat.heatLevel === 'SEVERE') {
        badgeKey = 'HIGH';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ಬಿಸಿಗಾಳಿ ಪರಿಸ್ಥಿತಿ';
            desc = `ಗರಿಷ್ಠ ತಾಪಮಾನವು ${heat.dayMaxTemp}°C ತಲುಪಲಿದ್ದು ಒಣ ಹವೆ ಇರಲಿದೆ.`;
            action = 'ಮಧ್ಯಾಹ್ನದ ಉರಿಬಿಸಿಲಿನಲ್ಲಿ (12 PM–3 PM) ಜಮೀನಿನ ಹೊರಾಂಗಣ ಕೆಲಸಗಳನ್ನು ಮುಂದೂಡಿ.';
        } else if (lang === 'hi') {
            sub = 'लू / भीषण गर्मी';
            desc = `अधिकतम तापमान ${heat.dayMaxTemp}°C तक जाने के साथ शुष्क मौसम रहेगा।`;
            action = 'दोपहर 12 से 3 बजे के बीच खुले खेत में भारी शारीरिक श्रम से बचें।';
        } else if (lang === 'te') {
            sub = 'వడగాల్పుల తీవ్రత';
            desc = `గరిష్ట ఉష్ణోగ్రత ${heat.dayMaxTemp}°C కి చేరుకుంటుంది, వాతావరణం పొడిగా ఉంటుంది.`;
            action = 'మధ్యాహ్నం 12 నుండి 3 గంటల వరకు బహిరంగ పనులను వాయిదా వేయండి.';
        } else if (lang === 'ta') {
            sub = 'வெப்ப அலை நிலை';
            desc = `அதிகபட்ச வெப்பநிலை ${heat.dayMaxTemp}°C வரை உயர்ந்து வறண்ட வானிலை நிலவும்.`;
            action = 'நண்பகல் 12 முதல் 3 மணி வரை திறந்தவெளிக் களப்பணிகளைத் தவிர்க்கவும்.';
        } else if (lang === 'ml') {
            sub = 'ഉഷ്ണതരംഗ സാഹചര്യം';
            desc = `ഉയർന്ന താപനില ${heat.dayMaxTemp}°C വരെ ഉയരാൻ സാധ്യതയുണ്ട്.`;
            action = 'ഉച്ചയ്ക്ക് 12 മുതൽ 3 മണി വരെയുള്ള കഠിനമായ വെയിലിൽ ജോലി ചെയ്യുന്നത് ഒഴിവാക്കുക.';
        } else if (lang === 'mr') {
            sub = 'उष्णतेची लाट';
            desc = `कमाल तापमान ${heat.dayMaxTemp}°C पर्यंत जाण्याची शक्यता असून हवामान कोरडे राहील.`;
            action = 'दुपारी 12 ते 3 दरम्यान उन्हात शेतीची कामे करणे टाळा.';
        } else {
            sub = 'Heatwave Conditions';
            desc = `Maximum temperature reaching ${heat.dayMaxTemp}°C with dry atmospheric conditions.`;
            action = 'Delay open-field labor during peak afternoon hours (12 PM–3 PM).';
        }
    } else if (rain.riskLevel === 'MODERATE' || r24.totalMm >= 3) {
        badgeKey = 'MODERATE';
        badgeClass = 'status-pill-moderate';
        if (lang === 'kn') {
            sub = 'ಸಾಧಾರಣ ಮಳೆಯ ಮುನ್ಸೂಚನೆ';
            desc = `ನಿರೀಕ್ಷಿತ ಮಳೆ: ${r24.totalMm} mm (${r24.maxProb}% ಸಾಧ್ಯತೆ). 24-48 ಗಂ ಮಳೆ: ${r48.totalMm} mm.`;
            action = 'ಕೇವಲ ಒಣ ವಾತಾವರಣದ ಸಮಯದಲ್ಲಿ ಮಾತ್ರ ಸಿಂಪಡಣೆ ಮತ್ತು ಗೊಬ್ಬರ ನೀಡುವುದನ್ನು ಯೋಜಿಸಿ.';
        } else if (lang === 'hi') {
            sub = 'मध्यम वर्षा की संभावना';
            desc = `अनुमानित वर्षा: ${r24.totalMm} मिमी (${r24.maxProb}% संभावना)। 24-48 घंटे: ${r48.totalMm} मिमी।`;
            action = 'केवल सूखे मौसम में ही दवा छिड़काव और खाद देने की योजना बनाएं।';
        } else if (lang === 'te') {
            sub = 'మోస్తరు వర్ష సూచన';
            desc = `అంచనా వర్షం: ${r24.totalMm} మి.మీ (${r24.maxProb}% అవకాశం). 24-48 గంటలు: ${r48.totalMm} మి.మీ.`;
            action = 'వర్షం లేని పొడి సమయాల్లో మాత్రమే మందుల పిచికారీ మరియు ఎరువుల వినియోగం చేయండి.';
        } else if (lang === 'ta') {
            sub = 'மிதமான மழை வாய்ப்பு';
            desc = `எதிர்பார்க்கப்படும் மழை: ${r24.totalMm} மிமீ (${r24.maxProb}% வாய்ப்பு). 24-48 மணி: ${r48.totalMm} மிமீ.`;
            action = 'உலர்ந்த வானிலை நிலவும் போது மட்டுமே தெளிப்பு மற்றும் உரமிடும் பணிகளை மேற்கொள்ளவும்.';
        } else if (lang === 'ml') {
            sub = 'മിതമായ മഴ സാധ്യത';
            desc = `പ്രതീക്ഷിക്കുന്ന മഴ: ${r24.totalMm} മി.മീ (${r24.maxProb}% സാധ്യത). 24-48 മണിക്കൂർ: ${r48.totalMm} മി.മീ.`;
            action = 'മഴയില്ലാത്ത വരണ്ട സമയങ്ങളിൽ മാത്രം മരുന്ന് തളിക്കലും വളപ്രയോഗവും നടത്തുക.';
        } else if (lang === 'mr') {
            sub = 'मध्यम पावसाचा अंदाज';
            desc = `अंदाजित पाऊस: ${r24.totalMm} मिमी (${r24.maxProb}% शक्यता). 24-48 तास: ${r48.totalMm} मिमी.`;
            action = 'फक्त कोरड्या हवामानातच फवारणी आणि खत देण्याचे नियोजन करा.';
        } else {
            sub = 'Light to Moderate Showers';
            desc = `Rainfall expected: ${r24.totalMm} mm (${r24.maxProb}% chance during ${r24.timeWindow}). 24-48h rain: ${r48.totalMm} mm.`;
            action = 'Plan spraying and fertilization only during verified dry intervals.';
        }
    } else {
        badgeKey = 'LOW';
        badgeClass = 'status-pill-low';
        if (lang === 'kn') {
            sub = 'ಸ್ಪಷ್ಟ ಮತ್ತು ಸ್ಥಿರ ಹವಾಮಾನ';
            desc = `ಕನಿಷ್ಠ ಮಳೆಯೊಂದಿಗೆ (<1 mm, ${r24.maxProb}% ಸಾಧ್ಯತೆ) ಒಣ ವಾತಾವರಣ. ಗರಿಷ್ಠ ತಾಪಮಾನ ${maxT}°C ಇರಲಿದೆ.`;
            action = 'ಕೊಯ್ಲು, ಕಳೆ ಕೀಳುವಿಕೆ ಮತ್ತು ಕ್ಷೇತ್ರ ಸಾಗಣೆಗೆ ಅತ್ಯಂತ ಅನುಕೂಲಕರ ಹವಾಮಾನ.';
        } else if (lang === 'hi') {
            sub = 'साफ और स्थिर मौसम';
            desc = `नाममात्र बारिश (<1 मिमी, ${r24.maxProb}% संभावना) के साथ सूखा मौसम। तापमान ${maxT}°C रहेगा।`;
            action = 'फसल कटाई, निराई-गुड़ाई और सामान्य कार्यों के लिए उत्तम मौसम।';
        } else if (lang === 'te') {
            sub = 'అనుకూల వాతావరణం';
            desc = `వర్షం లేని పొడి వాతావరణం (<1 మి.మీ, ${r24.maxProb}% అవకాశం). ఉష్ణోగ్రత ${maxT}°C స్థిరంగా ఉంటుంది.`;
            action = 'కోత, కలుపు తీత మరియు రవాణా పనులకు అత్యంత అనుకూల సమయం.';
        } else if (lang === 'ta') {
            sub = 'தெளிவான வானிலை';
            desc = `குறைந்த மழையுடன் (<1 மிமீ, ${r24.maxProb}% வாய்ப்பு) உலர்ந்த வானிலை. வெப்பநிலை ${maxT}°C ஆக இருக்கும்.`;
            action = 'அறுவடை, களையெடுத்தல் மற்றும் விளைபொருள் போக்குவரத்துக்கான சிறந்த நேரம்.';
        } else if (lang === 'ml') {
            sub = 'തെളിഞ്ഞ കാലാവസ്ഥ';
            desc = `കുറഞ്ഞ മഴ സാധ്യത (<1 മി.മീ, ${r24.maxProb}% സാധ്യത). താപനില ${maxT}°C ആയിരിക്കും.`;
            action = 'വിളവെടുപ്പ്, കളപറിക്കൽ എന്നിവയ്ക്ക് ഏറ്റവും അനുയോജ്യമായ കാലാവസ്ഥ.';
        } else if (lang === 'mr') {
            sub = 'निरभ्र व स्थिर हवामान';
            desc = `अत्यल्प पावसाची शक्यता (<1 मिमी, ${r24.maxProb}% शक्यता). तापमान ${maxT}°C स्थिर राहील.`;
            action = 'पीक कापणी, खुरपणी आणि वाहतूक कामांसाठी अतिशय अनुकूल हवामान.';
        } else {
            sub = 'Clear & Stable Skies';
            desc = `Dry conditions with minimal rain (<1 mm, ${r24.maxProb}% prob). Next 48h stable at ${maxT}°C.`;
            action = 'Favorable weather window for harvesting, intercultural weeding, and field transport.';
        }
    }

    return {
        title: DICTIONARY.titles.weatherRisk[lang] || DICTIONARY.titles.weatherRisk.en,
        badge: DICTIONARY.badges[badgeKey]?.[lang] || badgeKey,
        badgeClass,
        sub,
        desc,
        action
    };
}

/**
 * Build Card 3: Recommended Action
 */
function buildRecActionCard(rules, lang) {
    const { rain, wind, heat, spraying_window, humidity_disease } = rules;
    let badgeKey = 'RECOMMENDED';
    let badgeClass = 'status-pill-action';
    let sub = '';
    let desc = '';
    let action = '';

    const hasSpray = spraying_window && spraying_window.hasWindow;
    const spraySummary = formatLocalizedSpraySummary(spraying_window, lang);

    if (rain.riskLevel === 'HIGH' || rain.next24h.totalMm >= 25) {
        badgeKey = 'URGENT';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ನೀರು ಹರಿಯುವಿಕೆ ಮತ್ತು ರಕ್ಷಣೆ';
            desc = `24 ಗಂಟೆಗಳಲ್ಲಿ ${rain.next24h.totalMm} mm ಮಳೆಯಾಗುವ ಮುನ್ಸೂಚನೆ ಇದೆ. ನೀರಾವರಿ ಸಂಪೂರ್ಣ ರದ್ದುಮಾಡಿ.`;
            action = 'ಸಿಂಪಡಣೆಗೆ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ. ತಗ್ಗು ಪ್ರದೇಶಗಳಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಕಾಲುವೆಗಳನ್ನು ತೆರೆಯಿರಿ ಮತ್ತು ಕೊಯ್ಲು ಮಾಡಿದ ಬೆಳೆ ರಕ್ಷಿಸಿ.';
        } else if (lang === 'hi') {
            sub = 'जल निकासी और फसल सुरक्षा';
            desc = `24 घंटों में ${rain.next24h.totalMm} मिमी बारिश का अनुमान है। सिंचाई पूरी तरह रोकें।`;
            action = 'सुरक्षित छिड़काव विंडो नहीं है। खेत में पानी जमा न होने दें और कटी फसल को ढकें।';
        } else if (lang === 'te') {
            sub = 'నీటి పారుదల మరియు రక్షణ';
            desc = `24 గంటల్లో ${rain.next24h.totalMm} మి.మీ వర్ష సూచన. నీటిపారుదల నిలిపివేయండి.`;
            action = 'స్ప్రేయింగ్ సమయం లేదు. పొలంలో నీరు నిల్వకుండా డ్రైనేజీ కాలువలు తెరవండి.';
        } else if (lang === 'ta') {
            sub = 'வடிகால் மற்றும் பயிர் பாதுகாப்பு';
            desc = `24 மணி நேரத்தில் ${rain.next24h.totalMm} மிமீ மழை எதிர்பார்க்கப்படுகிறது. பாசனத்தை நிறுத்துங்கள்.`;
            action = 'பாதுகாப்பான தெளிப்பு நேரம் இல்லை. நீர் தேங்காமல் வடிகால் அமைக்கவும்.';
        } else if (lang === 'ml') {
            sub = 'നീരൊഴുക്കും വിള സംരക്ഷണവും';
            desc = `24 മണിക്കൂറിൽ ${rain.next24h.totalMm} മി.മീ മഴ പ്രവചിക്കുന്നു. നനയ്ക്കൽ നിർത്തുക.`;
            action = 'മരുന്ന് തളിക്കാൻ സമയമില്ല. വെള്ളക്കെട്ട് ഒഴിവാക്കാൻ ചാലുകൾ തുറക്കുക.';
        } else if (lang === 'mr') {
            sub = 'पाण्याचा निचरा व पीक संरक्षण';
            desc = `24 तासांत ${rain.next24h.totalMm} मिमी पावसाचा अंदाज आहे. सिंचन पूर्ण थांबवा.`;
            action = 'फवारणीसाठी सुरक्षित वेळ नाही. शेतात पाणी साचू नये म्हणून निचरा चर उघडा.';
        } else {
            sub = 'Drainage & Sheltering';
            desc = `Heavy rainfall forecasted (${rain.next24h.totalMm} mm). Suspend all irrigation immediately.`;
            action = 'No safe spray window. Clear perimeter drainage channels and safely shelter harvested produce.';
        }
    } else if (wind.damageRisk) {
        badgeKey = 'CAUTION';
        badgeClass = 'status-pill-high';
        if (lang === 'kn') {
            sub = 'ಗಾಳಿಯ ರಕ್ಷಣೆ ಮತ್ತು ಆಸರೆ';
            desc = `ಗಾಳಿಯ ವೇಗ ${wind.max48hKmH} km/h ಮೀರಲಿದೆ.`;
            action = 'ಸಿಂಪಡಣೆಗೆ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ (ಬಿರುಗಾಳಿ). ಎಲ್ಲಾ ಔಷಧ ಸಿಂಪಡಣೆಯನ್ನು ಮುಂದೂಡಿ ಮತ್ತು ಎತ್ತರದ ಬೆಳೆಗಳಿಗೆ ಆಸರೆ ನೀಡಿ.';
        } else if (lang === 'hi') {
            sub = 'हवा से सुरक्षा';
            desc = `हवा की गति ${wind.max48hKmH} किमी/घंटा से अधिक रहने का अनुमान है।`;
            action = 'तेज हवा के कारण कोई सुरक्षित छिड़काव विंडो नहीं है। सभी छिड़काव तुरंत स्थगित करें।';
        } else if (lang === 'te') {
            sub = 'గాలి రక్షణ';
            desc = `గాలి వేగం ${wind.max48hKmH} కి.మీ/గం దాటుతుంది.`;
            action = 'సురక్షిత స్ప్రేయింగ్ సమయం లేదు. అన్ని రసాయన స్ప్రేయింగ్‌లను వాయిదా వేయండి.';
        } else if (lang === 'ta') {
            sub = 'காற்று பாதுகாப்பு';
            desc = `காற்றின் வேகம் ${wind.max48hKmH} கிமீ/மணி தாண்டும்.`;
            action = 'பாதுகாப்பான தெளிப்பு நேரம் இல்லை. அனைத்து தெளிப்புகளையும் ஒத்திவைக்கவும்.';
        } else if (lang === 'ml') {
            sub = 'കാറ്റിൽ നിന്നുള്ള സംരക്ഷണം';
            desc = `കാറ്റിന്റെ വേഗത ${wind.max48hKmH} കി.മീ/മണിക്കൂർ കവിയും.`;
            action = 'മരുന്ന് തളിക്കാൻ സമയമില്ല. ശക്തമായ കാറ്റ് കാരണം മരുന്ന് തളിക്കൽ മാറ്റിവെക്കുക.';
        } else if (lang === 'mr') {
            sub = 'वाऱ्यापासून संरक्षण';
            desc = `वाऱ्याचा वेग ${wind.max48hKmH} किमी/तास ओलांडेल.`;
            action = 'सुरक्षित फवारणी वेळ नाही. सर्व रासायनिक फवारण्या तात्काळ पुढे ढकला.';
        } else {
            sub = 'Wind Protection & Staking';
            desc = `High wind speeds peaking at ${wind.max48hKmH} km/h.`;
            action = 'No safe spray window due to wind. Postpone all chemical spraying and secure support stakes.';
        }
    } else if (heat.heatLevel === 'SEVERE') {
        badgeKey = 'RECOMMENDED';
        badgeClass = 'status-pill-moderate';
        if (lang === 'kn') {
            sub = 'ಶಾಖ ನಿರ್ವಹಣೆ ಮತ್ತು ನೀರಾವರಿ';
            desc = `ತಾಪಮಾನವು ${heat.dayMaxTemp}°C ವರೆಗೆ ತಲುಪಲಿದೆ.`;
            action = hasSpray
                ? `ಬೆಳಗ್ಗೆ 8:00 ಗಂಟೆಯ ಮೊದಲು ನೀರು ಹಾಯಿಸಿ. ಸಿಂಪಡಣೆಗೆ ಸಮಯ: ${spraySummary}.`
                : 'ಬೆಳಗ್ಗೆ 8:00 ಗಂಟೆಯ ಮೊದಲು ನೀರು ಹಾಯಿಸಿ ತೇವಾಂಶ ಸಂರಕ್ಷಿಸಿ. ತೀವ್ರ ಶಾಖದಲ್ಲಿ ಸಿಂಪಡಣೆಗೆ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ.';
        } else if (lang === 'hi') {
            sub = 'ताप प्रबंधन और सिंचाई';
            desc = `तापमान ${heat.dayMaxTemp}°C तक पहुंचने की संभावना है।`;
            action = hasSpray
                ? `सुबह 8:00 बजे से पहले हल्की सिंचाई करें। छिड़काव समय: ${spraySummary}।`
                : 'सुबह 8:00 बजे से पहले हल्की सिंचाई करें। अत्यधिक गर्मी में छिड़काव के लिए सुरक्षित समय नहीं है।';
        } else if (lang === 'te') {
            sub = 'ఉష్ణోగ్రత నిర్వహణ';
            desc = `ఉష్ణోగ్రత ${heat.dayMaxTemp}°C కి చేరుకుంటుంది.`;
            action = hasSpray
                ? `ఉదయం 8:00 లోపు తేలికపాటి తడులు ఇవ్వండి. స్ప్రేయింగ్ సమయం: ${spraySummary}.`
                : 'ఉదయం 8:00 లోపు తడులు ఇవ్వండి. అధిక వేడిలో స్ప్రేయింగ్ సమయం లేదు.';
        } else if (lang === 'ta') {
            sub = 'வெப்ப மேலாண்மை';
            desc = `வெப்பநிலை ${heat.dayMaxTemp}°C வரை எட்டும்.`;
            action = hasSpray
                ? `காலை 8:00 மணிக்குள் பாசனம் செய்யவும். தெளிப்பு நேரம்: ${spraySummary}.`
                : 'காலை 8:00 மணிக்குள் பாசனம் செய்யவும். அதிக வெப்பத்தில் பாதுகாப்பான தெளிப்பு நேரம் இல்லை.';
        } else if (lang === 'ml') {
            sub = 'ചൂട് നിയന്ത്രണം';
            desc = `താപനില ${heat.dayMaxTemp}°C വരെ എത്തും.`;
            action = hasSpray
                ? `രാവിലെ 8:00 ന് മുൻപ് നനയ്ക്കുക. മരുന്ന് തളിക്കൽ സമയം: ${spraySummary}.`
                : 'രാവിലെ 8:00 ന് മുൻപ് നനയ്ക്കുക. കഠിനമായ ചൂടിൽ മരുന്ന് തളിക്കാൻ സമയമില്ല.';
        } else if (lang === 'mr') {
            sub = 'उष्णता व्यवस्थापन';
            desc = `तापमान ${heat.dayMaxTemp}°C पर्यंत पोहोचेल.`;
            action = hasSpray
                ? `सकाळी 8:00 पूर्वी हलके सिंचन करा. फवारणी वेळ: ${spraySummary}.`
                : 'सकाळी 8:00 पूर्वी हलके सिंचन करा. कडक उन्हात फवारणीसाठी सुरक्षित वेळ नाही.';
        } else {
            sub = 'Heat & Moisture Preservation';
            desc = `Elevated thermal stress with daytime highs of ${heat.dayMaxTemp}°C.`;
            action = hasSpray
                ? `Irrigate early morning before 8:00 AM. Spray window: ${spraySummary}.`
                : 'Irrigate early morning before 8:00 AM. No safe spraying window during extreme thermal stress.';
        }
    } else if (humidity_disease && humidity_disease.diseaseLevel === 'HIGH') {
        badgeKey = 'RECOMMENDED';
        badgeClass = 'status-pill-action';
        if (lang === 'kn') {
            sub = 'ರೋಗ ನಿಯಂತ್ರಣ ಮತ್ತು ಸಿಂಪಡಣೆ';
            desc = `ಹೆಚ್ಚಿನ ಶಿಲೀಂಧ್ರ ಬೀಜಕಗಳ ಅಪಾಯ (${humidity_disease.avgHumidity}% ತೇವಾಂಶ).`;
            action = hasSpray
                ? `ಅನುಕೂಲಕರ ಸಮಯ (${spraySummary}) ಬಳಸಿಕೊಂಡು ರೋಗ ತಡೆಗಟ್ಟುವ ಸಿಂಪಡಣೆ ಕೈಗೊಳ್ಳಿ.`
                : 'ಶಿಲೀಂಧ್ರ ರೋಗದ ತೀವ್ರ ಅಪಾಯ. ತಗ್ಗು ಎಲೆಗಳನ್ನು ಪರೀಕ್ಷಿಸಿ ಮತ್ತು ರೋಗಪೀಡಿತ ಎಲೆಗಳನ್ನು ತೆಗೆಯಿರಿ.';
        } else if (lang === 'hi') {
            sub = 'रोग नियंत्रण और छिड़काव';
            desc = `फफूंद बीजाणुओं का उच्च जोखिम (${humidity_disease.avgHumidity}% नमी)।`;
            action = hasSpray
                ? `अनुकूल समय (${spraySummary}) का उपयोग कर रोगरोधी छिड़काव करें।`
                : 'रोग का गंभीर खतरा। निचली पत्तियों की जांच करें और संक्रमित पत्तियां हटाएं।';
        } else if (lang === 'te') {
            sub = 'తెగుళ్ల నివారణ మరియు స్ప్రేయింగ్';
            desc = `ఫంగల్ స్పోర్ ప్రమాదం (${humidity_disease.avgHumidity}% తేమ).`;
            action = hasSpray
                ? `స్ప్రేయింగ్ సమయం (${spraySummary}) ఉపయోగించి నివారణ మందులు పిచికారీ చేయండి.`
                : 'తెగుళ్ల ముప్పు ఎక్కువ. ఆకుల అడుగు భాగాన్ని పరిశీలించండి.';
        } else if (lang === 'ta') {
            sub = 'நோய் கட்டுப்பாடு மற்றும் தெளிப்பு';
            desc = `பூஞ்சை வித்து ஆபத்து (${humidity_disease.avgHumidity}% ஈரப்பதம்).`;
            action = hasSpray
                ? `சாதகமான நேரத்தைப் பயன்படுத்தி (${spraySummary}) தடுப்பு தெளிப்பு மேற்கொள்ளவும்.`
                : 'நோய் ஆபத்து அதிகம். பாதிக்கப்பட்ட இலைகளை அகற்றவும்.';
        } else if (lang === 'ml') {
            sub = 'രോഗനിയന്ത്രണവും മരുന്ന് തളിക്കലും';
            desc = `ഫംഗസ് രോഗസാധ്യത (${humidity_disease.avgHumidity}% ഈർപ്പം).`;
            action = hasSpray
                ? `അനുകൂല സമയം (${spraySummary}) പ്രയോജനപ്പെടുത്തി പ്രതിരോധ മരുന്ന് തളിക്കുക.`
                : 'രോഗസാധ്യത കൂടുതൽ. ഇലകളുടെ അടിഭാഗം പരിശോധിക്കുക.';
        } else if (lang === 'mr') {
            sub = 'रोग नियंत्रण आणि फवारणी';
            desc = `बुरशीजन्य रोगाचा धोका (${humidity_disease.avgHumidity}% आर्द्रता).`;
            action = hasSpray
                ? `अनुकूल वेळेचा (${spraySummary}) वापर करून प्रतिबंधक फवारणी करा.`
                : 'रोगाचा धोका जास्त. खालच्या पानांची तपासणी करा.';
        } else {
            sub = 'Disease Prevention & Interculture';
            desc = `Elevated fungal spore risk (${humidity_disease.avgHumidity}% humidity).`;
            action = hasSpray
                ? `Utilize safe spray window (${spraySummary}) for preventive disease protection and lower canopy scouting.`
                : 'High disease risk. Inspect lower canopy and remove affected foliage under dry soil conditions.';
        }
    } else {
        badgeKey = 'RECOMMENDED';
        badgeClass = 'status-pill-action';
        if (lang === 'kn') {
            sub = 'ಕೃಷಿ ಕೆಲಸಗಳು ಮತ್ತು ಸಿಂಪಡಣೆ';
            desc = hasSpray 
                ? `ಸಿಂಪಡಣೆಗೆ ಅನುಕೂಲಕರ ಸಮಯ: ${spraySummary}` 
                : `ಸ್ಥಿರ ವಾತಾವರಣ, ಆದರೆ ${spraySummary}.`;
            action = hasSpray
                ? `ಅನುಕೂಲಕರ ಸಮಯ (${spraySummary}) ಬಳಸಿಕೊಂಡು ಅಗತ್ಯ ಸಿಂಪಡಣೆ ಮತ್ತು ಕಳೆ ಕೀಳುವಿಕೆ ಕೈಗೊಳ್ಳಿ.`
                : 'ಸಿಂಪಡಣೆಗೆ ಸುರಕ್ಷಿತ ಸಮಯವಿಲ್ಲ. ಒಣ ಮಣ್ಣಿನಲ್ಲಿ ಕಳೆ ತೆಗೆಯುವಿಕೆ ಮತ್ತು ಅಂತರಬೇಸಾಯ ಕಾರ್ಯಗಳನ್ನು ಕೈಗೊಳ್ಳಿ.';
        } else if (lang === 'hi') {
            sub = 'निराई-गुड़ाई और छिड़काव';
            desc = hasSpray
                ? `छिड़काव हेतु अनुकूल समय: ${spraySummary}`
                : `स्थिर मौसम, लेकिन ${spraySummary}।`;
            action = hasSpray
                ? `अनुकूल समय (${spraySummary}) का उपयोग कर आवश्यक छिड़काव और निराई करें।`
                : 'छिड़काव न करें। सूखी मिट्टी में निराई-गुड़ाई और सामान्य कृषि कार्य करें।';
        } else if (lang === 'te') {
            sub = 'వ్యవసాయ పనులు మరియు స్ప్రేయింగ్';
            desc = hasSpray
                ? `స్ప్రేయింగ్ కోసం అనుకూల సమయం: ${spraySummary}`
                : `అనుకూల వాతావరణం, కానీ ${spraySummary}.`;
            action = hasSpray
                ? `అనుకూల సమయం (${spraySummary}) ఉపయోగించి అవసరమైన స్ప్రేయింగ్ మరియు కలుపు తీత చేపట్టండి.`
                : 'స్ప్రేయింగ్ చేయవద్దు. పొడి నేలలో కలుపు తీత మరియు అంతర సేద్యం చేపట్టండి.';
        } else if (lang === 'ta') {
            sub = 'வேளாண் பணிகள் மற்றும் தெளிப்பு';
            desc = hasSpray
                ? `தெளிப்பதற்கு சாதகமான நேரம்: ${spraySummary}`
                : `நிலையான வானிலை, ஆனால் ${spraySummary}.`;
            action = hasSpray
                ? `சாதகமான நேரத்தைப் பயன்படுத்தி (${spraySummary}) தேவையான தெளிப்பு மற்றும் களையெடுத்தல் பணிகளை மேற்கொள்ளவும்.`
                : 'தெளிப்பு செய்ய வேண்டாம். உலர்ந்த மண்ணில் களையெடுத்தல் பணிகளை மேற்கொள்ளவும்.';
        } else if (lang === 'ml') {
            sub = 'കൃഷിപ്പണികളും മരുന്ന് തളിക്കലും';
            desc = hasSpray
                ? `മരുന്ന് തളിക്കാൻ അനുകൂല സമയം: ${spraySummary}`
                : `സ്ഥിരമായ കാലാവസ്ഥ, എങ്കിലും ${spraySummary}.`;
            action = hasSpray
                ? `അനുകൂല സമയം (${spraySummary}) പ്രയോജനപ്പെടുത്തി ആവശ്യമായ മരുന്ന് തളിക്കലും കളപറിക്കലും നടത്തുക.`
                : 'മരുന്ന് തളിക്കരുത്. ഉണങ്ങിയ മണ്ണിൽ കളപറിക്കലും മറ്റ് കൃഷിപ്പണികളും ചെയ്യുക.';
        } else if (lang === 'mr') {
            sub = 'कृषी कार्ये आणि फवारणी';
            desc = hasSpray
                ? `फवारणीसाठी अनुकूल वेळ: ${spraySummary}`
                : `स्थिर हवामान, पण ${spraySummary}.`;
            action = hasSpray
                ? `अनुकूल वेळेचा (${spraySummary}) वापर करून आवश्यक फवारणी आणि खुरपणी करा.`
                : 'फवारणी करू नका. कोरड्या जमिनीत खुरपणी आणि मशाగतीची कामे करा.';
        } else {
            sub = 'Interculture & Spray Operations';
            desc = hasSpray
                ? `Favorable window: ${spraySummary}`
                : `Stable dry weather, but ${spraySummary}.`;
            action = hasSpray
                ? `Utilize safe spray window (${spraySummary}) for required spraying and intercultural weeding.`
                : 'No safe spray window. Conduct intercultural weeding and manual hoeing under dry soil conditions.';
        }
    }

    return {
        title: DICTIONARY.titles.recAction[lang] || DICTIONARY.titles.recAction.en,
        badge: DICTIONARY.badges[badgeKey]?.[lang] || badgeKey,
        badgeClass,
        sub,
        desc,
        action
    };
}

/**
 * Generate localized mini row information
 */
function buildLocalizedMiniRow(rules, lang) {
    const r24 = rules.rain?.next24h || { totalMm: 0, maxProb: 0 };
    const r48 = rules.rain?.next48h || { totalMm: 0, maxProb: 0 };
    const spw = rules.spraying_window;

    const lbl24 = {
        en: '24h Rain:', hi: '24 घंटे में बारिश:', kn: '24 ಗಂಟೆ ಮಳೆ:',
        te: '24 గంటల వర్షం:', ta: '24 மணி நேர மழை:', ml: '24 മണിക്കൂർ മഴ:', mr: '24 तासांतील पाऊस:'
    }[lang] || '24h Rain:';

    const lbl48 = {
        en: '24-48h Rain:', hi: '24-48 घंटे में बारिश:', kn: '24-48 ಗಂಟೆ ಮಳೆ:',
        te: '24-48 గంటల వర్షం:', ta: '24-48 மணி நேர மழை:', ml: '24-48 മണിക്കൂർ മഴ:', mr: '24-48 तासांतील पाऊस:'
    }[lang] || '24-48h Rain:';

    const lblSpw = {
        en: 'Spray Window:', hi: 'छिड़काव विंडो:', kn: 'ಸಿಂಪಡಣೆ ಸಮಯ:',
        te: 'స్ప్రేయింగ్ సమయం:', ta: 'தெளிப்பு நேரம்:', ml: 'മരുന്ന് തളിക്കൽ സമയം:', mr: 'फवारणी वेळ:'
    }[lang] || 'Spray Window:';

    return {
        lbl24,
        val24: `${r24.totalMm} mm (${r24.maxProb}% prob)`,
        lbl48,
        val48: `${r48.totalMm} mm (${r48.maxProb}% prob)`,
        lblSpw,
        valSpw: formatLocalizedSpraySummary(spw, lang)
    };
}

/**
 * Generate full localized cards bundle for all 7 languages
 */
function generateAdvisoryCards(rules) {
    const languages = ['en', 'hi', 'kn', 'te', 'ta', 'ml', 'mr'];
    const bundle = {};

    languages.forEach(lang => {
        const c1 = buildCropAlertCard(rules, lang);
        const c2 = buildWeatherRiskCard(rules, lang);
        const c3 = buildRecActionCard(rules, lang);
        const mini = buildLocalizedMiniRow(rules, lang);

        bundle[lang] = {
            card1: c1,
            card2: c2,
            card3: c3,
            miniRow: mini,
            cropAlerts: c1,
            weatherRisk: c2,
            recAction: c3
        };
    });

    return bundle;
}

module.exports = {
    generateAdvisoryCards,
    buildCropAlertCard,
    buildWeatherRiskCard,
    buildRecActionCard,
    formatLocalizedSpraySummary,
    DICTIONARY
};
