/**
 * backend/services/agronomicRules.js
 * 
 * Deterministic Agronomic Rule Engine for Daily Agricultural Status.
 * Computes structured agronomic risk indicators and actions from measured weather telemetry.
 * NO AI is used for facts or calculations.
 */

// -------------------------------------------------------------
// Documented Thresholds
// -------------------------------------------------------------
// Rain:
//   None:      < 1 mm
//   Light:     1 - 2.5 mm / event or < 10 mm / 24h
//   Moderate:  2.5 - 7.5 mm/h or 10 - 25 mm / 24h
//   Heavy:     >= 7.5 mm/h or >= 50 mm / 24h
//
// Heat:
//   Caution:   Day max >= 35°C
//   Severe:    Day max >= 40°C
//   Cold:      Min <= 10°C (Caution), Min <= 8°C (Severe) in Winter
//
// Humidity & Disease:
//   High:      Humidity >= 80% for >= 6 hours with temp 20 - 30°C
//   Moderate:  Average Humidity 70 - 80%
//   Low:       Average Humidity < 60%
//
// Wind:
//   Spraying:  Unsafe if >= 15 km/h (drift hazard)
//   Damage:    Crop damage/lodging risk if >= 40 km/h
//
// Irrigation:
//   Skip:      If >= 10 mm rain expected within 24h
//   Urgent:    If max temp >= 35°C and rain < 2 mm (irrigate before 8 AM)
// -------------------------------------------------------------

function getSeason(month) {
    if (month >= 6 && month <= 10) return 'Kharif'; // June - October
    if (month >= 11 || month <= 2) return 'Rabi';   // November - February
    return 'Zaid';                                  // March - May (Summer)
}

function parseDateUtc(timeInput, dt) {
    if (typeof dt === 'number' && dt > 0) return new Date(dt * 1000);
    if (!timeInput) return new Date();
    if (typeof timeInput === 'number') return new Date(timeInput > 1e11 ? timeInput : timeInput * 1000);
    if (typeof timeInput === 'string') {
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timeInput)) {
            return new Date(timeInput.replace(' ', 'T') + 'Z');
        }
        return new Date(timeInput);
    }
    if (timeInput instanceof Date) return timeInput;
    return new Date();
}

function getKolkataHourAndDay(timeInput, dt) {
    const d = parseDateUtc(timeInput, dt);
    if (isNaN(d.getTime())) return { hour: -1, dayStr: 'Today', dateObj: d };

    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        hour: 'numeric',
        hour12: false
    }).formatToParts(d);

    const hr = parseInt(parts.find(p => p.type === 'hour')?.value, 10);
    const day = parts.find(p => p.type === 'weekday')?.value || 'Today';
    return { hour: hr, dayStr: day, dateObj: d };
}

function formatTimeWindow(startTime, endTime) {
    if (!startTime) return 'Next 24h';
    const s = new Date(startTime);
    const dayStr = s.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' });
    const sHour = s.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: true });
    if (!endTime) return `${dayStr} ${sHour}`;
    const e = new Date(endTime);
    const eHour = e.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: true });
    return `${dayStr} ${sHour} - ${eHour}`;
}

function calculateCropStage(cropName, sowingDate) {
    if (!cropName) return { stage: 'general', daysSinceSowing: null };
    if (!sowingDate) return { stage: 'vegetative', daysSinceSowing: null };

    const sow = new Date(sowingDate);
    const now = new Date();
    const days = Math.max(0, Math.floor((now - sow) / (1000 * 60 * 60 * 24)));

    let stage = 'vegetative';
    if (days < 20) stage = 'sowing_germination';
    else if (days < 50) stage = 'vegetative';
    else if (days < 80) stage = 'flowering_reproductive';
    else if (days < 115) stage = 'grain_filling_tuber';
    else stage = 'harvest_maturity';

    return { stage, daysSinceSowing: days };
}

