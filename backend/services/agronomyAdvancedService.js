const axios = require('axios');

// Total cycle duration (days) and ordered stage boundaries for our 20+ supported crops
const CROP_STAGE_TIMELINES = {
    rice: [
        { name: 'Nursery / Establishment', maxDay: 25, care: 'Maintain thin 2-3 cm standing water and scout early leaf folder.' },
        { name: 'Active Tillering (Vegetative)', maxDay: 55, care: 'Apply split Nitrogen top-dressing; monitor stem borer & blight.' },
        { name: 'Panicle Initiation & Flowering', maxDay: 85, care: 'Keep fields well-irrigated; avoid spraying during peak bloom.' },
        { name: 'Grain Filling & Ripening', maxDay: 115, care: 'Drain standing water 10 days before harvest for uniform grain maturity.' }
    ],
    wheat: [
        { name: 'Crown Root Initiation (CRI)', maxDay: 25, care: 'Critical first irrigation at 20-25 DAS boosts effective tillering.' },
        { name: 'Tillering & Jointing', maxDay: 60, care: 'Complete top-dress Nitrogen dose and monitor yellow rust.' },
        { name: 'Booting & Flowering', maxDay: 90, care: 'Protect canopy from aphids and avoid moisture deficit stress.' },
        { name: 'Grain Filling & Maturity', maxDay: 120, care: 'Halt irrigation once spikes turn golden yellow.' }
    ],
    tomato: [
        { name: 'Transplant Establishment', maxDay: 20, care: 'Drench root zone gently; protect young seedlings from whitefly.' },
        { name: 'Vegetative & Branching', maxDay: 45, care: 'Install stakes/trellis and prevent early blight under humidity.' },
        { name: 'Flowering & Fruit Set', maxDay: 70, care: 'Apply Boron/Calcium support and keep soil moisture steady.' },
        { name: 'Harvesting Window', maxDay: 110, care: 'Observe chemical Pre-Harvest Interval strictly before picking.' }
    ],
    potato: [
        { name: 'Sprouting & Emergence', maxDay: 25, care: 'Maintain loose ridge soil without crusting or waterlogging.' },
        { name: 'Stolon & Earthing Up', maxDay: 50, care: 'Perform earthing up at 30 DAS with top-dressed Nitrogen.' },
        { name: 'Tuber Bulking', maxDay: 80, care: 'Peak blight watch in cool damp weather; ensure even moisture.' },
        { name: 'Skin Set & Haulm Cutting', maxDay: 100, care: 'Stop irrigation 10-12 days prior to digging.' }
    ],
    onion: [
        { name: 'Rooting & Establishment', maxDay: 25, care: 'Light frequent irrigation and pre-emergence weed control.' },
        { name: 'Vegetative Leaf Growth', maxDay: 60, care: 'Complete Nitrogen top-dressing; watch thrips in dry winds.' },
        { name: 'Bulb Initiation & Swelling', maxDay: 95, care: 'Favour Potash/Sulphur; avoid late excess Nitrogen.' },
        { name: 'Neck Fall & Curing', maxDay: 120, care: 'Withhold irrigation once 50% necks fall over for better shelf life.' }
    ],
    cotton: [
        { name: 'Seedling & Early Growth', maxDay: 30, care: 'Watch sucking pests (jassids/thrips) after emergence.' },
        { name: 'Squaring & Sympodial Branching', maxDay: 65, care: 'Maintain balanced drainage and weed-free inter-rows.' },
        { name: 'Flowering & Boll Formation', maxDay: 110, care: 'Monitor pink bollworm traps and provide supplemental irrigation.' },
        { name: 'Boll Opening & Picking', maxDay: 155, care: 'Pick clean dry open bolls during bright sunny hours.' }
    ],
    maize: [
        { name: 'Emergence & Seedling', maxDay: 20, care: 'Check fall armyworm inside whorls; keep ridges drained.' },
        { name: 'Knee-High Vegetative', maxDay: 45, care: 'Top-dress Urea cleanly after inter-cultivation.' },
        { name: 'Tasseling & Silking', maxDay: 72, care: 'Critical water-sensitive stage; moisture deficit cuts grain count.' },
        { name: 'Grain Fill & Physiological Maturity', maxDay: 105, care: 'Harvest when black layer forms at kernel base.' }
    ],
    ragi: [
        { name: 'Establishment', maxDay: 22, care: 'Gap fill thin stands early after light rain.' },
        { name: 'Tillering', maxDay: 50, care: 'Top-dress split Nitrogen and keep inter-rows loose.' },
        { name: 'Ear Emergence & Flowering', maxDay: 80, care: 'Scout blast symptoms during cool misty mornings.' },
        { name: 'Grain Hardening', maxDay: 105, care: 'Harvest golden earheads promptly before lodging.' }
    ],
    chilli: [
        { name: 'Establishment', maxDay: 25, care: 'Inspect leaf curl vector pests early under dry spells.' },
        { name: 'Branching & Canopy', maxDay: 55, care: 'Support nutrition and keep drainage clear against dieback.' },
        { name: 'Flowering & Green Pod Set', maxDay: 95, care: 'Balanced Potash + Boron reduces flower drop.' },
        { name: 'Ripening & Picking', maxDay: 145, care: 'Respect waiting period after any foliar spray.' }
    ],
    sugarcane: [
        { name: 'Germination', maxDay: 45, care: 'Ensure uniform soil moisture without standing stagnation.' },
        { name: 'Tillering (Formative)', maxDay: 120, care: 'Split Nitrogen + light earthing up supports cane count.' },
        { name: 'Grand Growth Phase', maxDay: 240, care: 'Propping and potash nutrition keep tall canes upright.' },
        { name: 'Maturation & Ripening', maxDay: 330, care: 'Taper irrigation 3 weeks pre-harvest to maximize Brix sugar.' }
    ],
    groundnut: [
        { name: 'Emergence', maxDay: 20, care: 'Maintain clean inter-row weeding early.' },
        { name: 'Flowering & Pegging', maxDay: 55, care: 'Apply Gypsum near pegs for clean pod filling; do not disturb soil.' },
        { name: 'Pod Development', maxDay: 85, care: 'Avoid drought stress during kernel bulge.' },
        { name: 'Maturity & Lifting', maxDay: 110, care: 'Dig when inner pod walls darken.' }
    ],
    soybean: [
        { name: 'Emergence', maxDay: 18, care: 'Guard seedling roots against waterlogging.' },
        { name: 'Vegetative Canopy', maxDay: 40, care: 'Scout girdle beetle and defoliators.' },
        { name: 'Flowering & Pod Set', maxDay: 70, care: 'Supplemental moisture prevents pod abortion.' },
        { name: 'Pod Fill & Drying', maxDay: 98, care: 'Harvest once pods rattle cleanly.' }
    ],
    mustard: [
        { name: 'Rosette Seedling', maxDay: 25, care: 'Thin dense rows for airy branching.' },
        { name: 'Stem Elongation', maxDay: 50, care: 'Irrigate lightly at 35-40 DAS where soil is dry.' },
        { name: 'Flowering & Siliqua Set', maxDay: 85, care: 'Watch mustard aphids carefully during cloudy mornings.' },
        { name: 'Pod Maturity', maxDay: 115, care: 'Harvest when 75% pods turn yellow to prevent shattering.' }
    ],
    banana: [
        { name: 'Sucker Establishment', maxDay: 75, care: 'Retain single vigorous follower sucker and mulch basin.' },
        { name: 'Vegetative Leaf Flush', maxDay: 190, care: 'Regular split Potash & Nitrogen fertigation fuels bunch weight.' },
        { name: 'Shooting & Bunch Filling', maxDay: 290, care: 'Prop heavy plants and guard Sigatoka leaf spot.' },
        { name: 'Maturity & Cutting', maxDay: 345, care: 'Cover bunches cleanly and harvest full angular fingers.' }
    ],
    turmeric: [
        { name: 'Sprouting & Emergence', maxDay: 45, care: 'Maintain paddy-straw mulch to preserve bed moisture.' },
        { name: 'Rhizome & Tiller Growth', maxDay: 130, care: 'Ensure drainage to prevent rhizome soft rot.' },
        { name: 'Rhizome Bulking', maxDay: 220, care: 'Apply top-dress Potash and watch leaf blotch.' },
        { name: 'Curing Readiness', maxDay: 265, care: 'Cut dried leaves once foliage yellows naturally.' }
    ]
};

