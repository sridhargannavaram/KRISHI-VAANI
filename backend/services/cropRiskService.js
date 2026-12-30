const { query } = require('../config/db');
const { CROP_STAGE_TIMELINES, computeCropLifecycle } = require('./agronomyAdvancedService');
const { getActiveSeasonInfo } = require('./cropHistoryService');

/**
 * Canonical crop sensitivity profiles ported from backend/routes/cropAlerts.js.
 * Threshold provenance: Existing Krishi Vaani application heuristics (formal ICAR/SAU agronomist review pending).
 * Chemical safety: Unsupported chemical product/dosage spray directives are replaced with safe cultural + KVK
 * consultation advisories (original chemical mentions recorded in `chemicalAudit` for full audit traceability).
 * Growth-stage safety: `STAGE_DEPENDENT` rules reuse existing `CROP_STAGE_TIMELINES` boundaries (`agronomyAdvancedService.js`)
 * and suppress automatically when `sowingDate` or a crop's stage calendar is unavailable.
 */
const CROP_PROFILES = {
    rice: {
        name: 'Rice (Paddy)',
        rainTolerance: 'HIGH',
        tempMin: 20, tempMax: 38,
        humidityMax: 95,
        windMax: 12,
        rules: [
            {
                condition: 'temp_high', threshold: 38, priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3],
                msg: 'Extreme heat during panicle/flowering stage can affect grain set in rice. Maintain recommended irrigation depth.'
            },
            {
                condition: 'temp_low', threshold: 15, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [1],
                msg: 'Cold stress during nursery/establishment stage in rice. Delay transplanting if temperatures stay low.'
            },
            {
                condition: 'wind_high', threshold: 12, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may cause lodging in rice. Ensure proper drainage.'
            },
            {
                condition: 'humidity_high', threshold: 90, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified preventive fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity increases blast disease risk in rice. Inspect leaves closely, maintain field sanitation, and consult a local KVK or agriculture officer before any treatment.'
            },
            {
                condition: 'heavy_rain', priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain expected. Rice is tolerant but ensure bund maintenance to prevent overflow.'
            }
        ]
    },
    paddy: {
        name: 'Rice (Paddy)',
        rainTolerance: 'HIGH',
        tempMin: 20, tempMax: 38,
        humidityMax: 95,
        windMax: 12,
        rules: [
            {
                condition: 'temp_high', threshold: 38, priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3],
                msg: 'Extreme heat during panicle/flowering stage can affect grain set in rice. Maintain recommended irrigation depth.'
            },
            {
                condition: 'temp_low', threshold: 15, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [1],
                msg: 'Cold stress during nursery/establishment stage in rice. Delay transplanting if temperatures stay low.'
            },
            {
                condition: 'wind_high', threshold: 12, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may cause lodging in rice. Ensure proper drainage.'
            },
            {
                condition: 'humidity_high', threshold: 90, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified preventive fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity increases blast disease risk in rice. Inspect leaves closely, maintain field sanitation, and consult a local KVK or agriculture officer before any treatment.'
            },
            {
                condition: 'heavy_rain', priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain expected. Rice is tolerant but ensure bund maintenance to prevent overflow.'
            }
        ]
    },
    wheat: {
        name: 'Wheat',
        rainTolerance: 'LOW',
        tempMin: 10, tempMax: 30,
        humidityMax: 70,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [4],
                msg: 'Heavy rain during maturity/harvest stage puts mature wheat grain at risk. Check drainage and harvest dry crops carefully.'
            },
            {
                condition: 'temp_high', threshold: 32, priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [4],
                msg: 'Heat stress during grain filling stage in wheat. Provide light irrigation during cooler hours if soil moisture is low.'
            },
            {
                condition: 'humidity_high', threshold: 70, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity increases rust disease risk in wheat. Scout fields for leaf pustules and consult your local KVK or agriculture expert before any treatment.'
            },
            {
                condition: 'wind_high', threshold: 10, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may cause lodging in wheat. Avoid heavy irrigation while strong winds persist.'
            },
            {
                condition: 'temp_low', threshold: 5, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [1],
                msg: 'Frost risk detected for seedling wheat. Provide light protective irrigation or mulching if advised locally.'
            }
        ]
    },
    tomato: {
        name: 'Tomato',
        rainTolerance: 'VERY_LOW',
        tempMin: 15, tempMax: 35,
        humidityMax: 65,
        windMax: 8,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain expected! Protect tomato crops, halt irrigation, and ensure quick field drainage.'
            },
            {
                condition: 'humidity_high', threshold: 65, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'copper fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity raises late blight and bacterial wilt risk in tomato. Remove affected lower leaves, avoid overhead irrigation, and consult your local KVK before any treatment.'
            },
            {
                condition: 'temp_high', threshold: 35, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heat stress on tomatoes. Use shade nets and mulching, and irrigate during early morning hours.'
            },
            {
                condition: 'temp_low', threshold: 10, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Cold stress may affect tomato fruit quality. Protect young plants overnight where feasible.'
            },
            {
                condition: 'wind_high', threshold: 8, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Wind may damage tomato stakes. Reinforce supports and staking.'
            }
        ]
    },
    potato: {
        name: 'Potato',
        rainTolerance: 'VERY_LOW',
        tempMin: 12, tempMax: 28,
        humidityMax: 75,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain puts potato tubers at rot risk. Stop irrigation and ensure ridge drainage immediately.'
            },
            {
                condition: 'humidity_high', threshold: 75, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'Mancozeb or copper fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity raises late blight risk for potato. Scout lower foliage, maintain ridge drainage, and consult your local KVK or agriculture officer before any treatment.'
            },
            {
                condition: 'temp_high', threshold: 30, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High temperatures above 30°C increase heat stress in potato. Irrigate lightly during early morning.'
            },
            {
                condition: 'temp_low', threshold: 5, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [1, 2],
                msg: 'Frost warning for young potato foliage! Protect emerged ridges with straw or mulching.'
            },
            {
                condition: 'wind_high', threshold: 10, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may disturb potato vines. Check soil ridges.'
            }
        ]
    },
    onion: {
        name: 'Onion',
        rainTolerance: 'VERY_LOW',
        tempMin: 13, tempMax: 35,
        humidityMax: 70,
        windMax: 12,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain puts onion at risk of bulb rot and purple blotch. Ensure swift field drainage.'
            },
            {
                condition: 'humidity_high', threshold: 70, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified preventive fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity increases purple blotch and thrips risk in onion. Keep fields weed-free and well-drained, and consult your local KVK before any treatment.'
            },
            {
                condition: 'temp_high', threshold: 38, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Extreme heat increases moisture stress in onion. Irrigate lightly during cooler hours.'
            },
            {
                condition: 'temp_low', threshold: 8, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Cold spell may slow vegetative growth in onion. Avoid stagnant standing water.'
            },
            {
                condition: 'wind_high', threshold: 12, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may cause foliar lodging in onion.'
            }
        ]
    },
    chilli: {
        name: 'Chilli',
        rainTolerance: 'LOW',
        tempMin: 18, tempMax: 38,
        humidityMax: 70,
        windMax: 8,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rainfall increases damping off and fruit rot risk in chilli. Provide clear drainage.'
            },
            {
                condition: 'humidity_high', threshold: 70, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'sulfur/carbendazim', status: 'SUPPRESSED_UNVERIFIED_AND_RESTRICTED_CHEMICAL' },
                msg: 'High humidity increases anthracnose fruit rot and powdery mildew risk in chilli. Remove infected pods, avoid evening wetting, and consult your local KVK before any treatment.'
            },
            {
                condition: 'temp_high', threshold: 38, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'Planofix (brand PGR)', status: 'SUPPRESSED_BRAND_PRODUCT_NO_LABEL' },
                msg: 'High temperatures increase flower and fruit drop risk in chilli. Irrigate lightly during cooler hours, mulch beds, and consult your local KVK for verified advice.'
            },
            {
                condition: 'wind_high', threshold: 8, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Wind stress may dislodge chilli flowers and branches. Check field staking.'
            },
            {
                condition: 'temp_low', threshold: 12, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Cold nights may slow chilli growth and flowering.'
            }
        ]
    },
    ragi: {
        name: 'Ragi (Finger Millet)',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 80,
        windMax: 10,
        rules: [
            {
                condition: 'temp_high', threshold: 38, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Extreme heat may stress ragi crop moisture. Light irrigation is recommended if soil is dry.'
            },
            {
                condition: 'heavy_rain', priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain may cause waterlogging in ragi fields. Ensure proper drainage channels.'
            },
            {
                condition: 'humidity_high', threshold: 85, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity increases blast disease risk in ragi. Monitor foliage closely and consult KVK if spots appear.'
            },
            {
                condition: 'wind_high', threshold: 12, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds detected. Check ragi fields for lodging.'
            }
        ]
    },
    cotton: {
        name: 'Cotton',
        rainTolerance: 'LOW',
        tempMin: 20, tempMax: 40,
        humidityMax: 70,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain expected! Excess moisture risks root stress and boll rot in cotton. Stop irrigation and ensure drainage.'
            },
            {
                condition: 'humidity_high', threshold: 75, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified neem-based pesticide', status: 'SUPPRESSED_NO_CONCENTRATION_OR_LABEL' },
                msg: 'High humidity increases bollworm and grey mildew risk in cotton. Scout fields and traps regularly, and consult your local KVK for verified IPM steps.'
            },
            {
                condition: 'temp_high', threshold: 42, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Extreme heat increases moisture stress in cotton. Irrigate during cooler hours if soil is dry.'
            },
            {
                condition: 'wind_high', threshold: 10, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may damage cotton plants. Check plant supports.'
            }
        ]
    },
    sugarcane: {
        name: 'Sugarcane',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 85,
        windMax: 8,
        rules: [
            {
                condition: 'wind_high', threshold: 8, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds increase sugarcane lodging risk. Ensure earthing up and propping where needed.'
            },
            {
                condition: 'temp_low', threshold: 10, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Cold weather may slow sugarcane growth. Avoid irrigation during cold nights.'
            },
            {
                condition: 'temp_high', threshold: 42, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Extreme heat detected. Maintain adequate irrigation moisture in sugarcane.'
            },
            {
                condition: 'heavy_rain', priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain expected. Sugarcane is tolerant but keep drainage outlets clear.'
            }
        ]
    },
    groundnut: {
        name: 'Groundnut',
        rainTolerance: 'MEDIUM',
        tempMin: 20, tempMax: 35,
        humidityMax: 70,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain raises root and pod rot risk in groundnut. Ensure field drainage immediately.'
            },
            {
                condition: 'humidity_high', threshold: 75, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'unspecified fungicide', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'High humidity increases tikka leaf spot risk in groundnut. Scout lower leaves and consult your local KVK or agriculture officer before any treatment.'
            },
            {
                condition: 'temp_high', threshold: 38, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [2],
                msg: 'Heat stress during flowering/pegging stage in groundnut. Provide light irrigation during cooler hours.'
            },
            {
                condition: 'wind_high', threshold: 10, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Moderate wind detected for groundnut fields. Monitor field moisture.'
            }
        ]
    },
    maize: {
        name: 'Maize (Corn)',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 38,
        humidityMax: 80,
        windMax: 12,
        rules: [
            {
                condition: 'wind_high', threshold: 12, priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3],
                msg: 'Strong winds during tasseling/silking stage put tall maize at lodging risk. Earthing up is recommended.'
            },
            {
                condition: 'temp_high', threshold: 40, priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3],
                msg: 'Extreme heat during tasseling/silking can desiccate maize tassels. Irrigate during cooler hours.'
            },
            {
                condition: 'heavy_rain', priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [1, 2],
                msg: 'Waterlogging in seedling/vegetative maize causes yellowing. Clear drainage furrows promptly.'
            },
            {
                condition: 'humidity_high', threshold: 85, priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity increases turcicum leaf blight risk in maize. Monitor foliage and consult KVK if lesions spread.'
            }
        ]
    },
    mustard: {
        name: 'Mustard',
        rainTolerance: 'LOW',
        tempMin: 10, tempMax: 30,
        humidityMax: 70,
        windMax: 8,
        rules: [
            {
                condition: 'humidity_high', threshold: 70, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity raises white rust and aphid risk in mustard. Scout underside of leaves and consult local KVK if infestation appears.'
            },
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3, 4],
                msg: 'Heavy rain during flowering/pod stages risks shattering in mustard. Halt irrigation and drain excess water.'
            },
            {
                condition: 'temp_high', threshold: 32, priority: 'MEDIUM',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: [3, 4],
                msg: 'Heat stress during siliqua/pod filling in mustard. Provide light irrigation where feasible.'
            }
        ]
    },
    soybean: {
        name: 'Soybean',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 36,
        humidityMax: 75,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Waterlogging causes root rot risk in soybean. Ensure clear field drainage.'
            },
            {
                condition: 'humidity_high', threshold: 75, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity increases yellow mosaic and rust risk in soybean. Inspect leaves and consult your local KVK if symptoms appear.'
            },
            {
                condition: 'temp_high', threshold: 38, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High temperatures increase heat stress in soybean. Irrigate during evening if soil is dry.'
            }
        ]
    },
    banana: {
        name: 'Banana',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 90,
        windMax: 7,
        rules: [
            {
                condition: 'wind_high', threshold: 7, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong wind alert! Banana pseudostems are prone to snapping. Provide props/staking support.'
            },
            {
                condition: 'temp_low', threshold: 12, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Low temperatures risk chilling injury in banana. Apply basin mulching.'
            },
            {
                condition: 'humidity_high', threshold: 85, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                chemicalAudit: { suppressedChemical: 'propiconazole', status: 'SUPPRESSED_NO_DOSAGE_OR_LABEL' },
                msg: 'Sigatoka leaf spot risk increases under prolonged humidity in banana. Remove severely spotted leaves, maintain drainage, and consult your local KVK before any treatment.'
            }
        ]
    },
    sunflower: {
        name: 'Sunflower',
        rainTolerance: 'LOW',
        tempMin: 15, tempMax: 35,
        humidityMax: 70,
        windMax: 8,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'STAGE_DEPENDENT', requiredStages: null,
                stageNote: 'No documented sunflower crop calendar in CROP_STAGE_TIMELINES; stage-specific maturity text suppressed.',
                msg: 'Heavy rain during maturity causes head rot in sunflower. Drain fields rapidly.'
            },
            {
                condition: 'humidity_high', threshold: 70, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity promotes Alternaria leaf spot and head rot in sunflower. Improve drainage and consult KVK if spots spread.'
            },
            {
                condition: 'wind_high', threshold: 8, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may lodge tall sunflower plants. Avoid heavy irrigation in windy weather.'
            }
        ]
    },
    coconut: {
        name: 'Coconut',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 90,
        windMax: 12,
        rules: [
            {
                condition: 'humidity_high', threshold: 88, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Prolonged humidity increases bud rot risk in coconut palms. Inspect crown and clear debris.'
            },
            {
                condition: 'temp_high', threshold: 39, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Intense heat increases moisture stress in coconut palms. Maintain basin mulching and irrigation.'
            },
            {
                condition: 'heavy_rain', priority: 'LOW',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Ensure proper palm basin drainage during heavy downpours to prevent root wilt.'
            }
        ]
    },
    turmeric: {
        name: 'Turmeric',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 80,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Standing water causes rhizome rot risk in turmeric! Clear drainage channels immediately.'
            },
            {
                condition: 'humidity_high', threshold: 80, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity raises leaf blotch risk in turmeric. Scout lower leaves closely.'
            },
            {
                condition: 'temp_high', threshold: 36, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heat stress above 36°C requires mulching and light irrigation to protect turmeric rhizomes.'
            }
        ]
    },
    pepper: {
        name: 'Black Pepper',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 85,
        windMax: 8,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Excess rainwater triggers quick wilt risk in pepper vines. Ensure root-zone drainage.'
            },
            {
                condition: 'humidity_high', threshold: 85, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity favors slow wilt and pollu beetle in black pepper vines. Inspect vines and consult local KVK.'
            }
        ]
    },
    arecanut: {
        name: 'Arecanut',
        rainTolerance: 'MEDIUM',
        tempMin: 15, tempMax: 38,
        humidityMax: 88,
        windMax: 10,
        rules: [
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Heavy rain & high humidity elevate Koleroga (nut rot) risk in arecanut. Inspect bunches and ensure drainage.'
            },
            {
                condition: 'humidity_high', threshold: 85, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity triggers fruit rot risk in arecanut palms. Ensure canopy ventilation.'
            },
            {
                condition: 'wind_high', threshold: 10, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Strong winds may snap fruiting arecanut bunches.'
            }
        ]
    },
    pomegranate: {
        name: 'Pomegranate',
        rainTolerance: 'LOW',
        tempMin: 12, tempMax: 38,
        humidityMax: 70,
        windMax: 10,
        rules: [
            {
                condition: 'humidity_high', threshold: 70, priority: 'HIGH',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'High humidity increases bacterial blight (oil spot) risk in pomegranate. Inspect orchards and consult local KVK.'
            },
            {
                condition: 'heavy_rain', priority: 'HIGH',
                ruleCategory: 'SEASON_DEPENDENT', allowedSeasons: null,
                stageNote: 'Pomegranate bahar fruiting season varies regionally without farm calendar data; seasonal text suppressed.',
                msg: 'Unseasonal rain during fruiting causes fruit cracking and blight in pomegranate.'
            },
            {
                condition: 'temp_high', threshold: 38, priority: 'MEDIUM',
                ruleCategory: 'GENERAL_WEATHER',
                msg: 'Severe heat may scorch pomegranate fruits. Maintain uniform drip irrigation.'
            }
        ]
    }
};