function evaluateAgronomicRules(current, hourly48h = [], farmerContext = {}) {
    const curTemp = Math.round(Number(current.temp || 0));
    const curHum = Math.round(Number(current.humidity || 0));
    const curWindKmH = Math.round(Number(current.windSpeedKmH ?? ((current.windSpeed || 0) * 3.6)));
    const curWeatherMain = String(current.weatherMain || '').toLowerCase();

    const nowMonth = new Date().getMonth() + 1;
    const season = getSeason(nowMonth);

    // ITEM 4: Use farmer's saved crop ONLY; if none, text must be general
    const rawCrop = farmerContext.crop || farmerContext.primaryCrop || '';
    const hasSavedCrop = !!(rawCrop && String(rawCrop).trim());
    const cropName = hasSavedCrop ? String(rawCrop).trim() : '';
    const cropInfo = calculateCropStage(cropName, farmerContext.sowingDate);

    // Split forecast into 0-24h and 24-48h windows
    const nowTs = Date.now();
    const h24Blocks = [];
    const h48Blocks = [];

    hourly48h.forEach(b => {
        const bTs = new Date(b.time || b.dt_txt || (b.dt * 1000)).getTime();
        const diffHours = (bTs - nowTs) / (1000 * 60 * 60);
        if (diffHours >= -1 && diffHours <= 24) {
            h24Blocks.push(b);
        } else if (diffHours > 24 && diffHours <= 48) {
            h48Blocks.push(b);
        }
    });

    function aggregateRain(blocks) {
        let totalMm = 0;
        let maxProb = 0;
        let peakRainBlock = null;
        let maxHourlyMm = 0;

        blocks.forEach(b => {
            const r = Number(b.rainMm || b.rain?.['3h'] || b.rain?.['1h'] || 0);
            const prob = Number(b.popPercent || (b.pop ? b.pop * 100 : 0) || 0);
            totalMm += r;
            if (prob > maxProb) maxProb = Math.round(prob);
            if (r > maxHourlyMm) {
                maxHourlyMm = r;
                peakRainBlock = b;
            }
        });

        totalMm = parseFloat(totalMm.toFixed(1));

        let category = 'NONE';
        if (totalMm >= 50 || maxHourlyMm >= 7.5) {
            category = 'HEAVY';
        } else if (totalMm >= 10 || maxHourlyMm >= 2.5) {
            category = 'MODERATE';
        } else if (totalMm >= 1.0) {
            category = 'LIGHT';
        }

        const timeWindow = peakRainBlock ? formatTimeWindow(peakRainBlock.time || peakRainBlock.dt_txt) : 'Next 24h';
        return { totalMm, maxProb, category, maxHourlyMm, timeWindow };
    }

    const rain24h = aggregateRain(h24Blocks);
    const rain48h = aggregateRain(h48Blocks);

    const isRainingNow = curWeatherMain.includes('rain') || curWeatherMain.includes('drizzle') || curWeatherMain.includes('thunderstorm');
    if (isRainingNow && rain24h.category === 'NONE') {
        rain24h.category = 'LIGHT';
    }

    // 1. Rain Assessment
    let rainRiskLevel = 'LOW';
    if (rain24h.category === 'HEAVY' || (isRainingNow && rain24h.totalMm >= 20)) {
        rainRiskLevel = 'HIGH';
    } else if (rain24h.category === 'MODERATE' || isRainingNow || rain24h.totalMm >= 5) {
        rainRiskLevel = 'MODERATE';
    } else if (rain24h.category === 'LIGHT' || rain48h.category === 'MODERATE' || rain48h.category === 'HEAVY') {
        rainRiskLevel = 'MODERATE';
    }

    // 2. Heat Assessment (Consistent thresholds: 35 Caution, 40 Severe)
    const allTemps24h = h24Blocks.map(b => Number(b.temp || b.main?.temp || curTemp)).filter(n => !isNaN(n));
    const dayMaxTemp = allTemps24h.length > 0 ? Math.max(...allTemps24h, curTemp) : curTemp;
    const dayMinTemp = allTemps24h.length > 0 ? Math.min(...allTemps24h, curTemp) : curTemp;

    let heatLevel = 'NORMAL';
    if (dayMaxTemp >= 40 || curTemp >= 40) {
        heatLevel = 'SEVERE';
    } else if (dayMaxTemp >= 35 || curTemp >= 35) {
        heatLevel = 'CAUTION';
    }

    let coldStress = 'NONE';
    if (dayMinTemp <= 8) {
        coldStress = 'SEVERE';
    } else if (dayMinTemp <= 12 && season === 'Rabi') {
        coldStress = 'CAUTION';
    }

    // 3. Humidity & Disease Spore Risk
    let highHumHours = 0;
    let sumHum = curHum;
    let countHum = 1;

    h24Blocks.forEach(b => {
        const h = Number(b.humidity || b.main?.humidity || 0);
        const t = Number(b.temp || b.main?.temp || 25);
        sumHum += h;
        countHum++;
        if (h >= 80 && t >= 20 && t <= 30) {
            const interval = b.intervalHours || 1;
            highHumHours += interval;
        }
    });

    avgHumidity = Math.round(sumHum / countHum);

    let diseaseLevel = 'LOW';
    if (highHumHours >= 6 || (curHum >= 85 && rain24h.totalMm >= 10)) {
        diseaseLevel = 'HIGH';
    } else if (avgHumidity >= 70 || curHum >= 75) {
        diseaseLevel = 'MODERATE';
    }

    // Crop-specific disease identification (ONLY if farmer has saved crop)
    let specificDisease = null;
    if (hasSavedCrop) {
        const cLower = cropName.toLowerCase();
        if (cLower.includes('wheat')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Yellow/Brown Rust' : 'Powdery Mildew';
        } else if (cLower.includes('paddy') || cLower.includes('rice')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Blast & Sheath Blight' : 'Bacterial Leaf Blight';
        } else if (cLower.includes('tomato')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Late Blight & Leaf Spot' : 'Early Blight';
        } else if (cLower.includes('potato')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Late Blight & Tuber Rot' : 'Early Blight';
        } else if (cLower.includes('onion')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Purple Blotch' : 'Stemphylium Blight';
        } else if (cLower.includes('chilli') || cLower.includes('chili')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Anthracnose & Fruit Rot' : 'Powdery Mildew';
        } else if (cLower.includes('cotton')) {
            specificDisease = diseaseLevel === 'HIGH' ? 'Bacterial Blight & Grey Mildew' : 'Foliar Spot';
        }
    }

    // 4. Wind Assessment
    const allWinds48h = hourly48h.map(b => Number(b.windSpeedKmH || (b.wind?.speed ? b.wind.speed * 3.6 : curWindKmH))).filter(n => !isNaN(n));
    const maxWindKmH = allWinds48h.length > 0 ? Math.max(...allWinds48h, curWindKmH) : curWindKmH;

    const windDamageRisk = maxWindKmH >= 40 || curWindKmH >= 40;
    const sprayingAllowedByWind = curWindKmH < 15;

    // 5. Irrigation Need (Always states reason with a number)
    let irrigationNeeded = true;
    let irrigationReason = '';

    if (rain24h.totalMm >= 10 || isRainingNow) {
        irrigationNeeded = false;
        irrigationReason = `Skip irrigation: ${rain24h.totalMm} mm rainfall anticipated within 24 hours.`;
    } else if (rain48h.totalMm >= 15) {
        irrigationNeeded = false;
        irrigationReason = `Hold scheduled irrigation: Heavy rainfall (${rain48h.totalMm} mm) due in 24-48h.`;
    } else if (heatLevel === 'SEVERE' || heatLevel === 'CAUTION') {
        irrigationNeeded = true;
        irrigationReason = `Urgent early irrigation required: Day temperature peaking at ${dayMaxTemp}°C. Apply before 8:00 AM.`;
    } else {
        irrigationNeeded = true;
        irrigationReason = `Standard protective irrigation: 0 mm rainfall in 24h, high of ${dayMaxTemp}°C; maintain soil moisture.`;
    }

    // 6. Spray Window Search (Strict: 6-10 AM and 4-6 PM IST, wind < 15, rain 0 mm)
    const isExtremeHeat = dayMaxTemp > 38 || curTemp > 38;
    const safeSlots = [];
    const isImminentDanger = rainRiskLevel === 'HIGH' || windDamageRisk || isRainingNow || curWindKmH >= 15;

    if (!isImminentDanger) {
        hourly48h.slice(0, 24).forEach(b => {
            const { hour: hr, dayStr } = getKolkataHourAndDay(b.time || b.dt_txt, b.dt);
            const w = Number(b.windSpeedKmH ?? ((b.wind?.speed ? b.wind.speed * 3.6 : curWindKmH)));
            const r = Number(b.rainMm || b.rain?.['3h'] || b.rain?.['1h'] || 0);
            const p = Number(b.popPercent || (b.pop ? b.pop * 100 : 0) || 0);
            const bWeather = String(b.weatherMain || b.weather?.[0]?.main || '').toLowerCase();
            const isRain = r > 0.1 || p >= 30 || bWeather.includes('rain') || bWeather.includes('drizzle') || bWeather.includes('thunderstorm');

            // In heat > 38°C, only early morning (6-10 AM) is viable; evening 4-6 PM is unsuitable due to residual heat
            const isSafeHour = isExtremeHeat ? (hr >= 6 && hr < 10) : ((hr >= 6 && hr < 10) || (hr >= 16 && hr < 18));
            const isWindSafe = w < 15;
            const isDry = !isRain;

            if (isSafeHour && isWindSafe && isDry) {
                safeSlots.push({
                    time: b.time || b.dt_txt,
                    hour: hr,
                    dayStr: dayStr,
                    windSpeedKmH: w,
                    windowLabel: hr < 12 ? (isExtremeHeat ? '6:00 AM - 8:00 AM' : '6:00 AM - 10:00 AM') : '4:00 PM - 6:00 PM'
                });
            }
        });
    }

    let hasSafeWindow = false;
    let sprayingSummary = '';
    let noWindowReason = 'outside safe hours (6-10 AM / 4-6 PM)';
    let reasonCode = 'outside_hours';

    if (safeSlots.length > 0 && !isImminentDanger) {
        hasSafeWindow = true;
        const first = safeSlots[0];
        if (isExtremeHeat) {
            sprayingSummary = `${first.dayStr} 6:00 AM - 8:00 AM (Early morning only; heat ${dayMaxTemp}°C)`;
        } else {
            sprayingSummary = `${first.dayStr} ${first.windowLabel} (Wind < 15 km/h, Dry)`;
        }
    } else {
        if (curWindKmH >= 15 || maxWindKmH >= 40) {
            const spd = curWindKmH >= 15 ? curWindKmH : maxWindKmH;
            noWindowReason = `high wind (${spd} km/h)`;
            reasonCode = 'high_wind';
        } else if (rainRiskLevel === 'HIGH' || rain24h.totalMm >= 10) {
            noWindowReason = `heavy rain (${rain24h.totalMm} mm)`;
            reasonCode = 'heavy_rain';
        } else if (isRainingNow) {
            noWindowReason = 'rainfall active';
            reasonCode = 'active_rain';
        } else if (rain24h.maxProb >= 50) {
            noWindowReason = `rain expected (${rain24h.maxProb}% prob)`;
            reasonCode = 'rain_expected';
        } else if (isExtremeHeat) {
            noWindowReason = `extreme heat (${dayMaxTemp}°C)`;
            reasonCode = 'extreme_heat';
        }
        sprayingSummary = `No safe window: ${noWindowReason}`;
    }

    // 7. Overall Severity Assessment (ITEM 2: Wind alone must NOT set Crop Risk to HIGH)
    let weatherSeverity = rainRiskLevel;
    if (windDamageRisk || heatLevel === 'SEVERE' || coldStress === 'SEVERE') {
        weatherSeverity = 'HIGH';
    } else if (heatLevel === 'CAUTION' || maxWindKmH >= 25) {
        weatherSeverity = weatherSeverity === 'HIGH' ? 'HIGH' : 'MODERATE';
    }

    // Wind does NOT set Crop Risk to HIGH; Crop Risk depends on diseaseLevel and heatLevel === 'SEVERE'
    let cropSeverity = diseaseLevel;
    if (heatLevel === 'SEVERE') {
        cropSeverity = 'HIGH';
    }

    let overallSeverity = 'LOW';
    if (weatherSeverity === 'HIGH' || cropSeverity === 'HIGH') {
        overallSeverity = 'HIGH';
    } else if (weatherSeverity === 'MODERATE' || cropSeverity === 'MODERATE') {
        overallSeverity = 'MODERATE';
    }

    return {
        season,
        telemetry: {
            curTemp,
            dayMaxTemp,
            dayMinTemp,
            curHum,
            curWindKmH,
            avgHumidity,
            highHumHours
        },
        crop: {
            name: hasSavedCrop ? cropName : 'General Crops',
            hasSavedCrop,
            stage: cropInfo.stage,
            daysSinceSowing: cropInfo.daysSinceSowing,
            specificDisease
        },
        rain: {
            isRainingNow,
            next24h: rain24h,
            next48h: rain48h,
            riskLevel: rainRiskLevel
        },
        heat: {
            dayMaxTemp,
            dayMinTemp,
            heatLevel,
            coldStress
        },
        humidity_disease: {
            avgHumidity,
            highHumHours,
            diseaseLevel,
            specificDisease
        },
        wind: {
            currentKmH: curWindKmH,
            max48hKmH: maxWindKmH,
            sprayingAllowed: sprayingAllowedByWind,
            damageRisk: windDamageRisk
        },
        irrigation: {
            needed: irrigationNeeded,
            reason: irrigationReason
        },
        spraying_window: {
            hasWindow: hasSafeWindow,
            safe: hasSafeWindow,
            isExtremeHeat,
            summary: sprayingSummary,
            noWindowReason: hasSafeWindow ? null : noWindowReason,
            reasonCode: hasSafeWindow ? null : reasonCode,
            windowText: sprayingSummary,
            safeSlotsCount: safeSlots.length
        },
        severity: {
            overall: overallSeverity,
            cropRisk: cropSeverity,
            weatherRisk: weatherSeverity,
            recAction: overallSeverity === 'HIGH' ? 'URGENT' : (overallSeverity === 'MODERATE' ? 'CAUTION' : 'RECOMMENDED')
        }
    };
}

module.exports = {
    evaluateAgronomicRules,
    getSeason,
    calculateCropStage
};