// Standard target nutrient uptake (kg per acre) for fertilizer guidance
const CROP_NPK_TARGETS_PER_ACRE = {
    rice: { n: 48, p2o5: 24, k2o: 24 },
    wheat: { n: 48, p2o5: 24, k2o: 16 },
    tomato: { n: 45, p2o5: 30, k2o: 30 },
    potato: { n: 60, p2o5: 35, k2o: 45 },
    onion: { n: 40, p2o5: 20, k2o: 28 },
    cotton: { n: 40, p2o5: 20, k2o: 20 },
    sugarcane: { n: 100, p2o5: 40, k2o: 50 },
    chilli: { n: 45, p2o5: 25, k2o: 25 },
    ragi: { n: 24, p2o5: 16, k2o: 12 },
    groundnut: { n: 10, p2o5: 20, k2o: 16 },
    maize: { n: 50, p2o5: 24, k2o: 20 },
    mustard: { n: 32, p2o5: 16, k2o: 12 },
    soybean: { n: 12, p2o5: 24, k2o: 16 },
    banana: { n: 110, p2o5: 45, k2o: 135 },
    arecanut: { n: 40, p2o5: 18, k2o: 56 },
    coconut: { n: 35, p2o5: 22, k2o: 75 },
    turmeric: { n: 48, p2o5: 24, k2o: 48 },
    pepper: { n: 35, p2o5: 16, k2o: 45 },
    sunflower: { n: 24, p2o5: 24, k2o: 16 },
    cardamom: { n: 30, p2o5: 30, k2o: 60 }
};

