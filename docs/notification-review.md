# Krishi Vaani — Notification Review

## Template Summary

| Template | Severity | Languages | Variables |
|----------|----------|-----------|----------|
| WEATHER_RAIN | WARNING | en, hi, kn, te, ta, ml, mr | district, hours, rainfall |
| WEATHER_HEAT | WARNING | en, hi, kn, te, ta, ml, mr | district, temp |
| WEATHER_WIND | WARNING | en, hi, kn, te, ta, ml, mr | district, wind |
| WEATHER_CYCLONE | CRITICAL | en, hi, kn, te, ta, ml, mr | district |
| CROP_DISEASE_RISK | ADVISORY | en, hi, kn, te, ta, ml, mr | crop, district, risk, humidity |
| IRRIGATION_ADVICE | ADVISORY | en, hi, kn, te, ta, ml, mr | crop, district |
| MANDI_PRICE_SPIKE | INFO | en, hi, kn, te, ta, ml, mr | crop, mandi, price, change |
| MANDI_PRICE_DROP | INFO | en, hi, kn, te, ta, ml, mr | crop, mandi, price, change |
| GOVT_SCHEME | INFO | en, hi, kn, te, ta, ml, mr | schemeName |
| TEST_NOTIFICATION | INFO | en, hi, kn, te, ta, ml, mr | (none) |
| WELCOME | INFO | en, hi, kn, te, ta, ml, mr | (none) |

## Design Rules

1. **Title**: max 45 characters, one emoji at most, no app name repeated
2. **Body**: max 140 characters in order: WHAT + WHERE + WHEN + SEVERITY + ACTION
3. **Tone**: plain, respectful, no ALL CAPS, no exclamation marks in alerts
4. **Severity Labels**: INFO, ADVISORY, WARNING, CRITICAL
5. **Languages**: en, hi, kn, te, ta, ml, mr (7 total)

## Severity-to-Priority Mapping

| Template Severity | FCM Priority | Quiet Hours Bypass |
|-------------------|--------------|--------------------|
| CRITICAL | CRITICAL | Yes |
| WARNING | HIGH | No |
| ADVISORY | MEDIUM | No |
| INFO | LOW | No |

## Variable Interpolation

All template variables use `{variableName}` syntax. The `formatTemplate()` function:
- Falls back to English if the requested language is missing
- Returns `{ title, body, severity }`
- Replaces all `{key}` placeholders with provided values

The `validateTemplateVariables()` function checks whether all expected variables
are present before interpolation and logs a warning if any are missing.

## Adding a New Template

1. Add the template key to `NOTIFICATION_TEMPLATES` with all 7 language objects
2. Add a `severity` field (INFO, ADVISORY, WARNING, CRITICAL)
3. Add the variable list to `TEMPLATE_VARIABLES`
4. Run the validation script: `node -e "require('./backend/services/notificationTemplates')"`
5. Verify title <= 45 chars, body <= 140 chars across all languages

## Digit-Style Choice

**Decision: International Arabic Numerals (`0-9`) across all 7 languages.**

Rationale:
1. **Universal Legibility**: Standard agricultural metrics (`35°C`, `25km/h`, `40mm`, `₹2400/qtl`, `15%`, `48h`, `7 AM`) are recognized across linguistic borders in India regardless of literacy level in regional scripts.
2. **Mobile Notification Constraints**: Vernacular numerals (e.g. Devanagari `१२३`, Kannada `೧೨೩`) cause glyph width variance and inconsistent rendering across different Android/iOS font fallbacks.
3. **Alignment with National Standards**: IMD (India Meteorological Department), Agmarknet, and PM-KISAN SMS portals universally use international Arabic numerals for time, temperature, and price figures.

## District Mapping Table (Top 15 Agricultural Districts)

