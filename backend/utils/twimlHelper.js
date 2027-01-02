/**
 * Shared message sanitization and XML safety helper
 * Ensures all alert messages are stripped of control characters, capped, and properly escaped.
 */

// Strips control characters (ASCII 0-31 except \t, \n, \r, and 127 DEL)
function sanitizeText(text, maxLength = 300) {
    if (!text && text !== 0) return '';
    return String(text)
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        .trim()
        .slice(0, maxLength);
}

// XML entity encoding strictly for safe TwiML execution
function escapeForXml(text) {
    if (!text && text !== 0) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

// Builds safe <Response><Say> XML string with sanitization and XML escaping
function buildSafeSayTwiml(message, maxLength = 300, voice = 'alice') {
    const clean = sanitizeText(message, maxLength);
    const escaped = escapeForXml(clean);
    return `<Response><Say voice="${voice}">${escaped}</Say></Response>`;
}

// Formats safe SMS body with prefix and length cap (default 160 for GSM-7 standard)
function buildSafeSmsBody(message, prefix = '', maxLength = 160) {
    const cleanPrefix = sanitizeText(prefix, maxLength);
    const spacer = cleanPrefix ? ' ' : '';
    const maxContentLen = Math.max(0, maxLength - cleanPrefix.length - spacer.length);
    const cleanContent = sanitizeText(message, maxContentLen);
    return `${cleanPrefix}${cleanContent ? spacer + cleanContent : ''}`.slice(0, maxLength);
}

module.exports = {
    sanitizeText,
    escapeForXml,
    buildSafeSayTwiml,
    buildSafeSmsBody
};