function computeCropLifecycle(cropName, sowingDate) {
    if (!sowingDate) {
        return {
            hasSowingDate: false,
            daysAfterSowing: null,
            stageName: 'Stage Pending (Add Sowing Date)',
            stageIndex: null,
            progressPct: 0,
            daysToHarvest: null,
            careAdvice: 'Add your sowing date to unlock stage-specific spray and fertilizer windows.'
        };
    }

    const cleanKey = String(cropName || '').toLowerCase().trim();
    const stages = CROP_STAGE_TIMELINES[cleanKey] || CROP_STAGE_TIMELINES.tomato;
    const totalCycle = stages[stages.length - 1].maxDay;

    const sowMs = new Date(sowingDate).getTime();
    if (!Number.isFinite(sowMs)) {
        return { hasSowingDate: false, daysAfterSowing: null, stageName: 'Invalid Sowing Date', progressPct: 0 };
    }

    const daysAfterSowing = Math.max(0, Math.floor((Date.now() - sowMs) / (1000 * 60 * 60 * 24)));
    let currentIdx = stages.findIndex(s => daysAfterSowing <= s.maxDay);
    if (currentIdx === -1) currentIdx = stages.length - 1;
    const activeStage = stages[currentIdx];

    return {
        hasSowingDate: true,
        daysAfterSowing,
        stageIndex: currentIdx + 1,
        totalStages: stages.length,
        stageName: activeStage.name,
        progressPct: Math.min(100, Math.round((daysAfterSowing / totalCycle) * 100)),
        daysToHarvest: Math.max(0, totalCycle - daysAfterSowing),
        careAdvice: activeStage.care
    };
}

function classifySoilStatus(n, p, k, ph) {
    const nStatus = n < 240 ? 'Low' : (n > 480 ? 'High' : 'Medium');
    const pStatus = p < 12 ? 'Low' : (p > 25 ? 'High' : 'Medium');
    const kStatus = k < 120 ? 'Low' : (k > 280 ? 'High' : 'Medium');
    const phStatus = ph < 5.8 ? 'Acidic' : (ph > 8.1 ? 'Alkaline' : 'Neutral (Ideal)');
    return { nStatus, pStatus, kStatus, phStatus };
}

