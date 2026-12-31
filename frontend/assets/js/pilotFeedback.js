(function (window, document) {
  'use strict';

  const FEEDBACK_FORM_LANGS = ['en', 'hi', 'kn', 'te'];

  const PILOT_DICT = {
    en: {
      backHome: 'Back to Home',
      backDash: 'Back to Dashboard',
      badge: 'FARMER PILOT EVALUATION • LIVE WEBSITE FEEDBACK',
      heading: 'KRISHI VAANI Farmer Pilot Feedback Form',
      subtitle: 'Thank you for using KRISHI VAANI. Please share your honest experience (takes 3–5 minutes). Your feedback helps us improve the platform for farmers.',
      consentNote: 'Pilot Privacy Notice: Please share only your feedback. Never enter passwords, Aadhaar numbers, OTPs, IFSC codes, or bank/UPI account details anywhere on this form.',
      langFallbackNotice: 'This pilot feedback form is currently available in English, Hindi, Kannada, and Telugu. Your selected KRISHI VAANI app language remains unchanged.',
      metaHeading: 'Farmer & Test Details (Optional)',
      metaFields: [
        { key: 'farmerName', label: 'Farmer Name (Optional)', placeholder: 'e.g., Basavaraj' },
        { key: 'villageDistrict', label: 'Village / District & State', placeholder: 'e.g., Mandya, Karnataka' },
        { key: 'testDate', label: 'Date Tested', placeholder: 'DD / MM / YYYY' },
        { key: 'deviceType', label: 'Phone / Device Used', options: ['Android Mobile', 'iPhone', 'Computer / Laptop'] }
      ],
      q1Title: '1. Preferred Language for Using KRISHI VAANI',
      q1Hint: 'Select the language you tested or prefer to read alerts in:',
      langOptions: [
        { val: 'en', label: 'English' },
        { val: 'hi', label: 'हिन्दी (Hindi)' },
        { val: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
        { val: 'te', label: 'తెలుగు (Telugu)' },
        { val: 'ta', label: 'தமிழ் (Tamil)' },
        { val: 'ml', label: 'മലയാളം (Malayalam)' }
      ],
      ratingScaleLegend: '1 = Very Poor / Hard   •   2 = Needs Work   •   3 = Okay   •   4 = Good   •   5 = Very Good / Easy',
      commentLabel: 'Optional Comment:',
      commentPlaceholder: 'Write short notes or examples (optional)...',
      ratings: [
        { id: 'reg_login', num: '2', title: 'Ease of Registration & Login', desc: 'Finding your State/UT (36 states list search), creating an 8+ character password, and signing in.' },
        { id: 'dashboard', num: '3', title: 'Dashboard Usefulness', desc: 'Today’s Agricultural Status, AI Crop Advisor, My Saved Crops, and Farm Accounts quick access.' },
        { id: 'mandi', num: '4', title: 'Mandi Price Accuracy & Usefulness', desc: 'Finding your district/commodity modal rates, checking nearby APMC mandis, and reading price trends.' },
        { id: 'weather', num: '5', title: 'Weather Information Usefulness', desc: 'Current temperature/humidity/wind, 24-hour forecast, spray window, and location refresh.' },
        { id: 'crop_alerts', num: '6', title: 'Crop Alert Usefulness', desc: 'Smart Crop Alert Engine warnings, 5-day field outlook, Listen Alerts audio, and AlertGuard rules.' },
        { id: 'notif_lang', num: '7', title: 'Notification Delivery & Language Accuracy', desc: 'Receiving alerts cleanly and seeing notification titles, messages, and history in your selected language.' },
        { id: 'news_subsidies', num: '8', title: 'Agri-News & Government Subsidies Usefulness', desc: 'Reading translated farm news and checking eligible Central/State schemes & Subsidies Assistant.' },
        { id: 'marketplace', num: '9', title: 'Marketplace Experience', desc: 'Viewing Farmer Sell Offers / Buyer Requirements, filtering crops, or posting a produce listing.' }
      ],
      q10Title: '10. Problems Encountered During Testing',
      q10Hint: 'Select any issue you faced (leave unchecked if everything worked smoothly):',
      problems: [
        'No major problem faced',
        'Difficulty registering or finding State / Village',
        'Forgot password / Login difficulty',
        'Slow page loading or weak village internet',
        'Wrong location or inaccurate local weather',
        'Mandi prices missing or outdated for my crop/district',
        'Translation / text looked unclear in my language',
        'Notifications did not arrive or appeared in wrong language',
        'Buttons or text looked crowded on mobile phone'
      ],
      q10OtherLabel: 'Other problem details (Optional):',
      q10OtherPlaceholder: 'Describe what happened and on which page...',
      q11Title: '11. Suggestions for Improvement',
      q11Hint: 'What new feature, crop, mandi, or change would help you most in daily farming?',
      q11Placeholder: 'Write your suggestions here...',
      q12Title: '12. Overall Satisfaction & Recommendation',
      q12SubA: 'Overall, how satisfied are you with KRISHI VAANI? (1 = Very Unsatisfied, 5 = Very Satisfied)',
      q12SubB: 'Would you recommend KRISHI VAANI to other farmers in your village?',
      recommendOptions: [
        { val: 'yes', label: 'Yes, definitely' },
        { val: 'maybe', label: 'Maybe, after a few fixes' },
        { val: 'no', label: 'No' }
      ],
      submitBtn: 'Submit Feedback',
      submittingBtn: 'Submitting...',
      printBtn: 'Print / Save PDF',
      resetBtn: 'Clear Form',
      submitAnotherBtn: 'Submit Another Response',
      successTitle: 'Thank you! Your feedback has been saved.',
      successDesc: 'Your pilot feedback helps us improve KRISHI VAANI for farmers across India.',
      duplicateDesc: 'Your feedback was already recorded safely. Thank you!',
      refLabel: 'Reference ID:',
      errEmpty: 'Please select at least one rating, problem option, or suggestion before submitting.',
      errSensitive: 'For your safety, please remove any password, Aadhaar number, IFSC code, or bank/card number before submitting.',
      errRateLimit: 'Too many feedback submissions from this network right now. Please try again later.',
      errNetwork: 'Could not send feedback right now. Please check your internet connection and try again.'
    },

    hi: {
      backHome: 'होम पेज पर लौटें',
      backDash: 'डैशबोर्ड पर जाएं',
      badge: 'किसान पायलट मूल्यांकन • लाइव वेबसाइट फ़ीडबैक',
      heading: 'कृषि वाणी (KRISHI VAANI) किसान पायलट फ़ीडबैक फ़ॉर्म',
      subtitle: 'कृषि वाणी का उपयोग करने के लिए धन्यवाद। कृपया अपना अनुभव साझा करें (3–5 मिनट)। आपके सुझाव किसानों के लिए ऐप को और बेहतर बनाने में मदद करते हैं।',
      consentNote: 'गोपनीयता सूचना: कृपया केवल अपना अनुभव साझा करें। इस फ़ॉर्म पर कभी भी पासवर्ड, आधार नंबर, OTP, IFSC कोड या बैंक/UPI खाता विवरण न लिखें।',
      langFallbackNotice: 'यह पायलट फ़ीडबैक फ़ॉर्म हिंदी, अंग्रेज़ी, कन्नड़ और तेलुगु में उपलब्ध है। आपकी ऐप भाषा सेटिंग सुरक्षित है।',
      metaHeading: 'किसान और परीक्षण विवरण (वैकल्पिक)',
      metaFields: [
        { key: 'farmerName', label: 'किसान का नाम (वैकल्पिक)', placeholder: 'उदा. रामेश्वर' },
        { key: 'villageDistrict', label: 'गाँव / ज़िला और राज्य', placeholder: 'उदा. इंदौर, मध्य प्रदेश' },
        { key: 'testDate', label: 'परीक्षण की तिथि', placeholder: 'दिन / माह / वर्ष' },
        { key: 'deviceType', label: 'उपयोग किया गया फ़ोन/डिवाइस', options: ['Android मोबाइल', 'iPhone', 'कंप्यूटर / लैपटॉप'] }
      ],
      q1Title: '1. कृषि वाणी उपयोग करने के लिए पसंदीदा भाषा',
      q1Hint: 'वह भाषा चुनें जिसमें आपने परीक्षण किया या अलर्ट पढ़ना चाहते हैं:',
      langOptions: [
        { val: 'en', label: 'English' },
        { val: 'hi', label: 'हिन्दी (Hindi)' },
        { val: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
        { val: 'te', label: 'తెలుగు (Telugu)' },
        { val: 'ta', label: 'தமிழ் (Tamil)' },
        { val: 'ml', label: 'മലയാളം (Malayalam)' }
      ],
      ratingScaleLegend: '1 = बहुत कठिन / खराब   •   2 = सुधार चाहिए   •   3 = ठीक   •   4 = अच्छा   •   5 = बहुत अच्छा / आसान',
      commentLabel: 'वैकल्पिक टिप्पणी:',
      commentPlaceholder: 'संक्षिप्त अनुभव या उदाहरण लिखें (वैकल्पिक)...',
      ratings: [
        { id: 'reg_login', num: '2', title: 'पंजीकरण (Registration) और लॉग इन की आसानी', desc: 'खोजकर राज्य/केंद्र शासित प्रदेश चुनना, 8+ अक्षर का पासवर्ड बनाना और लॉग इन करना।' },
        { id: 'dashboard', num: '3', title: 'डैशबोर्ड की उपयोगिता', desc: 'आज की कृषि स्थिति, AI फसल सलाहकार, मेरी फसलें और फार्म अकाउंट्स तक पहुंच।' },
        { id: 'mandi', num: '4', title: 'मंडी भाव की सटीकता और उपयोगिता', desc: 'अपने ज़िले/फसल के मॉडल भाव, नज़दीकी APMC मंडियां और मूल्य रुझान देखना।' },
        { id: 'weather', num: '5', title: 'मौसम जानकारी की उपयोगिता', desc: 'वर्तमान तापमान/नमी/हवा, 24 घंटे का पूर्वानुमान, छिड़काव समय और GPS लोकेशन।' },
        { id: 'crop_alerts', num: '6', title: 'फसल अलर्ट (Crop Alerts) की उपयोगिता', desc: 'स्मार्ट फसल अलर्ट चेतावनी, 5-दिन का अनुमान, Listen Alerts ऑडियो और AlertGuard नियम।' },
        { id: 'notif_lang', num: '7', title: 'सूचना (Notification) प्राप्ति और भाषा सटीकता', desc: 'अलर्ट समय पर मिलना और सूचना का शीर्षक, संदेश व इतिहास आपकी चुनी भाषा में दिखना।' },
        { id: 'news_subsidies', num: '8', title: 'कृषि समाचार और सरकारी सब्सिडी की उपयोगिता', desc: 'अनुवादित कृषि समाचार पढ़ना और केंद्र/राज्य योजनाएं व सब्सिडी सहायक का उपयोग करना।' },
        { id: 'marketplace', num: '9', title: 'किसान बाज़ार (Marketplace) का अनुभव', desc: 'किसान बिक्री प्रस्ताव / खरीदार मांग देखना, फसल छांटना या अपनी उपज पोस्ट करना।' }
      ],
      q10Title: '10. परीक्षण के दौरान आई समस्याएं',
      q10Hint: 'जो भी समस्या आई हो उस पर निशान लगाएं:',
      problems: [
        'कोई बड़ी समस्या नहीं आई',
        'पंजीकरण करने या राज्य/गाँव ढूंढने में कठिनाई',
        'पासवर्ड भूलने या लॉग इन में समस्या',
        'धीमा लोडिंग या गाँव में कमजोर इंटरनेट',
        'गलत स्थान या मौसम जानकारी मेल नहीं खाना',
        'मेरी फसल या ज़िले के मंडी भाव न मिलना',
        'मेरी भाषा में अनुवाद या शब्द स्पष्ट न होना',
        'नोटिफिकेशन न मिलना या गलत भाषा में दिखना',
        'मोबाइल स्क्रीन पर बटन या टेक्स्ट का सटा दिखना'
      ],
      q10OtherLabel: 'अन्य समस्या का विवरण (वैकल्पिक):',
      q10OtherPlaceholder: 'बताएं किस पेज पर क्या समस्या आई...',
      q11Title: '11. सुधार के लिए सुझाव',
      q11Hint: 'खेती के काम में कौन-सी नई सुविधा, फसल, मंडी या बदलाव सबसे ज़्यादा मददगार होगा?',
      q11Placeholder: 'अपने सुझाव यहाँ लिखें...',
      q12Title: '12. समग्र संतुष्टि और अनुशंसा',
      q12SubA: 'कुल मिलाकर आप कृषि वाणी से कितने संतुष्ट हैं? (1 = बिल्कुल असंतुष्ट, 5 = बहुत संतुष्ट)',
      q12SubB: 'क्या आप अपने गाँव के अन्य किसानों को कृषि वाणी की सलाह देंगे?',
      recommendOptions: [
        { val: 'yes', label: 'हाँ, ज़रूर' },
        { val: 'maybe', label: 'शायद, कुछ सुधार के बाद' },
        { val: 'no', label: 'नहीं' }
      ],
      submitBtn: 'फ़ीडबैक सबमिट करें',
      submittingBtn: 'सबमिट हो रहा है...',
      printBtn: 'प्रिंट / PDF सहेजें',
      resetBtn: 'फ़ॉर्म साफ़ करें',
      submitAnotherBtn: 'नया फ़ीडबैक भेजें',
      successTitle: 'धन्यवाद! आपका फ़ीडबैक सुरक्षित रूप से सहेजा गया है।',
      successDesc: 'आपके सुझाव किसानों के लिए कृषि वाणी को और बेहतर बनाने में मदद करेंगे।',
      duplicateDesc: 'यह फ़ीडबैक पहले ही दर्ज किया जा चुका है। धन्यवाद!',
      refLabel: 'संदर्भ आईडी:',
      errEmpty: 'सबमिट करने से पहले कृपया कम से कम एक रेटिंग, समस्या या सुझाव चुनें।',
      errSensitive: 'सुरक्षा के लिए कृपया पासवर्ड, आधार नंबर, IFSC कोड या बैंक विवरण हटाएं।',
      errRateLimit: 'इस नेटवर्क से बहुत अधिक सबमिशन हुए हैं। कृपया कुछ देर बाद प्रयास करें।',
      errNetwork: 'अभी फ़ीडबैक भेजा नहीं जा सका। कृपया इंटरनेट जांचें और फिर प्रयास करें।'
    },

    kn: {
      backHome: 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ',
      backDash: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹೋಗಿ',
      badge: 'ರೈತರ ಪೈಲಟ್ ಮೌಲ್ಯಮಾಪನ • ಲೈವ್ ವೆಬ್‌ಸೈಟ್ ಪ್ರತಿಕ್ರಿಯೆ',
      heading: 'ಕೃಷಿ ವಾಣಿ (KRISHI VAANI) ರೈತರ ಪೈಲಟ್ ಪ್ರತಿಕ್ರಿಯೆ ನಮೂನೆ',
      subtitle: 'ಕೃಷಿ ವಾಣಿ ಬಳಸಿದ್ದಕ್ಕಾಗಿ ಧನ್ಯವಾದಗಳು. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರಾಮಾಣಿಕ ಅನುಭವವನ್ನು ಹಂಚಿಕೊಳ್ಳಿ (3–5 ನಿಮಿಷಗಳು). ನಿಮ್ಮ ಸಲಹೆಗಳು ಆ್ಯಪ್ ಅನ್ನು ಉತ್ತಮಗೊಳಿಸಲು ನೆರವಾಗುತ್ತವೆ.',
      consentNote: 'ಗೌಪ್ಯತಾ ಸೂಚನೆ: ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆ ಮಾತ್ರ ಬರೆಯಿರಿ. ಪಾಸ್‌ವರ್ಡ್, ಆಧಾರ್ ಸಂಖ್ಯೆ, OTP, IFSC ಕೋಡ್ ಅಥವಾ ಬ್ಯಾಂಕ್/UPI ವಿವರಗಳನ್ನು ನಮೂದಿಸಬೇಡಿ.',
      langFallbackNotice: 'ಈ ಪೈಲಟ್ ಪ್ರತಿಕ್ರಿಯೆ ನಮೂನೆ ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ, ಕನ್ನಡ ಮತ್ತು ತೆಲುಗಿನಲ್ಲಿ ಲಭ್ಯವಿದೆ. ನಿಮ್ಮ ಆ್ಯಪ್ ಭಾಷಾ ಆಯ್ಕೆ ಬದಲಾಗುವುದಿಲ್ಲ.',
      metaHeading: 'ರೈತ ಮತ್ತು ಪರೀಕ್ಷಾ ವಿವರಗಳು (ಐಚ್ಛಿಕ)',
      metaFields: [
        { key: 'farmerName', label: 'ರೈತರ ಹೆಸರು (ಐಚ್ಛಿಕ)', placeholder: 'ಉದಾ: ಬಸವರಾಜ್' },
        { key: 'villageDistrict', label: 'ಗ್ರಾಮ / ಜಿಲ್ಲೆ ಮತ್ತು ರಾಜ್ಯ', placeholder: 'ಉದಾ: ಮಂಡ್ಯ, ಕರ್ನಾಟಕ' },
        { key: 'testDate', label: 'ಪರೀಕ್ಷಿಸಿದ ದಿನಾಂಕ', placeholder: 'ದಿನ / ತಿಂಗಳು / ವರ್ಷ' },
        { key: 'deviceType', label: 'ಬಳಸಿದ ಫೋನ್ / ಸಾಧನ', options: ['Android ಮೊಬೈಲ್', 'iPhone', 'ಕಂಪ್ಯೂಟರ್ / ಲ್ಯಾಪ್‌ಟಾಪ್'] }
      ],
      q1Title: '1. ಕೃಷಿ ವಾಣಿ ಬಳಸಲು ನಿಮ್ಮ ಆದ್ಯತೆಯ ಭಾಷೆ',
      q1Hint: 'ನೀವು ಪರೀಕ್ಷಿಸಿದ ಅಥವಾ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪಡೆಯಲು ಇಚ್ಛಿಸುವ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ:',
      langOptions: [
        { val: 'en', label: 'English' },
        { val: 'hi', label: 'हिन्दी (Hindi)' },
        { val: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
        { val: 'te', label: 'తెలుగు (Telugu)' },
        { val: 'ta', label: 'தமிழ் (Tamil)' },
        { val: 'ml', label: 'മലയാളം (Malayalam)' }
      ],
      ratingScaleLegend: '1 = ತುಂಬಾ ಕಷ್ಟ / ಕಳಪೆ   •   2 = ಸುಧಾರಣೆ ಬೇಕು   •   3 = ಸರಿ   •   4 = ಉತ್ತಮ   •   5 = ಅತ್ಯುತ್ತಮ / ಸುಲಭ',
      commentLabel: 'ಐಚ್ಛಿಕ ಅಭಿಪ್ರಾಯ:',
      commentPlaceholder: 'ಚಿಕ್ಕ ಟಿಪ್ಪಣಿ ಅಥವಾ ಉದಾಹರಣೆ ಬರೆಯಿರಿ (ಐಚ್ಛಿಕ)...',
      ratings: [
        { id: 'reg_login', num: '2', title: 'ನೋಂದಣಿ (Registration) ಮತ್ತು ಲಾಗಿನ್ ಸುಲಭತೆ', desc: 'ಹುಡುಕಾಟದ ಮೂಲಕ ರಾಜ್ಯ/ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶ ಆಯ್ಕೆ, 8+ ಅಕ್ಷರದ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ಲಾಗಿನ್.' },
        { id: 'dashboard', num: '3', title: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಉಪಯುಕ್ತತೆ', desc: 'ಇಂದಿನ ಕೃಷಿ ಸ್ಥಿತಿ, AI ಬೆಳೆ ಸಲಹೆಗಾರ, ನನ್ನ ಬೆಳೆಗಳು ಮತ್ತು ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಪ್ರವೇಶ.' },
        { id: 'mandi', num: '4', title: 'ಮಂಡಿ ಬೆಲೆಗಳ ನಿಖರತೆ ಮತ್ತು ಉಪಯುಕ್ತತೆ', desc: 'ನಿಮ್ಮ ಜಿಲ್ಲೆ/ಬೆಳೆಯ ಮಾದರಿ ದರ, ಹತ್ತಿರದ APMC ಮಂಡಿಗಳು ಮತ್ತು ಬೆಲೆ ಪ್ರವೃತ್ತಿ ಪರಿಶೀಲನೆ.' },
        { id: 'weather', num: '5', title: 'ಹವಾಮಾನ ಮಾಹಿತಿಯ ಉಪಯುಕ್ತತೆ', desc: 'ಪ್ರಸ್ತುತ ತಾಪಮಾನ/ತೇವಾಂಶ/ಗಾಳಿ, 24 ಗಂಟೆ ಮುನ್ಸೂಚನೆ, ಸಿಂಪಡಣೆ ಸಮಯ ಮತ್ತು GPS ಸ್ಥಳ.' },
        { id: 'crop_alerts', num: '6', title: 'ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳ (Crop Alerts) ಉಪಯುಕ್ತತೆ', desc: 'ಸ್ಮಾರ್ಟ್ ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು, 5 ದಿನಗಳ ಮುನ್ನೋಟ, Listen Alerts ಧ್ವನಿ ಮತ್ತು AlertGuard ನಿಯಮಗಳು.' },
        { id: 'notif_lang', num: '7', title: 'ನೋಟಿಫಿಕೇಶನ್ ತಲುಪುವಿಕೆ ಮತ್ತು ಭಾಷಾ ನಿಖರತೆ', desc: 'ಎಚ್ಚರಿಕೆಗಳು ಸರಿಯಾಗಿ ಬರುವುದು ಹಾಗೂ ಶೀರ್ಷಿಕೆ, ಸಂದೇಶ ಮತ್ತು ಇತಿಹಾಸ ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಕಾಣಿಸುವುದು.' },
        { id: 'news_subsidies', num: '8', title: 'ಕೃಷಿ ಸುದ್ದಿ ಮತ್ತು ಸರ್ಕಾರಿ ಸಬ್ಸಿಡಿಗಳ ಉಪಯುಕ್ತತೆ', desc: 'ಅನುವಾದಿತ ಕೃಷಿ ಸುದ್ದಿಗಳು ಮತ್ತು ಕೇಂದ್ರ/ರಾಜ್ಯ ಯೋಜನೆಗಳು ಹಾಗೂ ಸಬ್ಸಿಡಿ ಸಹಾಯಕ.' },
        { id: 'marketplace', num: '9', title: 'ಮಾರುಕಟ್ಟೆ (Marketplace) ಅನುಭವ', desc: 'ರೈತರ ಮಾರಾಟ/ಖರೀದಿದಾರರ ಬೇಡಿಕೆ ನೋಡುವುದು, ಬೆಳೆ ಫಿಲ್ಟರ್ ಅಥವಾ ಉತ್ಪನ್ನ ಪೋಸ್ಟ್ ಮಾಡುವುದು.' }
      ],
      q10Title: '10. ಪರೀಕ್ಷೆಯ ವೇಳೆ ಎದುರಾದ ಸಮಸ್ಯೆಗಳು',
      q10Hint: 'ನೀವು ಎದುರಿಸಿದ ಸಮಸ್ಯೆಗಳನ್ನು ಗುರುತಿಸಿ:',
      problems: [
        'ಯಾವುದೇ ದೊಡ್ಡ ಸಮಸ್ಯೆ ಕಂಡುಬರಲಿಲ್ಲ',
        'ನೋಂದಣಿ ಅಥವಾ ರಾಜ್ಯ/ಗ್ರಾಮ ಹುಡುಕುವಲ್ಲಿ ತೊಂದರೆ',
        'ಪಾಸ್‌ವರ್ಡ್ ಮರೆವು / ಲಾಗಿನ್ ಸಮಸ್ಯೆ',
        'ಪುಟ ನಿಧಾನವಾಗಿ ಲೋಡ್ ಆಗುವುದು / ನಿಧಾನ ಇಂಟರ್ನೆಟ್',
        'ತಪ್ಪಾದ ಸ್ಥಳ ಅಥವಾ ಹವಾಮಾನ ಮಾಹಿತಿ',
        'ನನ್ನ ಬೆಳೆ/ಜಿಲ್ಲೆಯ ಮಂಡಿ ದರ ಲಭ್ಯವಿಲ್ಲದಿರುವುದು',
        'ನನ್ನ ಭಾಷೆಯಲ್ಲಿ ಅನುವಾದ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲದಿರುವುದು',
        'ನೋಟಿಫಿಕೇಶನ್ ಬಾರದಿರುವುದು ಅಥವಾ ಬೇರೆ ಭಾಷೆಯಲ್ಲಿ ಬಂದಿರುವುದು',
        'ಮೊಬೈಲ್ ಪರದೆಯಲ್ಲಿ ಬಟನ್ ಅಥವಾ ಪಠ್ಯ ಕಿರಿದಾಗಿ ಕಾಣಿಸುವುದು'
      ],
      q10OtherLabel: 'ಇತರ ಸಮಸ್ಯೆಯ ವಿವರ (ಐಚ್ಛಿಕ):',
      q10OtherPlaceholder: 'ಯಾವ ಪುಟದಲ್ಲಿ ಏನಾಯಿತು ಎಂದು ಬರೆಯಿರಿ...',
      q11Title: '11. ಸುಧಾರಣೆಗಾಗಿ ಸಲಹೆಗಳು',
      q11Hint: 'ನಿಮ್ಮ ದಿನನಿತ್ಯದ ಕೃಷಿಯಲ್ಲಿ ಯಾವ ಹೊಸ ಸೌಲಭ್ಯ, ಬೆಳೆ, ಮಂಡಿ ಅಥವಾ ಬದಲಾವಣೆ ಹೆಚ್ಚು ಸಹಾಯಕವಾಗುತ್ತದೆ?',
      q11Placeholder: 'ನಿಮ್ಮ ಸಲಹೆಗಳನ್ನು ಇಲ್ಲಿ ಬರೆಯಿರಿ...',
      q12Title: '12. ಒಟ್ಟಾರೆ ತೃಪ್ತಿ ಮತ್ತು ಶಿಫಾರಸು',
      q12SubA: 'ಒಟ್ಟಾರೆಯಾಗಿ, ಕೃಷಿ ವಾಣಿ ಆ್ಯಪ್‌ನೊಂದಿಗೆ ನಿಮ್ಮ ತೃಪ್ತಿ ಎಷ್ಟಿದೆ? (1 = ತುಂಬಾ ಅತೃಪ್ತಿ, 5 = ತುಂಬಾ ತೃಪ್ತಿ)',
      q12SubB: 'ನಿಮ್ಮ ಗ್ರಾಮದ ಇತರ ರೈತರಿಗೆ ಕೃಷಿ ವಾಣಿಯನ್ನು ಶಿಫಾರಸು ಮಾಡುತ್ತೀರಾ?',
      recommendOptions: [
        { val: 'yes', label: 'ಹೌದು, ಖಂಡಿತ' },
        { val: 'maybe', label: 'ಬಹುಶಃ, ಕೆಲವು ಸುಧಾರಣೆಗಳ ನಂತರ' },
        { val: 'no', label: 'ಇಲ್ಲ' }
      ],
      submitBtn: 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ',
      submittingBtn: 'ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...',
      printBtn: 'ಪ್ರಿಂಟ್ / PDF ಉಳಿಸಿ',
      resetBtn: 'ನಮೂನೆ ತೆರವುಗೊಳಿಸಿ',
      submitAnotherBtn: 'ಮತ್ತೊಂದು ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ',
      successTitle: 'ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.',
      successDesc: 'ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆ ಕೃಷಿ ವಾಣಿಯನ್ನು ರೈತರಿಗಾಗಿ ಇನ್ನಷ್ಟು ಉತ್ತಮಗೊಳಿಸಲು ನೆರವಾಗುತ್ತದೆ.',
      duplicateDesc: 'ಈ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಈಗಾಗಲೇ ದಾಖಲಿಸಲಾಗಿದೆ. ಧನ್ಯವಾದಗಳು!',
      refLabel: 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ:',
      errEmpty: 'ದಯವಿಟ್ಟು ಸಲ್ಲಿಸುವ ಮೊದಲು ಕನಿಷ್ಠ ಒಂದು ಅಂಕ, ಸಮಸ್ಯೆ ಅಥವಾ ಸಲಹೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
      errSensitive: 'ನಿಮ್ಮ ಸುರಕ್ಷತೆಗಾಗಿ ದಯವಿಟ್ಟು ಪಾಸ್‌ವರ್ಡ್, ಆಧಾರ್ ಸಂಖ್ಯೆ, IFSC ಅಥವಾ ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ತೆಗೆದುಹಾಕಿ.',
      errRateLimit: 'ಈ ನೆಟ್‌ವರ್ಕ್‌ನಿಂದ ಹೆಚ್ಚು ಬಾರಿ ಸಲ್ಲಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
      errNetwork: 'ಪ್ರತಿಕ್ರಿಯೆ ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
    },

    te: {
      backHome: 'హోమ్ పేజీకి తిరిగి వెళ్ళండి',
      backDash: 'డ్యాష్‌బోర్డ్‌కు వెళ్ళండి',
      badge: 'రైతు పైలట్ మూల్యాంకనం • లైవ్ వెబ్‌సైట్ అభిప్రాయం',
      heading: 'కృషి వాణి (KRISHI VAANI) రైతు పైలట్ అభిప్రాయ పత్రం',
      subtitle: 'కృషి వాణిని ఉపయోగించినందుకు ధన్యవాదాలు. దయచేసి మీ నిజాయితీ అనుభవాన్ని పంచుకోండి (3–5 నిమిషాలు). మీ సూచనలు రైతుల కోసం యాప్‌ను మరింత మెరుగుపరచడానికి సహాయపడతాయి.',
      consentNote: 'గోప్యతా సూచన: దయచేసి మీ అభిప్రాయం మాత్రమే పంచుకోండి. ఈ ఫారమ్‌లో పాస్‌వర్డ్‌లు, ఆధార్ నంబర్లు, OTPలు, IFSC కోడ్ లేదా బ్యాంక్/UPI వివరాలు రాయకండి.',
      langFallbackNotice: 'ఈ పైలట్ అభిప్రాయ ఫారమ్ ఇంగ్లీష్, హిందీ, కన్నడ మరియు తెలుగులో అందుబాటులో ఉంది. మీ యాప్ భాషా సెట్టింగ్ అలాగే ఉంటుంది.',
      metaHeading: 'రైతు మరియు పరీక్ష వివరాలు (ఐచ్ఛికం)',
      metaFields: [
        { key: 'farmerName', label: 'రైతు పేరు (ఐచ్ఛికం)', placeholder: 'ఉదా: వెంకటేశ్వర్లు' },
        { key: 'villageDistrict', label: 'గ్రామం / జిల్లా మరియు రాష్ట్రం', placeholder: 'ఉదా: గుంటూరు, ఆంధ్రప్రదేశ్' },
        { key: 'testDate', label: 'పరీక్షించిన తేదీ', placeholder: 'తేదీ / నెల / సంవత్సరం' },
        { key: 'deviceType', label: 'ఉపయోగించిన ఫోన్ / పరికరం', options: ['Android మొబైల్', 'iPhone', 'కంప్యూటర్ / ల్యాప్‌టాప్'] }
      ],
      q1Title: '1. కృషి వాణి ఉపయోగించడానికి మీకు ఇష్టమైన భాష',
      q1Hint: 'మీరు పరీక్షించిన లేదా అలర్ట్‌లు చదవాలనుకునే భాషను ఎంచుకోండి:',
      langOptions: [
        { val: 'en', label: 'English' },
        { val: 'hi', label: 'हिन्दी (Hindi)' },
        { val: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
        { val: 'te', label: 'తెలుగు (Telugu)' },
        { val: 'ta', label: 'தமிழ் (Tamil)' },
        { val: 'ml', label: 'മലയാളം (Malayalam)' }
      ],
      ratingScaleLegend: '1 = చాలా కష్టం / బాగోలేదు   •   2 = మార్పు అవసరం   •   3 = పర్వాలేదు   •   4 = బాగుంది   •   5 = చాలా బాగుంది / సులభం',
      commentLabel: 'ఐచ్ఛిక వ్యాఖ్య:',
      commentPlaceholder: 'చిన్న గమనికలు లేదా ఉదాహరణలు రాయండి (ఐచ్ఛికం)...',
      ratings: [
        { id: 'reg_login', num: '2', title: 'రిజిస్ట్రేషన్ & లాగిన్ సులభతరం', desc: 'సెర్చ్ ద్వారా రాష్ట్రం/యూటీ ఎంచుకోవడం, 8+ అక్షరాల పాస్‌వర్డ్ సృష్టించడం మరియు లాగిన్ కావడం.' },
        { id: 'dashboard', num: '3', title: 'డ్యాష్‌బోర్డ్ ఉపయోగం', desc: 'నేటి వ్యవసాయ స్థితి, AI పంట సలహాదారు, సేవ్ చేసిన పంటలు మరియు ఫామ్ అకౌంట్స్.' },
        { id: 'mandi', num: '4', title: 'మండి ధరల ఖచ్చితత్వం & ఉపయోగం', desc: 'మీ జిల్లా/పంట మోడల్ ధరలు, సమీప APMC మండీలు మరియు ధరల ధోరణి చూడటం.' },
        { id: 'weather', num: '5', title: 'వాతావరణ సమాచారం ఉపయోగం', desc: 'ప్రస్తుత ఉష్ణోగ్రత/తేమ/గాలి, 24 గంటల అంచనా, పిచికారీ సమయం మరియు GPS లోకేషన్.' },
        { id: 'crop_alerts', num: '6', title: 'పంట అలర్ట్‌ల (Crop Alerts) ఉపయోగం', desc: 'స్మార్ట్ పంట అలర్ట్ హెచ్చరికలు, 5-రోజుల అంచనా, Listen Alerts మరియు AlertGuard నియమాలు.' },
        { id: 'notif_lang', num: '7', title: 'నోటిఫికేషన్ రాక మరియు భాషా ఖచ్చితత్వం', desc: 'అలర్ట్‌లు సమయానికి రావడం మరియు శీర్షిక, సందేశం, చరిత్ర మీ ఎంచుకున్న భాషలో కనిపించడం.' },
        { id: 'news_subsidies', num: '8', title: 'వ్యవసాయ వార్తలు & ప్రభుత్వ సబ్సిడీల ఉపయోగం', desc: 'అనువదించిన వ్యవసాయ వార్తలు మరియు కేంద్ర/రాష్ట్ర పథకాలు & సబ్సిడీ అసిస్టెంట్.' },
        { id: 'marketplace', num: '9', title: 'మార్కెట్‌ప్లేస్ (Marketplace) అనుభవం', desc: 'రైతు అమ్మకాలు / కొనుగోలుదారుల అవసరాలు చూడటం, పంటల ఫిల్టర్ లేదా లిస్టింగ్ పోస్ట్ చేయడం.' }
      ],
      q10Title: '10. పరీక్ష సమయంలో ఎదురైన సమస్యలు',
      q10Hint: 'మీరు ఎదుర్కొన్న సమస్యలను టిక్ చేయండి:',
      problems: [
        'పెద్ద సమస్యలు ఏమీ లేవు',
        'రిజిస్ట్రేషన్ లేదా రాష్ట్రం/గ్రామం వెతకడంలో ఇబ్బంది',
        'పాస్‌వర్డ్ మర్చిపోవడం / లాగిన్ సమస్య',
        'పేజీ నెమ్మదిగా లోడ్ కావడం / గ్రామంలో తక్కువ ఇంటర్నెట్',
        'తప్పు లోకేషన్ లేదా వాతావరణ వివరాలు',
        'నా పంట లేదా జిల్లాకు మండి ధరలు కనిపించకపోవడం',
        'నా భాషలో అనువాదం లేదా పదాలు స్పష్టంగా లేకపోవడం',
        'నోటిఫికేషన్ రాకపోవడం లేదా వేరే భాషలో రావడం',
        'మొబైల్ స్క్రీన్‌లో బటన్లు లేదా అక్షరాలు ఇరుకుగా కనిపించడం'
      ],
      q10OtherLabel: 'ఇతర సమస్య వివరాలు (ఐచ్ఛికం):',
      q10OtherPlaceholder: 'ఏ పేజీలో ఏం జరిగిందో వివరించండి...',
      q11Title: '11. మెరుగుదల కోసం సూచనలు',
      q11Hint: 'మీ రోజువారీ వ్యవసాయంలో ఏ కొత్త ఫీచర్, పంట, మండి లేదా మార్పు ఎక్కువగా ఉపయోగపడుతుంది?',
      q11Placeholder: 'మీ సూచనలను ఇక్కడ రాయండి...',
      q12Title: '12. మొత్తం సంతృప్తి మరియు సిఫార్సు',
      q12SubA: 'మొత్తం మీద కృషి వాణి యాప్‌తో మీరు ఎంత సంతృప్తిగా ఉన్నారు? (1 = అస్సలు సంతృప్తి లేదు, 5 = చాలా సంతృప్తి)',
      q12SubB: 'మీ గ్రామంలోని ఇతర రైతులకు కృషి వాణిని సిఫార్సు చేస్తారా?',
      recommendOptions: [
        { val: 'yes', label: 'అవును, తప్పకుండా' },
        { val: 'maybe', label: 'బహుశా, కొన్ని మార్పుల తర్వాత' },
        { val: 'no', label: 'కాదు' }
      ],
      submitBtn: 'అభిప్రాయం సమర్పించండి',
      submittingBtn: 'పంపబడుతోంది...',
      printBtn: 'ప్రింట్ / PDF సేవ్ చేయండి',
      resetBtn: 'ఫారమ్ క్లియర్ చేయండి',
      submitAnotherBtn: 'మరో అభిప్రాయం పంపండి',
      successTitle: 'ధన్యవాదాలు! మీ అభిప్రాయం సురక్షితంగా సేవ్ చేయబడింది.',
      successDesc: 'మీ సూచనలు రైతుల కోసం కృషి వాణిని మరింత మెరుగుపరచడానికి సహాయపడతాయి.',
      duplicateDesc: 'మీ అభిప్రాయం ఇప్పటికే నమోదు చేయబడింది. ధన్యవాదాలు!',
      refLabel: 'రిఫరెన్స్ ఐడీ:',
      errEmpty: 'దయచేసి సమర్పించే ముందు కనీసం ఒక రేటింగ్, సమస్య లేదా సూచనను ఎంచుకోండి.',
      errSensitive: 'మీ భద్రత కోసం దయచేసి పాస్‌వర్డ్, ఆధార్ నంబర్, IFSC కోడ్ లేదా బ్యాంక్ వివరాలను తీసివేయండి.',
      errRateLimit: 'ఈ నెట్‌వర్క్ నుండి చాలా సార్లు పంపబడింది. దయచేసి కొంత సమయం తర్వాత ప్రయత్నించండి.',
      errNetwork: 'ప్రస్తుతం అభిప్రాయం పంపడం సాధ్యం కాలేదు. దయచేసి ఇంటర్నెట్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'
    }
  };

  const SENSITIVE_PATTERNS = [
    /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/,
    /\b\d{13,19}\b/,
    /\b\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4}\b/,
    /\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b/,
    /\b(?:password|passwd|pwd|upi\s*pin|atm\s*pin|mpin|cvv|aadhaar|aadhar|bank\s*(?:account|a\/c|no)|account\s*(?:no|number)|ifsc)\b[\s:=#-]{0,6}(?=[A-Za-z0-9@._!#$%^&*\-]*\d)[A-Za-z0-9@._!#$%^&*\-]{4,}/i
  ];

  function generateUuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function escAttr(v) {
    return String(v || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function containsSensitive(text) {
    const s = String(text || '');
    return Boolean(s) && SENSITIVE_PATTERNS.some((rx) => rx.test(s));
  }

  function detectInitialLanguages() {
    let appLang = 'en';
    try {
      const params = new URLSearchParams(window.location.search || '');
      const qLang = String(params.get('lang') || '').toLowerCase();
      const stored = String(localStorage.getItem('krishiLang') || '').toLowerCase();
      if (['en', 'hi', 'kn', 'te', 'ta', 'ml'].includes(qLang)) appLang = qLang;
      else if (['en', 'hi', 'kn', 'te', 'ta', 'ml'].includes(stored)) appLang = stored;
    } catch (_) {}

    const formLang = FEEDBACK_FORM_LANGS.includes(appLang) ? appLang : 'en';
    const isFallbackFromTaOrMl = (appLang === 'ta' || appLang === 'ml');
    return { appLang, formLang, isFallbackFromTaOrMl };
  }

  function readCachedFarmerMeta() {
    try {
      const raw = localStorage.getItem('farmer');
      if (!raw) return null;
      const f = JSON.parse(raw);
      if (!f || typeof f !== 'object') return null;
      const locParts = [f.village, f.district, f.state].filter(Boolean);
      const lang = String(f.preferred_language || f.preferredLanguage || '').toLowerCase();
      return {
        villageDistrict: locParts.length ? locParts.join(', ') : (f.city || ''),
        preferredLang: ['en', 'hi', 'kn', 'te', 'ta', 'ml'].includes(lang) ? lang : ''
      };
    } catch (_) {
      return null;
    }
  }

  function formatTodayDdMmYyyy() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function initPilotFeedbackForm() {
    const mount = document.getElementById('feedbackFormMount');
    if (!mount) return;

    const initial = detectInitialLanguages();
    const cachedFarmer = readCachedFarmerMeta();
    const hasToken = Boolean(localStorage.getItem('token'));

    const state = {
      currentFormLang: initial.formLang,
      fallbackNoticeVisible: initial.isFallbackFromTaOrMl,
      clientSubmissionId: generateUuidV4(),
      isSubmitting: false,
      submittedResult: null,
      errorMsg: '',
      meta: {
        farmerName: '',
        villageDistrict: cachedFarmer?.villageDistrict || '',
        testDate: formatTodayDdMmYyyy(),
        deviceType: ''
      },
      preferredLang: cachedFarmer?.preferredLang || initial.appLang || 'en',
      ratings: {},
      comments: {},
      problems: [],
      otherProblem: '',
      suggestions: '',
      overallSatisfaction: '',
      recommend: '',
      website: ''
    };

    function updateBackNav() {
      const d = PILOT_DICT[state.currentFormLang] || PILOT_DICT.en;
      const backLink = document.getElementById('feedbackBackLink');
      const backText = document.getElementById('feedbackBackText');
      if (backLink && backText) {
        backLink.href = hasToken ? 'dashboard.html' : 'index.html';
        backText.textContent = hasToken ? d.backDash : d.backHome;
      }
      document.title = `${d.heading} | KRISHI VAANI`;
    }

    function render() {
      const d = PILOT_DICT[state.currentFormLang] || PILOT_DICT.en;
      updateBackNav();

      document.querySelectorAll('.kv-fb-lang-pill').forEach((btn) => {
        const l = btn.getAttribute('data-fb-lang');
        const active = l === state.currentFormLang;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      if (state.submittedResult) {
        mount.innerHTML = `
          <div class="kv-fb-hero">
            <div class="kv-fb-badge">${escAttr(d.badge)}</div>
            <h1>${escAttr(d.heading)}</h1>
          </div>
          <div class="kv-fb-card kv-fb-success-card" role="status">
            <div class="kv-fb-success-icon" aria-hidden="true"><i class="fas fa-circle-check"></i></div>
            <h2>${escAttr(d.successTitle)}</h2>
            <p>${escAttr(state.submittedResult.duplicatePrevented ? d.duplicateDesc : d.successDesc)}</p>
            ${state.submittedResult.feedbackId ? `<div class="kv-fb-ref">${escAttr(d.refLabel)} <code>${escAttr(state.submittedResult.feedbackId)}</code></div>` : ''}
            <div class="kv-fb-actions">
              <a class="kv-fb-btn kv-fb-btn-primary" href="${hasToken ? 'dashboard.html' : 'index.html'}">${escAttr(hasToken ? d.backDash : d.backHome)}</a>
              <button type="button" class="kv-fb-btn kv-fb-btn-secondary" data-fb-action="new">${escAttr(d.submitAnotherBtn)}</button>
            </div>
          </div>
        `;
        return;
      }

      const fallbackBanner = state.fallbackNoticeVisible
        ? `<div class="kv-fb-notice" role="note"><i class="fas fa-circle-info" aria-hidden="true"></i> <span>${escAttr(d.langFallbackNotice)}</span></div>`
        : '';

      const metaHtml = d.metaFields.map((f) => {
        if (f.options) {
          return `
            <div>
              <label class="kv-fb-lbl" for="fb_meta_${f.key}">${escAttr(f.label)}</label>
              <select id="fb_meta_${f.key}" class="kv-fb-ctrl" data-fb-meta="${f.key}">
                <option value="">--</option>
                ${f.options.map((o) => `<option value="${escAttr(o)}" ${state.meta[f.key] === o ? 'selected' : ''}>${escAttr(o)}</option>`).join('')}
              </select>
            </div>
          `;
        }
        return `
          <div>
            <label class="kv-fb-lbl" for="fb_meta_${f.key}">${escAttr(f.label)}</label>
            <input id="fb_meta_${f.key}" type="text" maxlength="140" class="kv-fb-ctrl" data-fb-meta="${f.key}" placeholder="${escAttr(f.placeholder)}" value="${escAttr(state.meta[f.key])}">
          </div>
        `;
      }).join('');

      const q1Html = d.langOptions.map((o) => `
        <label class="kv-fb-chip-opt">
          <input type="radio" name="fbPrefLang" data-fb-pref-lang="1" value="${escAttr(o.val)}" ${state.preferredLang === o.val ? 'checked' : ''}>
          <span>${escAttr(o.label)}</span>
        </label>
      `).join('');

      const ratingsHtml = d.ratings.map((r) => {
        const btns = [1, 2, 3, 4, 5].map((n) => `
          <button type="button" class="kv-fb-rate-btn ${Number(state.ratings[r.id]) === n ? 'selected' : ''}" data-fb-rate-id="${r.id}" data-fb-rate-val="${n}" aria-pressed="${Number(state.ratings[r.id]) === n ? 'true' : 'false'}" aria-label="${escAttr(r.title)} rating ${n} of 5">${n}</button>
        `).join('');
        return `
          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(r.num)}. ${escAttr(r.title)}</h2>
            <p class="kv-fb-q-desc">${escAttr(r.desc)}</p>
            <div class="kv-fb-rating-row" role="group" aria-label="${escAttr(r.title)}">${btns}</div>
            <label class="kv-fb-lbl" for="fb_c_${r.id}">${escAttr(d.commentLabel)}</label>
            <input id="fb_c_${r.id}" type="text" maxlength="500" class="kv-fb-ctrl" data-fb-comment-id="${r.id}" placeholder="${escAttr(d.commentPlaceholder)}" value="${escAttr(state.comments[r.id])}">
          </section>
        `;
      }).join('');

      const probsHtml = d.problems.map((p, idx) => `
        <label class="kv-fb-chip-opt">
          <input type="checkbox" data-fb-prob-idx="${idx}" ${state.problems.includes(idx) ? 'checked' : ''}>
          <span>${escAttr(p)}</span>
        </label>
      `).join('');

      const overallBtns = [1, 2, 3, 4, 5].map((n) => `
        <button type="button" class="kv-fb-rate-btn ${Number(state.overallSatisfaction) === n ? 'selected' : ''}" data-fb-overall-val="${n}" aria-pressed="${Number(state.overallSatisfaction) === n ? 'true' : 'false'}" aria-label="Overall satisfaction ${n} of 5">${n}</button>
      `).join('');

      const recHtml = d.recommendOptions.map((o) => `
        <label class="kv-fb-chip-opt">
          <input type="radio" name="fbRecommend" data-fb-rec-val="${o.val}" value="${o.val}" ${state.recommend === o.val ? 'checked' : ''}>
          <span>${escAttr(o.label)}</span>
        </label>
      `).join('');

      const errorBanner = state.errorMsg
        ? `<div class="kv-fb-error" id="fbErrorBanner" role="alert"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> <span>${escAttr(state.errorMsg)}</span></div>`
        : '';

      mount.innerHTML = `
        <div class="kv-fb-hero">
          <div class="kv-fb-badge">${escAttr(d.badge)}</div>
          <h1>${escAttr(d.heading)}</h1>
          <p>${escAttr(d.subtitle)}</p>
          <div class="kv-fb-consent">${escAttr(d.consentNote)}</div>
        </div>
        ${fallbackBanner}
        <form id="pilotFeedbackForm" novalidate>
          <div class="kv-fb-hp" aria-hidden="true">
            <label for="fb_website">Website</label>
            <input id="fb_website" name="website" type="text" tabindex="-1" autocomplete="off" data-fb-hp="1" value="${escAttr(state.website)}">
          </div>

          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(d.metaHeading)}</h2>
            <div class="kv-fb-field-grid">${metaHtml}</div>
          </section>

          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(d.q1Title)}</h2>
            <p class="kv-fb-q-desc">${escAttr(d.q1Hint)}</p>
            <div class="kv-fb-field-grid">${q1Html}</div>
          </section>

          <div class="kv-fb-legend">${escAttr(d.ratingScaleLegend)}</div>
          ${ratingsHtml}

          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(d.q10Title)}</h2>
            <p class="kv-fb-q-desc">${escAttr(d.q10Hint)}</p>
            <div class="kv-fb-chip-list">${probsHtml}</div>
            <div style="margin-top: 12px;">
              <label class="kv-fb-lbl" for="fbOtherProb">${escAttr(d.q10OtherLabel)}</label>
              <input id="fbOtherProb" type="text" maxlength="1000" class="kv-fb-ctrl" data-fb-other-prob="1" placeholder="${escAttr(d.q10OtherPlaceholder)}" value="${escAttr(state.otherProblem)}">
            </div>
          </section>

          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(d.q11Title)}</h2>
            <p class="kv-fb-q-desc">${escAttr(d.q11Hint)}</p>
            <textarea id="fbSuggestions" maxlength="1500" class="kv-fb-ctrl kv-fb-textarea" data-fb-suggestions="1" placeholder="${escAttr(d.q11Placeholder)}">${escAttr(state.suggestions)}</textarea>
          </section>

          <section class="kv-fb-card">
            <h2 class="kv-fb-q-title">${escAttr(d.q12Title)}</h2>
            <p class="kv-fb-q-desc">${escAttr(d.q12SubA)}</p>
            <div class="kv-fb-rating-row" role="group" aria-label="${escAttr(d.q12SubA)}">${overallBtns}</div>
            <p class="kv-fb-q-desc" style="margin-top: 8px;">${escAttr(d.q12SubB)}</p>
            <div class="kv-fb-chip-list">${recHtml}</div>

            ${errorBanner}

            <div class="kv-fb-actions">
              <button type="submit" id="fbSubmitBtn" class="kv-fb-btn kv-fb-btn-primary" ${state.isSubmitting ? 'disabled' : ''}>
                <i class="fas ${state.isSubmitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'}" aria-hidden="true"></i>
                <span>${escAttr(state.isSubmitting ? d.submittingBtn : d.submitBtn)}</span>
              </button>
              <button type="button" class="kv-fb-btn kv-fb-btn-secondary" data-fb-action="print">
                <i class="fas fa-print" aria-hidden="true"></i>
                <span>${escAttr(d.printBtn)}</span>
              </button>
              <button type="button" class="kv-fb-btn kv-fb-btn-secondary" data-fb-action="reset">
                <i class="fas fa-rotate-left" aria-hidden="true"></i>
                <span>${escAttr(d.resetBtn)}</span>
              </button>
            </div>
          </section>
        </form>
      `;
    }

    function resetDraft() {
      state.clientSubmissionId = generateUuidV4();
      state.submittedResult = null;
      state.errorMsg = '';
      state.meta.farmerName = '';
      state.meta.deviceType = '';
      state.ratings = {};
      state.comments = {};
      state.problems = [];
      state.otherProblem = '';
      state.suggestions = '';
      state.overallSatisfaction = '';
      state.recommend = '';
      state.website = '';
      render();
    }

    function hasValidSignal() {
      return (
        Object.keys(state.ratings).length > 0 ||
        Object.values(state.comments).some((v) => String(v || '').trim()) ||
        state.problems.length > 0 ||
        Boolean(String(state.otherProblem || '').trim()) ||
        Boolean(String(state.suggestions || '').trim()) ||
        Boolean(state.overallSatisfaction) ||
        Boolean(state.recommend)
      );
    }

    function hasAnySensitiveValue() {
      const vals = [
        state.meta.farmerName,
        state.meta.villageDistrict,
        state.meta.testDate,
        state.otherProblem,
        state.suggestions,
        ...Object.values(state.comments)
      ];
      return vals.some(containsSensitive);
    }

    async function handleSubmit() {
      if (state.isSubmitting) return;
      const d = PILOT_DICT[state.currentFormLang] || PILOT_DICT.en;
      state.errorMsg = '';

      if (!hasValidSignal()) {
        state.errorMsg = d.errEmpty;
        render();
        document.getElementById('fbErrorBanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (hasAnySensitiveValue()) {
        state.errorMsg = d.errSensitive;
        render();
        document.getElementById('fbErrorBanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      state.isSubmitting = true;
      render();

      const apiBase = window.API_BASE_URL || '/api';
      const headers = { 'Content-Type': 'application/json' };
      const token = localStorage.getItem('token');
      if (token) headers.Authorization = `Bearer ${token}`;

      const payload = {
        clientSubmissionId: state.clientSubmissionId,
        formLanguage: state.currentFormLang,
        preferredAppLanguage: state.preferredLang,
        meta: state.meta,
        ratings: state.ratings,
        comments: state.comments,
        problems: state.problems,
        otherProblem: state.otherProblem,
        suggestions: state.suggestions,
        overallSatisfaction: state.overallSatisfaction ? Number(state.overallSatisfaction) : null,
        recommend: state.recommend,
        website: state.website
      };

      try {
        const res = await fetch(`${apiBase}/feedback`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 201 || (res.status === 200 && data.success)) {
          state.submittedResult = {
            feedbackId: data.feedbackId || '',
            duplicatePrevented: Boolean(data.duplicatePrevented)
          };
          state.isSubmitting = false;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        if (res.status === 409 && data.duplicatePrevented) {
          state.submittedResult = { feedbackId: '', duplicatePrevented: true };
          state.isSubmitting = false;
          render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        if (res.status === 429) {
          state.errorMsg = d.errRateLimit;
        } else if (data.sensitiveDataRejected) {
          state.errorMsg = d.errSensitive;
        } else {
          state.errorMsg = data.error || d.errNetwork;
        }
      } catch (_) {
        state.errorMsg = d.errNetwork;
      } finally {
        state.isSubmitting = false;
        render();
        document.getElementById('fbErrorBanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    mount.addEventListener('click', (e) => {
      const rateBtn = e.target.closest('[data-fb-rate-id]');
      if (rateBtn) {
        const id = rateBtn.getAttribute('data-fb-rate-id');
        const val = Number(rateBtn.getAttribute('data-fb-rate-val'));
        state.ratings[id] = val;
        state.errorMsg = '';
        render();
        return;
      }
      const overallBtn = e.target.closest('[data-fb-overall-val]');
      if (overallBtn) {
        state.overallSatisfaction = Number(overallBtn.getAttribute('data-fb-overall-val'));
        state.errorMsg = '';
        render();
        return;
      }
      const actBtn = e.target.closest('[data-fb-action]');
      if (actBtn) {
        const act = actBtn.getAttribute('data-fb-action');
        if (act === 'print') window.print();
        else if (act === 'reset' || act === 'new') resetDraft();
      }
    });

    mount.addEventListener('submit', (e) => {
      if (e.target && e.target.id === 'pilotFeedbackForm') {
        e.preventDefault();
        handleSubmit();
      }
    });

    mount.addEventListener('input', (e) => {
      const t = e.target;
      if (t.hasAttribute('data-fb-meta')) state.meta[t.getAttribute('data-fb-meta')] = t.value;
      else if (t.hasAttribute('data-fb-comment-id')) state.comments[t.getAttribute('data-fb-comment-id')] = t.value;
      else if (t.hasAttribute('data-fb-other-prob')) state.otherProblem = t.value;
      else if (t.hasAttribute('data-fb-suggestions')) state.suggestions = t.value;
      else if (t.hasAttribute('data-fb-hp')) state.website = t.value;
    });

    mount.addEventListener('change', (e) => {
      const t = e.target;
      if (t.hasAttribute('data-fb-meta')) state.meta[t.getAttribute('data-fb-meta')] = t.value;
      else if (t.hasAttribute('data-fb-pref-lang')) state.preferredLang = t.value;
      else if (t.hasAttribute('data-fb-prob-idx')) {
        const idx = Number(t.getAttribute('data-fb-prob-idx'));
        if (t.checked && !state.problems.includes(idx)) state.problems.push(idx);
        else if (!t.checked) state.problems = state.problems.filter((x) => x !== idx);
      } else if (t.hasAttribute('data-fb-rec-val')) {
        state.recommend = t.value;
      }
    });

    document.querySelectorAll('.kv-fb-lang-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.getAttribute('data-fb-lang');
        if (FEEDBACK_FORM_LANGS.includes(nextLang)) {
          state.currentFormLang = nextLang;
          state.fallbackNoticeVisible = false;
          state.errorMsg = '';
          render();
        }
      });
    });

    window.addEventListener('krishi:languageChanged', (ev) => {
      const lang = ev && ev.detail ? ev.detail.language : '';
      if (FEEDBACK_FORM_LANGS.includes(lang)) {
        state.currentFormLang = lang;
        state.fallbackNoticeVisible = false;
        render();
      } else if (lang === 'ta' || lang === 'ml') {
        state.currentFormLang = 'en';
        state.fallbackNoticeVisible = true;
        render();
      }
    });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPilotFeedbackForm);
  } else {
    initPilotFeedbackForm();
  }
})(window, document);
