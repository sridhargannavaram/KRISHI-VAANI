(function (window, document) {
    'use strict';

    const NAV_ITEMS = [
        { href: 'dashboard.html', icon: '/assets/icons/dashboard.png', key: 'nav_dashboard', fallback: 'Dashboard' },
        { href: 'marketplace.html', icon: '/assets/icons/market.png', key: 'nav_marketplace', fallback: 'Marketplace' },
        { href: 'crop-alerts.html', icon: '/assets/icons/shield.png', key: 'nav_crop_alerts', fallback: 'Crop Alerts' },
        { href: 'farm-accounts.html', icon: '/assets/icons/tractor.png', key: 'nav_farm_accounts', fallback: 'Farm Accounts' },
        { href: 'news.html', icon: '/assets/icons/news.png', key: 'nav_agri_news', fallback: 'Agri-News' }
    ];

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getCurrentPageFile() {
        const path = (window.location.pathname || '').split('/').pop() || 'dashboard.html';
        return path.toLowerCase();
    }

    function enhanceTopRowProfileAndInstall() {
        // Replace generic icon with Farmer initial monogram on Row 1 profile pill (use <div> so app.js querySelector('span') still targets #navProfileName)
        const profileBtn = document.getElementById('profileDropdownBtn');
        const oldProfileIcon = profileBtn?.querySelector('.nav-profile-icon');
        if (profileBtn && oldProfileIcon && !profileBtn.querySelector('.kv-nav-avatar-badge')) {
            let initial = 'F';
            try {
                const storedFarmer = JSON.parse(localStorage.getItem('farmer') || '{}');
                const fname = storedFarmer?.name || storedFarmer?.fullName || 'Farmer';
                initial = fname.trim().charAt(0).toUpperCase() || 'F';
            } catch (_) {}
            const badge = document.createElement('div');
            badge.className = 'kv-nav-avatar-badge';
            badge.id = 'kvHeaderAvatarDot';
            badge.textContent = initial;
            oldProfileIcon.replaceWith(badge);
        }

        // Mirror Install App inside Profile Dropdown so Row 1 stays clean
        const dropdown = document.getElementById('navProfileDropdown');
        const row1InstallBtn = document.getElementById('installPwaBtn');
        if (dropdown && row1InstallBtn && !document.getElementById('kvDropdownInstallBtn')) {
            const logoutItem = dropdown.querySelector('.popover-logout');
            const installLink = document.createElement('a');
            installLink.href = '#';
            installLink.id = 'kvDropdownInstallBtn';
            installLink.className = 'popover-item kv-popover-install-item';
            installLink.innerHTML = '<img src="/assets/icons/download.png" alt="Install App" class="kv-icon kv-icon-sm"><span data-i18n="nav_install_app">Install App</span>';
            installLink.onclick = function (e) {
                e.preventDefault();
                dropdown.classList.remove('show');
                if (typeof window.triggerPwaInstallPrompt === 'function') {
                    window.triggerPwaInstallPrompt();
                }
            };
            if (logoutItem) dropdown.insertBefore(installLink, logoutItem);
            else dropdown.appendChild(installLink);
        }
    }

    function syncLocationPillText() {
        const locEl = document.getElementById('kvHeaderLocText');
        if (!locEl) return;
        const { city, temp } = readCachedFarmContext();
        locEl.textContent = temp ? `${city} • ${temp}` : city;
    }

    function syncCropAlertsStatusDot() {
        const cropAlertsTab = document.querySelector('.header-nav-primary a[href="crop-alerts.html"]');
        if (!cropAlertsTab) return;

        let severity = '';
        try {
            const adv = JSON.parse(localStorage.getItem('krishi_agri_advisory_cache') || '{}');
            const risk = (adv?.cropAlertRisk || adv?.weatherRisk || '').toString().toLowerCase();
            if (risk.includes('high') || risk.includes('severe')) severity = 'high';
            else if (risk.includes('mod') || risk.includes('caution')) severity = 'moderate';
        } catch (_) {}

        let dot = cropAlertsTab.querySelector('.kv-nav-alert-dot');
        if (!severity) {
            if (dot) dot.remove();
            return;
        }
        if (!dot) {
            dot = document.createElement('span');
            dot.className = 'kv-nav-alert-dot';
            dot.setAttribute('aria-hidden', 'true');
            cropAlertsTab.appendChild(dot);
        }
        dot.classList.toggle('is-high', severity === 'high');
    }

    function syncMobileDockLabels() {
        const nav = document.getElementById('kvMobileBottomNav');
        if (!nav) return;
        NAV_ITEMS.forEach((item) => {
            const desktopLabel = document.querySelector(`.header-nav-primary a[href="${item.href}"] span`)?.innerText?.trim();
            const mobLabel = nav.querySelector(`a[href="${item.href}"] .kv-mob-label`);
            if (mobLabel && desktopLabel) {
                mobLabel.textContent = desktopLabel;
            }
        });
    }

    function ensureMobileBottomDock() {
        if (document.getElementById('kvMobileBottomNav')) return;
        const currentFile = getCurrentPageFile();

        const nav = document.createElement('nav');
        nav.id = 'kvMobileBottomNav';
        nav.className = 'kv-mobile-bottom-nav';
        nav.setAttribute('aria-label', 'Quick Navigation');

        nav.innerHTML = NAV_ITEMS.map((item) => {
            const isActive = currentFile === item.href || (currentFile === '' && item.href === 'dashboard.html') || (currentFile === 'subsidies.html' && item.href === 'news.html');
            const liveLabel = document.querySelector(`.header-nav-primary a[href="${item.href}"] span`)?.innerText?.trim() || item.fallback;
            return `
                <a href="${escapeHtml(item.href)}" class="kv-mob-tab ${isActive ? 'active' : ''}">
                    <span class="kv-mob-tab-icon">
                        <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.fallback)}" class="kv-icon kv-icon-sm">
                    </span>
                    <span class="kv-mob-label" data-i18n="${escapeHtml(item.key)}">${escapeHtml(liveLabel)}</span>
                </a>
            `;
        }).join('');

        document.body.appendChild(nav);
        document.body.classList.add('kv-has-bottom-nav');

        if (typeof window.applyAllTranslations === 'function') {
            try {
                const activeLang = localStorage.getItem('krishiLang') || 'en';
                window.applyAllTranslations(activeLang);
            } catch (_) {}
        }
        syncMobileDockLabels();
    }

    function setupSmartScrollCollapse() {
        const header = document.querySelector('.app-header');
        if (!header) return;

        let lastY = window.scrollY || 0;
        let ticking = false;
        let suppressUntil = 0;

        const updateCollapseState = () => {
            ticking = false;
            if (window.innerWidth <= 768) {
                header.classList.remove('kv-nav-collapsed');
                lastY = window.scrollY || 0;
                return;
            }
            const now = Date.now();
            const y = window.scrollY || 0;
            if (now < suppressUntil) {
                lastY = y;
                return;
            }
            const delta = y - lastY;
            const currentlyCollapsed = header.classList.contains('kv-nav-collapsed');

            if (y < 70 && currentlyCollapsed) {
                header.classList.remove('kv-nav-collapsed');
                suppressUntil = now + 260;
            } else if (!currentlyCollapsed && delta > 14 && y > 160) {
                header.classList.add('kv-nav-collapsed');
                suppressUntil = now + 260;
            } else if (currentlyCollapsed && delta < -14) {
                header.classList.remove('kv-nav-collapsed');
                suppressUntil = now + 260;
            }
            lastY = y;
        };

        window.addEventListener('scroll', () => {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(updateCollapseState);
            }
        }, { passive: true });

        window.addEventListener('resize', () => {
            if (window.innerWidth <= 768) header.classList.remove('kv-nav-collapsed');
        });

        // Always expand Row 2 when a keyboard user focuses a tab inside it
        header.addEventListener('focusin', (e) => {
            if (e.target.closest('.header-nav-row')) {
                header.classList.remove('kv-nav-collapsed');
            }
        });
    }

    function ensureHelpNavigation() {
        const currentFile = getCurrentPageFile();
        const primaryNav = document.querySelector('.header-nav-primary');
        if (primaryNav && !primaryNav.querySelector('a[href="help.html"]')) {
            const tab = document.createElement('a');
            tab.href = 'help.html';
            tab.className = `nav-tab ${currentFile === 'help.html' ? 'active' : ''}`;
            tab.innerHTML = '<i class="fas fa-circle-question kv-nav-help-icon" aria-hidden="true"></i> <span data-i18n="nav_help">Help</span>';
            primaryNav.appendChild(tab);
        }

        const dropdown = document.getElementById('navProfileDropdown');
        if (dropdown && !dropdown.querySelector('a[href="help.html"]')) {
            const logoutItem = dropdown.querySelector('.popover-logout');
            const helpLink = document.createElement('a');
            helpLink.href = 'help.html';
            helpLink.className = 'popover-item';
            helpLink.innerHTML = '<i class="fas fa-circle-question" aria-hidden="true" style="width:18px;text-align:center;color:var(--primary,#15803d);"></i> <span data-i18n="nav_help_centre">Help Centre</span>';
            if (logoutItem) dropdown.insertBefore(helpLink, logoutItem);
            else dropdown.appendChild(helpLink);
        }

        const drawerNav = document.querySelector('#mobileNavDrawer .mobile-drawer-nav-section');
        if (drawerNav && !drawerNav.querySelector('a[href="help.html"]')) {
            const drawerHelp = document.createElement('a');
            drawerHelp.href = 'help.html';
            drawerHelp.className = `mobile-drawer-link ${currentFile === 'help.html' ? 'active' : ''}`;
            drawerHelp.innerHTML = '<i class="fas fa-circle-question" aria-hidden="true" style="width:18px;text-align:center;color:var(--primary,#15803d);"></i> <span data-i18n="nav_help_centre">Help Centre</span>';
            drawerNav.appendChild(drawerHelp);
        }
    }

    function initModernNavigation() {
        if (!document.querySelector('.app-header')) return;
        enhanceTopRowProfileAndInstall();
        ensureHelpNavigation();
        syncCropAlertsStatusDot();
        ensureMobileBottomDock();
        setupSmartScrollCollapse();
        if (typeof window.applyAllTranslations === 'function' && typeof window.getAppLanguage === 'function') {
            try { window.applyAllTranslations(window.getAppLanguage()); } catch (_) {}
        }

        setTimeout(syncCropAlertsStatusDot, 1500);
        window.addEventListener('krishi:languageChanged', () => {
            setTimeout(() => {
                syncMobileDockLabels();
            }, 100);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initModernNavigation);
    } else {
        initModernNavigation();
    }
})(window, document);