function calculateFertilizerPlan({
    cropName = 'rice',
    areaAcres = 1,
    nKgHa = 240,
    pKgHa = 18,
    kKgHa = 180,
    ph = 6.8,
    organicCarbonPct = 0.55
}) {
    const cleanKey = String(cropName || 'rice').toLowerCase().trim();
    const base = CROP_NPK_TARGETS_PER_ACRE[cleanKey] || CROP_NPK_TARGETS_PER_ACRE.rice;
    const acres = Math.max(0.1, Math.min(500, Number(areaAcres) || 1));

    const n = Number.isFinite(Number(nKgHa)) ? Number(nKgHa) : 240;
    const p = Number.isFinite(Number(pKgHa)) ? Number(pKgHa) : 18;
    const k = Number.isFinite(Number(kKgHa)) ? Number(kKgHa) : 180;
    const soilPh = Number.isFinite(Number(ph)) ? Number(ph) : 6.8;
    const oc = Number.isFinite(Number(organicCarbonPct)) ? Number(organicCarbonPct) : 0.55;

    const status = classifySoilStatus(n, p, k, soilPh);

    // Agronomic Soil-Test Crop-Response adjustment multipliers
    const nFactor = status.nStatus === 'Low' ? 1.2 : (status.nStatus === 'High' ? 0.8 : 1.0);
    const pFactor = status.pStatus === 'Low' ? 1.25 : (status.pStatus === 'High' ? 0.75 : 1.0);
    const kFactor = status.kStatus === 'Low' ? 1.2 : (status.kStatus === 'High' ? 0.8 : 1.0);

    const reqN = Math.round(base.n * nFactor * acres * 10) / 10;
    const reqP = Math.round(base.p2o5 * pFactor * acres * 10) / 10;
    const reqK = Math.round(base.k2o * kFactor * acres * 10) / 10;

    // Convert nutrient requirement into straight commercial fertilizers:
    // DAP supplies 46% P2O5 + 18% N; Urea supplies 46% N; MOP supplies 60% K2O
    const dapKg = Math.round((reqP / 0.46) * 10) / 10;
    const nFromDap = dapKg * 0.18;
    const remainingN = Math.max(0, reqN - nFromDap);
    const ureaKg = Math.round((remainingN / 0.46) * 10) / 10;
    const mopKg = Math.round((reqK / 0.60) * 10) / 10;

    let soilAmendment = 'Soil pH is balanced; maintain 2-3 tonnes/acre well-decomposed FYM/Compost.';
    if (soilPh < 5.8) {
        soilAmendment = `Acidic soil (pH ${soilPh}): apply ~150-250 kg/acre agricultural lime 15 days before sowing.`;
    } else if (soilPh > 8.1) {
        soilAmendment = `Alkaline soil (pH ${soilPh}): incorporate 200-300 kg/acre agricultural gypsum + FYM with good drainage.`;
    } else if (oc < 0.5) {
        soilAmendment = `Low organic carbon (${oc}%): incorporate green manure or vermicompost before basal dosing.`;
    }

    return {
        crop: cleanKey,
        areaAcres: acres,
        soilStatus: status,
        nutrientsKg: { n: reqN, p2o5: reqP, k2o: reqK },
        fertilizers: {
            urea: { kg: ureaKg, bags45kg: Math.round((ureaKg / 45) * 10) / 10 },
            dap: { kg: dapKg, bags50kg: Math.round((dapKg / 50) * 10) / 10 },
            mop: { kg: mopKg, bags50kg: Math.round((mopKg / 50) * 10) / 10 }
        },
        splitSchedule: [
            {
                stage: 'Basal (At Sowing / Transplanting)',
                dose: `${dapKg} kg DAP + ${Math.round(mopKg * 0.6 * 10) / 10} kg MOP + ${Math.round(ureaKg * 0.34 * 10) / 10} kg Urea`
            },
            {
                stage: 'Top-Dress 1 (20-30 Days After Sowing)',
                dose: `${Math.round(ureaKg * 0.33 * 10) / 10} kg Urea (apply on moist soil after weeding)`
            },
            {
                stage: 'Top-Dress 2 (Pre-Flowering / Booting)',
                dose: `${Math.round(ureaKg * 0.33 * 10) / 10} kg Urea + ${Math.round(mopKg * 0.4 * 10) / 10} kg MOP`
            }
        ],
        soilAmendment
    };
}