const CROP_ALIAS_MAP = {
    paddy: 'rice',
    'rice (paddy)': 'rice',
    corn: 'maize',
    'maize (corn)': 'maize',
    'finger millet': 'ragi',
    'ragi (finger millet)': 'ragi',
    'black pepper': 'pepper'
};

const CONDITION_RISK_LABELS = {
    temp_high: 'heat stress',
    temp_low: 'cold stress',
    humidity_high: 'fungal / humidity disease',
    wind_high: 'wind lodging',
    heavy_rain: 'heavy rain / waterlogging',
    waterlogging: 'waterlogging'
};

function getRecommendedCropActions(priority) {
    switch (priority) {
        case 'HIGH':
            return [
                'Inspect crop canopy and drainage immediately',
                'Halt irrigation or spraying if windy or rainy',
                'Consult your local KVK or agriculture officer before chemical treatment'
            ];
        case 'MEDIUM':
            return [
                'Monitor crop closely over the next 24h',
                'Adjust irrigation timing accordingly',
                'Consult local extension staff if symptoms spread'
            ];
        default:
            return [
                'Routine field monitoring advised',
                'Keep farm drainage channels clear'
            ];
    }
}

function normalizeCropProfileKey(rawCrop) {
    if (!rawCrop || typeof rawCrop !== 'string') return null;
    const norm = rawCrop.trim().toLowerCase();
    if (!norm) return null;
    const aliased = CROP_ALIAS_MAP[norm] || norm;
    if (CROP_PROFILES[aliased]) return aliased;
    for (const key of Object.keys(CROP_PROFILES)) {
        if (norm === key || norm.includes(key)) {
            return CROP_ALIAS_MAP[key] || key;
        }
    }
    return null;
}

