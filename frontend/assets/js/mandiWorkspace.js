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
        farmerLocation: null,
        availableCommodities: [
            'Tomato', 'Potato', 'Onion', 'Banana', 'Green Chilli',
            'Brinjal', 'Bhindi(Ladies Finger)', 'Cabbage', 'Wheat', 'Paddy'
        ],
        availableStates: [],
        availableDistricts: []
    };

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

    // Helper: Format arrival dates (YYYY-MM-DD -> DD MMM YYYY)
    function formatArrivalDate(dateStr) {
        if (!dateStr) return 'Not Reported';
        const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) {
            const d = new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
            return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        }
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? String(dateStr) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    // Helper: Format ISO timestamp
    function formatTimestamp(isoStr) {
        if (!isoStr) return 'Not Available';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr);
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
            ', ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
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

    // -------------------------------------------------------------
    // 1. Navigation & Subtab Switching
    // -------------------------------------------------------------
    function switchMandiSubtab(tabName, updateHash = true) {
        // Alias legacy #dashboard route directly to #trends
        if (tabName === 'dashboard') {
            tabName = 'trends';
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
        const hash = window.location.hash.replace('#', '').toLowerCase();
        if (hash === 'dashboard') {
            switchMandiSubtab('trends', false);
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

    // Resolve farmer location in required order: Profile -> Geolocation (if granted) -> Manual
    function resolveInitialFarmerLocation() {
        try {
            const storedFarmer = JSON.parse(localStorage.getItem('farmer') || 'null');
            if (storedFarmer) {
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

                if (storedFarmer.state && !trendsState.state) {
                    trendsState.state = storedFarmer.state;
                }
                if (storedFarmer.district && !trendsState.district) {
                    trendsState.district = storedFarmer.district;
                }
                return;
            }
        } catch (e) {
            // Profile read failure fallback
        }

        // Check if GPS was permitted previously in this session
        const sessionGps = sessionStorage.getItem('farmer_gps_loc');
        if (sessionGps) {
            try {
                trendsState.farmerLocation = JSON.parse(sessionGps);
            } catch (e) { }
        }
    }

    async function initPriceTrendsDashboard() {
        const container = document.getElementById('mandiSubtabContent_trends');
        if (!container) return;

        resolveInitialFarmerLocation();

        // Load commodity and state options in parallel
        try {
            const [commRes, stateRes] = await Promise.all([
                fetch(`${API_BASE}/market-prices/commodities`).catch(() => null),
                fetch(`${API_BASE}/market-prices/states`).catch(() => null)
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
            // Build query params for /compare
            const params = new URLSearchParams();
            params.append('commodity', trendsState.commodity);
            if (trendsState.state) params.append('state', trendsState.state);
            if (trendsState.district) params.append('district', trendsState.district);

            // Build query params for /state-comparison
            const stateCompParams = new URLSearchParams();
            stateCompParams.append('commodity', trendsState.commodity);
            if (trendsState.district) stateCompParams.append('district', trendsState.district);
            if (trendsState.state) stateCompParams.append('state', trendsState.state);

            // Fetch compare data, history, and state comparison in parallel
            const [compareRes, historyRes, stateCompRes] = await Promise.all([
                fetch(`${API_BASE}/market-prices/compare?${params.toString()}`),
                fetch(`${API_BASE}/market-prices/history?commodity=${encodeURIComponent(trendsState.commodity)}&days=90`),
                fetch(`${API_BASE}/market-prices/state-comparison?${stateCompParams.toString()}`).catch(() => null)
            ]);

            const compareData = await compareRes.json();
            const historyData = await historyRes.json();
            const stateCompData = (stateCompRes && stateCompRes.ok) ? await stateCompRes.json() : null;

            trendsState.marketsData = compareData.markets || [];
            trendsState.historyData = historyData.history || [];
            trendsState.stateComparisonData = stateCompData;

            // Sort markets by modal price descending for ranking
            trendsState.marketsData.sort((a, b) => (b.modal_price || 0) - (a.modal_price || 0));

            // Default selected market to the highest modal price market
            if (trendsState.marketsData.length > 0) {
                if (!trendsState.selectedMarket || !trendsState.marketsData.find(m => m.market === trendsState.selectedMarket.market)) {
                    trendsState.selectedMarket = trendsState.marketsData[0];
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
        const markets = trendsState.marketsData;
        const history = trendsState.historyData;
        const selected = trendsState.selectedMarket;
        const loc = trendsState.farmerLocation;

        // Determine latest arrival date among displayed markets
        let latestArrivalDateStr = 'Not Reported';
        if (markets.length > 0) {
            const sortedDates = [...markets].map(m => m.arrival_date).filter(Boolean).sort().reverse();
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

        // Commodity search options datalist
        const datalistOptions = (trendsState.availableCommodities || []).map(c => {
            const cName = typeof c === 'string' ? c : (c.commodity || '');
            return `<option value="${escapeHtml(cName)}">`;
        }).join('');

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
        if (loc && (loc.district || loc.state)) {
            const locName = [loc.district, loc.state].filter(Boolean).join(', ');
            locationTagHtml = `<span class="workspace-badge workspace-badge-info" style="margin-left: 0.5rem;"><i class="fas fa-location-dot"></i> Profile: ${escapeHtml(locName)}</span>`;
        }

        container.innerHTML = `
            <!-- Top Header & Subtitle -->
            <div class="workspace-section-header">
                <h2>
                    <i class="fas fa-arrow-trend-up" style="color: var(--brand-primary, #16a34a);"></i> Price Trends
                    ${locationTagHtml}
                </h2>
                <p>Compare mandi prices, find suitable selling options for your crop, and explore verified historical movements.</p>
            </div>

            <!-- Content Section 1: Crop Search & Location Filters -->
            <div class="trends-filter-card">
                <form onsubmit="event.preventDefault(); window.trendsApplyFilters();">
                    <div class="trends-filter-grid">
                        <div class="trends-filter-field" style="flex: 1.2;">
                            <label for="trendsCommodityInput">Commodity Name</label>
                            <input type="text" id="trendsCommodityInput" list="trendsCommodityDatalist" value="${escapeHtml(comm)}" placeholder="Search crop (e.g. Tomato, Onion)..." autocomplete="off" onchange="window.trendsSetCrop(this.value)">
                            <datalist id="trendsCommodityDatalist">
                                ${datalistOptions}
                            </datalist>
                        </div>

                        <div class="trends-filter-field">
                            <label for="trendsStateSelect">State</label>
                            <select id="trendsStateSelect" onchange="window.trendsSetState(this.value)">
                                ${stateOptions}
                            </select>
                        </div>

                        <div class="trends-filter-field">
                            <label for="trendsDistrictInput">District</label>
                            <input type="text" id="trendsDistrictInput" value="${escapeHtml(trendsState.district)}" placeholder="All or specific district..." onchange="window.trendsSetDistrict(this.value)">
                        </div>

                        <div style="display: flex; gap: 0.5rem;">
                            <button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsUseGPS()" title="Use browser GPS coordinates" style="padding: 0.6rem 0.85rem; font-size: 0.85rem; flex: 1;">
                                <i class="fas fa-location-crosshairs"></i> GPS
                            </button>
                            <button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsResetFilters()" title="Reset to all markets" style="padding: 0.6rem 0.85rem; font-size: 0.85rem;">
                                <i class="fas fa-rotate-left"></i> Reset
                            </button>
                        </div>
                    </div>

                    <!-- Quick Crop Chips & Arrival Date Indicator -->
                    <div class="quick-crops-bar">
                        <span style="font-weight: 700; color: var(--text-muted); font-size: 0.78rem; text-transform: uppercase;">Quick Crops:</span>
                        ${quickCropsHtml}
                        <div style="margin-left: auto; display: flex; align-items: center; gap: 0.4rem; font-size: 0.82rem; color: var(--text-muted);">
                            <i class="fas fa-calendar-check" style="color: var(--brand-primary, #16a34a);"></i>
                            <span>Reported Arrival: <strong>${latestArrivalDateStr}</strong></span>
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
                ${renderBestMarketsSection(markets, comm)}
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

        // Scope filter notice (Honest disclosure: not a national state comparison when filtered)
        const isDistrictFiltered = Boolean((data && data.isDistrictFiltered) || trendsState.district);
        const isStateFiltered = Boolean((data && data.isStateFiltered) || trendsState.state);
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
                        <h3><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a);"></i> State-wise Price Comparison</h3>
                        <p class="state-comparison-subtitle">Compare the selected crop's modal prices across states.</p>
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
    function renderBestMarketsSection(markets, commodity) {
        if (!markets || markets.length === 0) {
            return `
                <div class="workspace-card">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-trophy" style="color: #eab308; margin-right: 0.5rem;"></i> Best Available Markets for ${escapeHtml(commodity)}</span>
                    </div>
                    <div class="workspace-empty-state" style="padding: 2rem 1rem;">
                        <i class="fas fa-store-slash"></i>
                        <h3>No Reported Markets for ${escapeHtml(commodity)}</h3>
                        <p>No mandi records found matching your selected crop and location filter. Try choosing "All States" or searching another commodity.</p>
                    </div>
                </div>
            `;
        }

        const topMarkets = markets.slice(0, 3);
        const highestModal = markets[0].modal_price;

        const cardsHtml = topMarkets.map((m, idx) => {
            const isTop = idx === 0;
            const distKm = getMarketDistance(m);
            const distBadge = distKm !== null ? `<span style="font-size: 0.8rem; color: var(--text-muted);"><i class="fas fa-route"></i> ~${distKm} km</span>` : '';

            return `
                <div class="best-market-card ${isTop ? 'highest-price' : ''}" onclick="window.trendsSelectMarket('${escapeHtml(m.market)}')">
                    <div class="best-market-rank-badge">
                        ${isTop ? '<i class="fas fa-crown"></i> #1 Highest Modal' : `#${idx + 1} Best Price`}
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
                    <div style="border-top: 1px dashed var(--border-color, #e2e8f0); padding-top: 0.65rem; display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem;">
                        <span style="color: var(--text-muted);"><i class="fas fa-calendar"></i> ${formatArrivalDate(m.arrival_date)}</span>
                        ${distBadge}
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="workspace-card" style="margin-bottom: 1.75rem;">
                <div class="workspace-card-title">
                    <span>
                        <i class="fas fa-trophy" style="color: #eab308; margin-right: 0.5rem;"></i>
                        Best Available Markets for <strong>${escapeHtml(commodity)}</strong>
                    </span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">
                        Ranked by verified modal price (${markets.length} markets found)
                    </span>
                </div>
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
    function renderChartAndDetailsSection(markets, selectedMarket, commodity) {
        if (!markets || markets.length === 0) {
            return '';
        }

        const maxModalPrice = Math.max(...markets.map(m => m.modal_price || 0), 1);
        const displayLimit = trendsState.showAllBars ? markets.length : Math.min(6, markets.length);
        const displayedMarkets = markets.slice(0, displayLimit);

        // Build horizontal bar chart items
        const barsHtml = displayedMarkets.map((m, idx) => {
            const isHighest = idx === 0;
            const isSelected = selectedMarket && selectedMarket.market === m.market;
            const pct = Math.max(12, Math.round((m.modal_price / maxModalPrice) * 100));

            return `
                <div class="horizontal-bar-item ${isSelected ? 'selected' : ''}" onclick="window.trendsSelectMarket('${escapeHtml(m.market)}')" role="button" tabindex="0" aria-label="${escapeHtml(m.market)}: ₹${m.modal_price}">
                    <div class="horizontal-bar-meta">
                        <div>
                            <strong>${escapeHtml(m.market)}</strong>
                            <span style="font-size: 0.8rem; color: var(--text-muted); margin-left: 0.4rem;">(${escapeHtml(m.district)})</span>
                            ${isHighest ? '<span class="workspace-badge workspace-badge-success" style="margin-left: 0.4rem; padding: 1px 6px; font-size: 0.7rem;">Top Price</span>' : ''}
                        </div>
                        <span class="price-val">₹${m.modal_price.toLocaleString()}</span>
                    </div>
                    <div class="horizontal-bar-track">
                        <div class="horizontal-bar-fill ${isHighest ? 'highest' : ''}" style="width: ${pct}%;"></div>
                    </div>
                </div>
            `;
        }).join('');

        // Expand toggle button
        const toggleBtnHtml = markets.length > 6 ? `
            <div style="text-align: center; margin-top: 1rem;">
                <button type="button" class="workspace-btn workspace-btn-secondary" onclick="window.trendsToggleAllBars()" style="font-size: 0.85rem; padding: 0.45rem 1rem;">
                    ${trendsState.showAllBars ? '<i class="fas fa-chevron-up"></i> Show Fewer Markets' : `<i class="fas fa-chevron-down"></i> View All ${markets.length} Markets`}
                </button>
            </div>
        ` : '';

        // Selected Market Details Panel
        const sel = selectedMarket || markets[0];
        const distKm = getMarketDistance(sel);
        const distRow = distKm !== null ? `<tr><td>Distance</td><td>~${distKm} km from your location</td></tr>` : '';

        const detailsPanelHtml = `
            <div class="market-detail-panel">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.75rem;">
                    <div>
                        <span style="font-size: 0.75rem; font-weight: 700; color: var(--brand-primary, #16a34a); text-transform: uppercase; letter-spacing: 0.5px;">Selected Market</span>
                        <h4 style="font-size: 1.25rem; font-weight: 700; color: var(--text-primary); margin: 0.2rem 0;">${escapeHtml(sel.market)}</h4>
                        <span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(sel.district)}, ${escapeHtml(sel.state)}</span>
                    </div>
                    <span class="workspace-badge workspace-badge-info">Verified Arrival</span>
                </div>

                <div class="detail-price-hero">
                    <div class="price-big">₹${sel.modal_price.toLocaleString()}</div>
                    <div class="price-unit">Modal Price per Quintal</div>
                </div>

                <table class="detail-meta-table">
                    <tbody>
                        <tr><td>Commodity</td><td>${escapeHtml(sel.commodity || commodity)}</td></tr>
                        <tr><td>Variety / Grade</td><td>${escapeHtml(sel.variety || 'Standard / FAQ')}</td></tr>
                        <tr><td>Reported Min</td><td>₹${sel.min_price.toLocaleString()}</td></tr>
                        <tr><td>Reported Max</td><td>₹${sel.max_price.toLocaleString()}</td></tr>
                        <tr><td>Arrival Date</td><td>${formatArrivalDate(sel.arrival_date)}</td></tr>
                        ${distRow}
                    </tbody>
                </table>

                <button type="button" class="workspace-btn workspace-btn-primary" style="width: 100%;" onclick="window.trendsViewMarketInTable('${escapeHtml(sel.market)}')">
                    <i class="fas fa-table-cells"></i> View in Market Prices Table
                </button>
            </div>
        `;

        return `
            <div class="workspace-card" style="margin-bottom: 1.75rem;">
                <div class="workspace-card-title">
                    <span><i class="fas fa-chart-column" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Mandi Price Comparison & Details</span>
                    <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">Click any market bar to inspect detailed price metrics</span>
                </div>

                <div class="comparison-split-layout">
                    <!-- Left: Horizontal Bar Chart -->
                    <div>
                        <div style="font-size: 0.88rem; color: var(--text-muted); margin-bottom: 0.5rem;">
                            Comparing modal prices across ${markets.length} available mandis:
                        </div>
                        <div class="horizontal-bar-list">
                            ${barsHtml}
                        </div>
                        ${toggleBtnHtml}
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
        if (!history || history.length === 0) {
            return `
                <div class="workspace-card" style="margin-bottom: 1.75rem;">
                    <div class="workspace-card-title">
                        <span><i class="fas fa-chart-line" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Historical Price Trends: <strong>${escapeHtml(commodity)}</strong></span>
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
                        <span><i class="fas fa-chart-line" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Historical Price Movement: <strong>${escapeHtml(commodity)}</strong></span>
                        ${changePill}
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
                    <span><i class="fas fa-lightbulb" style="color: #eab308; margin-right: 0.5rem;"></i> What This Means for You</span>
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
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        fetchTrendsMarketData();
    };

    window.trendsSetState = function (state) {
        trendsState.state = state;
        trendsState.district = ''; // Reset district when state changes
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        fetchTrendsMarketData();
    };

    window.trendsSetDistrict = function (district) {
        trendsState.district = district.trim();
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        fetchTrendsMarketData();
    };

    window.trendsApplyFilters = function () {
        const cropInput = document.getElementById('trendsCommodityInput');
        const stateSelect = document.getElementById('trendsStateSelect');
        const distInput = document.getElementById('trendsDistrictInput');

        if (cropInput && cropInput.value) trendsState.commodity = cropInput.value.trim();
        if (stateSelect) trendsState.state = stateSelect.value;
        if (distInput) trendsState.district = distInput.value.trim();

        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        fetchTrendsMarketData();
    };

    window.trendsResetFilters = function () {
        trendsState.commodity = 'Tomato';
        trendsState.state = '';
        trendsState.district = '';
        trendsState.showAllBars = false;
        trendsState.showAllStates = false;
        trendsState.stateSortOrder = 'desc';
        fetchTrendsMarketData();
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

    window.trendsSelectMarket = function (marketName) {
        const found = trendsState.marketsData.find(m => m.market === marketName);
        if (found) {
            trendsState.selectedMarket = found;
            // Update only chart and details panel without full rerender
            const chartDetailsEl = document.getElementById('trendsSection_ChartDetails');
            if (chartDetailsEl) {
                chartDetailsEl.innerHTML = renderChartAndDetailsSection(trendsState.marketsData, found, trendsState.commodity);
            }
            const insightsEl = document.getElementById('trendsSection_Insights');
            if (insightsEl) {
                insightsEl.innerHTML = renderActionableInsightsSection(trendsState.marketsData, trendsState.commodity, found);
            }
        }
    };

    window.trendsToggleAllBars = function () {
        trendsState.showAllBars = !trendsState.showAllBars;
        const chartDetailsEl = document.getElementById('trendsSection_ChartDetails');
        if (chartDetailsEl) {
            chartDetailsEl.innerHTML = renderChartAndDetailsSection(trendsState.marketsData, trendsState.selectedMarket, trendsState.commodity);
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

        navigator.geolocation.getCurrentPosition(
            pos => {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                trendsState.farmerLocation = { source: 'gps', lat, lon };
                sessionStorage.setItem('farmer_gps_loc', JSON.stringify(trendsState.farmerLocation));
                fetchTrendsMarketData();
            },
            err => {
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

    // Crop Alerts State
    let cropAlertsState = {
        availableCrops: [],
        selectedCrops: [],
        searchQuery: '',
        isSaving: false
    };

    function renderPriceAlertsView(container, isMandiAlertsEnabled) {
        if (!container) container = document.getElementById('mandiSubtabContent_alerts');
        if (!container) return;

        // Push permission status
        let pushStatusBadge = '<span class="workspace-badge workspace-badge-info"><i class="fas fa-bell"></i> Web Push Ready</span>';
        if ('Notification' in window) {
            if (Notification.permission === 'granted') {
                pushStatusBadge = '<span class="workspace-badge workspace-badge-success"><i class="fas fa-check"></i> Push Permitted</span>';
            } else if (Notification.permission === 'denied') {
                pushStatusBadge = '<span class="workspace-badge workspace-badge-warning"><i class="fas fa-ban"></i> Push Blocked</span>';
            }
        }

        container.innerHTML = `
            <div class="workspace-section-header">
                <h2><i class="fas fa-bell" style="color: var(--brand-primary, #16a34a);"></i> Mandi Price Alerts & Preferences</h2>
                <p>Manage notification triggers and delivery channels for commodity prices in your region.</p>
            </div>

            <!-- Card 1: Farmer Alert Setting -->
            <div class="workspace-card">
                <div class="workspace-card-title">
                    <span><i class="fas fa-sliders" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Farmer Alert Setting</span>
                    <span id="alertStatusBadge" class="workspace-badge ${isMandiAlertsEnabled ? 'workspace-badge-success' : 'workspace-badge-warning'}">
                        ${isMandiAlertsEnabled ? '<i class="fas fa-check"></i> Alerts Active' : '<i class="fas fa-pause"></i> Alerts Paused'}
                    </span>
                </div>

                <!-- Daily Mandi Price Movements Setting -->
                <div style="border: 1px solid var(--border-color, #e2e8f0); border-radius: 10px; padding: 1.25rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; background: var(--bg-surface-secondary, #f8fafc);">
                    <div>
                        <strong style="display: block; font-size: 1.05rem; color: var(--text-primary, #0f172a); margin-bottom: 0.25rem;">Daily Mandi Price Movements</strong>
                        <span style="font-size: 0.88rem; color: var(--text-muted, #64748b);">Receive morning updates when synchronized arrivals in your region shift significantly.</span>
                    </div>
                    <label style="position: relative; display: inline-block; width: 50px; height: 28px; flex-shrink: 0; cursor: pointer;">
                        <input type="checkbox" id="chkMandiAlerts" ${isMandiAlertsEnabled ? 'checked' : ''} onchange="window.toggleMandiAlertsPref(this.checked)" style="opacity: 0; width: 0; height: 0;">
                        <span id="chkMandiSlider" style="position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: ${isMandiAlertsEnabled ? '#16a34a' : '#cbd5e1'}; transition: .3s; border-radius: 34px;"></span>
                    </label>
                </div>

                <!-- New Section: Select Crops for Price Alerts (inside Farmer Alert Setting card) -->
                <div class="crop-alert-section" id="cropAlertsSubSection">
                    <div class="crop-alert-header">
                        <h3><i class="fas fa-seedling" style="color: var(--brand-primary, #16a34a);"></i> Select Crops for Price Alerts</h3>
                        <span id="cropAlertCountBadge" class="workspace-badge workspace-badge-info">
                            ${cropAlertsState.selectedCrops.length} ${cropAlertsState.selectedCrops.length === 1 ? 'Crop' : 'Crops'} Selected
                        </span>
                    </div>
                    <p class="crop-alert-subtitle">
                        Choose the commodities you want price alerts for. Unselected crops will not send price alerts, and each selected crop can be toggled on or off individually.
                    </p>

                    <!-- Search Field and Web Push Button -->
                    <div class="crop-alert-search-row">
                        <div class="crop-alert-search-wrapper">
                            <i class="fas fa-magnifying-glass"></i>
                            <input type="text" id="cropAlertSearchInput" class="crop-alert-search-input" placeholder="Search commodity (e.g. Tomato, Onion, Cotton)..." oninput="window.filterCropAlertChoices(this.value)" autocomplete="off">
                        </div>
                        <button type="button" class="btn btn-outline" id="btnRequestPushPermission" onclick="window.enablePushNotificationsForAlerts()" style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; padding: 0.6rem 0.95rem; border-radius: 8px;">
                            ${pushStatusBadge}
                        </button>
                    </div>

                    <!-- Available Crops Picker -->
                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted, #64748b); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 0.35rem;">
                        Available Crops (Click to Add):
                    </div>
                    <div class="available-crops-picker" id="availableCropsContainer">
                        ${renderAvailableCropsHtml()}
                    </div>

                    <!-- Selected Crops List -->
                    <div class="selected-crops-container">
                        <div class="selected-crops-header">
                            <span>Selected Crops (<span id="selectedCropsCount">${cropAlertsState.selectedCrops.length}</span>)</span>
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

                    <!-- Save Preferences Footer -->
                    <div class="crop-alert-footer">
                        <div id="cropAlertsFeedbackMsg" style="font-size: 0.85rem; font-weight: 500; display: none;"></div>
                        <div style="margin-left: auto;">
                            <button type="button" id="btnSaveCropAlerts" class="crop-alert-save-btn" onclick="window.saveCropAlertPreferences()">
                                <i class="fas fa-floppy-disk"></i> <span>Save Preferences</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div id="alertFeedbackMsg" style="display: none; padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.88rem; margin-top: 1rem;"></div>
            </div>

            <!-- Card 2: Delivery Channel Availability -->
            <div class="workspace-card">
                <div class="workspace-card-title">
                    <span><i class="fas fa-tower-broadcast" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> Delivery Channel Availability</span>
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem;">
                    <div style="border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 1rem;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
                            <strong><i class="fas fa-mobile-screen-button" style="color: var(--brand-primary, #16a34a); margin-right: 0.4rem;"></i> Web Push (FCM)</strong>
                            <span class="workspace-badge workspace-badge-success">Supported</span>
                        </div>
                        <p style="font-size: 0.82rem; color: var(--text-muted); margin: 0;">Instant push alerts delivered directly to your registered smartphone and browser.</p>
                    </div>
                    <div style="border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 1rem;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
                            <strong><i class="fas fa-inbox" style="color: var(--brand-primary, #16a34a); margin-right: 0.4rem;"></i> Notification Center</strong>
                            <span class="workspace-badge workspace-badge-success">Supported</span>
                        </div>
                        <p style="font-size: 0.82rem; color: var(--text-muted); margin: 0;">In-app message history stored securely in your farmer account notification drawer.</p>
                    </div>
                    <div style="border: 1px solid var(--border-color, #e2e8f0); border-radius: 8px; padding: 1rem; opacity: 0.75;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
                            <strong><i class="fab fa-whatsapp" style="color: #25d366; margin-right: 0.4rem;"></i> WhatsApp & SMS</strong>
                            <span class="workspace-badge workspace-badge-info">Planned</span>
                        </div>
                        <p style="font-size: 0.82rem; color: var(--text-muted); margin: 0;">Carrier gateway integration is planned for future releases. Delivery is currently handled via Push & In-App.</p>
                    </div>
                </div>
            </div>

            <!-- Card 3: How Price Alerts Function -->
            <div class="workspace-card">
                <div class="workspace-card-title">
                    <span><i class="fas fa-circle-info" style="color: var(--brand-primary, #16a34a); margin-right: 0.5rem;"></i> How Price Alerts Function</span>
                </div>
                <div style="display: flex; flex-direction: column; gap: 0.75rem; font-size: 0.88rem; color: var(--text-secondary, #334155); line-height: 1.5;">
                    <div style="display: flex; align-items: flex-start; gap: 0.6rem;">
                        <i class="fas fa-check" style="color: var(--brand-primary, #16a34a); margin-top: 0.2rem;"></i>
                        <div><strong>Per-Crop Filtering:</strong> You only receive mandi price alerts for the specific commodities in your Selected Crops list that have "Alerts ON". Unselected or paused crops remain silent.</div>
                    </div>
                    <div style="display: flex; align-items: flex-start; gap: 0.6rem;">
                        <i class="fas fa-check" style="color: var(--brand-primary, #16a34a); margin-top: 0.2rem;"></i>
                        <div><strong>Significant Price Movement:</strong> Alerts are triggered when verified arrival data reports price increases or decreases of 10% or more compared to preceding recorded dates.</div>
                    </div>
                    <div style="display: flex; align-items: flex-start; gap: 0.6rem;">
                        <i class="fas fa-check" style="color: var(--brand-primary, #16a34a); margin-top: 0.2rem;"></i>
                        <div><strong>Quiet Hours Respected:</strong> Regular mandi notifications are dispatched in the morning and avoid disturbing you between 10:00 PM and 6:00 AM IST.</div>
                    </div>
                    <div style="display: flex; align-items: flex-start; gap: 0.6rem;">
                        <i class="fas fa-check" style="color: var(--brand-primary, #16a34a); margin-top: 0.2rem;"></i>
                        <div><strong>Transport & Net Return Factor:</strong> High reported modal prices do not guarantee higher net returns; always factor in transport expenses and mandi cess before traveling.</div>
                    </div>
                </div>
            </div>
        `;
    }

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

    // Helper: Render Selected Crops List
    function renderSelectedCropsHtml() {
        if (cropAlertsState.selectedCrops.length === 0) {
            return `
                <div class="empty-crops-placeholder">
                    <i class="fas fa-seedling" style="font-size: 1.4rem; color: #94a3b8; margin-bottom: 0.5rem; display: block;"></i>
                    No crops selected yet. Use the search bar or click any crop above to add it to your price alerts.
                </div>
            `;
        }

        return cropAlertsState.selectedCrops.map(item => {
            const cropName = item.crop;
            const isEnabled = item.enabled !== false;
            const safeName = escapeHtml(cropName);

            return `
                <div class="selected-crop-item" data-crop="${safeName}">
                    <div class="selected-crop-meta">
                        <div class="selected-crop-icon">
                            <i class="fas fa-seedling"></i>
                        </div>
                        <div class="selected-crop-name" title="${safeName}">
                            ${safeName}
                        </div>
                    </div>
                    <div class="selected-crop-actions">
                        <span id="cropStatusLabel_${safeName.replace(/[^a-zA-Z0-9]/g, '_')}" class="crop-status-pill ${isEnabled ? 'on' : 'off'}">
                            ${isEnabled ? 'Alerts ON' : 'Alerts OFF'}
                        </span>
                        <label class="crop-toggle-switch" title="Toggle alerts for ${safeName}">
                            <input type="checkbox" 
                                   ${isEnabled ? 'checked' : ''} 
                                   onchange="window.toggleCropAlertItem('${safeName}', this.checked)">
                            <span class="crop-toggle-slider"></span>
                        </label>
                        <button type="button" 
                                class="remove-crop-item-btn" 
                                onclick="window.removeCropAlertItem('${safeName}')" 
                                title="Remove ${safeName} from alerts">
                            <i class="fas fa-trash-can"></i>
                        </button>
                    </div>
                </div>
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
        if (existingIdx >= 0) {
            cropAlertsState.selectedCrops.splice(existingIdx, 1);
        } else {
            cropAlertsState.selectedCrops.push({ crop: cropName, enabled: true });
        }
        updateSelectedCropsDOM();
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
                if (badge) {
                    badge.className = `workspace-badge ${isChecked ? 'workspace-badge-success' : 'workspace-badge-warning'}`;
                    badge.innerHTML = isChecked ? '<i class="fas fa-check"></i> Alerts Active' : '<i class="fas fa-pause"></i> Alerts Paused';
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
    // 4. Subsection: Data Updates Loader (Unchanged)
    // -------------------------------------------------------------
    async function loadDataUpdatesData() {
        const container = document.getElementById('mandiSubtabContent_updates');
        if (!container) return;

        container.innerHTML = `
            <div style="text-align: center; padding: 3rem 1.5rem; color: var(--text-muted, #64748b);">
                <i class="fas fa-spinner fa-spin" style="font-size: 1.8rem; color: var(--brand-primary, #16a34a); margin-bottom: 0.75rem; display: block;"></i>
                <p>Loading synchronization audit history and logs...</p>
            </div>
        `;

        try {
            const res = await fetch(`${API_BASE}/market-prices/sync-status`);
            const data = await res.json();
            const logs = data.recentLogs || [];
            const latestArrivalDate = formatArrivalDate(data.latestArrivalDate);

            let logRows = '';
            if (logs.length > 0) {
                logRows = logs.map(l => {
                    const started = formatTimestamp(l.started_at);
                    const completed = l.completed_at ? formatTimestamp(l.completed_at) : 'In Progress';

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

                    return `
                        <tr>
                            <td><strong>${started}</strong></td>
                            <td><span class="workspace-badge ${badgeClass}">${escapeHtml(l.status)}</span>${errMsg}</td>
                            <td>${(l.records_received || 0).toLocaleString()}</td>
                            <td style="color: var(--brand-primary, #16a34a); font-weight: 600;">${(l.records_inserted || 0).toLocaleString()}</td>
                            <td style="color: ${l.records_failed > 0 ? '#b91c1c' : 'var(--text-muted)'}; font-weight: 600;">${(l.records_failed || 0).toLocaleString()}</td>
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
                    <p>Transparent audit trail detailing upstream Agmarknet pulls, arrival date freshness, and job execution logs.</p>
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
                        <div class="workspace-metric-icon"><i class="fas fa-clock"></i></div>
                        <div class="workspace-metric-info">
                            <div class="metric-num">06:00 AM IST</div>
                            <div class="metric-label">Scheduled Daily Sync</div>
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
                                    <th>Started At</th>
                                    <th>Status</th>
                                    <th>Received</th>
                                    <th>Processed (DB)</th>
                                    <th>Failed</th>
                                    <th>Completed At</th>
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
    try {
        const themeObserver = new MutationObserver(() => {
            initOrUpdateStateComparisonChart();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (e) {}

    // -------------------------------------------------------------
    // 5. Initialization on DOMContentLoaded
    // -------------------------------------------------------------
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSubtabRouting);
    } else {
        initSubtabRouting();
    }
})();