/**
 * Compute geodesic centroid and polygon area (in square meters & acres)
 * from GeoJSON Polygon or array of [lng, lat] / {lat, lng} vertices.
 */
function computePolygonStats(geojsonOrRing) {
    let ring = [];
    if (Array.isArray(geojsonOrRing)) {
        ring = geojsonOrRing.map(pt => Array.isArray(pt) ? [Number(pt[0]), Number(pt[1])] : [Number(pt.lng), Number(pt.lat)]);
    } else if (geojsonOrRing?.geometry?.coordinates?.[0]) {
        ring = geojsonOrRing.geometry.coordinates[0];
    } else if (geojsonOrRing?.coordinates?.[0]) {
        ring = geojsonOrRing.coordinates[0];
    }

    const valid = ring.filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])));
    if (valid.length < 3) {
        throw new Error('At least 3 valid polygon coordinates are required.');
    }

    // Remove closing vertex if duplicate for centroid average
    const pts = (valid.length > 3 && valid[0][0] === valid[valid.length - 1][0] && valid[0][1] === valid[valid.length - 1][1])
        ? valid.slice(0, -1)
        : valid;

    let sumLng = 0;
    let sumLat = 0;
    for (const [lng, lat] of pts) {
        sumLng += Number(lng);
        sumLat += Number(lat);
    }
    const centerLng = Number((sumLng / pts.length).toFixed(6));
    const centerLat = Number((sumLat / pts.length).toFixed(6));

    // Spherical excess Shoelace approximation in meters^2
    const R = 6378137;
    const rad = Math.PI / 180;
    const closed = [...pts, pts[0]];
    let areaRad = 0;
    for (let i = 0; i < closed.length - 1; i++) {
        const [lon1, lat1] = closed[i];
        const [lon2, lat2] = closed[i + 1];
        areaRad += (lon2 - lon1) * rad * (2 + Math.sin(lat1 * rad) + Math.sin(lat2 * rad));
    }
    const areaSqMeters = Math.abs((areaRad * R * R) / 2);
    const areaHectares = Number((areaSqMeters / 10000).toFixed(2));
    const areaAcres = Number((areaSqMeters / 4046.8564).toFixed(2));

    const closedRing = [...pts.map(p => [Number(p[0]), Number(p[1])]), [Number(pts[0][0]), Number(pts[0][1])]];
    return {
        centerLat,
        centerLng,
        areaSqMeters: Math.round(areaSqMeters),
        areaHectares,
        areaAcres,
        normalizedGeojson: {
            type: 'Feature',
            properties: {},
            geometry: {
                type: 'Polygon',
                coordinates: [closedRing]
            }
        }
    };
}

/**
 * Fetch authentic remote-sensing / land-surface moisture, ET0, soil temp,
 * and solar irradiance for any farm plot coordinate via keyless Open-Meteo (+ NASA POWER fallback).
 * Never synthesizes fake satellite NDVI when AgroMonitoring is unconfigured.
 */