| English (en) | Hindi (hi) | Kannada (kn) | Telugu (te) | Tamil (ta) | Malayalam (ml) | Marathi (mr) |
|---|---|---|---|---|---|---|
| Mandya | मांड्या | ಮಂಡ್ಯ | మాండ్య | மாண்டியா | മാണ്ഡ്യ | मांड्या |
| Mysuru | मैसूरु | ಮೈಸೂರು | మైసూర్ | மைசூரு | മൈസൂരു | म्हैसूर |
| Hassan | हासन | ಹಾಸನ | హాసన్ | ஹாசன் | ഹാസൻ | हासन |
| Belagavi | बेलगावी | ಬೆಳಗಾವಿ | బెళగావి | பெலகாவி | ബെലഗാവി | बेळगाव |
| Ballari | बल्लारी | ಬಳ್ಳಾರಿ | బళ్లారి | பல்லாரி | ബല്ലാരി | बेल्लारी |
| Shimoga | शिमोगा | ಶಿವಮೊಗ್ಗ | షిమోగా | ஷிமோகா | ഷിമോഗ | शिमोगा |
| Tumakuru | तुमकुरु | ತುಮಕೂರು | తుమకూరు | துமகூரு | തുമകൂരു | तुमकूर |
| Davanagere | दावणगेरे | ದಾವಣಗೆರೆ | దావణగెరె | தாவணகெரே | ദാവണഗെരെ | दावणगेरे |
| Dharwad | धारवाड़ | ಧಾರವಾಡ | ధార్వాడ్ | தார்வாட் | ധാർവാഡ് | धारवाड |
| Kalaburagi | कलबुर्गी | ಕಲಬುರಗಿ | కలబురగి | கலபுரகி | കലബുറഗി | कलबुर्गी |
| Pune | पुणे | ಪುಣೆ | పూణే | புனே | പൂനെ | पुणे |
| Nashik | नाशिक | ನಾಸಿಕ್ | నాసిక్ | நாசிக் | നാസിക് | नाशिक |
| Coimbatore | कोयंबटूर | ಕೊಯಮತ್ತೂರು | కోయంబత్తూరు | கோயம்புத்தூர் | കോയമ്പത്തൂർ | कोईम्बतूर |
| Guntur | गुंटूर | ಗುಂಟೂರು | గుంటూరు | குண்டூர் | ഗുണ്ടൂർ | गुंटूर |
| Warangal | वारंगल | ವಾರಂಗಲ್ | వరంగల్ | வாரங்கல் | വാരംഗൽ | वारंगळ |

## Files

- `backend/services/notificationTemplates.js` — template definitions & helpers
- `backend/services/notificationService.js` — dispatch engine using templates
- `backend/scheduler/alertGuard.js` — hourly weather alert cron
- `frontend/firebase-messaging-sw.js` — service worker push handler
- `frontend/assets/js/fcm-client.js` — client-side FCM manager

## Task 18C Changed Strings & Translation Audit Log

### 1. Script & Translation Corrections
- **Warangal (ta)**: Corrected from Telugu script `వరంగల్` to Tamil script `வாரங்கல்`.
- **Dharwad (te)**: Verified and maintained Telugu script `ధార్వాడ్` (U+0C27 U+0C3E U+0C30 U+0C4D U+0C35 U+0C3E U+0C21 U+0C4D), correctly differentiated from Kannada `ಧಾರವಾಡ`.
- **Malayalam Standard Unicode Chillus**:
  - `ധാർവാഡ്` (Dharwad): Uses atomic chillu-RR `ർ` (`\u0D7C`).
  - `വാരംഗൽ` (Warangal): Uses atomic chillu-L `ൽ` (`\u0D7D`).
  - `മണിക്കൂറിൽ` (in hours): Uses atomic chillu-L `ൽ` (`\u0D7D`).
  - `തളിക്കൽ` (spraying): Uses atomic chillu-L `ൽ` (`\u0D7D`).
  - `ക്വിന്റൽ` (quintal): Uses atomic chillu-L `ൽ` (`\u0D7D`).
  - All decomposed legacy forms (`consonant + \u0D4D + \u200D`) replaced with standard atomic Unicode chillus (`\u0D7A` through `\u0D7F`).

### 2. Safer Advice Wording (Non-prescriptive)
Reworded across all 7 languages to eliminate specific chemical, dosage, or rigid timing instructions:
- **en**: `"See recommended steps in the app."`
- **hi**: `"ऐप में अनुशंसित उपाय देखें।"`
- **kn**: `"ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
- **te**: `"యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
- **ta**: `"பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
- **ml**: `"ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
- **mr**: `"अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`

