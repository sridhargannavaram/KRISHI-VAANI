/**
 * KRISHI VAANI — Multilingual Voice Assistant, Retry & YouTube Recommendations Module
 * Enhances #chatbot-widget cleanly without duplicating backend/voice services or overlapping cards.
 */
(function (window, document) {
    'use strict';

    // Photo upload diagnosis is disabled by default unless explicitly enabled by config
    const ENABLE_PHOTO_DIAGNOSIS = Boolean(window.KV_ENABLE_PHOTO_DIAGNOSIS);

    const SPEECH_LOCALE = {
        en: 'en-IN',
        kn: 'kn-IN',
        te: 'te-IN',
        hi: 'hi-IN',
        ta: 'ta-IN',
        ml: 'ml-IN',
        mr: 'mr-IN'
    };

    const CHAT_UI_I18N = {
        en: {
            chatTitle: 'Krishi AI',
            langName: 'English',
            listening: 'Listening in English... Ask your question.',
            micStopped: 'Sending your voice question...',
            micDenied: 'Microphone permission denied. Please allow mic access in browser settings.',
            micUnsupported: 'Voice input is not supported in this browser. Please type your question.',
            micNoSpeech: 'No speech detected. Please speak clearly near your microphone.',
            micAudioCapture: 'No active microphone found on this device.',
            micNetwork: 'Speech service network error. Check internet or type your question.',
            micError: 'Could not capture voice. Please try again.',
            voiceUnavailable: 'Voice playback is unavailable for English on your browser right now.',
            emptyMsgHint: 'Please type or speak a farming question first.',
            signInRequired: 'Please log in to ask Krishi AI.',
            networkError: 'Could not reach Krishi AI. Please check your connection or try again.',
            timeoutError: 'Krishi AI took too long to respond. Please tap Retry.',
            serverError: 'Krishi AI service is temporarily busy. Please tap Retry.',
            rateLimitError: 'Too many questions asked. Please wait a moment and tap Retry.',
            emptyReplyError: 'No clear reply was received. Please tap Retry or rephrase your question.',
            fallbackNotice: 'AI is busy right now — showing safe offline farming advice.',
            aiSourceBadge: 'Live AI',
            cachedSourceBadge: 'AI (Cached)',
            retryBtn: 'Retry',
            play: 'Listen',
            loadingAudio: 'Loading...',
            pause: 'Pause',
            resume: 'Resume',
            stop: 'Stop',
            ytHeading: 'Recommended Videos for Your Question',
            ytLoading: 'Finding helpful farming videos...',
            ytWatch: 'Watch Video',
            ytUnavailable: 'No relevant YouTube videos available right now.',
            ytQuotaError: 'YouTube video recommendations are temporarily busy. Please try again later.',
            ytError: 'Could not load YouTube videos right now. Your text answer is still ready.',
            ytNotConfigured: 'YouTube video recommendations are currently unavailable.',
            greeting: 'Hello! I am your Krishi AI Advisor. How can I help you?',
            placeholder: 'Ask about crops, weather...',
            autoSpeakOn: 'Auto-read',
            autoSpeakTitle: 'Automatically read replies aloud',
            clearChatTitle: 'Clear chat history',
            photoBtnTitle: 'Upload leaf photo for diagnosis',
            photoInvalidType: 'Please select a JPG, PNG, or WEBP crop photo.',
            photoTooLarge: 'Photo exceeds 5 MB limit. Please choose a smaller image.',
            photoUserLabel: 'Leaf photo scan',
            helpfulYes: 'Helpful',
            helpfulNo: 'Needs improvement',
            chipPest: '{crop} Pests',
            chipPestQ: 'How can I control pests in {crop} crops?',
            chipSpray: 'Spray Today?',
            chipSprayQ: 'Is today good for pesticide spraying based on weather?',
            chipFert: '{crop} Care',
            chipFertQ: 'What fertilizer and watering schedule is best for {crop}?',
            chipPrice: '{crop} Price',
            chipPriceQ: 'What is the current mandi price for {crop}?'
        },
        kn: {
            chatTitle: 'ಕೃಷಿ AI',
            langName: 'ಕನ್ನಡ',
            listening: 'ಕನ್ನಡದಲ್ಲಿ ಕೇಳಲಾಗುತ್ತಿದೆ... ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ.',
            micStopped: 'ನಿಮ್ಮ ಧ್ವನಿ ಪ್ರಶ್ನೆಯನ್ನು ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...',
            micDenied: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಅನುಮತಿಸಿ.',
            micUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಇನ್‌ಪುಟ್ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ.',
            micNoSpeech: 'ಯಾವುದೇ ಧ್ವನಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮೈಕ್ ಹತ್ತಿರ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
            micAudioCapture: 'ಈ ಸಾಧನದಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಕಂಡುಬಂದಿಲ್ಲ.',
            micNetwork: 'ಧ್ವನಿ ಸೇವೆಯ ನೆಟ್‌ವರ್ಕ್ ದೋಷ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ.',
            micError: 'ಧ್ವನಿ ರೆಕಾರ್ಡ್ ಆಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            voiceUnavailable: 'ಪ್ರಸ್ತುತ ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಕನ್ನಡ ಧ್ವನಿ ಪ್ಲೇಬ್ಯಾಕ್ ಲಭ್ಯವಿಲ್ಲ.',
            emptyMsgHint: 'ದಯವಿಟ್ಟು ಮೊದಲು ಕೃಷಿ ಪ್ರಶ್ನೆಯನ್ನು ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮಾತನಾಡಿ.',
            signInRequired: 'ಕೃಷಿ AI ಬಳಸಲು ದಯವಿಟ್ಟು ಲಾಗಿನ್ ಆಗಿ.',
            networkError: 'ಕೃಷಿ AI ಸರ್ವರ್‌ಗೆ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            timeoutError: 'ಕೃಷಿ AI ಉತ್ತರಿಸಲು ಹೆಚ್ಚು ಸಮಯ ತೆಗೆದುಕೊಂಡಿತು. ದಯವಿಟ್ಟು ಮರುಪ್ರಯತ್ನಿಸಿ.',
            serverError: 'AI ಸೇವೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಬ್ಯುಸಿಯಾಗಿದೆ. ದಯವಿಟ್ಟು ಮರುಪ್ರಯತ್ನಿಸಿ.',
            rateLimitError: 'ಹೆಚ್ಚು ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯ ಕಾದು ಮರುಪ್ರಯತ್ನಿಸಿ.',
            emptyReplyError: 'ಸ್ಪಷ್ಟ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮರುಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಪ್ರಶ್ನೆಯನ್ನು ಬದಲಿಸಿ.',
            fallbackNotice: 'AI ಪ್ರಸ್ತುತ ಬ್ಯುಸಿಯಾಗಿದೆ — ಸುರಕ್ಷಿತ ಪ್ರಾಥಮಿಕ ಕೃಷಿ ಸಲಹೆ ತೋರಿಸಲಾಗುತ್ತಿದೆ.',
            aiSourceBadge: 'ಲೈವ್ AI',
            cachedSourceBadge: 'AI (ಸಂಗ್ರಹಿತ)',
            retryBtn: 'ಮರುಪ್ರಯತ್ನಿಸಿ',
            play: 'ಕೇಳಿ',
            loadingAudio: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
            pause: 'ವಿರಾಮ',
            resume: 'ಮುಂದುವರಿಸಿ',
            stop: 'ನಿಲ್ಲಿಸಿ',
            ytHeading: 'ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಸಂಬಂಧಿಸಿದ ವೀಡಿಯೊಗಳು',
            ytLoading: 'ಕೃಷಿ ವೀಡಿಯೊಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...',
            ytWatch: 'ವೀಡಿಯೊ ನೋಡಿ',
            ytUnavailable: 'ಈ ಪ್ರಶ್ನೆಗೆ ಸೂಕ್ತ ಯೂಟ್ಯೂಬ್ ವೀಡಿಯೊಗಳು ಲಭ್ಯವಿಲ್ಲ.',
            ytQuotaError: 'ಯೂಟ್ಯೂಬ್ ವೀಡಿಯೊ ಸೇವೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಬ್ಯುಸಿಯಾಗಿದೆ. ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
            ytError: 'ಯೂಟ್ಯೂಬ್ ವೀಡಿಯೊಗಳನ್ನು ಈಗ ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.',
            ytNotConfigured: 'ಪ್ರಸ್ತುತ ವೀಡಿಯೊ ಶಿಫಾರಸುಗಳು ಲಭ್ಯವಿಲ್ಲ.',
            greeting: 'ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಕೃಷಿ AI ಸಲಹೆಗಾರ. ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ?',
            placeholder: 'ಬೆಳೆಗಳು, ಹವಾಮಾನದ ಬಗ್ಗೆ ಕೇಳಿ...',
            autoSpeakOn: 'ಸ್ವಯಂ ಧ್ವನಿ',
            autoSpeakTitle: 'ಉತ್ತರಗಳನ್ನು ತಾನಾಗಿಯೇ ಓದು',
            clearChatTitle: 'ಚಾಟ್ ಅಳಿಸಿ',
            photoBtnTitle: 'ರೋಗ ಪರೀಕ್ಷೆಗೆ ಎಲೆಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
            photoInvalidType: 'ದಯವಿಟ್ಟು JPG, PNG ಅಥವಾ WEBP ಬೆಳೆ ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿ.',
            photoTooLarge: 'ಫೋಟೋ ಗಾತ್ರ 5 MB ಗಿಂತ ಹೆಚ್ಚಾಗಿದೆ.',
            photoUserLabel: 'ಎಲೆ ಫೋಟೋ ಪರೀಕ್ಷೆ',
            helpfulYes: 'ಉಪಯುಕ್ತ',
            helpfulNo: 'ಸುಧಾರಣೆ ಅಗತ್ಯ',
            chipPest: '{crop} ಕೀಟ',
            chipPestQ: '{crop} ಬೆಳೆಯಲ್ಲಿ ಕೀಟಗಳನ್ನು ಹೇಗೆ ನಿಯಂತ್ರಿಸಬೇಕು?',
            chipSpray: 'ಇಂದು ಸಿಂಪಡಣೆ?',
            chipSprayQ: 'ಇಂದಿನ ಹವಾಮಾನದಲ್ಲಿ ಔಷಧ ಸಿಂಪಡಣೆ ಮಾಡಬಹುದೇ?',
            chipFert: '{crop} ಗೊಬ್ಬರ',
            chipFertQ: '{crop} ಬೆಳೆಗೆ ಉತ್ತಮ ಗೊಬ್ಬರ ಮತ್ತು ನೀರಾವರಿ ಕ್ರಮ ತಿಳಿಸಿ',
            chipPrice: '{crop} ಮಂಡಿ ಬೆಲೆ',
            chipPriceQ: '{crop} ಇಂದಿನ ಮಂಡಿ ಬೆಲೆ ಎಷ್ಟು?'
        },
        te: {
            chatTitle: 'కృషి AI',
            langName: 'తెలుగు',
            listening: 'తెలుగులో వింటోంది... మీ ప్రశ్న అడగండి.',
            micStopped: 'మీ వాయిస్ ప్రశ్న పంపుతోంది...',
            micDenied: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతి ఇవ్వండి.',
            micUnsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ ఇన్‌పుట్ సపోర్ట్ లేదు. దయచేసి టైప్ చేయండి.',
            micNoSpeech: 'మాట వినిపించలేదు. మైక్ దగ్గర స్పష్టంగా మాట్లాడండి.',
            micAudioCapture: 'ఈ పరికరంలో మైక్రోఫోన్ కనెక్ట్ కాలేదు.',
            micNetwork: 'వాయిస్ సర్వీస్ నెట్‌వర్క్ లోపం. దయచేసి టైప్ చేయండి.',
            micError: 'వాయిస్ రికార్డ్ కాలేదు. మళ్లీ ప్రయత్నించండి.',
            voiceUnavailable: 'ప్రస్తుతం మీ బ్రౌజర్‌లో తెలుగు వాయిస్ ప్లేబ్యాక్ అందుబాటులో లేదు.',
            emptyMsgHint: 'దయచేసి ముందుగా మీ వ్యవసాయ ప్రశ్నను టైప్ చేయండి లేదా మాట్లాడండి.',
            signInRequired: 'కృషి AI ఉపయోగించడానికి దయచేసి లాగిన్ చేయండి.',
            networkError: 'కృషి AI సర్వర్‌తో కనెక్ట్ కాలేదు. దయచేసి మీ ఇంటర్నెట్ లేదా కనెక్షన్‌ను పరిశీలించి మళ్లీ ప్రయత్నించండి.',
            timeoutError: 'కృషి AI సమాధానం ఇవ్వడానికి ఎక్కువ సమయం పట్టింది. దయచేసి మళ్లీ ప్రయత్నించండి.',
            serverError: 'AI సేవ తాత్కాలికంగా బిజీగా ఉంది. దయచేసి మళ్లీ ప్రయత్నించండి.',
            rateLimitError: 'ప్రస్తుతం చాలా ప్రశ్నలు పంపారు. దయచేసి కొద్దిసేపు ఆగి మళ్లీ ప్రయత్నించండి.',
            emptyReplyError: 'స్పష్టమైన సమాధానం రాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి లేదా ప్రశ్నను మార్చి అడగండి.',
            fallbackNotice: 'AI ప్రస్తుతం బిజీగా ఉంది — సురక్షిత ప్రాథమిక వ్యవసాయ సలహా చూపుతోంది.',
            aiSourceBadge: 'లైవ్ AI',
            cachedSourceBadge: 'AI (సేవ్ చేసినది)',
            retryBtn: 'మళ్లీ ప్రయత్నించండి',
            play: 'వినండి',
            loadingAudio: 'లోడ్ అవుతోంది...',
            pause: 'పాజ్',
            resume: 'కొనసాగించు',
            stop: 'ఆపు',
            ytHeading: 'మీ ప్రశ్నకు సంబంధించిన వీడియోలు',
            ytLoading: 'వ్యవసాయ వీడియోలను వెతుకుతోంది...',
            ytWatch: 'వీడియో చూడండి',
            ytUnavailable: 'ఈ ప్రశ్నకు తగిన యూట్యూబ్ వీడియోలు ప్రస్తుతం అందుబాటులో లేవు.',
            ytQuotaError: 'యూట్యూబ్ వీడియో సేవ తాత్కాలికంగా బిజీగా ఉంది. తర్వాత ప్రయత్నించండి.',
            ytError: 'ప్రస్తుతం యూట్యూబ్ వీడియోలను లోడ్ చేయలేకపోయాము.',
            ytNotConfigured: 'ప్రస్తుతం వీడియో సిఫార్సులు అందుబాటులో లేవు.',
            greeting: 'నమస్కారం! నేను మీ కృషి AI సలహాదారుని. మీ పంటల గురించి ఏదైనా అడగండి.',
            placeholder: 'పంటలు, వాతావరణం గురించి అడగండి...',
            autoSpeakOn: 'ఆటో-వాయిస్',
            autoSpeakTitle: 'సమాధానాలను వెంటనే వినిపించు',
            clearChatTitle: 'చాట్ క్లియర్ చేయండి',
            photoBtnTitle: 'ఆకు ఫోటోతో తెగులు పరీక్షించండి',
            photoInvalidType: 'దయచేసి JPG, PNG లేదా WEBP పంట ఫోటో ఎంచుకోండి.',
            photoTooLarge: 'ఫోటో పరిమాణం 5 MB కంటే ఎక్కువగా ఉంది.',
            photoUserLabel: 'ఆకు ఫోటో పరీక్ష',
            helpfulYes: 'ఉపయోగకరం',
            helpfulNo: 'మెరుగుపరచాలి',
            chipPest: '{crop} తెగుళ్లు',
            chipPestQ: '{crop} పంటలో తెగుళ్లను ఎలా నివారించాలి?',
            chipSpray: 'ఈరోజు స్ప్రే?',
            chipSprayQ: 'ఈరోజు వాతావరణంలో మందు పిచికారీ చేయవచ్చా?',
            chipFert: '{crop} ఎరువులు',
            chipFertQ: '{crop} పంటకు సరైన ఎరువులు మరియు నీటి యాజమాన్యం చెప్పండి',
            chipPrice: '{crop} మార్కెట్ ధర',
            chipPriceQ: '{crop} ప్రస్తుత మార్కెట్ ధర ఎంత?'
        },
        hi: {
            chatTitle: 'कृषि AI',
            langName: 'हिन्दी',
            listening: 'हिन्दी में सुन रहा है... अपना प्रश्न पूछें।',
            micStopped: 'आपका वॉइस प्रश्न भेजा जा रहा है...',
            micDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र सेटिंग में अनुमति दें।',
            micUnsupported: 'इस ब्राउज़र में वॉइस टाइपिंग समर्थित नहीं है। कृपया टाइप करें।',
            micNoSpeech: 'कोई आवाज़ नहीं सुनी गई। माइक के पास स्पष्ट बोलें।',
            micAudioCapture: 'इस डिवाइस पर कोई सक्रिय माइक्रोफ़ोन नहीं मिला।',
            micNetwork: 'वॉइस सेवा नेटवर्क त्रुटि। कृपया टाइप करके पूछें।',
            micError: 'वॉइस रिकॉर्ड नहीं हो सकी। कृपया पुनः प्रयास करें।',
            voiceUnavailable: 'अभी आपके ब्राउज़र में हिन्दी के लिए आवाज़ उपलब्ध नहीं है।',
            emptyMsgHint: 'कृपया पहले खेती से जुड़ा प्रश्न लिखें या बोलें।',
            signInRequired: 'कृषि AI का उपयोग करने के लिए कृपया लॉग इन करें।',
            networkError: 'कृषि AI सर्वर से संपर्क नहीं हो सका। कृपया अपना इंटरनेट जांचें और पुनः प्रयास करें।',
            timeoutError: 'कृषि AI से उत्तर आने में अधिक समय लगा। कृपया पुनः प्रयास करें।',
            serverError: 'AI सेवा अभी व्यस्त है। कृपया पुनः प्रयास करें।',
            rateLimitError: 'अभी बहुत अधिक प्रश्न पूछे गए हैं। कृपया थोड़ा रुककर पुनः प्रयास करें।',
            emptyReplyError: 'स्पष्ट उत्तर नहीं मिला। कृपया पुनः प्रयास करें या अपना प्रश्न बदलकर पूछें।',
            fallbackNotice: 'AI अभी व्यस्त है — सुरक्षित प्राथमिक कृषि सलाह दिखाई जा रही है।',
            aiSourceBadge: 'लाइव AI',
            cachedSourceBadge: 'AI (सहेजा गया)',
            retryBtn: 'पुनः प्रयास करें',
            play: 'सुनें',
            loadingAudio: 'लोड हो रहा है...',
            pause: 'रोकें',
            resume: 'जारी रखें',
            stop: 'बंद करें',
            ytHeading: 'आपके प्रश्न के लिए उपयोगी वीडियो',
            ytLoading: 'खेती से जुड़े वीडियो खोजे जा रहे हैं...',
            ytWatch: 'वीडियो देखें',
            ytUnavailable: 'इस प्रश्न के लिए अभी उपयुक्त यूट्यूब वीडियो उपलब्ध नहीं हैं।',
            ytQuotaError: 'यूट्यूब वीडियो सेवा अभी व्यस्त है। कृपया बाद में प्रयास करें।',
            ytError: 'अभी यूट्यूब वीडियो लोड नहीं हो सके।',
            ytNotConfigured: 'अभी वीडियो सुझाव उपलब्ध नहीं हैं।',
            greeting: 'नमस्ते! मैं आपका कृषि AI सलाहकार हूँ। मैं आपकी कैसे मदद कर सकता हूँ?',
            placeholder: 'फसल, मौसम के बारे में पूछें...',
            autoSpeakOn: 'स्वतः बोलें',
            autoSpeakTitle: 'उत्तर अपने आप सुनाएं',
            clearChatTitle: 'चैट साफ़ करें',
            photoBtnTitle: 'फसल की पत्ती की फोटो जांचें',
            photoInvalidType: 'कृपया JPG, PNG या WEBP फसल फोटो चुनें।',
            photoTooLarge: 'फोटो 5 MB सीमा से बड़ी है।',
            photoUserLabel: 'पत्ती फोटो जांच',
            helpfulYes: 'मददगार',
            helpfulNo: 'सुधार चाहिए',
            chipPest: '{crop} कीट नियंत्रण',
            chipPestQ: '{crop} की फसल में कीटों को कैसे नियंत्रित करें?',
            chipSpray: 'आज छिड़काव?',
            chipSprayQ: 'क्या आज के मौसम में छिड़काव करना सुरक्षित है?',
            chipFert: '{crop} खाद व पानी',
            chipFertQ: '{crop} की फसल में खाद और सिंचाई की सही सलाह दें',
            chipPrice: '{crop} मंडी भाव',
            chipPriceQ: '{crop} का ताज़ा मंडी भाव क्या है?'
        },
        ta: {
            chatTitle: 'கிருஷி AI',
            langName: 'தமிழ்',
            listening: 'தமிழில் கேட்கிறது... உங்கள் கேள்வியைக் கேளுங்கள்.',
            micStopped: 'உங்கள் குரல் கேள்வி அனுப்பப்படுகிறது...',
            micDenied: 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது. உலாவி அமைப்புகளில் அனுமதிக்கவும்.',
            micUnsupported: 'இந்த உலாவியில் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை. தயவுசெய்து தட்டச்சு செய்யவும்.',
            micNoSpeech: 'குரல் கேட்கவில்லை. மைக் அருகே தெளிவாகப் பேசவும்.',
            micAudioCapture: 'இந்தச் சாதனத்தில் மைக்ரோஃபோன் கண்டறியப்படவில்லை.',
            micNetwork: 'குரல் சேவை நெட்வொர்க் பிழை. தயவுசெய்து தட்டச்சு செய்யவும்.',
            micError: 'குரல் பதிவு தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.',
            voiceUnavailable: 'தற்போது உங்கள் உலாவியில் தமிழ் குரல் இயக்கம் கிடைக்கவில்லை.',
            emptyMsgHint: 'தயவுசெய்து முதலில் விவசாயக் கேள்வியை தட்டச்சு செய்யவும் அல்லது பேசவும்.',
            signInRequired: 'கிருஷி AI பயன்படுத்த தயவுசெய்து உள்நுழையவும்.',
            networkError: 'கிருஷி AI சேவையகத்தைத் தொடர்பு கொள்ள முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
            timeoutError: 'பதில் வர அதிக நேரம் எடுத்தது. மீண்டும் முயற்சிக்கவும்.',
            serverError: 'AI சேவை தற்போது பிஸியாக உள்ளது. மீண்டும் முயற்சிக்கவும்.',
            rateLimitError: 'அதிக கேள்விகள் கேட்கப்பட்டுள்ளன. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.',
            emptyReplyError: 'தெளிவான பதில் கிடைக்கவில்லை. மீண்டும் முயற்சிக்கவும்.',
            fallbackNotice: 'AI தற்போது பிஸியாக உள்ளது — பாதுகாப்பான அடிப்படை ஆலோசனை காட்டப்படுகிறது.',
            aiSourceBadge: 'நேரடி AI',
            cachedSourceBadge: 'AI (சேமிக்கப்பட்டது)',
            retryBtn: 'மீண்டும் முயற்சி',
            play: 'கேள்',
            loadingAudio: 'ஏற்றுகிறது...',
            pause: 'இடைநிறுத்து',
            resume: 'தொடரவும்',
            stop: 'நிறுத்து',
            ytHeading: 'உங்கள் கேள்விக்கான பரிந்துரைக்கப்பட்ட வீடியோக்கள்',
            ytLoading: 'விவசாய வீடியோக்கள் தேடப்படுகின்றன...',
            ytWatch: 'வீடியோ பார்',
            ytUnavailable: 'தற்போது பொருத்தமான வீடியோக்கள் இல்லை.',
            ytQuotaError: 'யூடியூப் வீடியோ சேவை தற்போது பிஸியாக உள்ளது. பின்னர் முயற்சிக்கவும்.',
            ytError: 'யூடியூப் வீடியோக்களை இப்போது ஏற்ற முடியவில்லை.',
            ytNotConfigured: 'வீடியோ பரிந்துரைகள் தற்போது கிடைக்கவில்லை.',
            greeting: 'வணக்கம்! நான் உங்கள் கிருஷி AI ஆலோசகர். நான் உங்களுக்கு எப்படி உதவ முடியும்?',
            placeholder: 'பயிர்கள், வானிலை பற்றி கேளுங்கள்...',
            autoSpeakOn: 'தானியங்கி குரல்',
            autoSpeakTitle: 'பதில்களைத் தானாகப் படித்துக் காட்டு',
            clearChatTitle: 'அரட்டை வரலாற்றை அழி',
            photoBtnTitle: 'நோய் கண்டறிய இலை புகைப்படம் பதிவேற்றவும்',
            photoInvalidType: 'JPG, PNG அல்லது WEBP பயிர் புகைப்படத்தைத் தேர்ந்தெடுக்கவும்.',
            photoTooLarge: 'புகைப்படம் 5 MB வரம்பை விட அதிகமாக உள்ளது.',
            photoUserLabel: 'இலை புகைப்பட ஆய்வு',
            helpfulYes: 'பயனுள்ளது',
            helpfulNo: 'மேம்படுத்த வேண்டும்',
            chipPest: '{crop} பூச்சிகள்',
            chipPestQ: '{crop} பயிரில் பூச்சிகளை எவ்வாறு கட்டுப்படுத்துவது?',
            chipSpray: 'இன்று தெளிக்கலாமா?',
            chipSprayQ: 'இன்றைய வானிலையில் பூச்சிக்கொல்லி தெளிக்கலாமா?',
            chipFert: '{crop} பராமரிப்பு',
            chipFertQ: '{crop} பயிருக்கு சிறந்த உரம் மற்றும் நீர் பாசன அட்டவணை என்ன?',
            chipPrice: '{crop} விலை',
            chipPriceQ: '{crop} இன்றைய மண்டி விலை என்ன?'
        },
        ml: {
            chatTitle: 'കൃഷി AI',
            langName: 'മലയാളം',
            listening: 'മലയാളത്തിൽ കേൾക്കുന്നു... നിങ്ങളുടെ ചോദ്യം ചോദിക്കൂ.',
            micStopped: 'നിങ്ങളുടെ ശബ്ദ ചോദ്യം അയയ്ക്കുന്നു...',
            micDenied: 'മൈക്രോഫോൺ അനുമതി നിഷേധിച്ചു. ബ്രൗസർ സെറ്റിംഗ്സിൽ അനുമതി നൽകുക.',
            micUnsupported: 'ഈ ബ്രൗസറിൽ വോയിസ് ഇൻപുട്ട് പിന്തുണയില്ല. ദയവായി ടൈപ്പ് ചെയ്യുക.',
            micNoSpeech: 'ശബ്ദം ലഭിച്ചില്ല. മൈക്കിന് സമീപം വ്യക്തമായി സംസാരിക്കുക.',
            micAudioCapture: 'ഈ ഉപകരണത്തിൽ സജീവമായ മൈക്രോഫോൺ കണ്ടെത്തിയില്ല.',
            micNetwork: 'വോയിസ് സേവന നെറ്റ്‌വർക്ക് പിശക്. ദയവായി ടൈപ്പ് ചെയ്യുക.',
            micError: 'വോയിസ് റെക്കോർഡ് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക.',
            voiceUnavailable: 'നിലവിൽ നിങ്ങളുടെ ബ്രൗസറിൽ മലയാളം ശബ്ദ പ്ലേബാക്ക് ലഭ്യമല്ല.',
            emptyMsgHint: 'ദയവായി ആദ്യം ഒരു കൃഷി ചോദ്യം ടൈപ്പ് ചെയ്യുകയോ സംസാരിക്കുകയോ ചെയ്യുക.',
            signInRequired: 'കൃഷി AI ഉപയോഗിക്കാൻ ദയവായി ലോഗിൻ ചെയ്യുക.',
            networkError: 'കൃഷി AI സെർവറുമായി ബന്ധപ്പെടാനായില്ല. ദയവായി വീണ്ടും ശ്രമിക്കുക.',
            timeoutError: 'മറുപടി വരാൻ കൂടുതൽ സമയമെടുത്തു. ദയവായി വീണ്ടും ശ്രമിക്കുക.',
            serverError: 'AI സേവനം ഇപ്പോൾ തിരക്കിലാണ്. ദയവായി വീണ്ടും ശ്രമിക്കുക.',
            rateLimitError: 'നിരവധി ചോദ്യങ്ങൾ ചോദിച്ചു. അല്പസമയത്തിന് ശേഷം വീണ്ടും ശ്രമിക്കുക.',
            emptyReplyError: 'വ്യക്തമായ മറുപടി ലഭിച്ചില്ല. ദയവായി വീണ്ടും ശ്രമിക്കുക.',
            fallbackNotice: 'AI ഇപ്പോൾ തിരക്കിലാണ് — സുരക്ഷിതമായ പ്രാഥമിക കാർഷിക ഉപദേശം കാണിക്കുന്നു.',
            aiSourceBadge: 'ലൈവ് AI',
            cachedSourceBadge: 'AI (സേവ് ചെയ്തത്)',
            retryBtn: 'വീണ്ടും ശ്രമിക്കുക',
            play: 'കേൾക്കുക',
            loadingAudio: 'ലോഡ് ചെയ്യുന്നു...',
            pause: 'താൽക്കാലികമായി നിർത്തുക',
            resume: 'തുടരുക',
            stop: 'നിർത്തുക',
            ytHeading: 'നിങ്ങളുടെ ചോദ്യത്തിനുള്ള ശുപാർശ ചെയ്ത വീഡിയോകൾ',
            ytLoading: 'കാർഷിക വീഡിയോകൾ തിരയുന്നു...',
            ytWatch: 'വീഡിയോ കാണുക',
            ytUnavailable: 'അനുയോജ്യമായ വീഡിയോകൾ ലഭ്യമല്ല.',
            ytQuotaError: 'യൂട്യൂബ് വീഡിയോ സേവനം താൽക്കാലികമായി തിരക്കിലാണ്. പിന്നീട് ശ്രമിക്കുക.',
            ytError: 'ഇപ്പോൾ യൂട്യൂബ് വീഡിയോകൾ ലോഡ് ചെയ്യാനായില്ല.',
            ytNotConfigured: 'വീഡിയോ നിർദ്ദേശങ്ങൾ ഇപ്പോൾ ലഭ്യമല്ല.',
            greeting: 'നമസ്കാരം! ഞാൻ നിങ്ങളുടെ കൃഷി AI ഉപദേഷ്ടാവാണ്. എനിക്ക് എങ്ങനെ സഹായിക്കാനാകും?',
            placeholder: 'വിളകൾ, കാലാവസ്ഥ എന്നിവയെക്കുറിച്ച് ചോദിക്കുക...',
            autoSpeakOn: 'സ്വയം വായന',
            autoSpeakTitle: 'മറുപടികൾ സ്വയം വായിക്കുക',
            clearChatTitle: 'ചാറ്റ് ചരിത്രം മായ്ക്കുക',
            photoBtnTitle: 'രോഗനിർണ്ണയത്തിനായി ഇലയുടെ ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക',
            photoInvalidType: 'ദയവായി JPG, PNG അല്ലെങ്കിൽ WEBP ചിത്രം തിരഞ്ഞെടുക്കുക.',
            photoTooLarge: 'ഫോട്ടോ 5 MB പരിധിയിൽ കൂടുതലാണ്.',
            photoUserLabel: 'ഇല ഫോട്ടോ പരിശോധന',
            helpfulYes: 'സഹായകം',
            helpfulNo: 'മെച്ചപ്പെടുത്തണം',
            chipPest: '{crop} കീടങ്ങൾ',
            chipPestQ: '{crop} വിളയിലെ കീടങ്ങളെ എങ്ങനെ നിയന്ത്രിക്കാം?',
            chipSpray: 'ഇന്ന് തളിക്കാമോ?',
            chipSprayQ: 'ഇന്നത്തെ കാലാവസ്ഥയിൽ കീടനാശിനി തളിക്കുന്നത് സുരക്ഷിതമാണോ?',
            chipFert: '{crop} പരിചരണം',
            chipFertQ: '{crop} വിളയ്ക്ക് ഏറ്റവും അനുയോജ്യമായ വളവും ജലസേചനവും എന്താണ്?',
            chipPrice: '{crop} വില',
            chipPriceQ: '{crop} ഇന്നത്തെ മണ്ഡി വില എത്രയാണ്?'
        },
        mr: {
            chatTitle: 'कृषी AI',
            langName: 'मराठी',
            listening: 'मराठीत ऐकत आहे... तुमचा प्रश्न विचारा.',
            micStopped: 'तुमचा व्हॉइस प्रश्न पाठवला जात आहे...',
            micDenied: 'मायक्रोफोन परवानगी नाकारली गेली. कृपया ब्राउझर सेटिंग्जमध्ये परवानगी द्या.',
            micUnsupported: 'या ब्राउझरमध्ये व्हॉइस इनपुट समर्थित नाही. कृपया टाइप करा.',
            micNoSpeech: 'आवाज ऐकू आला नाही. माइकजवळ स्पष्ट बोला.',
            micAudioCapture: 'या डिव्हाइसवर सक्रिय मायक्रोफोन आढळला नाही.',
            micNetwork: 'व्हॉइस सेवा नेटवर्क त्रुटी. कृपया टाइप करून विचारा.',
            micError: 'व्हॉइस रेकॉर्ड होऊ शकला नाही. कृपया पुन्हा प्रयत्न करा.',
            voiceUnavailable: 'सध्या तुमच्या ब्राउझरवर मराठी आवाज प्लेबॅक उपलब्ध नाही.',
            emptyMsgHint: 'कृपया आधी शेतीविषयक प्रश्न टाइप करा किंवा बोला.',
            signInRequired: 'कृषी AI वापरण्यासाठी कृपया लॉगिन करा.',
            networkError: 'कृषी AI सर्व्हरशी संपर्क होऊ शकला नाही. कृपया पुन्हा प्रयत्न करा.',
            timeoutError: 'उत्तर मिळण्यास जास्त वेळ लागला. कृपया पुन्हा प्रयत्न करा.',
            serverError: 'AI सेवा सध्या व्यस्त आहे. कृपया पुन्हा प्रयत्न करा.',
            rateLimitError: 'खूप प्रश्न विचारले आहेत. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.',
            emptyReplyError: 'स्पष्ट उत्तर मिळाले नाही. कृपया पुन्हा प्रयत्न करा.',
            fallbackNotice: 'AI सध्या व्यस्त आहे — सुरक्षित प्राथमिक शेती सल्ला दाखवत आहे.',
            aiSourceBadge: 'लाइव्ह AI',
            cachedSourceBadge: 'AI (जतन केलेले)',
            retryBtn: 'पुन्हा प्रयत्न करा',
            play: 'ऐका',
            loadingAudio: 'लोड होत आहे...',
            pause: 'थांबवा',
            resume: 'पुढे चालू ठेवा',
            stop: 'बंद करा',
            ytHeading: 'तुमच्या प्रश्नासाठी उपयुक्त व्हिडिओ',
            ytLoading: 'शेतीविषयक व्हिडिओ शोधत आहे...',
            ytWatch: 'व्हिडिओ पहा',
            ytUnavailable: 'सध्या संबंधित YouTube व्हिडिओ उपलब्ध नाहीत.',
            ytQuotaError: 'YouTube व्हिडिओ सेवा सध्या व्यस्त आहे. नंतर पुन्हा प्रयत्न करा.',
            ytError: 'सध्या YouTube व्हिडिओ लोड होऊ शकले नाहीत.',
            ytNotConfigured: 'सध्या व्हिडिओ शिफारसी उपलब्ध नाहीत.',
            greeting: 'नमस्कार! मी तुमचा कृषी AI सल्लागार आहे. मी तुम्हाला कशी मदत करू शकतो?',
            placeholder: 'पिके, हवामानाबद्दल विचारा...',
            autoSpeakOn: 'स्वयं-वाचन',
            autoSpeakTitle: 'उत्तरे आपोआप वाचून दाखवा',
            clearChatTitle: 'चॅट इतिहास साफ करा',
            photoBtnTitle: 'रोग तपासणीसाठी पानाचा फोटो अपलोड करा',
            photoInvalidType: 'कृपया JPG, PNG किंवा WEBP पीक फोटो निवडा.',
            photoTooLarge: 'फोटो 5 MB मर्यादेपेक्षा मोठा आहे.',
            photoUserLabel: 'पान फोटो तपासणी',
            helpfulYes: 'उपयुक्त',
            helpfulNo: 'सुधारणा आवश्यक',
            chipPest: '{crop} कीड नियंत्रण',
            chipPestQ: '{crop} पिकातील किडींचे नियंत्रण कसे करावे?',
            chipSpray: 'आज फवारणी?',
            chipSprayQ: 'आजच्या हवामानात कीटकनाशक फवारणी करणे सुरक्षित आहे का?',
            chipFert: '{crop} खत व पाणी',
            chipFertQ: '{crop} पिकासाठी योग्य खत आणि पाणी व्यवस्थापन सांगा',
            chipPrice: '{crop} बाजारभाव',
            chipPriceQ: '{crop} चा सध्याचा मंडी बाजारभाव किती आहे?'
        }
    };

    const ytClientCache = new Map();
    const HISTORY_MAX = 12;
    let recognitionInstance = null;
    let voiceSilenceTimer = null;
    let isRecording = false;
    let chatPending = false;
    let autoSpeakEnabled = localStorage.getItem('kv_chat_autospeak') === 'true';
    const chatHistory = [];
    let activeMessageReset = null;

    function getHistoryStorageKey() {
        try {
            const f = JSON.parse(localStorage.getItem('farmer') || '{}');
            return `kv_chat_history_${f.id || f._id || 'guest'}`;
        } catch (_) {
            return 'kv_chat_history_guest';
        }
    }

    function persistChatHistory() {
        try {
            localStorage.setItem(getHistoryStorageKey(), JSON.stringify(chatHistory.slice(-HISTORY_MAX)));
        } catch (_) {}
    }

    function loadPersistedChatHistory() {
        try {
            const raw = JSON.parse(localStorage.getItem(getHistoryStorageKey()) || '[]');
            if (Array.isArray(raw)) {
                chatHistory.length = 0;
                raw.slice(-HISTORY_MAX).forEach(item => {
                    if (item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string') {
                        chatHistory.push(item);
                    }
                });
            }
        } catch (_) {}
    }

    function getLang() {
        let profileLang = '';
        try {
            const f = JSON.parse(localStorage.getItem('farmer') || '{}');
            profileLang = f.preferred_language || f.preferredLanguage || '';
        } catch (_) {}
        const lang = (typeof window.getAppLanguage === 'function' ? window.getAppLanguage() : null)
            || window.currentLang
            || localStorage.getItem('krishiLang')
            || profileLang
            || 'en';
        return CHAT_UI_I18N[lang] ? lang : 'en';
    }

    function uiText(key) {
        const l = getLang();
        return (CHAT_UI_I18N[l] && CHAT_UI_I18N[l][key]) || CHAT_UI_I18N.en[key] || '';
    }

    function esc(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatBotMessage(text) {
        if (!text) return '';
        let html = esc(text);
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\n/g, '<br>');
        return html;
    }

    function getApiBase() {
        return (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL)
            ? window.API_BASE_URL
            : '/api';
    }

    function getAuthToken() {
        return localStorage.getItem('token') || localStorage.getItem('farmer_token') || '';
    }

    function setVoiceStatus(text, isError = false, isListening = false) {
        const el = document.getElementById('chatVoiceStatus');
        if (!el) return;
        if (!text) {
            el.classList.remove('active', 'error');
            el.innerHTML = '';
            return;
        }
        el.classList.add('active');
        el.classList.toggle('error', Boolean(isError));
        el.innerHTML = `${isListening ? '<span class="chat-mic-dot"></span>' : ''}<span>${esc(text)}</span>`;
    }

    function syncChatLanguageBadge() {
        const badge = document.getElementById('chatLangBadge');
        if (badge) {
            badge.textContent = uiText('langName');
        }
        const fabLabel = document.querySelector('#chatFab .nav-chat-fab-label');
        if (fabLabel) {
            fabLabel.textContent = (typeof window.t === 'function' && window.t('dash_chat_header') !== 'dash_chat_header')
                ? window.t('dash_chat_header')
                : uiText('chatTitle');
        }
    }

    function setChatbotOpenState(isOpen) {
        const widget = document.getElementById('chatbot-widget');
        const chatFab = document.getElementById('chatFab');
        if (widget) {
            widget.classList.toggle('active', Boolean(isOpen));
        }
        if (chatFab) {
            chatFab.classList.toggle('chat-open-hidden', Boolean(isOpen));
            chatFab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
    }

    function clearVoiceTimer() {
        if (voiceSilenceTimer) {
            clearTimeout(voiceSilenceTimer);
            voiceSilenceTimer = null;
        }
    }

    function stopVoiceRecording() {
        clearVoiceTimer();
        isRecording = false;
        const micBtn = document.getElementById('chatMicBtn');
        if (micBtn) micBtn.classList.remove('is-recording');
        if (recognitionInstance) {
            try {
                recognitionInstance.onresult = null;
                recognitionInstance.onspeechend = null;
                recognitionInstance.onerror = null;
                recognitionInstance.onend = null;
                recognitionInstance.stop();
            } catch (_) {}
            recognitionInstance = null;
        }
    }

    function toggleChatVoiceInput() {
        const inputEl = document.getElementById('chatInput');
        if (isRecording || recognitionInstance) {
            const pendingVoiceText = inputEl ? inputEl.value.trim() : '';
            stopVoiceRecording();
            if (pendingVoiceText.length >= 2) {
                setVoiceStatus(uiText('micStopped'), false, false);
                handleChatSubmit({ viaVoice: true });
            } else {
                setVoiceStatus('');
                inputEl?.focus();
            }
            return;
        }

        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            setVoiceStatus(uiText('micUnsupported'), true, false);
            return;
        }

        if (window.KrishiVoice) window.KrishiVoice.stop();

        const activeLang = getLang();
        const micBtn = document.getElementById('chatMicBtn');
        const existingPrefix = inputEl && inputEl.value.trim() ? (inputEl.value.trim() + ' ') : '';

        try {
            const rec = new SpeechRec();
            recognitionInstance = rec;
            rec.lang = SPEECH_LOCALE[activeLang] || 'en-IN';
            rec.interimResults = true;
            rec.continuous = false;
            rec.maxAlternatives = 1;

            isRecording = true;
            if (micBtn) micBtn.classList.add('is-recording');
            setVoiceStatus(uiText('listening'), false, true);

            let gotResult = false;
            let voiceSubmitted = false;

            const finalizeAndAutoSend = () => {
                if (voiceSubmitted) return;
                clearVoiceTimer();
                const captured = inputEl ? inputEl.value.trim() : '';
                if (!gotResult || captured.length < 2) {
                    stopVoiceRecording();
                    setVoiceStatus('');
                    return;
                }
                voiceSubmitted = true;
                stopVoiceRecording();
                setVoiceStatus(uiText('micStopped'), false, false);
                handleChatSubmit({ viaVoice: true });
            };

            rec.onresult = (event) => {
                const finalParts = [];
                let interimPart = '';
                let hasFinalSegment = false;
                for (let i = 0; i < event.results.length; i++) {
                    const seg = String(event.results[i][0]?.transcript || '').trim();
                    if (!seg) continue;
                    if (event.results[i].isFinal) {
                        hasFinalSegment = true;
                        finalParts.push(seg);
                    } else {
                        interimPart = interimPart ? `${interimPart} ${seg}` : seg;
                    }
                }
                const combined = [finalParts.join(' '), interimPart].filter(Boolean).join(' ').trim();
                if (combined && inputEl) {
                    gotResult = true;
                    inputEl.value = (existingPrefix + combined).trim();
                    clearVoiceTimer();
                    voiceSilenceTimer = setTimeout(finalizeAndAutoSend, hasFinalSegment && !interimPart ? 700 : 1600);
                }
            };

            rec.onspeechend = () => {
                clearVoiceTimer();
                if (gotResult) {
                    voiceSilenceTimer = setTimeout(finalizeAndAutoSend, 500);
                }
            };

            rec.onerror = (evt) => {
                const errCode = evt?.error || '';
                clearVoiceTimer();
                stopVoiceRecording();
                if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
                    setVoiceStatus(uiText('micDenied'), true, false);
                } else if (errCode === 'no-speech') {
                    setVoiceStatus(uiText('micNoSpeech'), true, false);
                } else if (errCode === 'audio-capture') {
                    setVoiceStatus(uiText('micAudioCapture'), true, false);
                } else if (errCode === 'network') {
                    setVoiceStatus(uiText('micNetwork'), true, false);
                } else {
                    setVoiceStatus(uiText('micError'), true, false);
                }
            };

            rec.onend = () => {
                if (voiceSubmitted) return;
                const captured = inputEl ? inputEl.value.trim() : '';
                if (gotResult && captured.length >= 2) {
                    finalizeAndAutoSend();
                } else {
                    const wasActive = isRecording;
                    stopVoiceRecording();
                    if (wasActive) setVoiceStatus('');
                }
            };

            rec.start();
        } catch (err) {
            stopVoiceRecording();
            if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
                setVoiceStatus(uiText('micDenied'), true, false);
            } else {
                setVoiceStatus(uiText('micError'), true, false);
            }
        }
    }

    function createRetryButton(question, bubbleEl, existingBotTurnIndex, viaVoice, isSubtle = false) {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = isSubtle ? 'chat-retry-btn chat-retry-btn-subtle' : 'chat-retry-btn';
        retryBtn.innerHTML = `<i class="fas fa-rotate-right"></i> <span>${esc(uiText('retryBtn'))}</span>`;
        retryBtn.addEventListener('click', () => {
            if (chatPending) return;
            handleChatSubmit({
                retryQuestion: question,
                replaceBubbleEl: bubbleEl,
                existingUserTurn: true,
                existingBotTurnIndex: typeof existingBotTurnIndex === 'number' ? existingBotTurnIndex : -1,
                viaVoice: Boolean(viaVoice)
            });
        });
        return retryBtn;
    }

    function attachVoicePlaybackBar(bubbleEl, rawText, langCode, metaOpts = null) {
        if (!bubbleEl || !rawText) return null;
        const bar = document.createElement('div');
        bar.className = 'chat-voice-controls';

        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'chat-tts-btn';
        playBtn.innerHTML = `<i class="fas fa-volume-high"></i> ${esc(uiText('play'))}`;

        const pauseResumeBtn = document.createElement('button');
        pauseResumeBtn.type = 'button';
        pauseResumeBtn.className = 'chat-tts-btn';
        pauseResumeBtn.style.display = 'none';
        pauseResumeBtn.innerHTML = `<i class="fas fa-pause"></i> ${esc(uiText('pause'))}`;

        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'chat-tts-btn stop';
        stopBtn.style.display = 'none';
        stopBtn.innerHTML = `<i class="fas fa-stop"></i> ${esc(uiText('stop'))}`;

        bar.appendChild(playBtn);
        bar.appendChild(pauseResumeBtn);
        bar.appendChild(stopBtn);

        if (metaOpts && metaOpts.showRetry && metaOpts.question) {
            bar.appendChild(createRetryButton(metaOpts.question, bubbleEl, metaOpts.historyIndex, metaOpts.viaVoice, true));
        }

        if (metaOpts && metaOpts.showFeedback) {
            const fbGroup = document.createElement('div');
            fbGroup.className = 'chat-feedback-group';

            const upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'chat-fb-btn';
            upBtn.title = uiText('helpfulYes');
            upBtn.setAttribute('aria-label', uiText('helpfulYes'));
            upBtn.innerHTML = '<i class="fas fa-thumbs-up"></i>';

            const downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'chat-fb-btn';
            downBtn.title = uiText('helpfulNo');
            downBtn.setAttribute('aria-label', uiText('helpfulNo'));
            downBtn.innerHTML = '<i class="fas fa-thumbs-down"></i>';

            const applyRatingState = (r) => {
                upBtn.classList.toggle('active-up', r === 'up');
                downBtn.classList.toggle('active-down', r === 'down');
            };
            if (metaOpts.initialRating) applyRatingState(metaOpts.initialRating);

            const sendFeedback = async (rating) => {
                if (upBtn.dataset.voted === rating) return;
                upBtn.dataset.voted = rating;
                applyRatingState(rating);
                if (typeof metaOpts.historyIndex === 'number' && chatHistory[metaOpts.historyIndex]) {
                    chatHistory[metaOpts.historyIndex].rating = rating;
                    persistChatHistory();
                }
                const tok = getAuthToken();
                if (!tok) return;
                fetch(`${getApiBase()}/ai-advisory/feedback`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tok}` },
                    body: JSON.stringify({
                        rating,
                        language: langCode || getLang(),
                        source: metaOpts.source || 'ai',
                        question: String(metaOpts.question || '').slice(0, 180),
                        reply: String(rawText || '').slice(0, 180)
                    })
                }).catch(() => {});
            };

            upBtn.addEventListener('click', () => sendFeedback('up'));
            downBtn.addEventListener('click', () => sendFeedback('down'));
            fbGroup.appendChild(upBtn);
            fbGroup.appendChild(downBtn);
            bar.appendChild(fbGroup);
        }

        bubbleEl.appendChild(bar);

        const resetVisuals = () => {
            bubbleEl.classList.remove('is-speaking', 'is-paused');
            playBtn.style.display = 'inline-flex';
            playBtn.innerHTML = `<i class="fas fa-volume-high"></i> ${esc(uiText('play'))}`;
            pauseResumeBtn.style.display = 'none';
            stopBtn.style.display = 'none';
        };

        playBtn.addEventListener('click', () => {
            if (!window.KrishiVoice || typeof window.KrishiVoice.speak !== 'function') {
                setVoiceStatus(uiText('voiceUnavailable'), true, false);
                return;
            }

            if (activeMessageReset && activeMessageReset !== resetVisuals) {
                activeMessageReset();
            }
            activeMessageReset = resetVisuals;

            window.KrishiVoice.speak({
                text: rawText,
                lang: langCode || getLang(),
                containerEl: bubbleEl,
                manageOwnControls: true,
                suppressToast: true,
                onStateChange: (mode) => {
                    if (mode === 'loading') {
                        playBtn.style.display = 'inline-flex';
                        playBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${esc(uiText('loadingAudio'))}`;
                        pauseResumeBtn.style.display = 'none';
                        stopBtn.style.display = 'inline-flex';
                    } else if (mode === 'playing') {
                        bubbleEl.classList.add('is-speaking');
                        bubbleEl.classList.remove('is-paused');
                        playBtn.style.display = 'none';
                        pauseResumeBtn.style.display = 'inline-flex';
                        pauseResumeBtn.innerHTML = `<i class="fas fa-pause"></i> ${esc(uiText('pause'))}`;
                        stopBtn.style.display = 'inline-flex';
                    } else if (mode === 'paused') {
                        bubbleEl.classList.remove('is-speaking');
                        bubbleEl.classList.add('is-paused');
                        playBtn.style.display = 'none';
                        pauseResumeBtn.style.display = 'inline-flex';
                        pauseResumeBtn.innerHTML = `<i class="fas fa-play"></i> ${esc(uiText('resume'))}`;
                        stopBtn.style.display = 'inline-flex';
                    } else if (mode === 'unavailable') {
                        resetVisuals();
                        if (activeMessageReset === resetVisuals) activeMessageReset = null;
                        setVoiceStatus(uiText('voiceUnavailable'), true, false);
                        setTimeout(() => setVoiceStatus(''), 4500);
                    } else {
                        resetVisuals();
                        if (activeMessageReset === resetVisuals) activeMessageReset = null;
                    }
                }
            });
        });

        pauseResumeBtn.addEventListener('click', () => {
            if (!window.KrishiVoice) return;
            window.KrishiVoice.togglePause();
        });

        stopBtn.addEventListener('click', () => {
            if (window.KrishiVoice) window.KrishiVoice.stop();
            resetVisuals();
        });

        return { playBtn };
    }

    function renderVideoCards(sectionEl, data) {
        if (!sectionEl) return;
        const headingHtml = `<div class="chat-yt-heading"><i class="fab fa-youtube" style="color:#dc2626;"></i> <span>${esc(uiText('ytHeading'))}</span></div>`;

        if (data?.skipped) {
            sectionEl.remove();
            return;
        }

        const videos = Array.isArray(data?.videos) ? data.videos : [];
        if (videos.length === 0) {
            let emptyMsg = uiText('ytUnavailable');
            if (data?.reason === 'not_configured') emptyMsg = uiText('ytNotConfigured');
            else if (data?.reason === 'quota_exceeded' || data?.reason === 'quota_cooldown') emptyMsg = uiText('ytQuotaError');
            else if (data?.reason === 'api_error') emptyMsg = uiText('ytError');
            sectionEl.innerHTML = `${headingHtml}<div style="font-size:0.74rem;color:var(--text-muted,#64748b);">${esc(emptyMsg)}</div>`;
            return;
        }

        const cardsHtml = videos.map(v => `
            <div class="chat-yt-card">
                <div class="chat-yt-thumb-wrap">
                    <img src="${esc(v.thumbnailUrl)}" alt="${esc(v.title)}" class="chat-yt-thumb" loading="lazy">
                    ${v.duration ? `<span class="chat-yt-duration">${esc(v.duration)}</span>` : ''}
                </div>
                <div class="chat-yt-info">
                    <div class="chat-yt-title" title="${esc(v.title)}">${esc(v.title)}</div>
                    <div class="chat-yt-meta">
                        <span>${esc(v.channelName)}</span>
                        <span class="chat-yt-lang-badge">${esc(v.languageNativeLabel || v.languageLabel)}</span>
                    </div>
                    <a href="${esc(v.videoUrl)}" target="_blank" rel="noopener noreferrer" class="chat-yt-watch-btn">
                        <i class="fas fa-play"></i> ${esc(uiText('ytWatch'))}
                    </a>
                </div>
            </div>
        `).join('');

        sectionEl.innerHTML = `${headingHtml}<div class="chat-yt-list">${cardsHtml}</div>`;
    }

    async function loadYoutubeRecommendationsAsync(bubbleEl, question, activeLang, cropHint = '', historyIndex = -1) {
        if (!bubbleEl || !question) return;
        if (bubbleEl.querySelector('.chat-yt-section')) return;
        const chatBody = document.getElementById('chatBody');

        const ytSection = document.createElement('div');
        ytSection.className = 'chat-yt-section';
        ytSection.innerHTML = `
            <div class="chat-yt-heading"><i class="fab fa-youtube" style="color:#dc2626;"></i> <span>${esc(uiText('ytHeading'))}</span></div>
            <div style="font-size:0.74rem;color:var(--text-muted,#64748b);"><i class="fas fa-spinner fa-spin"></i> ${esc(uiText('ytLoading'))}</div>
        `;
        bubbleEl.appendChild(ytSection);
        if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;

        const clientKey = `${activeLang}::${cropHint}::${question.trim().toLowerCase()}`;
        if (ytClientCache.has(clientKey)) {
            const cachedData = ytClientCache.get(clientKey);
            renderVideoCards(ytSection, cachedData);
            if (historyIndex >= 0 && chatHistory[historyIndex] && Array.isArray(cachedData?.videos)) {
                chatHistory[historyIndex].ytVideos = cachedData.videos;
                persistChatHistory();
            }
            if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;
            return;
        }

        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 11000);
        try {
            const res = await fetch(`${getApiBase()}/ai-advisory/youtube-recommendations`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${getAuthToken()}`
                },
                signal: controller.signal,
                body: JSON.stringify({ question, language: activeLang, cropHint })
            });
            clearTimeout(tid);
            if (!res.ok) {
                renderVideoCards(ytSection, { available: false, reason: 'api_error', videos: [] });
            } else {
                const data = await res.json().catch(() => ({ available: false, reason: 'api_error', videos: [] }));
                if (data && data.available) {
                    ytClientCache.set(clientKey, data);
                    if (historyIndex >= 0 && chatHistory[historyIndex] && Array.isArray(data.videos) && data.videos.length > 0) {
                        chatHistory[historyIndex].ytVideos = data.videos;
                        persistChatHistory();
                    }
                }
                renderVideoCards(ytSection, data);
            }
        } catch (_) {
            clearTimeout(tid);
            renderVideoCards(ytSection, { available: false, reason: 'api_error', videos: [] });
        }
        if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;
    }

    function getPrimaryCropLabel(lang) {
        if (activeChatCrop && activeChatCrop.id) {
            const id = String(activeChatCrop.id).toLowerCase();
            const localizedActive = (CLIENT_CROP_NAMES[id] && CLIENT_CROP_NAMES[id][lang])
                || (activeChatCrop.names && activeChatCrop.names[lang]);
            const fromActive = localizedActive
                || (typeof window.translateCommodityName === 'function' ? window.translateCommodityName(id, lang) : '')
                || (activeChatCrop.names && activeChatCrop.names.en)
                || activeChatCrop.id;
            if (fromActive) return String(fromActive).replace(/\s*\([^)]+\)\s*$/, '').trim();
        }
        let rawCrop = activeChatCrop?.id || 'Tomato';
        if (!activeChatCrop) {
            try {
                const pinned = JSON.parse(localStorage.getItem('kv_pinned_crops') || '[]');
                if (Array.isArray(pinned) && pinned.length > 0 && pinned[0]) rawCrop = String(pinned[0]).trim();
            } catch (_) {}
        }
        const localizedTable = CLIENT_CROP_NAMES[String(rawCrop).toLowerCase()];
        if (localizedTable && localizedTable[lang]) {
            return localizedTable[lang];
        }
        if (typeof window.translateCommodityName === 'function') {
            return String(window.translateCommodityName(rawCrop, lang) || rawCrop).replace(/\s*\([^)]+\)\s*$/, '').trim();
        }
        return rawCrop;
    }

    const CLIENT_CROP_NAMES = {
        tomato: { en: 'Tomato', kn: 'ಟೊಮೆಟೊ', te: 'టమోటా', hi: 'टमाटर', ta: 'தக்காளி', ml: 'തക്കാളി', mr: 'टोमॅटो' },
        potato: { en: 'Potato', kn: 'ಆಲೂಗಡ್ಡೆ', te: 'బంగాళాదుంప', hi: 'आलू', ta: 'உருளைக்கிழங்கு', ml: 'ഉരുളക്കിഴങ്ങ്', mr: 'बटाटा' },
        onion: { en: 'Onion', kn: 'ಈರುಳ್ಳಿ', te: 'ఉల్లిపాయ', hi: 'प्याज', ta: 'வெங்காயம்', ml: 'ഉള്ളി', mr: 'कांदा' },
        chilli: { en: 'Chilli', kn: 'ಮೆಣಸಿನಕಾಯಿ', te: 'మిరప', hi: 'मिर्च', ta: 'மிளகாய்', ml: 'മുളക്', mr: 'मिरची' },
        paddy: { en: 'Paddy', kn: 'ಭತ್ತ', te: 'వరి', hi: 'धान', ta: 'நெல்', ml: 'നെല്ല്', mr: 'भात' },
        wheat: { en: 'Wheat', kn: 'ಗೋಧಿ', te: 'గోధుమ', hi: 'गेहूं', ta: 'கோதுமை', ml: 'ഗോതമ്പ്', mr: 'गहू' },
        cotton: { en: 'Cotton', kn: 'ಹತ್ತಿ', te: 'పత్తి', hi: 'कपास', ta: 'பருத்தி', ml: 'പരുത്തി', mr: 'कापूस' },
        maize: { en: 'Maize', kn: 'ಮೆಕ್ಕೆಜೋಳ', te: 'మొక్కజొన్న', hi: 'मक्का', ta: 'மக்காச்சோளம்', ml: 'ചോളം', mr: 'मका' },
        ragi: { en: 'Ragi', kn: 'ರಾಗಿ', te: 'రాగులు', hi: 'रागी', ta: 'கேழ்வரகு', ml: 'രാഗി', mr: 'नाचणी' },
        groundnut: { en: 'Groundnut', kn: 'ಕಡಲೆಕಾಯಿ', te: 'వేరుశనగ', hi: 'मूंगफली', ta: 'நிலக்கடலை', ml: 'നിലക്കടല', mr: 'भुईमूग' },
        sugarcane: { en: 'Sugarcane', kn: 'ಕಬ್ಬು', te: 'చెరకు', hi: 'गन्ना', ta: 'கரும்பு', ml: 'കരിമ്പ്', mr: 'ऊस' },
        banana: { en: 'Banana', kn: 'ಬಾಳೆ', te: 'అరటి', hi: 'केला', ta: 'வாழை', ml: 'വാഴ', mr: 'केळी' },
        turmeric: { en: 'Turmeric', kn: 'ಅರಿಶಿನ', te: 'పసుపు', hi: 'हल्दी', ta: 'மஞ்சள்', ml: 'മഞ്ഞൾ', mr: 'हळद' },
        soybean: { en: 'Soybean', kn: 'ಸೋಯಾಬೀನ್', te: 'సోయాబీన్', hi: 'सोयाबीन', ta: 'சோயாபீன்', ml: 'സോയാബീൻ', mr: 'सोयाबीन' },
        brinjal: { en: 'Brinjal', kn: 'ಬದನೆಕಾಯಿ', te: 'వంకాయ', hi: 'बैंगन', ta: 'கத்திரிக்காய்', ml: 'വഴുതന', mr: 'वांगी' },
        okra: { en: 'Okra', kn: 'ಬೆಂಡೆಕಾಯಿ', te: 'బెండకాయ', hi: 'भिंडी', ta: 'வெண்டைக்காய்', ml: 'വെണ്ടയ്ക്ക', mr: 'भेंडी' },
        mango: { en: 'Mango', kn: 'ಮಾವು', te: 'మామిడి', hi: 'आम', ta: 'மாம்பழம்', ml: 'മാങ്ങ', mr: 'आंबा' },
        coconut: { en: 'Coconut', kn: 'ತೆಂಗು', te: 'కొబ్బరి', hi: 'नारियल', ta: 'தென்னை', ml: 'തെങ്ങ്', mr: 'नारळ' }
    };

    const CLIENT_CROP_SYNONYMS = {
        'tomato': 'tomato', 'tamatar': 'tomato', 'टोमॅटो': 'tomato', 'टमाटर': 'tomato', 'టమోటా': 'tomato', 'టమాట': 'tomato', 'టొమాటో': 'tomato', 'ಟೊಮೆಟೊ': 'tomato', 'ಟೊಮೇಟೊ': 'tomato', 'ಟೊಮ್ಯಾಟೊ': 'tomato', 'தக்காளி': 'tomato', 'തക്കാളി': 'tomato',
        'potato': 'potato', 'aloo': 'potato', 'बटाटा': 'potato', 'आलू': 'potato', 'బంగాళదుంప': 'potato', 'బంగాళాదుంప': 'potato', 'ఆలుగడ్డ': 'potato', 'ಆಲೂಗಡ್ಡೆ': 'potato', 'ಆಲೂಗೆಡ್ಡೆ': 'potato', 'ಬಟಾಟೆ': 'potato', 'உருளைக்கிழங்கு': 'potato', 'ഉരുളക്കിഴങ്ങ്': 'potato',
        'onion': 'onion', 'pyaz': 'onion', 'कांदा': 'onion', 'प्याज': 'onion', 'ఉల్లిపాయ': 'onion', 'ఉల్లిగడ్డ': 'onion', 'ఉల్లి': 'onion', 'ಈರುಳ್ಳಿ': 'onion', 'ಉಳ್ಳಾಗಡ್ಡಿ': 'onion', 'வெங்காயம்': 'onion', 'ഉള്ളി': 'onion',
        'chilli': 'chilli', 'chili': 'chilli', 'mirchi': 'chilli', 'मिरची': 'chilli', 'मिर्च': 'chilli', 'మిరప': 'chilli', 'మిర్చి': 'chilli', 'ಮೆಣಸಿನಕಾಯಿ': 'chilli', 'ಮೆಣಸು': 'chilli', 'மிளகாய்': 'chilli', 'മുളക്': 'chilli',
        'paddy': 'paddy', 'rice': 'paddy', 'भात': 'paddy', 'धान': 'paddy', 'चावल': 'paddy', 'వరి': 'paddy', 'వడ్లు': 'paddy', 'బియ్యం': 'paddy', 'ಭತ್ತ': 'paddy', 'ಬತ್ತ': 'paddy', 'ಅಕ್ಕಿ': 'paddy', 'நெல்': 'paddy', 'നെല്ല്': 'paddy',
        'wheat': 'wheat', 'गहू': 'wheat', 'गेहूं': 'wheat', 'गेहूँ': 'wheat', 'గోధుమ': 'wheat', 'ಗೋಧಿ': 'wheat', 'கோதுமை': 'wheat', 'ഗോതമ്പ്': 'wheat',
        'cotton': 'cotton', 'कापूस': 'cotton', 'कपास': 'cotton', 'పత్తి': 'cotton', 'ప్రత్తి': 'cotton', 'ಹತ್ತಿ': 'cotton', 'பருத்தி': 'cotton', 'പരുത്തി': 'cotton',
        'maize': 'maize', 'corn': 'maize', 'मका': 'maize', 'मक्का': 'maize', 'మొక్కజొన్న': 'maize', 'మెಕ್ಕೆಜೋಳ': 'maize', 'ಜೋಳ': 'maize', 'மக்காச்சோளம்': 'maize',
        'ragi': 'ragi', 'नाचणी': 'ragi', 'रागी': 'ragi', 'రాగులు': 'ragi', 'రాగి': 'ragi', 'ರಾಗಿ': 'ragi', 'கேழ்வரகு': 'ragi', 'റാഗി': 'ragi',
        'groundnut': 'groundnut', 'peanut': 'groundnut', 'भुईमूग': 'groundnut', 'मूंगफली': 'groundnut', 'వేరుశనగ': 'groundnut', 'వేరుశెనగ': 'groundnut', 'ಕಡಲೆಕಾಯಿ': 'groundnut', 'ಶೇಂಗಾ': 'groundnut', 'நிலக்கடலை': 'groundnut',
        'sugarcane': 'sugarcane', 'ऊस': 'sugarcane', 'गन्ना': 'sugarcane', 'చెరకు': 'sugarcane', 'ಕಬ್ಬು': 'sugarcane', 'கரும்பு': 'sugarcane',
        'banana': 'banana', 'केळी': 'banana', 'केला': 'banana', 'అరటి': 'banana', 'ಬಾಳೆ': 'banana', 'ಕೆಲಾ': 'banana', 'வாழை': 'banana', 'വാഴ': 'banana',
        'turmeric': 'turmeric', 'हळद': 'turmeric', 'हल्दी': 'turmeric', 'పసుపు': 'turmeric', 'ಅರಿಶಿನ': 'turmeric', 'மஞ்சள்': 'turmeric', 'മഞ്ഞൾ': 'turmeric',
        'soybean': 'soybean', 'soyabean': 'soybean', 'సోయాబీన్': 'soybean', 'ಸೋಯಾಬೀನ್': 'soybean', 'सोयाबीन': 'soybean',
        'brinjal': 'brinjal', 'eggplant': 'brinjal', 'वांगी': 'brinjal', 'बैंगन': 'brinjal', 'వంకాయ': 'brinjal', 'ಬದನೆಕಾಯಿ': 'brinjal', 'ಬದನೆ': 'brinjal', 'கத்திரிக்காய்': 'brinjal',
        'okra': 'okra', 'bhindi': 'okra', 'भेंडी': 'okra', 'भिंडी': 'okra', 'బెండకాయ': 'okra', 'ಬೆಂಡೆಕಾಯಿ': 'okra',
        'mango': 'mango', 'आंबा': 'mango', 'आम': 'mango', 'మామిడి': 'mango', 'ಮಾವು': 'mango',
        'coconut': 'coconut', 'नारळ': 'coconut', 'नारियल': 'coconut', 'కొబ్బరి': 'coconut', 'ತೆಂಗು': 'coconut', 'ತೆಂಗಿನಕಾಯಿ': 'coconut'
    };

    let activeChatCrop = null;

    function getCropStorageKey() {
        return `${getHistoryStorageKey()}_crop`;
    }

    function setActiveChatCrop(cropObj) {
        if (!cropObj || !cropObj.id) return;
        const id = String(cropObj.id).toLowerCase();
        activeChatCrop = {
            id,
            names: Object.assign({ en: cropObj.id }, cropObj.names || {}, CLIENT_CROP_NAMES[id] || {})
        };
        try { localStorage.setItem(getCropStorageKey(), JSON.stringify(activeChatCrop)); } catch (_) {}
        renderQuickPrompts();
    }

    function detectClientCrop(text) {
        if (!text || typeof text !== 'string') return null;
        const lower = text.toLowerCase();
        for (const [syn, cropId] of Object.entries(CLIENT_CROP_SYNONYMS)) {
            if (lower.includes(syn)) {
                return { id: cropId, names: CLIENT_CROP_NAMES[cropId] || { en: cropId } };
            }
        }
        return null;
    }

    function hydrateActiveCropFromHistory() {
        try {
            const saved = JSON.parse(localStorage.getItem(getCropStorageKey()) || 'null');
            if (saved && saved.id) {
                activeChatCrop = saved;
                return;
            }
        } catch (_) {}
        for (let i = chatHistory.length - 1; i >= 0; i--) {
            if (chatHistory[i]?.role === 'user') {
                const found = detectClientCrop(chatHistory[i].content);
                if (found) {
                    activeChatCrop = found;
                    return;
                }
            }
        }
    }

    function renderQuickPrompts() {
        const container = document.getElementById('chatQuickPrompts');
        if (!container) return;
        const activeLang = getLang();
        const cropLabel = getPrimaryCropLabel(activeLang);
        const defs = [
            { icon: 'fa-bug', lbl: uiText('chipPest').replace('{crop}', cropLabel), q: uiText('chipPestQ').replace('{crop}', cropLabel) },
            { icon: 'fa-cloud-sun-rain', lbl: uiText('chipSpray'), q: uiText('chipSprayQ') },
            { icon: 'fa-seedling', lbl: uiText('chipFert').replace('{crop}', cropLabel), q: uiText('chipFertQ').replace('{crop}', cropLabel) },
            { icon: 'fa-indian-rupee-sign', lbl: uiText('chipPrice').replace('{crop}', cropLabel), q: uiText('chipPriceQ').replace('{crop}', cropLabel) }
        ];
        container.innerHTML = '';
        defs.forEach(d => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'chat-quick-chip';
            btn.innerHTML = `<i class="fas ${d.icon}"></i><span>${esc(d.lbl)}</span>`;
            btn.addEventListener('click', () => {
                const inputEl = document.getElementById('chatInput');
                if (inputEl && !chatPending) {
                    inputEl.value = d.q;
                    handleChatSubmit();
                }
            });
            container.appendChild(btn);
        });
    }

    function syncHeaderButtons() {
        const autoBtn = document.getElementById('chatAutoSpeakBtn');
        if (autoBtn) {
            autoBtn.classList.toggle('active', autoSpeakEnabled);
            autoBtn.setAttribute('aria-pressed', autoSpeakEnabled ? 'true' : 'false');
            autoBtn.title = uiText('autoSpeakTitle');
        }
        const clearBtn = document.getElementById('chatClearBtn');
        if (clearBtn) {
            clearBtn.title = uiText('clearChatTitle');
        }
        const photoBtn = document.getElementById('chatPhotoBtn');
        if (photoBtn) {
            if (!ENABLE_PHOTO_DIAGNOSIS) {
                photoBtn.hidden = true;
                photoBtn.style.display = 'none';
            } else {
                photoBtn.hidden = false;
                photoBtn.style.display = 'inline-flex';
                photoBtn.title = uiText('photoBtnTitle');
            }
        }
        const inputEl = document.getElementById('chatInput');
        if (inputEl && !document.getElementById('chatGreetingBubble')?.dataset?.userMessaged) {
            inputEl.placeholder = uiText('placeholder');
        }
    }

    function toggleAutoSpeak() {
        autoSpeakEnabled = !autoSpeakEnabled;
        try { localStorage.setItem('kv_chat_autospeak', autoSpeakEnabled ? 'true' : 'false'); } catch (_) {}
        syncHeaderButtons();
    }

    function clearChatbotHistory() {
        stopVoiceRecording();
        if (window.KrishiVoice) window.KrishiVoice.stop();
        chatHistory.length = 0;
        activeChatCrop = null;
        try {
            localStorage.removeItem(getHistoryStorageKey());
            localStorage.removeItem(getCropStorageKey());
        } catch (_) {}
        const chatBody = document.getElementById('chatBody');
        if (chatBody) {
            const greetText = typeof window.t === 'function' && window.t('dash_chat_greeting') !== 'dash_chat_greeting'
                ? window.t('dash_chat_greeting')
                : uiText('greeting');
            chatBody.innerHTML = `<div class="chat-bubble bot" id="chatGreetingBubble"><div class="chat-bot-text">${esc(greetText)}</div></div>`;
        }
        renderQuickPrompts();
        refreshGreetingVoice();
        setVoiceStatus('');
    }

    function buildBotHeaderHtml(source, isDegraded) {
        if (isDegraded || source === 'fallback') {
            return `<div class="chat-fallback-note"><i class="fas fa-circle-info"></i> <span>${esc(uiText('fallbackNotice'))}</span></div>`;
        }
        if (source === 'ai') {
            return `<div class="chat-source-pill is-ai"><i class="fas fa-sparkles"></i> <span>${esc(uiText('aiSourceBadge'))}</span></div>`;
        }
        if (source === 'cache' || source === 'db_cache') {
            return `<div class="chat-source-pill is-cached"><i class="fas fa-bolt"></i> <span>${esc(uiText('cachedSourceBadge'))}</span></div>`;
        }
        return '';
    }

    function restoreSavedChatBubbles() {
        if (chatHistory.length === 0) return;
        const chatBody = document.getElementById('chatBody');
        if (!chatBody) return;
        let lastUserQuestion = '';
        chatHistory.forEach((turn, idx) => {
            if (turn.role === 'user') {
                lastUserQuestion = turn.content;
                const uBubble = document.createElement('div');
                uBubble.className = 'chat-bubble user';
                uBubble.textContent = turn.content;
                chatBody.appendChild(uBubble);
            } else if (turn.role === 'assistant') {
                const isDegradedTurn = Boolean(turn.degraded || turn.source === 'fallback');
                const headerHtml = buildBotHeaderHtml(turn.source || 'history', isDegradedTurn);
                const bBubble = document.createElement('div');
                bBubble.className = 'chat-bubble bot';
                bBubble.innerHTML = `${headerHtml}<div class="chat-bot-text">${formatBotMessage(turn.content)}</div>`;
                chatBody.appendChild(bBubble);
                attachVoicePlaybackBar(bBubble, turn.content, turn.lang || getLang(), {
                    showFeedback: true,
                    showRetry: isDegradedTurn,
                    question: lastUserQuestion,
                    source: turn.source || 'history',
                    historyIndex: idx,
                    initialRating: turn.rating || ''
                });
                if (Array.isArray(turn.ytVideos) && turn.ytVideos.length > 0) {
                    const ytSec = document.createElement('div');
                    ytSec.className = 'chat-yt-section';
                    bBubble.appendChild(ytSec);
                    renderVideoCards(ytSec, { available: true, videos: turn.ytVideos });
                }
            }
        });
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    // Preserved photo handler (disabled by default via ENABLE_PHOTO_DIAGNOSIS)
    async function handleChatPhotoFile(file) {
        if (!ENABLE_PHOTO_DIAGNOSIS || !file || chatPending) return;
        const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!validTypes.includes(file.type)) {
            setVoiceStatus(uiText('photoInvalidType'), true, false);
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setVoiceStatus(uiText('photoTooLarge'), true, false);
            return;
        }
        const token = getAuthToken();
        if (!token) {
            setVoiceStatus(uiText('signInRequired'), true, false);
            return;
        }

        const chatInputEl = document.getElementById('chatInput');
        const notes = chatInputEl ? chatInputEl.value.trim() : '';
        const activeLang = getLang();
        const prevUserTurns = chatHistory.filter(h => h.role === 'user').map(h => h.content).join(' ');
        const cropGuess = getPrimaryCropLabel('en') || 'Crop';

        chatPending = true;
        const sendBtn = document.getElementById('sendChat');
        const micBtn = document.getElementById('chatMicBtn');
        const photoBtn = document.getElementById('chatPhotoBtn');
        if (sendBtn) sendBtn.disabled = true;
        if (micBtn) micBtn.disabled = true;
        if (photoBtn) photoBtn.disabled = true;
        if (chatInputEl) chatInputEl.disabled = true;
        setVoiceStatus('');

        const chatBody = document.getElementById('chatBody');
        const previewUrl = URL.createObjectURL(file);
        const userBubble = document.createElement('div');
        userBubble.className = 'chat-bubble user';
        userBubble.innerHTML = `<img src="${previewUrl}" alt="Leaf photo" class="chat-photo-preview"><div>${esc(notes || uiText('photoUserLabel'))}</div>`;
        chatBody.appendChild(userBubble);

        const userTurnMsg = notes ? `${uiText('photoUserLabel')}: ${notes}` : uiText('photoUserLabel');
        chatHistory.push({ role: 'user', content: userTurnMsg, lang: activeLang });
        if (chatHistory.length > HISTORY_MAX) chatHistory.splice(0, chatHistory.length - HISTORY_MAX);
        persistChatHistory();
        if (chatInputEl) chatInputEl.value = '';
        chatBody.scrollTop = chatBody.scrollHeight;

        const typingBubble = document.createElement('div');
        typingBubble.className = 'chat-bubble bot';
        typingBubble.innerHTML = '<i class="fas fa-microscope fa-fade"></i>';
        chatBody.appendChild(typingBubble);
        chatBody.scrollTop = chatBody.scrollHeight;

        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 28000);

        try {
            const fd = new FormData();
            fd.append('image', file);
            fd.append('crop', cropGuess);
            fd.append('plantPart', 'Leaf');
            fd.append('notes', notes);
            fd.append('lang', activeLang);

            const res = await fetch(`${getApiBase()}/crop-alerts/photo-diagnosis`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: fd,
                signal: controller.signal
            });
            clearTimeout(tid);
            typingBubble.remove();

            const data = await res.json().catch(() => ({}));
            const botBubble = document.createElement('div');
            botBubble.className = 'chat-bubble bot';

            if (!res.ok || !data.success || !data.diagnosis) {
                botBubble.classList.add('chat-error-bubble');
                botBubble.innerHTML = `<div class="chat-error-text"><i class="fas fa-triangle-exclamation"></i> ${esc(data.error || uiText('serverError'))}</div>`;
                chatBody.appendChild(botBubble);
            } else {
                const d = data.diagnosis;
                const lines = [
                    `**${d.conditionTitle || 'Leaf Assessment'}** (${d.confidenceLevel || 'Moderate'})`,
                    ...(Array.isArray(d.visualSigns) && d.visualSigns.length ? [`• ${d.visualSigns.join(', ')}`] : []),
                    ...(Array.isArray(d.safeActions) ? d.safeActions.map(a => `• ${a}`) : []),
                    ...(d.consultKvkNote ? [`• ${d.consultKvkNote}`] : [])
                ];
                const replyText = lines.join('\n');
                chatHistory.push({ role: 'assistant', content: replyText, lang: activeLang, source: 'photo_diagnosis' });
                if (chatHistory.length > HISTORY_MAX) chatHistory.splice(0, chatHistory.length - HISTORY_MAX);
                persistChatHistory();
                const histIdx = chatHistory.length - 1;

                botBubble.innerHTML = `<div class="chat-bot-text">${formatBotMessage(replyText)}</div>`;
                chatBody.appendChild(botBubble);
                const controls = attachVoicePlaybackBar(botBubble, replyText, activeLang, {
                    showFeedback: true,
                    question: userTurnMsg,
                    source: 'photo_diagnosis',
                    historyIndex: histIdx
                });
                if (autoSpeakEnabled && controls?.playBtn) {
                    controls.playBtn.click();
                }
                loadYoutubeRecommendationsAsync(botBubble, `${d.conditionTitle || cropGuess} pest disease`, activeLang, `${cropGuess} ${prevUserTurns}`.slice(0, 120), histIdx);
            }
            chatBody.scrollTop = chatBody.scrollHeight;
        } catch (err) {
            clearTimeout(tid);
            typingBubble.remove();
            const errBubble = document.createElement('div');
            errBubble.className = 'chat-bubble bot chat-error-bubble';
            errBubble.innerHTML = `<div class="chat-error-text"><i class="fas fa-wifi"></i> ${esc(err.name === 'AbortError' ? uiText('timeoutError') : uiText('networkError'))}</div>`;
            chatBody.appendChild(errBubble);
        } finally {
            chatPending = false;
            if (sendBtn) sendBtn.disabled = false;
            if (micBtn) micBtn.disabled = false;
            if (photoBtn) photoBtn.disabled = false;
            if (chatInputEl) {
                chatInputEl.disabled = false;
                chatInputEl.focus();
            }
        }
    }

    function appendErrorBubbleWithRetry(chatBody, msgText, originalQuestion, existingBotTurnIndex, viaVoice, insertBeforeNode) {
        const errBubble = document.createElement('div');
        errBubble.className = 'chat-bubble bot chat-error-bubble';
        errBubble.innerHTML = `<div class="chat-error-text"><i class="fas fa-triangle-exclamation"></i> <span>${esc(msgText)}</span></div>`;
        const actions = document.createElement('div');
        actions.className = 'chat-error-actions';
        actions.appendChild(createRetryButton(originalQuestion, errBubble, existingBotTurnIndex, viaVoice, false));
        errBubble.appendChild(actions);

        if (insertBeforeNode && insertBeforeNode.parentNode === chatBody) {
            chatBody.insertBefore(errBubble, insertBeforeNode);
        } else {
            chatBody.appendChild(errBubble);
        }
        return errBubble;
    }

    async function handleChatSubmit(submitOpts = null) {
        if (chatPending) return;
        const opts = submitOpts && typeof submitOpts === 'object' ? submitOpts : {};
        const chatInputEl = document.getElementById('chatInput');
        const chatBody = document.getElementById('chatBody');
        if (!chatBody) return;

        const rawMsg = typeof opts.retryQuestion === 'string'
            ? opts.retryQuestion
            : (chatInputEl ? chatInputEl.value : '');
        const msg = rawMsg.trim();
        if (!msg) {
            setVoiceStatus(uiText('emptyMsgHint'), true, false);
            chatInputEl?.focus();
            return;
        }

        const token = getAuthToken();
        if (!token) {
            setVoiceStatus(uiText('signInRequired'), true, false);
            return;
        }

        const activeLang = getLang();
        const isRetry = Boolean(opts.existingUserTurn);
        const replaceBubbleEl = opts.replaceBubbleEl || null;
        let existingBotTurnIndex = typeof opts.existingBotTurnIndex === 'number' ? opts.existingBotTurnIndex : -1;

        stopVoiceRecording();
        if (window.KrishiVoice) window.KrishiVoice.stop();

        chatPending = true;
        const sendBtn = document.getElementById('sendChat');
        const micBtn = document.getElementById('chatMicBtn');
        const photoBtn = document.getElementById('chatPhotoBtn');
        if (sendBtn) sendBtn.disabled = true;
        if (micBtn) micBtn.disabled = true;
        if (photoBtn) photoBtn.disabled = true;
        if (chatInputEl) chatInputEl.disabled = true;
        setVoiceStatus('');

        const greetEl = document.getElementById('chatGreetingBubble');
        if (greetEl) greetEl.dataset.userMessaged = 'true';

        if (!isRetry) {
            const userBubble = document.createElement('div');
            userBubble.className = 'chat-bubble user';
            userBubble.textContent = msg;
            chatBody.appendChild(userBubble);
            chatHistory.push({ role: 'user', content: msg, lang: activeLang });
            if (chatHistory.length > HISTORY_MAX) chatHistory.splice(0, chatHistory.length - HISTORY_MAX);
            persistChatHistory();
            if (chatInputEl) chatInputEl.value = '';
        }

        const detectedClientCrop = detectClientCrop(msg);
        if (detectedClientCrop) setActiveChatCrop(detectedClientCrop);

        const typingBubble = document.createElement('div');
        typingBubble.className = 'chat-bubble bot chat-typing-bubble';
        typingBubble.innerHTML = '<i class="fas fa-ellipsis-h fa-fade"></i>';
        if (replaceBubbleEl && replaceBubbleEl.parentNode === chatBody) {
            chatBody.replaceChild(typingBubble, replaceBubbleEl);
        } else {
            chatBody.appendChild(typingBubble);
        }
        chatBody.scrollTop = chatBody.scrollHeight;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 22000);

        try {
            const ctx = (typeof window.getKvChatContext === 'function' ? window.getKvChatContext() : window.kvChatContext) || {};
            const locParts = [ctx.city || window.currentCity, ctx.district || window.currentDistrict, ctx.state || window.currentState].filter(Boolean);
            const locString = locParts.length > 0 ? `${locParts.join(', ')}, India` : 'India';
            const weatherData = ctx.weatherData || window.lastWeatherData || null;

            const userIdxInHistory = isRetry ? Math.max(-1, existingBotTurnIndex - 1) : -1;
            const historySlice = (isRetry && existingBotTurnIndex >= 0)
                ? chatHistory.slice(0, Math.max(0, existingBotTurnIndex)).slice(-6)
                : chatHistory.slice(-6);

            const res = await fetch(`${getApiBase()}/ai-advisory/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                signal: controller.signal,
                body: JSON.stringify({
                    weatherData,
                    message: msg,
                    language: activeLang,
                    location: locString,
                    history: historySlice
                })
            });
            clearTimeout(timeoutId);

            if (!res.ok) {
                await res.json().catch(() => ({}));
                let localizedErr = uiText('serverError');
                if (res.status === 401 || res.status === 403) localizedErr = uiText('signInRequired');
                else if (res.status === 429) localizedErr = uiText('rateLimitError');

                const errBubble = appendErrorBubbleWithRetry(chatBody, localizedErr, msg, existingBotTurnIndex, Boolean(opts.viaVoice), typingBubble);
                typingBubble.remove();
                errBubble.scrollIntoView({ block: 'nearest' });
                return;
            }

            const data = await res.json();
            const advice = (data?.advice || '').trim();
            if (!advice) {
                const errBubble = appendErrorBubbleWithRetry(chatBody, uiText('emptyReplyError'), msg, existingBotTurnIndex, Boolean(opts.viaVoice), typingBubble);
                typingBubble.remove();
                errBubble.scrollIntoView({ block: 'nearest' });
                return;
            }

            if (data.activeCrop) setActiveChatCrop(data.activeCrop);
            const replyLang = CHAT_UI_I18N[data.language] ? data.language : activeLang;
            const isDegradedFallback = Boolean(data.degraded || data.source === 'fallback');
            const historyTurn = {
                role: 'assistant',
                content: advice,
                lang: replyLang,
                source: data.source || 'ai',
                degraded: isDegradedFallback,
                fallbackReason: data.fallbackReason || null
            };

            let histIdx = -1;
            if (existingBotTurnIndex >= 0 && chatHistory[existingBotTurnIndex]?.role === 'assistant') {
                chatHistory[existingBotTurnIndex] = historyTurn;
                histIdx = existingBotTurnIndex;
            } else if (userIdxInHistory >= 0 && chatHistory[userIdxInHistory + 1]?.role === 'assistant') {
                chatHistory[userIdxInHistory + 1] = historyTurn;
                histIdx = userIdxInHistory + 1;
            } else {
                chatHistory.push(historyTurn);
                if (chatHistory.length > HISTORY_MAX) chatHistory.splice(0, chatHistory.length - HISTORY_MAX);
                histIdx = chatHistory.length - 1;
            }
            persistChatHistory();

            const botBubble = document.createElement('div');
            botBubble.className = 'chat-bubble bot';
            const noticeHtml = buildBotHeaderHtml(data.source || 'ai', isDegradedFallback);
            botBubble.innerHTML = `${noticeHtml}<div class="chat-bot-text">${formatBotMessage(advice)}</div>`;

            if (typingBubble.parentNode === chatBody) {
                chatBody.replaceChild(botBubble, typingBubble);
            } else {
                chatBody.appendChild(botBubble);
            }

            const voiceControls = attachVoicePlaybackBar(botBubble, advice, replyLang, {
                showFeedback: true,
                showRetry: isDegradedFallback,
                viaVoice: Boolean(opts.viaVoice),
                question: msg,
                source: data.source || 'ai',
                historyIndex: histIdx
            });

            if (autoSpeakEnabled && voiceControls?.playBtn) {
                voiceControls.playBtn.click();
            }

            const recentTopic = historySlice.map(h => h.content).join(' ').slice(0, 120);
            const activeCropHint = [data.activeCrop?.names?.en || data.activeCrop?.id || activeChatCrop?.names?.en || '', recentTopic].filter(Boolean).join(' ');
            loadYoutubeRecommendationsAsync(botBubble, msg, replyLang, activeCropHint, histIdx);
            chatBody.scrollTop = chatBody.scrollHeight;
        } catch (e) {
            clearTimeout(timeoutId);
            const localizedErr = e.name === 'AbortError' ? uiText('timeoutError') : uiText('networkError');
            const errBubble = appendErrorBubbleWithRetry(chatBody, localizedErr, msg, existingBotTurnIndex, Boolean(opts.viaVoice), typingBubble);
            typingBubble.remove();
            errBubble.scrollIntoView({ block: 'nearest' });
            chatBody.scrollTop = chatBody.scrollHeight;
        } finally {
            chatPending = false;
            if (sendBtn) sendBtn.disabled = false;
            if (micBtn) micBtn.disabled = false;
            if (photoBtn) photoBtn.disabled = false;
            if (chatInputEl) {
                chatInputEl.disabled = false;
                chatInputEl.focus();
            }
        }
    }

    function ensureChatbotDom() {
        const path = (window.location?.pathname || '').toLowerCase();
        if (/\/(login|register|signup|index|admin-login|admin-dashboard)\.html$/.test(path) || path === '/') {
            return { chatFab: document.getElementById('chatFab'), widget: document.getElementById('chatbot-widget') };
        }

        let chatFab = document.getElementById('chatFab');
        let widget = document.getElementById('chatbot-widget');
        if (!chatFab) {
            chatFab = document.createElement('button');
            chatFab.type = 'button';
            chatFab.id = 'chatFab';
            chatFab.setAttribute('aria-label', 'Open Krishi AI Voice & Chat Assistant');
            chatFab.setAttribute('aria-controls', 'chatbot-widget');
            chatFab.setAttribute('aria-expanded', 'false');
            const headerRight = document.querySelector('.header-nav-right');
            if (headerRight) {
                chatFab.className = 'nav-chat-fab';
                chatFab.title = uiText('chatTitle');
                chatFab.innerHTML = `<i class="fas fa-comment-dots"></i><span class="nav-chat-fab-label" data-i18n="dash_chat_header">${esc(uiText('chatTitle'))}</span>`;
                headerRight.prepend(chatFab);
            } else {
                chatFab.className = 'nav-chat-fab kv-fallback-chat-fab';
                chatFab.innerHTML = '<i class="fas fa-comment-dots"></i>';
                document.body.appendChild(chatFab);
            }
        }

        if (!widget) {
            widget = document.createElement('div');
            widget.id = 'chatbot-widget';
            widget.className = 'glass';
            widget.setAttribute('role', 'dialog');
            widget.setAttribute('aria-label', 'Krishi AI Assistant');
            widget.innerHTML = `
                <div class="chat-header">
                    <span><i class="fas fa-robot"></i> <span data-i18n="dash_chat_header">${esc(uiText('chatTitle'))}</span> <span id="chatLangBadge" class="chat-lang-pill">${esc(uiText('langName'))}</span></span>
                    <div class="chat-header-actions">
                        <button type="button" class="chat-close" id="closeChat" aria-label="Close Chat"><i class="fas fa-times"></i></button>
                    </div>
                </div>
                <div class="chat-body" id="chatBody">
                    <div class="chat-bubble bot" id="chatGreetingBubble"><div class="chat-bot-text">${esc(uiText('greeting'))}</div></div>
                </div>
                <div id="chatVoiceStatus" class="chat-voice-status" aria-live="polite"></div>
                <div class="chat-footer">
                    <input type="text" id="chatInput" class="form-control" placeholder="${esc(uiText('placeholder'))}">
                    <button type="button" id="chatMicBtn" class="chat-mic-btn" title="Voice Input" aria-label="Start Voice Input"><i class="fas fa-microphone"></i></button>
                    <button type="button" id="sendChat" class="btn btn-primary" aria-label="Send Message"><i class="fas fa-paper-plane"></i></button>
                </div>
            `;
            document.body.appendChild(widget);
        }

        const header = widget.querySelector('.chat-header');
        const closeBtn = widget.querySelector('#closeChat');
        if (header && closeBtn && !document.getElementById('chatAutoSpeakBtn')) {
            let actionsWrap = header.querySelector('.chat-header-actions');
            if (!actionsWrap) {
                actionsWrap = document.createElement('div');
                actionsWrap.className = 'chat-header-actions';
                closeBtn.parentNode.insertBefore(actionsWrap, closeBtn);
                actionsWrap.appendChild(closeBtn);
            }
            const autoBtn = document.createElement('button');
            autoBtn.type = 'button';
            autoBtn.id = 'chatAutoSpeakBtn';
            autoBtn.className = 'chat-hdr-btn';
            autoBtn.innerHTML = `<i class="fas fa-volume-high"></i>`;
            actionsWrap.insertBefore(autoBtn, closeBtn);

            const clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.id = 'chatClearBtn';
            clearBtn.className = 'chat-hdr-btn';
            clearBtn.innerHTML = `<i class="fas fa-trash-can"></i>`;
            actionsWrap.insertBefore(clearBtn, closeBtn);
        }

        const footer = widget.querySelector('.chat-footer');
        if (footer && !document.getElementById('chatQuickPrompts')) {
            const qp = document.createElement('div');
            qp.id = 'chatQuickPrompts';
            qp.className = 'chat-quick-prompts';
            footer.parentNode.insertBefore(qp, footer);
        }

        if (header && !document.getElementById('chatLangBadge')) {
            const titleSpan = header.querySelector('span');
            if (titleSpan) {
                const badge = document.createElement('span');
                badge.id = 'chatLangBadge';
                badge.className = 'chat-lang-pill';
                badge.textContent = uiText('langName');
                titleSpan.appendChild(badge);
            }
        }

        if (footer && !document.getElementById('chatVoiceStatus')) {
            const vs = document.createElement('div');
            vs.id = 'chatVoiceStatus';
            vs.className = 'chat-voice-status';
            vs.setAttribute('aria-live', 'polite');
            footer.parentNode.insertBefore(vs, footer);
        }

        const existingPhotoBtn = document.getElementById('chatPhotoBtn');
        if (ENABLE_PHOTO_DIAGNOSIS) {
            if (footer && !existingPhotoBtn) {
                const pBtn = document.createElement('button');
                pBtn.type = 'button';
                pBtn.id = 'chatPhotoBtn';
                pBtn.className = 'chat-photo-btn';
                pBtn.title = uiText('photoBtnTitle');
                pBtn.setAttribute('aria-label', uiText('photoBtnTitle'));
                pBtn.innerHTML = '<i class="fas fa-camera"></i>';

                const pInput = document.createElement('input');
                pInput.type = 'file';
                pInput.id = 'chatPhotoInput';
                pInput.accept = 'image/jpeg,image/png,image/webp';
                pInput.style.display = 'none';

                const sendBtnEl = document.getElementById('sendChat');
                if (sendBtnEl) {
                    footer.insertBefore(pBtn, sendBtnEl);
                    footer.insertBefore(pInput, sendBtnEl);
                } else {
                    footer.appendChild(pBtn);
                    footer.appendChild(pInput);
                }
            }
        } else if (existingPhotoBtn) {
            existingPhotoBtn.hidden = true;
            existingPhotoBtn.style.display = 'none';
        }

        if (footer && !document.getElementById('chatMicBtn')) {
            const micBtn = document.createElement('button');
            micBtn.type = 'button';
            micBtn.id = 'chatMicBtn';
            micBtn.className = 'chat-mic-btn';
            micBtn.title = 'Voice Input';
            micBtn.setAttribute('aria-label', 'Start Voice Input');
            micBtn.innerHTML = '<i class="fas fa-microphone"></i>';
            const sendBtnEl = document.getElementById('sendChat');
            if (sendBtnEl) footer.insertBefore(micBtn, sendBtnEl);
            else footer.appendChild(micBtn);
        }

        const firstBubble = widget.querySelector('#chatBody .chat-bubble.bot');
        if (firstBubble && !firstBubble.id) {
            firstBubble.id = 'chatGreetingBubble';
            const rawGreeting = firstBubble.textContent.trim();
            firstBubble.innerHTML = `<div class="chat-bot-text">${esc(rawGreeting)}</div>`;
        }

        return { chatFab, widget };
    }

    function openChatbotPanel() {
        const { widget } = ensureChatbotDom();
        if (!widget) return;
        setChatbotOpenState(true);
        const input = document.getElementById('chatInput');
        if (input) setTimeout(() => input.focus(), 80);
    }

    function closeChatbotPanel() {
        stopVoiceRecording();
        if (window.KrishiVoice) window.KrishiVoice.stop();
        setChatbotOpenState(false);
    }

    function openChatbotWithCrop(cropName, prefillQuestion = '') {
        openChatbotPanel();
        if (cropName) {
            const cObj = detectClientCrop(cropName) || { id: String(cropName).toLowerCase(), names: { en: cropName } };
            setActiveChatCrop(cObj);
        }
        const input = document.getElementById('chatInput');
        if (input && prefillQuestion) {
            input.value = prefillQuestion;
            input.focus();
        }
    }

    let chatbotInitialized = false;

    function refreshGreetingVoice() {
        const greetBubble = document.getElementById('chatGreetingBubble');
        if (!greetBubble) return;
        const lang = getLang();
        const greetText = typeof window.t === 'function' && window.t('dash_chat_greeting') !== 'dash_chat_greeting'
            ? window.t('dash_chat_greeting')
            : uiText('greeting');

        const existingCtrl = greetBubble.querySelector('.chat-voice-controls');
        if (existingCtrl) existingCtrl.remove();

        const textEl = greetBubble.querySelector('.chat-bot-text');
        if (!greetBubble.dataset.userMessaged || greetBubble.dataset.userMessaged === 'false') {
            if (textEl) {
                textEl.textContent = greetText;
            } else {
                greetBubble.innerHTML = `<div class="chat-bot-text">${esc(greetText)}</div>`;
            }
        }
        attachVoicePlaybackBar(greetBubble, greetText, lang);
    }

    function initChatbotAssistant() {
        if (chatbotInitialized) return;
        const { chatFab, widget } = ensureChatbotDom();
        if (!chatFab || !widget) return;
        chatbotInitialized = true;

        syncChatLanguageBadge();
        syncHeaderButtons();
        loadPersistedChatHistory();
        hydrateActiveCropFromHistory();
        renderQuickPrompts();
        refreshGreetingVoice();
        restoreSavedChatBubbles();

        setChatbotOpenState(widget.classList.contains('active'));

        chatFab.addEventListener('click', openChatbotPanel);
        document.getElementById('closeChat')?.addEventListener('click', closeChatbotPanel);
        document.getElementById('chatAutoSpeakBtn')?.addEventListener('click', toggleAutoSpeak);
        document.getElementById('chatClearBtn')?.addEventListener('click', clearChatbotHistory);
        if (ENABLE_PHOTO_DIAGNOSIS) {
            document.getElementById('chatPhotoBtn')?.addEventListener('click', () => {
                document.getElementById('chatPhotoInput')?.click();
            });
            document.getElementById('chatPhotoInput')?.addEventListener('change', (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleChatPhotoFile(f);
            });
        }
        document.getElementById('chatMicBtn')?.addEventListener('click', toggleChatVoiceInput);
        document.getElementById('sendChat')?.addEventListener('click', () => handleChatSubmit());
        document.getElementById('chatInput')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleChatSubmit();
        });

        window.addEventListener('krishi:languageChanged', () => {
            stopVoiceRecording();
            syncChatLanguageBadge();
            syncHeaderButtons();
            renderQuickPrompts();
            refreshGreetingVoice();
        });
        window.addEventListener('pagehide', stopVoiceRecording);
    }

    window.KrishiChatbotAssistant = {
        init: initChatbotAssistant,
        open: openChatbotPanel,
        close: closeChatbotPanel,
        isOpen: function () {
            const w = document.getElementById('chatbot-widget');
            return Boolean(w && w.classList.contains('active'));
        },
        openWithCrop: openChatbotWithCrop,
        toggleVoiceInput: toggleChatVoiceInput,
        sendMessage: handleChatSubmit,
        refreshGreeting: refreshGreetingVoice,
        clearHistory: clearChatbotHistory
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initChatbotAssistant);
    } else {
        initChatbotAssistant();
    }
})(window, document);