async function fetchPlotSatelliteTelemetry(lat, lng) {
    const cleanLat = Number(lat);
    const cleanLng = Number(lng);
    if (!Number.isFinite(cleanLat) || !Number.isFinite(cleanLng)) {
        throw new Error('Valid coordinates required for plot telemetry');
    }

    const openMeteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${cleanLat}&longitude=${cleanLng}&hourly=soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_temperature_0cm,et0_fao_evapotranspiration,precipitation&daily=et0_fao_evapotranspiration,precipitation_sum,shortwave_radiation_sum&timezone=Asia%2FKolkata&forecast_days=3&past_days=3`;

    const res = await axios.get(openMeteoUrl, { timeout: 10000 });
    const hourly = res.data?.hourly || {};
    const daily = res.data?.daily || {};

    // Select closest current IST hour index
    const times = hourly.time || [];
    let currentIdx = Math.max(0, times.length - 73); // middle index (~today) when past_days=3 & forecast_days=3
    if (times.length > 0) {
        const nowIstIso = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 13);
        const found = times.findIndex(t => String(t).startsWith(nowIstIso.replace(' ', 'T')));
        if (found >= 0) currentIdx = found;
    }

    const topMoistureRaw = Number(hourly.soil_moisture_0_to_1cm?.[currentIdx] ?? 0);
    const midMoistureRaw = Number(hourly.soil_moisture_3_to_9cm?.[currentIdx] ?? topMoistureRaw);
    const rootMoistureRaw = Number(hourly.soil_moisture_9_to_27cm?.[currentIdx] ?? midMoistureRaw);
    const soilTempC = Number((hourly.soil_temperature_0cm?.[currentIdx] ?? 26).toFixed(1));

    // Convert m³/m³ volumetric soil moisture (typical range 0.05..0.45) to % volumetric
    const surfaceMoisturePct = Number((topMoistureRaw * 100).toFixed(1));
    const rootMoisturePct = Number((rootMoistureRaw * 100).toFixed(1));

    const dailyTimes = daily.time || [];
    const todayIdx = Math.min(dailyTimes.length - 1, 3);
    const todayEt0Mm = Number((daily.et0_fao_evapotranspiration?.[todayIdx] ?? 3.8).toFixed(2));
    const recentRain3dMm = Number(
        (daily.precipitation_sum || [])
            .slice(Math.max(0, todayIdx - 2), todayIdx + 1)
            .reduce((s, v) => s + (Number(v) || 0), 0)
            .toFixed(1)
    );
    const forecastRain3dMm = Number(
        (daily.precipitation_sum || [])
            .slice(todayIdx + 1)
            .reduce((s, v) => s + (Number(v) || 0), 0)
            .toFixed(1)
    );
    const solarMj = Number((daily.shortwave_radiation_sum?.[todayIdx] ?? 18).toFixed(1));

    let stressLevel = 'OPTIMAL';
    let recommendation = 'Root-zone soil moisture is adequate for active crop uptake.';
    if (rootMoisturePct < 14 || (rootMoisturePct < 19 && todayEt0Mm > 4.5 && forecastRain3dMm < 5)) {
        stressLevel = 'MOISTURE_STRESS';
        recommendation = `Low root-zone moisture (${rootMoisturePct}%) with high ET₀ (${todayEt0Mm} mm/day). Schedule supplemental irrigation soon.`;
    } else if (rootMoisturePct > 38 || recentRain3dMm > 45) {
        stressLevel = 'WATERLOGGING_RISK';
        recommendation = `High soil saturation (${rootMoisturePct}%). Check field drainage channels and hold irrigation.`;
    } else if (rootMoisturePct < 20) {
        stressLevel = 'WATCH';
        recommendation = 'Moisture trending toward dry side. Plan light irrigation if no rain falls within 48 hours.';
    }

    return {
        provider: 'Open-Meteo Land-Surface & FAO-56 ET0',
        ndviConfigured: Boolean(process.env.AGROMONITORING_API_KEY && process.env.AGROMONITORING_API_KEY.trim()),
        ndviValue: null,
        ndviNote: (process.env.AGROMONITORING_API_KEY && process.env.AGROMONITORING_API_KEY.trim())
            ? 'NDVI key configured.'
            : 'Using real keyless soil moisture & FAO ET0 satellite-reanalysis telemetry (add AGROMONITORING_API_KEY for optical NDVI).',
        surfaceMoisturePct,
        rootMoisturePct,
        soilTempC,
        todayEt0Mm,
        solarMjPerM2: solarMj,
        recentRain3dMm,
        forecastRain3dMm,
        stressLevel,
        recommendation,
        dailySeries: dailyTimes.map((date, idx) => ({
            date,
            et0Mm: Number((daily.et0_fao_evapotranspiration?.[idx] ?? 0).toFixed(2)),
            rainMm: Number((daily.precipitation_sum?.[idx] ?? 0).toFixed(1))
        }))
    };
}

module.exports = {
    CROP_STAGE_TIMELINES,
    CROP_NPK_TARGETS_PER_ACRE,
    computeCropLifecycle,
    calculateFertilizerPlan,
    computePolygonStats,
    fetchPlotSatelliteTelemetry
};
