/* ==========================================================================
   InkPanel Main Application Controller (js/app.js)
   Manages catalog loading, IndexedDB merging, series modal, PDF/image
   reader (spread + scroll + zoom + thumbnails + shortcuts), upload studio,
   and GitHub/Netlify publishing.
   ========================================================================== */

(function () {
  const PROGRESS_KEY = 'inkpanel_reading_progress_v1';
  const GH_CONFIG_KEY = 'inkpanel_gh_config_v1';

  const state = {
    isAdmin: false,
    adminConfig: {
      owner: 'andreashtml',
      repo: 'inkpanel-cartoons',
      branch: 'main',
      token: ''
    },
    publishedCatalog: null,
    localCartoons: [],
    localChapters: [],
    mergedCartoons: [],
    activeCategory: 'All',
    searchQuery: '',

    // Upload studio staged files
    newCartoonUpload: null, // { type: 'pdf'|'images', blob|blobs, pdfDoc?, pageCount, coverDataUrl, coverPage, fileName, aspectRatio }
    addChapterUpload: null,

    // Active reader state
    reader: {
      isOpen: false,
      cartoon: null,
      chapter: null,
      mode: 'spread', // 'spread' | 'scroll'
      page: 1,
      totalPages: 1,
      zoom: 1, // 1 = fit
      pdfDoc: null,
      objectUrls: [],
      pageRenderCache: new Map(),
      thumbsLoadedFor: null,
      lightBackdrop: false
    }
  };

  /* ------------------------------------------------------------------------
     DOM References
     ------------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);

  const els = {
    heroSection: $('heroSection'),
    heroCard: $('heroCard'),
    cartoonGrid: $('cartoonGrid'),
    filterBar: $('filterBar'),
    libraryStats: $('libraryStats'),
    emptyState: $('emptyState'),
    emptyStateText: $('emptyStateText'),
    emptyClearBtn: $('emptyClearBtn'),
    emptyUploadBtn: $('emptyUploadBtn'),
    searchInput: $('searchInput'),
    adminHeaderActions: $('adminHeaderActions'),
    adminFooterLinks: $('adminFooterLinks'),
    draftCountBadge: $('draftCountBadge'),
    publishTabCount: $('publishTabCount'),

    adminLoginModal: $('adminLoginModal'),
    adminLoginForm: $('adminLoginForm'),
    loginGhOwner: $('loginGhOwner'),
    loginGhRepo: $('loginGhRepo'),
    loginGhBranch: $('loginGhBranch'),
    loginGhToken: $('loginGhToken'),
    loginRememberToken: $('loginRememberToken'),
    adminLoginError: $('adminLoginError'),
    adminLoginSubmitBtn: $('adminLoginSubmitBtn'),

    seriesModal: $('seriesModal'),
    seriesModalContent: $('seriesModalContent'),

    studioModal: $('studioModal'),
    newCartoonForm: $('newCartoonForm'),
    newCartoonFile: $('newCartoonFile'),
    newCartoonDropzone: $('newCartoonDropzone'),
    newCartoonDropEmpty: $('newCartoonDropEmpty'),
    newCartoonPreview: $('newCartoonPreview'),
    newCartoonCoverImg: $('newCartoonCoverImg'),
    newCartoonFileInfo: $('newCartoonFileInfo'),
    newCartoonChangeFile: $('newCartoonChangeFile'),
    newCartoonCoverPicker: $('newCartoonCoverPicker'),
    newCartoonCoverPage: $('newCartoonCoverPage'),
    cartoonTitle: $('cartoonTitle'),
    cartoonAuthor: $('cartoonAuthor'),
    cartoonCategory: $('cartoonCategory'),
    cartoonChapter1Title: $('cartoonChapter1Title'),
    cartoonTags: $('cartoonTags'),
    cartoonDescription: $('cartoonDescription'),
    newCartoonStatus: $('newCartoonStatus'),
    newCartoonSubmitBtn: $('newCartoonSubmitBtn'),

    addChapterForm: $('addChapterForm'),
    chapterFile: $('chapterFile'),
    chapterDropzone: $('chapterDropzone'),
    chapterDropEmpty: $('chapterDropEmpty'),
    chapterPreview: $('chapterPreview'),
    chapterThumbImg: $('chapterThumbImg'),
    chapterFileInfo: $('chapterFileInfo'),
    chapterChangeFile: $('chapterChangeFile'),
    chapterCartoonSelect: $('chapterCartoonSelect'),
    chapterNumber: $('chapterNumber'),
    chapterTitle: $('chapterTitle'),
    chapterDescription: $('chapterDescription'),
    addChapterStatus: $('addChapterStatus'),
    addChapterSubmitBtn: $('addChapterSubmitBtn'),

    draftsSummaryText: $('draftsSummaryText'),
    draftsList: $('draftsList'),
    publishTargetSummary: $('publishTargetSummary'),
    publishProgressWrap: $('publishProgressWrap'),
    publishProgressFill: $('publishProgressFill'),
    publishProgressLabel: $('publishProgressLabel'),
    publishToGithubBtn: $('publishToGithubBtn'),
    exportCatalogBtn: $('exportCatalogBtn'),

    readerOverlay: $('readerOverlay'),
    readerCloseBtn: $('readerCloseBtn'),
    readerSeriesTitle: $('readerSeriesTitle'),
    readerChapterSelect: $('readerChapterSelect'),
    modeSpreadBtn: $('modeSpreadBtn'),
    modeScrollBtn: $('modeScrollBtn'),
    zoomControls: $('zoomControls'),
    zoomOutBtn: $('zoomOutBtn'),
    zoomResetBtn: $('zoomResetBtn'),
    zoomInBtn: $('zoomInBtn'),
    readerThemeBtn: $('readerThemeBtn'),
    readerThumbsBtn: $('readerThumbsBtn'),
    readerDownloadBtn: $('readerDownloadBtn'),
    readerFullscreenBtn: $('readerFullscreenBtn'),
    readerSpreadStage: $('readerSpreadStage'),
    stageViewport: $('stageViewport'),
    readerLoader: $('readerLoader'),
    pageFrame: $('pageFrame'),
    prevPageBtn: $('prevPageBtn'),
    nextPageBtn: $('nextPageBtn'),
    readerScrollStage: $('readerScrollStage'),
    scrollPages: $('scrollPages'),
    chapterEndBar: $('chapterEndBar'),
    chapterEndTitle: $('chapterEndTitle'),
    chapterEndSubtitle: $('chapterEndSubtitle'),
    nextChapterBtn: $('nextChapterBtn'),
    readerBackLibraryBtn: $('readerBackLibraryBtn'),
    readerAddChapterBtn: $('readerAddChapterBtn'),
    readerThumbsStrip: $('readerThumbsStrip'),
    pageCounter: $('pageCounter'),
    pageScrubber: $('pageScrubber'),

    toastContainer: $('toastContainer')
  };

  /* ------------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    els.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  function loadProgressMap() {
    try {
      return JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveProgress(cartoonId, chapterId, page, totalPages) {
    const map = loadProgressMap();
    map[cartoonId] = {
      chapterId,
      page,
      totalPages,
      updatedAt: Date.now()
    };
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota issues
    }
  }

  function loadSavedAdminConfig() {
    try {
      const fromSession = sessionStorage.getItem(GH_CONFIG_KEY);
      if (fromSession) return JSON.parse(fromSession);
      const fromLocal = localStorage.getItem(GH_CONFIG_KEY);
      if (fromLocal) return JSON.parse(fromLocal);
    } catch {
      // ignore
    }
    return null;
  }

  function persistAdminConfig(cfg, remember) {
    try {
      sessionStorage.removeItem(GH_CONFIG_KEY);
      localStorage.removeItem(GH_CONFIG_KEY);
      const store = remember ? localStorage : sessionStorage;
      store.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
    } catch {
      // ignore
    }
  }

  function clearSavedAdminConfig() {
    try {
      sessionStorage.removeItem(GH_CONFIG_KEY);
      localStorage.removeItem(GH_CONFIG_KEY);
    } catch {
      // ignore
    }
  }

  async function restoreAdminSession() {
    const saved = loadSavedAdminConfig();
    if (!saved || !saved.token) {
      state.isAdmin = false;
      return;
    }
    try {
      await window.GitHubPublisher.verifyRepoPushAccess({
        owner: saved.owner || 'andreashtml',
        repo: saved.repo || 'inkpanel-cartoons',
        token: saved.token
      });
      state.adminConfig = {
        owner: saved.owner || 'andreashtml',
        repo: saved.repo || 'inkpanel-cartoons',
        branch: saved.branch || 'main',
        token: saved.token
      };
      state.isAdmin = true;
    } catch {
      clearSavedAdminConfig();
      state.isAdmin = false;
    }
  }

  function openAdminLoginModal() {
    els.adminLoginError.classList.add('hidden');
    els.adminLoginError.textContent = '';
    els.loginGhOwner.value = state.adminConfig.owner || 'andreashtml';
    els.loginGhRepo.value = state.adminConfig.repo || 'inkpanel-cartoons';
    els.loginGhBranch.value = state.adminConfig.branch || 'main';
    els.loginGhToken.value = '';
    openModal('adminLoginModal');
    setTimeout(() => els.loginGhToken.focus(), 50);
  }

  async function handleAdminLoginSubmit(e) {
    e.preventDefault();
    const owner = els.loginGhOwner.value.trim();
    const repo = els.loginGhRepo.value.trim();
    const branch = els.loginGhBranch.value.trim() || 'main';
    const token = els.loginGhToken.value.trim();
    const remember = els.loginRememberToken.checked;

    els.adminLoginError.classList.add('hidden');
    els.adminLoginSubmitBtn.disabled = true;
    els.adminLoginSubmitBtn.textContent = 'Verifying with GitHub...';

    try {
      await window.GitHubPublisher.verifyRepoPushAccess({ owner, repo, token });
      state.adminConfig = { owner, repo, branch, token };
      state.isAdmin = true;
      persistAdminConfig(state.adminConfig, remember);

      await loadLocalDraftsIfAdmin();
      mergeCatalogs();
      renderAll();

      closeModal('adminLoginModal');
      showToast(`Creator Mode unlocked for ${owner}/${repo}`, 'success');
      openStudioTab('new-cartoon');
    } catch (err) {
      els.adminLoginError.textContent =
        err.message || 'Could not verify token with GitHub.';
      els.adminLoginError.classList.remove('hidden');
    } finally {
      els.adminLoginSubmitBtn.disabled = false;
      els.adminLoginSubmitBtn.textContent = 'Verify & Unlock Studio';
    }
  }

  function handleAdminSignOut() {
    clearSavedAdminConfig();
    state.isAdmin = false;
    state.adminConfig.token = '';
    state.localCartoons = [];
    state.localChapters = [];
    closeModal('studioModal');
    closeModal('seriesModal');
    if (window.location.hash === '#admin') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    mergeCatalogs();
    renderAll();
    showToast('Signed out — back to read-only visitor view.', 'info');
  }

  function handleHashRoute() {
    if (window.location.hash === '#admin') {
      if (state.isAdmin) {
        openStudioTab('new-cartoon');
      } else {
        openAdminLoginModal();
      }
    }
  }

  async function loadLocalDraftsIfAdmin() {
    if (!state.isAdmin) {
      state.localCartoons = [];
      state.localChapters = [];
      return;
    }
    try {
      state.localCartoons = await window.InkDB.getAllCartoons();
      state.localChapters = await window.InkDB.getAllChapters();
    } catch (err) {
      console.error('IndexedDB load failed:', err);
      state.localCartoons = [];
      state.localChapters = [];
    }
  }

  /* ------------------------------------------------------------------------
     Data Loading & Merging (Published catalog.json + Local IndexedDB)
     ------------------------------------------------------------------------ */
  async function loadAllData() {
    try {
      const res = await fetch(`data/catalog.json?v=${Date.now()}`, {
        cache: 'no-store'
      });
      if (res.ok) {
        state.publishedCatalog = await res.json();
      } else {
        state.publishedCatalog = { cartoons: [] };
      }
    } catch {
      state.publishedCatalog = { cartoons: [] };
    }

    await restoreAdminSession();
    await loadLocalDraftsIfAdmin();
    mergeCatalogs();
    renderAll();
    handleHashRoute();
  }

  function mergeCatalogs() {
    const byId = new Map();

    // 1. Add published cartoons
    const published = (state.publishedCatalog && state.publishedCatalog.cartoons) || [];
    for (const c of published) {
      byId.set(c.id, {
        ...c,
        isLocal: false,
        hasLocalChapters: false,
        chapters: (c.chapters || []).map((ch) => ({
          ...ch,
          cartoonId: c.id,
          isLocal: false
        }))
      });
    }

    // 2. Add local cartoons
    for (const lc of state.localCartoons) {
      if (!byId.has(lc.id)) {
        byId.set(lc.id, {
          ...lc,
          cover: lc.coverDataUrl || '',
          isLocal: true,
          hasLocalChapters: true,
          chapters: []
        });
      }
    }

    // 3. Merge local chapters onto either published or local cartoons
    for (const ch of state.localChapters) {
      const target = byId.get(ch.cartoonId);
      if (!target) continue;
      const existingIdx = target.chapters.findIndex((item) => item.id === ch.id);
      const mergedCh = {
        ...ch,
        isLocal: true
      };
      if (existingIdx >= 0) {
        target.chapters[existingIdx] = mergedCh;
      } else {
        target.chapters.push(mergedCh);
      }
      target.hasLocalChapters = true;
    }

    // Sort chapters inside each cartoon by chapter number
    const result = Array.from(byId.values());
    for (const c of result) {
      c.chapters.sort((a, b) => (a.number || 0) - (b.number || 0));
    }

    // Sort cartoons: newest created first
    result.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    state.mergedCartoons = result;
  }

  function getDraftCount() {
    return state.localChapters.length;
  }

  /* ------------------------------------------------------------------------
     Rendering: Hero, Filters, Library Grid, Draft Badges
     ------------------------------------------------------------------------ */
  function renderAll() {
    renderAdminChrome();
    renderDraftBadges();
    renderHero();
    renderFilters();
    renderLibraryGrid();
    populateChapterTargetSelect();
    renderDraftsList();
  }

  function renderAdminChrome() {
    els.adminHeaderActions.classList.toggle('hidden', !state.isAdmin);
    els.adminFooterLinks.classList.toggle('hidden', !state.isAdmin);
    els.emptyUploadBtn.classList.toggle('hidden', !state.isAdmin);
    if (state.isAdmin && els.publishTargetSummary) {
      els.publishTargetSummary.innerHTML = `Connected to <strong>${escapeHtml(state.adminConfig.owner)}/${escapeHtml(state.adminConfig.repo)}</strong> (<code>${escapeHtml(state.adminConfig.branch)}</code>). Pages are automatically optimized into crisp web JPEGs and committed in one atomic push.`;
    }
  }

  function renderDraftBadges() {
    const count = getDraftCount();
    if (count > 0) {
      els.draftCountBadge.textContent = count;
      els.draftCountBadge.classList.remove('hidden');
      els.publishTabCount.textContent = count;
      els.publishTabCount.classList.remove('hidden');
    } else {
      els.draftCountBadge.classList.add('hidden');
      els.publishTabCount.classList.add('hidden');
    }
  }

  function renderHero() {
    if (!state.mergedCartoons.length) {
      els.heroSection.classList.add('hidden');
      return;
    }
    els.heroSection.classList.remove('hidden');

    // Feature the first cartoon (preferring one with chapters)
    const featured =
      state.mergedCartoons.find((c) => c.chapters.length > 0) ||
      state.mergedCartoons[0];

    const progressMap = loadProgressMap();
    const prog = progressMap[featured.id];
    const totalPages = featured.chapters.reduce(
      (sum, ch) => sum + (ch.pageCount || (ch.pages ? ch.pages.length : 0)),
      0
    );

    const startLabel = prog
      ? `Continue Reading (Page ${prog.page})`
      : 'Start Reading';

    const statusBadge = featured.isLocal
      ? '<span class="badge badge-draft">Local Draft</span>'
      : '<span class="badge badge-published">Featured Series</span>';

    els.heroCard.innerHTML = `
      <div class="hero-art" data-open-reader="${escapeHtml(featured.id)}">
        <img src="${escapeHtml(featured.cover)}" alt="${escapeHtml(featured.title)} cover" />
        <div class="hero-art-overlay">
          <span class="hero-play-pill">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg>
            Read Now
          </span>
          <span class="badge badge-cat">${featured.chapters.length} ${featured.chapters.length === 1 ? 'Chapter' : 'Chapters'}</span>
        </div>
      </div>
      <div class="hero-body">
        <div class="hero-kicker">
          ${statusBadge}
          <span class="badge badge-cat">${escapeHtml(featured.category || 'Cartoon')}</span>
        </div>
        <h1 class="hero-title">${escapeHtml(featured.title)}</h1>
        <p class="hero-desc">${escapeHtml(featured.description || 'Illustrated cartoon series ready to read in fullscreen.')}</p>
        <div class="hero-meta-row">
          <span>By ${escapeHtml(featured.author || 'Creator')}</span>
          <span>·</span>
          <span>${featured.chapters.length} ${featured.chapters.length === 1 ? 'Chapter' : 'Chapters'}</span>
          <span>·</span>
          <span>${totalPages} Pages</span>
        </div>
        <div class="hero-tags">
          ${(featured.tags || []).map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}
        </div>
        <div class="hero-cta-row">
          <button type="button" class="btn btn-primary btn-lg" data-open-reader="${escapeHtml(featured.id)}">
            ${escapeHtml(startLabel)}
          </button>
          <button type="button" class="btn btn-secondary" data-open-series="${escapeHtml(featured.id)}">
            Chapters (${featured.chapters.length})
          </button>
          ${state.isAdmin ? `<button type="button" class="btn btn-secondary" data-add-chapter-for="${escapeHtml(featured.id)}">+ Add Chapter</button>` : ''}
        </div>
      </div>
    `;
  }

  function renderFilters() {
    const categories = new Set(['All']);
    for (const c of state.mergedCartoons) {
      if (c.category) categories.add(c.category);
    }
    if (state.mergedCartoons.some((c) => c.isLocal || c.hasLocalChapters)) {
      categories.add('Local Drafts');
    }

    if (!categories.has(state.activeCategory)) {
      state.activeCategory = 'All';
    }

    els.filterBar.innerHTML = Array.from(categories)
      .map(
        (cat) => `
          <button
            type="button"
            class="filter-pill ${state.activeCategory === cat ? 'active' : ''}"
            data-filter-cat="${escapeHtml(cat)}"
            role="tab"
            aria-selected="${state.activeCategory === cat}"
          >
            ${escapeHtml(cat)}
          </button>
        `
      )
      .join('');
  }

  function getFilteredCartoons() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.mergedCartoons.filter((c) => {
      if (state.activeCategory === 'Local Drafts') {
        if (!c.isLocal && !c.hasLocalChapters) return false;
      } else if (state.activeCategory !== 'All') {
        if (c.category !== state.activeCategory) return false;
      }

      if (!q) return true;
      const haystack = [
        c.title,
        c.author,
        c.category,
        c.description,
        ...(c.tags || []),
        ...c.chapters.map((ch) => ch.title)
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  function renderLibraryGrid() {
    const items = getFilteredCartoons();
    const totalChapters = state.mergedCartoons.reduce(
      (sum, c) => sum + c.chapters.length,
      0
    );
    els.libraryStats.textContent = `${state.mergedCartoons.length} ${
      state.mergedCartoons.length === 1 ? 'cartoon series' : 'cartoon series'
    } · ${totalChapters} ${totalChapters === 1 ? 'chapter' : 'chapters'} available`;

    if (items.length === 0) {
      els.cartoonGrid.innerHTML = '';
      els.emptyState.classList.remove('hidden');
      return;
    }

    els.emptyState.classList.add('hidden');
    const progressMap = loadProgressMap();

    const cardsHtml = items
      .map((c) => {
        const prog = progressMap[c.id];
        const totalPages = c.chapters.reduce(
          (sum, ch) => sum + (ch.pageCount || (ch.pages ? ch.pages.length : 0)),
          0
        );
        const statusBadge = c.isLocal
          ? '<span class="badge badge-draft">Local Draft</span>'
          : c.hasLocalChapters
          ? '<span class="badge badge-draft">+ Unsaved Chapter</span>'
          : '<span class="badge badge-published">Published</span>';

        let progressPill = '';
        if (prog) {
          const chObj = c.chapters.find((ch) => ch.id === prog.chapterId);
          const chNum = chObj ? `Ch. ${chObj.number}` : 'Reading';
          progressPill = `<span class="card-progress-pill">${escapeHtml(chNum)} · Page ${prog.page}/${prog.totalPages}</span>`;
        }

        return `
          <article class="cartoon-card">
            <div class="card-cover" data-open-reader="${escapeHtml(c.id)}">
              <img src="${escapeHtml(c.cover)}" alt="${escapeHtml(c.title)} cover" loading="lazy" />
              <div class="card-badges">
                ${statusBadge}
                <span class="badge badge-cat">${escapeHtml(c.category || 'Cartoon')}</span>
              </div>
              ${progressPill}
            </div>
            <div class="card-body">
              <h3 class="card-title" data-open-series="${escapeHtml(c.id)}">${escapeHtml(c.title)}</h3>
              <div class="card-meta">
                By ${escapeHtml(c.author || 'Creator')} · ${c.chapters.length} ${c.chapters.length === 1 ? 'Ch.' : 'Chs.'} · ${totalPages} pages
              </div>
              <p class="card-desc">${escapeHtml(c.description || 'Click to open and read this illustrated cartoon.')}</p>
              <div class="card-actions">
                <button type="button" class="btn btn-primary btn-sm" data-open-reader="${escapeHtml(c.id)}">
                  ${prog ? 'Continue' : 'Read'}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" data-open-series="${escapeHtml(c.id)}">
                  Chapters
                </button>
                ${state.isAdmin ? `<button type="button" class="btn btn-secondary btn-sm" data-add-chapter-for="${escapeHtml(c.id)}" title="Add a new chapter PDF">+ Ch.</button>` : ''}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    const uploadCardHtml = state.isAdmin
      ? `
      <button type="button" class="upload-cta-card" id="gridUploadCard">
        <span class="upload-cta-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3">
            <path d="M12 5v14M5 12h14"/>
          </svg>
        </span>
        <h3>Upload a New Cartoon</h3>
        <p>Drop a PDF or image folder to start a new cartoon series in seconds.</p>
      </button>
    `
      : '';

    els.cartoonGrid.innerHTML = cardsHtml + uploadCardHtml;
  }

  /* ------------------------------------------------------------------------
     Series Detail Modal (Chapters List + Actions)
     ------------------------------------------------------------------------ */
  function openSeriesModal(cartoonId) {
    const cartoon = state.mergedCartoons.find((c) => c.id === cartoonId);
    if (!cartoon) return;

    const progressMap = loadProgressMap();
    const prog = progressMap[cartoon.id];

    const chaptersHtml = cartoon.chapters.length
      ? cartoon.chapters
          .map((ch) => {
            const pageCount = ch.pageCount || (ch.pages ? ch.pages.length : 0);
            const isCurrent = prog && prog.chapterId === ch.id;
            const statusTag = ch.isLocal
              ? '<span class="badge badge-draft">Local</span>'
              : '<span class="badge badge-published">Live</span>';

            const downloadBtn = ch.pdfUrl
              ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(ch.pdfUrl)}" download>PDF</a>`
              : '';

            const deleteBtn = state.isAdmin && ch.isLocal
              ? `<button type="button" class="btn btn-danger btn-sm" data-delete-chapter="${escapeHtml(cartoon.id)}::${escapeHtml(ch.id)}">Delete</button>`
              : '';

            return `
              <div class="chapter-row">
                <div class="chapter-row-left">
                  <div class="chapter-num-box">Ch ${ch.number || '?'}</div>
                  <div class="chapter-info">
                    <strong>${escapeHtml(ch.title)}</strong>
                    <span>
                      ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}
                      ${ch.type === 'pdf' ? '· PDF' : '· HD Spreads'}
                      ${isCurrent ? `· Last read page ${prog.page}` : ''}
                    </span>
                  </div>
                </div>
                <div class="chapter-row-actions">
                  ${statusTag}
                  ${downloadBtn}
                  <button type="button" class="btn btn-primary btn-sm" data-read-chapter="${escapeHtml(cartoon.id)}::${escapeHtml(ch.id)}">
                    ${isCurrent ? 'Continue' : 'Read'}
                  </button>
                  ${deleteBtn}
                </div>
              </div>
            `;
          })
          .join('')
      : '<p class="field-hint">No chapters available yet.</p>';

    const deleteSeriesBtn = state.isAdmin && cartoon.isLocal
      ? `<button type="button" class="btn btn-danger btn-sm" data-delete-cartoon="${escapeHtml(cartoon.id)}">Delete Local Series</button>`
      : '';

    els.seriesModalContent.innerHTML = `
      <div class="series-banner">
        <div class="series-banner-cover">
          <img src="${escapeHtml(cartoon.cover)}" alt="${escapeHtml(cartoon.title)} cover" />
        </div>
        <div class="series-banner-info">
          <div class="hero-kicker">
            <span class="badge badge-cat">${escapeHtml(cartoon.category || 'Cartoon')}</span>
            ${cartoon.isLocal ? '<span class="badge badge-draft">Local Draft</span>' : '<span class="badge badge-published">Published</span>'}
          </div>
          <h2 id="seriesModalTitle">${escapeHtml(cartoon.title)}</h2>
          <p>${escapeHtml(cartoon.description || 'No synopsis added yet.')}</p>
          <div class="hero-tags" style="margin-bottom: 12px;">
            ${(cartoon.tags || []).map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${cartoon.chapters.length ? `<button type="button" class="btn btn-primary btn-sm" data-open-reader="${escapeHtml(cartoon.id)}">Start Reading</button>` : ''}
            ${deleteSeriesBtn}
          </div>
        </div>
      </div>

      <div class="chapters-header">
        <h3>Chapters (${cartoon.chapters.length})</h3>
        ${state.isAdmin ? `<button type="button" class="btn btn-primary btn-sm" data-add-chapter-for="${escapeHtml(cartoon.id)}">+ Upload New Chapter (PDF)</button>` : ''}
      </div>

      <div class="chapter-list">
        ${chaptersHtml}
      </div>
    `;

    openModal('seriesModal');
  }

  /* ------------------------------------------------------------------------
     Modal Helpers
     ------------------------------------------------------------------------ */
  function openModal(modalId) {
    $(modalId).classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalId) {
    $(modalId).classList.add('hidden');
    if (
      els.seriesModal.classList.contains('hidden') &&
      els.studioModal.classList.contains('hidden') &&
      els.adminLoginModal.classList.contains('hidden') &&
      !state.reader.isOpen
    ) {
      document.body.style.overflow = '';
    }
  }

  function openStudioTab(tabName, preselectCartoonId = null) {
    if (!state.isAdmin) {
      openAdminLoginModal();
      return;
    }
    closeModal('seriesModal');
    document.querySelectorAll('.studio-tab').forEach((btn) => {
      const active = btn.dataset.studioTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.studio-pane').forEach((pane) => {
      const active = pane.dataset.pane === tabName;
      pane.classList.toggle('hidden', !active);
      pane.classList.toggle('active', active);
    });

    if (tabName === 'add-chapter') {
      populateChapterTargetSelect(preselectCartoonId);
    } else if (tabName === 'publish') {
      renderDraftsList();
    }

    openModal('studioModal');
  }

  /* ------------------------------------------------------------------------
     Creator Upload Studio: PDF & Image Staging
     ------------------------------------------------------------------------ */
  function populateChapterTargetSelect(preselectId = null) {
    if (!state.mergedCartoons.length) {
      els.chapterCartoonSelect.innerHTML =
        '<option value="">No cartoons yet — create one in "New Cartoon" tab</option>';
      return;
    }

    const currentVal = preselectId || els.chapterCartoonSelect.value;
    els.chapterCartoonSelect.innerHTML = state.mergedCartoons
      .map(
        (c) =>
          `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)} (${c.chapters.length} ch.)</option>`
      )
      .join('');

    if (currentVal && state.mergedCartoons.some((c) => c.id === currentVal)) {
      els.chapterCartoonSelect.value = currentVal;
    }
    syncNextChapterNumber();
  }

  function syncNextChapterNumber() {
    const id = els.chapterCartoonSelect.value;
    const cartoon = state.mergedCartoons.find((c) => c.id === id);
    if (!cartoon) return;
    const maxNum = cartoon.chapters.reduce(
      (max, ch) => Math.max(max, Number(ch.number) || 0),
      0
    );
    els.chapterNumber.value = maxNum + 1;
  }

  async function processUploadedFiles(fileList, mode) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const statusEl =
      mode === 'cartoon' ? els.newCartoonStatus : els.addChapterStatus;
    statusEl.textContent = 'Analyzing file(s)...';

    const pdfFile = files.find(
      (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    );
    const imageFiles = files
      .filter((f) => f.type.startsWith('image/'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    try {
      let staged = null;

      if (pdfFile) {
        statusEl.textContent = `Loading PDF "${pdfFile.name}"...`;
        const info = await window.PdfEngine.inspectPdfBlob(pdfFile);
        staged = {
          type: 'pdf',
          pdfBlob: pdfFile,
          pdfDoc: info.pdfDoc,
          pageCount: info.pageCount,
          coverDataUrl: info.coverDataUrl,
          coverPage: 1,
          aspectRatio: info.aspectRatio,
          fileName: pdfFile.name,
          sizeMB: (pdfFile.size / 1048576).toFixed(1)
        };
      } else if (imageFiles.length > 0) {
        statusEl.textContent = `Processing ${imageFiles.length} image page(s)...`;
        const coverDataUrl = await window.PdfEngine.resizeImageBlobToDataUrl(
          imageFiles[0],
          960,
          0.84
        );
        staged = {
          type: 'images',
          imageBlobs: imageFiles,
          pageCount: imageFiles.length,
          coverDataUrl,
          coverPage: 1,
          aspectRatio: '16/9',
          fileName: imageFiles[0].name,
          sizeMB: (
            imageFiles.reduce((s, f) => s + f.size, 0) / 1048576
          ).toFixed(1)
        };
      } else {
        throw new Error('Please upload a PDF file or PNG/JPG/WebP images.');
      }

      if (mode === 'cartoon') {
        state.newCartoonUpload = staged;
        els.newCartoonCoverImg.src = staged.coverDataUrl;
        els.newCartoonFileInfo.textContent = `${staged.pageCount} ${
          staged.pageCount === 1 ? 'page' : 'pages'
        } · ${staged.sizeMB} MB`;
        els.newCartoonDropEmpty.classList.add('hidden');
        els.newCartoonPreview.classList.remove('hidden');

        if (staged.pageCount > 1) {
          els.newCartoonCoverPicker.classList.remove('hidden');
          els.newCartoonCoverPage.max = staged.pageCount;
          els.newCartoonCoverPage.value = 1;
        } else {
          els.newCartoonCoverPicker.classList.add('hidden');
        }

        if (!els.cartoonTitle.value.trim()) {
          els.cartoonTitle.value = window.PdfEngine.prettyTitleFromFilename(
            staged.fileName
          );
        }
        statusEl.textContent = `Ready! ${staged.pageCount} pages detected from ${staged.fileName}.`;
      } else {
        state.addChapterUpload = staged;
        els.chapterThumbImg.src = staged.coverDataUrl;
        els.chapterFileInfo.textContent = `${staged.pageCount} ${
          staged.pageCount === 1 ? 'page' : 'pages'
        } · ${staged.sizeMB} MB`;
        els.chapterDropEmpty.classList.add('hidden');
        els.chapterPreview.classList.remove('hidden');

        if (!els.chapterTitle.value.trim()) {
          els.chapterTitle.value = window.PdfEngine.prettyTitleFromFilename(
            staged.fileName
          );
        }
        statusEl.textContent = `Ready! ${staged.pageCount} pages detected from ${staged.fileName}.`;
      }
    } catch (err) {
      console.error(err);
      statusEl.textContent = err.message || 'Could not read that file.';
      showToast(err.message || 'Failed to read uploaded file.', 'error');
    }
  }

  function resetNewCartoonForm() {
    state.newCartoonUpload = null;
    els.newCartoonForm.reset();
    els.cartoonAuthor.value = 'Andreas';
    els.cartoonChapter1Title.value = 'Chapter 1';
    els.newCartoonDropEmpty.classList.remove('hidden');
    els.newCartoonPreview.classList.add('hidden');
    els.newCartoonCoverPicker.classList.add('hidden');
    els.newCartoonStatus.textContent =
      'Saves instantly in your browser (IndexedDB). Publish to GitHub anytime to share publicly.';
  }

  function resetAddChapterForm() {
    state.addChapterUpload = null;
    els.chapterFile.value = '';
    els.chapterTitle.value = '';
    els.chapterDescription.value = '';
    els.chapterDropEmpty.classList.remove('hidden');
    els.chapterPreview.classList.add('hidden');
    els.addChapterStatus.textContent =
      'Adds the new chapter right onto your selected series.';
  }

  async function handleNewCartoonSubmit(e) {
    e.preventDefault();
    if (!state.newCartoonUpload) {
      showToast('Please drop or select a cartoon PDF first.', 'error');
      return;
    }

    const title = els.cartoonTitle.value.trim();
    if (!title) {
      showToast('Please enter a cartoon title.', 'error');
      return;
    }

    els.newCartoonSubmitBtn.disabled = true;
    els.newCartoonSubmitBtn.textContent = 'Saving...';

    try {
      let baseId = window.PdfEngine.slugify(title);
      let id = baseId;
      let suffix = 2;
      while (state.mergedCartoons.some((c) => c.id === id)) {
        id = `${baseId}-${suffix++}`;
      }

      const tags = els.cartoonTags.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const staged = state.newCartoonUpload;
      const now = new Date().toISOString();

      const cartoonRecord = {
        id,
        title,
        author: els.cartoonAuthor.value.trim() || 'Creator',
        category: els.cartoonCategory.value || 'Other',
        tags,
        description: els.cartoonDescription.value.trim(),
        coverDataUrl: staged.coverDataUrl,
        aspectRatio: staged.aspectRatio || '16/9',
        createdAt: now,
        isLocal: true
      };

      const chapterRecord = {
        cartoonId: id,
        id: 'ch-1',
        number: 1,
        title: els.cartoonChapter1Title.value.trim() || 'Chapter 1',
        description: '',
        type: staged.type,
        pdfBlob: staged.pdfBlob || null,
        imageBlobs: staged.imageBlobs || null,
        pageCount: staged.pageCount,
        thumbDataUrl: staged.coverDataUrl,
        fileName: staged.fileName,
        createdAt: now,
        isLocal: true
      };

      await window.InkDB.saveCartoon(cartoonRecord);
      await window.InkDB.saveChapter(chapterRecord);

      state.localCartoons = await window.InkDB.getAllCartoons();
      state.localChapters = await window.InkDB.getAllChapters();
      mergeCatalogs();
      renderAll();

      resetNewCartoonForm();
      closeModal('studioModal');
      showToast(`"${title}" uploaded! Opening reader...`, 'success');
      openReader(id, 'ch-1', 1);
    } catch (err) {
      console.error(err);
      showToast(`Save failed: ${err.message}`, 'error');
    } finally {
      els.newCartoonSubmitBtn.disabled = false;
      els.newCartoonSubmitBtn.textContent = 'Save Cartoon & Read';
    }
  }

  async function handleAddChapterSubmit(e) {
    e.preventDefault();
    if (!state.addChapterUpload) {
      showToast('Please select a PDF or image files for this chapter.', 'error');
      return;
    }

    const cartoonId = els.chapterCartoonSelect.value;
    const cartoon = state.mergedCartoons.find((c) => c.id === cartoonId);
    if (!cartoon) {
      showToast('Please select a cartoon series first.', 'error');
      return;
    }

    const chNum = Math.max(1, parseInt(els.chapterNumber.value, 10) || 1);
    const chTitle =
      els.chapterTitle.value.trim() || `Chapter ${chNum}`;

    els.addChapterSubmitBtn.disabled = true;
    els.addChapterSubmitBtn.textContent = 'Saving...';

    try {
      let chId = `ch-${chNum}`;
      let suffix = 2;
      while (cartoon.chapters.some((c) => c.id === chId)) {
        chId = `ch-${chNum}-${suffix++}`;
      }

      const staged = state.addChapterUpload;
      const chapterRecord = {
        cartoonId,
        id: chId,
        number: chNum,
        title: chTitle,
        description: els.chapterDescription.value.trim(),
        type: staged.type,
        pdfBlob: staged.pdfBlob || null,
        imageBlobs: staged.imageBlobs || null,
        pageCount: staged.pageCount,
        thumbDataUrl: staged.coverDataUrl,
        fileName: staged.fileName,
        createdAt: new Date().toISOString(),
        isLocal: true
      };

      await window.InkDB.saveChapter(chapterRecord);
      state.localChapters = await window.InkDB.getAllChapters();
      mergeCatalogs();
      renderAll();

      resetAddChapterForm();
      closeModal('studioModal');
      showToast(`Chapter ${chNum} added to "${cartoon.title}"!`, 'success');
      openReader(cartoonId, chId, 1);
    } catch (err) {
      console.error(err);
      showToast(`Could not add chapter: ${err.message}`, 'error');
    } finally {
      els.addChapterSubmitBtn.disabled = false;
      els.addChapterSubmitBtn.textContent = 'Add Chapter & Read';
    }
  }

  /* ------------------------------------------------------------------------
     Publish to Web Tab (GitHub Atomic Commit + Export catalog.json)
     ------------------------------------------------------------------------ */
  function renderDraftsList() {
    const draftChapters = state.localChapters;
    if (!draftChapters.length) {
      els.draftsSummaryText.textContent = 'All caught up — no pending local drafts';
      els.draftsList.innerHTML =
        '<p class="field-hint">Upload a new PDF cartoon or add a chapter first, then publish it here so everyone on Netlify can read it.</p>';
      els.publishToGithubBtn.disabled = true;
      return;
    }

    els.publishToGithubBtn.disabled = false;
    els.draftsSummaryText.textContent = `${state.localCartoons.length} new series · ${draftChapters.length} draft chapter(s)`;

    els.draftsList.innerHTML = draftChapters
      .map((ch) => {
        const series = state.mergedCartoons.find((c) => c.id === ch.cartoonId);
        const seriesTitle = series ? series.title : ch.cartoonId;
        return `
          <div class="draft-item">
            <div>
              <strong>${escapeHtml(seriesTitle)} — Ch. ${ch.number}: ${escapeHtml(ch.title)}</strong>
              <div class="field-hint">${ch.pageCount} pages · ${ch.type === 'pdf' ? 'PDF (auto-optimized on publish)' : 'Image set'}</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-delete-chapter="${escapeHtml(ch.cartoonId)}::${escapeHtml(ch.id)}">
              Remove
            </button>
          </div>
        `;
      })
      .join('');
  }

  async function handlePublishToGithub() {
    if (!state.isAdmin || !state.adminConfig.token) {
      openAdminLoginModal();
      return;
    }
    const { owner, repo, branch, token } = state.adminConfig;

    els.publishToGithubBtn.disabled = true;
    els.publishProgressWrap.classList.remove('hidden');
    els.publishProgressFill.style.width = '4%';
    els.publishProgressLabel.textContent = 'Starting publish...';

    try {
      const result = await window.GitHubPublisher.publishDraftsToGitHub({
        owner,
        repo,
        branch,
        token,
        localCartoons: state.localCartoons,
        localChapters: state.localChapters,
        fallbackCatalog: state.publishedCatalog,
        onProgress: (pct, msg) => {
          els.publishProgressFill.style.width = `${pct}%`;
          els.publishProgressLabel.textContent = msg;
        }
      });

      // Clear local drafts now that they are live on GitHub, and update in-memory catalog
      await window.InkDB.clearAllLocal();
      state.localCartoons = [];
      state.localChapters = [];
      state.publishedCatalog = result.catalog;
      mergeCatalogs();
      renderAll();

      showToast(
        'Published to GitHub! Netlify is deploying your live site (~20s).',
        'success'
      );
      els.publishProgressLabel.innerHTML = `Published! <a href="${escapeHtml(result.commitUrl)}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:underline;">View GitHub commit</a> — Netlify will finish deploying in ~20 seconds.`;
    } catch (err) {
      console.error(err);
      els.publishProgressLabel.textContent = `Error: ${err.message}`;
      showToast(err.message, 'error');
    } finally {
      els.publishToGithubBtn.disabled = state.localChapters.length === 0;
    }
  }

  function handleExportCatalog() {
    const out = window.GitHubPublisher.buildExportableCatalog(
      state.publishedCatalog,
      state.localCartoons,
      state.localChapters
    );
    const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'catalog.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded catalog.json!', 'success');
  }

  /* ------------------------------------------------------------------------
     Immersive Fullscreen Comic Reader
     ------------------------------------------------------------------------ */
  function cleanupReaderResources() {
    for (const u of state.reader.objectUrls) {
      URL.revokeObjectURL(u);
    }
    state.reader.objectUrls = [];
    state.reader.pageRenderCache.clear();
    if (state.reader.pdfDoc && typeof state.reader.pdfDoc.destroy === 'function') {
      state.reader.pdfDoc.destroy();
    }
    state.reader.pdfDoc = null;
    state.reader.thumbsLoadedFor = null;
  }

  async function openReader(cartoonId, chapterId = null, startPage = null) {
    const cartoon = state.mergedCartoons.find((c) => c.id === cartoonId);
    if (!cartoon || !cartoon.chapters.length) {
      if (state.isAdmin) {
        showToast('This cartoon has no chapters yet — upload one first!', 'info');
        openStudioTab('add-chapter', cartoonId);
      } else {
        showToast('No chapters are published for this cartoon yet.', 'info');
      }
      return;
    }

    closeModal('seriesModal');
    closeModal('studioModal');

    // Resume from saved progress if no explicit chapter/page passed
    const prog = loadProgressMap()[cartoonId];
    let targetChapterId = chapterId;
    let targetPage = startPage;
    if (!targetChapterId && prog) {
      if (cartoon.chapters.some((c) => c.id === prog.chapterId)) {
        targetChapterId = prog.chapterId;
        targetPage = prog.page || 1;
      }
    }

    const chapter =
      cartoon.chapters.find((c) => c.id === targetChapterId) ||
      cartoon.chapters[0];

    state.reader.isOpen = true;
    state.reader.cartoon = cartoon;
    els.readerOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    els.readerSeriesTitle.textContent = cartoon.title;
    els.readerChapterSelect.innerHTML = cartoon.chapters
      .map(
        (ch) =>
          `<option value="${escapeHtml(ch.id)}">Ch. ${ch.number}: ${escapeHtml(ch.title)}</option>`
      )
      .join('');

    await loadReaderChapter(chapter, targetPage || 1);
  }

  async function loadReaderChapter(chapter, startPage = 1) {
    cleanupReaderResources();
    state.reader.chapter = chapter;
    state.reader.zoom = 1;
    els.readerChapterSelect.value = chapter.id;
    els.pageFrame.innerHTML = '';
    els.scrollPages.innerHTML = '';
    els.readerThumbsStrip.innerHTML = '';
    els.readerLoader.classList.remove('hidden');
    els.chapterEndBar.classList.add('hidden');

    // Setup download button if original PDF exists
    if (chapter.pdfUrl) {
      els.readerDownloadBtn.href = chapter.pdfUrl;
      els.readerDownloadBtn.download = `${state.reader.cartoon.id}-${chapter.id}.pdf`;
      els.readerDownloadBtn.classList.remove('hidden');
    } else if (chapter.pdfBlob) {
      const pdfObjUrl = URL.createObjectURL(chapter.pdfBlob);
      state.reader.objectUrls.push(pdfObjUrl);
      els.readerDownloadBtn.href = pdfObjUrl;
      els.readerDownloadBtn.download = chapter.fileName || `${chapter.id}.pdf`;
      els.readerDownloadBtn.classList.remove('hidden');
    } else {
      els.readerDownloadBtn.classList.add('hidden');
    }

    try {
      if (chapter.type === 'pdf') {
        const src = chapter.pdfBlob || chapter.pdfUrl;
        state.reader.pdfDoc = await window.PdfEngine.loadPdfDocument(src);
        state.reader.totalPages = state.reader.pdfDoc.numPages;
      } else if (Array.isArray(chapter.imageBlobs) && chapter.imageBlobs.length) {
        chapter._runtimePages = chapter.imageBlobs.map((b) => {
          const u = URL.createObjectURL(b);
          state.reader.objectUrls.push(u);
          return u;
        });
        state.reader.totalPages = chapter._runtimePages.length;
      } else {
        chapter._runtimePages = chapter.pages || [];
        state.reader.totalPages = chapter._runtimePages.length || 1;
      }

      const clampedPage = Math.max(1, Math.min(startPage, state.reader.totalPages));
      state.reader.page = clampedPage;
      els.pageScrubber.min = 1;
      els.pageScrubber.max = state.reader.totalPages;
      els.pageScrubber.value = clampedPage;

      updateZoomUI();

      if (state.reader.mode === 'scroll') {
        await renderScrollMode();
      } else {
        await renderSpreadPage(clampedPage);
      }

      if (!els.readerThumbsStrip.classList.contains('hidden')) {
        renderThumbnailsStrip();
      }
    } catch (err) {
      console.error(err);
      showToast(`Could not open chapter: ${err.message}`, 'error');
    } finally {
      els.readerLoader.classList.add('hidden');
    }
  }

  async function getPageVisualElement(pageNum) {
    const ch = state.reader.chapter;
    if (ch.type === 'pdf' && state.reader.pdfDoc) {
      if (state.reader.pageRenderCache.has(pageNum)) {
        const cachedDataUrl = state.reader.pageRenderCache.get(pageNum);
        const img = document.createElement('img');
        img.src = cachedDataUrl;
        img.alt = `Page ${pageNum}`;
        return img;
      }
      const { canvas } = await window.PdfEngine.renderPdfPageToCanvas(
        state.reader.pdfDoc,
        pageNum,
        2200
      );
      // Cache as high-quality JPEG dataUrl for fast back/forth flipping
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        state.reader.pageRenderCache.set(pageNum, dataUrl);
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = `Page ${pageNum}`;
        return img;
      } catch {
        return canvas;
      }
    }

    const src = (ch._runtimePages || ch.pages || [])[pageNum - 1];
    const img = document.createElement('img');
    img.src = src;
    img.alt = `Page ${pageNum}`;
    return img;
  }

  async function renderSpreadPage(pageNum) {
    const clamped = Math.max(1, Math.min(pageNum, state.reader.totalPages));
    state.reader.page = clamped;
    els.pageScrubber.value = clamped;
    els.pageCounter.textContent = `Page ${clamped} / ${state.reader.totalPages}`;
    els.prevPageBtn.disabled = clamped <= 1;
    els.nextPageBtn.disabled = clamped >= state.reader.totalPages;

    els.readerLoader.classList.remove('hidden');
    try {
      const visual = await getPageVisualElement(clamped);
      els.pageFrame.innerHTML = '';
      els.pageFrame.appendChild(visual);
      applyZoomToActivePage();
      els.stageViewport.scrollTop = 0;
      els.stageViewport.scrollLeft = 0;

      // Save reading progress
      saveProgress(
        state.reader.cartoon.id,
        state.reader.chapter.id,
        clamped,
        state.reader.totalPages
      );

      updateEndOfChapterBanner();
      highlightActiveThumb(clamped);

      // Quietly pre-render next page for snappy flipping
      if (clamped < state.reader.totalPages && state.reader.chapter.type === 'pdf') {
        getPageVisualElement(clamped + 1).catch(() => {});
      }
    } finally {
      els.readerLoader.classList.add('hidden');
    }
  }

  async function renderScrollMode() {
    els.scrollPages.innerHTML = '';
    const total = state.reader.totalPages;
    els.pageCounter.textContent = `Page ${state.reader.page} / ${total}`;

    for (let p = 1; p <= total; p++) {
      const wrap = document.createElement('div');
      wrap.className = 'scroll-page-item';
      wrap.dataset.scrollPage = p;
      const visual = await getPageVisualElement(p);
      wrap.appendChild(visual);
      const label = document.createElement('span');
      label.className = 'scroll-page-label';
      label.textContent = `Page ${p} of ${total}`;
      wrap.appendChild(label);
      els.scrollPages.appendChild(wrap);
    }

    updateEndOfChapterBanner(true);
    const targetNode = els.scrollPages.querySelector(
      `[data-scroll-page="${state.reader.page}"]`
    );
    if (targetNode && state.reader.page > 1) {
      targetNode.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  }

  function applyZoomToActivePage() {
    const z = state.reader.zoom;
    const media = els.pageFrame.querySelector('img, canvas');
    if (z === 1) {
      els.stageViewport.classList.remove('zoomed');
      if (media) {
        media.style.width = '';
        media.style.height = '';
      }
    } else {
      els.stageViewport.classList.add('zoomed');
      if (media) {
        const baseW = Math.min(window.innerWidth * 0.88, 1280);
        media.style.width = `${Math.round(baseW * z)}px`;
        media.style.height = 'auto';
      }
    }
    updateZoomUI();
  }

  function updateZoomUI() {
    els.zoomResetBtn.textContent =
      state.reader.zoom === 1 ? 'Fit' : `${Math.round(state.reader.zoom * 100)}%`;
  }

  function setReaderMode(mode) {
    if (state.reader.mode === mode) return;
    state.reader.mode = mode;
    els.modeSpreadBtn.classList.toggle('active', mode === 'spread');
    els.modeScrollBtn.classList.toggle('active', mode === 'scroll');

    if (mode === 'scroll') {
      els.readerSpreadStage.classList.add('hidden');
      els.readerScrollStage.classList.remove('hidden');
      els.zoomControls.classList.add('hidden');
      renderScrollMode();
    } else {
      els.readerScrollStage.classList.add('hidden');
      els.readerSpreadStage.classList.remove('hidden');
      els.zoomControls.classList.remove('hidden');
      renderSpreadPage(state.reader.page);
    }
  }

  function updateEndOfChapterBanner(forceShow = false) {
    const isLastPage = state.reader.page >= state.reader.totalPages;
    if (!isLastPage && !forceShow) {
      els.chapterEndBar.classList.add('hidden');
      return;
    }

    const chapters = state.reader.cartoon.chapters;
    const currentIdx = chapters.findIndex(
      (c) => c.id === state.reader.chapter.id
    );
    const nextChapter =
      currentIdx >= 0 && currentIdx < chapters.length - 1
        ? chapters[currentIdx + 1]
        : null;

    els.chapterEndBar.classList.remove('hidden');
    els.readerAddChapterBtn.classList.toggle('hidden', !state.isAdmin);
    if (nextChapter) {
      els.chapterEndTitle.textContent = `Finished Chapter ${state.reader.chapter.number}`;
      els.chapterEndSubtitle.textContent = `Up next: Chapter ${nextChapter.number} — ${nextChapter.title}`;
      els.nextChapterBtn.textContent = `Read Chapter ${nextChapter.number} →`;
      els.nextChapterBtn.classList.remove('hidden');
      els.nextChapterBtn.dataset.targetChapterId = nextChapter.id;
    } else {
      els.chapterEndTitle.textContent = `End of Chapter ${state.reader.chapter.number}`;
      els.chapterEndSubtitle.textContent = state.isAdmin
        ? 'Ready to continue this story? Upload the next chapter PDF anytime.'
        : 'Thanks for reading! Check back soon for the next chapter.';
      els.nextChapterBtn.classList.add('hidden');
    }
  }

  async function renderThumbnailsStrip() {
    const chKey = `${state.reader.cartoon.id}::${state.reader.chapter.id}`;
    if (state.reader.thumbsLoadedFor === chKey) {
      highlightActiveThumb(state.reader.page);
      return;
    }
    state.reader.thumbsLoadedFor = chKey;
    els.readerThumbsStrip.innerHTML = '';

    const ch = state.reader.chapter;
    const total = state.reader.totalPages;

    for (let p = 1; p <= total; p++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `thumb-btn ${p === state.reader.page ? 'active' : ''}`;
      btn.dataset.thumbPage = p;

      if (ch.type !== 'pdf' && (ch._runtimePages || ch.pages || [])[p - 1]) {
        const img = document.createElement('img');
        img.src = (ch._runtimePages || ch.pages)[p - 1];
        img.alt = `Page ${p}`;
        img.loading = 'lazy';
        btn.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'thumb-placeholder';
        ph.textContent = `P.${p}`;
        btn.appendChild(ph);

        // Render lightweight PDF thumbnail asynchronously
        if (ch.type === 'pdf' && state.reader.pdfDoc) {
          window.PdfEngine.renderPdfPageToDataUrl(state.reader.pdfDoc, p, 240, 0.7)
            .then((url) => {
              const img = document.createElement('img');
              img.src = url;
              img.alt = `Page ${p}`;
              ph.replaceWith(img);
            })
            .catch(() => {});
        }
      }

      const span = document.createElement('span');
      span.textContent = `Page ${p}`;
      btn.appendChild(span);
      els.readerThumbsStrip.appendChild(btn);
    }
  }

  function highlightActiveThumb(pageNum) {
    els.readerThumbsStrip.querySelectorAll('.thumb-btn').forEach((btn) => {
      const active = Number(btn.dataset.thumbPage) === pageNum;
      btn.classList.toggle('active', active);
      if (active) {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    });
  }

  function closeReader() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    cleanupReaderResources();
    state.reader.isOpen = false;
    els.readerOverlay.classList.add('hidden');
    document.body.style.overflow = '';
    renderAll(); // Refresh progress pills on cards & hero
  }

  /* ------------------------------------------------------------------------
     Delete Local Cartoons / Chapters
     ------------------------------------------------------------------------ */
  async function handleDeleteChapter(cartoonId, chapterId) {
    if (!confirm('Remove this local draft chapter?')) return;
    await window.InkDB.deleteChapter(cartoonId, chapterId);
    state.localChapters = await window.InkDB.getAllChapters();
    mergeCatalogs();
    renderAll();
    if (!els.seriesModal.classList.contains('hidden')) {
      const stillExists = state.mergedCartoons.some((c) => c.id === cartoonId);
      if (stillExists) openSeriesModal(cartoonId);
      else closeModal('seriesModal');
    }
    showToast('Draft chapter removed.', 'info');
  }

  async function handleDeleteCartoon(cartoonId) {
    if (!confirm('Delete this local draft cartoon and all its chapters?')) return;
    await window.InkDB.deleteCartoon(cartoonId);
    state.localCartoons = await window.InkDB.getAllCartoons();
    state.localChapters = await window.InkDB.getAllChapters();
    mergeCatalogs();
    renderAll();
    closeModal('seriesModal');
    showToast('Local cartoon deleted.', 'info');
  }

  /* ------------------------------------------------------------------------
     Event Listeners
     ------------------------------------------------------------------------ */
  function setupDropzone(dropzoneEl, inputEl, mode) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzoneEl.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzoneEl.classList.remove('dragover');
      });
    });
    dropzoneEl.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length) {
        processUploadedFiles(e.dataTransfer.files, mode);
      }
    });
    inputEl.addEventListener('change', () => {
      if (inputEl.files.length) {
        processUploadedFiles(inputEl.files, mode);
      }
    });
  }

  function bindEvents() {
    // Header & footer actions (Creator Mode only)
    $('openUploadBtn').addEventListener('click', () => openStudioTab('new-cartoon'));
    $('emptyUploadBtn').addEventListener('click', () => openStudioTab('new-cartoon'));
    $('emptyClearBtn').addEventListener('click', () => {
      state.searchQuery = '';
      state.activeCategory = 'All';
      els.searchInput.value = '';
      renderFilters();
      renderLibraryGrid();
    });
    $('footerUploadBtn').addEventListener('click', () => openStudioTab('new-cartoon'));
    $('openAddChapterBtn').addEventListener('click', () => openStudioTab('add-chapter'));
    $('openPublishBtn').addEventListener('click', () => openStudioTab('publish'));
    $('footerPublishBtn').addEventListener('click', () => openStudioTab('publish'));
    $('adminSignOutBtn').addEventListener('click', handleAdminSignOut);
    $('footerSignOutBtn').addEventListener('click', handleAdminSignOut);
    els.adminLoginForm.addEventListener('submit', handleAdminLoginSubmit);
    window.addEventListener('hashchange', handleHashRoute);

    // Search
    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderLibraryGrid();
    });

    // Global delegated clicks for dynamic UI
    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.dataset.closeModal);
        return;
      }

      if (e.target.classList.contains('modal-backdrop')) {
        closeModal(e.target.id);
        return;
      }

      const filterBtn = e.target.closest('[data-filter-cat]');
      if (filterBtn) {
        state.activeCategory = filterBtn.dataset.filterCat;
        renderFilters();
        renderLibraryGrid();
        return;
      }

      const gridUpload = e.target.closest('#gridUploadCard');
      if (gridUpload) {
        openStudioTab('new-cartoon');
        return;
      }

      const readChBtn = e.target.closest('[data-read-chapter]');
      if (readChBtn) {
        const [cid, chid] = readChBtn.dataset.readChapter.split('::');
        openReader(cid, chid);
        return;
      }

      const addChBtn = e.target.closest('[data-add-chapter-for]');
      if (addChBtn) {
        openStudioTab('add-chapter', addChBtn.dataset.addChapterFor);
        return;
      }

      const openSeriesBtn = e.target.closest('[data-open-series]');
      if (openSeriesBtn) {
        openSeriesModal(openSeriesBtn.dataset.openSeries);
        return;
      }

      const openReaderBtn = e.target.closest('[data-open-reader]');
      if (openReaderBtn) {
        openReader(openReaderBtn.dataset.openReader);
        return;
      }

      const delChBtn = e.target.closest('[data-delete-chapter]');
      if (delChBtn) {
        const [cid, chid] = delChBtn.dataset.deleteChapter.split('::');
        handleDeleteChapter(cid, chid);
        return;
      }

      const delCartBtn = e.target.closest('[data-delete-cartoon]');
      if (delCartBtn) {
        handleDeleteCartoon(delCartBtn.dataset.deleteCartoon);
        return;
      }

      const tabBtn = e.target.closest('[data-studio-tab]');
      if (tabBtn) {
        openStudioTab(tabBtn.dataset.studioTab);
        return;
      }

      const thumbBtn = e.target.closest('[data-thumb-page]');
      if (thumbBtn) {
        const page = Number(thumbBtn.dataset.thumbPage);
        if (state.reader.mode === 'scroll') {
          const el = els.scrollPages.querySelector(`[data-scroll-page="${page}"]`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          state.reader.page = page;
          els.pageCounter.textContent = `Page ${page} / ${state.reader.totalPages}`;
          els.pageScrubber.value = page;
          highlightActiveThumb(page);
        } else {
          renderSpreadPage(page);
        }
      }
    });

    // Upload Studio forms & dropzones
    setupDropzone(els.newCartoonDropzone, els.newCartoonFile, 'cartoon');
    setupDropzone(els.chapterDropzone, els.chapterFile, 'chapter');

    els.newCartoonChangeFile.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.newCartoonFile.value = '';
      els.newCartoonFile.click();
    });

    els.chapterChangeFile.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.chapterFile.value = '';
      els.chapterFile.click();
    });

    // Pick custom cover page from uploaded PDF or image set
    els.newCartoonCoverPage.addEventListener('change', async () => {
      const staged = state.newCartoonUpload;
      if (!staged) return;
      const p = Math.max(
        1,
        Math.min(parseInt(els.newCartoonCoverPage.value, 10) || 1, staged.pageCount)
      );
      els.newCartoonCoverPage.value = p;
      staged.coverPage = p;
      try {
        if (staged.type === 'pdf' && staged.pdfDoc) {
          staged.coverDataUrl = await window.PdfEngine.renderPdfPageToDataUrl(
            staged.pdfDoc,
            p,
            960,
            0.84
          );
        } else if (staged.type === 'images' && staged.imageBlobs[p - 1]) {
          staged.coverDataUrl = await window.PdfEngine.resizeImageBlobToDataUrl(
            staged.imageBlobs[p - 1],
            960,
            0.84
          );
        }
        els.newCartoonCoverImg.src = staged.coverDataUrl;
      } catch (err) {
        showToast('Could not render that cover page.', 'error');
      }
    });

    els.chapterCartoonSelect.addEventListener('change', syncNextChapterNumber);
    els.newCartoonForm.addEventListener('submit', handleNewCartoonSubmit);
    els.addChapterForm.addEventListener('submit', handleAddChapterSubmit);

    // GitHub publish controls
    els.publishToGithubBtn.addEventListener('click', handlePublishToGithub);
    els.exportCatalogBtn.addEventListener('click', handleExportCatalog);

    // Reader controls
    els.readerCloseBtn.addEventListener('click', closeReader);
    els.readerChapterSelect.addEventListener('change', () => {
      const nextCh = state.reader.cartoon.chapters.find(
        (c) => c.id === els.readerChapterSelect.value
      );
      if (nextCh) loadReaderChapter(nextCh, 1);
    });

    els.modeSpreadBtn.addEventListener('click', () => setReaderMode('spread'));
    els.modeScrollBtn.addEventListener('click', () => setReaderMode('scroll'));

    els.prevPageBtn.addEventListener('click', () => {
      if (state.reader.page > 1) renderSpreadPage(state.reader.page - 1);
    });
    els.nextPageBtn.addEventListener('click', () => {
      if (state.reader.page < state.reader.totalPages) {
        renderSpreadPage(state.reader.page + 1);
      }
    });

    // Click left/right side of page to flip when at Fit zoom
    els.pageFrame.addEventListener('click', (e) => {
      if (state.reader.mode !== 'spread' || state.reader.zoom !== 1) return;
      const rect = els.pageFrame.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      if (clickX < rect.width * 0.35 && state.reader.page > 1) {
        renderSpreadPage(state.reader.page - 1);
      } else if (clickX > rect.width * 0.65 && state.reader.page < state.reader.totalPages) {
        renderSpreadPage(state.reader.page + 1);
      }
    });

    els.zoomInBtn.addEventListener('click', () => {
      state.reader.zoom = Math.min(2.5, +(state.reader.zoom + 0.25).toFixed(2));
      applyZoomToActivePage();
    });
    els.zoomOutBtn.addEventListener('click', () => {
      state.reader.zoom = Math.max(0.75, +(state.reader.zoom - 0.25).toFixed(2));
      applyZoomToActivePage();
    });
    els.zoomResetBtn.addEventListener('click', () => {
      state.reader.zoom = 1;
      applyZoomToActivePage();
    });

    els.readerThemeBtn.addEventListener('click', () => {
      state.reader.lightBackdrop = !state.reader.lightBackdrop;
      els.readerOverlay.classList.toggle(
        'light-backdrop',
        state.reader.lightBackdrop
      );
    });

    els.readerThumbsBtn.addEventListener('click', () => {
      const hidden = els.readerThumbsStrip.classList.toggle('hidden');
      els.readerThumbsBtn.classList.toggle('active', !hidden);
      if (!hidden) renderThumbnailsStrip();
    });

    els.readerFullscreenBtn.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        els.readerOverlay.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    els.pageScrubber.addEventListener('input', () => {
      const p = Number(els.pageScrubber.value);
      if (state.reader.mode === 'scroll') {
        const el = els.scrollPages.querySelector(`[data-scroll-page="${p}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        state.reader.page = p;
        els.pageCounter.textContent = `Page ${p} / ${state.reader.totalPages}`;
      } else {
        renderSpreadPage(p);
      }
    });

    els.nextChapterBtn.addEventListener('click', () => {
      const targetId = els.nextChapterBtn.dataset.targetChapterId;
      const ch = state.reader.cartoon.chapters.find((c) => c.id === targetId);
      if (ch) loadReaderChapter(ch, 1);
    });

    els.readerBackLibraryBtn.addEventListener('click', closeReader);

    els.readerAddChapterBtn.addEventListener('click', () => {
      const cid = state.reader.cartoon.id;
      closeReader();
      openStudioTab('add-chapter', cid);
    });

    // Track current page while scrolling in Scroll Mode
    els.readerScrollStage.addEventListener(
      'scroll',
      () => {
        if (state.reader.mode !== 'scroll' || !state.reader.isOpen) return;
        const items = els.scrollPages.querySelectorAll('.scroll-page-item');
        const containerTop = els.readerScrollStage.getBoundingClientRect().top;
        let closestPage = 1;
        let smallestDist = Infinity;
        items.forEach((item) => {
          const dist = Math.abs(item.getBoundingClientRect().top - containerTop - 60);
          if (dist < smallestDist) {
            smallestDist = dist;
            closestPage = Number(item.dataset.scrollPage);
          }
        });
        if (closestPage !== state.reader.page) {
          state.reader.page = closestPage;
          els.pageCounter.textContent = `Page ${closestPage} / ${state.reader.totalPages}`;
          els.pageScrubber.value = closestPage;
          saveProgress(
            state.reader.cartoon.id,
            state.reader.chapter.id,
            closestPage,
            state.reader.totalPages
          );
          highlightActiveThumb(closestPage);
        }
      },
      { passive: true }
    );

    // Touch swipe navigation on Spread Mode
    let touchStartX = 0;
    els.stageViewport.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
      },
      { passive: true }
    );
    els.stageViewport.addEventListener(
      'touchend',
      (e) => {
        if (state.reader.zoom !== 1 || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) > 55) {
          if (dx < 0 && state.reader.page < state.reader.totalPages) {
            renderSpreadPage(state.reader.page + 1);
          } else if (dx > 0 && state.reader.page > 1) {
            renderSpreadPage(state.reader.page - 1);
          }
        }
      },
      { passive: true }
    );

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Secret Creator Mode shortcut: Ctrl + Shift + U
      if (e.ctrlKey && e.shiftKey && (e.key === 'U' || e.key === 'u')) {
        e.preventDefault();
        if (state.isAdmin) {
          openStudioTab('new-cartoon');
        } else {
          openAdminLoginModal();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (state.reader.isOpen) {
          closeReader();
        } else if (!els.adminLoginModal.classList.contains('hidden')) {
          closeModal('adminLoginModal');
        } else if (!els.studioModal.classList.contains('hidden')) {
          closeModal('studioModal');
        } else if (!els.seriesModal.classList.contains('hidden')) {
          closeModal('seriesModal');
        }
        return;
      }

      if (!state.reader.isOpen) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        return;
      }

      if (state.reader.mode === 'spread') {
        if (e.key === 'ArrowRight' || e.key === ' ') {
          e.preventDefault();
          if (state.reader.page < state.reader.totalPages) {
            renderSpreadPage(state.reader.page + 1);
          }
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (state.reader.page > 1) {
            renderSpreadPage(state.reader.page - 1);
          }
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          els.zoomInBtn.click();
        } else if (e.key === '-') {
          e.preventDefault();
          els.zoomOutBtn.click();
        } else if (e.key === '0') {
          e.preventDefault();
          els.zoomResetBtn.click();
        }
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        els.readerFullscreenBtn.click();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  bindEvents();
  loadAllData();
})();