/**
 * Resolve unique farmer crop entries from `farmer_crops` DB rows plus fallback
 * JSONB `farmers.alert_preferences` (`selectedCrop`, `cropName`, `crops`, `sowingDate`).
 */
function resolveFarmerCrops(farmer = {}, farmerCropRows = []) {
    const resolved = [];
    const seenCanonical = new Set();
    const prefs = farmer.alertPreferences || farmer.alert_preferences || {};

    const addCandidate = (rawName, source, sowingDate = null) => {
        if (!rawName || typeof rawName !== 'string') return;
        const cleanName = rawName.trim();
        if (!cleanName || cleanName.toLowerCase() === 'crop') return;
        const profileKey = normalizeCropProfileKey(cleanName);
        const dedupeKey = profileKey || cleanName.toLowerCase();
        if (seenCanonical.has(dedupeKey)) return;
        seenCanonical.add(dedupeKey);
        resolved.push({
            cropName: profileKey ? CROP_PROFILES[profileKey].name : cleanName,
            rawName: cleanName,
            profileKey,
            supported: Boolean(profileKey),
            source,
            sowingDate: sowingDate || prefs.sowingDate || null
        });
    };

    if (Array.isArray(farmerCropRows)) {
        for (const row of farmerCropRows) {
            addCandidate(row?.crop_name || row?.cropName, 'farmer_crops', row?.sowing_date || null);
        }
    }

    if (prefs.selectedCrop) addCandidate(String(prefs.selectedCrop), 'alertPreferences.selectedCrop');
    if (prefs.cropName) addCandidate(String(prefs.cropName), 'alertPreferences.cropName');
    if (Array.isArray(prefs.crops)) {
        for (const c of prefs.crops) {
            if (typeof c === 'string') addCandidate(c, 'alertPreferences.crops');
            else if (c && (c.crop_name || c.cropName || c.name)) {
                addCandidate(String(c.crop_name || c.cropName || c.name), 'alertPreferences.crops', c.sowingDate || c.sowing_date || null);
            }
        }
    }

    return resolved;
}