### 3. Missing Crop & District Variants
- **Missing Crop**: Never outputs the literal word `"crop"`. Uses crop-free variants:
  - `CROP_DISEASE_RISK` title: `"🔬 Disease Risk Alert"` (en), `"🔬 रोग चेतावनी"` (hi), `"🔬 ರೋಗ ಎಚ್ಚರಿಕೆ"` (kn), `"🔬 తెగులు హెచ్చరిక"` (te), `"🔬 நோய் எச்சரிக்கை"` (ta), `"🔬 രോഗ മുന്നറിയിപ്പ്"` (ml), `"🔬 रोग इशारा"` (mr).
  - `MANDI_PRICE_SPIKE` title: `"📈 Price Up in {mandi}"` (en), `"📈 {mandi} में भाव बढ़ा"` (hi), `"📈 {mandi} ಯಲ್ಲಿ ದರ ಏರಿಕೆ"` (kn), `"📈 {mandi} లో ధర పెరిగింది"` (te), `"📈 {mandi} இல் விலை உயர்வு"` (ta), `"📈 {mandi} ൽ വില ഉയർന്നു"` (ml), `"📈 {mandi} मध्ये भाव वाढला"` (mr).
  - `MANDI_PRICE_DROP` title: `"📉 Price Drop in {mandi}"` (en), `"📉 {mandi} में भाव गिरा"` (hi), `"📉 {mandi} ಯಲ್ಲಿ ದರ ಇಳಿಕೆ"` (kn), `"📉 {mandi} లో ధర తగ్గింది"` (te), `"📉 {mandi} இல் விலை இறக்கம்"` (ta), `"📉 {mandi} ൽ വില കുറഞ്ഞു"` (ml), `"📉 {mandi} मध्ये भाव पडला"` (mr).
- **Missing District**: Falls back to `"your area"` in English (capitalized to `"Your area"` at sentence start) and localized equivalents: `"आपके क्षेत्र"`, `"ನಿಮ್ಮ ಪ್ರದೇಶ"`, `"మీ ప్రాంతం"`, `"உங்கள் பகுதி"`, `"നിങ്ങളുടെ പ്രദേശം"`, `"आपल्या भागात"`.

## Task 18D Natural Missing-District Variants (Grammar Fix)

All newly added strings provide natural, inflected sentences for missing-district conditions without detached suffixes or postpositions. Every string is marked **NEEDS NATIVE REVIEW**.

### 1. WEATHER_RAIN
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"आपके क्षेत्र में {hours} घंटे में भारी बारिश ({rainfall}mm) संभव। छिड़काव रोकें, कटी फसल ढकें।"`
  * `noDistrictNoRain`: `"आपके क्षेत्र में {hours} घंटे में भारी बारिश संभव। छिड़काव रोकें, कटी फसल ढकें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ({rainfall}mm) ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ."`
  * `noDistrictNoRain`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {hours} ಗಂಟೆಯಲ್ಲಿ ಭಾರಿ ಮಳೆ ನಿರೀಕ್ಷೆ. ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ, ಫಸಲು ಮುಚ್ಚಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"మీ ప్రాంతంలో {hours} గంటల్లో భారీ వర్షం ({rainfall}mm) అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి."`
  * `noDistrictNoRain`: `"మీ ప్రాంతంలో {hours} గంటల్లో భారీ వర్షం అవకాశం. పిచికారీ ఆపండి, పంట కప్పండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"உங்கள் பகுதியில் {hours} மணி நேரத்தில் கனமழை ({rainfall}mm) வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்."`
  * `noDistrictNoRain`: `"உங்கள் பகுதியில் {hours} மணி நேரத்தில் கனமழை வாய்ப்பு. தெளிப்பை தள்ளிவையுங்கள்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ കനത്ത മഴ ({rainfall}mm) സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക."`
  * `noDistrictNoRain`: `"നിങ്ങളുടെ പ്രദേശത്ത് {hours} മണിക്കൂറിൽ കനത്ത മഴ സാധ്യത. തളിക്കൽ മാറ്റിവയ്ക്കുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithRain`: `"आपल्या भागात {hours} तासांत जोरदार पाऊस ({rainfall}mm) शक्य. फवारणी थांबवा, कापणी झाकून ठेवा."`
  * `noDistrictNoRain`: `"आपल्या भागात {hours} तासांत जोरदार पाऊस शक्य. फवारणी थांबवा, कापणी झाकून ठेवा."`

### 2. WEATHER_HEAT
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"आपके क्षेत्र में आज तापमान {temp}°C तक संभव। ऐप में अनुशंसित उपाय देखें।"`
  * `noDistrictNoTemp`: `"आपके क्षेत्र में आज अत्यधिक गर्मी संभव। ऐप में अनुशंसित उपाय देखें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು {temp}°C ತಲುಪಬಹುದು. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
  * `noDistrictNoTemp`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಇಂದು ತೀವ್ರ ಶಾಖದ ನಿರೀಕ್ಷೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"మీ ప్రాంతంలో ఈరోజు {temp}°C వరకు ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
  * `noDistrictNoTemp`: `"మీ ప్రాంతంలో ఈరోజు తీవ్ర ఉష్ణోగ్రత సాధ్యం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"உங்கள் பகுதியில் இன்று {temp}°C வரை வெப்பம் அதிகரிக்கலாம். பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
  * `noDistrictNoTemp`: `"உங்கள் பகுதியில் இன்று கடும் வெப்பம் எதிர்பார்க்கப்படுகிறது. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"നിങ്ങളുടെ പ്രദേശത്ത് ഇന്ന് {temp}°C വരെ ചൂട് ഉയരാം. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
  * `noDistrictNoTemp`: `"നിങ്ങളുടെ പ്രദേശത്ത് ഇന്ന് കഠിന ചൂട് സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithTemp`: `"आपल्या भागात आज {temp}°C पर्यंत तापमान शक्य. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`
  * `noDistrictNoTemp`: `"आपल्या भागात आज तीव्र उष्णता शक्य. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`

