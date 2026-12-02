(function (window) {
    'use strict';

    const LANG_LOCALE_MAP = {
        en: 'en-IN',
        te: 'te-IN',
        kn: 'kn-IN',
        hi: 'hi-IN',
        ta: 'ta-IN',
        ml: 'ml-IN'
    };

    const state = {
        token: 0,
        activeButton: null,
        idleHtml: '',
        onStateChange: null,
        audio: null,
        objectUrl: null,
        abortController: null,
        speaking: false
    };

    function getApiBase() {
        return (typeof window.API_BASE_URL === 'string' && window.API_BASE_URL)
            ? window.API_BASE_URL.replace(/\/+$/, '')
            : '/api';
    }

    function normalizeClientSpeechText(rawText) {
        const cleaned = String(rawText || '')
            .replace(/[`*_~#>]/g, ' ')
            .replace(/[•|]/g, ', ')
            .replace(/\s+/g, ' ')
            .trim();
        if (cleaned.length <= 900) return cleaned;
        const slice = cleaned.slice(0, 900);
        const lastStop = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('।'), slice.lastIndexOf(','));
        return (lastStop > 450 ? slice.slice(0, lastStop + 1) : slice).trim();
    }

    function scoreVoice(voice, targetLang) {
        if (!voice || !voice.lang) return -1;
        const vLang = voice.lang.toLowerCase();
        const name = (voice.name || '').toLowerCase();
        const base = targetLang.toLowerCase();
        let score = 0;

        if (vLang === `${base}-in`) score += 50;
        else if (vLang.startsWith(`${base}-`) || vLang === base) score += 35;
        else return -1;

        if (/(natural|neural|online)/i.test(name)) score += 40;
        else if (/google/i.test(name)) score += 25;
        else if (/microsoft/i.test(name)) score += 10;

        if (voice.localService === false) score += 8;
        return score;
    }

    function pickBestBrowserVoice(lang) {
        if (!('speechSynthesis' in window) || typeof window.speechSynthesis.getVoices !== 'function') {
            return null;
        }
        const voices = window.speechSynthesis.getVoices() || [];
        let best = null;
        let bestScore = -1;
        for (const v of voices) {
            const s = scoreVoice(v, lang);
            if (s > bestScore) {
                bestScore = s;
                best = v;
            }
        }
        if (best || lang === 'en') return best;
        for (const v of voices) {
            const s = scoreVoice(v, 'en');
            if (s > bestScore) {
                bestScore = s;
                best = v;
            }
        }
        return best;
    }

    function splitIntoNaturalChunks(text) {
        const raw = text.match(/[^.!?\u0964]+[.!?\u0964]?/g) || [text];
        const chunks = [];
        let current = '';
        for (const piece of raw) {
            const trimmed = piece.trim();
            if (!trimmed) continue;
            if ((current + ' ' + trimmed).trim().length <= 180) {
                current = (current + ' ' + trimmed).trim();
            } else {
                if (current) chunks.push(current);
                current = trimmed;
            }
        }
        if (current) chunks.push(current);
        return chunks.length ? chunks : [text];
    }

    function cleanupAudioResources() {
        if (state.abortController) {
            try { state.abortController.abort(); } catch (_) {}
            state.abortController = null;
        }
        if (state.audio) {
            try {
                state.audio.onended = null;
                state.audio.onerror = null;
                state.audio.pause();
                state.audio.removeAttribute('src');
                state.audio.load();
            } catch (_) {}
            state.audio = null;
        }
        if (state.objectUrl) {
            try { URL.revokeObjectURL(state.objectUrl); } catch (_) {}
            state.objectUrl = null;
        }
        if ('speechSynthesis' in window) {
            try { window.speechSynthesis.cancel(); } catch (_) {}
        }
    }

    function restoreActiveButton(mode, customStopHtml) {
        if (state.activeButton) {
            if (mode === 'idle') {
                state.activeButton.classList.remove('active-speaking');
                if (state.idleHtml) state.activeButton.innerHTML = state.idleHtml;
            } else if (mode === 'loading') {
                state.activeButton.classList.add('active-speaking');
                state.activeButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
            } else if (mode === 'playing') {
                state.activeButton.classList.add('active-speaking');
                state.activeButton.innerHTML = customStopHtml || '<i class="fas fa-stop"></i> Stop';
            }
        }
        if (typeof state.onStateChange === 'function') {
            try { state.onStateChange(mode); } catch (_) {}
        }
    }

    function stop() {
        state.token += 1;
        state.speaking = false;
        cleanupAudioResources();
        restoreActiveButton('idle');
        state.activeButton = null;
        state.idleHtml = '';
        state.onStateChange = null;
    }

    function speakWithWebSpeechFallback(text, lang, token, stopHtml) {
        if (token !== state.token) return false;
        if (!('speechSynthesis' in window)) {
            stop();
            return false;
        }

        const safeLang = LANG_LOCALE_MAP[lang] ? lang : 'en';
        const voice = pickBestBrowserVoice(safeLang);
        const chunks = splitIntoNaturalChunks(text);
        let idx = 0;

        restoreActiveButton('playing', stopHtml);

        const speakNext = () => {
            if (token !== state.token) return;
            if (idx >= chunks.length) {
                if (token === state.token) stop();
                return;
            }
            const utter = new SpeechSynthesisUtterance(chunks[idx]);
            if (voice && typeof SpeechSynthesisVoice !== 'undefined' && voice instanceof SpeechSynthesisVoice) {
                try { utter.voice = voice; } catch (_) {}
            }
            utter.lang = (voice && voice.lang) ? voice.lang : (LANG_LOCALE_MAP[safeLang] || 'en-IN');
            utter.rate = 0.94;
            utter.pitch = 1.02;
            utter.onend = () => {
                idx += 1;
                speakNext();
            };
            utter.onerror = () => {
                if (token === state.token) stop();
            };
            window.speechSynthesis.speak(utter);
        };

        window.speechSynthesis.cancel();
        setTimeout(speakNext, 40);
        return true;
    }

    async function speak(options) {
        const opts = options || {};
        const cleanText = normalizeClientSpeechText(opts.text);
        if (!cleanText) return;

        const buttonEl = opts.buttonEl || null;
        const wasSameButton = Boolean(state.speaking && buttonEl && state.activeButton === buttonEl);
        const wasAnyActiveWithoutBtn = Boolean(state.speaking && !buttonEl && !state.activeButton);

        if (wasSameButton || wasAnyActiveWithoutBtn) {
            stop();
            return;
        }

        // Stop any other active playback cleanly before starting the new one
        if (state.speaking) {
            stop();
        }

        const token = ++state.token;
        const lang = LANG_LOCALE_MAP[opts.lang] ? opts.lang : 'en';
        const stopHtml = opts.stopHtml || '<i class="fas fa-stop"></i> Stop';

        state.speaking = true;
        state.activeButton = buttonEl;
        state.idleHtml = opts.idleHtml || (buttonEl ? buttonEl.innerHTML : '');
        state.onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;

        restoreActiveButton('loading', stopHtml);

        const controller = new AbortController();
        state.abortController = controller;
        const timeoutId = setTimeout(() => {
            try { controller.abort(); } catch (_) {}
        }, 8000);

        try {
            const response = await fetch(`${getApiBase()}/ai-advisory/tts`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'audio/mpeg'
                },
                body: JSON.stringify({
                    text: cleanText,
                    lang,
                    rate: typeof opts.rate === 'string' ? opts.rate : '-5%'
                }),
                signal: controller.signal
            });

            clearTimeout(timeoutId);
            if (token !== state.token) return;

            if (!response.ok) {
                throw new Error(`TTS HTTP ${response.status}`);
            }

            const blob = await response.blob();
            if (token !== state.token) return;
            if (!blob || blob.size < 128) {
                throw new Error('Empty TTS audio blob');
            }

            const objectUrl = URL.createObjectURL(blob);
            if (token !== state.token) {
                URL.revokeObjectURL(objectUrl);
                return;
            }

            const audio = new Audio(objectUrl);
            state.objectUrl = objectUrl;
            state.audio = audio;

            audio.onended = () => {
                if (token === state.token) stop();
            };
            audio.onerror = () => {
                if (token !== state.token) return;
                cleanupAudioResources();
                speakWithWebSpeechFallback(cleanText, lang, token, stopHtml);
            };

            restoreActiveButton('playing', stopHtml);
            await audio.play();
        } catch (err) {
            clearTimeout(timeoutId);
            if (token !== state.token) return;
            cleanupAudioResources();
            speakWithWebSpeechFallback(cleanText, lang, token, stopHtml);
        }
    }

    window.addEventListener('krishi:languageChanged', stop);
    window.addEventListener('pagehide', stop);

    window.KrishiVoice = {
        speak,
        stop,
        isSpeaking: function () {
            return state.speaking;
        }
    };
})(window);