/**
 * Shared crop-risk rule evaluator used by BOTH `/api/crop-alerts/analyze` and scheduled AlertGuard.
 * - Strictly honors explicit `sowingDate` (reusing `CROP_STAGE_TIMELINES`) and `currentSeason`;
 *   NEVER infers growth stage from temperature or weather.
 * - Suppresses `STAGE_DEPENDENT` / `SEASON_DEPENDENT` advice if required stage/season data is missing
 *   or does not match, while preserving general weather/waterlogging protection.
 */
function evaluateCropRisk({
    cropKey,
    currentWeather = null,
    forecastData = null,
    currentRainfall = null,
    sowingDate = null,
    currentSeason = null,
    nowMs = Date.now(),
    maxAgeMs = 6 * 60 * 60 * 1000
}) {
    const resolvedKey = normalizeCropProfileKey(cropKey);
    if (!resolvedKey || !CROP_PROFILES[resolvedKey]) {
        return { supported: false, alerts: [], suppressedRules: [], reason: 'Unsupported crop profile' };
    }
    const profile = CROP_PROFILES[resolvedKey];

    if (!currentWeather || currentWeather._isSyntheticFallback) {
        return {
            supported: true,
            profile,
            insufficientWeather: true,
            alerts: [],
            suppressedRules: [],
            reason: 'Missing or fallback weather data; automated evaluation skipped cleanly.'
        };
    }

    if (currentWeather.dt != null && Number.isFinite(Number(currentWeather.dt))) {
        const ageMs = nowMs - (Number(currentWeather.dt) * 1000);
        if (ageMs > maxAgeMs) {
            return {
                supported: true,
                profile,
                insufficientWeather: true,
                staleWeather: true,
                alerts: [],
                suppressedRules: [],
                reason: `Weather observation is stale (${Math.round(ageMs / 3600000)}h old); skipped.`
            };
        }
    }

    const rawTemp = currentWeather.main?.temp;
    const rawHumidity = currentWeather.main?.humidity;
    const rawWind = currentWeather.wind?.speed;
    const hasTemp = rawTemp != null && Number.isFinite(Number(rawTemp));
    const hasHumidity = rawHumidity != null && Number.isFinite(Number(rawHumidity));
    const hasWind = rawWind != null && Number.isFinite(Number(rawWind));

    if (!hasTemp && !hasHumidity && !hasWind) {
        return {
            supported: true,
            profile,
            insufficientWeather: true,
            alerts: [],
            suppressedRules: [],
            reason: 'Weather payload missing temperature, humidity, and wind measurements.'
        };
    }

    const temp = hasTemp ? Number(rawTemp) : null;
    const humidity = hasHumidity ? Number(rawHumidity) : null;
    const windSpeed = hasWind ? Number(rawWind) : null;

    // Resolve growth stage strictly from explicit sowingDate + existing CROP_STAGE_TIMELINES (never inferred from temp)
    const canonicalTimelineKey = CROP_ALIAS_MAP[resolvedKey] || resolvedKey;
    const hasCropTimeline = Boolean(CROP_STAGE_TIMELINES[canonicalTimelineKey]);
    let stageContext = null;
    if (sowingDate && hasCropTimeline) {
        const lc = computeCropLifecycle(canonicalTimelineKey, sowingDate);
        if (lc && lc.hasSowingDate && Number.isInteger(lc.stageIndex)) {
            stageContext = lc;
        }
    }

    const normalizedSeason = (currentSeason && typeof currentSeason === 'string' && currentSeason.trim())
        ? currentSeason.trim().toLowerCase()
        : null;

    const observedRainFlag = currentWeather.weather?.some(w => String(w.main || '').toLowerCase().includes('rain')) || false;
    const observedHeavyRain = observedRainFlag || (currentRainfall != null && Number(currentRainfall) >= 2.5);

    const next24h = Array.isArray(forecastData?.list) ? forecastData.list.slice(0, 8) : [];
    const predictedRainForecast = next24h.some(item =>
        item.weather?.some(w => String(w.main || '').toLowerCase().includes('rain'))
    );
    const heavyRainTriggered = observedHeavyRain || predictedRainForecast;
    const rainObservationType = observedHeavyRain ? 'OBSERVED' : (predictedRainForecast ? 'PREDICTED' : null);

    const alerts = [];
    const suppressedRules = [];

    for (const rule of profile.rules) {
        let triggered = false;
        let observationType = 'OBSERVED';
        let measuredValue = null;

        switch (rule.condition) {
            case 'temp_high':
                triggered = temp != null && temp >= rule.threshold;
                measuredValue = temp;
                break;
            case 'temp_low':
                triggered = temp != null && temp <= rule.threshold;
                measuredValue = temp;
                break;
            case 'humidity_high':
                triggered = humidity != null && humidity >= rule.threshold;
                measuredValue = humidity;
                break;
            case 'wind_high':
                triggered = windSpeed != null && windSpeed >= rule.threshold;
                measuredValue = windSpeed;
                break;
            case 'heavy_rain':
                triggered = heavyRainTriggered;
                observationType = rainObservationType || 'OBSERVED';
                measuredValue = currentRainfall != null ? Number(currentRainfall) : (observedRainFlag ? 'observed_rain' : 'forecast_rain');
                break;
        }

        if (!triggered) continue;

        const category = rule.ruleCategory || 'GENERAL_WEATHER';
        if (category === 'STAGE_DEPENDENT') {
            if (!Array.isArray(rule.requiredStages) || rule.requiredStages.length === 0) {
                suppressedRules.push({
                    condition: rule.condition,
                    ruleCategory: category,
                    reason: rule.stageNote || 'Missing documented crop growth-stage calendar'
                });
                continue;
            }
            if (!stageContext || !stageContext.hasSowingDate) {
                suppressedRules.push({
                    condition: rule.condition,
                    ruleCategory: category,
                    requiredStages: rule.requiredStages,
                    reason: 'Missing valid sowing_date for stage-dependent advisory'
                });
                continue;
            }
            if (!rule.requiredStages.includes(stageContext.stageIndex)) {
                suppressedRules.push({
                    condition: rule.condition,
                    ruleCategory: category,
                    currentStageIndex: stageContext.stageIndex,
                    requiredStages: rule.requiredStages,
                    reason: `Crop stage ${stageContext.stageIndex} (${stageContext.stageName}) outside required stages [${rule.requiredStages.join(',')}]`
                });
                continue;
            }
        } else if (category === 'SEASON_DEPENDENT') {
            if (!normalizedSeason) {
                suppressedRules.push({
                    condition: rule.condition,
                    ruleCategory: category,
                    reason: 'Missing season context for season-dependent advisory'
                });
                continue;
            }
            if (!Array.isArray(rule.allowedSeasons) || !rule.allowedSeasons.includes(normalizedSeason)) {
                suppressedRules.push({
                    condition: rule.condition,
                    ruleCategory: category,
                    currentSeason: normalizedSeason,
                    reason: rule.stageNote || `Unverified season rule (${normalizedSeason})`
                });
                continue;
            }
        }

        alerts.push({
            message: rule.msg,
            priority: rule.priority,
            condition: rule.condition,
            ruleCategory: category,
            riskLabel: CONDITION_RISK_LABELS[rule.condition] || rule.condition,
            threshold: rule.threshold ?? null,
            measuredValue,
            observationType,
            ...(stageContext ? { stageName: stageContext.stageName, stageIndex: stageContext.stageIndex } : {}),
            ...(normalizedSeason ? { season: normalizedSeason } : {}),
            actions: getRecommendedCropActions(rule.priority)
        });
    }

    // Preserve stage-neutral general waterlogging/rain drainage advisory whenever rain occurs and no heavy_rain alert fired
    if (heavyRainTriggered && profile.rainTolerance !== 'HIGH' && !alerts.some(a => a.condition === 'heavy_rain')) {
        const wlPriority = profile.rainTolerance === 'VERY_LOW' ? 'HIGH' : 'MEDIUM';
        alerts.push({
            message: `Waterlogging risk! ${profile.name} has ${profile.rainTolerance} rain tolerance. Check field drainage.`,
            priority: wlPriority,
            condition: 'waterlogging',
            ruleCategory: 'GENERAL_WEATHER',
            riskLabel: CONDITION_RISK_LABELS.waterlogging,
            threshold: profile.rainTolerance,
            measuredValue: currentRainfall != null ? Number(currentRainfall) : 'rain_condition',
            observationType: rainObservationType || 'OBSERVED',
            actions: getRecommendedCropActions(wlPriority)
        });
    }

    const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    alerts.sort((a, b) => (priorityOrder[a.priority] ?? 3) - (priorityOrder[b.priority] ?? 3));

    return {
        supported: true,
        profile,
        insufficientWeather: false,
        stageContext,
        seasonContext: normalizedSeason,
        observedMetrics: { temp, humidity, windSpeed, observedRain: observedHeavyRain },
        predictedMetrics: { rainForecast: predictedRainForecast },
        alerts,
        suppressedRules
    };
}