### 3. WEATHER_WIND
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"आपके क्षेत्र में {wind}km/h तक तेज हवा संभव। केले, गन्ने जैसी लंबी फसलों को सहारा दें।"`
  * `noDistrictNoWind`: `"आपके क्षेत्र में तेज हवा की संभावना। केले, गन्ने जैसी लंबी फसलों को सहारा दें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {wind}km/h ವೇಗದ ಗಾಳಿ ಸಾಧ್ಯ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ."`
  * `noDistrictNoWind`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಬಲವಾದ ಗಾಳಿ ಸಾಧ್ಯತೆ. ಬಾಳೆ, ಕಬ್ಬಿಗೆ ಆಸರೆ ನೀಡಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"మీ ప్రాంతంలో {wind}km/h వేగం గాలులు వీచవచ్చు. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి."`
  * `noDistrictNoWind`: `"మీ ప్రాంతంలో ఈదురు గాలుల అవకాశం. అరటి, చెరకు పంటలకు ఆధారం ఇవ్వండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"உங்கள் பகுதியில் {wind}km/h வேகத்தில் காற்று வீசலாம். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்."`
  * `noDistrictNoWind`: `"உங்கள் பகுதியில் பலத்த காற்று வீசக்கூடும். வாழை போன்ற பயிர்களுக்கு முட்டு கொடுங்கள்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"നിങ്ങളുടെ പ്രദേശത്ത് {wind}km/h വരെ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക."`
  * `noDistrictNoWind`: `"നിങ്ങളുടെ പ്രദേശത്ത് ശക്തമായ കാറ്റ് സാധ്യത. വാഴ, കരിമ്പ് വിളകൾക്ക് താങ്ങ് നൽകുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithWind`: `"आपल्या भागात {wind}km/h वेगाने वारे शक्य. केळी, ऊस यांना आधार द्या."`
  * `noDistrictNoWind`: `"आपल्या भागात जोरदार वारे वाहण्याची शक्यता. केळी, ऊस यांना आधार द्या."`

### 4. WEATHER_CYCLONE
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"आपके क्षेत्र में गंभीर तूफान आ रहा है। भंडारित अनाज सुरक्षित करें, पशुओं को आश्रय दें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"ನಿಮ್ಮ ಪ್ರದೇಶಕ್ಕೆ ತೀವ್ರ ಬಿರುಗಾಳಿ ಸಮೀಪಿಸುತ್ತಿದೆ. ಧಾನ್ಯ ರಕ್ಷಿಸಿ, ಜಾನುವಾರುಗಳನ್ನು ಆಶ್ರಯಕ್ಕೆ ಸೇರಿಸಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"మీ ప్రాంతానికి తీవ్ర తుఫాను సమీపిస్తోంది. ధాన్యం భద్రపరచండి, పశువులను ఆశ్రయంలో ఉంచండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"உங்கள் பகுதியில் கடும் புயல் நெருங்குகிறது. தானியங்களை பாதுகாக்கவும், கால்நடைகளை இடமாற்றவும்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"നിങ്ങളുടെ പ്രദേശത്ത് കടുത്ത കൊടുങ്കാറ്റ് അടുക്കുന്നു. ധാന്യം സുരക്ഷിതമാക്കുക, കന്നുകാലികളെ മാറ്റുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrict`: `"आपल्या भागाजवळ तीव्र वादळ येत आहे. धान्य सुरक्षित करा, जनावरांना निवाऱ्यात आणा."`

