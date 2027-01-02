const crypto = require('crypto');
const axios = require('axios');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { query } = require('../config/db');
const { buildSafeSayTwiml, buildSafeSmsBody, sanitizeText } = require('../utils/twimlHelper');
const { getBrandPrefix, resolveEffectiveLanguage } = require('./notificationTemplates');

const NEURAL_VOICE_MAP = {
    en: 'en-IN-NeerjaNeural',
    te: 'te-IN-ShrutiNeural',
    kn: 'kn-IN-SapnaNeural',
    hi: 'hi-IN-SwaraNeural',
    ta: 'ta-IN-PallaviNeural',
    ml: 'ml-IN-SobhanaNeural'
};

// Short-lived in-memory signed audio store (10 minute TTL) for IVR TwiML <Play>
const pendingVoiceClips = new Map();
const CLIP_TTL_MS = 10 * 60 * 1000;

function getHmacSecret() {
    return process.env.JWT_SECRET || 'krishi_vaani_dev_voice_fallback_secret';
}

function createSignedAudioToken(text, lang = 'en') {
    // Prune expired clips cleanly
    const now = Date.now();
    for (const [key, entry] of pendingVoiceClips.entries()) {
        if (entry.expiresAt <= now) pendingVoiceClips.delete(key);
    }

    const id = crypto.randomBytes(12).toString('hex');
    const exp = now + CLIP_TTL_MS;
    const payload = `${id}.${exp}`;
    const sig = crypto.createHmac('sha256', getHmacSecret()).update(payload).digest('hex').slice(0, 24);
    const token = `${payload}.${sig}`;

    pendingVoiceClips.set(id, {
        text: sanitizeText(text, 600),
        lang: NEURAL_VOICE_MAP[lang] ? lang : 'en',
        expiresAt: exp
    });

    return token;
}