/**
 * Fetch farmer crops for one farmer, a batch of farmer UUIDs, or all farmers cleanly (single query).
 */
async function fetchFarmerCropsMap(farmerIdOrIds = null, dbQuery = query) {
    const map = new Map();
    let res;
    if (Array.isArray(farmerIdOrIds)) {
        const cleanIds = farmerIdOrIds.map((id) => String(id || '').trim()).filter(Boolean);
        if (cleanIds.length === 0) return map;
        res = await dbQuery(
            `SELECT farmer_id, crop_name, sowing_date FROM farmer_crops WHERE farmer_id = ANY($1::uuid[]) ORDER BY created_at DESC`,
            [cleanIds]
        );
    } else if (farmerIdOrIds) {
        res = await dbQuery(
            `SELECT farmer_id, crop_name, sowing_date FROM farmer_crops WHERE farmer_id = $1 ORDER BY created_at DESC`,
            [farmerIdOrIds]
        );
    } else {
        res = await dbQuery(`SELECT farmer_id, crop_name, sowing_date FROM farmer_crops ORDER BY created_at DESC`);
    }
    for (const row of res.rows) {
        const fid = String(row.farmer_id);
        if (!map.has(fid)) map.set(fid, []);
        map.get(fid).push(row);
    }
    return map;
}

module.exports = {
    CROP_PROFILES,
    CONDITION_RISK_LABELS,
    getRecommendedCropActions,
    getActiveSeasonInfo,
    normalizeCropProfileKey,
    resolveFarmerCrops,
    evaluateCropRisk,
    fetchFarmerCropsMap
};
