/**
 * Krishi Vaani — Farmer-First Mandi Market Dashboard (Inside Price Trends)
 * Integrates all decision-support features directly into the existing Price Trends subsection:
 * 1. Crop Search and Location Filters
 * 2. Best Available Markets for Your Crop (Ranked comparison with highest modal price highlight)
 * 3. Mandi Price Comparison Visualization (Horizontal bar chart)
 * 4. Selected Market Details Panel (Desktop 2-column, mobile stacked)
 * 5. Historical Price Trends (Genuine 2-date and multi-date analysis)
 * 6. What This Means for You — Actionable Farmer Insights
 *
 * Strict Preservation:
 * - Market Prices page remains 100% untouched and opens by default
 * - No separate Mandi Dashboard tab/route is created
 * - Price Alerts and Data Updates remain unchanged
 */

(function () {
    const API_BASE = window.API_BASE_URL || '/api';

    // Active subtab defaults strictly to Market Prices
    let activeSubtab = 'prices';

    // Workspace state for Price Trends dashboard
    let trendsState = {
        commodity: 'Tomato',
        state: '',
        district: '',
        selectedMarket: null,
        marketsData: [],
        historyData: [],
        stateComparisonData: null,
        stateSortOrder: 'desc',
        showAllStates: false,
        showAllBars: false,
        hasAppliedInitialLocation: false,
        locationAutoApplied: false,
        autoFallbackNote: '',
        historyScopeLabel: 'All India',
        freshOnly: false,
        marketSort: 'price',
        calcQuantityQtl: 10,
        calcTransportPerKm: 15,
        calcRoundTrip: false,
        calcFeePct: 0,
        detailPanelTab: 'overview',
        barSearchQuery: '',
        pinnedCompareMarkets: [],
        farmerLocation: null,
        availableCommodities: [
            'Tomato', 'Potato', 'Onion', 'Banana', 'Green Chilli',
            'Brinjal', 'Bhindi(Ladies Finger)', 'Cabbage', 'Wheat', 'Paddy'
        ],
        availableStates: [],
        availableDistricts: []
    };

    let lastMandiAccountScope = null;

    function parseJwtPayloadSafe(rawToken) {
        try {
            if (!rawToken || typeof rawToken !== 'string') return null;
            const parts = rawToken.split('.');
            if (parts.length !== 3) return null;
            const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const json = decodeURIComponent(atob(b64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
            const payload = JSON.parse(json);
            if (!payload || typeof payload !== 'object') return null;
            if (typeof payload.exp === 'number' && (payload.exp * 1000) <= Date.now()) return null;
            return payload;
        } catch (_) {
            return null;
        }
    }

    function getMandiActiveFarmerId() {
        try {
            if (typeof window.getCurrentFarmerScopeId === 'function') {
                const sid = String(window.getCurrentFarmerScopeId() || '').trim();
                if (sid) return sid;
            }
            const rawToken = localStorage.getItem('token') || localStorage.getItem('farmer_token') || '';
            const jwtPayload = parseJwtPayloadSafe(rawToken);
            if (!jwtPayload) return '';
            const storedFarmer = JSON.parse(localStorage.getItem('farmer') || '{}');
            const profileId = String(storedFarmer?.id || storedFarmer?._id || '').trim();
            if (!profileId) return '';
            const tokenId = String(jwtPayload.id || jwtPayload.farmerId || jwtPayload.sub || '').trim();
            if (tokenId && tokenId !== profileId) return '';
            return profileId;
        } catch (_) {
            return '';
        }
    }

    function getMandiScopeKey() {
        return getMandiActiveFarmerId() || 'anon';
    }

    function getMandiGpsStorageKey(scopeKey) {
        return `kv_mandi_gps_loc_${scopeKey || 'anon'}`;
    }

    function getMandiFiltersStorageKey(scopeKey) {
        return `kv_mandi_filters_${scopeKey || 'anon'}`;
    }

    function purgeForeignMandiStorage(activeScopeKey) {
        const expectedGpsKey = getMandiGpsStorageKey(activeScopeKey);
        const expectedFilterKey = getMandiFiltersStorageKey(activeScopeKey);
        try {
            sessionStorage.removeItem('farmer_gps_loc');
            const keysToRemove = [];
            for (let i = 0; i < sessionStorage.length; i++) {
                const k = sessionStorage.key(i);
                if (!k) continue;
                if (k.startsWith('kv_mandi_gps_loc_') && k !== expectedGpsKey) keysToRemove.push(k);
                if (k.startsWith('kv_mandi_filters_') && k !== expectedFilterKey) keysToRemove.push(k);
            }
            keysToRemove.forEach((k) => sessionStorage.removeItem(k));
        } catch (_) {}
    }

    function saveMandiFilterPreferences() {
        try {
            const scopeKey = getMandiScopeKey();
            sessionStorage.setItem(getMandiFiltersStorageKey(scopeKey), JSON.stringify({
                ownerScope: scopeKey,
                commodity: trendsState.commodity || 'Tomato',
                state: trendsState.state || '',
                district: trendsState.district || '',
                marketSort: trendsState.marketSort === 'distance' ? 'distance' : 'price',
                freshOnly: Boolean(trendsState.freshOnly)
            }));
        } catch (_) {}
    }

    function restoreMandiFilterPreferences(scopeKey) {
        try {
            const raw = sessionStorage.getItem(getMandiFiltersStorageKey(scopeKey));
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || parsed.ownerScope !== scopeKey) {
                sessionStorage.removeItem(getMandiFiltersStorageKey(scopeKey));
                return;
            }
            if (typeof parsed.commodity === 'string' && parsed.commodity.trim()) trendsState.commodity = parsed.commodity.trim();
            if (typeof parsed.state === 'string') trendsState.state = parsed.state;
            if (typeof parsed.district === 'string') trendsState.district = parsed.district;
            trendsState.marketSort = parsed.marketSort === 'distance' ? 'distance' : 'price';
            trendsState.freshOnly = Boolean(parsed.freshOnly);
        } catch (_) {}
    }

    function syncMandiAccountScope() {
        const currentScope = getMandiScopeKey();
        if (lastMandiAccountScope !== null && lastMandiAccountScope !== currentScope) {
            trendsState.commodity = 'Tomato';
            trendsState.state = '';
            trendsState.district = '';
            trendsState.selectedMarket = null;
            trendsState.pinnedCompareMarkets = [];
            trendsState.farmerLocation = null;
            trendsState.hasAppliedInitialLocation = false;
            trendsState.locationAutoApplied = false;
            trendsState.autoFallbackNote = '';
            trendsState.freshOnly = false;
            trendsState.marketSort = 'price';
            trendsState.availableDistricts = [];
            if (typeof cropAlertsState === 'object' && cropAlertsState) {
                cropAlertsState.selectedCrops = [];
                cropAlertsState.liveRatesByCrop = {};
                cropAlertsState.alertHistory = [];
            }
            purgeForeignMandiStorage(currentScope);
            restoreMandiFilterPreferences(currentScope);
        } else if (lastMandiAccountScope === null) {
            purgeForeignMandiStorage(currentScope);
            restoreMandiFilterPreferences(currentScope);
        }
        lastMandiAccountScope = currentScope;
        return currentScope;
    }

    window.addEventListener('storage', (e) => {
        if (!e || ['token', 'farmer_token', 'farmer', 'kv_active_gps_farmer_id', 'admin_token'].includes(e.key)) {
            syncMandiAccountScope();
            syncAdminTabVisibility();
        }
    });

    const TRENDS_I18N = {
        en: {
            title: 'Price Trends',
            subtitle: 'Compare mandi prices, find suitable selling options for your crop, and explore verified historical movements.',
            commodity_label: 'Commodity Name',
            state_label: 'State',
            district_label: 'District',
            gps_btn: 'GPS',
            reset_btn: 'Reset',
            quick_crops: 'Quick Crops:',
            reported_arrival: 'Reported Arrival:',
            fresh_only: 'Fresh Only (<=14d)',
            sort_price: 'Highest Price',
            sort_nearest: 'Nearest First',
            state_comp_title: 'State-wise Price Comparison',
            state_comp_sub: "Compare the selected crop's modal prices across states. Click any bar to inspect its markets.",
            best_markets_for: 'Best Available Markets for',
            comp_details_title: 'Mandi Price Comparison & Details',
            hist_movement_title: 'Historical Price Movement:',
            insights_title: 'What This Means for You',
            view_in_table: 'View in Market Prices Table',
            older_quote: 'Older Quote',
            selected_market: 'Selected Market',
            modal_unit: 'Modal Price per Quintal',
            commodity: 'Commodity',
            variety: 'Variety / Grade',
            reported_min: 'Reported Min',
            reported_max: 'Reported Max',
            arrival_date: 'Arrival Date',
            distance: 'Distance',
            directions: 'Get Directions',
            set_alert: 'Set Price Alert',
            net_estimator: 'Net Return Estimator',
            listen: 'Listen',
            share: 'Share',
            compare: 'Compare',
            pinned: 'Pinned',
            overview_tab: 'Overview',
            stop_btn: 'Stop',
            customize: 'Customize',
            est_net: 'Est. Net',
            min_max: 'Min / Max',
            top_price: 'Top Price',
            best_net: 'Best Net Payout',
            filter_bars_ph: 'Filter market or district...',
            comparing_word: 'Comparing',
            available_mandis: 'available mandis:',
            click_bar_hint: 'Click any market bar to inspect detailed price metrics',
            view_all: 'View All',
            show_fewer: 'Show Fewer Markets',
            markets_word: 'Markets',
            duel_title: 'Head-to-Head Mandi Duel',
            clear_duel: 'Clear Duel',
            better_net: 'Better Net',
            vs_nearest: 'vs Nearest',
            round_trip: 'Round trip (2×)',
            qty_qtl: 'Qty (Qtl)',
            transport_km: 'Transport (₹/km)',
            fee_pct: 'Fee (%)',
            preset_5: '5 Qtl · Tempo',
            preset_15: '15 Qtl · Pickup',
            preset_50: '50 Qtl · Lorry',
            readiness_older: 'Older Quote — Call APMC First',
            readiness_wide: 'Wide Grade Spread — Sort Produce Well',
            readiness_fresh_high: 'Fresh & Above-Average Rate',
            readiness_fresh_steady: 'Fresh & Steady Range',
            enable_gps_cost: 'Enable GPS for travel cost',
            gross_lbl: 'Gross',
            net_lbl: 'Net',
            fee_word: 'fee',
            above_avg: 'above avg',
            below_avg: 'below avg',
            below_1: 'below #1',
            highest_1: '#1 Highest'
        },
        hi: {
            title: 'भाव रुझान (Price Trends)',
            subtitle: 'विभिन्न मंडियों के भाव की तुलना करें, अपनी फसल के लिए बेहतर मंडी चुनें और ऐतिहासिक रुझान देखें।',
            commodity_label: 'फसल का नाम',
            state_label: 'राज्य',
            district_label: 'जिला',
            gps_btn: 'जीपीएस (GPS)',
            reset_btn: 'रीसेट',
            quick_crops: 'मुख्य फसलें:',
            reported_arrival: 'नवीनतम आवक:',
            fresh_only: 'ताज़ा भाव (<=14 दिन)',
            sort_price: 'अधिकतम भाव',
            sort_nearest: 'नज़दीकी मंडी',
            state_comp_title: 'राज्यवार भाव तुलना',
            state_comp_sub: 'विभिन्न राज्यों में चुनी गई फसल के मॉडल भाव की तुलना करें। मंडी देखने के लिए किसी बार पर क्लिक करें।',
            best_markets_for: 'सर्वश्रेष्ठ उपलब्ध मंडियाँ:',
            comp_details_title: 'मंडी भाव तुलना और विवरण',
            hist_movement_title: 'ऐतिहासिक भाव उतार-चढ़ाव:',
            insights_title: 'आपके लिए मुख्य निष्कर्ष',
            view_in_table: 'मंडी भाव तालिका में देखें',
            older_quote: 'पुराना भाव',
            selected_market: 'चयनित मंडी',
            modal_unit: 'मॉडल भाव प्रति क्विंटल',
            commodity: 'फसल',
            variety: 'किस्म / ग्रेड',
            reported_min: 'न्यूनतम भाव',
            reported_max: 'अधिकतम भाव',
            arrival_date: 'आवक तिथि',
            distance: 'दूरी',
            directions: 'रास्ता देखें',
            set_alert: 'मूल्य अलर्ट सेट करें',
            net_estimator: 'शुद्ध लाभ अनुमानक',
            listen: 'सुनें',
            share: 'शेयर करें',
            compare: 'तुलना करें',
            pinned: 'चयनित',
            overview_tab: 'सारांश',
            stop_btn: 'रोकें',
            customize: 'बदलें',
            est_net: 'अनुमानित शुद्ध',
            min_max: 'न्यूनतम / अधिकतम',
            top_price: 'शीर्ष भाव',
            best_net: 'सर्वोत्तम शुद्ध लाभ',
            filter_bars_ph: 'मंडी या जिला खोजें...',
            comparing_word: 'तुलना:',
            available_mandis: 'उपलब्ध मंडियाँ:',
            click_bar_hint: 'विवरण देखने के लिए किसी भी मंडी बार पर क्लिक करें',
            view_all: 'सभी देखें',
            show_fewer: 'कम मंडियाँ दिखाएँ',
            markets_word: 'मंडियाँ',
            duel_title: 'आमने-सामने मंडी तुलना',
            clear_duel: 'हटाएँ',
            better_net: 'बेहतर शुद्ध लाभ',
            vs_nearest: 'बनाम नज़दीकी',
            round_trip: 'आना-जाना (2×)',
            qty_qtl: 'मात्रा (क्विंटल)',
            transport_km: 'भाड़ा (₹/किमी)',
            fee_pct: 'शुल्क (%)',
            preset_5: '5 क्विंटल · टेम्पो',
            preset_15: '15 क्विंटल · पिकअप',
            preset_50: '50 क्विंटल · ट्रक',
            readiness_older: 'पुराना भाव — पहले मंडी में कॉल करें',
            readiness_wide: 'ग्रेड अंतर अधिक — छंटाई करें',
            readiness_fresh_high: 'ताज़ा और औसत से अधिक भाव',
            readiness_fresh_steady: 'ताज़ा और स्थिर भाव',
            enable_gps_cost: 'यात्रा खर्च के लिए GPS चालू करें',
            gross_lbl: 'कुल',
            net_lbl: 'शुद्ध',
            fee_word: 'शुल्क',
            above_avg: 'औसत से अधिक',
            below_avg: 'औसत से कम',
            below_1: '#1 से कम',
            highest_1: '#1 सर्वोच्च'
        },
        kn: {
            title: 'ಬೆಲೆ ಪ್ರವೃತ್ತಿಗಳು (Price Trends)',
            subtitle: 'ವಿವಿಧ ಮಂಡಿ ಬೆಲೆಗಳನ್ನು ಹೋಲಿಸಿ, ನಿಮ್ಮ ಬೆಳೆಗೆ ಉತ್ತಮ ಮಾರಾಟ ಮಂಡಿಯನ್ನು ಹುಡುಕಿ ಮತ್ತು ಐತಿಹಾಸಿಕ ಬೆಲೆ ಚಲನೆಗಳನ್ನು ನೋಡಿ.',
            commodity_label: 'ಬೆಳೆ ಹೆಸರು',
            state_label: 'ರಾಜ್ಯ',
            district_label: 'ಜಿಲ್ಲೆ',
            gps_btn: 'ಜಿಪಿಎಸ್ (GPS)',
            reset_btn: 'ಮರುಹೊಂದಿಸಿ',
            quick_crops: 'ಪ್ರಮುಖ ಬೆಳೆಗಳು:',
            reported_arrival: 'ಇತ್ತೀಚಿನ ಆವಕ:',
            fresh_only: 'ಇತ್ತೀಚಿನ ದರ (<=14 ದಿನ)',
            sort_price: 'ಗರಿಷ್ಠ ಬೆಲೆ',
            sort_nearest: 'ಹತ್ತಿರದ ಮಂಡಿ',
            state_comp_title: 'ರಾಜ್ಯವಾರು ಬೆಲೆ ಹೋಲಿಕೆ',
            state_comp_sub: 'ರಾಜ್ಯಗಳಾದ್ಯಂತ ಆಯ್ದ ಬೆಳೆಯ ಮಾದರಿ ಬೆಲೆಗಳನ್ನು ಹೋಲಿಸಿ. ಮಂಡಿಗಳನ್ನು ನೋಡಲು ಯಾವುದೇ ಬಾರ್ ಕ್ಲಿಕ್ ಮಾಡಿ.',
            best_markets_for: 'ಲಭ್ಯವಿರುವ ಉತ್ತಮ ಮಂಡಿಗಳು:',
            comp_details_title: 'ಮಂಡಿ ಬೆಲೆ ಹೋಲಿಕೆ ಮತ್ತು ವಿವರಗಳು',
            hist_movement_title: 'ಐತಿಹಾಸಿಕ ಬೆಲೆ ಚಲನೆ:',
            insights_title: 'ರೈತರಿಗಾಗಿ ಪ್ರಮುಖ ಮಾಹಿತಿ',
            view_in_table: 'ಮಂಡಿ ಬೆಲೆ ಪಟ್ಟಿಯಲ್ಲಿ ನೋಡಿ',
            older_quote: 'ಹಳೆಯ ದರ',
            selected_market: 'ಆಯ್ದ ಮಂಡಿ',
            modal_unit: 'ಕ್ವಿಂಟಾಲ್‌ಗೆ ಮಾದರಿ ಬೆಲೆ',
            commodity: 'ಬೆಳೆ',
            variety: 'ತಳಿ / ದರ್ಜೆ',
            reported_min: 'ಕನಿಷ್ಠ ಬೆಲೆ',
            reported_max: 'ಗರಿಷ್ಠ ಬೆಲೆ',
            arrival_date: 'ಆವಕ ದಿನಾಂಕ',
            distance: 'ದೂರ',
            directions: 'ಮಾರ್ಗ ನೋಡಿ',
            set_alert: 'ಬೆಲೆ ಎಚ್ಚರಿಕೆ',
            net_estimator: 'ನಿವ್ವಳ ಆದಾಯ ಅಂದಾಜು',
            listen: 'ಕೇಳಿ',
            share: 'ಹಂಚಿಕೊಳ್ಳಿ',
            compare: 'ಹೋಲಿಸಿ',
            pinned: 'ಆಯ್ಕೆಯಾಗಿದೆ',
            overview_tab: 'ಸಾರಾಂಶ',
            stop_btn: 'ನಿಲ್ಲಿಸಿ',
            customize: 'ಬದಲಾಯಿಸಿ',
            est_net: 'ಅಂದಾಜು ನಿವ್ವಳ',
            min_max: 'ಕನಿಷ್ಠ / ಗರಿಷ್ಠ',
            top_price: 'ಗರಿಷ್ಠ ಬೆಲೆ',
            best_net: 'ಉತ್ತಮ ನಿವ್ವಳ ಆದಾಯ',
            filter_bars_ph: 'ಮಂಡಿ ಅಥವಾ ಜಿಲ್ಲೆ ಹುಡುಕಿ...',
            comparing_word: 'ಹೋಲಿಕೆ:',
            available_mandis: 'ಲಭ್ಯ ಮಂಡಿಗಳು:',
            click_bar_hint: 'ವಿವರ ನೋಡಲು ಯಾವುದೇ ಮಂಡಿ ಬಾರ್ ಕ್ಲಿಕ್ ಮಾಡಿ',
            view_all: 'ಎಲ್ಲವನ್ನೂ ನೋಡಿ',
            show_fewer: 'ಕಡಿಮೆ ಮಂಡಿ ತೋರಿಸಿ',
            markets_word: 'ಮಂಡಿಗಳು',
            duel_title: 'ಮಂಡಿ ಮುಖಾಮುಖಿ ಹೋಲಿಕೆ',
            clear_duel: 'ತೆರವುಗೊಳಿಸಿ',
            better_net: 'ಉತ್ತಮ ನಿವ್ವಳ',
            vs_nearest: 'vs ಹತ್ತಿರದ',
            round_trip: 'ಹೋಗಿ ಬರುವುದು (2×)',
            qty_qtl: 'ಪ್ರಮಾಣ (ಕ್ವಿಂ.)',
            transport_km: 'ಸಾಗಣೆ (₹/ಕಿ.ಮೀ)',
            fee_pct: 'ಶುಲ್ಕ (%)',
            preset_5: '5 ಕ್ವಿಂ. · ಟೆಂಪೋ',
            preset_15: '15 ಕ್ವಿಂ. · ಪಿಕಪ್',
            preset_50: '50 ಕ್ವಿಂ. · ಲಾರಿ',
            readiness_older: 'ಹಳೆಯ ದರ — ಮೊದಲು ಮಂಡಿಗೆ ಕರೆ ಮಾಡಿ',
            readiness_wide: 'ದರ್ಜೆ ವ್ಯತ್ಯಾಸ ಹೆಚ್ಚು — ವಿಂಗಡಿಸಿ ತೆಗೆದುಕೊಂಡು ಹೋಗಿ',
            readiness_fresh_high: 'ಹೊಸ ಮತ್ತು ಸರಾಸರಿಗಿಂತ ಹೆಚ್ಚಿನ ದರ',
            readiness_fresh_steady: 'ಹೊಸ ಮತ್ತು ಸ್ಥಿರ ದರ',
            enable_gps_cost: 'ಸಾಗಣೆ ವೆಚ್ಚಕ್ಕೆ GPS ಆನ್ ಮಾಡಿ',
            gross_lbl: 'ಒಟ್ಟು',
            net_lbl: 'ನಿವ್ವಳ',
            fee_word: 'ಶುಲ್ಕ',
            above_avg: 'ಸರಾಸರಿಗಿಂತ ಹೆಚ್ಚು',
            below_avg: 'ಸರಾಸರಿಗಿಂತ ಕಡಿಮೆ',
            below_1: '#1 ಗಿಂತ ಕಡಿಮೆ',
            highest_1: '#1 ಗರಿಷ್ಠ'
        },
        te: {
            title: 'ధరల ధోరణి (Price Trends)',
            subtitle: 'మండీ ధరలను పోల్చండి, మీ పంటకు ఉత్తమ మార్కెట్‌ను కనుగొనండి మరియు చారిత్రక ధరల కదలికలను చూడండి.',
            commodity_label: 'పంట పేరు',
            state_label: 'రాష్ట్రం',
            district_label: 'జిల్లా',
            gps_btn: 'జిపిఎస్ (GPS)',
            reset_btn: 'రీసెట్',
            quick_crops: 'ప్రధాన పంటలు:',
            reported_arrival: 'తాజా రాక:',
            fresh_only: 'తాజా ధరలు (<=14 రోజులు)',
            sort_price: 'అత్యధిక ధర',
            sort_nearest: 'దగ్గరి మండీ',
            state_comp_title: 'రాష్ట్రాల వారీ ధరల పోలిక',
            state_comp_sub: 'రాష్ట్రాల వారీగా ఎంపిక చేసిన పంట మోడల్ ధరలను పోల్చండి. మార్కెట్లను చూడటానికి బార్‌పై క్లిక్ చేయండి.',
            best_markets_for: 'అత్యుత్తమ మార్కెట్లు:',
            comp_details_title: 'మండీ ధరల పోలిక & వివరాలు',
            hist_movement_title: 'చారిత్రక ధర కదలిక:',
            insights_title: 'మీకు ముఖ్యమైన సూచనలు',
            view_in_table: 'మార్కెట్ ధరల పట్టికలో చూడండి',
            older_quote: 'పాత ధర',
            selected_market: 'ఎంచుకున్న మండీ',
            modal_unit: 'క్వింటాల్‌కు మోడల్ ధర',
            commodity: 'పంట',
            variety: 'రకం / గ్రేడ్',
            reported_min: 'కనిష్ట ధర',
            reported_max: 'గరిష్ట ధర',
            arrival_date: 'రాక తేదీ',
            distance: 'దూరం',
            directions: 'దిశలు చూడండి',
            set_alert: 'ధర అలర్ట్',
            net_estimator: 'నికర ఆదాయ అంచనా',
            listen: 'వినండి',
            share: 'షేర్ చేయండి',
            compare: 'పోల్చండి',
            pinned: 'ఎంచుకుంది',
            overview_tab: 'సారాంశం',
            stop_btn: 'ఆపు',
            customize: 'మార్చు',
            est_net: 'అంచనా నికర',
            min_max: 'కనిష్ట / గరిష్ట',
            top_price: 'అత్యధిక ధర',
            best_net: 'ఉత్తమ నికర ఆదాయం',
            filter_bars_ph: 'మండీ లేదా జిల్లా వెతకండి...',
            comparing_word: 'పోలిక:',
            available_mandis: 'అందుబాటులో ఉన్న మండీలు:',
            click_bar_hint: 'వివరాల కోసం ఏదైనా మండీ బార్‌పై క్లిక్ చేయండి',
            view_all: 'అన్నీ చూడండి',
            show_fewer: 'తక్కువ చూపు',
            markets_word: 'మండీలు',
            duel_title: 'మండీ ముఖాముఖి పోలిక',
            clear_duel: 'తొలగించు',
            better_net: 'మెరుగైన నికర',
            vs_nearest: 'vs దగ్గరి',
            round_trip: 'వెళ్లి రావడానికి (2×)',
            qty_qtl: 'పరిమాణం (క్విం.)',
            transport_km: 'రవాణా (₹/కి.మీ)',
            fee_pct: 'రుసుము (%)',
            preset_5: '5 క్విం. · టెంపో',
            preset_15: '15 క్విం. · పికప్',
            preset_50: '50 క్విం. · లారీ',
            readiness_older: 'పాత ధర — ముందు మండీకి కాల్ చేయండి',
            readiness_wide: 'గ్రేడ్ తేడా ఎక్కువ — శుభ్రంగా వేరుచేయండి',
            readiness_fresh_high: 'తాజా మరియు సగటు కంటే ఎక్కువ ధర',
            readiness_fresh_steady: 'తాజా మరియు స్థిర ధర',
            enable_gps_cost: 'రవాణా ఖర్చు కోసం GPS ఆన్ చేయండి',
            gross_lbl: 'మొత్తం',
            net_lbl: 'నికర',
            fee_word: 'రుసుము',
            above_avg: 'సగటు కంటే ఎక్కువ',
            below_avg: 'సగటు కంటే తక్కువ',
            below_1: '#1 కంటే తక్కువ',
            highest_1: '#1 అత్యధికం'
        },
        ta: {
            title: 'விலை போக்குகள் (Price Trends)',
            subtitle: 'சந்தை விலைகளை ஒப்பிட்டு, உங்கள் பயிருக்கு சிறந்த சந்தையைக் கண்டறியவும்.',
            commodity_label: 'பயிர் பெயர்',
            state_label: 'மாநிலம்',
            district_label: 'மாவட்டம்',
            gps_btn: 'ஜிபிஎஸ் (GPS)',
            reset_btn: 'மீட்டமை',
            quick_crops: 'முக்கிய பயிர்கள்:',
            reported_arrival: 'சமீபத்திய வரத்து:',
            fresh_only: 'சமீபத்திய விலை (<=14 நாள்)',
            sort_price: 'அதிக விலை',
            sort_nearest: 'அருகிலுள்ள சந்தை',
            state_comp_title: 'மாநில வாரியான விலை ஒப்பீடு',
            state_comp_sub: 'மாநிலங்கள் முழுவதும் மாதிரி விலைகளை ஒப்பிடுங்கள். சந்தைகளைப் பார்க்க பார் மீது கிளிக் செய்யவும்.',
            best_markets_for: 'சிறந்த சந்தைகள்:',
            comp_details_title: 'சந்தை விலை ஒப்பீடு & விவரங்கள்',
            hist_movement_title: 'வரலாற்று விலை மாற்றம்:',
            insights_title: 'உங்களுக்கான முக்கிய தகவல்கள்',
            view_in_table: 'விலை அட்டவணையில் பார்க்கவும்',
            older_quote: 'பழைய விலை',
            selected_market: 'தேர்ந்தெடுத்த சந்தை',
            modal_unit: 'குவிண்டாலுக்கு மாதிரி விலை',
            commodity: 'பயிர்',
            variety: 'வகை / தரம்',
            reported_min: 'குறைந்தபட்ச விலை',
            reported_max: 'அதிகபட்ச விலை',
            arrival_date: 'வரத்து தேதி',
            distance: 'தூரம்',
            directions: 'வழி காட்டு',
            set_alert: 'விலை எச்சரிக்கை',
            net_estimator: 'நிகர வருமான மதிப்பீடு',
            listen: 'கேளுங்கள்',
            share: 'பகிர்',
            compare: 'ஒப்பிடு',
            pinned: 'தேர்வு',
            overview_tab: 'சுருக்கம்',
            stop_btn: 'நிறுத்து',
            customize: 'மாற்று',
            est_net: 'மதிப்பீட்டு நிகர',
            min_max: 'குறைந்த / அதிக',
            top_price: 'உயர் விலை',
            best_net: 'சிறந்த நிகர வருமானம்',
            filter_bars_ph: 'சந்தை அல்லது மாவட்டம் தேடு...',
            comparing_word: 'ஒப்பீடு:',
            available_mandis: 'கிடைக்கும் சந்தைகள்:',
            click_bar_hint: 'விவரங்களைப் பார்க்க சந்தை பட்டியில் கிளிக் செய்யவும்',
            view_all: 'அனைத்தையும் பார்',
            show_fewer: 'குறைவாகக் காட்டு',
            markets_word: 'சந்தைகள்',
            duel_title: 'நேரடி சந்தை ஒப்பீடு',
            clear_duel: 'நீக்கு',
            better_net: 'சிறந்த நிகர',
            vs_nearest: 'vs அருகில்',
            round_trip: 'போய் வர (2×)',
            qty_qtl: 'அளவு (குவி.)',
            transport_km: 'போக்குவரத்து (₹/கி.மீ)',
            fee_pct: 'கட்டணம் (%)',
            preset_5: '5 குவி. · டெம்போ',
            preset_15: '15 குவி. · பிக்கப்',
            preset_50: '50 குவி. · லாரி',
            readiness_older: 'பழைய விலை — முதலில் சந்தையை அழைக்கவும்',
            readiness_wide: 'தர வேறுபாடு அதிகம் — நன்கு தரம் பிரிக்கவும்',
            readiness_fresh_high: 'புதிய மற்றும் சராசரிக்கு மேல் விலை',
            readiness_fresh_steady: 'புதிய மற்றும் நிலையான விலை',
            enable_gps_cost: 'பயண செலவுக்கு GPS இயக்கவும்',
            gross_lbl: 'மொத்தம்',
            net_lbl: 'நிகர',
            fee_word: 'கட்டணம்',
            above_avg: 'சராசரிக்கு மேல்',
            below_avg: 'சராசரிக்கு கீழ்',
            below_1: '#1 ஐ விட குறைவு',
            highest_1: '#1 உயர்ந்தது'
        },
        ml: {
            title: 'വില പ്രവണതകൾ (Price Trends)',
            subtitle: 'വിപണി വിലകൾ താരതമ്യം ചെയ്ത് നിങ്ങളുടെ വിളയ്ക്ക് അനുയോജ്യമായ വിപണി കണ്ടെത്തുക.',
            commodity_label: 'വിളയുടെ പേര്',
            state_label: 'സംസ്ഥാനം',
            district_label: 'ജില്ല',
            gps_btn: 'ജിപിഎസ് (GPS)',
            reset_btn: 'റീസെറ്റ്',
            quick_crops: 'പ്രധാന വിളകൾ:',
            reported_arrival: 'ഏറ്റവും പുതിയ വരവ്:',
            fresh_only: 'പുതിയ വിലകൾ (<=14 ദിവസം)',
            sort_price: 'ഉയർന്ന വില',
            sort_nearest: 'അടുത്തുള്ള വിപണി',
            state_comp_title: 'സംസ്ഥാനതല വില താരതമ്യം',
            state_comp_sub: 'സംസ്ഥാനങ്ങളിലെ ശരാശരി വിലകൾ താരതമ്യം ചെയ്യുക. വിപണികൾ കാണാൻ ബാറിൽ ക്ലിക്ക് ചെയ്യുക.',
            best_markets_for: 'മികച്ച വിപണികൾ:',
            comp_details_title: 'വിപണി വില താരതമ്യവും വിവരങ്ങളും',
            hist_movement_title: 'മുൻകാല വില മാറ്റം:',
            insights_title: 'നിങ്ങൾക്കുള്ള പ്രധാന വിവരങ്ങൾ',
            view_in_table: 'വില പട്ടികയിൽ കാണുക',
            older_quote: 'പഴയ വില',
            selected_market: 'തിരഞ്ഞെടുത്ത വിപണി',
            modal_unit: 'ക്വിന്റലിന് ശരാശരി വില',
            commodity: 'വിള',
            variety: 'ഇനം / ഗ്രേഡ്',
            reported_min: 'കുറഞ്ഞ വില',
            reported_max: 'കൂടിയ വില',
            arrival_date: 'തീയതി',
            distance: 'ദൂരം',
            directions: 'വഴി കാണുക',
            set_alert: 'വില അലേർട്ട്',
            net_estimator: 'അറ്റ വരുമാന കണക്ക്',
            listen: 'കേൾക്കുക',
            share: 'പങ്കിടുക',
            compare: 'താരതമ്യം',
            pinned: 'തിരഞ്ഞെടുത്തു',
            overview_tab: 'സംഗ്രഹം',
            stop_btn: 'നിർത്തുക',
            customize: 'മാറ്റുക',
            est_net: 'കണക്കാക്കിയ അറ്റ',
            min_max: 'കുറഞ്ഞ / കൂടിയ',
            top_price: 'ഉയർന്ന വില',
            best_net: 'മികച്ച അറ്റ വരുമാനം',
            filter_bars_ph: 'വിപണി അല്ലെങ്കിൽ ജില്ല തിരയുക...',
            comparing_word: 'താരതമ്യം:',
            available_mandis: 'ലഭ്യമായ വിപണികൾ:',
            click_bar_hint: 'വിശദാംശങ്ങൾ കാണാൻ ബാറിൽ ക്ലിക്ക് ചെയ്യുക',
            view_all: 'എല്ലാം കാണുക',
            show_fewer: 'കുറച്ച് കാണിക്കുക',
            markets_word: 'വിപണികൾ',
            duel_title: 'നേർക്കുനേർ വിപണി താരതമ്യം',
            clear_duel: 'നീക്കം ചെയ്യുക',
            better_net: 'മികച്ച അറ്റ',
            vs_nearest: 'vs അടുത്തുള്ളത്',
            round_trip: 'തിരിച്ചു വരവ് (2×)',
            qty_qtl: 'അളവ് (ക്വി.)',
            transport_km: 'യാത്രാ ചെലവ് (₹/കി.മീ)',
            fee_pct: 'ഫീസ് (%)',
            preset_5: '5 ക്വി. · ടെമ്പോ',
            preset_15: '15 ക്വി. · പിക്കപ്പ്',
            preset_50: '50 ക്വി. · ലോറി',
            readiness_older: 'പഴയ വില — ആദ്യം വിപണിയിൽ വിളിക്കുക',
            readiness_wide: 'ഗ്രേഡ് വ്യത്യാസം കൂടുതൽ — തരംതിരിക്കുക',
            readiness_fresh_high: 'പുതിയതും ശരാശരിക്ക് മുകളിലുള്ളതുമായ വില',
            readiness_fresh_steady: 'പുതിയതും സ്ഥിരതയുള്ളതുമായ വില',
            enable_gps_cost: 'യാത്രാ ചെലവിനായി GPS ഓൺ ആക്കുക',
            gross_lbl: 'ആകെ',
            net_lbl: 'അറ്റ',
            fee_word: 'ഫീസ്',
            above_avg: 'ശരാശരിക്ക് മുകളിൽ',
            below_avg: 'ശരാശരിക്ക് താഴെ',
            below_1: '#1 നെക്കാൾ കുറവ്',
            highest_1: '#1 ഏറ്റവും ഉയർന്നത്'
        }
    };

    function tr(key) {
        const lang = localStorage.getItem('krishiLang') || 'en';
        if (TRENDS_I18N[lang] && TRENDS_I18N[lang][key]) return TRENDS_I18N[lang][key];
        return (TRENDS_I18N.en && TRENDS_I18N.en[key]) || key;
    }

    function getArrivalAgeDays(dateStr) {
        if (!dateStr) return 999;
        const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return 999;
        const arrival = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.max(0, Math.floor((today.getTime() - arrival.getTime()) / 86400000));
    }

    function computeMarketEconomics(market) {
        const qty = Math.max(1, parseFloat(trendsState.calcQuantityQtl) || 10);
        const rateKm = Math.max(0, parseFloat(trendsState.calcTransportPerKm) || 0);
        const feePct = Math.min(25, Math.max(0, parseFloat(trendsState.calcFeePct) || 0));
        const tripMult = trendsState.calcRoundTrip ? 2 : 1;
        const distKm = getMarketDistance(market);
        const modal = market.modal_price || 0;
        const gross = Math.round(modal * qty);
        const feeCost = Math.round((gross * feePct) / 100);
        const transportCost = distKm !== null ? Math.round(distKm * rateKm * tripMult) : 0;
        const net = Math.max(0, gross - feeCost - transportCost);
        return { qty, rateKm, feePct, tripMult, distKm, gross, feeCost, transportCost, net, hasDistance: distKm !== null };
    }

    function getMarketReadiness(market, avgPrice) {
        const ageDays = getArrivalAgeDays(market.arrival_date);
        const spread = Math.max(0, (market.max_price || 0) - (market.min_price || 0));
        const spreadPct = market.modal_price > 0 ? Math.round((spread / market.modal_price) * 100) : 0;
        if (ageDays > 14) {
            return { label: `${tr('readiness_older')} (${ageDays}d)`, tone: 'warning', icon: 'fa-phone' };
        }
        if (spreadPct >= 45) {
            return { label: tr('readiness_wide'), tone: 'warning', icon: 'fa-layer-group' };
        }
        if (avgPrice > 0 && (market.modal_price || 0) >= avgPrice) {
            return { label: tr('readiness_fresh_high'), tone: 'success', icon: 'fa-bolt' };
        }
        return { label: tr('readiness_fresh_steady'), tone: 'info', icon: 'fa-circle-check' };
    }

    function getFilteredSortedMarkets() {
        let list = [...(trendsState.marketsData || [])];
        if (trendsState.freshOnly) {
            list = list.filter(m => getArrivalAgeDays(m.arrival_date) <= 14);
        }
        if (trendsState.marketSort === 'distance') {
            list.sort((a, b) => {
                const da = getMarketDistance(a);
                const db = getMarketDistance(b);
                if (da === null && db === null) return (b.modal_price || 0) - (a.modal_price || 0);
                if (da === null) return 1;
                if (db === null) return -1;
                if (da !== db) return da - db;
                return (b.modal_price || 0) - (a.modal_price || 0);
            });
        } else {
            list.sort((a, b) => (b.modal_price || 0) - (a.modal_price || 0));
        }
        return list;
    }

    // Helper: Escape HTML strings
    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Helper: Format arrival dates (YYYY-MM-DD -> DD MMM YYYY in Asia/Kolkata)
    function formatArrivalDate(dateStr) {
        if (!dateStr) return 'Not Reported';
        const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) {
            const d = new Date(Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10), 6, 0, 0));
            return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
        }
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? String(dateStr) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    }

    // Helper: Format ISO timestamp in Asia/Kolkata
    function formatTimestamp(isoStr) {
        if (!isoStr) return 'Not Available';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr);
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) +
            ', ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
    }

    // Haversine formula to compute distance in km between two lat/lon pairs
    function calculateDistanceKm(lat1, lon1, lat2, lon2) {
        if (!lat1 || !lon1 || !lat2 || !lon2) return null;
        const R = 6371; // Earth radius in km
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return Math.round(R * c);
    }

    function isAdminSession() {
        try {
            const adminTok = localStorage.getItem('admin_token');
            if (adminTok && adminTok.trim().length > 10) return true;
            const farmerObj = JSON.parse(localStorage.getItem('farmer') || '{}');
            return String(farmerObj?.role || '').toUpperCase() === 'ADMIN';
        } catch (_) {
            return false;
        }
    }

    function syncAdminTabVisibility() {
        const updatesBtn = document.getElementById('mandiTab_updates');
        if (updatesBtn) {
            updatesBtn.style.display = isAdminSession() ? '' : 'none';
        }
    }

    // -------------------------------------------------------------
    // 1. Navigation & Subtab Switching
    // -------------------------------------------------------------
    function switchMandiSubtab(tabName, updateHash = true) {
        syncAdminTabVisibility();

        // Alias legacy #dashboard route directly to #trends
        if (tabName === 'dashboard') {
            tabName = 'trends';
        }

        // Restrict Data Updates strictly to Admin accounts
        if (tabName === 'updates' && !isAdminSession()) {
            tabName = 'prices';
            try { history.replaceState(null, '', '#prices'); } catch (_) {}
        }

        const validTabs = ['prices', 'trends', 'alerts', 'updates'];
        if (!validTabs.includes(tabName)) {
            tabName = 'prices';
        }

        activeSubtab = tabName;

        // Update secondary navigation tabs
        const tabBtns = document.querySelectorAll('.mandi-subnav-tab');
        tabBtns.forEach(btn => {
            const btnSubtab = btn.getAttribute('data-subtab');
            const isCurrent = btnSubtab === tabName;
            btn.classList.toggle('active', isCurrent);
            btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
        });

        // Toggle subtab content panes
        validTabs.forEach(t => {
            const pane = document.getElementById(`mandiSubtabContent_${t}`);
            if (pane) {
                if (t === tabName) {
                    pane.style.display = 'block';
                    pane.classList.add('active');
                } else {
                    pane.style.display = 'none';
                    pane.classList.remove('active');
                }
            }
        });

        // Hide legacy dashboard pane if it exists
        const legacyDashPane = document.getElementById('mandiSubtabContent_dashboard');
        if (legacyDashPane) legacyDashPane.style.display = 'none';

        // Update URL hash
        if (updateHash) {
            const currentHash = window.location.hash.replace('#', '').toLowerCase();
            if (currentHash !== tabName) {
                if (tabName === 'prices' && !window.location.hash) {
                    // Keep clean URL if opened without hash
                } else {
                    history.pushState(null, '', `#${tabName}`);
                }
            }
        }

        // Trigger loaders
        if (tabName === 'prices') {
            if (typeof window.loadSummaryStats === 'function') {
                window.loadSummaryStats();
            }
        } else if (tabName === 'trends') {
            initPriceTrendsDashboard();
        } else if (tabName === 'alerts') {
            loadPriceAlertsData();
        } else if (tabName === 'updates') {
            loadDataUpdatesData();
        }

        const subnavBar = document.querySelector('.mandi-workspace-subnav-bar');
        if (subnavBar && window.scrollY > 200) {
            subnavBar.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    window.switchMandiSubtab = switchMandiSubtab;

    function initSubtabRouting() {
        syncAdminTabVisibility();
        const hash = window.location.hash.replace('#', '').toLowerCase();
        if (hash === 'dashboard') {
            switchMandiSubtab('trends', false);
        } else if (hash === 'updates' && !isAdminSession()) {
            switchMandiSubtab('prices', false);
            try { history.replaceState(null, '', '#prices'); } catch (_) {}
        } else if (['prices', 'trends', 'alerts', 'updates'].includes(hash)) {
            switchMandiSubtab(hash, false);
        } else {
            // Default to Market Prices subsection
            switchMandiSubtab('prices', false);
        }
    }

    window.addEventListener('hashchange', () => {
        const hash = window.location.hash.replace('#', '').toLowerCase();
        if (hash === 'dashboard') {
            switchMandiSubtab('trends', false);
        } else if (['prices', 'trends', 'alerts', 'updates'].includes(hash) && hash !== activeSubtab) {
            switchMandiSubtab(hash, false);
        } else if (!hash && activeSubtab !== 'prices') {
            switchMandiSubtab('prices', false);
        }
    });

    window.addEventListener('popstate', () => {
        const hash = window.location.hash.replace('#', '').toLowerCase();
        if (hash === 'dashboard') {
            switchMandiSubtab('trends', false);
        } else if (['prices', 'trends', 'alerts', 'updates'].includes(hash)) {
            switchMandiSubtab(hash, false);
        } else {
            switchMandiSubtab('prices', false);
        }
    });

    // -------------------------------------------------------------
    // 2. Farmer-First Mandi Dashboard inside Price Trends
    // -------------------------------------------------------------

    // Resolve farmer location in required order: Profile -> Scoped Geolocation (if granted) -> Manual
    function resolveInitialFarmerLocation() {
        const currentScope = syncMandiAccountScope();
        const activeFarmerId = getMandiActiveFarmerId();
        try {
            const storedFarmer = activeFarmerId ? JSON.parse(localStorage.getItem('farmer') || 'null') : null;
            if (storedFarmer && String(storedFarmer.id || storedFarmer._id || '').trim() === activeFarmerId) {
                let lat = null, lon = null;
                if (storedFarmer.location && storedFarmer.location.coordinates) {
                    lon = parseFloat(storedFarmer.location.coordinates[0]);
                    lat = parseFloat(storedFarmer.location.coordinates[1]);
                } else if (storedFarmer.latitude && storedFarmer.longitude) {
                    lat = parseFloat(storedFarmer.latitude);
                    lon = parseFloat(storedFarmer.longitude);
                }

                trendsState.farmerLocation = {
                    source: 'profile',
                    state: storedFarmer.state || '',
                    district: storedFarmer.district || '',
                    lat: (lat && !isNaN(lat)) ? lat : null,
                    lon: (lon && !isNaN(lon)) ? lon : null
                };

                if (!trendsState.hasAppliedInitialLocation) {
                    if (storedFarmer.state && !trendsState.state) {
                        trendsState.state = storedFarmer.state;
                        trendsState.locationAutoApplied = true;
                    }
                    if (storedFarmer.district && !trendsState.district) {
                        trendsState.district = storedFarmer.district;
                        trendsState.locationAutoApplied = true;
                    }
                    trendsState.hasAppliedInitialLocation = true;
                }
                return;
            }
        } catch (e) {
            // Profile read failure fallback
        }

        trendsState.hasAppliedInitialLocation = true;

        // Check if GPS was permitted previously in this session for the same scope
        const sessionGps = sessionStorage.getItem(getMandiGpsStorageKey(currentScope));
        if (sessionGps) {
            try {
                const parsedGps = JSON.parse(sessionGps);
                if (parsedGps && parsedGps.ownerScope === currentScope) {
                    trendsState.farmerLocation = parsedGps;
                } else {
                    sessionStorage.removeItem(getMandiGpsStorageKey(currentScope));
                }
            } catch (e) { }
        }
    }

    async function fetchDistrictSuggestions(state) {
        if (!state) {
            trendsState.availableDistricts = [];
            return;
        }
        try {
            const res = await fetch(`${API_BASE}/market-prices/districts?state=${encodeURIComponent(state)}`);
            if (res.ok) {
                const data = await res.json();
                trendsState.availableDistricts = (data.districts || []).map(d => typeof d === 'string' ? d : (d.district || '')).filter(Boolean);
                return;
            }
        } catch (e) { }
        trendsState.availableDistricts = [];
    }

    async function initPriceTrendsDashboard() {
        const container = document.getElementById('mandiSubtabContent_trends');
        if (!container) return;

        // Support deep-links such as marketplace.html?commodity=Tomato#trends
        try {
            const urlComm = new URLSearchParams(window.location.search).get('commodity');
            if (urlComm && urlComm.trim() && !container.dataset.urlCommApplied) {
                trendsState.commodity = urlComm.trim();
                container.dataset.urlCommApplied = '1';
            }
        } catch (e) {}

        bindTrendsDelegatedEvents(container);
        resolveInitialFarmerLocation();

        // Load commodity, state, and district options in parallel
        try {
            const [commRes, stateRes] = await Promise.all([
                fetch(`${API_BASE}/market-prices/commodities`).catch(() => null),
                fetch(`${API_BASE}/market-prices/states`).catch(() => null),
                fetchDistrictSuggestions(trendsState.state)
            ]);

            if (commRes && commRes.ok) {
                const commData = await commRes.json();
                if (commData.commodities && commData.commodities.length > 0) {
                    trendsState.availableCommodities = commData.commodities.map(c => typeof c === 'string' ? c : (c.commodity || '')).filter(Boolean);
                }
            }

            if (stateRes && stateRes.ok) {
                const stateData = await stateRes.json();
                trendsState.availableStates = (stateData.states || []).map(s => typeof s === 'string' ? s : (s.state || '')).filter(Boolean);
            }
        } catch (e) {
            // Fallback to defaults
        }

        await fetchTrendsMarketData();
    }

    async function fetchCompareMarkets(commodity, state, district) {
        const params = new URLSearchParams();
        params.append('commodity', commodity);
        if (state) params.append('state', state);
        if (district) params.append('district', district);
        const res = await fetch(`${API_BASE}/market-prices/compare?${params.toString()}`);
        if (!res.ok) {
            throw new Error(`Compare request failed with HTTP ${res.status}`);
        }
        return res.json();
    }

    async function fetchTrendsMarketData() {
        const container = document.getElementById('mandiSubtabContent_trends');
        if (!container) return;

        // Render loading state while preserving container shell
        container.innerHTML = `
            <div class="workspace-section-header">
                <h2><i class="fas fa-arrow-trend-up" style="color: var(--brand-primary, #16a34a);"></i> Price Trends</h2>
                <p>Compare mandi prices across markets, examine historical movements, and find suitable selling options for your crop.</p>
            </div>
            <div style="text-align: center; padding: 4rem 1.5rem; color: var(--text-muted, #64748b);">
                <i class="fas fa-spinner fa-spin" style="font-size: 2rem; color: var(--brand-primary, #16a34a); margin-bottom: 0.75rem; display: block;"></i>
                <p style="font-size: 1rem; font-weight: 500;">Loading live mandi prices and comparative analytics...</p>
            </div>
        `;

        try {
            // Keep State-wise Price Comparison nationwide during automatic profile pre-fill
            const stateCompParams = new URLSearchParams();
            stateCompParams.append('commodity', trendsState.commodity);
            if (!trendsState.locationAutoApplied) {
                if (trendsState.district) stateCompParams.append('district', trendsState.district);
                if (trendsState.state) stateCompParams.append('state', trendsState.state);
            }

            // Fetch compare data, regional/national history, and state comparison in parallel
            const histUrl = `${API_BASE}/market-prices/history?commodity=${encodeURIComponent(trendsState.commodity)}&days=90`
                + (trendsState.state ? `&state=${encodeURIComponent(trendsState.state)}` : '');

            const [compareData, historyRes, stateCompRes] = await Promise.all([
                fetchCompareMarkets(trendsState.commodity, trendsState.state, trendsState.district),
                fetch(histUrl),
                fetch(`${API_BASE}/market-prices/state-comparison?${stateCompParams.toString()}`).catch(() => null)
            ]);

            let historyData = await historyRes.json();
            const stateCompData = (stateCompRes && stateCompRes.ok) ? await stateCompRes.json() : null;

            let markets = compareData.markets || [];
            let fallbackNote = '';

            // Auto-fallback District -> State -> All India when profile location has 0 records
            if (trendsState.locationAutoApplied && markets.length === 0) {
                const origDistrict = trendsState.district;
                const origState = trendsState.state;
                if (origDistrict) {
                    trendsState.district = '';
                    const stateLevelData = await fetchCompareMarkets(trendsState.commodity, origState, '');
                    if ((stateLevelData.markets || []).length > 0) {
                        markets = stateLevelData.markets;
                        fallbackNote = origState
                            ? `No ${trendsState.commodity} arrivals reported in ${origDistrict} — showing all markets across ${origState}.`
                            : `No ${trendsState.commodity} arrivals reported in ${origDistrict} — showing nationwide markets.`;
                    } else if (origState) {
                        trendsState.state = '';
                        const nationalData = await fetchCompareMarkets(trendsState.commodity, '', '');
                        markets = nationalData.markets || [];
                        if (markets.length > 0) {
                            fallbackNote = `No ${trendsState.commodity} arrivals reported in ${origDistrict}, ${origState} — showing nationwide markets.`;
                        }
                    }
                } else if (origState) {
                    trendsState.state = '';
                    const nationalData = await fetchCompareMarkets(trendsState.commodity, '', '');
                    markets = nationalData.markets || [];
                    if (markets.length > 0) {
                        fallbackNote = `No ${trendsState.commodity} arrivals reported in ${origState} — showing nationwide markets.`;
                    }
                }
            }

            // Re-align history scope after any state fallback or sparse regional history
            let historyPoints = historyData.history || [];
            let historyScope = trendsState.state ? trendsState.state : 'All India';
            if (trendsState.state && historyPoints.length < 2) {
                const natHistRes = await fetch(`${API_BASE}/market-prices/history?commodity=${encodeURIComponent(trendsState.commodity)}&days=90`).catch(() => null);
                if (natHistRes && natHistRes.ok) {
                    const natHistData = await natHistRes.json();
                    if ((natHistData.history || []).length > historyPoints.length) {
                        historyPoints = natHistData.history;
                        historyScope = `All India (${trendsState.state} history sparse)`;
                    }
                }
            }

            if (trendsState.state && trendsState.availableDistricts.length === 0) {
                await fetchDistrictSuggestions(trendsState.state);
            }

            trendsState.autoFallbackNote = fallbackNote;
            trendsState.historyScopeLabel = historyScope;
            trendsState.marketsData = markets;
            trendsState.historyData = historyPoints;
            trendsState.stateComparisonData = stateCompData;

            const activeMarkets = getFilteredSortedMarkets();
            if (activeMarkets.length > 0) {
                if (!trendsState.selectedMarket || !activeMarkets.find(m => m.market === trendsState.selectedMarket.market)) {
                    trendsState.selectedMarket = activeMarkets[0];
                }
            } else {
                trendsState.selectedMarket = null;
            }

            renderFullPriceTrendsView();
        } catch (err) {
            console.error('Failed to load Price Trends dashboard:', err);
            container.innerHTML = `
                <div class="workspace-section-header">
                    <h2><i class="fas fa-arrow-trend-up" style="color: var(--brand-primary, #16a34a);"></i> Price Trends</h2>
                    <p>Compare mandi prices across markets and explore historical movements.</p>
                </div>
                <div class="workspace-card">
                    <div class="workspace-empty-state">
                        <i class="fas fa-triangle-exclamation" style="color: #ef4444;"></i>
                        <h3>Unable to Load Market Comparison</h3>
                        <p>Could not retrieve price records from the server. Please check your connectivity and try again.</p>
                    </div>
                </div>
            `;
        }
    }

    function renderFullPriceTrendsView() {
        const container = document.getElementById('mandiSubtabContent_trends');
        if (!container) return;

        const comm = trendsState.commodity;
        const rawMarkets = trendsState.marketsData || [];
        const markets = getFilteredSortedMarkets();
        const history = trendsState.historyData;
        const selected = (trendsState.selectedMarket && markets.find(m => m.market === trendsState.selectedMarket.market))
            ? trendsState.selectedMarket
            : (markets[0] || null);
        trendsState.selectedMarket = selected;
        const loc = trendsState.farmerLocation;
        const hasCoords = Boolean(loc && loc.lat && loc.lon);

        // Determine latest arrival date among displayed markets
        let latestArrivalDateStr = 'Not Reported';
        if (rawMarkets.length > 0) {
            const sortedDates = [...rawMarkets].map(m => m.arrival_date).filter(Boolean).sort().reverse();
            if (sortedDates.length > 0) {
                latestArrivalDateStr = formatArrivalDate(sortedDates[0]);
            }
        }

        // Quick crop buttons HTML
        const currentComm = (comm || '').toLowerCase();
        const quickCrops = ['Tomato', 'Potato', 'Onion', 'Green Chilli', 'Wheat', 'Banana', 'Brinjal', 'Cabbage'];
        const quickCropsHtml = quickCrops.map(c => `
            <button type="button" class="quick-crop-btn ${c.toLowerCase() === currentComm ? 'active' : ''}" onclick="window.trendsSetCrop('${c}')">
                ${c}
            </button>
        `).join('');

        // Commodity & district search options datalists
        const datalistOptions = (trendsState.availableCommodities || []).map(c => {
            const cName = typeof c === 'string' ? c : (c.commodity || '');
            return `<option value="${escapeHtml(cName)}">`;
        }).join('');

        const districtDatalistOptions = (trendsState.availableDistricts || []).map(d => `<option value="${escapeHtml(d)}">`).join('');

        // State select options
        const currentState = (trendsState.state || '').toLowerCase();
        const stateOptions = [
            '<option value="">All States in India</option>',
            ...(trendsState.availableStates || []).map(s => {
                const sName = typeof s === 'string' ? s : (s.state || '');
                const isSel = sName.toLowerCase() === currentState;
                return `<option value="${escapeHtml(sName)}" ${isSel ? 'selected' : ''}>${escapeHtml(sName)}</option>`;
            })
        ].join('');

        // Location status tag
        let locationTagHtml = '';
        if (loc && (loc.district || loc.state || loc.city)) {
            const locName = loc.city || [loc.district, loc.state].filter(Boolean).join(', ');
            const badgePrefix = loc.source === 'gps' ? 'GPS' : 'Profile';
            locationTagHtml = `<span class="workspace-badge workspace-badge-info" style="margin-left: 0.5rem;"><i class="fas fa-location-dot"></i> ${badgePrefix}: ${escapeHtml(locName)}</span>`;
        }

        const freshBtnHtml = `
            <button type="button" class="quick-crop-btn ${trendsState.freshOnly ? 'active' : ''}" onclick="window.trendsToggleFreshOnly()" title="Show arrivals within the last 14 days">
                <i class="fas fa-clock"></i> ${escapeHtml(tr('fresh_only'))}
            </button>
        `;

        const sortSwitchHtml = hasCoords ? `
            <button type="button" class="quick-crop-btn ${trendsState.marketSort === 'distance' ? 'active' : ''}" onclick="window.trendsSetMarketSort('${trendsState.marketSort === 'distance' ? 'price' : 'distance'}')" title="Switch between highest price and nearest mandi">
                <i class="fas fa-route"></i> ${escapeHtml(trendsState.marketSort === 'distance' ? tr('sort_nearest') : tr('sort_price'))}
            </button>
        ` : '';

        container.innerHTML = `
            <!-- Top Header & Subtitle -->
            <div class="workspace-section-header">
                <h2>
                    <i class="fas fa-arrow-trend-up" style="color: var(--brand-primary, #16a34a);"></i> ${escapeHtml(tr('title'))}
                    ${locationTagHtml}
                </h2>
                <p>${escapeHtml(tr('subtitle'))}</p>
            </div>

            <!-- Content Section 1: Crop Search & Location Filters -->
            <div class="trends-filter-card">
                <form onsubmit="event.preventDefault(); window.trendsApplyFilters();">
                    <div class="trends-filter-grid">
                        <div class="trends-filter-field" style="flex: 1.2;">
                            <label for="trendsCommodityInput">${escapeHtml(tr('commodity_label'))}</label>
                            <input type="text" id="trendsCommodityInput" list="trendsCommodityDatalist" value="${escapeHtml(comm)}" placeholder="Search crop (e.g. Tomato, Onion)..." autocomplete="off" onchange="window.trendsSetCrop(this.value)">
                            <datalist id="trendsCommodityDatalist">
                                ${datalistOptions}
                            </datalist>
                        </div>

                        <div class="trends-filter-field">
                            <label for="trendsStateSelect">${escapeHtml(tr('state_label'))}</label>
                            <select id="trendsStateSelect" onchange="window.trendsSetState(this.value)">
                                ${stateOptions}
                            </select>
                        </div>

                        <div class="trends-filter-field">
                            <label for="trendsDistrictInput">${escapeHtml(tr('district_label'))}</label>
                            <input type="text" id="trendsDistrictInput" list="trendsDistrictDatalist" value="${escapeHtml(trendsState.district)}" placeholder="All or specific district..." autocomplete="off" onchange="window.trendsSetDistrict(this.value)">
                            <datalist id="trendsDistrictDatalist">
                                ${districtDatalistOptions}
                            </datalist>
                        </div>

                        <div style="display: flex; gap: 0.5rem;">
                            <button type="button" id="trendsGpsBtn" class="workspace-btn workspace-btn-secondary" onclick="window.trendsUseGPS()" title="Use browser GPS coordinates" style="padding: 0.6rem 0.85rem; font-size: 0.85rem; flex: 1;">
                                <i class="fas fa-location-crosshairs"></i> ${escapeHtml(tr('gps_btn'))}
                            </button>
                            <button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsResetFilters()" title="Reset to all markets" style="padding: 0.6rem 0.85rem; font-size: 0.85rem;">
                                <i class="fas fa-rotate-left"></i> ${escapeHtml(tr('reset_btn'))}
                            </button>
                        </div>
                    </div>

                    <!-- Quick Crop Chips, Freshness Filter & Arrival Date Indicator -->
                    <div class="quick-crops-bar">
                        <span style="font-weight: 700; color: var(--text-muted); font-size: 0.78rem; text-transform: uppercase;">${escapeHtml(tr('quick_crops'))}</span>
                        ${quickCropsHtml}
                        ${freshBtnHtml}
                        ${sortSwitchHtml}
                        <div style="margin-left: auto; display: flex; align-items: center; gap: 0.4rem; font-size: 0.82rem; color: var(--text-muted);">
                            <i class="fas fa-calendar-check" style="color: var(--brand-primary, #16a34a);"></i>
                            <span>${escapeHtml(tr('reported_arrival'))} <strong>${latestArrivalDateStr}</strong></span>
                        </div>
                    </div>
                </form>
            </div>

            <!-- Content Section: State-wise Price Comparison -->
            <div id="trendsSection_StateComparison">
                ${renderStateWisePriceComparisonSection(comm)}
            </div>

            <!-- Content Section 2: Best Available Markets for Your Crop -->
            <div id="trendsSection_BestMarkets">
                ${renderBestMarketsSection(markets, comm, rawMarkets.length)}
            </div>

            <!-- Content Sections 3 & 4: Comparison Chart & Selected Market Details -->
            <div id="trendsSection_ChartDetails">
                ${renderChartAndDetailsSection(markets, selected, comm)}
            </div>

            <!-- Content Section 5: Historical Price Trends -->
            <div id="trendsSection_Historical">
                ${renderHistoricalTrendsSection(history, comm)}
            </div>

            <!-- Content Section 6: What This Means for You — Actionable Insights -->
            <div id="trendsSection_Insights">
                ${renderActionableInsightsSection(markets, comm, selected)}
            </div>
        `;
        setTimeout(initOrUpdateStateComparisonChart, 0);
    }

    // -------------------------------------------------------------
    // Section 1.5: State-wise Price Comparison Real Bar Chart
    // -------------------------------------------------------------
    let stateComparisonChartInstance = null;

    function renderStateWisePriceComparisonSection(commodity) {
        const comm = commodity || 'Tomato';
        const data = trendsState.stateComparisonData;

        // Scope filter notice (Honest disclosure: matches actual scope of /state-comparison data)
        const isDistrictFiltered = Boolean((data && data.isDistrictFiltered) || (!trendsState.locationAutoApplied && trendsState.district));
        const isStateFiltered = Boolean((data && data.isStateFiltered) || (!trendsState.locationAutoApplied && trendsState.state));
        const districtName = trendsState.district || (data && data.district) || '';
        const stateName = trendsState.state || (data && data.state) || '';
        let filterNoticeHtml = '';
        if (isDistrictFiltered && districtName) {
            filterNoticeHtml = `
                <div class="state-district-notice">
                    <i class="fas fa-circle-info" style="font-size: 1.1rem; flex-shrink: 0; color: #0284c7;"></i>
                    <div>
                        <strong>District Filter Active:</strong> Comparison is restricted to mandis within <strong>${escapeHtml(districtName)}</strong> district. This reflects local market prices rather than a nationwide state comparison.
                    </div>
                </div>
            `;
        } else if (isStateFiltered && stateName) {
            filterNoticeHtml = `
                <div class="state-district-notice">
                    <i class="fas fa-circle-info" style="font-size: 1.1rem; flex-shrink: 0; color: #0284c7;"></i>
                    <div>
                        <strong>State Filter Active:</strong> Comparison is filtered for <strong>${escapeHtml(stateName)}</strong>. To compare across all states nationwide, select "All States" in the filter above.
                    </div>
                </div>
            `;
        }

        // If no data loaded or empty array
        if (!data || !data.states || !Array.isArray(data.states) || data.states.length === 0) {
            return `
                <div class="state-comparison-card" style="margin-bottom: 2rem;">
                    <div class="state-comparison-header">
                        <div class="state-comparison-title-group">
                            <h3><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a);"></i> State-wise Price Comparison</h3>
                            <p class="state-comparison-subtitle">Compare the selected crop's modal prices across states.</p>
                        </div>
                    </div>
                    ${filterNoticeHtml}
                    <div class="workspace-empty-state" style="padding: 2.5rem 1.5rem; text-align: center;">
                        <i class="fas fa-chart-simple" style="font-size: 2.2rem; color: var(--text-muted, #94a3b8); margin-bottom: 0.75rem; display: block;"></i>
                        <h4 style="font-size: 1.1rem; font-weight: 700; color: var(--text-primary, #0f172a); margin-bottom: 0.35rem;">No Comparable State Price Data Available for ${escapeHtml(comm)}</h4>
                        <p style="font-size: 0.9rem; color: var(--text-muted, #64748b); max-width: 520px; margin: 0 auto;">No valid modal price records were found across states for the selected crop and location filter. Try switching crops (e.g. Tomato, Onion, Wheat) or selecting "All States" in the filter above.</p>
                    </div>
                </div>
            `;
        }

        // Filter valid modal prices only (> 0 and valid number)
        const validStates = data.states.filter(s => s && typeof s.modal_price === 'number' && s.modal_price > 0 && !isNaN(s.modal_price));

        if (validStates.length === 0) {
            return `
                <div class="state-comparison-card" style="margin-bottom: 2rem;">
                    <div class="state-comparison-header">
                        <div class="state-comparison-title-group">
                            <h3><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a);"></i> State-wise Price Comparison</h3>
                            <p class="state-comparison-subtitle">Compare the selected crop's modal prices across states.</p>
                        </div>
                    </div>
                    ${filterNoticeHtml}
                    <div class="workspace-empty-state" style="padding: 2.5rem 1.5rem; text-align: center;">
                        <i class="fas fa-chart-simple" style="font-size: 2.2rem; color: var(--text-muted, #94a3b8); margin-bottom: 0.75rem; display: block;"></i>
                        <h4 style="font-size: 1.1rem; font-weight: 700; color: var(--text-primary, #0f172a); margin-bottom: 0.35rem;">Insufficient Comparable Modal Prices</h4>
                        <p style="font-size: 0.9rem; color: var(--text-muted, #64748b); max-width: 520px; margin: 0 auto;">All reported records for ${escapeHtml(comm)} are missing verified modal price figures. Missing prices are excluded from rankings to avoid false comparisons.</p>
                    </div>
                </div>
            `;
        }

        // Determine highest & lowest values from the full valid list
        const sortedByPriceDesc = [...validStates].sort((a, b) => b.modal_price - a.modal_price);
        const maxPrice = sortedByPriceDesc[0].modal_price;
        const minPrice = sortedByPriceDesc[sortedByPriceDesc.length - 1].modal_price;
        const isAllTied = maxPrice === minPrice;

        const highestStates = validStates.filter(s => s.modal_price === maxPrice);
        const lowestStates = validStates.filter(s => s.modal_price === minPrice);
        const highestStateNames = highestStates.map(s => s.state).join(', ');
        const lowestStateNames = lowestStates.map(s => s.state).join(', ');
        const totalStatesCount = validStates.length;

        // Sorting based on user selection: 'desc' (default), 'asc', or 'alpha' (State name A-Z)
        const sortOrder = trendsState.stateSortOrder || 'desc';
        const displaySorted = [...validStates].sort((a, b) => {
            if (sortOrder === 'asc') return a.modal_price - b.modal_price;
            if (sortOrder === 'alpha') return a.state.localeCompare(b.state);
            return b.modal_price - a.modal_price; // 'desc'
        });

        // Show all eligible states in a scrollable, readable vertical chart
        const statesToRender = displaySorted;

        // Arrival date range & transparency disclosure
        const minDate = data.minDate;
        const maxDate = data.maxDate;
        let dateBadgeHtml = '';
        if (minDate && maxDate) {
            if (minDate === maxDate) {
                dateBadgeHtml = `<span class="state-date-badge"><i class="fas fa-calendar-check" style="color: var(--brand-primary, #16a34a);"></i> Reported Arrival: <strong>${formatArrivalDate(minDate)}</strong></span>`;
            } else {
                dateBadgeHtml = `<span class="state-date-badge" title="Mandi reporting cycles vary by state"><i class="fas fa-calendar-week" style="color: #f59e0b;"></i> Arrival Window: <strong>${formatArrivalDate(minDate)}</strong> &ndash; <strong>${formatArrivalDate(maxDate)}</strong> (State reporting cycles vary)</span>`;
            }
        }

        // Compact Summary Indicators HTML
        let summaryHtml = '';
        if (isAllTied) {
            summaryHtml = `
                <div class="state-summary-grid">
                    <div class="state-summary-box highlight-high">
                        <span class="state-summary-label">
                            <i class="fas fa-scale-balanced" style="color: var(--brand-primary, #16a34a);"></i> Uniform Modal Price
                        </span>
                        <div class="state-summary-val green">
                            ₹${maxPrice.toLocaleString()} <span style="font-size: 0.82rem; font-weight: normal; color: var(--text-muted);">/ quintal</span>
                        </div>
                        <div class="state-summary-sub">
                            All ${totalStatesCount} reporting states report the same modal price
                        </div>
                    </div>

                    <div class="state-summary-box highlight-low">
                        <span class="state-summary-label">
                            <i class="fas fa-equals" style="color: #64748b;"></i> Price Variance
                        </span>
                        <div class="state-summary-val">
                            ₹0 <span style="font-size: 0.82rem; font-weight: normal; color: var(--text-muted);">/ quintal</span>
                        </div>
                        <div class="state-summary-sub">
                            Consistent modal price across states
                        </div>
                    </div>

                    <div class="state-summary-box highlight-count">
                        <span class="state-summary-label">
                            <i class="fas fa-map" style="color: #0284c7;"></i> States With Data
                        </span>
                        <div class="state-summary-val">
                            ${totalStatesCount} States
                        </div>
                        <div class="state-summary-sub">
                            Comparable modal prices for ${escapeHtml(comm)}
                        </div>
                    </div>
                </div>
            `;
        } else {
            const highestArrivalStr = highestStates[0].latest_arrival_date ? formatArrivalDate(highestStates[0].latest_arrival_date) : '';
            const lowestArrivalStr = lowestStates[0].latest_arrival_date ? formatArrivalDate(lowestStates[0].latest_arrival_date) : '';

            summaryHtml = `
                <div class="state-summary-grid">
                    <div class="state-summary-box highlight-high">
                        <span class="state-summary-label">
                            <i class="fas fa-arrow-trend-up" style="color: var(--brand-primary, #16a34a);"></i> Highest Modal Price
                        </span>
                        <div class="state-summary-val green">
                            ₹${maxPrice.toLocaleString()} <span style="font-size: 0.82rem; font-weight: normal; color: var(--text-muted);">/ quintal</span>
                        </div>
                        <div class="state-summary-sub">
                            <strong>${escapeHtml(highestStateNames)}</strong> &bull; Arrival: ${highestArrivalStr || 'Latest'}
                        </div>
                    </div>

                    <div class="state-summary-box highlight-low">
                        <span class="state-summary-label">
                            <i class="fas fa-arrow-trend-down" style="color: #f97316;"></i> Lowest Modal Price
                        </span>
                        <div class="state-summary-val orange">
                            ₹${minPrice.toLocaleString()} <span style="font-size: 0.82rem; font-weight: normal; color: var(--text-muted);">/ quintal</span>
                        </div>
                        <div class="state-summary-sub">
                            <strong>${escapeHtml(lowestStateNames)}</strong> &bull; Arrival: ${lowestArrivalStr || 'Latest'}
                        </div>
                    </div>

                    <div class="state-summary-box highlight-count">
                        <span class="state-summary-label">
                            <i class="fas fa-map" style="color: #0284c7;"></i> States With Data
                        </span>
                        <div class="state-summary-val">
                            ${totalStatesCount} States
                        </div>
                        <div class="state-summary-sub">
                            All eligible state records for ${escapeHtml(comm)}
                        </div>
                    </div>
                </div>
            `;
        }

        // Legend HTML (Green: Highest #16A34A | Light Green: Other #86EFAC | Orange: Lowest #F97316)
        let legendHtml = '';
        if (isAllTied) {
            legendHtml = `
                <div class="state-chart-legend">
                    <span class="state-legend-item">
                        <span class="state-legend-swatch other"></span>
                        <span><strong>Uniform Price:</strong> All ${totalStatesCount} states report ₹${maxPrice.toLocaleString()} / quintal</span>
                    </span>
                </div>
            `;
        } else {
            legendHtml = `
                <div class="state-chart-legend">
                    <span class="state-legend-item">
                        <span class="state-legend-swatch highest"></span>
                        <span><strong>Highest Price:</strong> ${escapeHtml(highestStateNames)} (₹${maxPrice.toLocaleString()})</span>
                    </span>
                    <span class="state-legend-item">
                        <span class="state-legend-swatch other"></span>
                        <span>Other Comparable Prices</span>
                    </span>
                    <span class="state-legend-item">
                        <span class="state-legend-swatch lowest"></span>
                        <span><strong>Lowest Price:</strong> ${escapeHtml(lowestStateNames)} (₹${minPrice.toLocaleString()})</span>
                    </span>
                </div>
            `;
        }

        // Calculate dynamic container min-width for responsive horizontal scrolling
        // Minimum 60px per vertical bar ensures state names and price labels never collide
        const canvasMinWidth = Math.max(680, statesToRender.length * 60 + 80);

        // Chart HTML with Scroll Wrapper, Legend, Y-axis Price Scale, and X-axis States
        const chartSectionHtml = `
            <div class="state-chart-container">
                ${legendHtml}

                <div class="state-chart-scroll-wrapper">
                    <div class="state-chart-canvas-container" style="min-width: ${canvasMinWidth}px; height: 420px;">
                        <canvas id="statePriceBarChart" class="state-chart-canvas" aria-label="State-wise Price Comparison Vertical Bar Chart" role="img"></canvas>
                    </div>
                </div>

                <div class="state-chart-scroll-hint">
                    <i class="fas fa-arrows-left-right"></i> Scroll or swipe horizontally to view all ${totalStatesCount} states
                </div>
            </div>
        `;

        return `
            <div class="state-comparison-card" style="margin-bottom: 2rem;">
                <div class="state-comparison-header">
                    <div class="state-comparison-title-group">
                        <h3><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a);"></i> ${escapeHtml(tr('state_comp_title'))}</h3>
                        <p class="state-comparison-subtitle">${escapeHtml(tr('state_comp_sub'))}</p>
                    </div>
                </div>

                ${filterNoticeHtml}
                ${summaryHtml}

                <div class="state-controls-bar">
                    <div>
                        ${dateBadgeHtml}
                    </div>
                    <div class="state-sort-wrapper">
                        <label for="statePriceSortSelect"><i class="fas fa-arrow-down-wide-short"></i> Sort by:</label>
                        <select id="statePriceSortSelect" class="state-sort-select" onchange="window.trendsSetStateSort(this.value)">
                            <option value="desc" ${sortOrder === 'desc' ? 'selected' : ''}>Highest price first</option>
                            <option value="asc" ${sortOrder === 'asc' ? 'selected' : ''}>Lowest price first</option>
                            <option value="alpha" ${sortOrder === 'alpha' ? 'selected' : ''}>State name A–Z</option>
                        </select>
                    </div>
                </div>

                ${chartSectionHtml}

                <div style="margin-top: 1.25rem; padding-top: 0.85rem; border-top: 1px dashed var(--border-color, #e2e8f0); font-size: 0.78rem; color: var(--text-muted, #64748b); line-height: 1.5;">
                    <i class="fas fa-shield-halved" style="color: var(--brand-primary, #16a34a); margin-right: 0.35rem;"></i>
                    <strong>Comparable Records Disclosure:</strong> State modal prices reflect actual averages of reported modal prices from active mandis for ${escapeHtml(comm)}. Highest (green) and lowest (orange) highlights indicate relative price levels among currently displayed eligible records and do not imply price movements over time. Missing or unverified modal values are strictly excluded from ranking.
                </div>
            </div>
        `;
    }

    function initOrUpdateStateComparisonChart() {
        const canvas = document.getElementById('statePriceBarChart');
        if (!canvas) return;

        if (stateComparisonChartInstance) {
            stateComparisonChartInstance.destroy();
            stateComparisonChartInstance = null;
        }

        if (typeof Chart === 'undefined') {
            if (typeof window.kvLoadChartJs === 'function') {
                window.kvLoadChartJs().then(() => {
                    if (typeof Chart !== 'undefined') initOrUpdateStateComparisonChart();
                }).catch((err) => {
                    console.warn('Chart.js lazy load error for state comparison chart:', err);
                });
                return;
            }
            console.warn('Chart.js not yet loaded for state comparison chart, retrying...');
            setTimeout(initOrUpdateStateComparisonChart, 80);
            return;
        }

        const data = trendsState.stateComparisonData;
        if (!data || !data.states || !Array.isArray(data.states)) return;

        const validStates = data.states.filter(s => s && typeof s.modal_price === 'number' && s.modal_price > 0 && !isNaN(s.modal_price));
        if (validStates.length === 0) return;

        const comm = trendsState.commodity || 'Tomato';

        // Sorting based on active stateSortOrder
        const sortOrder = trendsState.stateSortOrder || 'desc';
        const displaySorted = [...validStates].sort((a, b) => {
            if (sortOrder === 'asc') return a.modal_price - b.modal_price;
            if (sortOrder === 'alpha') return a.state.localeCompare(b.state);
            return b.modal_price - a.modal_price; // 'desc'
        });

        // Show all eligible states
        const statesToRender = displaySorted;

        const labels = statesToRender.map(s => s.state);
        const prices = statesToRender.map(s => s.modal_price);

        const displayedHighestPrice = Math.max(...prices);
        const displayedLowestPrice = Math.min(...prices);
        const isAllTied = displayedHighestPrice === displayedLowestPrice;

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const tickColor = isDark ? '#CBD5E1' : '#334155';
        const gridColor = isDark ? '#2E404B' : '#E2E8F0';

        // Dynamic Color Scheme:
        // Highest price: Green #16A34A (light fill rgba(22, 163, 74, 0.28), solid border #16A34A)
        // Middle-range prices: Light green #86EFAC (light fill rgba(134, 239, 172, 0.32), solid border #86EFAC)
        // Lowest price: Orange #F97316 (light fill rgba(249, 115, 22, 0.28), solid border #F97316)
        // Tie handling: All states get light green #86EFAC if all prices are identical
        const backgroundColors = statesToRender.map(s => {
            if (isAllTied) {
                return isDark ? 'rgba(134, 239, 172, 0.28)' : 'rgba(134, 239, 172, 0.35)';
            }
            if (s.modal_price === displayedHighestPrice) {
                return isDark ? 'rgba(34, 197, 94, 0.35)' : 'rgba(22, 163, 74, 0.28)';
            }
            if (s.modal_price === displayedLowestPrice) {
                return isDark ? 'rgba(249, 115, 22, 0.35)' : 'rgba(249, 115, 22, 0.28)';
            }
            return isDark ? 'rgba(134, 239, 172, 0.28)' : 'rgba(134, 239, 172, 0.35)';
        });

        const borderColors = statesToRender.map(s => {
            if (isAllTied) {
                return '#86EFAC';
            }
            if (s.modal_price === displayedHighestPrice) {
                return isDark ? '#22C55E' : '#16A34A';
            }
            if (s.modal_price === displayedLowestPrice) {
                return isDark ? '#FB923C' : '#F97316';
            }
            return '#86EFAC';
        });

        const maxVal = Math.max(...prices, 1);
        const yMaxSuggested = Math.ceil((maxVal * 1.18) / 500) * 500;

        // Custom inline plugin to display numeric price labels above each vertical bar
        const barValueLabelsPlugin = {
            id: 'stateBarValueLabelsPlugin',
            afterDatasetsDraw(chart) {
                const { ctx } = chart;
                const meta = chart.getDatasetMeta(0);
                if (!meta || !meta.data) return;

                meta.data.forEach((bar, index) => {
                    const val = prices[index];
                    if (val === null || val === undefined || isNaN(val)) return;

                    const isHigh = !isAllTied && val === displayedHighestPrice;
                    const isLow = !isAllTied && val === displayedLowestPrice;

                    ctx.save();
                    ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
                    if (isHigh) {
                        ctx.fillStyle = isDark ? '#4ade80' : '#15803d';
                    } else if (isLow) {
                        ctx.fillStyle = isDark ? '#fb923c' : '#c2410c';
                    } else {
                        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
                    }
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    const formatted = `₹${val.toLocaleString()}`;
                    ctx.fillText(formatted, bar.x, bar.y - 6);
                    ctx.restore();
                });
            }
        };

        const ctx = canvas.getContext('2d');
        stateComparisonChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Modal Price',
                    data: prices,
                    backgroundColor: backgroundColors,
                    borderColor: borderColors,
                    borderWidth: 2,
                    borderRadius: { topLeft: 6, topRight: 6, bottomLeft: 0, bottomRight: 0 },
                    borderSkipped: false,
                    barPercentage: 0.72,
                    categoryPercentage: 0.82
                }]
            },
            options: {
                indexAxis: 'x', // Genuine Vertical Bar Chart
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: {
                        top: 24, // Ample headroom for numeric labels above the highest vertical bar
                        right: 15,
                        bottom: 10,
                        left: 10
                    }
                },
                animation: {
                    duration: 350
                },
                onHover: function (event, elements) {
                    if (event && event.native && event.native.target) {
                        event.native.target.style.cursor = (elements && elements.length > 0) ? 'pointer' : 'default';
                    }
                },
                onClick: function (_event, elements, chart) {
                    if (elements && elements.length > 0 && chart && chart.data && chart.data.labels) {
                        const clickedState = chart.data.labels[elements[0].index];
                        if (clickedState && typeof window.trendsSetState === 'function') {
                            window.trendsSetState(clickedState);
                            setTimeout(() => {
                                const bm = document.getElementById('trendsSection_BestMarkets');
                                if (bm) bm.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }, 250);
                        }
                    }
                },
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
                        titleColor: isDark ? '#f8fafc' : '#0f172a',
                        titleFont: { family: 'Plus Jakarta Sans', size: 13, weight: '700' },
                        bodyColor: isDark ? '#cbd5e1' : '#334155',
                        bodyFont: { family: 'Plus Jakarta Sans', size: 12 },
                        borderColor: isDark ? '#334155' : '#cbd5e1',
                        borderWidth: 1,
                        padding: 12,
                        cornerRadius: 8,
                        boxPadding: 4,
                        callbacks: {
                            title: function (items) {
                                if (!items.length) return '';
                                const index = items[0].dataIndex;
                                return statesToRender[index]?.state || '';
                            },
                            label: function (context) {
                                const index = context.dataIndex;
                                const st = statesToRender[index];
                                const isHigh = !isAllTied && st.modal_price === displayedHighestPrice;
                                const isLow = !isAllTied && st.modal_price === displayedLowestPrice;
                                let statusTag = '';
                                if (isHigh) statusTag = ' (Highest Price)';
                                else if (isLow) statusTag = ' (Lowest Price)';

                                return [
                                    ` Commodity: ${comm}`,
                                    ` Modal Price: ₹${st.modal_price.toLocaleString()} / quintal${statusTag}`,
                                    ` Price Range: ₹${st.min_price.toLocaleString()} – ₹${st.max_price.toLocaleString()} / quintal`,
                                    ` Reporting Mandis: ${st.markets_count} ${st.markets_count === 1 ? 'mandi' : 'mandis'}`,
                                    ` Reported Arrival: ${formatArrivalDate(st.latest_arrival_date)}`
                                ];
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        min: 0,
                        suggestedMax: yMaxSuggested,
                        grid: {
                            color: gridColor,
                            drawBorder: false
                        },
                        ticks: {
                            color: tickColor,
                            font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' },
                            callback: function (val) {
                                return '₹' + val.toLocaleString();
                            }
                        },
                        title: {
                            display: true,
                            text: 'Modal Price (₹ / quintal)',
                            color: tickColor,
                            font: { family: 'Plus Jakarta Sans', size: 11.5, weight: '700' },
                            padding: { bottom: 8 }
                        }
                    },
                    x: {
                        grid: {
                            display: false
                        },
                        ticks: {
                            color: tickColor,
                            font: { family: 'Plus Jakarta Sans', size: 11.5, weight: '700' },
                            maxRotation: 45,
                            minRotation: 20,
                            autoSkip: false
                        }
                    }
                }
            },
            plugins: [barValueLabelsPlugin]
        });
    }

    // -------------------------------------------------------------
    // Section 2: Best Available Markets for Your Crop
    // -------------------------------------------------------------
    function renderBestMarketsSection(markets, commodity, rawMarketsCount) {
        if (!markets || markets.length === 0) {
            const emptyHint = (trendsState.freshOnly && rawMarketsCount > 0)
                ? `All ${rawMarketsCount} reported markets for ${escapeHtml(commodity)} have arrival dates older than 14 days.`
                : `No mandi records found matching your selected crop and location filter. Try choosing "All States" or searching another commodity.`;
            const emptyBtn = (trendsState.freshOnly && rawMarketsCount > 0)
                ? `<button type="button" class="workspace-btn workspace-btn-secondary" style="margin-top: 0.75rem;" onclick="window.trendsToggleFreshOnly()">Include Older Quotes (${rawMarketsCount})</button>`
                : `<button type="button" class="workspace-btn workspace-btn-secondary" style="margin-top: 0.75rem;" onclick="window.trendsResetFilters()">Reset Filters</button>`;
            return `
                <div class="workspace-card" style="margin-bottom: 1.75rem;">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-trophy" style="color: #eab308; margin-right: 0.5rem;"></i> ${escapeHtml(tr('best_markets_for'))} ${escapeHtml(commodity)}</span>
                    </div>
                    <div class="workspace-empty-state" style="padding: 2rem 1rem;">
                        <i class="fas fa-store-slash"></i>
                        <h3>No Reported Markets for ${escapeHtml(commodity)}</h3>
                        <p>${emptyHint}</p>
                        ${emptyBtn}
                    </div>
                </div>
            `;
        }

        const topMarkets = markets.slice(0, 3);

        const cardsHtml = topMarkets.map((m, idx) => {
            const isTop = idx === 0;
            const distKm = getMarketDistance(m);
            const distBadge = distKm !== null ? `<span style="font-size: 0.8rem; color: var(--text-muted);"><i class="fas fa-route"></i> ~${distKm} km</span>` : '';
            const ageDays = getArrivalAgeDays(m.arrival_date);
            const ageBadge = ageDays > 14 ? `<span class="workspace-badge" style="background: rgba(245, 158, 11, 0.14); color: #b45309; font-size: 0.7rem; padding: 2px 6px; margin-left: 0.35rem;">${escapeHtml(tr('older_quote'))} (${ageDays}d)</span>` : '';

            return `
                <div class="best-market-card ${isTop ? 'highest-price' : ''}" data-trends-action="select-market" data-market="${escapeHtml(m.market)}" role="button" tabindex="0">
                    <div class="best-market-rank-badge">
                        ${isTop ? (trendsState.marketSort === 'distance' ? '<i class="fas fa-location-dot"></i> #1 Nearest' : '<i class="fas fa-crown"></i> #1 Highest Modal') : `#${idx + 1} Option`}
                    </div>
                    <div>
                        <strong style="font-size: 1.1rem; color: var(--text-primary); display: block; margin-bottom: 0.2rem; padding-right: 2.5rem;">
                            ${escapeHtml(m.market)}
                        </strong>
                        <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.75rem;">
                            <i class="fas fa-location-dot" style="font-size: 0.75rem; color: var(--brand-primary, #16a34a);"></i> ${escapeHtml(m.district)}, ${escapeHtml(m.state)}
                        </div>
                        <div style="font-size: 1.55rem; font-weight: 800; color: var(--brand-primary, #16a34a); margin-bottom: 0.35rem;">
                            ₹${m.modal_price.toLocaleString()} <span style="font-size: 0.8rem; font-weight: normal; color: var(--text-muted);">/ Quintal</span>
                        </div>
                        <div style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 0.75rem;">
                            Range: ₹${m.min_price.toLocaleString()} &bull; ₹${m.max_price.toLocaleString()}
                        </div>
                    </div>
                    <div style="border-top: 1px dashed var(--border-color, #e2e8f0); padding-top: 0.65rem; display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; gap: 0.35rem; flex-wrap: wrap;">
                        <span style="color: var(--text-muted);"><i class="fas fa-calendar"></i> ${formatArrivalDate(m.arrival_date)}${ageBadge}</span>
                        ${distBadge}
                    </div>
                </div>
            `;
        }).join('');

        const fallbackNoticeHtml = trendsState.autoFallbackNote ? `
            <div class="state-district-notice" style="margin-bottom: 1rem;">
                <i class="fas fa-circle-info" style="font-size: 1.05rem; flex-shrink: 0; color: #0284c7;"></i>
                <div style="flex: 1;">
                    ${escapeHtml(trendsState.autoFallbackNote)}
                </div>
                ${trendsState.state ? `<button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsResetFilters()" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; white-space: nowrap;">Show All India</button>` : ''}
            </div>
        ` : '';

        return `
            <div class="workspace-card" style="margin-bottom: 1.75rem;">
                <div class="workspace-card-title">
                    <span>
                        <i class="fas fa-trophy" style="color: #eab308; margin-right: 0.5rem;"></i>
                        ${escapeHtml(tr('best_markets_for'))} <strong>${escapeHtml(commodity)}</strong>
                    </span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">
                        Ranked by ${trendsState.marketSort === 'distance' ? 'distance' : 'verified modal price'} (${markets.length} markets found)
                    </span>
                </div>
                ${fallbackNoticeHtml}
                <div class="best-markets-grid">
                    ${cardsHtml}
                </div>
                <div style="background: rgba(22, 163, 74, 0.05); border: 1px solid rgba(22, 163, 74, 0.2); border-radius: 8px; padding: 0.75rem 1rem; font-size: 0.85rem; color: var(--text-secondary, #475569); line-height: 1.45;">
                    <i class="fas fa-shield-halved" style="color: var(--brand-primary, #16a34a); margin-right: 0.4rem;"></i>
                    <strong>Ranking Criteria:</strong> Markets are ranked by reported modal price for comparable grades. Higher gross price does not guarantee higher net profit; transport expenses, local commission, and floor grading should be evaluated.
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------
    // Sections 3 & 4: Mandi Price Comparison Visualization & Details Panel
    // -------------------------------------------------------------
    function buildBarListParts(markets, selectedMarket) {
        const q = (trendsState.barSearchQuery || '').trim().toLowerCase();
        const filtered = q
            ? markets.filter(m =>
                (m.market || '').toLowerCase().includes(q) ||
                (m.district || '').toLowerCase().includes(q) ||
                (m.state || '').toLowerCase().includes(q)
            )
            : markets;

        if (filtered.length === 0) {
            return {
                barsHtml: `<div style="padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.9rem;">No mandis match "${escapeHtml(trendsState.barSearchQuery)}".</div>`,
                toggleBtnHtml: '',
                filteredCount: 0
            };
        }

        const maxModalPrice = Math.max(...markets.map(m => m.modal_price || 0), 1);
        const topPriceMarket = [...markets].sort((a, b) => (b.modal_price || 0) - (a.modal_price || 0))[0]?.market;

        // Identify highest estimated net payout across comparable markets when coordinates exist
        let bestNetMarketName = '';
        let bestNetVal = -1;
        const anyHasDist = markets.some(m => getMarketDistance(m) !== null);
        if (anyHasDist) {
            markets.forEach(m => {
                const e = computeMarketEconomics(m);
                if (e.hasDistance && e.net > bestNetVal) {
                    bestNetVal = e.net;
                    bestNetMarketName = m.market;
                }
            });
        }

        const displayLimit = trendsState.showAllBars ? filtered.length : Math.min(6, filtered.length);
        const displayedMarkets = filtered.slice(0, displayLimit);

        const barsHtml = displayedMarkets.map((m) => {
            const isHighest = m.market === topPriceMarket;
            const isBestNet = Boolean(bestNetMarketName && m.market === bestNetMarketName);
            const isSelected = selectedMarket && selectedMarket.market === m.market;
            const isPinned = (trendsState.pinnedCompareMarkets || []).includes(m.market);
            const pct = Math.max(12, Math.round((m.modal_price / maxModalPrice) * 100));
            const ageDays = getArrivalAgeDays(m.arrival_date);
            const ageTag = ageDays > 14 ? `<span class="workspace-badge" style="background: rgba(245, 158, 11, 0.14); color: #b45309; margin-left: 0.35rem; padding: 1px 6px; font-size: 0.68rem;">${ageDays}d old</span>` : '';
            const distKm = getMarketDistance(m);
            const distTag = distKm !== null ? `<span style="font-size: 0.74rem; color: var(--text-muted); margin-left: 0.35rem;">&bull; ~${distKm} km</span>` : '';

            return `
                <div class="horizontal-bar-item ${isSelected ? 'selected' : ''}" data-trends-action="select-market" data-market="${escapeHtml(m.market)}" role="button" tabindex="0" aria-label="${escapeHtml(m.market)}: ₹${m.modal_price}">
                    <div class="horizontal-bar-meta horizontal-bar-meta-split">
                        <div class="horizontal-bar-top-row">
                            <strong class="bar-market-name">${escapeHtml(m.market)}</strong>
                            <span class="price-val">₹${m.modal_price.toLocaleString()}</span>
                        </div>
                        <div class="horizontal-bar-sub-row">
                            <div class="horizontal-bar-badges">
                                <span style="font-size: 0.78rem; color: var(--text-muted);">${escapeHtml(m.district)}${distTag}</span>
                                ${isHighest ? `<span class="workspace-badge workspace-badge-success" style="padding: 1px 6px; font-size: 0.68rem;">${escapeHtml(tr('top_price'))}</span>` : ''}
                                ${isBestNet ? `<span class="workspace-badge" style="background: rgba(2, 132, 199, 0.14); color: #0369a1; padding: 1px 6px; font-size: 0.68rem;"><i class="fas fa-award"></i> ${escapeHtml(tr('best_net'))}</span>` : ''}
                                ${ageTag}
                            </div>
                            <button type="button" class="duel-pin-btn ${isPinned ? 'pinned' : ''}" data-trends-action="toggle-pin" data-market="${escapeHtml(m.market)}" title="Pin for side-by-side Mandi Duel comparison">
                                <i class="fas ${isPinned ? 'fa-check' : 'fa-scale-balanced'}"></i> ${escapeHtml(tr(isPinned ? 'pinned' : 'compare'))}
                            </button>
                        </div>
                    </div>
                    <div class="horizontal-bar-track">
                        <div class="horizontal-bar-fill ${isHighest ? 'highest' : ''}" style="width: ${pct}%;"></div>
                    </div>
                </div>
            `;
        }).join('');

        const toggleBtnHtml = filtered.length > 6 ? `
            <div style="text-align: center; margin-top: 1rem;">
                <button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsToggleAllBars()" style="font-size: 0.85rem; padding: 0.45rem 1rem;">
                    ${trendsState.showAllBars ? `<i class="fas fa-chevron-up"></i> ${escapeHtml(tr('show_fewer'))}` : `<i class="fas fa-chevron-down"></i> ${escapeHtml(tr('view_all'))} ${filtered.length} ${escapeHtml(tr('markets_word'))}`}
                </button>
            </div>
        ` : '';

        return { barsHtml, toggleBtnHtml, filteredCount: filtered.length };
    }

    function renderMandiDuelSection(markets) {
        const pinnedNames = trendsState.pinnedCompareMarkets || [];
        if (pinnedNames.length === 0) return '';

        const pinned = pinnedNames
            .map(name => markets.find(m => m.market === name) || (trendsState.marketsData || []).find(m => m.market === name))
            .filter(Boolean);

        if (pinned.length === 0) return '';

        if (pinned.length === 1) {
            return `
                <div class="mandi-duel-card" style="margin-top: 1.25rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                        <span style="font-size: 0.86rem;">
                            <i class="fas fa-scale-balanced" style="color: var(--brand-primary, #16a34a); margin-right: 0.35rem;"></i>
                            <strong>Mandi Duel:</strong> Pinned <strong>${escapeHtml(pinned[0].market)}</strong> (₹${pinned[0].modal_price.toLocaleString()}/Qtl) — click <strong>${escapeHtml(tr('compare'))}</strong> on any second bar to compare side-by-side.
                        </span>
                        <button type="button" class="workspace-btn workspace-btn-secondary" data-trends-action="clear-duel" style="padding: 0.3rem 0.7rem; font-size: 0.76rem;">Clear</button>
                    </div>
                </div>
            `;
        }

        const [mA, mB] = pinned;
        const eA = computeMarketEconomics(mA);
        const eB = computeMarketEconomics(mB);
        const aWins = eA.net >= eB.net;
        const netDiff = Math.abs(eA.net - eB.net);

        // Compute break-even load when higher-price market also has higher fixed travel cost
        const perQtlNetA = (mA.modal_price || 0) * (1 - eA.feePct / 100);
        const perQtlNetB = (mB.modal_price || 0) * (1 - eB.feePct / 100);
        let verdictHtml = '';
        if (perQtlNetA > perQtlNetB && eA.transportCost > eB.transportCost) {
            const beQtl = Math.ceil((eA.transportCost - eB.transportCost) / (perQtlNetA - perQtlNetB));
            verdictHtml = `<strong>Break-Even Load:</strong> Carry <strong>${beQtl}+ Qtl</strong> to earn more at <strong>${escapeHtml(mA.market)}</strong>; below ${beQtl} Qtl, <strong>${escapeHtml(mB.market)}</strong> leaves more net cash.`;
        } else if (perQtlNetB > perQtlNetA && eB.transportCost > eA.transportCost) {
            const beQtl = Math.ceil((eB.transportCost - eA.transportCost) / (perQtlNetB - perQtlNetA));
            verdictHtml = `<strong>Break-Even Load:</strong> Carry <strong>${beQtl}+ Qtl</strong> to earn more at <strong>${escapeHtml(mB.market)}</strong>; below ${beQtl} Qtl, <strong>${escapeHtml(mA.market)}</strong> leaves more net cash.`;
        } else {
            const winner = aWins ? mA : mB;
            verdictHtml = `<strong>Duel Verdict (${eA.qty} Qtl):</strong> <strong>${escapeHtml(winner.market)}</strong> leads by <strong>₹${netDiff.toLocaleString()}</strong> estimated net payout.`;
        }

        const duelCol = (m, econ, isWinner) => `
            <div class="mandi-duel-col ${isWinner ? 'winner' : ''}">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.4rem;">
                    <strong>${escapeHtml(m.market)}</strong>
                    ${isWinner ? `<span class="workspace-badge workspace-badge-success" style="font-size: 0.68rem;">${escapeHtml(tr('better_net'))}</span>` : ''}
                </div>
                <div style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 0.45rem;">${escapeHtml(m.district)}, ${escapeHtml(m.state)}</div>
                <div style="font-size: 0.84rem; line-height: 1.55;">
                    <div>Modal: <strong>₹${m.modal_price.toLocaleString()}/Qtl</strong></div>
                    <div>${escapeHtml(tr('distance'))}: <strong>${econ.hasDistance ? `~${econ.distKm} km` : 'GPS'}</strong></div>
                    <div>${escapeHtml(tr('est_net'))} (${econ.qty} Qtl): <strong style="color: var(--brand-primary, #16a34a);">₹${econ.net.toLocaleString()}</strong></div>
                </div>
            </div>
        `;

        return `
            <div class="mandi-duel-card" style="margin-top: 1.25rem;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.65rem;">
                    <strong style="font-size: 0.92rem;"><i class="fas fa-scale-balanced" style="color: var(--brand-primary, #16a34a); margin-right: 0.4rem;"></i> ${escapeHtml(tr('duel_title'))}</strong>
                    <button type="button" class="workspace-btn workspace-btn-secondary" data-trends-action="clear-duel" style="padding: 0.25rem 0.65rem; font-size: 0.75rem;">${escapeHtml(tr('clear_duel'))}</button>
                </div>
                <div class="mandi-duel-grid">
                    ${duelCol(mA, eA, aWins)}
                    ${duelCol(mB, eB, !aWins)}
                </div>
                <div style="margin-top: 0.65rem; font-size: 0.82rem; color: var(--text-secondary);">${verdictHtml}</div>
            </div>
        `;
    }

    function renderChartAndDetailsSection(markets, selectedMarket, commodity) {
        if (!markets || markets.length === 0) {
            return '';
        }

        const { barsHtml, toggleBtnHtml } = buildBarListParts(markets, selectedMarket);

        // Group metrics for comparison context
        const sel = selectedMarket || markets[0];
        const sortedByPrice = [...markets].sort((a, b) => (b.modal_price || 0) - (a.modal_price || 0));
        const topPrice = sortedByPrice[0]?.modal_price || sel.modal_price || 0;
        const avgPrice = Math.round(markets.reduce((sum, m) => sum + (m.modal_price || 0), 0) / markets.length);
        const vsAvg = (sel.modal_price || 0) - avgPrice;
        const vsTop = (sel.modal_price || 0) - topPrice;
        const deltaBadge = vsTop === 0
            ? `<span class="workspace-badge workspace-badge-success" style="font-size: 0.74rem;">${escapeHtml(tr('highest_1'))} (${vsAvg >= 0 ? `+₹${vsAvg.toLocaleString()} ${escapeHtml(tr('above_avg'))}` : ''})</span>`
            : `<span class="workspace-badge workspace-badge-info" style="font-size: 0.74rem;">${vsAvg >= 0 ? `+₹${vsAvg.toLocaleString()} ${escapeHtml(tr('above_avg'))}` : `₹${Math.abs(vsAvg).toLocaleString()} ${escapeHtml(tr('below_avg'))}`} &bull; ₹${Math.abs(vsTop).toLocaleString()} ${escapeHtml(tr('below_1'))}</span>`;

        // Range Spectrum Gauge (Min -- Modal -- Max)
        const minP = sel.min_price || sel.modal_price || 0;
        const maxP = sel.max_price || sel.modal_price || 0;
        const markerPct = maxP > minP ? Math.min(95, Math.max(5, Math.round(((sel.modal_price - minP) / (maxP - minP)) * 100))) : 50;
        const perKg = ((sel.modal_price || 0) / 100).toFixed(1);
        const per50Bag = Math.round((sel.modal_price || 0) / 2);

        const econ = computeMarketEconomics(sel);
        const readiness = getMarketReadiness(sel, avgPrice);
        const mapsUrl = (sel.latitude && sel.longitude)
            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${sel.latitude},${sel.longitude}`)}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${sel.market}, ${sel.district}, ${sel.state}`)}`;

        // 1-click quick duel rival: #1 Top Price (if inspecting another market) OR nearest/2nd market (if inspecting #1)
        const topMarketObj = sortedByPrice[0];
        let quickDuelRival = null;
        let quickDuelLabel = '';
        if (markets.length > 1) {
            if (topMarketObj && topMarketObj.market !== sel.market) {
                quickDuelRival = topMarketObj;
                quickDuelLabel = `${tr('compare')} vs #1`;
            } else {
                const others = markets.filter(m => m.market !== sel.market);
                const nearestOther = others.filter(m => getMarketDistance(m) !== null).sort((a, b) => getMarketDistance(a) - getMarketDistance(b))[0];
                quickDuelRival = nearestOther || others[0];
                quickDuelLabel = nearestOther ? `${tr('compare')} ${tr('vs_nearest')}` : `${tr('compare')} vs #2`;
            }
        }

        const presetLoads = [
            { qtl: 5, label: tr('preset_5') },
            { qtl: 15, label: tr('preset_15') },
            { qtl: 50, label: tr('preset_50') }
        ];
        const presetChipsHtml = presetLoads.map(p => `
            <button type="button" class="calc-preset-chip ${Math.round(econ.qty) === p.qtl ? 'active' : ''}" data-trends-action="set-qty" data-qty="${p.qtl}">${escapeHtml(p.label)}</button>
        `).join('');

        const metaCards = [
            { k: tr('commodity'), v: sel.commodity || commodity },
            { k: tr('variety'), v: sel.variety || 'Standard / FAQ' },
            { k: tr('min_max'), v: `₹${sel.min_price.toLocaleString()} – ₹${sel.max_price.toLocaleString()}` },
            { k: tr('arrival_date'), v: formatArrivalDate(sel.arrival_date) }
        ];
        if (econ.hasDistance) {
            metaCards.push({ k: tr('distance'), v: `~${econ.distKm} km (${econ.tripMult === 2 ? '2×' : '1-way'})` });
        }

        const activeTab = trendsState.detailPanelTab === 'calculator' ? 'calculator' : 'overview';

        const tabBodyHtml = activeTab === 'calculator'
            ? `
                <div style="margin: 0.15rem 0 0.75rem; padding: 0.7rem 0.8rem; border-radius: 10px; background: rgba(22, 163, 74, 0.06); border: 1px solid rgba(22, 163, 74, 0.18);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.45rem;">
                        <span style="font-size: 0.78rem; font-weight: 700; color: var(--brand-primary, #16a34a);">
                            <i class="fas fa-truck-fast"></i> ${escapeHtml(tr('net_estimator'))}
                        </span>
                        <label style="font-size: 0.74rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 0.3rem; cursor: pointer;">
                            <input type="checkbox" id="trendsCalcRoundTrip" ${trendsState.calcRoundTrip ? 'checked' : ''} onchange="window.trendsUpdateNetCalc()"> ${escapeHtml(tr('round_trip'))}
                        </label>
                    </div>
                    <div class="calc-preset-row">
                        ${presetChipsHtml}
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 0.45rem; margin-bottom: 0.5rem;">
                        <label style="font-size: 0.72rem; color: var(--text-muted);">
                            ${escapeHtml(tr('qty_qtl'))}
                            <input type="number" id="trendsCalcQty" min="1" max="500" value="${econ.qty}" oninput="window.trendsUpdateNetCalc()" style="width: 100%; margin-top: 2px; padding: 0.34rem 0.45rem; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-surface, #ffffff); color: var(--text-primary, #0f172a); font-size: 0.83rem;">
                        </label>
                        <label style="font-size: 0.72rem; color: var(--text-muted);">
                            ${escapeHtml(tr('transport_km'))}
                            <input type="number" id="trendsCalcRate" min="0" max="500" value="${econ.rateKm}" oninput="window.trendsUpdateNetCalc()" style="width: 100%; margin-top: 2px; padding: 0.34rem 0.45rem; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-surface, #ffffff); color: var(--text-primary, #0f172a); font-size: 0.83rem;">
                        </label>
                        <label style="font-size: 0.72rem; color: var(--text-muted);">
                            ${escapeHtml(tr('fee_pct'))}
                            <input type="number" id="trendsCalcFee" min="0" max="25" step="0.5" value="${econ.feePct}" oninput="window.trendsUpdateNetCalc()" style="width: 100%; margin-top: 2px; padding: 0.34rem 0.45rem; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-surface, #ffffff); color: var(--text-primary, #0f172a); font-size: 0.83rem;">
                        </label>
                    </div>
                    <div id="trendsNetCalcOutput" data-modal="${sel.modal_price || 0}" data-dist="${econ.hasDistance ? econ.distKm : ''}" style="font-size: 0.8rem; display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
                        ${renderNetCalcSummaryHtml(econ)}
                    </div>
                </div>
            `
            : `
                <div class="detail-meta-grid">
                    ${metaCards.map(mc => `<div class="detail-meta-cell"><span>${escapeHtml(mc.k)}</span><strong>${escapeHtml(mc.v)}</strong></div>`).join('')}
                </div>
                <div class="net-preview-strip">
                    <span><i class="fas fa-wallet" style="color: var(--brand-primary, #16a34a); margin-right: 0.3rem;"></i> ${escapeHtml(tr('est_net'))} (${econ.qty} Qtl): <strong style="color: var(--brand-primary, #16a34a);">₹${econ.net.toLocaleString()}</strong></span>
                    <button type="button" class="inline-gps-link" data-trends-action="detail-tab" data-tab="calculator">${escapeHtml(tr('customize'))} &rarr;</button>
                </div>
            `;

        const detailsPanelHtml = `
            <div class="market-detail-panel">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; margin-bottom: 0.45rem;">
                    <div>
                        <span style="font-size: 0.72rem; font-weight: 700; color: var(--brand-primary, #16a34a); text-transform: uppercase; letter-spacing: 0.5px;">${escapeHtml(tr('selected_market'))}</span>
                        <h4 style="font-size: 1.15rem; font-weight: 700; color: var(--text-primary); margin: 0.12rem 0;">${escapeHtml(sel.market)}</h4>
                        <span style="font-size: 0.82rem; color: var(--text-muted);">${escapeHtml(sel.district)}, ${escapeHtml(sel.state)}</span>
                    </div>
                    <div style="display: flex; gap: 0.35rem; flex-shrink: 0;">
                        <button type="button" id="trendsListenBtn" class="workspace-btn workspace-btn-secondary" data-trends-action="speak-market" data-market="${escapeHtml(sel.market)}" style="padding: 0.32rem 0.55rem; font-size: 0.75rem;" title="Read summary aloud">
                            <i class="fas fa-volume-high"></i> ${escapeHtml(tr('listen'))}
                        </button>
                        <button type="button" id="trendsShareBtn" class="workspace-btn workspace-btn-secondary" data-trends-action="share-market" data-market="${escapeHtml(sel.market)}" style="padding: 0.32rem 0.55rem; font-size: 0.75rem;" title="Share rate card">
                            <i class="fas fa-share-nodes"></i> ${escapeHtml(tr('share'))}
                        </button>
                    </div>
                </div>

                <div style="margin-bottom: 0.55rem; display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
                    <span class="workspace-badge workspace-badge-${readiness.tone}" style="font-size: 0.72rem;"><i class="fas ${readiness.icon}"></i> ${escapeHtml(readiness.label)}</span>
                    ${quickDuelRival ? `<button type="button" class="duel-pin-btn" data-trends-action="quick-duel" data-market="${escapeHtml(quickDuelRival.market)}"><i class="fas fa-bolt"></i> ${escapeHtml(quickDuelLabel)}</button>` : ''}
                </div>

                <div class="detail-price-hero" style="padding: 0.85rem 1rem; margin-bottom: 0.7rem;">
                    <div class="price-big" style="font-size: 1.7rem;">₹${sel.modal_price.toLocaleString()}</div>
                    <div class="price-unit">${escapeHtml(tr('modal_unit'))} &bull; ₹${perKg}/kg &bull; ₹${per50Bag.toLocaleString()}/50kg bag</div>
                    <div style="margin-top: 0.35rem;">${deltaBadge}</div>
                    <div class="price-spectrum-wrap" title="Modal position between Min and Max">
                        <div class="price-spectrum-labels">
                            <span>Min ₹${minP.toLocaleString()}</span>
                            <span>Modal ₹${sel.modal_price.toLocaleString()}</span>
                            <span>Max ₹${maxP.toLocaleString()}</span>
                        </div>
                        <div class="price-spectrum-track">
                            <div class="price-spectrum-dot" style="left: ${markerPct}%;"></div>
                        </div>
                    </div>
                </div>

                <div class="detail-segmented-tabs" role="tablist">
                    <button type="button" class="detail-seg-btn ${activeTab === 'overview' ? 'active' : ''}" data-trends-action="detail-tab" data-tab="overview" role="tab" aria-selected="${activeTab === 'overview'}">
                        <i class="fas fa-circle-info"></i> ${escapeHtml(tr('overview_tab'))}
                    </button>
                    <button type="button" class="detail-seg-btn ${activeTab === 'calculator' ? 'active' : ''}" data-trends-action="detail-tab" data-tab="calculator" role="tab" aria-selected="${activeTab === 'calculator'}">
                        <i class="fas fa-calculator"></i> ${escapeHtml(tr('net_estimator'))}
                    </button>
                </div>

                ${tabBodyHtml}

                <button type="button" class="workspace-btn workspace-btn-primary" style="width: 100%; padding: 0.55rem;" data-trends-action="view-table" data-market="${escapeHtml(sel.market)}">
                    <i class="fas fa-table-cells"></i> ${escapeHtml(tr('view_in_table'))}
                </button>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem; margin-top: 0.45rem;">
                    <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="workspace-btn workspace-btn-secondary" style="text-align: center; justify-content: center; text-decoration: none; font-size: 0.78rem; padding: 0.4rem 0.55rem;">
                        <i class="fas fa-diamond-turn-right"></i> ${escapeHtml(tr('directions'))}
                    </a>
                    <button type="button" class="workspace-btn workspace-btn-secondary" data-trends-action="open-alerts" style="font-size: 0.78rem; padding: 0.4rem 0.55rem;">
                        <i class="fas fa-bell"></i> ${escapeHtml(tr('set_alert'))}
                    </button>
                </div>
            </div>
        `;

        return `
            <div class="workspace-card" style="margin-bottom: 1.75rem;">
                <div class="workspace-card-title">
                    <span><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> ${escapeHtml(tr('comp_details_title'))}</span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">${escapeHtml(tr('click_bar_hint'))}</span>
                </div>

                <div class="comparison-split-layout">
                    <!-- Left: Inline Search + Horizontal Bar Chart + Mandi Duel -->
                    <div>
                        <div class="bar-search-row">
                            <span style="font-size: 0.86rem; color: var(--text-muted);">
                                ${escapeHtml(tr('comparing_word'))} ${markets.length} ${escapeHtml(tr('available_mandis'))}
                            </span>
                            <input type="text" id="trendsBarSearchInput" value="${escapeHtml(trendsState.barSearchQuery)}" placeholder="${escapeHtml(tr('filter_bars_ph'))}" oninput="window.trendsFilterBarList(this.value)" class="bar-filter-input" aria-label="${escapeHtml(tr('filter_bars_ph'))}">
                        </div>
                        <div id="trendsBarListWrap" class="horizontal-bar-list">
                            ${barsHtml}
                        </div>
                        <div id="trendsBarToggleWrap">
                            ${toggleBtnHtml}
                        </div>
                        <div id="trendsMandiDuelWrap">
                            ${renderMandiDuelSection(markets)}
                        </div>
                    </div>

                    <!-- Right: Selected Market Details Panel -->
                    <div>
                        ${detailsPanelHtml}
                    </div>
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------
    // Section 5: Historical Price Trends
    // -------------------------------------------------------------
    function renderHistoricalTrendsSection(history, commodity) {
        const scopeBadge = `<span class="workspace-badge workspace-badge-info" style="font-weight: 600;">${escapeHtml(trendsState.historyScopeLabel || 'All India')}</span>`;
        if (!history || history.length === 0) {
            return `
                <div class="workspace-card" style="margin-bottom: 1.75rem;">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-chart-line" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> ${escapeHtml(tr('hist_movement_title'))} <strong>${escapeHtml(commodity)}</strong></span>
                        ${scopeBadge}
                    </div>
                    <div class="workspace-empty-state" style="padding: 2rem 1rem;">
                        <i class="fas fa-clock-rotate-left"></i>
                        <h3>No Historical Observations Yet</h3>
                        <p>No historical records exist for ${escapeHtml(commodity)} across past dates. As ongoing morning synchronizations proceed, multi-date trajectories will appear automatically.</p>
                    </div>
                </div>
            `;
        }

        if (history.length === 2) {
            const firstObs = history[0];
            const lastObs = history[history.length - 1];
            const diff = Math.round(lastObs.modal_price - firstObs.modal_price);
            const pct = firstObs.modal_price > 0 ? ((diff / firstObs.modal_price) * 100).toFixed(1) : 0;
            const isPos = diff >= 0;

            const changePill = isPos
                ? `<span class="workspace-badge workspace-badge-success"><i class="fas fa-arrow-trend-up"></i> +${pct}% (+₹${diff} / Qtl)</span>`
                : `<span class="workspace-badge workspace-badge-danger"><i class="fas fa-arrow-trend-down"></i> ${pct}% (₹${diff} / Qtl)</span>`;

            return `
                <div class="workspace-card" style="margin-bottom: 1.75rem;">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-chart-line" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> ${escapeHtml(tr('hist_movement_title'))} <strong>${escapeHtml(commodity)}</strong></span>
                        <div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap;">${scopeBadge} ${changePill}</div>
                    </div>

                    <!-- 2-Date Side-by-Side Comparison -->
                    <div class="workspace-comparison-grid">
                        <div class="workspace-comparison-card">
                            <div class="workspace-comparison-date">Earlier Arrival (${formatArrivalDate(firstObs.date)})</div>
                            <div class="workspace-comparison-price">₹${firstObs.modal_price.toLocaleString()} <span style="font-size: 0.85rem; font-weight: normal; color: var(--text-muted);">/ Qtl</span></div>
                            <div class="workspace-comparison-meta">
                                <span>Min: ₹${firstObs.min_price.toLocaleString()}</span>
                                <span>Max: ₹${firstObs.max_price.toLocaleString()}</span>
                            </div>
                        </div>
                        <div class="workspace-comparison-card" style="border-color: var(--brand-primary, #16a34a);">
                            <div class="workspace-comparison-date" style="color: var(--brand-primary, #16a34a);">Latest Arrival (${formatArrivalDate(lastObs.date)})</div>
                            <div class="workspace-comparison-price">₹${lastObs.modal_price.toLocaleString()} <span style="font-size: 0.85rem; font-weight: normal; color: var(--text-muted);">/ Qtl</span></div>
                            <div class="workspace-comparison-meta">
                                <span>Min: ₹${lastObs.min_price.toLocaleString()}</span>
                                <span>Max: ₹${lastObs.max_price.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>

                    <div style="background: rgba(22, 163, 74, 0.05); border: 1px solid rgba(22, 163, 74, 0.2); border-radius: 8px; padding: 0.75rem 1rem; font-size: 0.85rem; color: var(--text-secondary); line-height: 1.45;">
                        <i class="fas fa-circle-info" style="color: var(--brand-primary, #16a34a); margin-right: 0.4rem;"></i>
                        <strong>Historical Observation:</strong> Comparing modal prices across the 2 distinct arrival dates recorded in the database. Krishi Vaani presents authentic observation points without artificial interpolation.
                    </div>
                </div>
            `;
        }

        // Multiple historical dates (table & summary)
        const rows = history.map(h => `
            <tr>
                <td><strong>${formatArrivalDate(h.date)}</strong></td>
                <td style="font-weight: 700; color: var(--brand-primary, #16a34a);">₹${h.modal_price.toLocaleString()}</td>
                <td style="color: var(--text-muted);">₹${h.min_price.toLocaleString()}</td>
                <td style="color: var(--text-muted);">₹${h.max_price.toLocaleString()}</td>
                <td><span class="workspace-badge workspace-badge-info">Verified Arrival</span></td>
            </tr>
        `).join('');

        return `
            <div class="workspace-card" style="margin-bottom: 1.75rem;">
                <div class="workspace-card-title">
                    <span><i class="fas fa-chart-line" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Historical Price Trajectory: <strong>${escapeHtml(commodity)}</strong></span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">${history.length} Distinct Arrival Dates</span>
                </div>
                <div class="workspace-table-responsive">
                    <table class="workspace-table">
                        <thead>
                            <tr>
                                <th>Arrival Date</th>
                                <th>Modal Price (Average)</th>
                                <th>Min Price</th>
                                <th>Max Price</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------
    // Section 6: What This Means for You — Actionable Insights
    // -------------------------------------------------------------
    function renderActionableInsightsSection(markets, commodity, selectedMarket) {
        if (!markets || markets.length === 0) return '';

        const highest = markets[0];
        const lowest = markets[markets.length - 1];
        const priceSpread = Math.max(0, (highest.modal_price || 0) - (lowest.modal_price || 0));
        const sel = selectedMarket || highest;

        const insights = [
            `<strong>Top Reported Price:</strong> <span><strong>${escapeHtml(highest.market)}</strong> currently reports the highest modal price of <strong>₹${highest.modal_price.toLocaleString()} / Quintal</strong> for ${escapeHtml(commodity)} among the ${markets.length} comparable markets displayed.</span>`,
            `<strong>Market Price Spread:</strong> <span>There is a spread of <strong>₹${priceSpread.toLocaleString()} / Quintal</strong> between the highest (₹${highest.modal_price.toLocaleString()}) and lowest (₹${lowest.modal_price.toLocaleString()}) reported markets in this group.</span>`,
            `<strong>Arrival Freshness:</strong> <span>Reported prices reflect arrivals dated <strong>${formatArrivalDate(sel.arrival_date)}</strong>. Always confirm live auction gate rates with local APMC commission agents before transporting crops.</span>`,
            `<strong>Transport & Net Return Factor:</strong> <span>Evaluate round-trip diesel/trucking expenses, weighing/unloading fees, and commission rates against the price difference. A ₹200/Qtl higher price in a distant mandi may be consumed by transport costs for smaller loads.</span>`,
            `<strong>Quality & Grading:</strong> <span>Prices reflect Fair Average Quality (FAQ) produce. Produce sorting, moisture percentage, and physical cleanliness determine your final realized price at the mandi floor.</span>`
        ];

        const listItemsHtml = insights.map(item => `
            <li class="insights-item">
                <i class="fas fa-circle-check"></i>
                <div>${item}</div>
            </li>
        `).join('');

        return `
            <div class="insights-card">
                <div class="workspace-card-title" style="margin-bottom: 0.85rem;">
                    <span><i class="fas fa-lightbulb" style="color: #eab308; margin-right: 0.5rem;"></i> ${escapeHtml(tr('insights_title'))}</span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">Fact-based market takeaways for agricultural decision-making</span>
                </div>
                <ul class="insights-list">
                    ${listItemsHtml}
                </ul>
            </div>
        `;
    }

    // Calculate distance helper
    function getMarketDistance(market) {
        if (!market || !market.latitude || !market.longitude) return null;
        const loc = trendsState.farmerLocation;
        if (!loc || !loc.lat || !loc.lon) return null;
        return calculateDistanceKm(loc.lat, loc.lon, market.latitude, market.longitude);
    }

    // -------------------------------------------------------------
    // Global Event Handlers for Trends Dashboard
    // -------------------------------------------------------------
    window.trendsSetCrop = function (crop) {
        if (!crop) return;
        trendsState.commodity = crop.trim();
        trendsState.autoFallbackNote = '';
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        saveMandiFilterPreferences();
        fetchTrendsMarketData();
    };

    window.trendsSetState = async function (state) {
        trendsState.state = state;
        trendsState.district = ''; // Reset district when state changes
        trendsState.locationAutoApplied = false;
        trendsState.autoFallbackNote = '';
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        saveMandiFilterPreferences();
        await fetchDistrictSuggestions(state);
        fetchTrendsMarketData();
    };

    window.trendsSetDistrict = function (district) {
        trendsState.district = district.trim();
        trendsState.locationAutoApplied = false;
        trendsState.autoFallbackNote = '';
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        saveMandiFilterPreferences();
        fetchTrendsMarketData();
    };

    window.trendsApplyFilters = function () {
        const cropInput = document.getElementById('trendsCommodityInput');
        const stateSelect = document.getElementById('trendsStateSelect');
        const distInput = document.getElementById('trendsDistrictInput');

        if (cropInput && cropInput.value) trendsState.commodity = cropInput.value.trim();
        if (stateSelect) trendsState.state = stateSelect.value;
        if (distInput) trendsState.district = distInput.value.trim();

        trendsState.locationAutoApplied = false;
        trendsState.autoFallbackNote = '';
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        saveMandiFilterPreferences();
        fetchTrendsMarketData();
    };

    window.trendsResetFilters = function () {
        trendsState.commodity = 'Tomato';
        trendsState.state = '';
        trendsState.district = '';
        trendsState.availableDistricts = [];
        trendsState.locationAutoApplied = false;
        trendsState.hasAppliedInitialLocation = true;
        trendsState.autoFallbackNote = '';
        trendsState.freshOnly = false;
        trendsState.marketSort = 'price';
        trendsState.barSearchQuery = '';
        trendsState.pinnedCompareMarkets = [];
        trendsState.calcRoundTrip = false;
        trendsState.calcFeePct = 0;
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        trendsState.stateSortOrder = 'desc';
        saveMandiFilterPreferences();
        fetchTrendsMarketData();
    };

    window.trendsToggleFreshOnly = function () {
        trendsState.freshOnly = !trendsState.freshOnly;
        trendsState.showAllBars = false;
        saveMandiFilterPreferences();
        renderFullPriceTrendsView();
    };

    window.trendsSetMarketSort = function (sortMode) {
        trendsState.marketSort = sortMode === 'distance' ? 'distance' : 'price';
        trendsState.showAllBars = false;
        saveMandiFilterPreferences();
        renderFullPriceTrendsView();
    };

    function renderNetCalcSummaryHtml(econ) {
        const gpsLink = `<button type="button" class="inline-gps-link" onclick="window.trendsUseGPS()">${escapeHtml(tr('enable_gps_cost'))}</button>`;
        return `
            <span>${escapeHtml(tr('gross_lbl'))}: <strong>₹${econ.gross.toLocaleString()}</strong>${econ.feeCost > 0 ? ` &minus; ₹${econ.feeCost.toLocaleString()} ${escapeHtml(tr('fee_word'))}` : ''}${econ.hasDistance ? ` &minus; ₹${econ.transportCost.toLocaleString()} (${econ.distKm} km${econ.tripMult === 2 ? ' &times;2' : ''})` : ` (${gpsLink})`}</span>
            <strong style="color: var(--brand-primary, #16a34a); font-size: 0.92rem;">${escapeHtml(tr('net_lbl'))}: ₹${econ.net.toLocaleString()}</strong>
        `;
    }

    function refreshBarListAndDuelDom() {
        const activeMarkets = getFilteredSortedMarkets();
        const { barsHtml, toggleBtnHtml } = buildBarListParts(activeMarkets, trendsState.selectedMarket);
        const listEl = document.getElementById('trendsBarListWrap');
        const toggleEl = document.getElementById('trendsBarToggleWrap');
        const duelEl = document.getElementById('trendsMandiDuelWrap');
        if (listEl) listEl.innerHTML = barsHtml;
        if (toggleEl) toggleEl.innerHTML = toggleBtnHtml;
        if (duelEl) duelEl.innerHTML = renderMandiDuelSection(activeMarkets);
    }

    window.trendsFilterBarList = function (queryStr) {
        trendsState.barSearchQuery = String(queryStr || '');
        refreshBarListAndDuelDom();
    };

    window.trendsUpdateNetCalc = function () {
        const qtyInput = document.getElementById('trendsCalcQty');
        const rateInput = document.getElementById('trendsCalcRate');
        const feeInput = document.getElementById('trendsCalcFee');
        const roundCheck = document.getElementById('trendsCalcRoundTrip');
        const outEl = document.getElementById('trendsNetCalcOutput');

        trendsState.calcQuantityQtl = Math.max(1, parseFloat(qtyInput?.value) || 1);
        trendsState.calcTransportPerKm = Math.max(0, parseFloat(rateInput?.value) || 0);
        trendsState.calcFeePct = Math.min(25, Math.max(0, parseFloat(feeInput?.value) || 0));
        trendsState.calcRoundTrip = Boolean(roundCheck && roundCheck.checked);

        document.querySelectorAll('.calc-preset-chip').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.getAttribute('data-qty'), 10) === Math.round(trendsState.calcQuantityQtl));
        });

        const sel = trendsState.selectedMarket || getFilteredSortedMarkets()[0];
        if (outEl && sel) {
            outEl.innerHTML = renderNetCalcSummaryHtml(computeMarketEconomics(sel));
        }

        refreshBarListAndDuelDom();
    };

    window.trendsSetStateSort = function (order) {
        trendsState.stateSortOrder = order;
        const el = document.getElementById('trendsSection_StateComparison');
        if (el) {
            el.innerHTML = renderStateWisePriceComparisonSection(trendsState.commodity);
            initOrUpdateStateComparisonChart();
        }
    };

    window.trendsToggleAllStates = function () {
        trendsState.showAllStates = !trendsState.showAllStates;
        const el = document.getElementById('trendsSection_StateComparison');
        if (el) {
            el.innerHTML = renderStateWisePriceComparisonSection(trendsState.commodity);
            initOrUpdateStateComparisonChart();
        }
    };

    function setListenBtnState(mode) {
        const btn = document.getElementById('trendsListenBtn');
        if (!btn) return;
        const active = mode === 'loading' || mode === 'playing' || mode === true;
        btn.classList.toggle('active-speaking', active);
        if (mode === 'loading') {
            btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${escapeHtml(tr('listen'))}`;
        } else if (active) {
            btn.innerHTML = `<i class="fas fa-stop"></i> ${escapeHtml(tr('stop_btn'))}`;
        } else {
            btn.innerHTML = `<i class="fas fa-volume-high"></i> ${escapeHtml(tr('listen'))}`;
        }
    }

    function buildLocalizedSpeechSummary(m, commodity, econ, lang) {
        const comm = m.commodity || commodity;
        const mkt = m.market;
        const dist = m.district;
        const modal = m.modal_price;
        const minP = m.min_price;
        const maxP = m.max_price;
        const qty = econ.qty;
        const net = econ.net;

        switch (lang) {
            case 'hi':
                return `${dist} की ${mkt} मंडी में ${comm} का मॉडल भाव ${modal} रुपये प्रति क्विंटल है। न्यूनतम ${minP} से अधिकतम ${maxP} रुपये। ${qty} क्विंटल का अनुमानित शुद्ध लाभ ${net} रुपये है।`;
            case 'kn':
                return `${dist} ಜಿಲ್ಲೆಯ ${mkt} ಮಂಡಿಯಲ್ಲಿ ${comm} ಮಾದರಿ ಬೆಲೆ ಪ್ರತಿ ಕ್ವಿಂಟಾಲ್‌ಗೆ ${modal} ರೂಪಾಯಿ. ಕನಿಷ್ಠ ${minP} ರಿಂದ ಗರಿಷ್ಠ ${maxP} ರೂಪಾಯಿ. ${qty} ಕ್ವಿಂಟಾಲ್‌ಗೆ ಅಂದಾಜು ನಿವ್ವಳ ಆದಾಯ ${net} ರೂಪಾಯಿ.`;
            case 'te':
                return `${dist} లోని ${mkt} మండీలో ${comm} మోడల్ ధర క్వింటాల్‌కు ${modal} రూపాయలు. కనిష్టం ${minP} నుండి గరిష్టం ${maxP} రూపాయలు. ${qty} క్వింటాళ్లకు అంచనా నికర ఆదాయం ${net} రూపాయలు.`;
            case 'ta':
                return `${dist} மாவட்டத்தில் உள்ள ${mkt} சந்தையில் ${comm} மாதிரி விலை குவிண்டாலுக்கு ${modal} ரூபாய். குறைந்தபட்சம் ${minP} முதல் அதிகபட்சம் ${maxP} ரூபாய். ${qty} குவிண்டாலுக்கு மதிப்பீட்டு நிகர வருமானம் ${net} ரூபாய்.`;
            case 'ml':
                return `${dist} ജില്ലയിലെ ${mkt} വിപണിയിൽ ${comm} ശരാശരി വില ക്വിന്റലിന് ${modal} രൂപയാണ്. കുറഞ്ഞത് ${minP} മുതൽ കൂടിയത് ${maxP} രൂപ വരെ. ${qty} ക്വിന്റലിന് അറ്റ വരുമാനം ${net} രൂപ.`;
            default:
                return `${comm} at ${mkt}, ${dist}. Modal price ${modal} rupees per quintal. Range ${minP} to ${maxP} rupees. Estimated net payout for ${qty} quintals is ${net} rupees.`;
        }
    }

    function pickSpeechVoice(lang) {
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        if (!voices || voices.length === 0) return null;
        const target = `${lang}-in`;
        return voices.find(v => (v.lang || '').toLowerCase() === target)
            || voices.find(v => (v.lang || '').toLowerCase().startsWith(lang.toLowerCase() + '-'))
            || voices.find(v => (v.lang || '').toLowerCase().startsWith(lang.toLowerCase()))
            || null;
    }

    function speakMarketSummary(marketName) {
        const activeMarkets = getFilteredSortedMarkets();
        const m = activeMarkets.find(x => x.market === marketName) || trendsState.marketsData.find(x => x.market === marketName);
        if (!m) return;
        const econ = computeMarketEconomics(m);
        const lang = localStorage.getItem('krishiLang') || 'en';
        const text = buildLocalizedSpeechSummary(m, trendsState.commodity, econ, lang);
        const btn = document.getElementById('trendsListenBtn');
        const idleHtml = `<i class="fas fa-volume-high"></i> ${escapeHtml(tr('listen'))}`;
        const stopHtml = `<i class="fas fa-stop"></i> ${escapeHtml(tr('stop_btn'))}`;

        if (window.KrishiVoice && typeof window.KrishiVoice.speak === 'function') {
            window.KrishiVoice.speak({
                text,
                lang,
                buttonEl: btn,
                idleHtml,
                stopHtml,
                onStateChange: (mode) => setListenBtnState(mode)
            });
            return;
        }

        if (!('speechSynthesis' in window)) {
            alert('Voice readout is not supported in this browser.');
            return;
        }
        if (window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
            setListenBtnState(false);
            return;
        }
        const langMap = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', te: 'te-IN', ta: 'ta-IN', ml: 'ml-IN' };
        const matchedVoice = pickSpeechVoice(lang);
        const speechLang = (matchedVoice || lang === 'en') ? lang : 'en';
        const fallbackText = buildLocalizedSpeechSummary(m, trendsState.commodity, econ, speechLang);
        const utter = new SpeechSynthesisUtterance(fallbackText);
        if (matchedVoice && typeof SpeechSynthesisVoice !== 'undefined' && matchedVoice instanceof SpeechSynthesisVoice) {
            try { utter.voice = matchedVoice; } catch (e) {}
        }
        utter.lang = matchedVoice && matchedVoice.lang ? matchedVoice.lang : (langMap[speechLang] || 'en-IN');
        utter.rate = 0.94;
        utter.onstart = () => setListenBtnState('playing');
        utter.onend = () => setListenBtnState('idle');
        utter.onerror = () => setListenBtnState('idle');
        setListenBtnState('playing');
        window.speechSynthesis.speak(utter);
    }

    async function shareMarketRateCard(marketName, btnEl) {
        const activeMarkets = getFilteredSortedMarkets();
        const m = activeMarkets.find(x => x.market === marketName) || trendsState.marketsData.find(x => x.market === marketName);
        if (!m) return;
        const econ = computeMarketEconomics(m);
        const summary = `${m.commodity || trendsState.commodity} Rate @ ${m.market} (${m.district}, ${m.state}):\nModal ₹${m.modal_price.toLocaleString()}/Qtl | Range ₹${m.min_price.toLocaleString()}-₹${m.max_price.toLocaleString()}\nArrival: ${formatArrivalDate(m.arrival_date)} | Est. Net (${econ.qty} Qtl): ₹${econ.net.toLocaleString()}\n— via Krishi Vaani`;

        if (navigator.share) {
            try {
                await navigator.share({ title: `${m.market} Mandi Rate`, text: summary });
                return;
            } catch (e) { }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(summary);
                if (btnEl) {
                    const orig = btnEl.innerHTML;
                    btnEl.innerHTML = '<i class="fas fa-check"></i> Copied';
                    setTimeout(() => { btnEl.innerHTML = orig; }, 1800);
                }
                return;
            } catch (e) { }
        }
        window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
    }

    function togglePinCompareMarket(marketName) {
        const pinned = [...(trendsState.pinnedCompareMarkets || [])];
        const idx = pinned.indexOf(marketName);
        if (idx !== -1) {
            pinned.splice(idx, 1);
        } else {
            if (pinned.length >= 2) pinned.shift();
            pinned.push(marketName);
        }
        trendsState.pinnedCompareMarkets = pinned;
        refreshBarListAndDuelDom();
    }

    function bindTrendsDelegatedEvents(container) {
        if (!container || container.dataset.trendsBound === '1') return;
        container.dataset.trendsBound = '1';

        const handleAction = (el) => {
            const action = el.getAttribute('data-trends-action');
            const marketName = el.getAttribute('data-market');
            if (action === 'toggle-pin' && marketName) {
                togglePinCompareMarket(marketName);
            } else if (action === 'quick-duel' && marketName) {
                const currentSel = trendsState.selectedMarket || getFilteredSortedMarkets()[0];
                if (currentSel && currentSel.market !== marketName) {
                    trendsState.pinnedCompareMarkets = [currentSel.market, marketName];
                    refreshBarListAndDuelDom();
                    const duelEl = document.getElementById('trendsMandiDuelWrap');
                    if (duelEl) duelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } else if (action === 'set-qty') {
                const q = parseInt(el.getAttribute('data-qty'), 10);
                const qtyInput = document.getElementById('trendsCalcQty');
                if (qtyInput && !isNaN(q)) {
                    qtyInput.value = String(q);
                    window.trendsUpdateNetCalc();
                }
            } else if (action === 'detail-tab') {
                const nextTab = el.getAttribute('data-tab') === 'calculator' ? 'calculator' : 'overview';
                if (trendsState.detailPanelTab !== nextTab) {
                    trendsState.detailPanelTab = nextTab;
                    const activeMarkets = getFilteredSortedMarkets();
                    const chartDetailsEl = document.getElementById('trendsSection_ChartDetails');
                    if (chartDetailsEl) {
                        chartDetailsEl.innerHTML = renderChartAndDetailsSection(activeMarkets, trendsState.selectedMarket, trendsState.commodity);
                    }
                }
            } else if (action === 'clear-duel') {
                trendsState.pinnedCompareMarkets = [];
                refreshBarListAndDuelDom();
            } else if (action === 'speak-market' && marketName) {
                speakMarketSummary(marketName);
            } else if (action === 'share-market' && marketName) {
                shareMarketRateCard(marketName, el);
            } else if (action === 'open-alerts') {
                switchMandiSubtab('alerts');
            } else if (action === 'select-market' && marketName) {
                window.trendsSelectMarket(marketName);
            } else if (action === 'view-table' && marketName) {
                window.trendsViewMarketInTable(marketName);
            }
        };

        container.addEventListener('click', (e) => {
            const actionEl = e.target.closest('[data-trends-action]');
            if (actionEl) handleAction(actionEl);
        });

        container.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                const actionEl = e.target.closest('[data-trends-action]');
                if (actionEl) {
                    e.preventDefault();
                    handleAction(actionEl);
                }
            }
        });
    }

    window.trendsSelectMarket = function (marketName) {
        const activeMarkets = getFilteredSortedMarkets();
        const found = activeMarkets.find(m => m.market === marketName) || trendsState.marketsData.find(m => m.market === marketName);
        if (found) {
            trendsState.selectedMarket = found;
            // Update only chart and details panel without full rerender
            const chartDetailsEl = document.getElementById('trendsSection_ChartDetails');
            if (chartDetailsEl) {
                chartDetailsEl.innerHTML = renderChartAndDetailsSection(activeMarkets, found, trendsState.commodity);
            }
            const insightsEl = document.getElementById('trendsSection_Insights');
            if (insightsEl) {
                insightsEl.innerHTML = renderActionableInsightsSection(activeMarkets, trendsState.commodity, found);
            }
        }
    };

    window.trendsToggleAllBars = function () {
        trendsState.showAllBars = !trendsState.showAllBars;
        const activeMarkets = getFilteredSortedMarkets();
        const chartDetailsEl = document.getElementById('trendsSection_ChartDetails');
        if (chartDetailsEl) {
            chartDetailsEl.innerHTML = renderChartAndDetailsSection(activeMarkets, trendsState.selectedMarket, trendsState.commodity);
        }
    };

    window.trendsViewMarketInTable = function (marketName) {
        switchMandiSubtab('prices');
        // If filterSearch exists in Market Prices, fill and trigger search
        const filterSearch = document.getElementById('filterSearch');
        if (filterSearch) {
            filterSearch.value = marketName;
            if (typeof window.handleSearchDebounce === 'function') {
                window.handleSearchDebounce();
            }
        }
    };

    window.trendsUseGPS = function () {
        if (!navigator.geolocation) {
            alert('Geolocation is not supported by your browser.');
            return;
        }

        const gpsBtn = document.getElementById('trendsGpsBtn');
        if (gpsBtn) {
            gpsBtn.disabled = true;
            gpsBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> GPS';
        }

        navigator.geolocation.getCurrentPosition(
            async pos => {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                let locObj = { source: 'gps', lat, lon };
                try {
                    const geoRes = await fetch(`${API_BASE}/farmer/location/reverse-geocode?lat=${lat}&lon=${lon}`);
                    if (geoRes.ok) {
                        const geoJson = await geoRes.json();
                        const g = geoJson.location || {};
                        const matchedState = (trendsState.availableStates || []).find(s => s.toLowerCase() === (g.state || '').toLowerCase());
                        locObj.state = matchedState || g.state || '';
                        locObj.district = g.district || g.city || '';
                        locObj.city = [locObj.district, locObj.state].filter(Boolean).join(', ');
                        if (matchedState) {
                            trendsState.state = matchedState;
                            trendsState.district = '';
                            trendsState.locationAutoApplied = true;
                            await fetchDistrictSuggestions(matchedState);
                        }
                    }
                } catch (e) { }

                const currentScope = syncMandiAccountScope();
                locObj.ownerScope = currentScope;
                trendsState.farmerLocation = locObj;
                trendsState.marketSort = 'distance';
                try {
                    sessionStorage.removeItem('farmer_gps_loc');
                    sessionStorage.setItem(getMandiGpsStorageKey(currentScope), JSON.stringify(trendsState.farmerLocation));
                } catch (_) {}
                saveMandiFilterPreferences();
                fetchTrendsMarketData();
            },
            err => {
                if (gpsBtn) {
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = `<i class="fas fa-location-crosshairs"></i> ${escapeHtml(tr('gps_btn'))}`;
                }
                console.warn('Geolocation permission denied or unavailable:', err.message);
                alert('Location permission not granted. You can select your state and district manually from the dropdown.');
            },
            { timeout: 8000, enableHighAccuracy: false }
        );
    };

    // -------------------------------------------------------------
    // 3. Subsection: Price Alerts Loader (Unchanged)
    // -------------------------------------------------------------
    async function loadPriceAlertsData() {
        const container = document.getElementById('mandiSubtabContent_alerts');
        if (!container) return;

        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');

        if (!token) {
            container.innerHTML = `
                <div class="workspace-section-header">
                    <h2><i class="fas fa-bell" style="color: var(--brand-primary, #16a34a);"></i> Mandi Price Alerts & Notifications</h2>
                    <p>Automated alerts delivering market price movements and morning arrival rates to registered farmers.</p>
                </div>

                <div class="workspace-card" style="text-align: center; padding: 3.5rem 1.5rem;">
                    <div style="width: 68px; height: 68px; border-radius: 50%; background: rgba(22, 163, 74, 0.1); color: var(--brand-primary, #16a34a); display: flex; align-items: center; justify-content: center; font-size: 1.8rem; margin: 0 auto 1.25rem;">
                        <i class="fas fa-lock"></i>
                    </div>
                    <h3 style="font-size: 1.3rem; margin-bottom: 0.5rem; color: var(--text-primary, #0f172a);">Farmer Login Required</h3>
                    <p style="color: var(--text-muted, #64748b); max-width: 480px; margin: 0 auto 1.5rem; font-size: 0.95rem; line-height: 1.55;">
                        Personalized Mandi Price Alerts are tied to your registered farm location and crops. Log in with your farmer account to enable notifications and manage your delivery preferences.
                    </p>
                    <a href="login.html" class="workspace-btn workspace-btn-primary" style="padding: 0.75rem 2rem; border-radius: 9999px;">
                        <i class="fas fa-right-to-bracket"></i> Login to Enable Price Alerts
                    </a>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div style="text-align: center; padding: 2.5rem; color: var(--text-muted, #64748b);">
                <i class="fas fa-spinner fa-spin" style="font-size: 1.5rem; color: var(--brand-primary, #16a34a); margin-bottom: 0.5rem; display: block;"></i>
                <p>Loading your notification preferences...</p>
            </div>
        `;

        try {
            const [prefRes, commRes] = await Promise.all([
                fetch(`${API_BASE}/notifications/preferences`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }).catch(() => null),
                fetch(`${API_BASE}/market-prices/commodities`).catch(() => null)
            ]);

            const prefData = (prefRes && prefRes.ok) ? await prefRes.json() : {};
            const prefs = prefData.preferences || {};
            const isMandiAlertsEnabled = prefs.mandi_alerts !== false;

            // Load available crops from database/API
            let commodities = [];
            if (commRes && commRes.ok) {
                const commData = await commRes.json();
                commodities = (commData.commodities || [])
                    .map(c => typeof c === 'string' ? c.trim() : (c && c.commodity ? String(c.commodity).trim() : ''))
                    .filter(Boolean);
            }
            if (commodities.length === 0) {
                commodities = ['Tomato', 'Potato', 'Onion', 'Green Chilli', 'Wheat', 'Banana', 'Brinjal', 'Cabbage', 'Paddy', 'Cotton', 'Maize', 'Soybean', 'Groundnut'];
            }
            cropAlertsState.availableCrops = Array.from(new Set(commodities)).sort((a, b) => a.localeCompare(b));

            // Restore saved crop preferences
            cropAlertsState.selectedCrops = [];
            if (Array.isArray(prefs.mandi_crop_preferences) && prefs.mandi_crop_preferences.length > 0) {
                const seen = new Set();
                for (const item of prefs.mandi_crop_preferences) {
                    const cName = typeof item === 'string' ? item.trim() : (item && item.crop ? String(item.crop).trim() : '');
                    if (!cName) continue;
                    const lower = cName.toLowerCase();
                    if (seen.has(lower)) continue;
                    seen.add(lower);
                    const isEnabled = typeof item === 'object' && item.enabled !== undefined ? !!item.enabled : true;
                    cropAlertsState.selectedCrops.push({ crop: cName, enabled: isEnabled });
                }
            }

            renderPriceAlertsView(container, isMandiAlertsEnabled);
        } catch (e) {
            console.error('Alerts load error:', e);
            container.innerHTML = `<div class="workspace-card"><p style="color: var(--text-danger);">Failed to load alert preferences. Please check your connection and refresh.</p></div>`;
        }
    }

    // Crop Alerts Studio State
    let cropAlertsState = {
        availableCrops: [],
        selectedCrops: [],
        searchQuery: '',
        isSaving: false,
        isMandiAlertsEnabled: true,
        quietHoursEnabled: true,
        liveRatesByCrop: {},
        alertHistory: [],
        isCheckingRates: false
    };

    function getAlertsUiCopy() {
        const lang = localStorage.getItem('krishiLang') || 'en';
        const dict = {
            en: {
                title: 'Mandi Price Alerts Studio',
                subtitle: 'Set custom target prices, check live market gaps, and manage push notifications.',
                listen: 'Listen Summary',
                stop: 'Stop',
                testAlert: 'Test Alert',
                checkRates: 'Check Live Rates',
                pinnedSuggest: 'From Your Pinned Crops:',
                savePrefs: 'Save All Preferences',
                alertsOn: 'Alerts Active',
                alertsPaused: 'Alerts Paused',
                quietTitle: 'Quiet Hours (10 PM – 6 AM)',
                quietDesc: 'Mute regular mandi pings during sleeping hours.',
                dailyTitle: 'Daily Mandi Price Alerts',
                dailyDesc: 'Get notified on significant price spikes or target hits.',
                historyTitle: 'Recent Price Alert History',
                noHistory: 'No recent mandi alerts yet. Click "Test Alert" above to try one right now.',
                targetHit: 'TARGET MET!',
                openTrends: 'View Trends'
            },
            te: {
                title: 'మండీ ధర అలర్ట్ స్టూడియో',
                subtitle: 'మీ పంటలకు లక్ష్య ధరలను సెట్ చేసి, ప్రస్తుత మార్కెట్ ధరలతో పోల్చండి.',
                listen: 'సారాంశం వినండి',
                stop: 'ఆపు',
                testAlert: 'టెస్ట్ అలర్ట్',
                checkRates: 'లైవ్ ధరలు చూడండి',
                pinnedSuggest: 'మీ పిన్ చేసిన పంటలు:',
                savePrefs: 'అన్ని సెట్టింగ్స్ సేవ్ చేయండి',
                alertsOn: 'అలర్ట్‌లు ఆన్',
                alertsPaused: 'నిలిపివేయబడింది',
                quietTitle: 'రాత్రి నిశ్శబ్ద సమయం (10 PM – 6 AM)',
                quietDesc: 'రాత్రివేళల్లో సాధారణ అలర్ట్‌లను ఆపండి.',
                dailyTitle: 'రోజువారీ మండీ ధర అలర్ట్‌లు',
                dailyDesc: 'ధరలు పెరిగినప్పుడు లేదా లక్ష్యానికి చేరినప్పుడు నోటిఫికేషన్ పొందండి.',
                historyTitle: 'ఇటీవలి ధర అలర్ట్ చరిత్ర',
                noHistory: 'ఇటీవలి అలర్ట్‌లు లేవు. పరీక్షించడానికి "టెస్ట్ అలర్ట్" నొక్కండి.',
                targetHit: 'లక్ష్యం చేరింది!',
                openTrends: 'ట్రెండ్స్ చూడండి'
            },
            kn: {
                title: 'ಮಂಡಿ ಬೆಲೆ ಅಲರ್ಟ್ ಸ್ಟುಡಿಯೋ',
                subtitle: 'ನಿಮ್ಮ ಬೆಳೆಗಳಿಗೆ ಗುರಿ ಬೆಲೆಗಳನ್ನು ನಿಗದಿಪಡಿಸಿ ಮತ್ತು ಲೈವ್ ಮಂಡಿ ದರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
                listen: 'ಸಾರಾಂಶ ಕೇಳಿ',
                stop: 'ನಿಲ್ಲಿಸಿ',
                testAlert: 'ಟೆಸ್ಟ್ ಅಲರ್ಟ್',
                checkRates: 'ಲೈವ್ ದರ ನೋಡಿ',
                pinnedSuggest: 'ಪಿನ್ ಮಾಡಿದ ಬೆಳೆಗಳು:',
                savePrefs: 'ಎಲ್ಲಾ ಸೆಟ್ಟಿಂಗ್ ಉಳಿಸಿ',
                alertsOn: 'ಅಲರ್ಟ್ ಸಕ್ರಿಯ',
                alertsPaused: 'ವಿರಾಮ',
                quietTitle: 'ರಾತ್ರಿ ಶಾಂತ ಸಮಯ (10 PM – 6 AM)',
                quietDesc: 'ರಾತ್ರಿ ವೇಳೆಯಲ್ಲಿ ಸಾಮಾನ್ಯ ಅಲರ್ಟ್‌ಗಳನ್ನು ನಿಲ್ಲಿಸಿ.',
                dailyTitle: 'ದೈನಂದಿನ ಮಂಡಿ ಬೆಲೆ ಅಲರ್ಟ್',
                dailyDesc: 'ಬೆಲೆ ಏರಿಕೆ ಅಥವಾ ಗುರಿ ತಲುಪಿದಾಗ ತಕ್ಷಣ ಎಚ್ಚರಿಕೆ ಪಡೆಯಿರಿ.',
                historyTitle: 'ಇತ್ತೀಚಿನ ಅಲರ್ಟ್ ಇತಿಹಾಸ',
                noHistory: 'ಇತ್ತೀಚಿನ ಅಲರ್ಟ್‌ಗಳಿಲ್ಲ. ಪರೀಕ್ಷಿಸಲು "ಟೆಸ್ಟ್ ಅಲರ್ಟ್" ಒತ್ತಿರಿ.',
                targetHit: 'ಗುರಿ ತಲುಪಿದೆ!',
                openTrends: 'ಟ್ರೆಂಡ್ ನೋಡಿ'
            },
            hi: {
                title: 'मंडी भाव अलर्ट स्टूडियो',
                subtitle: 'अपनी फसलों के लिए टारगेट भाव सेट करें और लाइव मंडी दरों से तुलना करें।',
                listen: 'सारांश सुनें',
                stop: 'रोकें',
                testAlert: 'टेस्ट अलर्ट',
                checkRates: 'लाइव भाव देखें',
                pinnedSuggest: 'आपकी पिन की गई फसलें:',
                savePrefs: 'सभी प्राथमिकताएं सेव करें',
                alertsOn: 'अलर्ट चालू',
                alertsPaused: 'रुका हुआ',
                quietTitle: 'शांत घंटे (10 PM – 6 AM)',
                quietDesc: 'रात के समय सामान्य नोटिफिकेशन म्यूट रखें।',
                dailyTitle: 'दैनिक मंडी भाव अलर्ट',
                dailyDesc: 'भाव बढ़ने या टारगेट पूरा होने पर तुरंत सूचना पाएं।',
                historyTitle: 'हाल के प्राइस अलर्ट इतिहास',
                noHistory: 'अभी कोई मंडी अलर्ट नहीं है। जांचने के लिए "टेस्ट अलर्ट" दबाएं।',
                targetHit: 'लक्ष्य पूरा!',
                openTrends: 'ट्रेंड देखें'
            },
            ta: {
                title: 'மண்டி விலை எச்சரிக்கை மையம்',
                subtitle: 'உங்கள் பயிர்களுக்கு இலக்கு விலைகளை அமைத்து நேரடி விலைகளை ஒப்பிடுங்கள்.',
                listen: 'சுருக்கம் கேட்க',
                stop: 'நிறுத்து',
                testAlert: 'சோதனை எச்சரிக்கை',
                checkRates: 'நேரடி விலை பார்க்க',
                pinnedSuggest: 'உங்கள் விருப்பப் பயிர்கள்:',
                savePrefs: 'அமைப்புகளை சேமிக்கவும்',
                alertsOn: 'செயலில் உள்ளது',
                alertsPaused: 'நிறுத்தப்பட்டது',
                quietTitle: 'இரவு அமைதி நேரம் (10 PM – 6 AM)',
                quietDesc: 'இரவு நேரத்தில் வழக்கமான எச்சரிக்கைகளை நிறுத்தவும்.',
                dailyTitle: 'தினசரி மண்டி விலை எச்சரிக்கைகள்',
                dailyDesc: 'விலை உயரும்போது அல்லது இலக்கை அடையும்போது தகவல் பெறுங்கள்.',
                historyTitle: 'சமீபத்திய எச்சரிக்கை வரலாறு',
                noHistory: 'சமீபத்திய எச்சரிக்கைகள் இல்லை. "சோதனை எச்சரிக்கை" அழுத்தவும்.',
                targetHit: 'இலக்கு எட்டியது!',
                openTrends: 'போக்கு பார்க்க'
            },
            ml: {
                title: 'മണ്ടി വില അലർട്ട് സ്റ്റുഡിയോ',
                subtitle: 'വിളകൾക്ക് ടാർഗെറ്റ് വില നിശ്ചയിച്ച് തത്സമയ മണ്ടി നിരക്കുകൾ പരിശോധിക്കുക.',
                listen: 'സംഗ്രഹം കേൾക്കുക',
                stop: 'നിർത്തുക',
                testAlert: 'ടെസ്റ്റ് അലർട്ട്',
                checkRates: 'ലൈവ് വില കാണുക',
                pinnedSuggest: 'പിൻ ചെയ്ത വിളകൾ:',
                savePrefs: 'ക്രമീകരണങ്ങൾ സേവ് ചെയ്യുക',
                alertsOn: 'അലർട്ടുകൾ സജീവം',
                alertsPaused: 'താൽക്കാലിക വിരാമം',
                quietTitle: 'രാത്രി നിശബ്ദ സമയം (10 PM – 6 AM)',
                quietDesc: 'രാത്രിയിൽ സാധാരണ അലർട്ടുകൾ ഒഴിവാക്കുക.',
                dailyTitle: 'പ്രതിദിന മണ്ടി വില അലർട്ടുകൾ',
                dailyDesc: 'വില ഉയരുമ്പോഴോ ടാർഗെറ്റ് എത്തുമ്പോഴോ അറിയിപ്പ് നേടുക.',
                historyTitle: 'സമീപകാല അലർട്ട് ചരിത്രം',
                noHistory: 'സമീപകാല അലർട്ടുകൾ ഇല്ല. "ടെസ്റ്റ് അലർട്ട്" അമർത്തുക.',
                targetHit: 'ലക്ഷ്യം എത്തി!',
                openTrends: 'ട്രെൻഡ് കാണുക'
            }
        };
        return dict[lang] || dict.en;
    }

    async function loadPriceAlertsData() {
        const container = document.getElementById('mandiSubtabContent_alerts');
        if (!container) return;

        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');

        if (!token) {
            container.innerHTML = `
                <div class="workspace-section-header">
                    <h2><i class="fas fa-bell" style="color: var(--brand-primary, #16a34a);"></i> Mandi Price Alerts & Notifications</h2>
                    <p>Automated alerts delivering market price movements and morning arrival rates to registered farmers.</p>
                </div>

                <div class="workspace-card" style="text-align: center; padding: 3.5rem 1.5rem;">
                    <div style="width: 68px; height: 68px; border-radius: 50%; background: rgba(22, 163, 74, 0.1); color: var(--brand-primary, #16a34a); display: flex; align-items: center; justify-content: center; font-size: 1.8rem; margin: 0 auto 1.25rem;">
                        <i class="fas fa-lock"></i>
                    </div>
                    <h3 style="font-size: 1.3rem; margin-bottom: 0.5rem; color: var(--text-primary, #0f172a);">Farmer Login Required</h3>
                    <p style="color: var(--text-muted, #64748b); max-width: 480px; margin: 0 auto 1.5rem; font-size: 0.95rem; line-height: 1.55;">
                        Personalized Mandi Price Alerts are tied to your registered farm location and crops. Log in with your farmer account to enable notifications and manage your delivery preferences.
                    </p>
                    <a href="login.html" class="workspace-btn workspace-btn-primary" style="padding: 0.75rem 2rem; border-radius: 9999px;">
                        <i class="fas fa-right-to-bracket"></i> Login to Enable Price Alerts
                    </a>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div style="text-align: center; padding: 2.5rem; color: var(--text-muted, #64748b);">
                <i class="fas fa-spinner fa-spin" style="font-size: 1.5rem; color: var(--brand-primary, #16a34a); margin-bottom: 0.5rem; display: block;"></i>
                <p>Loading your Mandi Price Alerts Studio...</p>
            </div>
        `;

        try {
            const [prefRes, commRes, histRes] = await Promise.all([
                fetch(`${API_BASE}/notifications/preferences`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }).catch(() => null),
                fetch(`${API_BASE}/market-prices/commodities`).catch(() => null),
                fetch(`${API_BASE}/notifications/history?limit=8`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }).catch(() => null)
            ]);

            const prefData = (prefRes && prefRes.ok) ? await prefRes.json() : {};
            const prefs = prefData.preferences || {};
            cropAlertsState.isMandiAlertsEnabled = prefs.mandi_alerts !== false;
            cropAlertsState.quietHoursEnabled = Boolean(prefs.quiet_hours_enabled);

            const histData = (histRes && histRes.ok) ? await histRes.json() : {};
            cropAlertsState.alertHistory = Array.isArray(histData.notifications) ? histData.notifications : [];

            let commodities = [];
            if (commRes && commRes.ok) {
                const commData = await commRes.json();
                commodities = (commData.commodities || [])
                    .map(c => typeof c === 'string' ? c.trim() : (c && c.commodity ? String(c.commodity).trim() : ''))
                    .filter(Boolean);
            }
            if (commodities.length === 0) {
                commodities = ['Tomato', 'Potato', 'Onion', 'Green Chilli', 'Wheat', 'Banana', 'Brinjal', 'Bhindi(Ladies Finger)', 'Cabbage', 'Paddy', 'Cotton', 'Maize', 'Soybean', 'Groundnut'];
            }
            cropAlertsState.availableCrops = Array.from(new Set(commodities)).sort((a, b) => a.localeCompare(b));

            cropAlertsState.selectedCrops = [];
            if (Array.isArray(prefs.mandi_crop_preferences) && prefs.mandi_crop_preferences.length > 0) {
                const seen = new Set();
                for (const item of prefs.mandi_crop_preferences) {
                    const cName = typeof item === 'string' ? item.trim() : (item && item.crop ? String(item.crop).trim() : '');
                    if (!cName) continue;
                    const lower = cName.toLowerCase();
                    if (seen.has(lower)) continue;
                    seen.add(lower);
                    const isEnabled = typeof item === 'object' && item.enabled !== undefined ? !!item.enabled : true;
                    const targetPrice = typeof item === 'object' && item.targetPrice ? Number(item.targetPrice) : null;
                    const direction = (typeof item === 'object' && item.direction === 'below') ? 'below' : 'above';
                    const pctThreshold = typeof item === 'object' && item.pctThreshold ? Number(item.pctThreshold) : 10;
                    cropAlertsState.selectedCrops.push({ crop: cName, enabled: isEnabled, targetPrice, direction, pctThreshold });
                }
            }

            renderPriceAlertsView(container, cropAlertsState.isMandiAlertsEnabled);
            // Automatically fetch live benchmark prices for active watchlist items
            if (cropAlertsState.selectedCrops.length > 0) {
                window.checkWatchedLiveRates(true);
            }
        } catch (e) {
            console.error('Alerts load error:', e);
            container.innerHTML = `<div class="workspace-card"><p style="color: var(--text-danger);">Failed to load alert preferences. Please check your connection and refresh.</p></div>`;
        }
    }

    function getPinnedWatchSuggestions() {
        try {
            const activeFarmerId = getMandiActiveFarmerId();
            if (!activeFarmerId) return [];
            let names = [];
            if (typeof window.getScopedFarmerCropsCache === 'function') {
                const scopedCrops = window.getScopedFarmerCropsCache();
                if (Array.isArray(scopedCrops) && scopedCrops.length > 0) {
                    names = scopedCrops.map(c => c?.crop_name || c?.cropName || c).filter(Boolean);
                }
            }
            if (names.length === 0) {
                const scopedRaw = JSON.parse(localStorage.getItem(`kv_pinned_crops_${activeFarmerId}`) || 'null');
                if (Array.isArray(scopedRaw)) names = scopedRaw;
            }
            const selectedLower = new Set(cropAlertsState.selectedCrops.map(c => c.crop.toLowerCase()));
            return [...new Set(names.map(s => String(s || '').trim()).filter(s => s && !selectedLower.has(s.toLowerCase())))];
        } catch (_) {
            return [];
        }
    }

    function renderPriceAlertsView(container, isMandiAlertsEnabled) {
        if (!container) container = document.getElementById('mandiSubtabContent_alerts');
        if (!container) return;

        const copy = getAlertsUiCopy();
        let pushStatusBadge = '<span class="workspace-badge workspace-badge-info"><i class="fas fa-bell"></i> Web Push Ready</span>';
        if ('Notification' in window) {
            if (Notification.permission === 'granted') {
                pushStatusBadge = '<span class="workspace-badge workspace-badge-success"><i class="fas fa-check"></i> Push Permitted</span>';
            } else if (Notification.permission === 'denied') {
                pushStatusBadge = '<span class="workspace-badge workspace-badge-warning"><i class="fas fa-ban"></i> Push Blocked</span>';
            }
        }

        const pinnedSuggestions = getPinnedWatchSuggestions();

        container.innerHTML = `
            <div class="workspace-section-header" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap;">
                <div>
                    <h2><i class="fas fa-bell" style="color: var(--brand-primary, #16a34a);"></i> ${escapeHtml(copy.title)}</h2>
                    <p>${escapeHtml(copy.subtitle)}</p>
                </div>
                <div class="alerts-studio-actions">
                    <button type="button" id="btnAlertsStudioListen" class="workspace-btn workspace-btn-secondary" onclick="window.speakPriceAlertsSummary(this)">
                        <i class="fas fa-volume-high"></i> ${escapeHtml(copy.listen)}
                    </button>
                    <button type="button" id="btnCheckLiveWatchRates" class="workspace-btn workspace-btn-secondary" onclick="window.checkWatchedLiveRates(false)">
                        <i class="fas fa-arrows-rotate"></i> ${escapeHtml(copy.checkRates)}
                    </button>
                    <button type="button" id="btnSendTestMandiAlert" class="workspace-btn workspace-btn-primary" onclick="window.sendTestMandiAlertFromStudio(this)">
                        <i class="fas fa-paper-plane"></i> ${escapeHtml(copy.testAlert)}
                    </button>
                </div>
            </div>

            <!-- Card 1: Master Switches & Price Watchlist Studio -->
            <div class="workspace-card">
                <div class="workspace-card-title">
                    <span><i class="fas fa-sliders" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Alert Controls & Watchlist</span>
                    <span id="alertStatusBadge" class="workspace-badge ${isMandiAlertsEnabled ? 'workspace-badge-success' : 'workspace-badge-warning'}">
                        ${isMandiAlertsEnabled ? `<i class="fas fa-check"></i> ${escapeHtml(copy.alertsOn)}` : `<i class="fas fa-pause"></i> ${escapeHtml(copy.alertsPaused)}`}
                    </span>
                </div>

                <div class="alerts-studio-toggles-grid">
                    <div class="alert-toggle-box">
                        <div>
                            <strong style="display: block; font-size: 0.96rem; margin-bottom: 0.2rem;">${escapeHtml(copy.dailyTitle)}</strong>
                            <span style="font-size: 0.82rem; color: var(--text-muted, #64748b);">${escapeHtml(copy.dailyDesc)}</span>
                        </div>
                        <label style="position: relative; display: inline-block; width: 48px; height: 26px; flex-shrink: 0; cursor: pointer;">
                            <input type="checkbox" id="chkMandiAlerts" ${isMandiAlertsEnabled ? 'checked' : ''} onchange="window.toggleMandiAlertsPref(this.checked)" style="opacity: 0; width: 0; height: 0;">
                            <span id="chkMandiSlider" style="position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: ${isMandiAlertsEnabled ? '#16a34a' : '#cbd5e1'}; transition: .3s; border-radius: 34px;"></span>
                        </label>
                    </div>

                    <div class="alert-toggle-box">
                        <div>
                            <strong style="display: block; font-size: 0.96rem; margin-bottom: 0.2rem;"><i class="fas fa-moon" style="color: #6366f1; margin-right: 4px;"></i> ${escapeHtml(copy.quietTitle)}</strong>
                            <span style="font-size: 0.82rem; color: var(--text-muted, #64748b);">${escapeHtml(copy.quietDesc)}</span>
                        </div>
                        <label style="position: relative; display: inline-block; width: 48px; height: 26px; flex-shrink: 0; cursor: pointer;">
                            <input type="checkbox" id="chkQuietHours" ${cropAlertsState.quietHoursEnabled ? 'checked' : ''} onchange="window.toggleQuietHoursPref(this.checked)" style="opacity: 0; width: 0; height: 0;">
                            <span id="chkQuietSlider" style="position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: ${cropAlertsState.quietHoursEnabled ? '#6366f1' : '#cbd5e1'}; transition: .3s; border-radius: 34px;"></span>
                        </label>
                    </div>
                </div>

                <!-- Commodity Picker + Quick Pinned Crop Suggestions -->
                <div class="crop-alert-section" id="cropAlertsSubSection">
                    <div class="crop-alert-header">
                        <h3><i class="fas fa-bullseye" style="color: var(--brand-primary, #16a34a);"></i> Crop Watchlist & Target Prices</h3>
                        <span id="cropAlertCountBadge" class="workspace-badge workspace-badge-info">
                            ${cropAlertsState.selectedCrops.length} ${cropAlertsState.selectedCrops.length === 1 ? 'Crop' : 'Crops'} Watching
                        </span>
                    </div>
                    <p class="crop-alert-subtitle">
                        Set an optional target price (₹/Qtl) for each crop. We compare your target live against today's highest &amp; median APMC quotes.
                    </p>

                    ${pinnedSuggestions.length > 0 ? `
                        <div class="pinned-suggest-strip">
                            <span style="font-weight: 700;"><i class="fas fa-thumbtack" style="color: #16a34a;"></i> ${escapeHtml(copy.pinnedSuggest)}</span>
                            ${pinnedSuggestions.map(p => `
                                <button type="button" class="pinned-add-chip" onclick="window.toggleCropSelectionChip('${escapeHtml(p)}')">
                                    <i class="fas fa-plus"></i> ${escapeHtml(p)}
                                </button>
                            `).join('')}
                        </div>
                    ` : ''}

                    <div class="crop-alert-search-row">
                        <div class="crop-alert-search-wrapper">
                            <i class="fas fa-magnifying-glass"></i>
                            <input type="text" id="cropAlertSearchInput" class="crop-alert-search-input" placeholder="Search commodity (e.g. Tomato, Onion, Cotton)..." oninput="window.filterCropAlertChoices(this.value)" autocomplete="off">
                        </div>
                        <button type="button" class="btn btn-outline" id="btnRequestPushPermission" onclick="window.enablePushNotificationsForAlerts()" style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; padding: 0.6rem 0.95rem; border-radius: 8px;">
                            ${pushStatusBadge}
                        </button>
                    </div>

                    <div class="available-crops-picker" id="availableCropsContainer">
                        ${renderAvailableCropsHtml()}
                    </div>

                    <div class="selected-crops-container">
                        <div class="selected-crops-header">
                            <span>Your Price Watchlist (<span id="selectedCropsCount">${cropAlertsState.selectedCrops.length}</span>)</span>
                            ${cropAlertsState.selectedCrops.length > 0 ? `
                                <button type="button" onclick="window.clearAllSelectedCrops()" style="background: none; border: none; color: #ef4444; font-size: 0.8rem; cursor: pointer; text-decoration: underline;">
                                    Clear All
                                </button>
                            ` : ''}
                        </div>
                        <div class="selected-crops-list" id="selectedCropsList">
                            ${renderSelectedCropsHtml()}
                        </div>
                    </div>

                    <div class="crop-alert-footer">
                        <div id="cropAlertsFeedbackMsg" style="font-size: 0.85rem; font-weight: 500; display: none;"></div>
                        <div style="margin-left: auto;">
                            <button type="button" id="btnSaveCropAlerts" class="crop-alert-save-btn" onclick="window.saveCropAlertPreferences()">
                                <i class="fas fa-floppy-disk"></i> <span>${escapeHtml(copy.savePrefs)}</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div id="alertFeedbackMsg" style="display: none; padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.88rem; margin-top: 1rem;"></div>
            </div>

            <!-- Card 2: Recent Mandi Price Alert History + Delivery Channels -->
            <div class="workspace-card">
                <div class="workspace-card-title">
                    <span><i class="fas fa-clock-rotate-left" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> ${escapeHtml(copy.historyTitle)}</span>
                    <span class="workspace-badge workspace-badge-info">${cropAlertsState.alertHistory.length} Recorded</span>
                </div>
                <div class="mandi-alert-history-list" id="mandiAlertHistoryContainer">
                    ${renderMandiAlertHistoryHtml(copy)}
                </div>
            </div>
        `;
    }

    function renderMandiAlertHistoryHtml(copy) {
        const rows = cropAlertsState.alertHistory || [];
        if (rows.length === 0) {
            return `<div style="font-size: 0.86rem; color: var(--text-muted); padding: 0.5rem 0;">${escapeHtml(copy.noHistory)}</div>`;
        }
        return rows.map((n) => {
            const pr = String(n.priority || 'MEDIUM').toUpperCase();
            const badgeCls = pr === 'HIGH' || pr === 'CRITICAL' ? 'workspace-badge-danger' : pr === 'MEDIUM' ? 'workspace-badge-warning' : 'workspace-badge-info';
            const when = n.createdAt ? new Date(n.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
            return `
                <div class="mandi-alert-hist-row">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem;">
                        <strong>${escapeHtml(n.title || 'Mandi Alert')}</strong>
                        <span class="workspace-badge ${badgeCls}">${escapeHtml(pr)}</span>
                    </div>
                    <div style="font-size: 0.84rem; color: var(--text-secondary); line-height: 1.4;">${escapeHtml(n.message || '')}</div>
                    <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 0.3rem;"><i class="far fa-clock"></i> ${escapeHtml(when)} • ${escapeHtml(n.source || 'SYSTEM')}</div>
                </div>
            `;
        }).join('');
    }

    function renderSelectedCropsHtml() {
        if (cropAlertsState.selectedCrops.length === 0) {
            return `
                <div class="empty-crops-placeholder">
                    <i class="fas fa-seedling" style="font-size: 1.4rem; color: #94a3b8; margin-bottom: 0.5rem; display: block;"></i>
                    No crops in your Price Watchlist yet. Click any crop chip above to set a target price alert.
                </div>
            `;
        }

        const copy = getAlertsUiCopy();
        return cropAlertsState.selectedCrops.map((item) => {
            const cropName = item.crop;
            const isEnabled = item.enabled !== false;
            const safeName = escapeHtml(cropName);
            const direction = item.direction === 'below' ? 'below' : 'above';
            const targetVal = item.targetPrice || '';
            const pctVal = item.pctThreshold || 10;
            const live = cropAlertsState.liveRatesByCrop[cropName.toLowerCase()];

            let liveMeterHtml = '';
            if (live && live.bestPrice > 0) {
                const targetNum = Number(targetVal);
                const hit = targetNum > 0 && (direction === 'above' ? live.bestPrice >= targetNum : live.medianPrice <= targetNum);
                const pct = targetNum > 0
                    ? Math.max(8, Math.min(100, Math.round((direction === 'above' ? (live.bestPrice / targetNum) : (targetNum / Math.max(live.medianPrice, 1))) * 100)))
                    : 100;
                const diffText = targetNum > 0
                    ? (hit
                        ? `<span class="workspace-badge workspace-badge-success"><i class="fas fa-bullseye"></i> ${escapeHtml(copy.targetHit)} +₹${Math.abs(live.bestPrice - targetNum).toLocaleString()}</span>`
                        : `<span style="color: var(--text-muted); font-weight: 600;">₹${Math.abs(targetNum - (direction === 'above' ? live.bestPrice : live.medianPrice)).toLocaleString()} away from target</span>`)
                    : `<span style="color: var(--text-muted);">Set target ₹/Qtl to track gap</span>`;

                liveMeterHtml = `
                    <div class="watchlist-live-meter">
                        <div class="watchlist-live-row">
                            <span>Best today: <strong>${escapeHtml(live.bestMarket)}</strong> @ <strong>₹${live.bestPrice.toLocaleString()}/Qtl</strong></span>
                            ${diffText}
                        </div>
                        ${targetNum > 0 ? `
                            <div class="watchlist-progress-track">
                                <div class="watchlist-progress-fill ${hit ? 'target-hit' : ''}" style="width: ${pct}%;"></div>
                            </div>
                        ` : ''}
                    </div>
                `;
            }

            return `
                <div class="watchlist-rule-card" data-crop="${safeName}">
                    <div class="watchlist-rule-top">
                        <div class="selected-crop-meta">
                            <div class="selected-crop-icon"><i class="fas fa-seedling"></i></div>
                            <div class="selected-crop-name">${safeName}</div>
                        </div>
                        <div class="selected-crop-actions">
                            <span id="cropStatusLabel_${safeName.replace(/[^a-zA-Z0-9]/g, '_')}" class="crop-status-pill ${isEnabled ? 'on' : 'off'}">
                                ${isEnabled ? 'Alerts ON' : 'Alerts OFF'}
                            </span>
                            <label class="crop-toggle-switch" title="Toggle alerts for ${safeName}">
                                <input type="checkbox" ${isEnabled ? 'checked' : ''} onchange="window.toggleCropAlertItem('${safeName}', this.checked)">
                                <span class="crop-toggle-slider"></span>
                            </label>
                            <button type="button" class="remove-crop-item-btn" onclick="window.removeCropAlertItem('${safeName}')" title="Remove ${safeName}">
                                <i class="fas fa-trash-can"></i>
                            </button>
                        </div>
                    </div>

                    <div class="watchlist-rule-controls">
                        <select class="watchlist-select" onchange="window.updateCropWatchRule('${safeName}', 'direction', this.value)">
                            <option value="above" ${direction === 'above' ? 'selected' : ''}>Notify if Price >= Target</option>
                            <option value="below" ${direction === 'below' ? 'selected' : ''}>Notify if Price <= Target</option>
                        </select>
                        <input type="number" class="watchlist-input" min="100" max="500000" step="50" placeholder="Target ₹ / Qtl" value="${escapeHtml(targetVal)}" onchange="window.updateCropWatchRule('${safeName}', 'targetPrice', this.value)">
                        <div style="display: flex; gap: 0.4rem; align-items: center;">
                            <select class="watchlist-select" style="width: auto;" onchange="window.updateCropWatchRule('${safeName}', 'pctThreshold', this.value)" title="Daily movement sensitivity">
                                <option value="5" ${pctVal === 5 ? 'selected' : ''}>±5% move</option>
                                <option value="10" ${pctVal === 10 ? 'selected' : ''}>±10% move</option>
                                <option value="15" ${pctVal === 15 ? 'selected' : ''}>±15% move</option>
                                <option value="20" ${pctVal === 20 ? 'selected' : ''}>±20% move</option>
                            </select>
                            <button type="button" class="workspace-btn workspace-btn-secondary" style="padding: 0.42rem 0.7rem; font-size: 0.78rem;" onclick="window.openCropInTrends('${safeName}')">
                                <i class="fas fa-chart-line"></i> ${escapeHtml(copy.openTrends)}
                            </button>
                        </div>
                    </div>

                    ${liveMeterHtml}
                </div>
            `;
        }).join('');
    }

    window.updateCropWatchRule = function (cropName, field, rawVal) {
        const lower = String(cropName || '').toLowerCase();
        const item = cropAlertsState.selectedCrops.find(c => c.crop.toLowerCase() === lower);
        if (!item) return;
        if (field === 'targetPrice') {
            const num = Number(rawVal);
            item.targetPrice = (Number.isFinite(num) && num > 0) ? Math.round(num) : null;
        } else if (field === 'pctThreshold') {
            item.pctThreshold = Number(rawVal) || 10;
        } else if (field === 'direction') {
            item.direction = rawVal === 'below' ? 'below' : 'above';
        }
        updateSelectedCropsDOM();
    };

    window.openCropInTrends = function (cropName) {
        trendsState.commodity = cropName;
        switchMandiSubtab('trends', true);
    };

    window.checkWatchedLiveRates = async function (silent = false) {
        const crops = cropAlertsState.selectedCrops.map(c => c.crop).slice(0, 6);
        if (crops.length === 0) return;
        const btn = document.getElementById('btnCheckLiveWatchRates');
        if (btn && !silent) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking...';
        }

        await Promise.all(crops.map(async (crop) => {
            try {
                const res = await fetch(`${API_BASE}/market-prices/compare?commodity=${encodeURIComponent(crop)}`);
                if (!res.ok) return;
                const d = await res.json();
                const mkts = Array.isArray(d.markets) ? d.markets : [];
                if (mkts.length > 0) {
                    const sorted = [...mkts].sort((a, b) => (b.modal_price || 0) - (a.modal_price || 0));
                    const best = sorted[0];
                    const median = sorted[Math.floor(sorted.length / 2)]?.modal_price || best.modal_price;
                    cropAlertsState.liveRatesByCrop[crop.toLowerCase()] = {
                        bestPrice: Math.round(Number(best.modal_price || 0)),
                        bestMarket: best.market || 'APMC',
                        medianPrice: Math.round(Number(median || 0))
                    };
                }
            } catch (_) {}
        }));

        updateSelectedCropsDOM();
        if (btn && !silent) {
            const copy = getAlertsUiCopy();
            btn.disabled = false;
            btn.innerHTML = `<i class="fas fa-arrows-rotate"></i> ${escapeHtml(copy.checkRates)}`;
        }
    };

    window.toggleQuietHoursPref = async function (isChecked) {
        cropAlertsState.quietHoursEnabled = Boolean(isChecked);
        const slider = document.getElementById('chkQuietSlider');
        if (slider) slider.style.backgroundColor = isChecked ? '#6366f1' : '#cbd5e1';
        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');
        if (!token) return;
        try {
            await fetch(`${API_BASE}/notifications/preferences`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ quiet_hours_enabled: Boolean(isChecked) })
            });
        } catch (_) {}
    };

    window.sendTestMandiAlertFromStudio = async function (btnEl) {
        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');
        if (!token) return;
        const copy = getAlertsUiCopy();
        const firstCrop = cropAlertsState.selectedCrops[0]?.crop || 'Tomato';
        const live = cropAlertsState.liveRatesByCrop[firstCrop.toLowerCase()];
        const price = live?.bestPrice || cropAlertsState.selectedCrops[0]?.targetPrice || 2450;
        const mandi = live?.bestMarket || 'Kolar APMC';

        if (btnEl) {
            btnEl.disabled = true;
            btnEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
        }
        try {
            const res = await fetch(`${API_BASE}/notifications/test-mandi-alert`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ crop: firstCrop, mandi, price, change: 15 })
            });
            const feedback = document.getElementById('alertFeedbackMsg');
            if (res.ok && feedback) {
                feedback.style.display = 'block';
                feedback.style.background = '#dcfce7';
                feedback.style.color = '#15803d';
                feedback.innerHTML = `<i class="fas fa-check-circle"></i> Test price spike alert triggered for <strong>${escapeHtml(firstCrop)}</strong> (${escapeHtml(mandi)} @ ₹${Number(price).toLocaleString()}/Qtl).`;
            } else if (!res.ok && feedback) {
                const errData = await res.json().catch(() => ({}));
                feedback.style.display = 'block';
                feedback.style.background = '#fef3c7';
                feedback.style.color = '#92400e';
                feedback.innerHTML = `<i class="fas fa-circle-info"></i> ${escapeHtml(errData.error || 'Test alerts are unavailable right now.')}`;
            }
            const hRes = await fetch(`${API_BASE}/notifications/history?limit=8`, { headers: { 'Authorization': `Bearer ${token}` } });
            if (hRes.ok) {
                const hd = await hRes.json();
                cropAlertsState.alertHistory = Array.isArray(hd.notifications) ? hd.notifications : [];
                const hEl = document.getElementById('mandiAlertHistoryContainer');
                if (hEl) hEl.innerHTML = renderMandiAlertHistoryHtml(copy);
            }
        } catch (e) {
            console.error('Test mandi alert failed:', e);
        } finally {
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.innerHTML = `<i class="fas fa-paper-plane"></i> ${escapeHtml(copy.testAlert)}`;
            }
        }
    };

    window.speakPriceAlertsSummary = function (btnEl) {
        const lang = localStorage.getItem('krishiLang') || 'en';
        const copy = getAlertsUiCopy();
        const watched = cropAlertsState.selectedCrops;
        let speech = '';
        if (watched.length === 0) {
            speech = `${copy.title}. ${copy.subtitle}`;
        } else {
            const parts = watched.slice(0, 3).map((item) => {
                const live = cropAlertsState.liveRatesByCrop[item.crop.toLowerCase()];
                const rateInfo = live ? `${live.bestMarket} ${live.bestPrice} rupees` : 'watching market updates';
                const targetInfo = item.targetPrice ? `, target ${item.targetPrice} rupees` : '';
                return `${item.crop}: ${rateInfo}${targetInfo}`;
            });
            speech = `${copy.title}. ${parts.join('. ')}.`;
        }
        if (window.KrishiVoice && typeof window.KrishiVoice.speak === 'function') {
            window.KrishiVoice.speak({
                text: speech,
                lang,
                buttonEl: btnEl,
                idleHtml: `<i class="fas fa-volume-high"></i> ${escapeHtml(copy.listen)}`,
                stopHtml: `<i class="fas fa-stop"></i> ${escapeHtml(copy.stop)}`
            });
        }
    };

    // Helper: Render Available Crops Chips
    function renderAvailableCropsHtml() {
        const query = (cropAlertsState.searchQuery || '').toLowerCase();
        const selectedNames = new Set(cropAlertsState.selectedCrops.map(c => c.crop.toLowerCase()));

        const filtered = cropAlertsState.availableCrops.filter(c => {
            if (!query) return true;
            return c.toLowerCase().includes(query);
        });

        if (filtered.length === 0) {
            return `<div style="font-size: 0.82rem; color: var(--text-muted); padding: 0.4rem;">No matching crops found for "${escapeHtml(cropAlertsState.searchQuery)}".</div>`;
        }

        return filtered.map(c => {
            const isSelected = selectedNames.has(c.toLowerCase());
            return `
                <button type="button" 
                        class="crop-choice-chip ${isSelected ? 'selected' : ''}" 
                        onclick="window.toggleCropSelectionChip('${escapeHtml(c)}')"
                        title="${isSelected ? 'Click to remove ' + escapeHtml(c) : 'Click to add ' + escapeHtml(c) + ' to alerts'}">
                    <i class="fas ${isSelected ? 'fa-check' : 'fa-plus'}" style="font-size: 0.72rem;"></i>
                    <span>${escapeHtml(c)}</span>
                </button>
            `;
        }).join('');
    }

    // Interactive Handlers
    window.filterCropAlertChoices = function (query) {
        cropAlertsState.searchQuery = query || '';
        const container = document.getElementById('availableCropsContainer');
        if (container) {
            container.innerHTML = renderAvailableCropsHtml();
        }
    };

    window.toggleCropSelectionChip = function (cropName) {
        const lower = cropName.toLowerCase();
        const existingIdx = cropAlertsState.selectedCrops.findIndex(c => c.crop.toLowerCase() === lower);
        let added = false;
        if (existingIdx >= 0) {
            cropAlertsState.selectedCrops.splice(existingIdx, 1);
        } else {
            cropAlertsState.selectedCrops.push({ crop: cropName, enabled: true, targetPrice: null, direction: 'above', pctThreshold: 10 });
            added = true;
        }
        updateSelectedCropsDOM();
        if (added) window.checkWatchedLiveRates(true);
    };

    window.toggleCropAlertItem = function (cropName, isChecked) {
        const lower = cropName.toLowerCase();
        const item = cropAlertsState.selectedCrops.find(c => c.crop.toLowerCase() === lower);
        if (item) {
            item.enabled = isChecked;
            const labelId = `cropStatusLabel_${cropName.replace(/[^a-zA-Z0-9]/g, '_')}`;
            const labelEl = document.getElementById(labelId);
            if (labelEl) {
                labelEl.className = `crop-status-pill ${isChecked ? 'on' : 'off'}`;
                labelEl.textContent = isChecked ? 'Alerts ON' : 'Alerts OFF';
            }
        }
    };

    window.removeCropAlertItem = function (cropName) {
        const lower = cropName.toLowerCase();
        cropAlertsState.selectedCrops = cropAlertsState.selectedCrops.filter(c => c.crop.toLowerCase() !== lower);
        updateSelectedCropsDOM();
    };

    window.clearAllSelectedCrops = function () {
        cropAlertsState.selectedCrops = [];
        updateSelectedCropsDOM();
    };

    function updateSelectedCropsDOM() {
        const listEl = document.getElementById('selectedCropsList');
        if (listEl) listEl.innerHTML = renderSelectedCropsHtml();

        const countBadge = document.getElementById('cropAlertCountBadge');
        if (countBadge) {
            const len = cropAlertsState.selectedCrops.length;
            countBadge.textContent = `${len} ${len === 1 ? 'Crop' : 'Crops'} Selected`;
        }

        const countSub = document.getElementById('selectedCropsCount');
        if (countSub) countSub.textContent = cropAlertsState.selectedCrops.length;

        const chipsEl = document.getElementById('availableCropsContainer');
        if (chipsEl) chipsEl.innerHTML = renderAvailableCropsHtml();
    }

    window.enablePushNotificationsForAlerts = async function () {
        const btn = document.getElementById('btnRequestPushPermission');
        if (btn) btn.disabled = true;

        try {
            if (window.krishiFCM && typeof window.krishiFCM.requestPushPermission === 'function') {
                const res = await window.krishiFCM.requestPushPermission();
                if (btn) {
                    if (res && res.success) {
                        btn.innerHTML = `<span class="workspace-badge workspace-badge-success"><i class="fas fa-check"></i> Push Permitted</span>`;
                    } else if (res && res.reason === 'denied') {
                        btn.innerHTML = `<span class="workspace-badge workspace-badge-warning"><i class="fas fa-ban"></i> Push Blocked</span>`;
                    } else {
                        btn.innerHTML = `<span class="workspace-badge workspace-badge-info"><i class="fas fa-bell"></i> Web Push Ready</span>`;
                    }
                }
            } else if ('Notification' in window) {
                const perm = await Notification.requestPermission();
                if (btn) {
                    btn.innerHTML = perm === 'granted'
                        ? `<span class="workspace-badge workspace-badge-success"><i class="fas fa-check"></i> Push Permitted</span>`
                        : `<span class="workspace-badge workspace-badge-warning"><i class="fas fa-ban"></i> Push Blocked</span>`;
                }
            }
        } catch (e) {
            console.error('Push permission error:', e);
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.saveCropAlertPreferences = async function () {
        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');
        const btn = document.getElementById('btnSaveCropAlerts');
        const feedback = document.getElementById('cropAlertsFeedbackMsg');
        if (!token) return;

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> <span>Saving Preferences...</span>`;
        }

        try {
            const res = await fetch(`${API_BASE}/notifications/preferences`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    mandi_alerts: cropAlertsState.isMandiAlertsEnabled,
                    quiet_hours_enabled: cropAlertsState.quietHoursEnabled,
                    mandi_crop_preferences: cropAlertsState.selectedCrops
                })
            });

            const data = await res.json();
            if (res.ok) {
                if (feedback) {
                    feedback.style.display = 'block';
                    feedback.style.color = '#15803d';
                    feedback.innerHTML = `<i class="fas fa-check-circle"></i> Crop alert preferences saved successfully (${cropAlertsState.selectedCrops.length} crops saved).`;
                    setTimeout(() => { if (feedback) feedback.style.display = 'none'; }, 4000);
                }

                // If user enabled any crop alerts and push notification permission is default, politely prompt
                const hasEnabledCrop = cropAlertsState.selectedCrops.some(c => c.enabled);
                if (hasEnabledCrop && 'Notification' in window && Notification.permission === 'default') {
                    if (window.krishiFCM && typeof window.krishiFCM.requestPushPermission === 'function') {
                        await window.krishiFCM.requestPushPermission();
                    }
                }
            } else {
                throw new Error(data.error || 'Server rejected preference update');
            }
        } catch (e) {
            if (feedback) {
                feedback.style.display = 'block';
                feedback.style.color = '#b91c1c';
                feedback.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Error saving preferences: ${escapeHtml(e.message)}`;
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = `<i class="fas fa-floppy-disk"></i> <span>Save Preferences</span>`;
            }
        }
    };

    window.toggleMandiAlertsPref = async function (isChecked) {
        const token = localStorage.getItem('token') || localStorage.getItem('farmer_token');
        const feedback = document.getElementById('alertFeedbackMsg');
        const badge = document.getElementById('alertStatusBadge');
        const slider = document.getElementById('chkMandiSlider');
        if (!token) return;

        try {
            const res = await fetch(`${API_BASE}/notifications/preferences`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ mandi_alerts: isChecked })
            });
            const data = await res.json();
            if (res.ok) {
                cropAlertsState.isMandiAlertsEnabled = Boolean(isChecked);
                const copy = getAlertsUiCopy();
                if (badge) {
                    badge.className = `workspace-badge ${isChecked ? 'workspace-badge-success' : 'workspace-badge-warning'}`;
                    badge.innerHTML = isChecked ? `<i class="fas fa-check"></i> ${escapeHtml(copy.alertsOn)}` : `<i class="fas fa-pause"></i> ${escapeHtml(copy.alertsPaused)}`;
                }
                if (slider) {
                    slider.style.backgroundColor = isChecked ? '#16a34a' : '#cbd5e1';
                }
                if (feedback) {
                    feedback.style.display = 'block';
                    feedback.style.background = '#dcfce7';
                    feedback.style.color = '#15803d';
                    feedback.innerHTML = `<i class="fas fa-check-circle"></i> Price alert preferences successfully updated.`;
                    setTimeout(() => { if (feedback) feedback.style.display = 'none'; }, 4000);
                }
            } else {
                throw new Error(data.error || 'Server rejected preference update');
            }
        } catch (e) {
            if (feedback) {
                feedback.style.display = 'block';
                feedback.style.background = '#fee2e2';
                feedback.style.color = '#b91c1c';
                feedback.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Failed to save preference update: ${escapeHtml(e.message)}`;
            }
        }
    };

    // -------------------------------------------------------------
    // 4. Subsection: Admin-Only Data Updates Loader
    // -------------------------------------------------------------
    async function loadDataUpdatesData() {
        if (!isAdminSession()) {
            switchMandiSubtab('prices', true);
            return;
        }
        const container = document.getElementById('mandiSubtabContent_updates');
        if (!container) return;

        container.innerHTML = `
            <div style="text-align: center; padding: 3rem 1.5rem; color: var(--text-muted, #64748b);">
                <i class="fas fa-spinner fa-spin" style="font-size: 1.8rem; color: var(--brand-primary, #16a34a); margin-bottom: 0.75rem; display: block;"></i>
                <p>Loading synchronization audit history and logs...</p>
            </div>
        `;

        try {
            const adminToken = localStorage.getItem('admin_token') || '';
            const res = await fetch(`${API_BASE}/market-prices/sync-status`, {
                headers: adminToken ? { 'Authorization': `Bearer ${adminToken}` } : {}
            });
            if (res.status === 401 || res.status === 403) {
                switchMandiSubtab('prices', true);
                return;
            }
            const data = await res.json();
            const logs = data.recentLogs || [];
            const latestArrivalDate = formatArrivalDate(data.latestArrivalDate);
            const lastSuccessIst = data.lastSuccessfulSync ? formatTimestamp(data.lastSuccessfulSync) : 'Not Synced Yet';
            const nextScheduledIst = data.nextScheduledSync ? formatTimestamp(data.nextScheduledSync) : '06:00 AM IST';

            let logRows = '';
            if (logs.length > 0) {
                logRows = logs.map(l => {
                    const started = formatTimestamp(l.started_at);
                    const completed = l.completed_at ? formatTimestamp(l.completed_at) : 'In Progress';
                    const triggerSrc = l.trigger_source ? String(l.trigger_source) : 'legacy';
                    const apiCode = l.api_status_code != null ? `HTTP ${l.api_status_code}` : '--';
                    const dbState = l.db_status || l.status || 'PENDING';
                    const retries = Number(l.retry_count || 0);

                    let badgeClass = 'workspace-badge-info';
                    if (l.status === 'SUCCESS') badgeClass = 'workspace-badge-success';
                    else if (l.status === 'FAILED') badgeClass = 'workspace-badge-danger';
                    else if (l.status === 'SKIPPED') badgeClass = 'workspace-badge-warning';

                    let errMsg = '';
                    if (l.error_message) {
                        const sanitizedErr = String(l.error_message)
                            .replace(/api[-_]?key=[^&\s]+/gi, 'api_key=***')
                            .replace(/bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer ***');
                        errMsg = `<div style="font-size: 0.78rem; color: #b91c1c; margin-top: 0.25rem;">${escapeHtml(sanitizedErr)}</div>`;
                    }

                    const skipped = Number(l.records_skipped || 0);
                    return `
                        <tr>
                            <td><strong>${started}</strong><div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(triggerSrc)}</div></td>
                            <td><span class="workspace-badge ${badgeClass}">${escapeHtml(l.status)}</span><div style="font-size:0.74rem;color:var(--text-muted);">API: ${escapeHtml(apiCode)} · DB: ${escapeHtml(dbState)} · Retries: ${retries}</div>${errMsg}</td>
                            <td>${(l.records_received || 0).toLocaleString()}</td>
                            <td style="color: var(--brand-primary, #16a34a); font-weight: 600;">+${(l.records_inserted || 0).toLocaleString()} / ~${(l.records_updated || 0).toLocaleString()}</td>
                            <td style="color: ${l.records_failed > 0 ? '#b91c1c' : 'var(--text-muted)'}; font-weight: 600;">${(l.records_failed || 0).toLocaleString()}${skipped > 0 ? ` <small>(skip: ${skipped})</small>` : ''}</td>
                            <td><small style="color: var(--text-muted);">${completed}</small></td>
                        </tr>
                    `;
                }).join('');
            } else {
                logRows = `<tr><td colspan="6" style="text-align: center; padding: 1.5rem; color: var(--text-muted);">No synchronization events recorded yet.</td></tr>`;
            }

            container.innerHTML = `
                <div class="workspace-section-header">
                    <h2><i class="fas fa-rotate" style="color: var(--brand-primary, #16a34a);"></i> Data Synchronization & Health</h2>
                    <p>Transparent audit trail detailing upstream Agmarknet pulls, arrival date freshness, and job execution logs (Asia/Kolkata).</p>
                </div>

                <div class="workspace-grid-overview" style="margin-bottom: 1.5rem;">
                    <div class="workspace-metric-card">
                        <div class="workspace-metric-icon"><i class="fas fa-calendar-day"></i></div>
                        <div class="workspace-metric-info">
                            <div class="metric-num">${latestArrivalDate}</div>
                            <div class="metric-label">Latest Commodity Arrival</div>
                        </div>
                    </div>
                    <div class="workspace-metric-card">
                        <div class="workspace-metric-icon"><i class="fas fa-check-double"></i></div>
                        <div class="workspace-metric-info">
                            <div class="metric-num" style="font-size:0.95rem;">${lastSuccessIst}</div>
                            <div class="metric-label">Last Successful Sync (IST)</div>
                        </div>
                    </div>
                    <div class="workspace-metric-card">
                        <div class="workspace-metric-icon"><i class="fas fa-clock"></i></div>
                        <div class="workspace-metric-info">
                            <div class="metric-num" style="font-size:0.95rem;">${nextScheduledIst}</div>
                            <div class="metric-label">Next Scheduled Sync (06:00 AM IST)</div>
                        </div>
                    </div>
                    <div class="workspace-metric-card">
                        <div class="workspace-metric-icon"><i class="fas fa-shield-check"></i></div>
                        <div class="workspace-metric-info">
                            <div class="metric-num">Protected</div>
                            <div class="metric-label">CRON_SECRET Security</div>
                        </div>
                    </div>
                </div>

                <div class="workspace-card">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-list-check" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Recent Synchronization History</span>
                        <span style="font-size: 0.82rem; font-weight: normal; color: var(--text-muted);">Audit Trail from market_sync_logs</span>
                    </div>
                    <div class="workspace-table-responsive">
                        <table class="workspace-table">
                            <thead>
                                <tr>
                                    <th>Started At (IST)</th>
                                    <th>Status &amp; Diagnostics</th>
                                    <th>Received</th>
                                    <th>Inserted / Updated</th>
                                    <th>Failed</th>
                                    <th>Completed At (IST)</th>
                                </tr>
                            </thead>
                            <tbody>${logRows}</tbody>
                        </table>
                    </div>
                </div>
            `;
        } catch (e) {
            console.error('Data updates error:', e);
            container.innerHTML = `<div class="workspace-card"><p style="color: var(--text-danger);">Failed to load sync logs.</p></div>`;
        }
    }

    // Theme change listener for chart palette
    window.addEventListener('krishi:themeChanged', () => {
        initOrUpdateStateComparisonChart();
    });
    window.addEventListener('krishi:languageChanged', () => {
        try {
            if (window.KrishiVoice && typeof window.KrishiVoice.stop === 'function') {
                window.KrishiVoice.stop();
            } else if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
                window.speechSynthesis.cancel();
            }
        } catch (e) {}
        if (activeSubtab === 'trends' && (trendsState.marketsData.length > 0 || trendsState.stateComparisonData)) {
            renderFullPriceTrendsView();
        } else if (activeSubtab === 'alerts') {
            renderPriceAlertsView(null, cropAlertsState.isMandiAlertsEnabled);
        }
    });
    try {
        const themeObserver = new MutationObserver(() => {
            initOrUpdateStateComparisonChart();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (e) {}

    // -------------------------------------------------------------
    // 5. Initialization on DOMContentLoaded
    // -------------------------------------------------------------
    const bootstrapWorkspace = () => {
        try {
            if ('speechSynthesis' in window && window.speechSynthesis.getVoices) {
                window.speechSynthesis.getVoices();
            }
        } catch (e) {}
        initSubtabRouting();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrapWorkspace);
    } else {
        bootstrapWorkspace();
    }
})();