### 5. CROP_DISEASE_RISK
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"आपके क्षेत्र में {humidity}% नमी से {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।"`
  * `noDistrictWithCropNoHum`: `"आपके क्षेत्र में {crop} में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।"`
  * `noDistrictNoCropHum`: `"आपके क्षेत्र में {humidity}% नमी से {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।"`
  * `noDistrictNoCropNoHum`: `"आपके क्षेत्र में {risk} का खतरा। ऐप में अनुशंसित उपाय देखें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
  * `noDistrictWithCropNoHum`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {crop} ಬೆಳೆಗೆ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
  * `noDistrictNoCropHum`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {humidity}% ತೇವಾಂಶದಿಂದ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
  * `noDistrictNoCropNoHum`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {risk} ಅಪಾಯ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"మీ ప్రాంతంలో {humidity}% తేమ వల్ల {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
  * `noDistrictWithCropNoHum`: `"మీ ప్రాంతంలో {crop} కు {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
  * `noDistrictNoCropHum`: `"మీ ప్రాంతంలో {humidity}% తేమ వల్ల {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
  * `noDistrictNoCropNoHum`: `"మీ ప్రాంతంలో {risk} ప్రమాదం. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"உங்கள் பகுதியில் {humidity}% ஈரப்பதத்தால் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
  * `noDistrictWithCropNoHum`: `"உங்கள் பகுதியில் {crop} பயிருக்கு {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
  * `noDistrictNoCropHum`: `"உங்கள் பகுதியில் {humidity}% ஈரப்பதத்தால் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
  * `noDistrictNoCropNoHum`: `"உங்கள் பகுதியில் {risk} ஆபத்து. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"നിങ്ങളുടെ പ്രദേശത്ത് {humidity}% ഈർപ്പം: {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
  * `noDistrictWithCropNoHum`: `"നിങ്ങളുടെ പ്രദേശത്ത് {crop} വിളയ്ക്ക് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
  * `noDistrictNoCropHum`: `"നിങ്ങളുടെ പ്രദേശത്ത് {humidity}% ഈർപ്പം: {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
  * `noDistrictNoCropNoHum`: `"നിങ്ങളുടെ പ്രദേശത്ത് {risk} സാധ്യത. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCropHum`: `"आपल्या भागात {humidity}% आर्द्रतेमुळे {crop} पिकाला {risk} चा धोका. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`
  * `noDistrictWithCropNoHum`: `"आपल्या भागात {crop} पिकाला {risk} चा धोका. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`
  * `noDistrictNoCropHum`: `"आपल्या भागात {humidity}% आर्द्रतेमुळे {risk} चा धोका. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`
  * `noDistrictNoCropNoHum`: `"आपल्या भागात {risk} चा धोका. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`

### 6. IRRIGATION_ADVICE
* **Hindi (`hi`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"आपके क्षेत्र में {crop} के लिए मिट्टी नमी कम है। ऐप में अनुशंसित उपाय देखें।"`
  * `noDistrictNoCrop`: `"आपके क्षेत्र में मिट्टी की नमी कम है। ऐप में अनुशंसित उपाय देखें।"`
* **Kannada (`kn`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ {crop} ಬೆಳೆಗೆ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
  * `noDistrictNoCrop`: `"ನಿಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಮಣ್ಣಿನ ತೇವ ಕಡಿಮೆ. ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳನ್ನು ಆ್ಯಪ್‌ನಲ್ಲಿ ನೋಡಿ."`
* **Telugu (`te`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"మీ ప్రాంతంలో {crop} కు నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
  * `noDistrictNoCrop`: `"మీ ప్రాంతంలో నేల తేమ తక్కువగా ఉంది. యాప్‌లో సిఫార్సు చేసిన చర్యలను చూడండి."`
* **Tamil (`ta`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"உங்கள் பகுதியில் {crop} பயிருக்கு மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
  * `noDistrictNoCrop`: `"உங்கள் பகுதியில் மண் ஈரம் குறைவு. பரிந்துரைக்கப்பட்ட வழிமுறைகளை செயலியில் பார்க்கவும்."`
* **Malayalam (`ml`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"നിങ്ങളുടെ പ്രദേശത്ത് {crop} വിളയ്ക്ക് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
  * `noDistrictNoCrop`: `"നിങ്ങളുടെ പ്രദേശത്ത് മണ്ണ് ഈർപ്പം കുറവ്. ആപ്പിൽ ശുപാർശ ചെയ്ത നടപടികൾ കാണുക."`
* **Marathi (`mr`)** [NEEDS NATIVE REVIEW]:
  * `noDistrictWithCrop`: `"आपल्या भागात {crop} साठी मातीतील ओलावा कमी. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`
  * `noDistrictNoCrop`: `"आपल्या भागात मातीतील ओलावा कमी. अ‍ॅपमध्ये शिफारस केलेल्या उपाययोजना पहा."`



