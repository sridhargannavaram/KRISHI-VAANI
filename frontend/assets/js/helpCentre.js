(function (window, document) {
  'use strict';

  const SUPPORTED_LANGS = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function resolveInitialLang() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const qLang = String(params.get('lang') || '').toLowerCase().trim();
      if (SUPPORTED_LANGS.includes(qLang)) return qLang;
    } catch (_) {}
    if (typeof window.getAppLanguage === 'function') {
      const appLang = String(window.getAppLanguage() || '').toLowerCase();
      if (SUPPORTED_LANGS.includes(appLang)) return appLang;
    }
    try {
      const stored = String(localStorage.getItem('krishiLang') || '').toLowerCase();
      if (SUPPORTED_LANGS.includes(stored)) return stored;
    } catch (_) {}
    return 'en';
  }

  function initHelpCentre() {
    const dataRoot = window.KRISHI_HELP_DATA;
    const mount = document.getElementById('helpContentMount');
    const tocMount = document.getElementById('helpTocMount');
    const mobileTocMount = document.getElementById('helpMobileTocPills');
    if (!dataRoot || !mount) return;

    const { TOPICS_META, PACKS } = dataRoot;
    const state = {
      lang: resolveInitialLang(),
      query: '',
      activeTopicId: TOPICS_META[0].id
    };

    const hasToken = (() => {
      try { return Boolean(localStorage.getItem('token')); } catch (_) { return false; }
    })();

    function getPack() {
      return PACKS[state.lang] || PACKS.en;
    }

    function matchesSearch(meta, topic, qLower) {
      if (!qLower) return true;
      const haystack = [
        String(meta.num),
        topic.title,
        topic.summary,
        topic.keywords,
        topic.whatItDoes,
        topic.whereToFind,
        topic.example,
        ...(topic.steps || []),
        ...(topic.importantNotes || [])
      ].join(' ').toLowerCase();
      return haystack.includes(qLower);
    }

    function accessTagFor(meta, ui) {
      if (meta.access === 'auth') return { cls: 'is-auth', text: ui.loginRequiredTag, icon: 'fa-lock' };
      if (meta.access === 'mixed') return { cls: 'is-mixed', text: ui.mixedTag, icon: 'fa-circle-half-stroke' };
      return { cls: 'is-public', text: ui.publicTag, icon: 'fa-lock-open' };
    }

    function updateChrome() {
      const pack = getPack();
      const ui = pack.ui;
      document.documentElement.lang = state.lang;
      document.title = `${ui.heroTitle} | KRISHI VAANI`;

      const sel = document.getElementById('helpLangSelect');
      if (sel && sel.value !== state.lang) sel.value = state.lang;

      const backLink = document.getElementById('helpBackLink');
      const backLabel = document.getElementById('helpBackLabel');
      if (backLink && backLabel) {
        backLink.href = hasToken ? 'dashboard.html' : 'index.html';
        backLabel.textContent = hasToken ? ui.backDashLabel : ui.backHomeLabel;
      }

      const heroBadge = document.getElementById('helpHeroBadge');
      const heroTitle = document.getElementById('helpHeroTitle');
      const heroSub = document.getElementById('helpHeroSub');
      const searchInput = document.getElementById('helpSearchInput');
      const clearBtn = document.getElementById('helpSearchClear');
      const tocHeading = document.getElementById('helpTocHeading');
      const mobileTocLabel = document.getElementById('helpMobileTocBtnLabel');
      const topBtnLabel = document.getElementById('helpFloatTopLabel');

      if (heroBadge) heroBadge.textContent = ui.badge;
      if (heroTitle) heroTitle.textContent = ui.heroTitle;
      if (heroSub) heroSub.textContent = ui.heroSubtitle;
      if (searchInput) searchInput.placeholder = ui.searchPlaceholder;
      if (clearBtn) clearBtn.textContent = ui.clearSearch;
      if (tocHeading) tocHeading.textContent = ui.topicsHeading;
      if (mobileTocLabel) mobileTocLabel.textContent = ui.mobileTopicsBtn;
      if (topBtnLabel) topBtnLabel.textContent = ui.backToTopLabel;
    }

    function renderGettingStarted(pack) {
      const ui = pack.ui;
      const stepsHtml = (pack.gettingStartedSteps || []).map((s, idx) => `
        <div class="kv-help-gs-step">
          <div class="kv-help-gs-num">${idx + 1}</div>
          <div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.desc)}</p>
          </div>
        </div>
      `).join('');

      return `
        <section class="kv-help-gs-card" id="getting-started" aria-labelledby="gsTitle">
          <div class="kv-help-gs-head">
            <div>
              <span class="kv-help-eyebrow">${esc(ui.gettingStartedEyebrow)}</span>
              <h2 id="gsTitle">${esc(ui.gettingStartedTitle)}</h2>
              <p>${esc(ui.gettingStartedDesc)}</p>
            </div>
            <div class="kv-help-gs-actions">
              <a href="${hasToken ? 'dashboard.html' : 'register.html'}" class="kv-help-btn kv-help-btn-primary">
                <i class="fas ${hasToken ? 'fa-gauge-high' : 'fa-user-plus'}" aria-hidden="true"></i>
                <span>${esc(hasToken ? ui.backDashLabel : ui.gettingStartedCta1)}</span>
              </a>
              <a href="marketplace.html" class="kv-help-btn kv-help-btn-secondary">
                <i class="fas fa-indian-rupee-sign" aria-hidden="true"></i>
                <span>${esc(ui.gettingStartedCta2)}</span>
              </a>
            </div>
          </div>
          <div class="kv-help-gs-grid">${stepsHtml}</div>
        </section>
      `;
    }

    function renderAll() {
      updateChrome();
      const pack = getPack();
      const ui = pack.ui;
      const qLower = state.query.trim().toLowerCase();

      const filtered = TOPICS_META.filter((meta) => {
        const topic = pack.topics[meta.id];
        return topic && matchesSearch(meta, topic, qLower);
      });

      const countEl = document.getElementById('helpTopicsCount');
      if (countEl) {
        countEl.textContent = ui.showingCount
          .replace('{shown}', String(filtered.length))
          .replace('{total}', String(TOPICS_META.length));
      }

      const clearBtn = document.getElementById('helpSearchClear');
      if (clearBtn) clearBtn.hidden = qLower.length === 0;

      // Render Desktop Sidebar TOC & Mobile Quick Pills
      const tocLinksHtml = TOPICS_META.map((meta) => {
        const t = pack.topics[meta.id];
        const isActive = state.activeTopicId === meta.id;
        return `
          <a href="#topic-${esc(meta.id)}" class="kv-help-toc-link ${isActive ? 'active' : ''}" data-help-jump="${esc(meta.id)}">
            <span class="kv-help-toc-num">${meta.num}</span>
            <span class="kv-help-toc-text">${esc(t.title)}</span>
          </a>
        `;
      }).join('');
      if (tocMount) tocMount.innerHTML = tocLinksHtml;

      const pillsHtml = TOPICS_META.map((meta) => {
        const t = pack.topics[meta.id];
        const isActive = state.activeTopicId === meta.id;
        return `
          <a href="#topic-${esc(meta.id)}" class="kv-help-pill ${isActive ? 'active' : ''}" data-help-jump="${esc(meta.id)}">
            ${meta.num}. ${esc(t.title)}
          </a>
        `;
      }).join('');
      if (mobileTocMount) mobileTocMount.innerHTML = pillsHtml;

      const gsHtml = qLower ? '' : renderGettingStarted(pack);

      if (filtered.length === 0) {
        mount.innerHTML = `
          <div class="kv-help-empty" role="status">
            <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
            <h2>${esc(ui.noResultsTitle)}</h2>
            <p>${esc(ui.noResultsDesc)}</p>
            <button type="button" class="kv-help-btn kv-help-btn-primary" id="helpEmptyResetBtn">${esc(ui.clearSearch)}</button>
          </div>
        `;
        return;
      }

      const cardsHtml = filtered.map((meta, idx) => {
        const t = pack.topics[meta.id];
        const tag = accessTagFor(meta, ui);
        const prevMeta = idx > 0 ? filtered[idx - 1] : null;
        const nextMeta = idx < filtered.length - 1 ? filtered[idx + 1] : null;

        const stepsList = (t.steps || []).map((st) => `<li>${esc(st)}</li>`).join('');
        const notesList = (t.importantNotes || []).map((nt) => `<li>${esc(nt)}</li>`).join('');

        return `
          <article class="kv-help-topic-card" id="topic-${esc(meta.id)}" data-topic-id="${esc(meta.id)}">
            <header class="kv-help-topic-head">
              <div class="kv-help-topic-title-wrap">
                <div class="kv-help-topic-icon" aria-hidden="true"><i class="fas ${esc(meta.icon)}"></i></div>
                <div>
                  <div class="kv-help-topic-meta-row">
                    <span class="kv-help-topic-num">${meta.num} / ${TOPICS_META.length}</span>
                    <span class="kv-help-access-badge ${tag.cls}"><i class="fas ${tag.icon}" aria-hidden="true"></i> ${esc(tag.text)}</span>
                  </div>
                  <h2 class="kv-help-topic-title">${meta.num}. ${esc(t.title)}</h2>
                  <p class="kv-help-topic-summary">${esc(t.summary)}</p>
                </div>
              </div>
              <a href="${esc(meta.link)}" class="kv-help-open-link">
                <span>${esc(ui.openFeatureLabel)}</span>
                <i class="fas fa-arrow-right" aria-hidden="true"></i>
              </a>
            </header>

            <div class="kv-help-info-grid">
              <div class="kv-help-info-box">
                <h3><i class="fas fa-circle-info" aria-hidden="true"></i> ${esc(ui.whatItDoesLabel)}</h3>
                <p>${esc(t.whatItDoes)}</p>
              </div>
              <div class="kv-help-info-box">
                <h3><i class="fas fa-compass" aria-hidden="true"></i> ${esc(ui.whereToFindLabel)}</h3>
                <p>${esc(t.whereToFind)}</p>
              </div>
            </div>

            <div class="kv-help-body-split">
              <div class="kv-help-steps-col">
                <h3><i class="fas fa-list-ol" aria-hidden="true"></i> ${esc(ui.stepsLabel)}</h3>
                <ol class="kv-help-steps">${stepsList}</ol>

                <div class="kv-help-example">
                  <h4><i class="fas fa-lightbulb" aria-hidden="true"></i> ${esc(ui.exampleLabel)}</h4>
                  <p>${esc(t.example)}</p>
                </div>

                <div class="kv-help-important">
                  <h4><i class="fas fa-circle-exclamation" aria-hidden="true"></i> ${esc(ui.importantLabel)}</h4>
                  <ul>${notesList}</ul>
                </div>
              </div>

              <figure class="kv-help-figure">
                <img src="${esc(meta.img)}" alt="${esc(t.caption)}" loading="lazy" class="kv-help-screenshot">
                <figcaption>${esc(t.caption)}</figcaption>
              </figure>
            </div>

            <footer class="kv-help-topic-foot">
              <div>
                ${prevMeta ? `<a href="#topic-${esc(prevMeta.id)}" class="kv-help-nav-btn" data-help-jump="${esc(prevMeta.id)}"><i class="fas fa-arrow-left" aria-hidden="true"></i> <span>${esc(ui.prevTopicLabel)}: ${prevMeta.num}. ${esc(pack.topics[prevMeta.id].title)}</span></a>` : ''}
              </div>
              <div>
                ${nextMeta ? `<a href="#topic-${esc(nextMeta.id)}" class="kv-help-nav-btn" data-help-jump="${esc(nextMeta.id)}"><span>${esc(ui.nextTopicLabel)}: ${nextMeta.num}. ${esc(pack.topics[nextMeta.id].title)}</span> <i class="fas fa-arrow-right" aria-hidden="true"></i></a>` : ''}
              </div>
            </footer>
          </article>
        `;
      }).join('');

      mount.innerHTML = gsHtml + cardsHtml;
    }

    function setActiveToc(topicId) {
      if (!topicId || state.activeTopicId === topicId) return;
      state.activeTopicId = topicId;
      document.querySelectorAll('[data-help-jump]').forEach((el) => {
        el.classList.toggle('active', el.getAttribute('data-help-jump') === topicId);
      });
    }

    function jumpToTopic(topicId) {
      const target = document.getElementById(`topic-${topicId}`);
      if (!target) return;
      setActiveToc(topicId);
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try {
        history.replaceState(null, '', `#topic-${topicId}`);
      } catch (_) {}
    }

    // Event bindings
    const langSelect = document.getElementById('helpLangSelect');
    if (langSelect) {
      langSelect.addEventListener('change', (e) => {
        const nextLang = String(e.target.value || 'en').toLowerCase();
        if (!SUPPORTED_LANGS.includes(nextLang)) return;
        state.lang = nextLang;
        if (typeof window.setAppLanguage === 'function') {
          window.setAppLanguage(nextLang);
        } else {
          try { localStorage.setItem('krishiLang', nextLang); } catch (_) {}
          window.dispatchEvent(new CustomEvent('krishi:languageChanged', { detail: { language: nextLang } }));
        }
        renderAll();
      });
    }

    window.addEventListener('krishi:languageChanged', (ev) => {
      const next = ev && ev.detail && ev.detail.language ? String(ev.detail.language).toLowerCase() : '';
      if (SUPPORTED_LANGS.includes(next) && next !== state.lang) {
        state.lang = next;
        renderAll();
      }
    });

    const searchInput = document.getElementById('helpSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.query = e.target.value || '';
        renderAll();
      });
    }

    const clearBtn = document.getElementById('helpSearchClear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.query = '';
        if (searchInput) searchInput.value = '';
        renderAll();
      });
    }

    document.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-help-jump]');
      if (jump) {
        e.preventDefault();
        jumpToTopic(jump.getAttribute('data-help-jump'));
        return;
      }
      if (e.target && e.target.id === 'helpEmptyResetBtn') {
        state.query = '';
        if (searchInput) searchInput.value = '';
        renderAll();
      }
    });

    const mobileTocBtn = document.getElementById('helpMobileTocToggle');
    const mobileTocDrawer = document.getElementById('helpMobileTocPills');
    if (mobileTocBtn && mobileTocDrawer) {
      mobileTocBtn.addEventListener('click', () => {
        const expanded = mobileTocBtn.getAttribute('aria-expanded') === 'true';
        mobileTocBtn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        mobileTocDrawer.classList.toggle('is-open', !expanded);
      });
    }

    // Track visible topic on scroll without losing place
    let scrollTick = false;
    window.addEventListener('scroll', () => {
      if (scrollTick) return;
      scrollTick = true;
      window.requestAnimationFrame(() => {
        scrollTick = false;
        const cards = document.querySelectorAll('.kv-help-topic-card');
        let bestId = null;
        let bestTop = -Infinity;
        cards.forEach((card) => {
          const rect = card.getBoundingClientRect();
          if (rect.top <= 170 && rect.top > bestTop) {
            bestTop = rect.top;
            bestId = card.getAttribute('data-topic-id');
          }
        });
        if (bestId) setActiveToc(bestId);
      });
    }, { passive: true });

    renderAll();

    // Respect initial #topic-... or ?topic=... deep link
    try {
      const params = new URLSearchParams(window.location.search || '');
      const paramTopic = params.get('topic');
      const hashTopic = (window.location.hash || '').replace(/^#topic-/, '');
      const initialTopic = paramTopic || hashTopic;
      if (initialTopic && TOPICS_META.some((m) => m.id === initialTopic)) {
        setTimeout(() => jumpToTopic(initialTopic), 80);
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHelpCentre);
  } else {
    initHelpCentre();
  }
})(window, document);