function verifyAndTakeClipMeta(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [id, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;

    const expectedSig = crypto.createHmac('sha256', getHmacSecret()).update(`${id}.${expStr}`).digest('hex').slice(0, 24);
    if (sig !== expectedSig) return null;

    return pendingVoiceClips.get(id) || null;
}

async function synthesizeClipMp3(text, lang = 'en') {
    const voice = NEURAL_VOICE_MAP[lang] || NEURAL_VOICE_MAP.en;
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(sanitizeText(text, 600));
    const chunks = [];
    for await (const chunk of audioStream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

function formatIndianE164(phone) {
    const digits = String(phone || '').replace(/[^\d+]/g, '');
    if (!digits) return '';
    if (digits.startsWith('+')) return digits;
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return `+${digits}`;
}

function isTwilioConfigured() {
    return Boolean(
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_PHONE_NUMBER
    );
}

/**
 * Paid Twilio SMS and automated Voice (IVR) dispatch is DISABLED BY DEFAULT and fails closed.
 * It requires explicit opt-in ENABLE_TWILIO_DISPATCH === 'true', ALERTGUARD_DRY_RUN !== 'true',
 * and valid configured Twilio credentials.
 */
function isTwilioDispatchEnabled() {
    return process.env.ENABLE_TWILIO_DISPATCH === 'true'
        && process.env.ALERTGUARD_DRY_RUN !== 'true'
        && isTwilioConfigured();
}

async function getTodayPaidTelecomCount(farmerId) {
    try {
        const res = await query(
            `SELECT COUNT(*) AS cnt FROM weather_alerts_log
             WHERE farmer_id = $1 AND channel IN ('SMS', 'VOICE') AND status = 'SENT'
               AND created_at >= CURRENT_DATE`,
            [farmerId]
        );
        return parseInt(res.rows[0]?.cnt, 10) || 0;
    } catch (_) {
        return 0;
    }
}

/**
 * Dispatch SMS and/or Automated Voice Call (IVR) via Twilio for authorized alerts.
 * Strictly honors opt-in preferences, daily_paid_cap, fail-closed ENABLE_TWILIO_DISPATCH,
 * and ALERTGUARD_DRY_RUN. Never called as a fallback for Firebase push.
 * Note: WhatsApp delivery is intentionally omitted.
 */
async function dispatchSmsAndVoiceAlert(farmerId, {
    phone,
    crop = 'General',
    message,
    priority = 'MEDIUM',
    lang = 'en',
    smsEnabled = false,
    voiceEnabled = false,
    dailyCap = 2,
    forceSimulate = false
}) {
    const e164 = formatIndianE164(phone);
    const cleanMsg = sanitizeText(message, 320);
    if (!e164 || !cleanMsg) {
        return { skipped: true, reason: 'missing_phone_or_message' };
    }

    const twilioEnabled = isTwilioDispatchEnabled();
    const dryRun = forceSimulate || !twilioEnabled;
    const configured = isTwilioConfigured();
    const sentToday = await getTodayPaidTelecomCount(farmerId);
    const capLimit = Math.max(1, Math.min(10, Number(dailyCap) || 2));

    const results = {
        sms: { attempted: false, status: 'disabled' },
        voice: { attempted: false, status: 'disabled' },
        dryRun,
        twilioConfigured: configured,
        twilioEnabled,
        twilioDisabledByDefault: process.env.ENABLE_TWILIO_DISPATCH !== 'true',
        remainingDailyCap: Math.max(0, capLimit - sentToday)
    };

    if (sentToday >= capLimit) {
        return { ...results, capReached: true };
    }

    let usedQuota = 0;

    const cleanLang = resolveEffectiveLanguage(lang);
    const brandPrefix = getBrandPrefix(cleanLang);

    // 1. SMS Dispatch
    if (smsEnabled && (sentToday + usedQuota) < capLimit) {
        results.sms.attempted = true;
        const smsBody = buildSafeSmsBody(cleanMsg, `${brandPrefix}: `, 160);
        results.sms.preview = smsBody;

        if (dryRun || !configured) {
            results.sms.status = dryRun ? 'simulated_dry_run' : 'provider_not_configured';
            await query(
                `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                 VALUES ($1, $2, $3, $4, $5, 'SMS', $6)`,
                [farmerId, e164, crop, smsBody, priority, dryRun ? 'DRY_RUN' : 'QUEUED_NO_CREDS']
            ).catch(() => {});
            usedQuota++;
        } else {
            try {
                const sid = process.env.TWILIO_ACCOUNT_SID.trim();
                const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN.trim()}`).toString('base64');
                const form = new URLSearchParams({
                    To: e164,
                    From: process.env.TWILIO_PHONE_NUMBER.trim(),
                    Body: smsBody
                });
                const twRes = await axios.post(
                    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
                    form.toString(),
                    {
                        headers: {
                            Authorization: `Basic ${auth}`,
                            'Content-Type': 'application/x-www-form-urlencoded'
                        },
                        timeout: 8000
                    }
                );
                results.sms.status = 'sent';
                results.sms.sid = twRes.data?.sid || null;
                await query(
                    `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                     VALUES ($1, $2, $3, $4, $5, 'SMS', 'SENT')`,
                    [farmerId, e164, crop, smsBody, priority]
                ).catch(() => {});
                usedQuota++;
            } catch (err) {
                results.sms.status = 'failed';
                results.sms.error = err.response?.data?.message || err.message;
                await query(
                    `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                     VALUES ($1, $2, $3, $4, $5, 'SMS', 'FAILED')`,
                    [farmerId, e164, crop, `${smsBody} [ERR: ${results.sms.error}]`, priority]
                ).catch(() => {});
            }
        }
    }

    // 2. Automated Neural Voice Call (IVR) Dispatch
    if (voiceEnabled && (sentToday + usedQuota) < capLimit) {
        results.voice.attempted = true;
        const audioToken = createSignedAudioToken(cleanMsg, lang);
        const publicBase = String(process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
        const hasPublicHttps = /^https:\/\//i.test(publicBase) && !/localhost|127\.0\.0\.1/i.test(publicBase);
        const twiml = hasPublicHttps
            ? `<Response><Play>${publicBase}/api/notifications/voice-audio/${audioToken}.mp3</Play></Response>`
            : buildSafeSayTwiml(`${brandPrefix}: ${cleanMsg}`, 300);

        results.voice.audioToken = audioToken;
        results.voice.usesNeuralMp3Play = hasPublicHttps;

        if (dryRun || !configured) {
            results.voice.status = dryRun ? 'simulated_dry_run' : 'provider_not_configured';
            await query(
                `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                 VALUES ($1, $2, $3, $4, $5, 'VOICE', $6)`,
                [farmerId, e164, crop, cleanMsg, priority, dryRun ? 'DRY_RUN' : 'QUEUED_NO_CREDS']
            ).catch(() => {});
            usedQuota++;
        } else {
            try {
                const sid = process.env.TWILIO_ACCOUNT_SID.trim();
                const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN.trim()}`).toString('base64');
                const form = new URLSearchParams({
                    To: e164,
                    From: process.env.TWILIO_PHONE_NUMBER.trim(),
                    Twiml: twiml
                });
                const twRes = await axios.post(
                    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`,
                    form.toString(),
                    {
                        headers: {
                            Authorization: `Basic ${auth}`,
                            'Content-Type': 'application/x-www-form-urlencoded'
                        },
                        timeout: 8000
                    }
                );
                results.voice.status = 'initiated';
                results.voice.sid = twRes.data?.sid || null;
                await query(
                    `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                     VALUES ($1, $2, $3, $4, $5, 'VOICE', 'SENT')`,
                    [farmerId, e164, crop, cleanMsg, priority]
                ).catch(() => {});
            } catch (err) {
                results.voice.status = 'failed';
                results.voice.error = err.response?.data?.message || err.message;
                await query(
                    `INSERT INTO weather_alerts_log (farmer_id, phone, crop, message, priority, channel, status)
                     VALUES ($1, $2, $3, $4, $5, 'VOICE', 'FAILED')`,
                    [farmerId, e164, crop, `${cleanMsg} [ERR: ${results.voice.error}]`, priority]
                ).catch(() => {});
            }
        }
    }

    return results;
}

module.exports = {
    createSignedAudioToken,
    verifyAndTakeClipMeta,
    synthesizeClipMp3,
    isTwilioConfigured,
    isTwilioDispatchEnabled,
    dispatchSmsAndVoiceAlert
};
