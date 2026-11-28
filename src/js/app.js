let activeDataset = [];
let activeScope = 'contacts';
let activeScopeConfig = null;
let currentLayoutMode = 'list';
let signsPageReturnLayout = 'cards';
let listExpandedKeys = new Set();
let activeFilterState = {};
let leafletMap = null;
let busClusterGroup = null;
let mapClusterGroup = null;
let calendarInstance = null;
let currentCalendarViewMode = 'dayGridMonth';

let fieldVisibility = {};
let globalBusMasonryInstance = null;
let dataProvider = null;
let deferredInstallPrompt = null;
let activeDataLoadError = null;
let tablePaginationState = {
    pageSize: '30',
    currentPage: 1
};
let cardsPaginationState = {
    mode: 'load-more',
    pageSize: 30,
    loadedCount: 30,
    autoLoading: false,
    scopeKey: ''
};
let cardsInfiniteObserver = null;
let syncScrollAwareHeaderState = null;
let scopeLayoutPreferences = {};
let flipbookInstance = null;
let deckInstance = null;
let ganttInstance = null;
let timelineInstance = null;
let chartsInstance = null;
let latestMapBounds = null;

let viewEnhancementState = {
    cardsSort: 'default',
    cardsDensity: 'compact',
    tableDense: true,
    tableFitMode: 'page',
    calendarViewMode: 'dayGridMonth',
    posterSize: 'md',
    mapAutoFit: false,
    tablePageSizeByScope: {},
    cardsPageSizeByScope: {}
};

let currentFlipbookPages = [];
let kanbanLayoutStateByScope = {};
const KANBAN_LAYOUT_STORAGE_KEY = 'myWebsite.kanban.layout.v1';
const FLIPBOOK_PROGRESS_STORAGE_KEY = 'myWebsite.flipbook.progress.v1';
const SCOPE_LAYOUT_PREF_STORAGE_KEY = 'myWebsite.scope.layout.preferences.v1';
const DASHBOARD_LAYOUT_STORAGE_KEY = 'myWebsite.dashboard.layouts.v1';
const VIEW_ENHANCEMENT_STORAGE_KEY = 'myWebsite.view.enhancements.v1';
let calendarMonthPickerInstance = null;
let dashboardRenderSequence = 0;
let dashboardPanelsByScope = {};
function isPlaceholderUrl(url) {
    const raw = String(url || '').trim().toLowerCase();
    if (!raw) return true;
    return raw.includes('example.com') || raw.includes('foodsample.local') || raw === '#';
}

function normalizeExternalUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    return `https://${raw}`;
}

function loadViewEnhancementStateFromStorage() {
    try {
        const payload = window.localStorage.getItem(VIEW_ENHANCEMENT_STORAGE_KEY);
        if (!payload) return;
        const parsed = JSON.parse(payload);
        if (!parsed || typeof parsed !== 'object') return;
        viewEnhancementState = {
            ...viewEnhancementState,
            ...parsed
        };
        currentCalendarViewMode = viewEnhancementState.calendarViewMode || currentCalendarViewMode;
    } catch (error) {
        console.warn('Failed to load view enhancement state.', error);
    }
}

function saveViewEnhancementStateToStorage() {
    try {
        window.localStorage.setItem(VIEW_ENHANCEMENT_STORAGE_KEY, JSON.stringify(viewEnhancementState));
    } catch (error) {
        console.warn('Failed to persist view enhancement state.', error);
    }
}

function loadScopeLayoutPreferencesFromStorage() {
    try {
        const payload = window.localStorage.getItem(SCOPE_LAYOUT_PREF_STORAGE_KEY);
        if (!payload) return;
        const parsed = JSON.parse(payload);
        if (parsed && typeof parsed === 'object') {
            scopeLayoutPreferences = parsed;
        }
    } catch (error) {
        console.warn('Failed to load scope layout preferences.', error);
    }
}

function saveScopeLayoutPreferencesToStorage() {
    try {
        window.localStorage.setItem(SCOPE_LAYOUT_PREF_STORAGE_KEY, JSON.stringify(scopeLayoutPreferences));
    } catch (error) {
        console.warn('Failed to persist scope layout preferences.', error);
    }
}

function getActiveScopeFilters() {
    const filters = activeScopeConfig?.filters || [];
    if (!filters.length) return [];

    const hiddenByLayout = activeScopeConfig?.hiddenFiltersByLayout || {};
    const hiddenSet = new Set(hiddenByLayout[currentLayoutMode] || []);
    return filters.filter((filterDef) => !hiddenSet.has(filterDef.id));
}

function getRowDisplayTitle(row) {
    return String(resolveFieldValue(row, ['title', 'name', 'FirstName', 'to']) || '').trim();
}

function getRowChronologicalValue(row) {
    const source = resolveFieldValue(row, ['start', 'date', 'due', 'publishedAt', 'pageNumber', 'page', 'index']);
    if (source === '' || source === null || source === undefined) return null;

    const asDate = new Date(String(source).replace(' ', 'T'));
    if (!Number.isNaN(asDate.getTime())) {
        return asDate.getTime();
    }

    const asNumber = Number(source);
    if (Number.isFinite(asNumber)) {
        return asNumber;
    }

    return null;
}

function sortDatasetByMode(dataset, mode) {
    if (!Array.isArray(dataset) || mode === 'default') return dataset.slice();

    const sorted = dataset.slice();

    if (mode === 'title-asc' || mode === 'title-desc') {
        sorted.sort((left, right) => {
            const a = getRowDisplayTitle(left);
            const b = getRowDisplayTitle(right);
            return mode === 'title-asc' ? a.localeCompare(b) : b.localeCompare(a);
        });
        return sorted;
    }

    if (mode === 'date-asc' || mode === 'date-desc') {
        sorted.sort((left, right) => {
            const a = getRowChronologicalValue(left);
            const b = getRowChronologicalValue(right);
            if (a === null && b === null) return 0;
            if (a === null) return 1;
            if (b === null) return -1;
            return mode === 'date-asc' ? a - b : b - a;
        });
        return sorted;
    }

    return sorted;
}

function getDefaultCardsPreference(scopeConfig = activeScopeConfig) {
    const defaults = scopeConfig?.cardsLayoutDefaults || {};
    return {
        interior: defaults.interior || 'horizontal',
        label: defaults.label || 'stack',
        maxColumns: defaults.maxColumns || 'auto'
    };
}

function getDefaultRailsPreference(scopeConfig = activeScopeConfig) {
    const defaults = scopeConfig?.railsLayoutDefaults || {};
    return {
        interior: defaults.interior || 'horizontal',
        label: defaults.label || 'stack'
    };
}

function getScopeLayoutPreference(scopeKey = activeScope) {
    if (!scopeLayoutPreferences[scopeKey]) {
        const scopeConfig = SCOPE_DEFINITIONS?.[scopeKey] || activeScopeConfig || {};
        scopeLayoutPreferences[scopeKey] = {
            cards: getDefaultCardsPreference(scopeConfig),
            rails: getDefaultRailsPreference(scopeConfig)
        };
    }
    return scopeLayoutPreferences[scopeKey];
}

function getActiveLayoutPreference() {
    const scopePref = getScopeLayoutPreference(activeScope);
    if (currentLayoutMode === 'rails') {
        return { ...scopePref.rails, maxColumns: 'auto' };
    }
    return { ...scopePref.cards };
}

function normalizeCardsBatchSize(value) {
    if (value === 'all') return 'all';
    const numeric = Number(value);
    if (Number.isInteger(numeric) && numeric > 0) return numeric;
    return 30;
}

function disconnectCardsInfiniteObserver() {
    if (cardsInfiniteObserver) {
        cardsInfiniteObserver.disconnect();
        cardsInfiniteObserver = null;
    }
}

function initializeCardsPaginationState() {
    const cfg = activeScopeConfig?.cardPagination || {};
    const preferredByScope = viewEnhancementState?.cardsPageSizeByScope?.[activeScope];
    const pageSize = normalizeCardsBatchSize(preferredByScope ?? cfg.pageSize ?? 30);
    cardsPaginationState = {
        mode: 'load-more',
        pageSize,
        loadedCount: pageSize === 'all' ? Number.MAX_SAFE_INTEGER : pageSize,
        autoLoading: false,
        scopeKey: activeScope
    };
    disconnectCardsInfiniteObserver();
}

function getFieldCandidates(fieldSpec, scopeConfig = activeScopeConfig) {
    const sourceCandidates = Array.isArray(fieldSpec) ? fieldSpec : [fieldSpec];
    const aliases = scopeConfig?.schemaAliases || scopeConfig?.fieldAliases || {};
    const candidates = [];
    const seen = new Set();

    const addCandidate = (value) => {
        if (value === null || value === undefined || value === '') return;
        const candidate = String(value);
        if (seen.has(candidate)) return;
        seen.add(candidate);
        candidates.push(candidate);
    };

    sourceCandidates.forEach((candidate) => {
        if (candidate && typeof candidate === 'object') {
            addCandidate(candidate.field);
            addCandidate(candidate.name);
            addCandidate(candidate.key);
            (Array.isArray(candidate.fields) ? candidate.fields : []).forEach(addCandidate);
            (Array.isArray(candidate.aliases) ? candidate.aliases : []).forEach(addCandidate);
            return;
        }

        addCandidate(candidate);

        if (typeof candidate === 'string' && Array.isArray(aliases[candidate])) {
            aliases[candidate].forEach(addCandidate);
        }
    });

    return candidates;
}

function shouldUseEventsEditorialMode() {
    return activeScope === 'events'
    && currentLayoutMode === 'cards';
}

let SCOPE_DEFINITIONS = {};
let rawScopeDataCache = {};
let augmentedScopeDataCache = {};

function hasBusRouteMinutes(value) {
    if (value == null || value === '') return false;
    const n = Number(value);
    return Number.isFinite(n) && n > 0;
}

function hasBusRouteKm(value) {
    if (value == null || value === '') return false;
    const n = Number(value);
    return Number.isFinite(n) && n > 0;
}

/** Default Lindos door-to-door bus minutes (Google sample ~1h27). */
const DEFAULT_LINDOS_TRAVEL_MINUTES = 87;
let lindosTravelMinutes = DEFAULT_LINDOS_TRAVEL_MINUTES;
let eastTableDayBands = 'combined'; // 'combined' | 'split'
let showRouteDistance = true;
let showRouteEstTime = true;
/** Off by default — Source links under notes when on. */
let showScheduleSources = false;
let tableTimePills = true;
let tableCellVAlign = 'top'; // 'top' | 'center'
let tableFreezeDestCols = false;
/** List/cards: outbound vs inbound — 'stack' (top/bottom) | 'side' (left/right). */
let scheduleDirsLayout = 'stack';
/** Time pills — 'row' (LTR) | 'column' (column-major transpose). */
let timePillsFlow = 'row';
/** Pill grid column count — 'auto' | 2 | 3 | 4 | 5. */
let timePillsColumns = 'auto';
/** Table: skip by-column (force row order). */
let tablePillsSkipColumn = false;
/** Table column count — 'inherit' | 'auto' | 2 | 3 | 4 | 5. */
let tablePillsColumns = 'inherit';
/** Settings drawer section open/closed (persisted). */
const BUS_SETTINGS_GROUP_DEFAULTS = {
    travel: true,
    schedule: true,
    dirs: true,
    city: true,
    pills: true,
    east: true,
    'table-scroll': true,
    'table-times': true,
    'table-align': true
};
let busSettingsGroupsOpen = { ...BUS_SETTINGS_GROUP_DEFAULTS };
const TIME_PILLS_MIN_PX = 41;
const TIME_PILLS_AUTO_CAP = 5;
/** null = derive defaults (all cols, distance/est from settings). */
let tableViewColumnIds = null;
/** List: false = single column; true = KTEL | RODA. */
let listSplitColumns = false;
/** When split: 'above-roda' | 'under-roda' | 'above' | 'below'. */
let listCityPlacement = 'under-roda';
let routeTravelMeta = { lindosKm: 50, fallbackSpeedKmh: 40 };

function shouldShowRouteDistance() {
    return showRouteDistance !== false;
}

function shouldShowRouteEstTime() {
    return showRouteEstTime !== false;
}

function shouldShowScheduleSources() {
    return showScheduleSources === true;
}

function shouldShowTableTimePills() {
    return tableTimePills !== false;
}

function shouldFreezeTableDestCols() {
    return tableFreezeDestCols === true;
}

function getTableCellVAlign() {
    return tableCellVAlign === 'center' ? 'center' : 'top';
}

function applyTableCellVAlignToDom() {
    const align = getTableCellVAlign();
    document.body.classList.toggle('table-cell-valign-center', align === 'center');
    document.body.classList.toggle('table-cell-valign-top', align !== 'center');
}

function applyTableFreezeDestToDom() {
    document.body.classList.toggle('table-freeze-dest', shouldFreezeTableDestCols());
}

function getScheduleDirsLayout() {
    return scheduleDirsLayout === 'side' ? 'side' : 'stack';
}

function getTimePillsFlow() {
    return timePillsFlow === 'column' ? 'column' : 'row';
}

function getTimePillsColumnsSetting() {
    const n = Number(timePillsColumns);
    if (n >= 1 && n <= 5) return n;
    return 'auto';
}

function shouldSkipTablePillsColumn() {
    return tablePillsSkipColumn === true;
}

function getTablePillsColumnsSetting() {
    if (tablePillsColumns === 'auto') return 'auto';
    const n = Number(tablePillsColumns);
    if (n >= 1 && n <= 5) return n;
    return 'inherit';
}

function getEffectiveTimePillsFlow(asTable = false) {
    if (asTable && shouldSkipTablePillsColumn()) return 'row';
    return getTimePillsFlow();
}

function getEffectiveTimePillsColumnsSetting(asTable = false) {
    if (asTable) {
        const tableSetting = getTablePillsColumnsSetting();
        if (tableSetting !== 'inherit') return tableSetting;
    }
    return getTimePillsColumnsSetting();
}

function resolveTimePillsColumnCount(containerWidthPx, timeCount = 0, asTable = false) {
    const setting = getEffectiveTimePillsColumnsSetting(asTable);
    if (setting !== 'auto') {
        const fixed = Math.max(1, Math.min(5, setting));
        return timeCount > 0 ? Math.max(1, Math.min(fixed, timeCount)) : fixed;
    }
    const w = Number(containerWidthPx) || 0;
    // Table pills hug the time (+ mark), so they are a little wider than the list's grid cells.
    const minPx = asTable ? 50 : TIME_PILLS_MIN_PX;
    let cols = w > 0
        ? Math.max(1, Math.floor(w / minPx))
        : 4;
    cols = Math.min(TIME_PILLS_AUTO_CAP, cols);
    if (timeCount > 0) cols = Math.max(1, Math.min(cols, timeCount));
    return cols;
}

function orderTimesForPillsFlow(times, cols, flow = getTimePillsFlow()) {
    const list = Array.isArray(times) ? times.slice() : [];
    const n = list.length;
    const colCount = Math.max(1, Number(cols) || 1);
    if (flow !== 'column' || colCount < 2 || n < 2) return list;
    const rows = Math.ceil(n / colCount);
    const out = [];
    // Pad to rows×cols so CSS row-major grid reads column-major (uneven last cols).
    for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < colCount; c += 1) {
            const src = c * rows + r;
            out.push(src < n ? list[src] : null);
        }
    }
    return out;
}

function renderOrderedTimePillHtml(time, { inbound = false, mark = '', asTable = false } = {}) {
    if (time == null || time === '') {
        return `<div class="bus-pill is-spacer${asTable ? ' bus-table-time is-pill' : ''}" aria-hidden="true"></div>`;
    }
    return formatBusTimePillHtml(time, { inbound, mark, asTable });
}

function renderSchedulePillsHtml(times, {
    inbound = false,
    marks = null,
    asTable = false,
    widthHint = 0
} = {}) {
    const list = normalizeTimeList(times || []);
    if (!list.length) return '';
    const markMap = marks && typeof marks === 'object' ? marks : {};
    const colsSetting = getEffectiveTimePillsColumnsSetting(asTable);
    const auto = colsSetting === 'auto';
    const flow = getEffectiveTimePillsFlow(asTable);
    const cols = resolveTimePillsColumnCount(widthHint, list.length, asTable);
    const ordered = orderTimesForPillsFlow(list, cols, flow);
    const pills = ordered.map((time) => renderOrderedTimePillHtml(time, {
        inbound,
        mark: time == null ? '' : (markMap[time] || ''),
        asTable
    })).join('');
    const cls = `schedule-pills${asTable ? ' table-schedule-pills' : ''}`;
    return `<div class="${cls}" style="--pills-cols: ${cols}" data-pills-cols="${cols}" data-pills-inbound="${inbound ? '1' : '0'}" data-pills-flow="${escapeAttr(flow)}"${asTable ? ' data-pills-table="1"' : ''}${auto ? ' data-pills-auto="1"' : ''} data-pills-times="${escapeAttr(JSON.stringify(list))}" data-pills-marks="${escapeAttr(JSON.stringify(markMap))}">${pills}</div>`;
}

function countPaintedPillsCols(el) {
    if (!el) return 0;
    const tpl = window.getComputedStyle(el).gridTemplateColumns || '';
    if (!tpl || tpl === 'none') return 0;
    return tpl.split(/\s+/).filter(Boolean).length;
}

/** Table is width:max-content — measure visible share, not overflowed cell width. */
function measureSchedulePillsWidth(el, asTable) {
    if (!el) return 0;
    if (asTable) {
        const cell = el.closest('td, th');
        const wrap = el.closest('.table-responsive-wrapper');
        const cellW = cell?.clientWidth || 0;
        if (wrap && cell) {
            const row = cell.parentElement;
            let used = 0;
            let timeShares = 1;
            if (row) {
                const timeCells = row.querySelectorAll('td.col-outbound, td.col-return');
                timeShares = Math.max(1, timeCells.length);
                row.querySelectorAll('td').forEach((td) => {
                    if (td === cell) return;
                    if (td.classList.contains('col-outbound') || td.classList.contains('col-return')) return;
                    used += td.getBoundingClientRect().width;
                });
            }
            const pad = 10;
            const avail = Math.max(0, (wrap.clientWidth - used) / timeShares - pad);
            if (avail > 0) {
                // Prefer viewport share; cellW alone follows max-content and desyncs N.
                return cellW > 0 ? Math.min(cellW, avail) : avail;
            }
        }
        if (cellW > 0) return cellW;
    }
    return el.clientWidth || el.parentElement?.clientWidth || 0;
}

function applySchedulePillsCols(el, {
    times,
    markMap,
    inbound,
    asTable,
    flow,
    cols,
    auto
}) {
    const ordered = orderTimesForPillsFlow(times, cols, flow);
    const html = ordered.map((time) => renderOrderedTimePillHtml(time, {
        inbound,
        mark: time == null ? '' : ((markMap && markMap[time]) || ''),
        asTable
    })).join('');
    el.style.setProperty('--pills-cols', String(cols));
    el.setAttribute('data-pills-cols', String(cols));
    el.setAttribute('data-pills-flow', flow);
    if (auto) el.setAttribute('data-pills-auto', '1');
    else el.removeAttribute('data-pills-auto');
    if (el.innerHTML !== html) el.innerHTML = html;
}

function syncTimePillsColumnCounts(root = document) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    scope.querySelectorAll('.schedule-pills[data-pills-times]').forEach((el) => {
        let times;
        let markMap;
        try {
            times = JSON.parse(el.getAttribute('data-pills-times') || '[]');
            markMap = JSON.parse(el.getAttribute('data-pills-marks') || '{}');
        } catch (error) {
            return;
        }
        if (!Array.isArray(times) || !times.length) return;
        const inbound = el.getAttribute('data-pills-inbound') === '1';
        const asTable = el.getAttribute('data-pills-table') === '1';
        const auto = el.getAttribute('data-pills-auto') === '1'
            || getEffectiveTimePillsColumnsSetting(asTable) === 'auto';
        const flow = getEffectiveTimePillsFlow(asTable);

        let cols = resolveTimePillsColumnCount(
            auto ? measureSchedulePillsWidth(el, asTable) : 0,
            times.length,
            asTable
        );
        // Auto+column: converge width measure ↔ N (List/Cards/Table — table is max-content).
        const settle = auto && flow === 'column';
        const passes = settle ? 4 : 1;
        let prevCols = -1;
        for (let i = 0; i < passes; i += 1) {
            applySchedulePillsCols(el, {
                times, markMap, inbound, asTable, flow, cols, auto
            });
            if (!settle) break;
            const next = resolveTimePillsColumnCount(
                measureSchedulePillsWidth(el, asTable),
                times.length,
                asTable
            );
            if (next === cols) break;
            // Oscillation (e.g. 3↔5): keep the tighter N that fits the viewport.
            if (next === prevCols) {
                cols = Math.min(cols, next);
                applySchedulePillsCols(el, {
                    times, markMap, inbound, asTable, flow, cols, auto
                });
                break;
            }
            prevCols = cols;
            cols = next;
        }
        // Final guard: reorder must match painted CSS tracks (all column-flow views).
        const painted = countPaintedPillsCols(el);
        if (flow === 'column' && painted > 0 && painted !== cols) {
            cols = painted;
            applySchedulePillsCols(el, {
                times, markMap, inbound, asTable, flow, cols, auto
            });
        }
    });
}

let timePillsSyncResizeTimer = 0;
let timePillsTableResizeObs = null;
function scheduleTimePillsColumnSync(root = document) {
    // Double rAF: wait for sticky/col-width/masonry pass so N matches painted tracks.
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            observeTimePillsResizeTargets(root);
            syncTimePillsColumnCounts(root);
            // Column widths were measured before the times were re-laid (e.g. 1 per row): measure again.
            if (currentLayoutMode === 'table') syncBusTableColumnWidths();
        });
    });
}

function wireTimePillsColumnSync() {
    if (wireTimePillsColumnSync.wired) return;
    wireTimePillsColumnSync.wired = true;
    window.addEventListener('resize', () => {
        window.clearTimeout(timePillsSyncResizeTimer);
        timePillsSyncResizeTimer = window.setTimeout(() => {
            scheduleTimePillsColumnSync();
        }, 120);
    });
    if (typeof ResizeObserver !== 'undefined') {
        timePillsTableResizeObs = new ResizeObserver(() => {
            window.clearTimeout(timePillsSyncResizeTimer);
            timePillsSyncResizeTimer = window.setTimeout(() => {
                scheduleTimePillsColumnSync();
            }, 80);
        });
    }
    // ponytail: transpose ceiling = fixed cols 2–5 / auto width; upgrade = denser packing heuristics
    const got = orderTimesForPillsFlow(['1', '2', '3', '4', '5', '6', '7', '8', '9'], 3, 'column').join(',');
    if (got !== '1,4,7,2,5,8,3,6,9') {
        console.warn('orderTimesForPillsFlow self-check failed', got);
    }
    // Uneven N=5 with 12 times: pad so CSS 5-col row-major still reads column-major.
    const afantou = ['06:15', '06:45', '09:00', '10:00', '11:30', '13:00', '14:30', '16:30', '18:00', '19:30', '21:30', '22:15'];
    const o5 = orderTimesForPillsFlow(afantou, 5, 'column');
    if (o5.length !== 15 || o5[0] !== '06:15' || o5[5] !== '06:45' || o5[10] !== '09:00') {
        console.warn('orderTimesForPillsFlow pad/column-1 failed', o5);
    }
    if (o5[4] != null || o5[9] != null || o5[14] != null) {
        console.warn('orderTimesForPillsFlow expected trailing column spacers', o5);
    }
}

function observeTimePillsResizeTargets(root = document) {
    wireTimePillsColumnSync();
    if (!timePillsTableResizeObs) return;
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    const targets = [
        ...scope.querySelectorAll('.bus-grouped-table-view .table-responsive-wrapper'),
        ...scope.querySelectorAll('.bus-list-row-body .schedule-pills'),
        ...scope.querySelectorAll('.layout-masonry-buses .schedule-pills'),
        ...scope.querySelectorAll('.bus-schedule-block .schedule-pills')
    ];
    targets.forEach((el) => {
        if (el.dataset.pillsRo === '1') return;
        el.dataset.pillsRo = '1';
        timePillsTableResizeObs.observe(el);
    });
}

function applyScheduleLayoutToDom() {
    const dirs = getScheduleDirsLayout();
    document.body.classList.toggle('schedule-dirs-side', dirs === 'side');
    document.body.classList.toggle('schedule-dirs-stack', dirs !== 'side');
    const pills = getTimePillsFlow();
    document.body.classList.toggle('time-pills-flow-row', pills === 'row');
    document.body.classList.toggle('time-pills-flow-column', pills === 'column');
}

function hasDisplayableBusPrice(price) {
    const raw = String(price ?? '').trim().replace(/^€\s*/u, '').replace(',', '.');
    if (!raw) return false;
    const n = Number(raw);
    if (Number.isFinite(n)) return n > 0;
    return true;
}

function formatBusPriceTagHtml(price) {
    if (!hasDisplayableBusPrice(price)) return '';
    const raw = String(price).trim();
    const text = raw.startsWith('€') ? raw : `€${raw}`;
    return `<div class="bus-price-tag">${escapeHtml(text)}</div>`;
}

function getLindosTravelMinutes() {
    const n = Number(lindosTravelMinutes);
    if (Number.isFinite(n) && n >= 1 && n <= 999) return Math.round(n);
    return DEFAULT_LINDOS_TRAVEL_MINUTES;
}

function getEastTableDayBands() {
    return eastTableDayBands === 'split' ? 'split' : 'combined';
}

function setEastTableDayBands(mode, { persist = true, refresh = true } = {}) {
    eastTableDayBands = mode === 'split' ? 'split' : 'combined';
    if (persist) saveStandaloneBusState();
    if (refresh && (currentLayoutMode === 'table' || document.body.classList.contains('print-preview-open'))) {
        filterAndRenderEngine();
        if (document.body.classList.contains('print-preview-open') && typeof fillPrintPreviewSheet === 'function') {
            fillPrintPreviewSheet();
        }
    }
    return eastTableDayBands;
}

function getEffectiveTravelSpeedKmh() {
    const lindosKm = Number(routeTravelMeta.lindosKm);
    const lindosMin = getLindosTravelMinutes();
    if (lindosKm > 0 && lindosMin > 0) return lindosKm / (lindosMin / 60);
    const fallback = Number(routeTravelMeta.fallbackSpeedKmh);
    return fallback > 0 ? fallback : 40;
}

function estimateTravelMinutesFromKm(km, speedKmh = getEffectiveTravelSpeedKmh()) {
    const k = Number(km);
    const s = Number(speedKmh);
    if (!(k > 0) || !(s > 0)) return '';
    return Math.round((k * 60) / s);
}

function applyTravelMinutesToDataset(rows) {
    const speed = getEffectiveTravelSpeedKmh();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
        if (!row || typeof row !== 'object') return;
        if (hasBusRouteKm(row.km)) {
            row.minutes = estimateTravelMinutesFromKm(row.km, speed);
        }
    });
}

function setLindosTravelMinutes(raw, { persist = true, refresh = true } = {}) {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n) || n < 1 || n > 999) return false;
    lindosTravelMinutes = n;
    if (persist) saveStandaloneBusState();
    applyTravelMinutesToDataset(activeDataset);
    if (augmentedScopeDataCache.bus_schedule) {
        applyTravelMinutesToDataset(augmentedScopeDataCache.bus_schedule);
    }
    if (refresh && typeof filterAndRenderEngine === 'function') {
        filterAndRenderEngine();
    }
    return true;
}

// ponytail: one-shot sanity — Lindos 50km @ 87min ⇒ Gennadi 65km ≈ 113
(function travelMinutesSelfCheck() {
    const speed = 50 / (87 / 60);
    const gennadi = Math.round((65 * 60) / speed);
    if (gennadi !== 113) console.warn('travel minutes self-check failed', gennadi);
})();

/** Strip legacy station:codename tokens from comments (now live in sourceUrl). */
function formatBusDisplayComments(comments) {
    const raw = String(comments || '').trim();
    if (!raw) return '';
    return raw.split(/\n/).map((line) => (
        line.split(/\s*;\s*/)
            .map((p) => p.trim())
            .filter((p) => p && !/^station:[^\s;]+$/i.test(p))
            .join('; ')
    )).filter(Boolean).join('\n');
}

function buildBusSourceLinkHtml(row) {
    if (!shouldShowScheduleSources()) return '';
    const url = String(row?.sourceUrl || '').trim();
    if (!/^https?:\/\//i.test(url)) return '';
    return `<a class="bus-source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Source</a>`;
}

function buildBusNotesWithSourceHtml(row) {
    const comments = formatBusDisplayComments(row?.comments);
    const commentsHtml = comments
        ? `<div class="bus-comments">${escapeHtml(comments).replace(/\n/g, '<br>')}</div>`
        : '';
    const sourceHtml = buildBusSourceLinkHtml(row);
    if (!commentsHtml && !sourceHtml) return '';
    if (!sourceHtml) return commentsHtml;
    if (!commentsHtml) return `<div class="bus-source-wrap">${sourceHtml}</div>`;
    return `${commentsHtml}<div class="bus-source-wrap">${sourceHtml}</div>`;
}

function buildBusRouteMetaFooterHtml(row) {
    const stops = Array.isArray(row.routeStops) ? row.routeStops.filter((s) => s && s.name) : [];
    const metaParts = [];
    if (shouldShowRouteEstTime() && hasBusRouteMinutes(row.minutes)) {
        metaParts.push(`~${escapeHtml(String(row.minutes))} min`);
    }
    // When per-stop km exist, skip the averaged km chip (avoids Pastida ~15 + ~13/~17 clutter)
    if (shouldShowRouteDistance() && !stops.length && hasBusRouteKm(row.km)) {
        metaParts.push(`~${escapeHtml(String(row.km))} km`);
    }
    const distChip = metaParts.length
        ? `<div class="bus-meta-chip">${metaParts.join(' · ')}</div>`
        : '';
    const stopsLine = stops.length
        ? `<div class="bus-route-stops">${stops.map((s) => {
            const kmBit = shouldShowRouteDistance() && hasBusRouteKm(s.km)
                ? ` (~${escapeHtml(String(s.km))} km)`
                : '';
            return `${escapeHtml(String(s.name))}${kmBit}`;
        }).join(' · ')}</div>`
        : '';
    if (!distChip && !stopsLine) return '';
    return `<div class="bus-meta-footer">${distChip}${stopsLine}</div>`;
}

function formatBusDayLabel(day, region) {
    const value = String(day || '').trim();
    if (!value) return '';
    if (value.toLowerCase() === 'all') return 'Every day';
    if (value === '—') return '—';
    return value;
}

/**
 * KTEL prints "*" for whichever day the season's sheet leaves out: winter Mon-Sat sheets use
 * "* not on Saturday", summer all-week sheets "* not on Sunday" (and "**" Mon-Fri only).
 * The one the app works out itself (combined East table) is also "*"; the legend names the day.
 */
let busStarCache = { ds: null, mark: 'nosunday' };
function busStarMark() {
    if (busStarCache.ds !== activeDataset) {
        const winter = (activeDataset || []).some((row) =>
            [row.timesOutMarks, row.timesBackMarks].some((m) => m && Object.values(m).includes('nosaturday')));
        busStarCache = { ds: activeDataset, mark: winter ? 'nosaturday' : 'nosunday' };
    }
    return busStarCache.mark;
}

function timeMarkTitle(mark) {
    if (mark === 'nosunday') return `${timeMarkGlyph(mark)} not on Sunday`;
    if (mark === 'weekdays') return '** Mon–Fri only';
    if (mark === 'nosaturday') return `${timeMarkGlyph(mark)} not on Saturday`;
    if (mark === 'monday') return 'M Mondays only';
    return '';
}

function timeMarkGlyph(mark) {
    if (mark === 'nosunday') return '*';
    if (mark === 'weekdays') return '**';
    if (mark === 'nosaturday') return '*';
    if (mark === 'monday') return 'M';
    return '';
}

function formatBusTimePillHtml(time, { inbound = false, mark = '', asTable = false } = {}) {
    const grey = fieldVisibility['btn-grey'] && isTimePassed(time);
    const glyph = timeMarkGlyph(mark);
    const title = timeMarkTitle(mark);
    const pillsOn = !asTable || shouldShowTableTimePills();
    const baseClass = asTable ? 'bus-table-time' : 'bus-pill';
    const cls = [
        baseClass,
        asTable && pillsOn ? 'is-pill' : '',
        inbound ? (asTable ? 'is-inbound' : 'inbound') : '',
        grey ? 'passed-grey' : '',
        mark === 'nosunday' ? 'is-nosunday' : '',
        mark === 'weekdays' ? 'is-weekdays-only' : '',
        mark === 'nosaturday' ? 'is-nosaturday' : '',
        mark === 'monday' ? 'is-mononly' : '',
        glyph ? 'has-mark' : ''
    ].filter(Boolean).join(' ');
    const markHtml = glyph
        ? `<sup class="bus-time-mark" title="${escapeAttr(title)}">${escapeHtml(glyph)}</sup>`
        : '';
    const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
    return `<span class="${cls}"${titleAttr}>${escapeHtml(time)}${markHtml}</span>`;
}

function formatBusScheduleTimesCell(times, { inbound = false, marks = null } = {}) {
    let list = normalizeTimeList(times || []);
    if (fieldVisibility['btn-rem']) {
        list = list.filter((time) => !isTimePassed(time));
    }
    if (!list.length) return '—';
    // Conservative hint — final N comes from viewport-aware sync (table is max-content).
    return renderSchedulePillsHtml(list, {
        inbound,
        marks,
        asTable: true,
        widthHint: 160
    }) || '—';
}

function getSiblingRowsForDestination(to) {
    const key = String(to || '').trim().toLowerCase();
    if (!key) return [];
    return (activeDataset || []).filter((row) => String(row.to || '').trim().toLowerCase() === key);
}

function getTimeMarksForBusRow(row) {
    // Marks come from the timetable itself (e.g. KTEL "*" = not on Saturday) or from the
    // combined East table. Guessing them from other rows for the same town mislabelled times.
    return {
        out: row?.timesOutMarks || {},
        back: row?.timesBackMarks || {}
    };
}

const BUS_MARK_ORDER = ['nosaturday', 'weekdays', 'nosunday', 'monday'];
/** "* not on Saturday · M Mondays only" for the marks used by these rows. */
function busMarksLegendText(rows) {
    const used = new Set();
    (rows || []).forEach((row) => {
        const m = getTimeMarksForBusRow(row);
        [m.out, m.back].forEach((map) => Object.values(map || {}).forEach((v) => used.add(v)));
    });
    const rank = { '*': 0, '**': 1, M: 3 };
    return BUS_MARK_ORDER.filter((k) => used.has(k))
        .sort((x, y) => (rank[timeMarkGlyph(x)] ?? 9) - (rank[timeMarkGlyph(y)] ?? 9))
        .map((k) => timeMarkTitle(k)).join(' · ');
}
function busMarksLegendHtml(row) {
    const text = busMarksLegendText([row]);
    return text ? `<div class="bus-marks-legend">${escapeHtml(text)}</div>` : '';
}

function rowHasVisibleBusTimes(row) {
    let out = normalizeTimeList(row.timesOut || row.outbound || row.times || []);
    let back = normalizeTimeList(row.timesBack || row.inbound || row.returns || []);
    if (fieldVisibility['btn-rem']) {
        out = out.filter((time) => !isTimePassed(time));
        back = back.filter((time) => !isTimePassed(time));
    }
    return out.length > 0 || back.length > 0;
}

function initializeScopeDefinitions() {
    if (!window.ScopeDefinitionsFactory?.create) {
        throw new Error('ScopeDefinitionsFactory is not available.');
    }

    SCOPE_DEFINITIONS = window.ScopeDefinitionsFactory.create({
        escapeHtml,
        escapeAttr,
        formatBusDayLabel,
        formatBusScheduleTimesCell,
        getImageFallback,
        getDisplayName,
        normalizeTimeList
    });
}

function initializeScrollAwareHeaderCollapse() {
    const canvas = document.querySelector('.view-canvas');
    if (!canvas || canvas.dataset.scrollAwareInit === '1') return;

    let lastScrollTop = 0;
    let rafScheduled = false;

    const syncHeaderState = () => {
        const current = canvas.scrollTop;
        const compactMode = window.innerWidth <= 1023;
        const mapLayout = currentLayoutMode === 'map';
        const disableCondenseForScope = activeScope === 'events' || Boolean(window.__STANDALONE_BUS__);

        if (!compactMode || mapLayout || disableCondenseForScope) {
            document.body.classList.remove('header-condensed');
            lastScrollTop = current;
            return;
        }

        // Use hysteresis thresholds to avoid condensed-header flicker around the top edge.
        if (current >= 44) {
            document.body.classList.add('header-condensed');
        } else if (current <= 16) {
            document.body.classList.remove('header-condensed');
        }

        lastScrollTop = current;
    };

    const scheduleSync = () => {
        if (rafScheduled) return;
        rafScheduled = true;
        requestAnimationFrame(() => {
            rafScheduled = false;
            syncHeaderState();
        });
    };

    canvas.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', scheduleSync);
    syncScrollAwareHeaderState = scheduleSync;
    canvas.dataset.scrollAwareInit = '1';
    syncHeaderState();
}

const BUS_CARD_MIN_WIDTH = 228;
const BUS_CARD_MIN_WIDTH_FLOOR = 160;
const BUS_PILL_MIN_PX = 34;
const BUS_PILL_MAX_PX = 48;
const BUS_PILL_GAP_PX = 4;
const BUS_PILL_MAX_COLUMNS = 12;
const BUS_LAYOUT_HYSTERESIS_PX = 28;

let busMasonryLayoutCache = { columns: 0, lastWidth: 0 };

function getBusMasonryAvailableWidth(container) {
    const canvas = container?.closest('.view-canvas');
    if (canvas) {
        const styles = window.getComputedStyle(canvas);
        const padL = parseFloat(styles.paddingLeft) || 0;
        const padR = parseFloat(styles.paddingRight) || 0;
        return Math.max(0, Math.floor(canvas.clientWidth - padL - padR));
    }
    return Math.max(0, Math.floor(container?.parentElement?.clientWidth || container?.clientWidth || window.innerWidth));
}

function busMasonryWidthForColumns(columns, gutter) {
    return columns * BUS_CARD_MIN_WIDTH + Math.max(0, columns - 1) * gutter;
}

function resolveBusMasonryColumns(width, gutter) {
    const maxCols = Math.max(1, Math.floor((width + gutter) / (BUS_CARD_MIN_WIDTH + gutter)));

    if (!busMasonryLayoutCache.columns) {
        busMasonryLayoutCache.columns = maxCols;
        busMasonryLayoutCache.lastWidth = width;
        return maxCols;
    }

    if (Math.abs(width - busMasonryLayoutCache.lastWidth) > 140) {
        busMasonryLayoutCache.columns = maxCols;
        busMasonryLayoutCache.lastWidth = width;
        return maxCols;
    }

    let columns = busMasonryLayoutCache.columns;
    while (columns < maxCols && width >= busMasonryWidthForColumns(columns + 1, gutter) + BUS_LAYOUT_HYSTERESIS_PX) {
        columns += 1;
    }
    while (columns > maxCols) {
        columns -= 1;
    }
    while (columns > 1 && width < busMasonryWidthForColumns(columns, gutter) - BUS_LAYOUT_HYSTERESIS_PX) {
        columns -= 1;
    }

    busMasonryLayoutCache.columns = columns;
    busMasonryLayoutCache.lastWidth = width;
    return columns;
}

function getBusPillMinRem(columnWidth) {
    const width = Math.max(0, Math.floor(columnWidth));
    let pillCols = Math.max(1, Math.floor((width + BUS_PILL_GAP_PX) / (BUS_PILL_MIN_PX + BUS_PILL_GAP_PX)));
    pillCols = Math.min(pillCols, BUS_PILL_MAX_COLUMNS);

    let pillMinPx = (width - BUS_PILL_GAP_PX * (pillCols - 1)) / pillCols;
    while (pillMinPx > BUS_PILL_MAX_PX && pillCols < BUS_PILL_MAX_COLUMNS) {
        pillCols += 1;
        pillMinPx = (width - BUS_PILL_GAP_PX * (pillCols - 1)) / pillCols;
    }

    pillMinPx = Math.max(BUS_PILL_MIN_PX, pillMinPx);
    return Math.round((pillMinPx / 16) * 100) / 100;
}

function getBusMasonryLayout(container) {
    const width = getBusMasonryAvailableWidth(container);
    const gutter = width < 640 ? 8 : 12;
    const columns = resolveBusMasonryColumns(width, gutter);
    const columnWidth = columns === 1
        ? width
        : Math.floor((width - gutter * (columns - 1)) / columns);

    const resolvedWidth = Math.max(BUS_CARD_MIN_WIDTH_FLOOR, columnWidth);
    return {
        columnWidth: resolvedWidth,
        columns,
        gutter,
        pillMinRem: getBusPillMinRem(resolvedWidth),
        pillColumns: Math.max(1, Math.floor((resolvedWidth + BUS_PILL_GAP_PX) / (BUS_PILL_MIN_PX + BUS_PILL_GAP_PX)))
    };
}

function layoutBusMasonry(container, savedScrollTopOverride) {
    if (!container || !container.children.length || typeof Masonry !== 'function') return;

    const scrollRoot = getBusScrollRootEl();
    const savedScrollTop = Number.isFinite(savedScrollTopOverride)
        ? savedScrollTopOverride
        : (scrollRoot ? scrollRoot.scrollTop : 0);

    container.style.width = '100%';
    container.style.maxWidth = '100%';

    const layout = getBusMasonryLayout(container);
    container.style.setProperty('--bus-card-width', `${layout.columnWidth}px`);
    container.style.setProperty('--bus-pill-min', `${layout.pillMinRem}rem`);
    container.dataset.masonryColumns = String(layout.columns);
    container.dataset.pillColumns = String(layout.pillColumns);

    container.querySelectorAll('.profile-card').forEach((card) => {
        card.style.width = `${layout.columnWidth}px`;
    });

    if (globalBusMasonryInstance) {
        try { globalBusMasonryInstance.destroy(); } catch (error) {}
        globalBusMasonryInstance = null;
    }

    globalBusMasonryInstance = new Masonry(container, {
        itemSelector: '.profile-card',
        columnWidth: layout.columnWidth,
        gutter: layout.gutter
    });

    const restoreScroll = () => {
        if (scrollRoot) scrollRoot.scrollTop = savedScrollTop;
    };
    try {
        globalBusMasonryInstance.once('layoutComplete', restoreScroll);
    } catch (error) {
        /* Masonry 4 may lack once */
    }
    requestAnimationFrame(restoreScroll);
}

let busMasonryResizeTimer = null;
let busMasonryResizeObs = null;
function scheduleBusMasonryRelayout() {
    if (activeScope !== 'bus_schedule' || currentLayoutMode !== 'cards') return;
    clearTimeout(busMasonryResizeTimer);
    busMasonryResizeTimer = setTimeout(() => {
        const container = document.getElementById('view-cards');
        if (container?.classList.contains('layout-masonry-buses') && container.children.length) {
            layoutBusMasonry(container);
        }
    }, 160);
}

function wireBusMasonryResize() {
    if (busMasonryResizeObs || window.__busMasonryResizeWired) return;
    window.__busMasonryResizeWired = true;

    const canvas = document.querySelector('.view-canvas');
    if (canvas && typeof ResizeObserver !== 'undefined') {
        busMasonryResizeObs = new ResizeObserver(() => scheduleBusMasonryRelayout());
        busMasonryResizeObs.observe(canvas);
    }
    window.addEventListener('resize', scheduleBusMasonryRelayout);
}

function initializeStandaloneFiltersCollapse() {
    if (!window.__STANDALONE_BUS__) return;
    // Keep main filters visible (sticky) — do not auto-hide on scroll.
    document.body.classList.remove('filters-collapsed');
    if (!window.__busStickyOffsetsWired) {
        window.__busStickyOffsetsWired = true;
        window.addEventListener('resize', () => syncBusStickyOffsets());
        const header = document.querySelector('.content-header');
        if (header && typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => syncBusStickyOffsets());
            ro.observe(header);
        }
    }
    syncBusStickyOffsets();
}

async function bootApp() {
    const standaloneBus = Boolean(window.__STANDALONE_BUS__);
    const query = new URLSearchParams(window.location.search || '');
    const requestedScope = standaloneBus ? 'bus_schedule' : (query.get('scope') || 'dashboard_home');
    const requestedLayout = query.get('layout') || '';

    if (typeof window.applyUiLayoutTokens === 'function') {
        window.applyUiLayoutTokens();
    }

    initializeScopeDefinitions();
    loadScopeLayoutPreferencesFromStorage();
    loadViewEnhancementStateFromStorage();

    const preferredSource = window.resolveDataSourceForScope?.(requestedScope);
    if (window.DataProviderFactory) {
        dataProvider = window.DataProviderFactory.create({
            mode: preferredSource?.mode === 'api' ? 'local' : 'local',
            sourceId: preferredSource?.id || 'local_files'
        });
    }

    buildSidebarNavigation();
    const initialScope = SCOPE_DEFINITIONS[requestedScope]
        ? requestedScope
        : (SCOPE_DEFINITIONS.bus_schedule ? 'bus_schedule' : 'dashboard_home');

    const restoredStandalone = standaloneBus ? loadStandaloneBusState() : null;
    if (restoredStandalone?.lindosTravelMinutes != null && restoredStandalone.lindosTravelMinutes !== '') {
        const n = Math.round(Number(restoredStandalone.lindosTravelMinutes));
        if (Number.isFinite(n) && n >= 1 && n <= 999) lindosTravelMinutes = n;
    }
    if (typeof restoredStandalone?.showRouteDistance === 'boolean') {
        showRouteDistance = restoredStandalone.showRouteDistance;
    }
    if (typeof restoredStandalone?.showRouteEstTime === 'boolean') {
        showRouteEstTime = restoredStandalone.showRouteEstTime;
    }
    if (typeof restoredStandalone?.showScheduleSources === 'boolean') {
        showScheduleSources = restoredStandalone.showScheduleSources;
    }
    if (typeof restoredStandalone?.tableTimePills === 'boolean') {
        tableTimePills = restoredStandalone.tableTimePills;
    }
    if (typeof restoredStandalone?.tableFreezeDestCols === 'boolean') {
        tableFreezeDestCols = restoredStandalone.tableFreezeDestCols;
    }
    if (restoredStandalone?.tableCellVAlign === 'center' || restoredStandalone?.tableCellVAlign === 'top') {
        tableCellVAlign = restoredStandalone.tableCellVAlign;
    }
    if (restoredStandalone?.scheduleDirsLayout === 'side' || restoredStandalone?.scheduleDirsLayout === 'stack') {
        scheduleDirsLayout = restoredStandalone.scheduleDirsLayout;
    }
    if (restoredStandalone?.timePillsFlow === 'row' || restoredStandalone?.timePillsFlow === 'column') {
        timePillsFlow = restoredStandalone.timePillsFlow;
    }
    {
        const cols = Number(restoredStandalone?.timePillsColumns);
        if (restoredStandalone?.timePillsColumns === 'auto') timePillsColumns = 'auto';
        else if (cols === 2 || cols === 3 || cols === 4 || cols === 5) timePillsColumns = cols;
    }
    if (typeof restoredStandalone?.tablePillsSkipColumn === 'boolean') {
        tablePillsSkipColumn = restoredStandalone.tablePillsSkipColumn;
    }
    {
        const tCols = restoredStandalone?.tablePillsColumns;
        const n = Number(tCols);
        if (tCols === 'inherit' || tCols === 'auto') tablePillsColumns = tCols;
        else if (n >= 1 && n <= 5) tablePillsColumns = n;
    }
    applyTableCellVAlignToDom();
    applyTableFreezeDestToDom();
    applyScheduleLayoutToDom();
    if (restoredStandalone?.eastTableDayBands === 'split' || restoredStandalone?.eastTableDayBands === 'combined') {
        eastTableDayBands = restoredStandalone.eastTableDayBands;
    }
    if (standaloneBus) suppressStandalonePersist = true;
    await setScope(initialScope);

    if (standaloneBus) {
        wireDestinationPicker();
        wireOriginPicker();
        applyStandaloneBusState(restoredStandalone);
        // Always open on List unless URL has ?layout=
        const bootLayout = (requestedLayout && activeScopeConfig?.layouts?.includes(requestedLayout))
            ? requestedLayout
            : (activeScopeConfig?.defaultLayout || 'list');
        setLayout(bootLayout);
        suppressStandalonePersist = false;
        saveStandaloneBusState();
        wireStandaloneInstallPrompt();
        syncSearchClearButton();
        startStandaloneLiveClock();
        window.ClockTimePicker?.syncTriggers();
    } else if (requestedLayout && activeScopeConfig?.layouts?.includes(requestedLayout)) {
        setLayout(requestedLayout);
    }

    initializeScrollAwareHeaderCollapse();
    initializeStandaloneFiltersCollapse();
    wireBusMasonryResize();
    initializeScrollTopButton();
    if (standaloneBus) {
        wireStandalonePrintMenu();
        wireTableColsPicker();
        wireListLayoutPicker();
        wireTimePillsColumnSync();
        syncTableColsButton();
        syncListLayoutButton();
    }
    document.getElementById('about-info-btn')?.addEventListener('click', () => {
        openStandaloneAboutInfo();
    });
    document.getElementById('bus-settings-btn')?.addEventListener('click', () => {
        openBusSettingsPopup();
    });
    document.getElementById('starred-filter-btn')?.addEventListener('click', () => {
        toggleStarredFilterOnly();
    });
    document.getElementById('map-toggle-btn')?.addEventListener('click', () => {
        toggleMapLayout();
    });
    document.getElementById('signs-info-btn')?.addEventListener('click', () => {
        openBusSignsInfo();
    });
    syncHeaderActionButtons();
    setInterval(() => {
        if (activeScope === 'bus_schedule' && currentLayoutMode === 'cards') {
            filterAndRenderEngine();
        }
    }, 30000);
}

function buildSidebarNavigation() {
    const scopeLinks = document.getElementById('scope-nav-links');
    if (!scopeLinks) return;
    scopeLinks.innerHTML = '';

    Object.entries(SCOPE_DEFINITIONS).forEach(([scopeKey, config]) => {
        const button = document.createElement('button');
        button.id = `lnk-${scopeKey}`;
        button.className = `nav-link ${activeScope === scopeKey ? 'active' : ''}`;
        button.dataset.scope = scopeKey;
        button.textContent = config.title;
        button.onclick = () => setScope(scopeKey);
        scopeLinks.appendChild(button);
    });
}

async function fetchRawScopeData(scopeKey) {
    if (rawScopeDataCache[scopeKey]) {
        return rawScopeDataCache[scopeKey];
    }

    const scopeConfig = SCOPE_DEFINITIONS[scopeKey];
    if (!scopeConfig) {
        rawScopeDataCache[scopeKey] = [];
        return [];
    }

    let payload = [];
    if (dataProvider) {
        payload = await dataProvider.getScopeData(scopeConfig);
    } else {
        // Revalidate with the server (ETag) instead of a new URL each time, so unchanged files come from cache.
        const response = await fetch(scopeConfig.file, { cache: 'no-cache' });
        const parsedPayload = await response.json();
        payload = Array.isArray(parsedPayload)
            ? parsedPayload
            : Array.isArray(parsedPayload.items)
                ? parsedPayload.items
                : [];
    }

    rawScopeDataCache[scopeKey] = payload;
    return payload;
}

async function fetchScopeData(scopeKey) {
    if (augmentedScopeDataCache[scopeKey]) {
        return augmentedScopeDataCache[scopeKey];
    }

    const rawDataset = await fetchRawScopeData(scopeKey);
    const clonedDataset = rawDataset.map((item) => ({ ...item }));
    const augmented = await augmentScopeData(scopeKey, clonedDataset);
    augmentedScopeDataCache[scopeKey] = augmented;
    return augmented;
}

function createDefaultFilterState(scopeConfig) {
    const nextState = {};
    (scopeConfig?.filters || []).forEach((filterDef) => {
        if (filterDef.special === 'busDay') {
            nextState[filterDef.id] = 'Weekdays';
        } else {
            nextState[filterDef.id] = 'ALL';
        }
    });
    return nextState;
}

async function setScope(scope) {
    if (!SCOPE_DEFINITIONS[scope]) return;

    activeScope = scope;
    activeScopeConfig = SCOPE_DEFINITIONS[scope];
    activeFilterState = createDefaultFilterState(activeScopeConfig);
    fieldVisibility = {};
    tablePaginationState = {
        pageSize: String(viewEnhancementState?.tablePageSizeByScope?.[scope] || '30'),
        currentPage: 1
    };
    initializeCardsPaginationState();
    (activeScopeConfig.headerControls || []).forEach((control) => {
        if (control.type === 'toggle') {
            fieldVisibility[control.id] = control.defaultOn !== false;
        }
    });

    nukeViewContainers();
    updateActiveScopeButtons();
    document.getElementById('canvas-title').innerText = window.__STANDALONE_BUS__
        ? 'Bus Schedule'
        : activeScopeConfig.title;
    renderLayoutTabs();
    injectCompactControlsHeaderBar();
    applyHeaderControlDefaults();
    activeDataLoadError = null;

    try {
        activeDataset = await fetchScopeData(activeScope);
        invalidateBusRegionDestinationSetsCache();
        const availableModes = activeScopeConfig.layouts || ['cards'];
        const preferredLayout = activeScopeConfig.defaultLayout || 'cards';
        const initialLayout = availableModes.includes(preferredLayout)
            ? preferredLayout
            : (availableModes[0] || 'cards');
        setLayout(initialLayout);
        buildDynamicSlicers();
        filterAndRenderEngine();
    } catch (err) {
        activeDataLoadError = err;
        renderScopeLoadError(err);
    }
}

function renderScopeLoadError(error) {
    const container = document.getElementById('view-cards');
    if (!container) return;

    const title = activeScopeConfig?.title || 'this scope';
    const details = escapeHtml(error?.message || `Unable to load ${activeScopeConfig?.file || 'the data file'}`);
    container.className = 'view-container';
    container.innerHTML = `
        <div class="view-empty-state view-error-state">
            <div class="view-error-title">Unable to load ${escapeHtml(title)}</div>
            <div class="view-error-message">${details}</div>
            <div class="view-error-hint">Check the source file, schema aliases, or parser support, then reload the scope.</div>
        </div>`;
}

function updateActiveScopeButtons() {
    document.querySelectorAll('.nav-link').forEach((el) => el.classList.toggle('active', el.id === `lnk-${activeScope}`));
}

let mapReturnLayout = 'list';

function renderLayoutTabs() {
    const target = document.getElementById('layout-toggles');
    if (!target) return;
    target.innerHTML = '';

    const modes = activeScopeConfig.layouts || ['cards', 'table', 'calendar', 'map'];
    const labels = {
        cards: 'Cards',
        list: 'List',
        rails: 'Rails',
        table: 'Table',
        calendar: 'Calendar',
        map: 'Map',
        posters: 'Posters',
        flipbook: 'Flipbook',
        deck: 'Deck',
        timeline: 'Timeline',
        gantt: 'Gantt',
        kanban: 'Kanban',
        charts: 'Charts',
        'chartjs-lab': 'Chart.js Lab',
        'gridjs-table': 'Grid.js Table',
        'advanced-table': 'Tabulator',
        dashboard: 'Dashboard'
    };

    modes.forEach((mode) => {
        // Standalone: Map is a circle toggle before Print, not a text tab.
        if (window.__STANDALONE_BUS__ && mode === 'map') return;
        const button = document.createElement('button');
        button.id = `tab-${mode}`;
        button.className = `view-tab ${currentLayoutMode === mode ? 'active' : ''}`;
        button.textContent = labels[mode] || mode;
        const isCurrent = currentLayoutMode === mode;
        button.disabled = isCurrent;
        button.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
        button.onclick = () => {
            if (currentLayoutMode === mode) return;
            setLayout(mode);
        };
        target.appendChild(button);
    });

    if (!window.__STANDALONE_BUS__ && (currentLayoutMode === 'cards' || currentLayoutMode === 'rails')) {
        const pref = getActiveLayoutPreference();
        const inCardsLayout = currentLayoutMode === 'cards';
        const controls = document.createElement('div');
        controls.className = 'cards-layout-switches';
        controls.innerHTML = `
            <label class="cards-layout-switch-label" for="cards-interior-mode">Interior</label>
            <select id="cards-interior-mode" class="cards-layout-select" aria-label="Card interior mode">
                <option value="adaptive" ${pref.interior === 'adaptive' ? 'selected' : ''}>Adaptive</option>
                <option value="horizontal" ${pref.interior === 'horizontal' ? 'selected' : ''}>Horizontal</option>
                <option value="vertical" ${pref.interior === 'vertical' ? 'selected' : ''}>Vertical</option>
            </select>
            <label class="cards-layout-switch-label" for="cards-label-layout">Label/Data</label>
            <select id="cards-label-layout" class="cards-layout-select" aria-label="Card label and data layout">
                <option value="stack" ${pref.label === 'stack' ? 'selected' : ''}>Below</option>
                <option value="row" ${pref.label === 'row' ? 'selected' : ''}>Same row</option>
            </select>
            <label class="cards-layout-switch-label" for="cards-max-columns">Max/row</label>
            <select id="cards-max-columns" class="cards-layout-select" aria-label="Maximum cards per row" ${inCardsLayout ? '' : 'disabled'}>
                <option value="auto" ${pref.maxColumns === 'auto' ? 'selected' : ''}>Auto</option>
                <option value="2" ${pref.maxColumns === '2' ? 'selected' : ''}>2</option>
                <option value="3" ${pref.maxColumns === '3' ? 'selected' : ''}>3</option>
                <option value="4" ${pref.maxColumns === '4' ? 'selected' : ''}>4</option>
                <option value="5" ${pref.maxColumns === '5' ? 'selected' : ''}>5</option>
            </select>
        `;

        const interiorSelect = controls.querySelector('#cards-interior-mode');
        const labelLayoutSelect = controls.querySelector('#cards-label-layout');
        const columnsSelect = controls.querySelector('#cards-max-columns');

        interiorSelect?.addEventListener('change', (event) => {
            setCardsInteriorMode(event.target.value);
        });

        labelLayoutSelect?.addEventListener('change', (event) => {
            setCardsLabelLayout(event.target.value);
        });

        columnsSelect?.addEventListener('change', (event) => {
            setCardsMaxColumns(event.target.value);
        });

        target.appendChild(controls);
    }
    syncTableColsButton();
    syncMapToggleButton();
    syncHeaderActionButtons();
}

function syncHeaderActionButtons() {
    if (!window.__STANDALONE_BUS__) return;
    syncMapToggleButton();
    syncTableColsButton();
    syncSearchClearButton();
    syncStarredFilterButton();

    const clearTimes = document.getElementById('clear-bus-times');
    if (clearTimes) {
        const start = document.getElementById('time-filter-start')?.value || '';
        const end = document.getElementById('time-filter-end')?.value || '';
        clearTimes.disabled = !start && !end;
    }

    document.querySelectorAll('#layout-toggles .view-tab').forEach((btn) => {
        const mode = String(btn.id || '').replace(/^tab-/, '');
        if (!mode) return;
        const isCurrent = currentLayoutMode === mode;
        btn.disabled = isCurrent;
        btn.classList.toggle('active', isCurrent);
        btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    });
}

function setCardsInteriorMode(mode) {
    const allowed = new Set(['adaptive', 'horizontal', 'vertical']);
    const value = allowed.has(mode) ? mode : 'horizontal';
    const scopePref = getScopeLayoutPreference(activeScope);
    if (currentLayoutMode === 'rails') {
        scopePref.rails.interior = value;
    } else {
        scopePref.cards.interior = value;
    }
    saveScopeLayoutPreferencesToStorage();
    if (currentLayoutMode === 'cards' || currentLayoutMode === 'rails') {
        filterAndRenderEngine();
    }
}

function setCardsMaxColumns(value) {
    const allowed = new Set(['auto', '2', '3', '4', '5']);
    const scopePref = getScopeLayoutPreference(activeScope);
    scopePref.cards.maxColumns = allowed.has(value) ? value : 'auto';
    saveScopeLayoutPreferencesToStorage();
    if (currentLayoutMode === 'cards') {
        filterAndRenderEngine();
    }
}

function setCardsLabelLayout(value) {
    const allowed = new Set(['row', 'stack']);
    const layout = allowed.has(value) ? value : 'stack';
    const scopePref = getScopeLayoutPreference(activeScope);
    if (currentLayoutMode === 'rails') {
        scopePref.rails.label = layout;
    } else {
        scopePref.cards.label = layout;
    }
    saveScopeLayoutPreferencesToStorage();
    if (currentLayoutMode === 'cards' || currentLayoutMode === 'rails') {
        filterAndRenderEngine();
    }
}

function injectCompactControlsHeaderBar() {
    const target = document.getElementById('dynamic-bar-controls');
    if (!target) return;
    target.innerHTML = '';

    const headerControls = activeScopeConfig.headerControls || [];
    const standalone = Boolean(window.__STANDALONE_BUS__);
    const settingsToggleIds = new Set(['btn-rem', 'btn-grey', 'btn-hide-sparse-west', 'btn-hide-empty-dest']);
    let html = '';
    let timePairOpen = false;

    const closeTimePair = () => {
        if (timePairOpen) {
            html += '</div>';
            timePairOpen = false;
        }
    };

    headerControls.forEach((control) => {
        if (control.type === 'toggle') {
            if (standalone && settingsToggleIds.has(control.id)) return;
            closeTimePair();
            const isOn = !!fieldVisibility[control.id];
            html += `<button id="${control.id}" class="compact-btn ${isOn ? 'active' : ''}" onclick="toggleFieldVisibility('${control.id}')">${escapeHtml(control.label)}: ${isOn ? 'ON' : 'OFF'}</button>`;
        } else if (control.type === 'date') {
            closeTimePair();
            html += `<input type="date" id="${control.id}" onchange="filterAndRenderEngine()" title="${escapeHtml(control.label)}"/>`;
        } else if (control.type === 'time') {
            if (standalone && !timePairOpen) {
                html += '<div class="time-window-pair">';
                timePairOpen = true;
            }
            const timeLabel = standalone
                ? ''
                : control.label;
            if (standalone) {
                html += `<input type="hidden" id="${control.id}" value=""/>`;
                html += `<button type="button" class="clock-time-trigger" data-clock-input="${control.id}" data-label="${control.id === 'time-filter-start' ? 'From' : 'To'}" aria-label="${escapeHtml(control.id === 'time-filter-start' ? 'From' : control.id === 'time-filter-end' ? 'To' : control.label)} time">--:--</button>`;
            } else {
                html += `<input type="time" id="${control.id}" onchange="filterAndRenderEngine()" title="${escapeHtml(control.label)}"/>`;
            }
        } else if (control.type === 'clearBtn') {
            html += `<button type="button" class="compact-btn clear-times-btn" onclick="${control.onClick}()" aria-label="Clear times">&times;</button>`;
            closeTimePair();
        }
    });
    closeTimePair();
    target.innerHTML = html;

    if (standalone) {
        target.querySelectorAll('[data-clock-input]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const inputId = btn.getAttribute('data-clock-input');
                window.ClockTimePicker?.open(inputId, {
                    onDone: () => {
                        filterAndRenderEngine();
                        saveStandaloneBusState();
                        syncHeaderActionButtons();
                    }
                });
            });
        });
        target.querySelectorAll('input[type="hidden"][id^="time-filter"]').forEach((input) => {
            input.addEventListener('change', () => {
                window.ClockTimePicker?.syncTriggers();
                filterAndRenderEngine();
                saveStandaloneBusState();
                syncHeaderActionButtons();
            });
        });
        window.ClockTimePicker?.syncTriggers();
        syncHeaderActionButtons();
    }
}

function startStandaloneLiveClock() {
    const target = document.getElementById('live-datetime');
    if (!target || !window.__STANDALONE_BUS__) return;

    const tick = () => {
        const now = new Date();
        target.textContent = now.toLocaleDateString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short'
        });
    };

    tick();
    if (startStandaloneLiveClock._timer) {
        clearInterval(startStandaloneLiveClock._timer);
    }
    // Date-only: refresh hourly is enough (midnight rollover).
    startStandaloneLiveClock._timer = setInterval(tick, 60 * 60 * 1000);
    if (!startStandaloneLiveClock._resizeBound) {
        window.addEventListener('resize', tick);
        startStandaloneLiveClock._resizeBound = true;
    }
}

const STANDALONE_BUS_STATE_KEY = 'standalone-bus.state.v1';
let suppressStandalonePersist = false;
let selectedDestinations = new Set();
let destinationPickerOpen = false;
let selectedOrigin = 'Rodos';
let originPickerOpen = false;
let starredBusRoutes = new Set();

function getBusRouteStarKey(row) {
    return [
        normalizeText(resolveFieldValue(row, ['region', 'Region'])),
        normalizeText(resolveFieldValue(row, ['to', 'To'])),
        normalizeText(resolveFieldValue(row, ['day', 'Day']))
    ].join('|');
}

function isBusRouteStarred(rowOrKey) {
    const key = typeof rowOrKey === 'string' ? rowOrKey : getBusRouteStarKey(rowOrKey);
    return Boolean(key) && starredBusRoutes.has(key);
}

function renderBusFavButtonHtml(row, { floating = false } = {}) {
    const key = getBusRouteStarKey(row);
    const starred = isBusRouteStarred(key);
    const classes = [
        'bus-fav-btn',
        floating ? 'is-floating' : 'is-table',
        starred ? 'is-starred' : ''
    ].filter(Boolean).join(' ');
    return `<button type="button" class="${classes}" data-star-key="${escapeAttr(key)}" aria-pressed="${starred ? 'true' : 'false'}" aria-label="${starred ? 'Remove from starred' : 'Add to starred'}" title="${starred ? 'Starred' : 'Star'}">★</button>`;
}

function toggleBusRouteStar(key, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const starKey = String(key || '').trim();
    if (!starKey) return;
    const wasStarredOnly = String(activeFilterState.starred || 'ALL') === 'Starred';
    if (starredBusRoutes.has(starKey)) starredBusRoutes.delete(starKey);
    else starredBusRoutes.add(starKey);
    if (!starredBusRoutes.has(starKey)) listExpandedKeys.delete(starKey);
    sanitizeBusStarredFilterSelection();
    saveStandaloneBusState();
    const starred = starredBusRoutes.has(starKey);
    document.querySelectorAll('.bus-fav-btn').forEach((el) => {
        if (el.getAttribute('data-star-key') !== starKey) return;
        el.classList.toggle('is-starred', starred);
        el.setAttribute('aria-pressed', starred ? 'true' : 'false');
        el.setAttribute('aria-label', starred ? 'Remove from starred' : 'Add to starred');
        el.title = starred ? 'Starred' : 'Star';
        el.closest('.profile-card')?.classList.toggle('is-starred', starred);
        el.closest('.bus-list-row')?.classList.toggle('is-starred', starred);
    });
    const stillStarredOnly = String(activeFilterState.starred || 'ALL') === 'Starred';
    // Re-render when staying in starred-only, or when sanitize just exited it (last unstar).
    if (
        (currentLayoutMode === 'table' || currentLayoutMode === 'list')
        && (stillStarredOnly || wasStarredOnly)
    ) {
        filterAndRenderEngine();
    }
    syncStarredFilterButton();
}

function clearStarredBusRoutes() {
    if (!starredBusRoutes.size) return;
    starredBusRoutes.clear();
    listExpandedKeys.clear();
    if (activeFilterState.starred && activeFilterState.starred !== 'ALL') {
        activeFilterState.starred = 'ALL';
    }
    saveStandaloneBusState();
    document.querySelectorAll('.bus-fav-btn.is-starred').forEach((el) => {
        el.classList.remove('is-starred');
        el.setAttribute('aria-pressed', 'false');
        el.setAttribute('aria-label', 'Add to starred');
        el.title = 'Star';
        el.closest('.profile-card')?.classList.remove('is-starred');
    });
    if (currentLayoutMode === 'table' || currentLayoutMode === 'list') {
        filterAndRenderEngine();
        syncStarredFilterButton();
        return;
    }
    syncStarredFilterButton();
}

function loadStandaloneBusState() {
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (error) {
        console.warn('Failed to load standalone bus state.', error);
        return null;
    }
}

function saveStandaloneBusState() {
    if (!window.__STANDALONE_BUS__ || suppressStandalonePersist) return;
    try {
        let existing = {};
        try {
            existing = JSON.parse(window.localStorage.getItem(STANDALONE_BUS_STATE_KEY) || '{}') || {};
        } catch (error) {
            existing = {};
        }
        const colIds = getPrintTableColumnIds();
        const payload = {
            search: document.getElementById('app-search')?.value || '',
            destinations: Array.from(selectedDestinations),
            origin: selectedOrigin || '',
            starred: Array.from(starredBusRoutes),
            layout: (currentLayoutMode === 'signs' ? signsPageReturnLayout : currentLayoutMode) || 'list',
            filters: { ...activeFilterState },
            toggles: { ...fieldVisibility },
            timeStart: document.getElementById('time-filter-start')?.value || '',
            timeEnd: document.getElementById('time-filter-end')?.value || '',
            printOrientation: getPrintOrientation(),
            printMode: getPrintMode(),
            printPages: getPrintPages(),
            printSectionLayout: getPrintSectionLayout(),
            printTableColumns: colIds.length ? colIds : (existing.printTableColumns || []),
            tableViewColumns: (() => {
                const ids = getTableViewColumnIds();
                return ids.length ? ids : (existing.tableViewColumns || []);
            })(),
            listSplitColumns: !!listSplitColumns,
            listCityPlacement: getListCityPlacement(),
            lindosTravelMinutes: getLindosTravelMinutes(),
            eastTableDayBands: getEastTableDayBands(),
            showRouteDistance: shouldShowRouteDistance(),
            showRouteEstTime: shouldShowRouteEstTime(),
            showScheduleSources: shouldShowScheduleSources(),
            tableTimePills: shouldShowTableTimePills(),
            tableFreezeDestCols: shouldFreezeTableDestCols(),
            tableCellVAlign: getTableCellVAlign(),
            scheduleDirsLayout: getScheduleDirsLayout(),
            timePillsFlow: getTimePillsFlow(),
            timePillsColumns: getTimePillsColumnsSetting(),
            tablePillsSkipColumn: shouldSkipTablePillsColumn(),
            tablePillsColumns: getTablePillsColumnsSetting(),
            settingsGroupsOpen: getBusSettingsGroupsOpen()
        };
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(payload));
    } catch (error) {
        console.warn('Failed to save standalone bus state.', error);
    }
}

function applyStandaloneBusState(state) {
    if (!window.__STANDALONE_BUS__ || !state) return false;

    if (state.filters && typeof state.filters === 'object') {
        activeFilterState = { ...activeFilterState, ...state.filters };
    }
    if (state.toggles && typeof state.toggles === 'object') {
        fieldVisibility = { ...fieldVisibility, ...state.toggles };
    }

    const searchInput = document.getElementById('app-search');
    if (searchInput && typeof state.search === 'string') {
        searchInput.value = state.search;
    }
    if (Array.isArray(state.destinations)) {
        selectedDestinations = new Set(state.destinations.filter((d) => typeof d === 'string' && d.trim()));
    } else {
        selectedDestinations = new Set();
    }
    if (typeof state.origin === 'string' && state.origin.trim()) {
        selectedOrigin = state.origin.trim();
    } else {
        selectedOrigin = 'Rodos';
    }
    if (Array.isArray(state.starred)) {
        starredBusRoutes = new Set(state.starred.filter((key) => typeof key === 'string' && key.trim()));
    } else {
        starredBusRoutes = new Set();
    }
    if (state.lindosTravelMinutes != null && state.lindosTravelMinutes !== '') {
        const n = Math.round(Number(state.lindosTravelMinutes));
        if (Number.isFinite(n) && n >= 1 && n <= 999) {
            lindosTravelMinutes = n;
            applyTravelMinutesToDataset(activeDataset);
            if (augmentedScopeDataCache.bus_schedule) {
                applyTravelMinutesToDataset(augmentedScopeDataCache.bus_schedule);
            }
        }
    }
    if (typeof state.showRouteDistance === 'boolean') showRouteDistance = state.showRouteDistance;
    if (typeof state.showRouteEstTime === 'boolean') showRouteEstTime = state.showRouteEstTime;
    if (typeof state.showScheduleSources === 'boolean') showScheduleSources = state.showScheduleSources;
    if (typeof state.tableTimePills === 'boolean') tableTimePills = state.tableTimePills;
    if (typeof state.tableFreezeDestCols === 'boolean') tableFreezeDestCols = state.tableFreezeDestCols;
    if (state.tableCellVAlign === 'center' || state.tableCellVAlign === 'top') {
        tableCellVAlign = state.tableCellVAlign;
    }
    if (state.scheduleDirsLayout === 'side' || state.scheduleDirsLayout === 'stack') {
        scheduleDirsLayout = state.scheduleDirsLayout;
    }
    if (state.timePillsFlow === 'row' || state.timePillsFlow === 'column') {
        timePillsFlow = state.timePillsFlow;
    }
    {
        const cols = Number(state.timePillsColumns);
        if (state.timePillsColumns === 'auto') timePillsColumns = 'auto';
        else if (cols === 2 || cols === 3 || cols === 4 || cols === 5) timePillsColumns = cols;
    }
    if (typeof state.tablePillsSkipColumn === 'boolean') {
        tablePillsSkipColumn = state.tablePillsSkipColumn;
    }
    {
        const tCols = state.tablePillsColumns;
        const n = Number(tCols);
        if (tCols === 'inherit' || tCols === 'auto') tablePillsColumns = tCols;
        else if (n >= 1 && n <= 5) tablePillsColumns = n;
    }
    applyTableCellVAlignToDom();
    applyTableFreezeDestToDom();
    applyScheduleLayoutToDom();
    if (state.eastTableDayBands === 'split' || state.eastTableDayBands === 'combined') {
        eastTableDayBands = state.eastTableDayBands;
    }
    if (Array.isArray(state.tableViewColumns) && state.tableViewColumns.length) {
        tableViewColumnIds = state.tableViewColumns
            .map((id) => String(id || '').trim())
            .filter(Boolean);
        // Surface new From column for saved layouts that already show Destination.
        if (!tableViewColumnIds.includes('from') && tableViewColumnIds.includes('destination')) {
            const destIdx = tableViewColumnIds.indexOf('destination');
            tableViewColumnIds.splice(destIdx, 0, 'from');
        }
    }
    if (typeof state.listSplitColumns === 'boolean') {
        listSplitColumns = state.listSplitColumns;
    }
    if (state.listCityPlacement === 'above-roda'
        || state.listCityPlacement === 'under-roda'
        || state.listCityPlacement === 'above'
        || state.listCityPlacement === 'below') {
        listCityPlacement = state.listCityPlacement;
    }
    if (state.settingsGroupsOpen && typeof state.settingsGroupsOpen === 'object') {
        busSettingsGroupsOpen = {
            ...BUS_SETTINGS_GROUP_DEFAULTS,
            ...Object.fromEntries(
                Object.entries(state.settingsGroupsOpen).filter(([k, v]) => (
                    Object.prototype.hasOwnProperty.call(BUS_SETTINGS_GROUP_DEFAULTS, k)
                    && typeof v === 'boolean'
                ))
            )
        };
    }

    injectCompactControlsHeaderBar();
    renderLayoutTabs();
    syncTableColsButton();
    syncListLayoutButton();

    const start = document.getElementById('time-filter-start');
    const end = document.getElementById('time-filter-end');
    if (start && typeof state.timeStart === 'string') start.value = state.timeStart;
    if (end && typeof state.timeEnd === 'string') end.value = state.timeEnd;
    window.ClockTimePicker?.syncTriggers();

    // Layout is applied by bootApp (always List unless ?layout=) — do not restore here.
    syncSearchClearButton();
    syncDestinationPickerUI();
    return true;
}

function getLogoUrl(fileName) {
    try {
        return new URL(`logos/${fileName}`, window.location.href).href;
    } catch (error) {
        return `logos/${fileName}`;
    }
}

function isStandaloneAppDisplay() {
    return window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

function isInstallBarDismissed() {
    try {
        return window.localStorage.getItem('standalone-bus.install-bar.dismissed') === '1';
    } catch (error) {
        return false;
    }
}

function setInstallBarDismissed() {
    try {
        window.localStorage.setItem('standalone-bus.install-bar.dismissed', '1');
    } catch (error) {
        /* ignore */
    }
}

function syncInstallAppBar() {
    const bar = document.getElementById('install-app-bar');
    if (!bar) return;
    const hide = isStandaloneAppDisplay() || isInstallBarDismissed() || !deferredInstallPrompt;
    bar.hidden = hide;
}

function wireStandaloneInstallPrompt() {
    const bar = document.getElementById('install-app-bar');
    const actionBtn = document.getElementById('install-app-bar-action');
    const dismissBtn = document.getElementById('install-app-bar-dismiss');
    if (!bar || !actionBtn || !dismissBtn) return;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredInstallPrompt = event;
        syncInstallAppBar();
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        setInstallBarDismissed();
        syncInstallAppBar();
    });

    actionBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) {
            openStandaloneAboutInfo();
            return;
        }
        deferredInstallPrompt.prompt();
        try {
            await deferredInstallPrompt.userChoice;
        } catch (error) {
            /* ignore */
        }
        deferredInstallPrompt = null;
        syncInstallAppBar();
    });

    dismissBtn.addEventListener('click', () => {
        setInstallBarDismissed();
        syncInstallAppBar();
    });

    syncInstallAppBar();
}

let _standaloneDrawerScrollY = 0;

function lockStandaloneBackgroundScroll() {
    _standaloneDrawerScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    document.documentElement.classList.add('standalone-drawer-open');
    document.body.classList.add('standalone-drawer-open');
}

function unlockStandaloneBackgroundScroll() {
    document.documentElement.classList.remove('standalone-drawer-open');
    document.body.classList.remove('standalone-drawer-open');
    // Clear any leftover inline lock styles so document scroll works again.
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    window.scrollTo(0, _standaloneDrawerScrollY || 0);
}

function closeStandaloneDrawer() {
    const lightbox = document.getElementById('lightbox');
    const target = document.getElementById('modal-body-target');
    if (target?._drawerEsc) {
        window.removeEventListener('keydown', target._drawerEsc, true);
        target._drawerEsc = null;
    }
    if (target) {
        target.style.transform = '';
        target.style.transition = '';
        target.classList.remove('is-drawer', 'favorites-drawer-card');
    }
    if (lightbox) {
        lightbox.style.display = 'none';
        lightbox.classList.remove('is-drawer');
        lightbox.onclick = null;
    }
    unlockStandaloneBackgroundScroll();
    syncStarredFilterButton();
}

function wireStandaloneDrawerChrome(card, lightbox) {
    if (!card || !lightbox) return;
    const close = () => closeStandaloneDrawer();
    card.querySelector('.drawer-close')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
    });
    lightbox.onclick = (event) => {
        if (event.target === lightbox) close();
    };

    if (card._drawerEsc) {
        window.removeEventListener('keydown', card._drawerEsc, true);
    }
    const onKey = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
    };
    card._drawerEsc = onKey;
    window.addEventListener('keydown', onKey, true);

    wireDrawerPullToDismiss(card, lightbox);
}

/**
 * Pull a drawer down to close it (like the Events site's event drawer): drag the grab bar,
 * or pull the content down while it is scrolled to its top. Past ~a fifth of the screen
 * height it closes; a shorter pull springs back. Wired once; the card element is reused.
 */
function wireDrawerPullToDismiss(card, lightbox) {
    if (card._pullWired) return;
    card._pullWired = true;
    const DISMISS_RATIO = 0.2;
    const ARM_PX = 8;
    const isOpen = () => card.classList.contains('is-drawer') && lightbox.style.display !== 'none';
    const scrollerOf = (el) => el?.closest?.('.bus-settings-body') || card;
    let startY = 0;
    let dy = 0;
    let armed = false;
    let dragging = false;

    const begin = (y) => {
        dragging = true;
        startY = y;
        dy = 0;
        card.classList.add('is-dragging');
    };
    const move = (y) => {
        dy = Math.max(0, y - startY);
        card.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
        armed = false;
        if (!dragging) return;
        dragging = false;
        card.classList.remove('is-dragging');
        if (dy > window.innerHeight * DISMISS_RATIO) {
            closeStandaloneDrawer();
            return;
        }
        card.style.transform = '';
    };

    card.addEventListener('touchstart', (event) => {
        if (!isOpen() || event.touches.length !== 1) return;
        const fromGrab = !!event.target.closest('.drawer-grab');
        // Only from the top: a pull that starts mid-list is a normal scroll.
        armed = fromGrab || (scrollerOf(event.target).scrollTop <= 0
            && !event.target.closest('input, select, textarea, .print-cols-popup'));
        startY = event.touches[0].clientY;
        dragging = false;
    }, { passive: true });
    card.addEventListener('touchmove', (event) => {
        if (!armed) return;
        const y = event.touches[0].clientY;
        if (!dragging) {
            const pull = y - startY;
            if (pull < 0) {
                armed = false; // scrolling the content down: leave it to the browser
                return;
            }
            if (event.cancelable) event.preventDefault(); // no rubber-band overscroll
            if (pull > ARM_PX) begin(y);
            return;
        }
        if (event.cancelable) event.preventDefault();
        move(y);
    }, { passive: false });
    card.addEventListener('touchend', end);
    card.addEventListener('touchcancel', end);

    // Mouse: drag the grab bar.
    card.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0 || !isOpen()) return;
        const grab = event.target.closest('.drawer-grab');
        if (!grab) return;
        armed = true;
        begin(event.clientY);
        grab.setPointerCapture?.(event.pointerId);
    });
    card.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse' && dragging) move(event.clientY);
    });
    card.addEventListener('pointerup', (event) => {
        if (event.pointerType === 'mouse') end();
    });

    // The page behind an open drawer does not scroll.
    lightbox.addEventListener('touchmove', (event) => {
        if (isOpen() && !card.contains(event.target) && event.cancelable) event.preventDefault();
    }, { passive: false });
}

function openStandaloneDrawer({ cardClass = '', bodyHtml = '', afterOpen = null } = {}) {
    const target = document.getElementById('modal-body-target');
    const lightbox = document.getElementById('lightbox');
    if (!target || !lightbox) return null;

    lightbox.classList.add('is-drawer');
    lockStandaloneBackgroundScroll();
    target.className = `modal-card is-drawer ${cardClass}`.trim();
    target.style.transform = '';
    target.style.transition = '';
    target.innerHTML = `
        <div class="drawer-grab" aria-hidden="true"><span class="drawer-grab-bar"></span></div>
        <button type="button" class="close-modal drawer-close" aria-label="Close">&times;</button>
        ${bodyHtml}
    `;
    lightbox.style.display = 'flex';
    wireStandaloneDrawerChrome(target, lightbox);
    if (typeof afterOpen === 'function') afterOpen(target, lightbox);
    syncStarredFilterButton();
    return target;
}

function getBusSettingsGroupsOpen() {
    return { ...BUS_SETTINGS_GROUP_DEFAULTS, ...busSettingsGroupsOpen };
}

function busSettingsGroupOpenAttr(id) {
    return getBusSettingsGroupsOpen()[id] !== false ? ' open' : '';
}

function busSettingsGroupHtml(id, title, innerHtml) {
    return `<details class="bus-settings-group" data-settings-group="${escapeHtml(id)}"${busSettingsGroupOpenAttr(id)}>
                <summary class="bus-settings-group-summary">${escapeHtml(title)}</summary>
                <div class="bus-settings-group-body">${innerHtml}</div>
            </details>`;
}

function syncBusSettingsGroupsFromDom(root) {
    const next = { ...getBusSettingsGroupsOpen() };
    root?.querySelectorAll('details.bus-settings-group[data-settings-group]')?.forEach((el) => {
        const id = el.getAttribute('data-settings-group');
        if (!Object.prototype.hasOwnProperty.call(BUS_SETTINGS_GROUP_DEFAULTS, id)) return;
        next[id] = !!el.open;
    });
    busSettingsGroupsOpen = next;
}

function setAllBusSettingsGroupsOpen(open, root) {
    const next = {};
    Object.keys(BUS_SETTINGS_GROUP_DEFAULTS).forEach((id) => {
        next[id] = !!open;
    });
    busSettingsGroupsOpen = next;
    root?.querySelectorAll('details.bus-settings-group[data-settings-group]')?.forEach((el) => {
        el.open = !!open;
    });
    saveStandaloneBusState();
}

function applyBusSettingsFromDrawer() {
    const minInput = document.getElementById('settings-lindos-min');
    const showDist = document.getElementById('settings-show-distance')?.checked !== false;
    const showEst = document.getElementById('settings-show-est-time')?.checked !== false;
    const showSources = !!document.getElementById('settings-show-sources')?.checked;
    const showPills = document.getElementById('settings-table-time-pills')?.checked !== false;
    const freezeDest = !!document.getElementById('settings-table-freeze-dest')?.checked;
    const eastMode = document.querySelector('input[name="settings-east-bands"]:checked')?.value || 'combined';
    const valign = document.querySelector('input[name="settings-table-valign"]:checked')?.value || 'top';
    const dirsLayout = document.querySelector('input[name="settings-dirs-layout"]:checked')?.value || 'stack';
    const cityPlace = document.querySelector('input[name="settings-city-placement"]:checked')?.value || 'under-roda';
    const pillsFlow = document.querySelector('input[name="settings-pills-flow"]:checked')?.value || 'row';
    const pillsColsRaw = document.querySelector('input[name="settings-pills-cols"]:checked')?.value || 'auto';
    const pillsColsNum = Number(pillsColsRaw);
    showRouteDistance = showDist;
    showRouteEstTime = showEst;
    showScheduleSources = showSources;
    tableTimePills = showPills;
    tableFreezeDestCols = freezeDest;
    tableCellVAlign = valign === 'center' ? 'center' : 'top';
    scheduleDirsLayout = dirsLayout === 'side' ? 'side' : 'stack';
    if (
        cityPlace === 'above-roda'
        || cityPlace === 'under-roda'
        || cityPlace === 'above'
        || cityPlace === 'below'
    ) {
        listCityPlacement = cityPlace;
    }
    timePillsFlow = pillsFlow === 'column' ? 'column' : 'row';
    timePillsColumns = (pillsColsNum === 2 || pillsColsNum === 3 || pillsColsNum === 4 || pillsColsNum === 5)
        ? pillsColsNum
        : 'auto';
    tablePillsSkipColumn = !!document.getElementById('settings-table-skip-column')?.checked;
    applyTableCellVAlignToDom();
    applyTableFreezeDestToDom();
    applyScheduleLayoutToDom();
    fieldVisibility['btn-grey'] = !!document.getElementById('settings-grey-passed')?.checked;
    fieldVisibility['btn-rem'] = !!document.getElementById('settings-hide-passed')?.checked;
    fieldVisibility['btn-hide-sparse-west'] = !!document.getElementById('settings-hide-sparse-west')?.checked;
    fieldVisibility['btn-hide-empty-dest'] = !!document.getElementById('settings-hide-empty-dest')?.checked;
    setEastTableDayBands(eastMode, { persist: false, refresh: false });
    if (!setLindosTravelMinutes(minInput?.value, { persist: false, refresh: false })) {
        if (minInput) minInput.value = String(getLindosTravelMinutes());
        return false;
    }
    syncBusSettingsGroupsFromDom(document.querySelector('.bus-settings'));
    saveStandaloneBusState();
    filterAndRenderEngine();
    if (document.body.classList.contains('print-preview-open') && typeof fillPrintPreviewSheet === 'function') {
        fillPrintPreviewSheet();
    }
    if (minInput) minInput.value = String(getLindosTravelMinutes());
    return true;
}

function openBusSettingsPopup() {
    openStandaloneDrawer({
        cardClass: 'bus-settings-card',
        bodyHtml: `
        <div class="bus-settings">
            <div class="bus-settings-body">
            <p class="standalone-about-kicker">Settings</p>
            ${busSettingsGroupHtml('travel', 'Travel time', `
            <p class="bus-settings-hint">Lindos sets the bus speed; other routes scale by km.</p>
            <label class="bus-settings-row" for="settings-lindos-min">
                <span>Lindos est.</span>
                <input id="settings-lindos-min" type="number" min="1" max="999" step="1" value="${escapeHtml(String(getLindosTravelMinutes()))}" inputmode="numeric" />
                <span>min</span>
            </label>
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input id="settings-show-distance" type="checkbox"${shouldShowRouteDistance() ? ' checked' : ''} />
                    <span>Show distance on cards</span>
                </label>
                <label class="bus-settings-check">
                    <input id="settings-show-est-time" type="checkbox"${shouldShowRouteEstTime() ? ' checked' : ''} />
                    <span>Show estimated time on cards</span>
                </label>
                <label class="bus-settings-check">
                    <input id="settings-show-sources" type="checkbox"${shouldShowScheduleSources() ? ' checked' : ''} />
                    <span>Show schedule sources</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('schedule', 'Schedule display', `
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input id="settings-grey-passed" type="checkbox"${fieldVisibility['btn-grey'] ? ' checked' : ''} />
                    <span>Gray passed times</span>
                </label>
                <label class="bus-settings-check">
                    <input id="settings-hide-passed" type="checkbox"${fieldVisibility['btn-rem'] ? ' checked' : ''} />
                    <span>Hide passed times</span>
                </label>
                <label class="bus-settings-check">
                    <input id="settings-hide-sparse-west" type="checkbox"${fieldVisibility['btn-hide-sparse-west'] ? ' checked' : ''} />
                    <span>Hide sparse West (1–2 departures)</span>
                </label>
                <label class="bus-settings-check">
                    <input id="settings-hide-empty-dest" type="checkbox"${fieldVisibility['btn-hide-empty-dest'] ? ' checked' : ''} />
                    <span>Hide empty destinations</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('dirs', 'Outbound / return', `
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input type="radio" name="settings-dirs-layout" value="stack"${getScheduleDirsLayout() === 'stack' ? ' checked' : ''} />
                    <span>Top / bottom</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-dirs-layout" value="side"${getScheduleDirsLayout() === 'side' ? ' checked' : ''} />
                    <span>Left / right</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('city', 'City display', `
            <p class="bus-settings-hint">List split (KTEL | RODA). City sits with the West column or spans both.</p>
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input type="radio" name="settings-city-placement" value="above-roda"${getListCityPlacement() === 'above-roda' ? ' checked' : ''} />
                    <span>Above RODA</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-city-placement" value="under-roda"${getListCityPlacement() === 'under-roda' ? ' checked' : ''} />
                    <span>Under RODA</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-city-placement" value="above"${getListCityPlacement() === 'above' ? ' checked' : ''} />
                    <span>Above both (wide)</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-city-placement" value="below"${getListCityPlacement() === 'below' ? ' checked' : ''} />
                    <span>Below both (wide)</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('pills', 'Time pills', `
            <p class="bus-settings-hint">List, Cards, and Table. Row fills left→right; column fills top→bottom (transposed).</p>
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input type="radio" name="settings-pills-flow" value="row"${getTimePillsFlow() === 'row' ? ' checked' : ''} />
                    <span>By row</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-pills-flow" value="column"${getTimePillsFlow() === 'column' ? ' checked' : ''} />
                    <span>By column (transpose)</span>
                </label>
            </div>
            <p class="bus-settings-hint">How many pill columns to use.</p>
            <div class="bus-settings-checks bus-settings-pills-cols">
                ${['auto', 2, 3, 4, 5].map((opt) => {
                    const val = String(opt);
                    const checked = String(getTimePillsColumnsSetting()) === val ? ' checked' : '';
                    const label = opt === 'auto' ? 'Auto' : String(opt);
                    return `<label class="bus-settings-check"><input type="radio" name="settings-pills-cols" value="${val}"${checked} /><span>${label}</span></label>`;
                }).join('')}
            </div>
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input id="settings-table-skip-column" type="checkbox"${shouldSkipTablePillsColumn() ? ' checked' : ''} />
                    <span>Table: skip by-column (keep row order)</span>
                </label>
            </div>
            <p class="bus-settings-hint">Table: times per row is under the View options button (Table view).</p>`)}
            ${busSettingsGroupHtml('east', 'East table', `
            <p class="bus-settings-hint">Combined merges Sat/Sun exceptions into one band and marks times.</p>
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input type="radio" name="settings-east-bands" value="combined"${getEastTableDayBands() === 'combined' ? ' checked' : ''} />
                    <span>One band (mark exceptions)</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-east-bands" value="split"${getEastTableDayBands() === 'split' ? ' checked' : ''} />
                    <span>Split by day</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('table-scroll', 'Table scroll', `
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input id="settings-table-freeze-dest" type="checkbox"${shouldFreezeTableDestCols() ? ' checked' : ''} />
                    <span>Freeze star &amp; destination columns</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('table-times', 'Table times', `
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input id="settings-table-time-pills" type="checkbox"${shouldShowTableTimePills() ? ' checked' : ''} />
                    <span>Pill style on table &amp; print times</span>
                </label>
            </div>`)}
            ${busSettingsGroupHtml('table-align', 'Table cell align', `
            <div class="bus-settings-checks">
                <label class="bus-settings-check">
                    <input type="radio" name="settings-table-valign" value="top"${getTableCellVAlign() === 'top' ? ' checked' : ''} />
                    <span>Top</span>
                </label>
                <label class="bus-settings-check">
                    <input type="radio" name="settings-table-valign" value="center"${getTableCellVAlign() === 'center' ? ' checked' : ''} />
                    <span>Center</span>
                </label>
            </div>`)}
            </div>
            <div class="bus-settings-actions">
                <button type="button" class="compact-btn" id="settings-expand-all-btn">Expand all</button>
                <button type="button" class="compact-btn" id="settings-collapse-all-btn">Collapse all</button>
            </div>
        </div>`,
        afterOpen: () => {
            const root = document.querySelector('.bus-settings');
            let lindosTimer = 0;
            const persistGroups = () => {
                syncBusSettingsGroupsFromDom(root);
                saveStandaloneBusState();
            };
            root?.querySelectorAll('details.bus-settings-group')?.forEach((el) => {
                el.addEventListener('toggle', persistGroups);
            });
            document.getElementById('settings-expand-all-btn')?.addEventListener('click', () => {
                setAllBusSettingsGroupsOpen(true, root);
            });
            document.getElementById('settings-collapse-all-btn')?.addEventListener('click', () => {
                setAllBusSettingsGroupsOpen(false, root);
            });
            root?.addEventListener('change', (event) => {
                const t = event.target;
                if (!(t instanceof HTMLInputElement)) return;
                if (t.id === 'settings-lindos-min') return;
                applyBusSettingsFromDrawer();
            });
            const minInput = document.getElementById('settings-lindos-min');
            minInput?.addEventListener('change', () => applyBusSettingsFromDrawer());
            minInput?.addEventListener('input', () => {
                window.clearTimeout(lindosTimer);
                lindosTimer = window.setTimeout(() => applyBusSettingsFromDrawer(), 400);
            });
            minInput?.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                window.clearTimeout(lindosTimer);
                applyBusSettingsFromDrawer();
            });
        }
    });
}

function openStandaloneCenteredModal({ cardClass = '', bodyHtml = '', afterOpen = null } = {}) {
    const target = document.getElementById('modal-body-target');
    const lightbox = document.getElementById('lightbox');
    if (!target || !lightbox) return null;

    lightbox.classList.remove('is-drawer');
    lockStandaloneBackgroundScroll();
    target.className = `modal-card ${cardClass}`.trim();
    target.style.transform = '';
    target.style.transition = '';
    target.innerHTML = `
        <button type="button" class="close-modal" aria-label="Close">&times;</button>
        ${bodyHtml}
    `;
    lightbox.style.display = 'flex';

    const close = () => closeStandaloneDrawer();
    target.querySelector('.close-modal')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
    });
    lightbox.onclick = (event) => {
        if (event.target === lightbox) close();
    };
    if (target._drawerEsc) {
        window.removeEventListener('keydown', target._drawerEsc, true);
    }
    const onKey = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
    };
    target._drawerEsc = onKey;
    window.addEventListener('keydown', onKey, true);

    if (typeof afterOpen === 'function') afterOpen(target, lightbox);
    return target;
}

function openStandaloneAboutInfo() {
    const canInstall = Boolean(deferredInstallPrompt);
    const isStandaloneDisplay = isStandaloneAppDisplay();

    openStandaloneCenteredModal({
        cardClass: 'standalone-about-card',
        bodyHtml: `
        <div class="standalone-about">
            <p class="standalone-about-kicker">About</p>
            <h3>Alex of Rhodes</h3>
            <div class="standalone-about-links">
                <a class="standalone-about-link" href="mailto:alexofrhodes@gmail.com">
                    <span class="standalone-about-link-label">Email</span>
                    <span class="standalone-about-link-value">alexofrhodes@gmail.com</span>
                </a>
                <a class="standalone-about-link" href="https://github.com/alexofrhodes" target="_blank" rel="noopener">
                    <span class="standalone-about-link-label">GitHub</span>
                    <span class="standalone-about-link-value">github.com/alexofrhodes</span>
                </a>
            </div>
            <div class="standalone-about-divider" role="separator"></div>
            <div class="standalone-about-links">
                <a class="standalone-about-link" href="https://www.ktelrodou.gr" target="_blank" rel="noopener">
                    <span class="standalone-about-link-label">East</span>
                    <span class="standalone-about-link-value">www.ktelrodou.gr</span>
                </a>
                <a class="standalone-about-link" href="https://www.rhodes.gr/sygkinonies-metafores-stin-poli-ke-sto-nisi/" target="_blank" rel="noopener">
                    <span class="standalone-about-link-label">West</span>
                    <span class="standalone-about-link-value">rhodes.gr · συγκοινωνίες</span>
                </a>
            </div>
            ${isStandaloneDisplay ? '' : `
            <div class="standalone-about-install">
                <p class="standalone-about-link-label">Install app</p>
                ${canInstall ? `
                <p class="standalone-about-install-hint">Use the bar at the bottom, or:</p>
                <button type="button" class="compact-btn primary" id="about-install-btn">Install now</button>
                ` : `
                <ul class="standalone-about-install-steps">
                    <li><span class="standalone-about-install-platform">iPhone / iPad</span><span class="standalone-about-install-how">Share → Add to Home Screen</span></li>
                    <li><span class="standalone-about-install-platform">Android / Chrome</span><span class="standalone-about-install-how">Menu → Install app</span></li>
                </ul>
                `}
            </div>`}
            <div class="standalone-about-qr-wrap">
                <img class="about-qr" src="${escapeHtml(getLogoUrl('site-qr.png'))}" alt="Site QR code" width="120" height="120" />
            </div>
        </div>`,
        afterOpen: () => {
            document.getElementById('about-install-btn')?.addEventListener('click', async () => {
                if (!deferredInstallPrompt) return;
                deferredInstallPrompt.prompt();
                try {
                    await deferredInstallPrompt.userChoice;
                } catch (error) {
                    /* ignore */
                }
                deferredInstallPrompt = null;
                syncInstallAppBar();
                closeStandaloneDrawer();
            });
        }
    });
}

const BUS_SIGN_EAST = [
    { dest: 'Rhodes', codes: ['15'] },
    { dest: 'Faliraki', codes: ['40'] },
    { dest: 'Kalithies', codes: ['46', 'P'] },
    { dest: 'Kalithea', codes: ['F'] },
    { dest: 'Lindos', codes: ['30'] },
    { dest: 'Archangelos', codes: ['43', 'R'] },
    { dest: 'Kolimbia Beach', codes: ['20', 'K'] },
    { dest: 'Tsambika Beach', codes: ['21', 'T'] },
    { dest: 'Seven Springs', codes: ['22', 'E'] },
    { dest: 'Ladiko · Anthony Quinn', codes: ['45', 'L'] },
    { dest: 'Mantomata', codes: ['18', 'M'] },
    { dest: 'Afantou Center', codes: ['A'] },
    { dest: 'Afantou Beach', codes: ['B'] },
    { dest: 'Stegna Beach', codes: ['44'] },
    { dest: 'Vlicha', codes: ['29', 'V'] },
    { dest: 'Charaki Beach', codes: ['H'] },
    { dest: 'Malona · Massari', codes: ['S'] },
    { dest: 'Lardos', codes: ['31', 'D'] },
    { dest: 'Pilona', codes: ['Y'] },
    { dest: 'Psinthos', codes: ['16'] },
    { dest: 'Laerma', codes: ['32'] },
    { dest: 'Kiotari', codes: ['70'] },
    { dest: 'Gennadi', codes: ['75'] },
    { dest: 'Prasonisi', codes: ['76'] },
    { dest: 'Katavia', codes: ['77'] },
    { dest: 'Apolakia', codes: ['78'] },
    { dest: 'Plimiri', codes: ['71'] }
];

const BUS_SIGN_WEST = [
    { dest: 'Ixia · Ialysos', codes: ['10', '12', '13', '50', '51', '56', '57', '59', '61', '65'] },
    { dest: 'Kremasti', codes: ['12', '13', '50', '51', '56', '57', '59', '61', '65'] },
    { dest: 'Pastida · Maritsa', codes: ['13'] },
    { dest: 'Airport', codes: ['50', '51', '56', '57', '59', '61', '63', '64'] },
    { dest: 'Paradisi', codes: ['51', '56', '57', '59', '61', '63', '64'] },
    { dest: 'Butterfly Valley', codes: ['55'] },
    { dest: 'Theologos', codes: ['56', '57', '59', '61', '63', '64'] },
    { dest: 'Soroni', codes: ['57', '59', '61', '63', '64', '65'] },
    { dest: 'Fanes', codes: ['58', '59', '61', '63', '64'] },
    { dest: 'Kalavarda', codes: ['59', '61', '63', '64'] }
];

function getBusSignsSortMode() {
    try {
        return localStorage.getItem('standalone-bus.signs-sort') === 'number' ? 'number' : 'destination';
    } catch (error) {
        return 'destination';
    }
}

function setBusSignsSortMode(mode) {
    try {
        localStorage.setItem('standalone-bus.signs-sort', mode === 'number' ? 'number' : 'destination');
    } catch (error) {
        /* ignore */
    }
}

function busSignCodeSortKey(codes) {
    const nums = (codes || []).map((c) => Number.parseInt(c, 10)).filter((n) => Number.isFinite(n));
    if (nums.length) return Math.min(...nums);
    const letter = String(codes?.[0] || '').toUpperCase();
    return 1000 + (letter.charCodeAt(0) || 0);
}

function sortBusSignRows(rows, mode) {
    const copy = rows.slice();
    if (mode === 'number') {
        copy.sort((a, b) => {
            const byCode = busSignCodeSortKey(a.codes) - busSignCodeSortKey(b.codes);
            return byCode || a.dest.localeCompare(b.dest);
        });
    } else {
        copy.sort((a, b) => a.dest.localeCompare(b.dest) || busSignCodeSortKey(a.codes) - busSignCodeSortKey(b.codes));
    }
    return copy;
}

function formatBusSignCodes(codes) {
    return (codes || []).join(', ');
}

function renderBusSignList(rows, { destFirst }) {
    return `<ul class="bus-signs-list${destFirst ? ' dest-first' : ''}">${rows.map((row) => {
        const codes = escapeHtml(formatBusSignCodes(row.codes));
        const dest = escapeHtml(row.dest);
        return destFirst
            ? `<li><span class="bus-signs-dest">${dest}</span><span class="bus-signs-codes">${codes}</span></li>`
            : `<li><span class="bus-signs-codes">${codes}</span><span class="bus-signs-dest">${dest}</span></li>`;
    }).join('')}</ul>`;
}

const BUS_INFO_OPERATOR_LINKS = [
    {
        label: 'RODA',
        value: 'rhodes.gr · συγκοινωνίες',
        href: 'https://www.rhodes.gr/sygkinonies-metafores-stin-poli-ke-sto-nisi/'
    },
    {
        label: 'KTEL',
        value: 'www.ktelrodou.gr',
        href: 'https://www.ktelrodou.gr'
    },
    {
        label: 'KTEL schedule index',
        value: 'ktelrodou.gr/schedule',
        href: 'https://www.ktelrodou.gr/schedule/'
    }
];

/** Official KTEL “from Rhodes” route pages (slug after /rhodes-…). */
const KTEL_ROUTE_LINK_SLUGS = [
    ['1-5', 'Main timetable (stations 1–5)'],
    ['afantou', 'Afantou'],
    ['afantou-beach', 'Afantou Beach'],
    ['apolakkia', 'Apolakkia'],
    ['archangelos', 'Archangelos'],
    ['arnitha', 'Arnitha'],
    ['asklipio', 'Asklipio'],
    ['faliraki-beach-rhodes-kalithea-avenue', 'Faliraki Beach · Kallithea Ave'],
    ['faliraki-rhodes-lindos-avenue', 'Faliraki · Rhodes–Lindos Ave'],
    ['gennadi', 'Gennadi'],
    ['haraki-beach', 'Haraki Beach'],
    ['istrios', 'Istrios'],
    ['kalathos', 'Kalathos'],
    ['kalithies', 'Kalithies'],
    ['kallithea-springs', 'Kallithea Springs'],
    ['kattavia', 'Kattavia'],
    ['kiotari', 'Kiotari'],
    ['kolymbia', 'Kolymbia'],
    ['kolymbia-beach', 'Kolymbia Beach'],
    ['koskinou', 'Koskinou'],
    ['lachania', 'Lachania'],
    ['ladiko', 'Ladiko'],
    ['laerma', 'Laerma'],
    ['lardos', 'Lardos'],
    ['lardos-beach-summer', 'Lardos Beach'],
    ['lindos', 'Lindos'],
    ['lindos-psaltos', 'Lindos · Psaltos'],
    ['malona', 'Malona'],
    ['mantomata-summer', 'Mantomata'],
    ['massari', 'Massari'],
    ['pefkos', 'Pefkos / Pefki'],
    ['pilona', 'Pilona'],
    ['plimmiri', 'Plimmiri'],
    ['prasonisi', 'Prasonisi'],
    ['profilia', 'Profilia'],
    ['psinthos', 'Psinthos'],
    ['seven-springs', 'Seven Springs'],
    ['stegna-beach-2', 'Stegna Beach'],
    ['tsairi', 'Tsairi'],
    ['tsambika-beach', 'Tsambika Beach'],
    ['tsambika1', 'Tsambika'],
    ['vati', 'Vati'],
    ['vlycha', 'Vlycha'],
    ['vlycha-beach-summer', 'Vlycha Beach']
];

let busInfoDrawerTab = 'routes'; // 'routes' | 'links'

function getBusInfoDrawerTab() {
    return busInfoDrawerTab === 'links' ? 'links' : 'routes';
}

function setBusInfoDrawerTab(tab) {
    busInfoDrawerTab = tab === 'links' ? 'links' : 'routes';
}

function renderBusInfoLinksPanel() {
    const operators = BUS_INFO_OPERATOR_LINKS.map((link) => `
        <a class="standalone-about-link" href="${escapeHtml(link.href)}" target="_blank" rel="noopener">
            <span class="standalone-about-link-label">${escapeHtml(link.label)}</span>
            <span class="standalone-about-link-value">${escapeHtml(link.value)}</span>
        </a>`).join('');
    const routes = KTEL_ROUTE_LINK_SLUGS.map(([slug, label]) => {
        const href = `https://www.ktelrodou.gr/rhodes-${slug}/`;
        return `<a class="bus-info-route-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`;
    }).join('');
    return `
        <p class="bus-signs-hint">Official operator pages. KTEL routes below are from Rhodes Town.</p>
        <div class="standalone-about-links bus-info-links">${operators}</div>
        <p class="bus-info-routes-heading">KTEL routes</p>
        <div class="bus-info-route-list">${routes}</div>`;
}

function renderBusInfoRoutesPanel() {
    const mode = getBusSignsSortMode();
    const east = sortBusSignRows(BUS_SIGN_EAST, mode);
    const west = sortBusSignRows(BUS_SIGN_WEST, mode);
    return `
        <p class="bus-signs-hint">These codes are <strong>route numbers</strong> (and letters), not the bus vehicle number. Buses usually show the destination on the front; the route code may also appear on the display.</p>
        <div class="bus-signs-sort" role="group" aria-label="Sort route numbers">
            <button type="button" class="compact-chip${mode === 'destination' ? ' active' : ''}" data-signs-sort="destination">Destination</button>
            <button type="button" class="compact-chip${mode === 'number' ? ' active' : ''}" data-signs-sort="number">Route</button>
        </div>
        <div class="bus-signs-grid">
            <section class="bus-signs-panel">
                <p class="bus-signs-title">KTEL · East</p>
                ${renderBusSignList(east, { destFirst: false })}
            </section>
            <section class="bus-signs-panel">
                <p class="bus-signs-title">RODA · West</p>
                ${renderBusSignList(west, { destFirst: true })}
            </section>
        </div>`;
}

function renderBusSignsDrawerBody() {
    const tab = getBusInfoDrawerTab();
    return `
        <div class="bus-signs bus-signs-drawer-inner bus-info-drawer">
            <p class="standalone-about-kicker">Help</p>
            <div class="bus-info-tabs" role="tablist" aria-label="Help sections">
                <button type="button" role="tab" class="bus-info-tab${tab === 'routes' ? ' active' : ''}" data-info-tab="routes" aria-selected="${tab === 'routes' ? 'true' : 'false'}">Route Number</button>
                <button type="button" role="tab" class="bus-info-tab${tab === 'links' ? ' active' : ''}" data-info-tab="links" aria-selected="${tab === 'links' ? 'true' : 'false'}">Links</button>
            </div>
            <div class="bus-info-tab-panel" data-info-panel="routes"${tab === 'routes' ? '' : ' hidden'}>
                ${renderBusInfoRoutesPanel()}
            </div>
            <div class="bus-info-tab-panel" data-info-panel="links"${tab === 'links' ? '' : ' hidden'}>
                ${renderBusInfoLinksPanel()}
            </div>
        </div>
    `;
}

function openBusSignsInfo() {
    openStandaloneDrawer({
        cardClass: 'bus-signs-drawer-card',
        bodyHtml: renderBusSignsDrawerBody(),
        afterOpen: (card) => {
            card.querySelectorAll('[data-info-tab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    setBusInfoDrawerTab(btn.getAttribute('data-info-tab'));
                    openBusSignsInfo();
                });
            });
            card.querySelectorAll('[data-signs-sort]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    setBusSignsSortMode(btn.getAttribute('data-signs-sort'));
                    openBusSignsInfo();
                });
            });
        }
    });
}

function formatDateInputValue(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function resolveHeaderControlDefaultValue(control) {
    const raw = control?.defaultValue;
    if (raw === undefined || raw === null || raw === '') return '';

    if (typeof raw === 'function') {
        return String(raw());
    }

    if (typeof raw !== 'string') {
        return String(raw);
    }

    const token = raw.trim().toLowerCase();
    if (token === 'today') {
        return formatDateInputValue(new Date());
    }

    const offsetMatch = token.match(/^today([+-]\d+)$/);
    if (offsetMatch) {
        const date = new Date();
        date.setDate(date.getDate() + Number(offsetMatch[1]));
        return formatDateInputValue(date);
    }

    return raw;
}

function applyHeaderControlDefaults() {
    const controls = activeScopeConfig?.headerControls || [];
    controls.forEach((control) => {
        if (!control?.id) return;
        if (!Object.prototype.hasOwnProperty.call(control, 'defaultValue')) return;

        const el = document.getElementById(control.id);
        if (!el || el.value) return;

        const resolved = resolveHeaderControlDefaultValue(control);
        if (resolved === '') return;
        el.value = resolved;
    });
}

function toggleFieldVisibility(controlId) {
    fieldVisibility[controlId] = !fieldVisibility[controlId];
    const btn = document.getElementById(controlId);
    const control = (activeScopeConfig.headerControls || []).find((c) => c.id === controlId);
    if (btn && control) {
        btn.classList.toggle('active', fieldVisibility[controlId]);
        if (window.__STANDALONE_BUS__ && (controlId === 'btn-rem' || controlId === 'btn-grey' || controlId === 'btn-hide-sparse-west' || controlId === 'btn-hide-empty-dest')) {
            btn.setAttribute('aria-pressed', fieldVisibility[controlId] ? 'true' : 'false');
        } else {
            btn.innerText = `${control.label}: ${fieldVisibility[controlId] ? 'ON' : 'OFF'}`;
        }
    }
    filterAndRenderEngine();
    saveStandaloneBusState();
}

function clearBusTimeFilters() {
    const start = document.getElementById('time-filter-start');
    const end = document.getElementById('time-filter-end');
    if (start) start.value = '';
    if (end) end.value = '';
    window.ClockTimePicker?.syncTriggers();
    filterAndRenderEngine();
    saveStandaloneBusState();
    syncHeaderActionButtons();
}

function syncSearchClearButton() {
    const searchInput = document.getElementById('app-search');
    const clearButton = document.getElementById('app-search-clear');
    if (!searchInput || !clearButton) return;
    clearButton.hidden = !searchInput.value.trim();
}

function syncStarredFilterButton() {
    const btn = document.getElementById('starred-filter-btn');
    if (!btn) return;
    if (currentLayoutMode === 'cards') {
        btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', 'false');
        btn.title = 'Show starred only';
        btn.setAttribute('aria-label', 'Show starred only');
        return;
    }
    const on = String(activeFilterState.starred || 'ALL') === 'Starred';
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'Show all routes' : 'Show starred only';
    btn.setAttribute('aria-label', on ? 'Show all routes' : 'Show starred only');
}

function toggleStarredFilterOnly() {
    if (currentLayoutMode === 'cards') {
        // No favourites yet — open List on ALL so a second ★ can later enter Starred,
        // and so sanitize-after-filter can't leave an empty Starred UI stuck as ALL.
        if (starredBusRoutes.size === 0) {
            activeFilterState.starred = 'ALL';
            setLayout('list');
            return;
        }
        activeFilterState.starred = 'Starred';
        setLayout('list');
        return;
    }
    const on = String(activeFilterState.starred || 'ALL') === 'Starred';
    if (!on && starredBusRoutes.size === 0) {
        // Already showing all; don't enter empty Starred (second click would re-enter it).
        activeFilterState.starred = 'ALL';
        syncStarredFilterButton();
        filterAndRenderEngine();
        return;
    }
    setScopeFilterValue('starred', on ? 'ALL' : 'Starred');
    syncStarredFilterButton();
}

function handleSearchInput() {
    syncSearchClearButton();
    filterAndRenderEngine();
    saveStandaloneBusState();
    syncHeaderActionButtons();
}

function clearSearchQuery() {
    const searchInput = document.getElementById('app-search');
    if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
    }
    syncSearchClearButton();
    filterAndRenderEngine();
    saveStandaloneBusState();
}

function nukeViewContainers() {
    disconnectCardsInfiniteObserver();

    if (globalBusMasonryInstance) {
        try { globalBusMasonryInstance.destroy(); } catch (e) {}
        globalBusMasonryInstance = null;
    }

    const cardsView = document.getElementById('view-cards');
    const railsView = document.getElementById('view-rails');
    const tableView = document.getElementById('view-table');
    const calendarView = document.getElementById('view-calendar');
    const postersView = document.getElementById('view-posters');
    const flipbookView = document.getElementById('view-flipbook');
    const deckView = document.getElementById('view-deck');
    const timelineView = document.getElementById('view-timeline');
    const ganttView = document.getElementById('view-gantt');
    const kanbanView = document.getElementById('view-kanban');
    const chartsView = document.getElementById('view-charts');
    const chartJsLabView = document.getElementById('view-chartjs-lab');
    const gridJsTableView = document.getElementById('view-gridjs-table');
    const advancedTableView = document.getElementById('view-advanced-table');
    const dashboardView = document.getElementById('view-dashboard');
    const mapView = document.getElementById('view-map');

    if (cardsView) {
        cardsView.innerHTML = '';
        cardsView.className = 'view-container';
        cardsView.removeAttribute('style');
    }
    if (railsView) {
        railsView.innerHTML = '';
        railsView.className = 'view-container';
        railsView.removeAttribute('style');
    }
    if (tableView) {
        tableView.innerHTML = '';
        tableView.className = 'view-container';
        tableView.removeAttribute('style');
    }
    if (calendarView) {
        calendarView.className = 'view-container';
        calendarView.removeAttribute('style');
    }
    if (postersView) {
        postersView.innerHTML = '';
        postersView.className = 'view-container';
        postersView.removeAttribute('style');
    }
    if (flipbookView) {
        flipbookView.innerHTML = '';
        flipbookView.className = 'view-container';
        flipbookView.removeAttribute('style');
    }
    if (deckView) {
        deckView.innerHTML = '';
        deckView.className = 'view-container';
        deckView.removeAttribute('style');
    }
    if (timelineView) {
        timelineView.innerHTML = '';
        timelineView.className = 'view-container';
        timelineView.removeAttribute('style');
    }
    if (ganttView) {
        ganttView.innerHTML = '';
        ganttView.className = 'view-container';
        ganttView.removeAttribute('style');
    }
    if (kanbanView) {
        kanbanView.innerHTML = '';
        kanbanView.className = 'view-container';
        kanbanView.removeAttribute('style');
    }
    if (chartsView) {
        chartsView.innerHTML = '';
        chartsView.className = 'view-container';
        chartsView.removeAttribute('style');
    }
    if (chartJsLabView) {
        chartJsLabView.innerHTML = '';
        chartJsLabView.className = 'view-container';
        chartJsLabView.removeAttribute('style');
    }
    if (gridJsTableView) {
        gridJsTableView.innerHTML = '';
        gridJsTableView.className = 'view-container';
        gridJsTableView.removeAttribute('style');
    }
    if (advancedTableView) {
        advancedTableView.innerHTML = '';
        advancedTableView.className = 'view-container';
        advancedTableView.removeAttribute('style');
    }
    if (dashboardView) {
        dashboardView.innerHTML = '';
        dashboardView.className = 'view-container';
        dashboardView.removeAttribute('style');
    }
    if (mapView) {
        mapView.className = 'view-container';
        mapView.removeAttribute('style');
    }

    if (calendarInstance) {
        calendarInstance.destroy();
        calendarInstance = null;
    }
    const calendarHost = document.getElementById('calendar-container');
    if (calendarHost) calendarHost.innerHTML = '';

    if (leafletMap) {
        leafletMap.remove();
        leafletMap = null;
    }
    busClusterGroup = null;
    mapClusterGroup = null;

    if (timelineInstance) {
        try { timelineInstance.destroy(); } catch (e) {}
        timelineInstance = null;
    }

    if (chartsInstance) {
        try { chartsInstance.dispose(); } catch (e) {}
        chartsInstance = null;
    }

    if (flipbookInstance) {
        try { flipbookInstance.destroy?.(); } catch (e) {}
        flipbookInstance = null;
    }

    if (deckInstance) {
        try { deckInstance.destroy(true, true); } catch (e) {}
        deckInstance = null;
    }

    if (ganttInstance) {
        ganttInstance = null;
    }
    const mapHost = document.getElementById('map-container');
    if (mapHost) {
        mapHost.dataset.stationsMounted = '';
        mapHost.innerHTML = '';
    }

    if (busClusterGroup) {
        busClusterGroup = null;
    }
    if (mapClusterGroup) {
        mapClusterGroup = null;
    }

    const pillsStrip = document.getElementById('inline-filter-pills');
    if (pillsStrip) {
        pillsStrip.innerHTML = '';
        pillsStrip.style.display = 'none';
    }
}

function toggleMobileDrawer(open) {
    const sidebar = document.getElementById('sidebar');
    const mask = document.getElementById('sidebar-mask');
    if (sidebar) sidebar.classList.toggle('open', open);
    if (mask) mask.classList.toggle('open', open);
}

function setLayout(mode) {
    if (mode !== 'signs') {
        document.body.classList.remove('signs-page-open');
        const signsPage = document.getElementById('view-signs');
        if (signsPage) {
            signsPage.style.display = 'none';
            signsPage.hidden = true;
        }
    }
    // Cards clears starred filter (exit “favorites mode” from List).
    if (mode === 'cards' && activeFilterState.starred && activeFilterState.starred !== 'ALL') {
        activeFilterState.starred = 'ALL';
    }
    if (mode !== 'list') listExpandedKeys.clear();
    currentLayoutMode = mode;
    document.body.classList.toggle('map-layout-mode', mode === 'map');
    document.body.classList.toggle('table-layout-mode', mode === 'table');
    document.body.classList.toggle('list-layout-mode', mode === 'list');
    if (mode === 'map') {
        document.body.classList.remove('header-condensed');
    }
    if (mode !== 'cards') {
        disconnectCardsInfiniteObserver();
    }
    document.querySelectorAll('.view-tab').forEach((el) => el.classList.remove('active'));
    const targetedTab = document.getElementById(`tab-${mode}`);
    if (targetedTab) targetedTab.classList.add('active');
    buildDynamicSlicers();
    filterAndRenderEngine();
    if (typeof syncScrollAwareHeaderState === 'function') {
        syncScrollAwareHeaderState();
    }
    syncTableColsButton();
    syncListLayoutButton();
    syncMapToggleButton();
    syncHeaderActionButtons();
    syncStarredFilterButton();
    requestAnimationFrame(() => {
        syncBusTableColumnWidths();
        syncTableScrollFadeState();
    });
    saveStandaloneBusState();
}

function setScopeFilterValue(filterId, value) {
    if (!Object.prototype.hasOwnProperty.call(activeFilterState, filterId)) return;
    activeFilterState[filterId] = value;
    buildDynamicSlicers();
    filterAndRenderEngine();
    if (document.body.classList.contains('print-preview-open')) {
        fillPrintPreviewSheet();
    }
    saveStandaloneBusState();
    if (filterId === 'starred') syncStarredFilterButton();
}

function shouldRenderInlineFilters() {
    if (activeScopeConfig?.showInlineFilters === false) return false;
    return getActiveScopeFilters().length > 0;
}

function shouldRenderSidebarFilters() {
    if (typeof activeScopeConfig?.showSidebarFilters === 'boolean') {
        return activeScopeConfig.showSidebarFilters;
    }
    return !activeScopeConfig?.hideSidebarFilters;
}

function renderInlineFilterPills() {
    const container = document.getElementById('inline-filter-pills');
    if (!container) return;

    sanitizeBusRegionFilterSelection();
    sanitizeBusDayFilterSelection();
    sanitizeBusStarredFilterSelection();
    syncStarredFilterButton();

    const filters = getActiveScopeFilters();
    if (!filters.length || !shouldRenderInlineFilters()) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
    }

    container.innerHTML = '';
    let renderedSections = 0;

    filters.forEach((filterDef) => {
        const options = getFilterOptions(filterDef, filterDef.id);
        const nonAllOptions = options.filter((option) => option !== 'ALL');
        if (filterDef.special !== 'busDay' && filterDef.special !== 'busStarred' && !nonAllOptions.length) {
            return;
        }

        if (filterDef.special === 'busStarred') {
            return; // Starred-only toggle lives next to Dest (single ★ button).
        }

        const section = document.createElement('section');
        section.className = 'inline-filter-group';

        const label = document.createElement('div');
        label.className = 'inline-filter-label';
        label.textContent = filterDef.label;
        section.appendChild(label);

        const row = document.createElement('div');
        row.className = 'inline-filter-row';

        const selected = activeFilterState[filterDef.id] || 'ALL';
        const cardsOnlyFilter = shouldSkipBusRegionDayFilters()
            && (filterDef.id === 'region' || filterDef.id === 'day');
        if (cardsOnlyFilter) {
            section.classList.add('filter-cards-only');
            label.textContent = `${filterDef.label} · Cards`;
        }

        if (filterDef.special !== 'busDay') {
            const allChip = document.createElement('button');
            allChip.className = `inline-filter-chip ${selected === 'ALL' ? 'active' : ''}`;
            allChip.textContent = 'All';
            allChip.onclick = () => setScopeFilterValue(filterDef.id, 'ALL');
            row.appendChild(allChip);
        }

        const optionList = (activeScope === 'bus_schedule' && filterDef.id === 'region')
            ? getAllBusRegionOptions()
            : options.filter((option) => option !== 'ALL');

        optionList.forEach((option) => {
            const chip = document.createElement('button');
            const available = isFilterOptionAvailable(filterDef, option);
            chip.className = `inline-filter-chip ${selected === option ? 'active' : ''}${available ? '' : ' is-disabled'}`;
            chip.textContent = option;
            chip.disabled = !available;
            if (available) {
                chip.onclick = () => setScopeFilterValue(filterDef.id, option);
            }
            row.appendChild(chip);
        });

        section.appendChild(row);
        container.appendChild(section);
        renderedSections += 1;
    });

    container.style.display = renderedSections > 0 ? '' : 'none';
    document.body.classList.toggle('filters-region-day-cards-only', shouldSkipBusRegionDayFilters());
    syncInlineFilterRowFadeState(container);
    requestAnimationFrame(() => {
        syncBusStickyOffsets();
        syncTableScrollFadeState();
    });
}

function syncInlineFilterRowFadeState(container) {
    if (!container) return;
    const applyFade = (el) => {
        const max = Math.max(0, el.scrollWidth - el.clientWidth);
        const atEnd = max <= 1 || el.scrollLeft >= (max - 1);
        const atStart = el.scrollLeft <= 1;
        el.classList.toggle('at-end', atEnd);
        el.classList.toggle('at-start', atStart);
        el.classList.toggle('is-scrollable', max > 1);
    };

    const rows = container.querySelectorAll('.inline-filter-row');
    rows.forEach((row) => {
        if (row.dataset.fadeInit !== '1') {
            row.addEventListener('scroll', () => applyFade(row), { passive: true });
            window.addEventListener('resize', () => applyFade(row));
            row.dataset.fadeInit = '1';
        }
        applyFade(row);
    });

    if (container.classList.contains('inline-filter-pills')) {
        if (container.dataset.fadeInit !== '1') {
            container.addEventListener('scroll', () => applyFade(container), { passive: true });
            window.addEventListener('resize', () => applyFade(container));
            container.dataset.fadeInit = '1';
        }
        applyFade(container);
    }
}

function syncBusTableColumnWidths() {
    if (!window.__STANDALONE_BUS__) return;
    document.querySelectorAll('.bus-grouped-table-view .bus-print-table-section').forEach((section) => {
        const headTable = section.querySelector('.bus-table-sticky-cols table');
        const bodyTable = section.querySelector('.table-responsive-wrapper table');
        if (!headTable || !bodyTable) return;

        const clearInline = (table) => {
            table.style.width = '';
            table.querySelectorAll('th, td').forEach((cell) => {
                cell.style.width = '';
                cell.style.minWidth = '';
                cell.style.maxWidth = '';
            });
        };
        clearInline(headTable);
        clearInline(bodyTable);

        const headCells = [...(headTable.querySelector('thead tr')?.children || [])];
        const bodyRows = [...bodyTable.querySelectorAll('tbody tr')];
        if (!headCells.length || !bodyRows.length) return;

        const n = headCells.length;
        const widths = new Array(n).fill(0);
        const bump = (cell, i) => {
            if (!cell || i >= n) return;
            widths[i] = Math.max(widths[i], Math.ceil(cell.getBoundingClientRect().width));
        };
        headCells.forEach((cell, i) => bump(cell, i));
        // Sample rows (all if short) so sparse first-row times don't undersize a busy later row.
        const sample = bodyRows.length <= 24
            ? bodyRows
            : bodyRows.filter((_, idx) => idx % Math.ceil(bodyRows.length / 24) === 0);
        sample.forEach((row) => {
            [...row.children].forEach((cell, i) => bump(cell, i));
        });

        const total = widths.reduce((sum, w) => sum + w, 0);
        if (total <= 0) return;

        const apply = (table) => {
            table.style.width = `${total}px`;
            table.querySelectorAll('tr').forEach((row) => {
                [...row.children].forEach((cell, i) => {
                    if (!widths[i]) return;
                    cell.style.width = `${widths[i]}px`;
                    cell.style.minWidth = `${widths[i]}px`;
                    cell.style.maxWidth = `${widths[i]}px`;
                });
            });
        };
        apply(headTable);
        apply(bodyTable);
    });
}

function syncTableScrollFadeState() {
    document.querySelectorAll('.bus-grouped-table-view .bus-print-table-section').forEach((section) => {
        const wrap = section.querySelector('.table-responsive-wrapper');
        if (!wrap) return;
        const head = section.querySelector('.bus-table-sticky-cols');
        const cueRight = section.querySelector('.bus-table-hscroll-cue[data-dir="right"]');
        const cueLeft = section.querySelector('.bus-table-hscroll-cue[data-dir="left"]');

        const max = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
        const atEnd = max <= 1 || wrap.scrollLeft >= (max - 1);
        const atStart = wrap.scrollLeft <= 1;
        const scrollable = max > 1;
        wrap.classList.toggle('at-end', atEnd);
        wrap.classList.toggle('at-start', atStart);
        wrap.classList.toggle('is-scrollable', scrollable);
        if (head) {
            head.classList.toggle('at-end', atEnd);
            head.classList.toggle('at-start', atStart);
            head.classList.toggle('is-scrollable', scrollable);
        }
        section.classList.toggle('has-more-right', scrollable && !atEnd);
        section.classList.toggle('has-more-left', scrollable && !atStart);
        if (cueRight) cueRight.hidden = !(scrollable && !atEnd);
        if (cueLeft) cueLeft.hidden = !(scrollable && !atStart);

        if (wrap.dataset.fadeInit !== '1') {
            const syncX = (from, to) => {
                if (!to || from._busXLock) return;
                if (Math.abs(from.scrollLeft - to.scrollLeft) < 1) return;
                to._busXLock = true;
                to.scrollLeft = from.scrollLeft;
                to._busXLock = false;
            };
            const nudge = (dir) => {
                const span = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
                const step = Math.max(120, Math.round(wrap.clientWidth * 0.7));
                const next = Math.max(0, Math.min(span, wrap.scrollLeft + (dir === 'left' ? -step : step)));
                wrap.scrollTo({ left: next, behavior: 'smooth' });
                if (head) head.scrollTo({ left: next, behavior: 'smooth' });
            };
            wrap.addEventListener('scroll', () => {
                syncX(wrap, head);
                syncTableScrollFadeState();
            }, { passive: true });
            head?.addEventListener('scroll', () => {
                syncX(head, wrap);
                syncTableScrollFadeState();
            }, { passive: true });
            section.querySelectorAll('.bus-table-hscroll-cue').forEach((btn) => {
                btn.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    nudge(btn.getAttribute('data-dir') === 'left' ? 'left' : 'right');
                });
            });
            if (!syncTableScrollFadeState._resizeBound) {
                window.addEventListener('resize', () => {
                    syncBusTableColumnWidths();
                    syncTableScrollFadeState();
                });
                syncTableScrollFadeState._resizeBound = true;
            }
            wrap.dataset.fadeInit = '1';
        }
    });
}

function normalizeListValue(value) {
    if (Array.isArray(value)) return value.filter((item) => item !== null && item !== undefined && String(item).trim() !== '');
    if (typeof value === 'string' && value.trim().startsWith('[')) {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            return [value];
        }
    }
    if (value === null || value === undefined || value === '') return [];
    return [value];
}

function getArtistDisplayName(contact) {
    return contact?.StageName || getDisplayName(contact);
}

async function augmentScopeData(scopeKey, dataset) {
    if (scopeKey === 'events') {
        const contacts = await fetchRawScopeData('contacts');
        const contactById = new Map(contacts.map((contact) => [String(contact.id), contact]));

        return dataset.map((eventItem) => {
            const artistIds = normalizeListValue(eventItem.artist_ids || eventItem.artistIds);
            const artistContacts = artistIds
                .map((artistId) => contactById.get(String(artistId)))
                .filter(Boolean);
            const artistNames = eventItem.artist_names && normalizeListValue(eventItem.artist_names).length
                ? normalizeListValue(eventItem.artist_names)
                : artistContacts.map((contact) => getArtistDisplayName(contact));

            return {
                ...eventItem,
                artist_ids: artistIds,
                artist_names: artistNames,
                artistsLabel: artistNames.join(', '),
                artist_contacts: artistContacts.map((contact) => ({
                    id: contact.id,
                    name: getArtistDisplayName(contact)
                }))
            };
        });
    }

    if (scopeKey === 'contacts') {
        const events = await fetchRawScopeData('events');
        const locationsRaw = await fetchRawScopeData('locations').catch(() => []);
        const locations = Array.isArray(locationsRaw) ? locationsRaw : [];
        const locationById = new Map(locations.map((location) => [String(location.id), location]));

        return dataset.map((contact) => {
            const artistKey = getArtistDisplayName(contact);
            const linkedLocation = locationById.get(String(contact.location_id)) || null;
            const linkedEvents = events
                .filter((eventItem) => {
                    const artistIds = normalizeListValue(eventItem.artist_ids || eventItem.artistIds).map(String);
                    const artistNames = normalizeListValue(eventItem.artist_names).map((name) => normalizeText(name));
                    return artistIds.includes(String(contact.id)) || artistNames.includes(normalizeText(artistKey));
                })
                .sort((left, right) => new Date(String(left.start).replace(' ', 'T')) - new Date(String(right.start).replace(' ', 'T')));

            const nextPerformance = linkedEvents.find((eventItem) => {
                const parsed = new Date(String(eventItem.start).replace(' ', 'T'));
                return !Number.isNaN(parsed.getTime()) && parsed >= new Date();
            }) || null;

            return {
                ...contact,
                location_name: linkedLocation?.name || '',
                location_type: linkedLocation?.type || '',
                performanceEvents: linkedEvents,
                performanceCount: linkedEvents.length,
                performanceSummary: linkedEvents.map((eventItem) => eventItem.title).join(', '),
                nextPerformanceTitle: nextPerformance?.title || '',
                nextPerformanceDate: nextPerformance?.start || ''
            };
        });
    }

    if (scopeKey === 'locations') {
        const contacts = await fetchRawScopeData('contacts');

        return dataset.map((location) => {
            const linkedContacts = contacts
                .filter((contact) => String(contact.location_id) === String(location.id))
                .map((contact) => ({
                    id: contact.id,
                    name: getArtistDisplayName(contact),
                    fullName: getDisplayName(contact)
                }));

            return {
                ...location,
                linkedContacts,
                linkedContactCount: linkedContacts.length,
                linkedContactNames: linkedContacts.map((contact) => contact.name).join(', ')
            };
        });
    }

    if (scopeKey === 'bus_schedule') {
        return await augmentBusScheduleWithAdditionalInfo(dataset);
    }

    return dataset;
}

const ROUTE_ADDITIONAL_INFO_URL = 'src/data/route_additional_info.json';
const ROUTE_TO_ALIASES = {
    malona: 'Malona-Massari',
    massari: 'Malona-Massari',
    ixia: 'Ixia Ialysos'
};

function routePairKey(from, to) {
    return `${String(from || '').trim().toLowerCase()}|${String(to || '').trim().toLowerCase()}`;
}

function resolveAdditionalRouteInfo(infoByKey, from, to) {
    const direct = infoByKey.get(routePairKey(from, to));
    if (direct) return direct;
    const aliasTo = ROUTE_TO_ALIASES[String(to || '').trim().toLowerCase()];
    if (aliasTo) return infoByKey.get(routePairKey(from, aliasTo)) || null;
    return null;
}

function applyRouteAdditionalInfo(row, info) {
    if (!info) return row;
    const next = { ...row };
    if (info.km != null && info.km !== '') next.km = info.km;
    // Minutes come from Lindos-anchor speed × km (ignore baked info.minutes).
    if (hasBusRouteKm(next.km)) {
        next.minutes = estimateTravelMinutesFromKm(next.km);
    }
    if (Array.isArray(info.stops)) next.routeStops = info.stops;
    if (Array.isArray(info.timesOut) && info.timesOut.length) {
        next.timesOut = info.timesOut.slice();
    }
    if (Array.isArray(info.timesBack) && info.timesBack.length) {
        next.timesBack = info.timesBack.slice();
    }
    const overridePrice = String(info.price ?? '').trim();
    if (overridePrice) next.price = overridePrice;
    const extraNotes = String(info.notes || '').trim();
    if (extraNotes) {
        const existing = String(next.comments || '').trim();
        next.comments = existing ? `${existing}\n${extraNotes}` : extraNotes;
    }
    return next;
}

async function loadRouteAdditionalInfo() {
    try {
        const response = await fetch(ROUTE_ADDITIONAL_INFO_URL, { cache: 'no-store' });
        if (!response.ok) return { routes: [] };
        const payload = await response.json();
        return payload && typeof payload === 'object' ? payload : { routes: [] };
    } catch (error) {
        console.warn('Failed to load route_additional_info.json', error);
        return { routes: [] };
    }
}

async function augmentBusScheduleWithAdditionalInfo(dataset) {
    const payload = await loadRouteAdditionalInfo();
    const routes = Array.isArray(payload.routes) ? payload.routes : [];
    const fallbackSpeed = Number(payload.speedKmh);
    routeTravelMeta.fallbackSpeedKmh = fallbackSpeed > 0 ? fallbackSpeed : 40;
    const lindosRoute = routes.find((route) => (
        String(route?.to || '').trim().toLowerCase() === 'lindos' && hasBusRouteKm(route.km)
    ));
    if (lindosRoute) routeTravelMeta.lindosKm = Number(lindosRoute.km);

    const infoByKey = new Map();
    routes.forEach((route) => {
        if (!route || !route.to) return;
        infoByKey.set(routePairKey(route.from || 'Rodos', route.to), route);
    });

    const coveredKeys = new Set();
    const enriched = dataset.map((row) => {
        const info = resolveAdditionalRouteInfo(infoByKey, row.from || 'Rodos', row.to);
        if (info) {
            coveredKeys.add(routePairKey(info.from || 'Rodos', info.to));
            const aliasKey = routePairKey(row.from || 'Rodos', row.to);
            coveredKeys.add(aliasKey);
        }
        return applyRouteAdditionalInfo(row, info);
    });

    routes.forEach((route) => {
        const key = routePairKey(route.from || 'Rodos', route.to);
        if (coveredKeys.has(key)) return;
        // Skip combined catalog title when split schedule cards already cover it
        if (String(route.to).toLowerCase() === 'malona-massari') {
            const hasSplit = dataset.some((row) => {
                const t = String(row.to || '').trim().toLowerCase();
                return t === 'malona' || t === 'massari';
            });
            if (hasSplit) return;
        }
        enriched.push(applyRouteAdditionalInfo({
            from: route.from || 'Rodos',
            to: route.to,
            price: '',
            region: route.region || 'East',
            day: route.day || 'All',
            timesOut: [],
            timesBack: [],
            comments: '',
            _emptyCatalog: true
        }, route));
    });

    return enriched;
}

function buildDynamicSlicers() {
    const container = document.getElementById('slicer-box');
    if (!container) return;

    container.innerHTML = '';
    if (!shouldRenderSidebarFilters()) return;
    if (shouldUseEventsEditorialMode() && activeScopeConfig?.showSidebarFilters !== true) return;

    const filters = getActiveScopeFilters();
    if (!filters.length) return;
    let hasRenderableFilter = false;

    filters.forEach((filterDef) => {
        const options = getFilterOptions(filterDef, filterDef.id);
        const nonAllOptions = options.filter((option) => option !== 'ALL');
        if (filterDef.special !== 'busDay' && !nonAllOptions.length) {
            return;
        }

        if (!hasRenderableFilter) {
            const title = document.createElement('div');
            title.className = 'section-label';
            title.innerText = activeScope === 'bus_schedule' ? 'Filters' : 'Filters';
            container.appendChild(title);
            hasRenderableFilter = true;
        }

        const section = document.createElement('div');
        section.className = 'slicer-section';

        const label = document.createElement('div');
        label.className = 'section-label';
        label.innerText = filterDef.label;
        section.appendChild(label);

        const wrapper = document.createElement('div');
        wrapper.className = 'slicer-flex';

        const selected = activeFilterState[filterDef.id] || 'ALL';

        if (filterDef.special !== 'busDay') {
            const allNode = document.createElement('div');
            allNode.className = `slicer-node ${selected === 'ALL' ? 'active' : ''}`;
            allNode.innerText = 'Show All';
            allNode.onclick = () => {
                activeFilterState[filterDef.id] = 'ALL';
                buildDynamicSlicers();
                filterAndRenderEngine();
                toggleMobileDrawer(true);
            };
            wrapper.appendChild(allNode);
        }

        options.forEach((option) => {
            if (option === 'ALL') return;
            const node = document.createElement('div');
            node.className = `slicer-node ${selected === option ? 'active' : ''}`;
            node.innerText = option;
            node.onclick = () => {
                activeFilterState[filterDef.id] = option;
                buildDynamicSlicers();
                filterAndRenderEngine();
                toggleMobileDrawer(true);
            };
            wrapper.appendChild(node);
        });

        section.appendChild(wrapper);
        container.appendChild(section);
    });
}

function doesRowMatchFilterSelection(row, filterDef, selected) {
    if (filterDef.special === 'busDay') {
        if (!selected || selected === 'ALL') return true;
        const rowDay = resolveFieldValue(row, filterDef.field);
        return busDayMatchesSelection(rowDay, selected);
    }

    if (filterDef.special === 'busStarred') {
        if (!selected || selected === 'ALL') return true;
        return selected === 'Starred' ? isBusRouteStarred(row) : true;
    }

    if (selected === 'ALL') return true;
    if (filterDef.type === 'date') {
        const rowDate = String(resolveFieldValue(row, filterDef.field)).split(' ')[0];
        return rowDate === selected;
    }
    if (filterDef.type === 'time') {
        return String(resolveFieldValue(row, filterDef.field)) === selected;
    }

    const rowValues = normalizeListValue(resolveFieldValue(row, filterDef.field)).map((value) => normalizeText(value));
    return rowValues.includes(normalizeText(selected));
}

function doesRowMatchActiveFilters(row, excludedFilterIds = null) {
    const excluded = excludedFilterIds == null
        ? []
        : Array.isArray(excludedFilterIds)
            ? excludedFilterIds
            : [excludedFilterIds];
    return getActiveScopeFilters().every((filterDef) => {
        if (excluded.includes(filterDef.id)) {
            return true;
        }
        const selected = activeFilterState[filterDef.id] || 'ALL';
        return doesRowMatchFilterSelection(row, filterDef, selected);
    });
}

function getAllBusRegionOptions() {
    const regions = new Set();
    activeDataset.forEach((row) => {
        const value = String(resolveFieldValue(row, ['region', 'Region']) || '').trim();
        if (value) regions.add(value);
    });
    return Array.from(regions).sort((a, b) => a.localeCompare(b));
}

function isFilterOptionAvailable(filterDef, option) {
    if (option === 'ALL') return true;
    return activeDataset.some((row) => {
        if (!doesRowMatchActiveFilters(row, filterDef.id)) return false;
        if (filterDef.special === 'busDay') {
            const rowDay = resolveFieldValue(row, filterDef.field);
            return busDayMatchesSelection(rowDay, option);
        }
        if (filterDef.special === 'busStarred') {
            return option === 'Starred' ? isBusRouteStarred(row) : true;
        }
        const values = normalizeListValue(resolveFieldValue(row, filterDef.field));
        return values.some((value) => String(value) === option);
    });
}

function shouldSkipBusRegionDayFilters() {
    if (activeScope !== 'bus_schedule') return false;
    return currentLayoutMode === 'table' || document.body.classList.contains('print-preview-open');
}

function sanitizeBusDayFilterSelection() {
    if (activeScope !== 'bus_schedule') return;
    const dayFilter = getActiveScopeFilters().find((filterDef) => filterDef.id === 'day');
    if (!dayFilter) return;
    const selected = activeFilterState.day || 'Weekdays';
    if (normalizeText(selected) === 'all') {
        activeFilterState.day = 'Weekdays';
        return;
    }
    if (!isFilterOptionAvailable(dayFilter, selected)) {
        activeFilterState.day = 'Weekdays';
    }
}

function sanitizeBusStarredFilterSelection() {
    if (activeScope !== 'bus_schedule') return;
    const starredFilter = getActiveScopeFilters().find((filterDef) => filterDef.id === 'starred');
    if (!starredFilter) return;
    const selected = activeFilterState.starred || 'ALL';
    if (selected === 'ALL') return;
    // Keep Starred while any favourites exist. Table view skips region/day for display,
    // so availability must not depend on those pills alone.
    if (starredBusRoutes.size > 0) return;
    activeFilterState.starred = 'ALL';
}

function sanitizeBusRegionFilterSelection() {
    if (activeScope !== 'bus_schedule') return;
    const regionFilter = getActiveScopeFilters().find((filterDef) => filterDef.id === 'region');
    if (!regionFilter) return;
    const selected = activeFilterState.region || 'ALL';
    if (selected === 'ALL') return;
    if (!isFilterOptionAvailable(regionFilter, selected)) {
        activeFilterState.region = 'ALL';
    }
}

function getFilterOptions(filterDef, excludedFilterId = null) {
    if (filterDef.special === 'busDay') {
        return ['Weekdays', 'Saturday', 'Sunday'];
    }
    if (filterDef.special === 'busStarred') {
        return ['ALL', 'Starred'];
    }

    const sourceRows = excludedFilterId
        ? activeDataset.filter((row) => doesRowMatchActiveFilters(row, excludedFilterId))
        : activeDataset;

    const values = new Set();
    sourceRows.forEach((row) => {
        const resolved = resolveFieldValue(row, filterDef.field);
        const valueList = normalizeListValue(resolved);
        valueList.forEach((value) => {
            if (value === '' || value === null || value === undefined) return;
            if (filterDef.type === 'date') {
                values.add(String(value).split(' ')[0]);
            } else if (filterDef.type === 'time' && typeof value === 'string') {
                values.add(value);
            } else {
                values.add(String(value));
            }
        });
    });
    return ['ALL', ...Array.from(values).sort((a, b) => a.localeCompare(b))];
}

function getRowDestination(row) {
    return String(resolveFieldValue(row, ['to', 'To']) || '').trim();
}

function getRowOrigin(row) {
    return String(resolveFieldValue(row, ['from', 'From', 'origin']) || '').trim();
}

function parseSearchTerms(raw) {
    return String(raw || '')
        .split(',')
        .map((term) => term.trim().toLowerCase())
        .filter(Boolean);
}

function rowMatchesSearchTerms(row, terms) {
    if (!terms.length) return true;
    const haystack = (activeScopeConfig?.searchFields || [])
        .map((field) => String(resolveFieldValue(row, field) || ''))
        .join(' ')
        .toLowerCase();
    return terms.some((term) => haystack.includes(term));
}

function rowHasAnyBusTimes(row) {
    const out = normalizeTimeList(resolveFieldValue(row, ['timesOut', 'outbound', 'times']));
    const back = normalizeTimeList(resolveFieldValue(row, ['timesBack', 'inbound', 'returns']));
    return out.length > 0 || back.length > 0;
}

function rowMatchesBusTimeWindow(row) {
    if (activeScope !== 'bus_schedule') return true;
    const timeStart = document.getElementById('time-filter-start')?.value || '';
    const timeEnd = document.getElementById('time-filter-end')?.value || '';
    if (!timeStart && !timeEnd) return true;
    const timesOutbound = normalizeTimeList(resolveFieldValue(row, ['timesOut', 'outbound', 'times']));
    const timesInbound = normalizeTimeList(resolveFieldValue(row, ['timesBack', 'inbound', 'returns']));
    const all = timesOutbound.concat(timesInbound);
    if (!all.length) {
        return !fieldVisibility['btn-hide-empty-dest'];
    }
    return all.some((time) => isTimeInWindow(time, timeStart, timeEnd));
}

function matchesRowFilters(row, { includeSearch = true, includeDestinations = true, skipDay = false, skipRegion = false, skipStarred = false } = {}) {
    const excludedFilters = [];
    if (skipDay) excludedFilters.push('day');
    if (skipRegion) excludedFilters.push('region');
    if (skipStarred) excludedFilters.push('starred');
    if (!doesRowMatchActiveFilters(row, excludedFilters.length ? excludedFilters : null)) return false;

    if (activeScopeConfig?.headerControls?.length) {
        const startControl = activeScopeConfig.headerControls.find((c) => c.operator === 'gte');
        const endControl = activeScopeConfig.headerControls.find((c) => c.operator === 'lte');
        const startMin = startControl ? document.getElementById(startControl.id)?.value || '' : '';
        const endMax = endControl ? document.getElementById(endControl.id)?.value || '' : '';

        if (startMin || endMax) {
            const rowDate = String(resolveFieldValue(row, startControl?.field || 'start')).split(' ')[0];
            if (startMin && rowDate && rowDate < startMin) return false;
            if (endMax && rowDate && rowDate > endMax) return false;
        }
    }

    if (!rowMatchesBusTimeWindow(row)) return false;

    if (fieldVisibility['btn-hide-sparse-west'] && isSparseWestRoute(row)) return false;

    if (activeScope === 'bus_schedule' && fieldVisibility['btn-hide-empty-dest'] && !rowHasAnyBusTimes(row)) {
        return false;
    }

    if (includeDestinations && selectedDestinations.size > 0) {
        if (!selectedDestinations.has(getRowDestination(row))) return false;
    }

    if (getRowOrigin(row) !== selectedOrigin) return false;

    if (includeSearch) {
        const terms = parseSearchTerms(document.getElementById('app-search')?.value);
        if (!rowMatchesSearchTerms(row, terms)) return false;
    }

    return true;
}

function getRecordsForDestinationPicker() {
    if (activeDataLoadError) return [];
    return activeDataset.filter((row) => matchesRowFilters(row, { includeSearch: false, includeDestinations: false }));
}

function getAvailableOrigins() {
    const names = new Set();
    if (activeDataLoadError) return [];
    activeDataset.forEach((row) => {
        const origin = getRowOrigin(row);
        if (origin) names.add(origin);
    });
    return Array.from(names).sort((a, b) => {
        if (a === 'Rodos') return -1;
        if (b === 'Rodos') return 1;
        return a.localeCompare(b);
    });
}

function pruneSelectedOrigin() {
    const origins = getAvailableOrigins();
    if (!origins.length) {
        selectedOrigin = selectedOrigin || 'Rodos';
        return;
    }
    if (!origins.includes(selectedOrigin)) {
        selectedOrigin = origins.includes('Rodos') ? 'Rodos' : origins[0];
    }
}

function syncOriginPickerButton() {
    const btn = document.getElementById('from-picker-btn');
    if (!btn) return;
    pruneSelectedOrigin();
    btn.textContent = `From · ${selectedOrigin}`;
    btn.classList.add('has-selection');
    btn.setAttribute('aria-expanded', originPickerOpen ? 'true' : 'false');
}

function renderOriginPickerPanel() {
    const panel = document.getElementById('from-picker-panel');
    if (!panel) return;

    pruneSelectedOrigin();
    const origins = getAvailableOrigins();
    if (!origins.length) {
        panel.innerHTML = '<div class="dest-picker-empty">No departure stops in data.</div>';
        return;
    }

    const items = origins.map((origin, index) => {
        const checked = selectedOrigin === origin;
        const id = `from-opt-${index}`;
        return `<label class="dest-picker-item" for="${id}">
            <input type="radio" name="from-origin" id="${id}" value="${escapeHtml(origin)}"${checked ? ' checked' : ''}/>
            <span>${escapeHtml(origin)}</span>
        </label>`;
    }).join('');

    panel.innerHTML = `
        <div class="dest-picker-head">
            <span class="dest-picker-title">${escapeHtml(String(origins.length))} from</span>
            <div class="dest-picker-actions">
                <button type="button" class="dest-picker-ok from-picker-ok">OK</button>
            </div>
        </div>
        <div class="dest-picker-list">${items}</div>`;

    panel.querySelector('.from-picker-ok')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setOriginPickerOpen(false);
    });

    panel.querySelectorAll('input[type="radio"]').forEach((input) => {
        // Avoid browser scrolling the page to the focused radio in the dropdown.
        input.addEventListener('mousedown', (event) => event.preventDefault());
        input.addEventListener('change', () => {
            if (!input.checked) return;
            selectedOrigin = input.value;
            syncOriginPickerButton();
            filterAndRenderEngine();
            saveStandaloneBusState();
        });
    });
}

function setOriginPickerOpen(open) {
    originPickerOpen = open;
    const panel = document.getElementById('from-picker-panel');
    const btn = document.getElementById('from-picker-btn');
    if (!panel || !btn) return;

    if (open) {
        setDestinationPickerOpen(false);
        renderOriginPickerPanel();
        panel.hidden = false;
    } else {
        panel.hidden = true;
    }
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function wireOriginPicker() {
    if (!window.__STANDALONE_BUS__) return;
    const btn = document.getElementById('from-picker-btn');
    const panel = document.getElementById('from-picker-panel');
    if (!btn || !panel || btn.dataset.wired === '1') return;

    btn.dataset.wired = '1';
    syncOriginPickerButton();

    btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setOriginPickerOpen(panel.hidden);
    });

    document.addEventListener('click', (event) => {
        if (!originPickerOpen) return;
        if (event.target.closest('.from-picker-wrap')) return;
        setOriginPickerOpen(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && originPickerOpen) {
            setOriginPickerOpen(false);
        }
    });
}

function syncOriginPickerUI() {
    if (!window.__STANDALONE_BUS__) return;
    syncOriginPickerButton();
    if (originPickerOpen) {
        renderOriginPickerPanel();
    }
}

function getAvailableDestinations() {
    const names = new Set();
    getRecordsForDestinationPicker().forEach((row) => {
        const dest = getRowDestination(row);
        if (dest) names.add(dest);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
}

function pruneSelectedDestinations() {
    if (!selectedDestinations.size) return;
    const available = new Set(getAvailableDestinations());
    selectedDestinations.forEach((dest) => {
        if (!available.has(dest)) selectedDestinations.delete(dest);
    });
}

function syncDestinationPickerButton() {
    const btn = document.getElementById('dest-picker-btn');
    if (!btn) return;
    const count = selectedDestinations.size;
    btn.textContent = count ? `Dest (${count})` : 'Dest';
    btn.classList.toggle('has-selection', count > 0);
    btn.setAttribute('aria-expanded', destinationPickerOpen ? 'true' : 'false');
}

function renderDestinationPickerPanel() {
    const panel = document.getElementById('dest-picker-panel');
    if (!panel) return;

    pruneSelectedDestinations();
    const destinations = getAvailableDestinations();
    const selectedCount = selectedDestinations.size;

    if (!destinations.length) {
        panel.innerHTML = '<div class="dest-picker-empty">No destinations match current filters.</div>';
        return;
    }

    const items = destinations.map((dest, index) => {
        const checked = selectedDestinations.has(dest);
        const id = `dest-opt-${index}`;
        return `<label class="dest-picker-item" for="${id}">
            <input type="checkbox" id="${id}" value="${escapeHtml(dest)}"${checked ? ' checked' : ''}/>
            <span>${escapeHtml(dest)}</span>
        </label>`;
    }).join('');

    panel.innerHTML = `
        <div class="dest-picker-head">
            <span class="dest-picker-title">${escapeHtml(String(destinations.length))} stops</span>
            <div class="dest-picker-actions">
                <button type="button" class="dest-picker-ok">OK</button>
                <button type="button" class="dest-picker-clear"${selectedCount ? '' : ' disabled'}>Clear</button>
            </div>
        </div>
        <div class="dest-picker-list">${items}</div>`;

    panel.querySelector('.dest-picker-ok')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setDestinationPickerOpen(false);
    });

    panel.querySelector('.dest-picker-clear')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        selectedDestinations.clear();
        syncDestinationPickerButton();
        renderDestinationPickerPanel();
        filterAndRenderEngine();
        saveStandaloneBusState();
    });

    panel.querySelectorAll('input[type="checkbox"]').forEach((input) => {
        input.addEventListener('change', () => {
            const dest = input.value;
            if (input.checked) selectedDestinations.add(dest);
            else selectedDestinations.delete(dest);
            syncDestinationPickerButton();
            const clearBtn = panel.querySelector('.dest-picker-clear');
            if (clearBtn) clearBtn.disabled = selectedDestinations.size === 0;
            filterAndRenderEngine();
            saveStandaloneBusState();
        });
    });
}

function setDestinationPickerOpen(open) {
    destinationPickerOpen = open;
    const panel = document.getElementById('dest-picker-panel');
    const btn = document.getElementById('dest-picker-btn');
    if (!panel || !btn) return;

    if (open) {
        setOriginPickerOpen(false);
        renderDestinationPickerPanel();
        panel.hidden = false;
    } else {
        panel.hidden = true;
    }
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function wireDestinationPicker() {
    if (!window.__STANDALONE_BUS__) return;
    const btn = document.getElementById('dest-picker-btn');
    const panel = document.getElementById('dest-picker-panel');
    if (!btn || !panel || btn.dataset.wired === '1') return;

    btn.dataset.wired = '1';
    syncDestinationPickerButton();

    btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setDestinationPickerOpen(panel.hidden);
    });

    document.addEventListener('click', (event) => {
        if (!destinationPickerOpen) return;
        if (event.target.closest('.dest-picker-wrap')) return;
        setDestinationPickerOpen(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && destinationPickerOpen) {
            setDestinationPickerOpen(false);
        }
    });
}

function syncDestinationPickerUI() {
    if (!window.__STANDALONE_BUS__) return;
    syncDestinationPickerButton();
    if (destinationPickerOpen) {
        renderDestinationPickerPanel();
    }
    syncOriginPickerUI();
}

function getFilteredRecords() {
    if (activeDataLoadError) return [];
    const rows = activeDataset.filter((row) => matchesRowFilters(row));
    if (activeScope === 'bus_schedule') return sortBusScheduleRows(rows);
    return rows;
}

function getBusCardsBaseRecords() {
    if (activeDataLoadError) return [];
    const rows = activeDataset.filter((row) => matchesRowFilters(row, { skipStarred: true }));
    return sortBusScheduleRows(rows);
}

function buildBusListScheduleHtml(row) {
    const outTimes = normalizeTimeList(row.timesOut || row.outbound || row.times || []);
    const backTimes = normalizeTimeList(row.timesBack || row.inbound || row.returns || []);
    const timeMarks = getTimeMarksForBusRow(row);
    const widthHint = getScheduleDirsLayout() === 'side' ? 320 : 640;
    const outPills = outTimes.length
        ? renderSchedulePillsHtml(outTimes, { marks: timeMarks.out, widthHint })
        : '';
    const backPills = backTimes.length
        ? renderSchedulePillsHtml(backTimes, { inbound: true, marks: timeMarks.back, widthHint })
        : '';
    const metaFooter = buildBusRouteMetaFooterHtml(row);
    const commentsHtml = buildBusNotesWithSourceHtml(row);
    if (!outTimes.length && !backTimes.length && !metaFooter && !commentsHtml) {
        return '<div class="bus-empty-hint">No times in current schedule</div>';
    }
    const dir = busDirectionLabels(row);
    const dirsHtml = (outTimes.length || backTimes.length) ? `
        <div class="bus-schedule-dirs">
            ${outTimes.length ? `
            <div class="bus-schedule-block">
                <div class="schedule-direction dir-out">${escapeHtml(dir.out)}</div>
                ${outPills}
            </div>` : ''}
            ${backTimes.length ? `
            <div class="bus-schedule-block inbound">
                <div class="schedule-direction dir-in">${escapeHtml(dir.back)}</div>
                ${backPills}
            </div>` : ''}
        </div>` : '';
    return `
        ${dirsHtml}
        ${busMarksLegendHtml(row)}
        ${metaFooter}
        ${commentsHtml}`;
}

function buildBusListRow(row) {
    const starKey = getBusRouteStarKey(row);
    const regionKey = String(row.region || '').trim().toLowerCase().replace(/\s+/g, '-');
    const routeTitle = String(row.to || '').trim() || 'Route';
    const splitFaliraki = routeTitle.toLowerCase() === 'kalithea-faliraki';
    const dayLabel = formatBusDayLabel(row.day, row.region);
    const priceHtml = formatBusPriceTagHtml(row.price);
    const expanded = listExpandedKeys.has(starKey);

    const el = document.createElement('div');
    el.className = [
        'bus-list-row',
        regionKey ? `region-${regionKey}` : '',
        splitFaliraki ? 'region-split-faliraki' : '',
        expanded ? 'is-expanded' : '',
        isBusRouteStarred(starKey) ? 'is-starred' : ''
    ].filter(Boolean).join(' ');
    el.dataset.starKey = starKey;
    el.innerHTML = `
        <button type="button" class="bus-list-row-head" aria-expanded="${expanded ? 'true' : 'false'}">
            <div class="bus-list-row-main">
                <span class="bus-list-row-title">${escapeHtml(routeTitle)}</span>
                <span class="bus-list-row-day">${escapeHtml(dayLabel)}</span>
            </div>
            <div class="bus-list-row-meta">
                ${priceHtml}
                <span class="bus-list-row-chevron" aria-hidden="true"></span>
            </div>
        </button>
        <div class="bus-list-row-star">
            ${renderBusFavButtonHtml(row, { floating: false })}
        </div>
        <div class="bus-list-row-body"${expanded ? '' : ' hidden'}>
            ${buildBusListScheduleHtml(row)}
        </div>`;

    const head = el.querySelector('.bus-list-row-head');
    const body = el.querySelector('.bus-list-row-body');
    head?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const open = !el.classList.contains('is-expanded');
        el.classList.toggle('is-expanded', open);
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (body) body.hidden = !open;
        if (open) listExpandedKeys.add(starKey);
        else listExpandedKeys.delete(starKey);
        if (open) {
            requestAnimationFrame(() => {
                observeTimePillsResizeTargets(el);
                syncTimePillsColumnCounts(el);
                el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            });
        }
    });
    el.querySelector('.bus-fav-btn')?.addEventListener('click', (event) => {
        toggleBusRouteStar(event.currentTarget.getAttribute('data-star-key'), event);
    });
    return el;
}

function getListCityPlacement() {
    if (
        listCityPlacement === 'above-roda'
        || listCityPlacement === 'above'
        || listCityPlacement === 'below'
    ) {
        return listCityPlacement;
    }
    return 'under-roda';
}

function shouldSplitListColumns() {
    return !!listSplitColumns;
}

function partitionBusListRowsByRegion(rows) {
    const east = [];
    const west = [];
    const city = [];
    (rows || []).forEach((row) => {
        const region = normalizeText(row?.region);
        if (region === 'east') east.push(row);
        else if (region === 'west') west.push(row);
        else city.push(row);
    });
    return { east, west, city };
}

function appendBusListRows(container, rows) {
    if (!container) return;
    const fragment = document.createDocumentFragment();
    (rows || []).forEach((row) => fragment.appendChild(buildBusListRow(row)));
    container.appendChild(fragment);
}

function buildBusListColumnEl(title, rows, bandClass, emptyMessage) {
    const col = document.createElement('div');
    col.className = ['bus-list-col', bandClass || ''].filter(Boolean).join(' ');
    const titleHtml = title
        ? `<h3 class="bus-list-col-title">${escapeHtml(title)}</h3>`
        : '';
    col.innerHTML = `${titleHtml}<div class="bus-list-col-rows"></div>`;
    const rowsEl = col.querySelector('.bus-list-col-rows');
    if (!(rows || []).length) {
        if (rowsEl) {
            rowsEl.innerHTML = `<p class="bus-list-empty">${escapeHtml(emptyMessage || 'No routes')}</p>`;
        }
    } else {
        appendBusListRows(rowsEl, rows);
    }
    return col;
}

function buildBusListCityBandEl(rows, emptyMessage) {
    const band = document.createElement('div');
    band.className = 'bus-list-city-band';
    band.innerHTML = `
        <h3 class="bus-list-col-title">City</h3>
        <div class="bus-list-col-rows bus-list-city-rows"></div>`;
    const rowsEl = band.querySelector('.bus-list-col-rows');
    if (!(rows || []).length) {
        if (rowsEl) {
            rowsEl.innerHTML = `<p class="bus-list-empty">${escapeHtml(emptyMessage || 'No routes')}</p>`;
        }
    } else {
        appendBusListRows(rowsEl, rows);
    }
    return band;
}

function setAllListRowsExpanded(root, open) {
    if (!root) return;
    root.querySelectorAll('.bus-list-row').forEach((el) => {
        const key = el.dataset.starKey;
        const head = el.querySelector('.bus-list-row-head');
        const body = el.querySelector('.bus-list-row-body');
        el.classList.toggle('is-expanded', open);
        if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (body) body.hidden = !open;
        if (key) {
            if (open) listExpandedKeys.add(key);
            else listExpandedKeys.delete(key);
        }
    });
    if (open) scheduleTimePillsColumnSync();
}

function renderListView(dataset) {
    const root = document.getElementById('view-list');
    if (!root) return;

    for (const key of Array.from(listExpandedKeys)) {
        if (!starredBusRoutes.has(key) && String(activeFilterState.starred || 'ALL') === 'Starred') {
            listExpandedKeys.delete(key);
        }
    }

    const rows = Array.isArray(dataset) ? dataset : getFilteredRecords();
    const starredOnly = String(activeFilterState.starred || 'ALL') === 'Starred';
    const showClearAll = starredOnly && starredBusRoutes.size > 0;
    const split = shouldSplitListColumns();
    const emptyMsg = starredOnly
        ? 'No starred routes yet — tap ★ on a card'
        : 'No routes match the current filters';

    root.className = `view-container bus-list-view${split ? ' is-split-cols' : ''}`;
    root.innerHTML = `
        <div class="bus-list-inner${split ? ' is-split' : ''}">
            <div class="bus-list-toolbar">
                <p class="bus-list-toolbar-label">${starredOnly ? 'Starred' : 'List'}</p>
                <div class="bus-list-toolbar-actions">
                    <button type="button" id="list-expand-all" class="bus-list-tool-btn">Expand all</button>
                    <button type="button" id="list-collapse-all" class="bus-list-tool-btn">Collapse all</button>
                    <button type="button" id="favorites-clear-all" class="favorites-clear-all"${showClearAll ? '' : ' hidden'}>Clear all</button>
                </div>
            </div>
            <div id="bus-list-body" class="bus-list-body"></div>
        </div>`;

    const bodyEl = root.querySelector('#bus-list-body');
    if (!bodyEl) return;

    if (!split) {
        bodyEl.className = 'bus-list-body bus-list-rows';
        if (!rows.length) {
            bodyEl.innerHTML = `<p class="bus-list-empty">${escapeHtml(emptyMsg)}</p>`;
        } else {
            appendBusListRows(bodyEl, rows);
        }
    } else {
        const { east, west, city } = partitionBusListRowsByRegion(rows);
        const cityPlace = getListCityPlacement();
        bodyEl.className = 'bus-list-body bus-list-split-body';

        if (!rows.length) {
            bodyEl.innerHTML = `<p class="bus-list-empty">${escapeHtml(emptyMsg)}</p>`;
        } else {
            if (cityPlace === 'above' && city.length) {
                bodyEl.appendChild(buildBusListCityBandEl(city));
            }

            const splitRow = document.createElement('div');
            splitRow.className = 'bus-list-split';
            splitRow.appendChild(buildBusListColumnEl('KTEL', east, 'band-east'));

            const westCol = buildBusListColumnEl('RODA', west, 'band-west');
            if (city.length && (cityPlace === 'above-roda' || cityPlace === 'under-roda')) {
                const cityWrap = document.createElement('div');
                cityWrap.className = cityPlace === 'above-roda'
                    ? 'bus-list-city-above'
                    : 'bus-list-city-under';
                cityWrap.appendChild(buildBusListCityBandEl(city));
                if (cityPlace === 'above-roda') {
                    westCol.insertBefore(cityWrap, westCol.firstChild);
                } else {
                    westCol.appendChild(cityWrap);
                }
            }
            splitRow.appendChild(westCol);
            bodyEl.appendChild(splitRow);

            if (cityPlace === 'below' && city.length) {
                bodyEl.appendChild(buildBusListCityBandEl(city));
            }
        }
    }

    root.querySelector('#favorites-clear-all')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        clearStarredBusRoutes();
    });
    root.querySelector('#list-expand-all')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setAllListRowsExpanded(root, true);
    });
    root.querySelector('#list-collapse-all')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setAllListRowsExpanded(root, false);
    });
    wireBusDragScrollSurfaces();
}

function buildBusScheduleCardElement(row, { forDrawer = false } = {}) {
    const tStart = forDrawer ? '' : (document.getElementById('time-filter-start')?.value || '');
    const tEnd = forDrawer ? '' : (document.getElementById('time-filter-end')?.value || '');
    let finalOutTimes = normalizeTimeList(row.timesOut || row.outbound || row.times || []);
    let finalBackTimes = normalizeTimeList(row.timesBack || row.inbound || row.returns || []);

    if (!forDrawer) {
        finalOutTimes = finalOutTimes.filter((time) => isTimeInWindow(time, tStart, tEnd));
        finalBackTimes = finalBackTimes.filter((time) => isTimeInWindow(time, tStart, tEnd));
        if (fieldVisibility['btn-rem']) {
            finalOutTimes = finalOutTimes.filter((time) => !isTimePassed(time));
            finalBackTimes = finalBackTimes.filter((time) => !isTimePassed(time));
        }
    }
    const isEmptyCard = !finalOutTimes.length && !finalBackTimes.length;
    if (!forDrawer && isEmptyCard && fieldVisibility['btn-hide-empty-dest']) return null;

    const card = document.createElement('div');
    const starKey = getBusRouteStarKey(row);
    const regionKey = String(row.region || '').trim().toLowerCase().replace(/\s+/g, '-');
    const routeTitle = String(row.to || '').trim();
    const splitFaliraki = routeTitle.toLowerCase() === 'kalithea-faliraki';
    card.className = [
        'profile-card',
        forDrawer ? 'is-favorites-drawer-card' : '',
        regionKey ? `region-${regionKey}` : '',
        splitFaliraki ? 'region-split-faliraki' : '',
        isBusRouteStarred(starKey) ? 'is-starred' : '',
        isEmptyCard ? 'is-empty-route' : ''
    ].filter(Boolean).join(' ');
    card.dataset.starKey = starKey;
    const timeMarks = getTimeMarksForBusRow(row);
    const widthHint = getScheduleDirsLayout() === 'side' ? 160 : 280;
    const outPills = finalOutTimes.length
        ? renderSchedulePillsHtml(finalOutTimes, { marks: timeMarks.out, widthHint })
        : '';
    const backPills = finalBackTimes.length
        ? renderSchedulePillsHtml(finalBackTimes, { inbound: true, marks: timeMarks.back, widthHint })
        : '';
    const metaFooter = buildBusRouteMetaFooterHtml(row);
    const emptyHint = isEmptyCard ? '<div class="bus-empty-hint">No times in current schedule</div>' : '';
    const dir = busDirectionLabels(row);
    card.innerHTML = `
        ${renderBusFavButtonHtml(row, { floating: true })}
        <div style="width:100%;">
            <div class="bus-header">
                <div>
                    <div class="bus-route-title">${escapeHtml(row.to || '')}</div>
                    <div class="bus-badge-row">
                        <span>${escapeHtml(formatBusDayLabel(row.day, row.region))}</span>
                    </div>
                </div>
                ${formatBusPriceTagHtml(row.price)}
            </div>
            ${emptyHint}
            ${(finalOutTimes.length || finalBackTimes.length) ? `
            <div class="bus-schedule-dirs">
                ${finalOutTimes.length ? `
                <div class="bus-schedule-block">
                    <div class="schedule-direction dir-out">${escapeHtml(dir.out)}</div>
                    ${outPills}
                </div>` : ''}
                ${finalBackTimes.length ? `
                <div class="bus-schedule-block inbound">
                    <div class="schedule-direction dir-in">${escapeHtml(dir.back)}</div>
                    ${backPills}
                </div>` : ''}
            </div>` : ''}
            ${busMarksLegendHtml(row)}
            ${metaFooter}
            ${buildBusNotesWithSourceHtml(row)}
        </div>`;
    card.querySelector('.bus-fav-btn')?.addEventListener('click', (event) => {
        toggleBusRouteStar(event.currentTarget.getAttribute('data-star-key'), event);
    });
    return card;
}

function getBusScheduleTableRecords() {
    if (activeDataLoadError) return [];
    const skipRegionDay = shouldSkipBusRegionDayFilters();
    const rows = activeDataset.filter((row) => matchesRowFilters(row, {
        skipDay: skipRegionDay,
        skipRegion: skipRegionDay
    }));
    const visible = fieldVisibility['btn-rem']
        ? rows.filter((row) => rowHasVisibleBusTimes(row))
        : rows;
    return sortBusScheduleRows(visible);
}

function getBusRegionSortKey(region) {
    const value = normalizeText(region);
    if (value === 'east') return 0;
    if (value === 'west') return 1;
    return 2;
}

function getBusDayBand(row) {
    const day = normalizeText(resolveFieldValue(row, ['day', 'Day']));
    if (day === 'saturday') return 'saturday';
    if (day === 'sunday') return 'sunday';
    return 'weekdays';
}

function getBusDayBandSortKey(band) {
    if (band === 'weekdays') return 0;
    if (band === 'saturday') return 1;
    if (band === 'sunday') return 2;
    return 3;
}

function getBusRegionSectionLabel(region) {
    const value = normalizeText(region);
    if (value === 'east') return 'East';
    if (value === 'west') return 'West';
    return String(region || 'Other').trim() || 'Other';
}

function getBusDayBandSectionLabel(region, band) {
    if (band === 'weekdays') {
        return normalizeText(region) === 'west' ? 'Mon–Fri' : 'Every day';
    }
    if (band === 'saturday') return 'Saturday';
    return 'Sunday';
}

function sortBusScheduleRowsWithinBand(list) {
    return list.slice().sort((a, b) => String(a.to || '').localeCompare(String(b.to || '')));
}

function sortBusScheduleRows(list) {
    return list.slice().sort((a, b) => {
        const byRegion = getBusRegionSortKey(a.region) - getBusRegionSortKey(b.region);
        if (byRegion !== 0) return byRegion;
        const byDay = getBusDayBandSortKey(getBusDayBand(a)) - getBusDayBandSortKey(getBusDayBand(b));
        if (byDay !== 0) return byDay;
        return String(a.to || '').localeCompare(String(b.to || ''));
    });
}

function busDayContributesToBand(rowDay, band) {
    const day = normalizeText(rowDay);
    if (!day || day === 'all') return true;
    if (band === 'weekdays') {
        return day !== 'saturday' && day !== 'sunday' && day !== 'saturday-sunday';
    }
    if (band === 'saturday') {
        return day === 'saturday' || day === 'mon-sat' || day === 'saturday-sunday';
    }
    if (band === 'sunday') {
        return day === 'sunday' || day === 'saturday-sunday';
    }
    return false;
}

function inferTimeMarkFromBands(inWeekdays, inSaturday, inSunday) {
    if (inWeekdays && inSaturday && inSunday) return '';
    if (inWeekdays && inSaturday && !inSunday) return 'nosunday';
    if (inWeekdays && !inSaturday && !inSunday) return 'weekdays';
    if (inWeekdays && inSunday && !inSaturday) return 'nosaturday';
    if (!inWeekdays && inSaturday && inSunday) return ''; // rare weekend-only — no mark
    if (!inWeekdays && inSaturday && !inSunday) return '';
    if (!inWeekdays && !inSaturday && inSunday) return '';
    return '';
}

function mergeEastDestinationRowsForTable(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (list.length <= 1) {
        return list.map((row) => ({ ...row }));
    }

    const weekdayTimes = { out: new Set(), back: new Set() };
    const saturdayTimes = { out: new Set(), back: new Set() };
    const sundayTimes = { out: new Set(), back: new Set() };

    const addTimes = (bucket, row, band = '') => {
        // A time marked "not on Saturday" in a Mon-Sat sheet must not count for the Saturday band.
        const skip = (marks, t) => band === 'saturday' && marks && marks[t] === 'nosaturday';
        normalizeTimeList(row.timesOut || row.outbound || row.times || []).forEach((t) => { if (!skip(row.timesOutMarks, t)) bucket.out.add(t); });
        normalizeTimeList(row.timesBack || row.inbound || row.returns || []).forEach((t) => { if (!skip(row.timesBackMarks, t)) bucket.back.add(t); });
    };

    list.forEach((row) => {
        const day = normalizeText(row.day);
        if (!day || day === 'all') {
            addTimes(weekdayTimes, row);
            addTimes(saturdayTimes, row);
            addTimes(sundayTimes, row);
            return;
        }
        if (busDayContributesToBand(day, 'weekdays')) addTimes(weekdayTimes, row);
        if (busDayContributesToBand(day, 'saturday')) addTimes(saturdayTimes, row, 'saturday');
        if (busDayContributesToBand(day, 'sunday')) addTimes(sundayTimes, row);
    });

    const allOut = new Set([...weekdayTimes.out, ...saturdayTimes.out, ...sundayTimes.out]);
    const allBack = new Set([...weekdayTimes.back, ...saturdayTimes.back, ...sundayTimes.back]);

    const buildMarks = (allSet, wd, sat, sun) => {
        const marks = {};
        allSet.forEach((time) => {
            const mark = inferTimeMarkFromBands(wd.has(time), sat.has(time), sun.has(time));
            if (mark) marks[time] = mark;
        });
        return marks;
    };

    const timesOut = Array.from(allOut).sort();
    const timesBack = Array.from(allBack).sort();
    const timesOutMarks = buildMarks(allOut, weekdayTimes.out, saturdayTimes.out, sundayTimes.out);
    const timesBackMarks = buildMarks(allBack, weekdayTimes.back, saturdayTimes.back, sundayTimes.back);

    const preferred = list.find((row) => {
        const day = normalizeText(row.day);
        return !day || day === 'all' || day === 'weekdays' || day === 'mon-sat' || day === 'mon-fri';
    }) || list[0];

    const commentParts = [];
    list.forEach((row) => {
        const c = formatBusDisplayComments(row.comments);
        if (c && !commentParts.includes(c)) commentParts.push(c);
    });
    if (Object.values(timesOutMarks).includes('nosunday') || Object.values(timesBackMarks).includes('nosunday')) {
        if (!commentParts.some((c) => c.includes('not on Sunday'))) commentParts.push(timeMarkTitle('nosunday'));
    }
    if (Object.values(timesOutMarks).includes('weekdays') || Object.values(timesBackMarks).includes('weekdays')) {
        if (!commentParts.some((c) => c.includes('Mon-Fri') || c.includes('Mon–Fri'))) commentParts.push('** Mon–Fri only');
    }
    if (Object.values(timesOutMarks).includes('nosaturday') || Object.values(timesBackMarks).includes('nosaturday')) {
        if (!commentParts.some((c) => /not on Saturday|except Saturday/i.test(c))) commentParts.push(timeMarkTitle('nosaturday'));
    }
    const sourceUrl = list.map((row) => String(row.sourceUrl || '').trim()).find((u) => /^https?:\/\//i.test(u)) || preferred.sourceUrl || '';

    return [{
        ...preferred,
        day: 'All',
        timesOut,
        timesBack,
        timesOutMarks,
        timesBackMarks,
        comments: commentParts.join('; '),
        sourceUrl,
        _eastCombined: true
    }];
}

function collapseEastRowsForTable(rows) {
    const groups = new Map();
    (rows || []).forEach((row) => {
        const key = String(row.to || '').trim().toLowerCase() || `row-${groups.size}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    const merged = [];
    groups.forEach((group) => {
        merged.push(...mergeEastDestinationRowsForTable(group));
    });
    return sortBusScheduleRowsWithinBand(merged);
}

function assertEastTableCollapseSelfCheck() {
    const sample = [
        {
            to: 'Psinthos', region: 'East', day: 'Weekdays', price: '2.80',
            timesOut: ['14:20'], timesBack: ['07:15', '15:00'], comments: '** Mon-Fri only'
        },
        {
            to: 'Psinthos', region: 'East', day: 'Saturday', price: '2.80',
            timesOut: ['14:20'], timesBack: ['15:00'], comments: '** Mon-Fri only'
        },
        {
            to: 'Psinthos', region: 'East', day: 'Sunday', price: '2.80',
            timesOut: ['14:20'], timesBack: ['15:00'], comments: '** Mon-Fri only'
        }
    ];
    const merged = mergeEastDestinationRowsForTable(sample);
    console.assert(merged.length === 1, 'east collapse one row');
    console.assert(merged[0].timesBackMarks?.['07:15'] === 'weekdays', '07:15 marked weekdays-only');
    console.assert(!merged[0].timesBackMarks?.['15:00'], '15:00 unmarked');
}
assertEastTableCollapseSelfCheck();

function getBusScheduleTableSections(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const sections = [];
    const regionKeys = ['east', 'west'];
    const dayBands = ['weekdays', 'saturday', 'sunday'];
    const eastCombined = getEastTableDayBands() === 'combined';

    regionKeys.forEach((regionKey) => {
        const regionRows = list.filter((row) => normalizeText(row.region) === regionKey);
        if (regionKey === 'east' && eastCombined) {
            if (!regionRows.length) return;
            sections.push({
                title: `${getBusRegionSectionLabel(regionKey)} · ${getBusDayBandSectionLabel(regionKey, 'weekdays')}`,
                bandClass: 'east',
                regionKey: 'east',
                legend: busMarksLegendText(collapseEastRowsForTable(regionRows)) || ' ',
                rows: collapseEastRowsForTable(regionRows)
            });
            return;
        }
        dayBands.forEach((band) => {
            const bandRows = sortBusScheduleRowsWithinBand(regionRows.filter((row) => getBusDayBand(row) === band));
            if (!bandRows.length) return;
            sections.push({
                title: `${getBusRegionSectionLabel(regionKey)} · ${getBusDayBandSectionLabel(regionKey, band)}`,
                bandClass: regionKey === 'east' ? 'east' : 'west',
                regionKey,
                rows: bandRows
            });
        });
    });

    const otherRows = list.filter((row) => {
        const region = normalizeText(row.region);
        return region && region !== 'east' && region !== 'west';
    });
    if (otherRows.length) {
        sections.push({
            title: 'Other',
            bandClass: '',
            rows: sortBusScheduleRowsWithinBand(otherRows)
        });
    }

    return sections;
}

function busDirectionLabels(row) {
    const origin = getRowOrigin(row) || 'Rodos';
    const place = /^rodos$/i.test(origin) ? 'RHODES TOWN' : origin.toUpperCase();
    return {
        out: `OUTBOUND FROM ${place}`,
        back: `RETURN TO ${place}`
    };
}

function getRouteTimeCounts(row) {
    const out = normalizeTimeList(row.timesOut || row.outbound || row.times || []).filter(Boolean);
    const back = normalizeTimeList(row.timesBack || row.inbound || row.returns || []).filter(Boolean);
    return { out: out.length, back: back.length };
}

function isSparseWestRoute(row) {
    if (String(row.region || '').trim().toLowerCase() !== 'west') return false;
    const { out, back } = getRouteTimeCounts(row);
    return (out >= 1 && out <= 2) || (back >= 1 && back <= 2);
}

function getBusTableRowClass(row) {
    const regionKey = String(row.region || '').trim().toLowerCase().replace(/\s+/g, '-');
    const routeTitle = String(row.to || '').trim().toLowerCase();
    const splitFaliraki = routeTitle === 'kalithea-faliraki';
    if (splitFaliraki) return 'bus-table-row region-split-faliraki';
    if (regionKey === 'east') return 'bus-table-row region-east';
    if (regionKey === 'west') return 'bus-table-row region-west';
    return 'bus-table-row';
}

function getTablePaginationConfig(totalItems) {
    if (activeScopeConfig?.tablePagination?.enabled === false) {
        return {
            enabled: false,
            items: { startIndex: 0, endIndex: totalItems },
            pageSize: 'all',
            currentPage: 1,
            totalPages: 1,
            totalItems
        };
    }
    const pageSizeRaw = tablePaginationState.pageSize;
    const normalizedPageSize = pageSizeRaw === 'all' ? totalItems || 1 : Math.max(1, Number(pageSizeRaw) || 30);
    const totalPages = pageSizeRaw === 'all' ? 1 : Math.max(1, Math.ceil(totalItems / normalizedPageSize));
    const currentPage = Math.min(Math.max(1, tablePaginationState.currentPage), totalPages);
    tablePaginationState.currentPage = currentPage;

    const startIndex = pageSizeRaw === 'all' ? 0 : (currentPage - 1) * normalizedPageSize;
    const endIndex = pageSizeRaw === 'all' ? totalItems : startIndex + normalizedPageSize;

    return {
        enabled: true,
        items: {
            startIndex,
            endIndex
        },
        pageSize: pageSizeRaw,
        currentPage,
        totalPages,
        totalItems
    };
}

function setTablePageSize(value) {
    tablePaginationState.pageSize = value;
    tablePaginationState.currentPage = 1;
    if (!viewEnhancementState.tablePageSizeByScope || typeof viewEnhancementState.tablePageSizeByScope !== 'object') {
        viewEnhancementState.tablePageSizeByScope = {};
    }
    viewEnhancementState.tablePageSizeByScope[activeScope] = String(value || '30');
    saveViewEnhancementStateToStorage();
    if (currentLayoutMode === 'table') {
        filterAndRenderEngine();
    }
}

function setTablePage(page) {
    tablePaginationState.currentPage = Math.max(1, Number(page) || 1);
    if (currentLayoutMode === 'table') {
        filterAndRenderEngine();
    }
}

function getCardsPaginationConfig(totalItems) {
    const cfg = activeScopeConfig?.cardPagination;
    if (!cfg?.enabled) {
        return {
            enabled: false,
            mode: 'none',
            startIndex: 0,
            endIndex: totalItems,
            loadedCount: totalItems,
            totalItems,
            hasMore: false,
            currentPage: 1,
            totalPages: 1,
            pageSize: totalItems
        };
    }

    const pageSize = normalizeCardsBatchSize(cardsPaginationState.pageSize ?? cfg.pageSize ?? 30);
    cardsPaginationState.pageSize = pageSize;
    cardsPaginationState.mode = 'load-more';
    const mode = cardsPaginationState.mode;

    const minBatch = pageSize === 'all' ? totalItems : pageSize;
    const loadedCount = pageSize === 'all'
        ? totalItems
        : Math.min(totalItems, Math.max(minBatch, Number(cardsPaginationState.loadedCount) || minBatch));
    cardsPaginationState.loadedCount = loadedCount;

    return {
        enabled: true,
        mode,
        pageSize,
        startIndex: 0,
        endIndex: loadedCount,
        loadedCount,
        totalItems,
        hasMore: loadedCount < totalItems
    };
}

function setCardsPageSize(value) {
    const size = normalizeCardsBatchSize(value);
    cardsPaginationState.pageSize = size;
    cardsPaginationState.loadedCount = size === 'all' ? Number.MAX_SAFE_INTEGER : size;
    if (!viewEnhancementState.cardsPageSizeByScope || typeof viewEnhancementState.cardsPageSizeByScope !== 'object') {
        viewEnhancementState.cardsPageSizeByScope = {};
    }
    viewEnhancementState.cardsPageSizeByScope[activeScope] = size;
    saveViewEnhancementStateToStorage();
    if (currentLayoutMode === 'cards') {
        filterAndRenderEngine();
    }
}

function loadMoreCards() {
    if (cardsPaginationState.pageSize === 'all') return;
    cardsPaginationState.loadedCount += normalizeCardsBatchSize(cardsPaginationState.pageSize);
    if (currentLayoutMode === 'cards') {
        filterAndRenderEngine();
    }
}

function renderCardsPaginationControls(pagination) {
    if (!pagination?.enabled) return;

    const controls = document.createElement('div');
    controls.className = 'cards-pagination-bar';

    const currentSize = String(pagination.pageSize || '30');
    controls.innerHTML = `
        <div class="cards-pagination-summary">${pagination.loadedCount} of ${pagination.totalItems} cards loaded</div>
        <div class="table-pagination-controls">
            <label class="table-pagination-label" for="cards-page-size">Items</label>
            <select id="cards-page-size" class="table-pagination-select" onchange="setCardsPageSize(this.value)">
                <option value="30" ${currentSize === '30' ? 'selected' : ''}>30</option>
                <option value="60" ${currentSize === '60' ? 'selected' : ''}>60</option>
                <option value="100" ${currentSize === '100' ? 'selected' : ''}>100</option>
                <option value="all" ${currentSize === 'all' ? 'selected' : ''}>All</option>
            </select>
        </div>
    `;

    return controls;
}

function renderCardsInfiniteSentinel(container, pagination) {
    if (pagination.mode !== 'load-more' || !pagination.hasMore) {
        disconnectCardsInfiniteObserver();
        return;
    }

    const sentinel = document.createElement('div');
    sentinel.className = 'cards-infinite-sentinel';
    container.appendChild(sentinel);

    disconnectCardsInfiniteObserver();
    const scrollRoot = window.__STANDALONE_BUS__ && !document.body.classList.contains('map-layout-mode')
        ? null
        : (container.closest('.view-canvas') || null);
    cardsInfiniteObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || cardsPaginationState.autoLoading) return;
        cardsPaginationState.autoLoading = true;
        loadMoreCards();
        cardsPaginationState.autoLoading = false;
    }, { root: scrollRoot, rootMargin: '160px 0px', threshold: 0 });
    cardsInfiniteObserver.observe(sentinel);
}

function resolveActionValue(value, row) {
    if (typeof value === 'function') return value(row);
    return value;
}

async function runCardAction(row, action, card, cfg) {
    if (!action) return;
    const resolvedAction = typeof action === 'function' ? action(row) : action;
    if (!resolvedAction) return;

    const actionType = typeof resolvedAction === 'string' ? resolvedAction : resolvedAction.type || 'lightbox';

    if (actionType === 'url') {
        const url = resolveActionValue(resolvedAction.url || resolvedAction.href || resolvedAction.link || '', row);
        const normalized = normalizeExternalUrl(url);
        if (!normalized || isPlaceholderUrl(normalized)) return;
        const target = resolvedAction.target || '_blank';
        window.open(String(normalized), target, 'noopener');
        return;
    }

    if (actionType === 'scope') {
        const targetScope = resolveActionValue(resolvedAction.scope || resolvedAction.scopeKey || '', row);
        if (!targetScope) return;
        await setScope(String(targetScope));

        if (resolvedAction.layout) {
            setLayout(String(resolvedAction.layout));
        }

        const searchInput = document.getElementById('app-search');
        const query = resolveActionValue(resolvedAction.searchValue || resolvedAction.query || resolvedAction.search || '', row);
        if (searchInput && query) {
            searchInput.value = String(query);
        }
        syncSearchClearButton();

        const filterId = resolvedAction.filterId;
        if (filterId) {
            activeFilterState[filterId] = resolveActionValue(resolvedAction.filterValue || resolvedAction.value || '', row) || 'ALL';
            buildDynamicSlicers();
        }

        filterAndRenderEngine();
        return;
    }

    if (actionType === 'search') {
        const searchInput = document.getElementById('app-search');
        const query = resolveActionValue(resolvedAction.query || resolvedAction.search || resolvedAction.value || '', row);
        if (searchInput && query) {
            searchInput.value = String(query);
        }
        syncSearchClearButton();
        filterAndRenderEngine();
        return;
    }

    if (actionType === 'details-popup') {
        const title = resolveActionValue(resolvedAction.title || '', row)
            || cfg?.title?.render?.(row)
            || resolveFieldValue(row, ['title', 'name'])
            || 'Details';

        const imageId = resolveActionValue(resolvedAction.imageId || resolvedAction.image || '', row);
        const imageSelector = imageId ? `[data-img-id="${escapeAttr(imageId)}"]` : 'img[data-img-id]';
        const imageEl = card?.querySelector(imageSelector) || card?.querySelector('img[data-img-id]');
        const source = resolveActionValue(resolvedAction.path || resolvedAction.src || '', row) || imageEl?.src || 'event_placeholder.png';

        const detailFields = Array.isArray(resolvedAction.fields) ? resolvedAction.fields : [];
        const detailLines = detailFields.map((fieldDef) => {
            if (typeof fieldDef === 'string') {
                const value = resolveFieldValue(row, fieldDef);
                if (value === '' || value === null || value === undefined) return null;
                return `${fieldDef}: ${String(value)}`;
            }

            if (!fieldDef || typeof fieldDef !== 'object') return null;
            const value = resolveFieldValue(row, fieldDef.field || fieldDef.key || fieldDef.id || '');
            if ((value === '' || value === null || value === undefined) && fieldDef.showEmpty !== true) return null;
            return `${fieldDef.label || fieldDef.field || 'Field'}: ${String(value ?? '-')}`;
        }).filter(Boolean);

        const caption = detailLines.length
            ? detailLines.join('\n')
            : resolveActionValue(resolvedAction.caption || '', row) || cfg?.subtitle?.render?.(row) || '';

        triggerLightboxPopup(source, title, caption);
        return;
    }

    const imageId = resolveActionValue(resolvedAction.imageId || resolvedAction.image || resolvedAction.field || '', row);
    const imageSelector = imageId ? `[data-img-id="${escapeAttr(imageId)}"]` : 'img[data-img-id]';
    const imageEl = card?.querySelector(imageSelector) || card?.querySelector('img[data-img-id]');
    const source = resolveActionValue(resolvedAction.path || resolvedAction.src || resolvedAction.imagePath || '', row) || imageEl?.src || '';
    const title = resolveActionValue(resolvedAction.title || resolvedAction.name || resolvedAction.label || '', row) || cfg?.title?.render?.(row) || resolveFieldValue(row, ['title', 'name']) || 'Item';
    const caption = resolveActionValue(resolvedAction.caption || resolvedAction.typeLabel || resolvedAction.subtitle || '', row) || cfg?.subtitle?.render?.(row) || '';
    triggerLightboxPopup(source || 'event_placeholder.png', title, caption);
}

const DASHBOARD_SIMPLE_MODE_STRIP_SELECTORS = Object.freeze({
    rails: ['.rails-section-nav'],
    posters: ['.posters-toolbar'],
    flipbook: ['.flipbook-controls'],
    deck: ['.deck-toolbar', '.deck-thumbs'],
    timeline: ['.timeline-toolbar'],
    gantt: ['.timeline-toolbar'],
    kanban: ['.kanban-toolbar', '.kanban-lane-snapbar'],
    charts: ['.charts-toolbar'],
    'advanced-table': ['.advanced-table-toolbar']
});

function initializeViewRegistry() {
    if (!window.ViewRegistry?.register) return;
    window.ViewRegistry.register('cards', renderCardsView);
    window.ViewRegistry.register('list', renderListView);
    window.ViewRegistry.register('table', renderTableView);
    window.ViewRegistry.register('map', mountMapCoordinates);
}

async function filterAndRenderEngine() {
    if (activeDataLoadError) {
        renderScopeLoadError(activeDataLoadError);
        return;
    }

    if (currentLayoutMode === 'signs') {
        // Signs help is a drawer now — fall back to cards if mode was left stale.
        currentLayoutMode = 'cards';
    }

    const scrollRoot = getBusScrollRootEl();
    const savedScrollTop = scrollRoot ? scrollRoot.scrollTop : 0;
    const restoreScroll = () => {
        if (!scrollRoot) return;
        scrollRoot.scrollTop = savedScrollTop;
        if (window.__STANDALONE_BUS__) {
            window.scrollTo(0, savedScrollTop);
        }
    };

    syncSearchClearButton();
    syncDestinationPickerUI();
    // Sanitize starred *before* filtering so empty Starred never paints an empty list
    // while flipping state to ALL (which made the next ★ click re-enter Starred).
    sanitizeBusStarredFilterSelection();
    syncStarredFilterButton();
    const filtered = getFilteredRecords();
    renderInlineFilterPills();

    ['cards', 'list', 'rails', 'table', 'calendar', 'posters', 'flipbook', 'deck', 'timeline', 'gantt', 'kanban', 'charts', 'chartjs-lab', 'gridjs-table', 'advanced-table', 'dashboard', 'map'].forEach((viewKey) => {
        const el = document.getElementById(`view-${viewKey}`);
        if (!el) return;
        el.style.display = currentLayoutMode === viewKey ? '' : 'none';
    });
    const signsPage = document.getElementById('view-signs');
    if (signsPage) {
        signsPage.style.display = 'none';
        signsPage.hidden = true;
    }

    initializeViewRegistry();

    if (window.ViewRegistry?.render) {
        const rendered = await window.ViewRegistry.render(currentLayoutMode, filtered);
        if (rendered) {
            restoreScroll();
            requestAnimationFrame(() => {
                restoreScroll();
                scheduleTimePillsColumnSync();
            });
            return;
        }
    }

    renderCardsView(filtered);
    restoreScroll();
    requestAnimationFrame(() => {
        restoreScroll();
        scheduleTimePillsColumnSync();
    });
}

function parseScheduleTimeMinutes(timeStr) {
    const parts = String(timeStr || '').split(':').map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return null;
    return parts[0] * 60 + parts[1];
}

function shouldApplyClockPassedFilter() {
    // Passed Hide/Grey only make sense for "today". Viewing Sunday on a Wednesday
    // must not strip Sunday departures as if they already ran.
    if (activeScope !== 'bus_schedule') return true;
    const day = normalizeText(activeFilterState.day || '');
    if (!day || day === 'all') return true;
    const dow = new Date().getDay(); // 0=Sun … 6=Sat
    if (day === 'sunday') return dow === 0;
    if (day === 'saturday') return dow === 6;
    if (day === 'weekdays' || day === 'mon-fri') return dow >= 1 && dow <= 5;
    if (day === 'mon-sat') return dow >= 1 && dow <= 6;
    return true;
}

function isTimePassed(timeStr) {
    if (!shouldApplyClockPassedFilter()) return false;

    const minutes = parseScheduleTimeMinutes(timeStr);
    if (minutes == null) return false;

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    let scheduleMinutes = minutes;

    // Early-morning departures after the evening are next calendar day (not "passed" at 22:00).
    const EARLY_CUTOFF = 5 * 60;
    const LATE_CUTOFF = 18 * 60;
    if (scheduleMinutes <= EARLY_CUTOFF && nowMinutes >= LATE_CUTOFF) {
        scheduleMinutes += 24 * 60;
    }

    return nowMinutes > scheduleMinutes;
}

function isTimeInWindow(timeStr, startVal, endVal) {
    if (!timeStr) return false;
    if (!startVal && !endVal) return true;
    if (startVal && timeStr < startVal) return false;
    if (endVal && timeStr > endVal) return false;
    return true;
}

function renderCardsView(dataset, options = {}) {
    const container = options.containerId ? document.getElementById(options.containerId) : document.getElementById('view-cards');
    if (!container) return;

    // Save before clearing — emptying cards collapses page height and clamps scroll to 0.
    const scrollRoot = getBusScrollRootEl();
    const savedScrollTop = scrollRoot ? scrollRoot.scrollTop : 0;

    disconnectCardsInfiniteObserver();

    if (globalBusMasonryInstance) {
        try { globalBusMasonryInstance.destroy(); } catch (e) {}
        globalBusMasonryInstance = null;
    }
    container.innerHTML = '';

    if (activeScope === 'bus_schedule') {
        const baseDataset = getBusCardsBaseRecords();
        container.className = 'view-container layout-masonry-buses';
        if (!baseDataset.length) {
            container.className = 'view-container';
            container.innerHTML = '<div class="view-empty-state">No entries match the current filters.</div>';
            if (scrollRoot) scrollRoot.scrollTop = savedScrollTop;
            return;
        }

        const fragment = document.createDocumentFragment();
        baseDataset.forEach((row) => {
            const card = buildBusScheduleCardElement(row);
            if (card) fragment.appendChild(card);
        });

        container.appendChild(fragment);
        if (container.querySelector('.profile-card')) {
            requestAnimationFrame(() => {
                layoutBusMasonry(container, savedScrollTop);
            });
        } else if (scrollRoot) {
            scrollRoot.scrollTop = savedScrollTop;
        }
        return;
    }

    if (!dataset.length) {
        container.className = 'view-container';
        container.innerHTML = '<div class="view-empty-state">No entries match the current filters.</div>';
        return;
    }

    const sortedDataset = sortDatasetByMode(dataset, viewEnhancementState.cardsSort);
    const cardsPagination = getCardsPaginationConfig(sortedDataset.length);
    const renderDataset = cardsPagination.enabled
        ? sortedDataset.slice(cardsPagination.startIndex, cardsPagination.endIndex)
        : sortedDataset;
    const cardsControls = renderCardsPaginationControls(cardsPagination);

    const cardsToolbar = document.createElement('div');
    cardsToolbar.className = 'cards-view-toolbar';
    cardsToolbar.innerHTML = `
        <label class="table-pagination-label" for="cards-sort-mode">Sort</label>
        <select id="cards-sort-mode" class="table-pagination-select" aria-label="Cards sorting mode">
            <option value="default" ${viewEnhancementState.cardsSort === 'default' ? 'selected' : ''}>Default</option>
            <option value="title-asc" ${viewEnhancementState.cardsSort === 'title-asc' ? 'selected' : ''}>A-Z</option>
            <option value="title-desc" ${viewEnhancementState.cardsSort === 'title-desc' ? 'selected' : ''}>Z-A</option>
            <option value="date-desc" ${viewEnhancementState.cardsSort === 'date-desc' ? 'selected' : ''}>Newest</option>
            <option value="date-asc" ${viewEnhancementState.cardsSort === 'date-asc' ? 'selected' : ''}>Oldest</option>
        </select>
    `;

    const cardsPref = getScopeLayoutPreference(activeScope).cards;
    let layoutClass = 'view-container layout-grid-flow';
    if (!fieldVisibility['btn-toggle-qr']) layoutClass += ' qr-hidden-layout';
    if (!fieldVisibility['btn-toggle-img']) layoutClass += ' img-hidden-layout';
    layoutClass += ` cards-interior-${cardsPref.interior}`;
    layoutClass += ` cards-label-${cardsPref.label}`;
    if (cardsPref.maxColumns !== 'auto') {
        layoutClass += ` cards-max-${cardsPref.maxColumns}`;
    }
    layoutClass += ` cards-density-${viewEnhancementState.cardsDensity}`;
    container.className = layoutClass;

    container.appendChild(cardsToolbar);
    cardsToolbar.querySelector('#cards-sort-mode')?.addEventListener('change', (event) => {
        viewEnhancementState.cardsSort = event.target.value || 'default';
        saveViewEnhancementStateToStorage();
        filterAndRenderEngine();
    });

    if (cardsControls) {
        container.appendChild(cardsControls);
    }

    const fragment = document.createDocumentFragment();
    renderDataset.forEach((row) => {
        const cfg = activeScopeConfig.cardConfig;
        const card = cfg ? renderCardFromConfig(row, cfg) : renderCardFallback(row);
        fragment.appendChild(card);
    });
    container.appendChild(fragment);

    renderCardsInfiniteSentinel(container, cardsPagination);
}

function renderCardFallback(row) {
    const card = document.createElement('div');
    card.className = 'profile-card';
    const title = resolveFieldValue(row, ['title', 'name', 'FirstName', 'to']) || 'Item';
    card.innerHTML = `
        <div class="card-left-payload">
            <div class="p-info">
                <div class="p-head">
                    <div class="p-name">${escapeHtml(title)}</div>
                    <div class="p-title">${escapeHtml(resolveFieldValue(row, ['subtitle', 'JobTitle', 'Company']) || '')}</div>
                </div>
                <div class="p-facts">
                    <div class="p-row"><span>Details</span><div class="p-row-value">${escapeHtml(JSON.stringify(row).slice(0, 140))}</div></div>
                </div>
            </div>
        </div>`;
    return card;
}

function renderCardFromConfig(row, cfg = {}) {
    const card = document.createElement('div');
    card.className = 'profile-card';

    const images = cfg.images || [];
    const leftImages = images.filter((img) => img.placement !== 'right');
    const rightImages = images.filter((img) => img.placement === 'right');

    let mediaHtml = '';
    let leftHtml = '<div class="card-left-payload">';

    leftImages.forEach((imgDef) => {
        const visible = imgDef.visibilityToggleId ? !!fieldVisibility[imgDef.visibilityToggleId] : true;
        if (!visible) return;
        const src = imgDef.render(row);
        if (!src) return;
        const imgClass = imgDef.shape === 'rect' ? 'p-event-poster-thumb' : 'p-img';
        mediaHtml += `<img data-img-id="${escapeAttr(imgDef.id)}" src="${escapeAttr(src)}" class="${imgClass}" onerror="this.onerror=null;this.src='event_placeholder.png';">`;
    });

    if (mediaHtml) {
        leftHtml += `<div class="card-main-media">${mediaHtml}</div>`;
    }

    leftHtml += '<div class="p-info">';
    leftHtml += '<div class="p-head">';

    if (cfg.title) {
        const titleVal = cfg.title.render(row);
        const style = cfg.title.color === 'primary' ? ' style="color:var(--primary);"' : '';
        leftHtml += `<div class="p-name"${style}>${escapeHtml(titleVal)}</div>`;
    }

    if (cfg.subtitle) {
        leftHtml += `<div class="p-title">${escapeHtml(cfg.subtitle.render(row))}</div>`;
    }

    leftHtml += '</div>';
    leftHtml += '<div class="p-facts">';

    (cfg.rows || []).forEach((rowDef) => {
        if (typeof rowDef.shouldRender === 'function' && !rowDef.shouldRender(row)) {
            return;
        }
        leftHtml += `<div class="p-row"><span>${escapeHtml(rowDef.label)}</span><div class="p-row-value">${rowDef.render(row)}</div></div>`;
    });

    const cardActions = (cfg.actions || []).filter((actionDef) => {
        if (!actionDef) return false;
        if (typeof actionDef.shouldRender === 'function') return actionDef.shouldRender(row) !== false;
        return true;
    });

    if (cardActions.length) {
        leftHtml += '<div class="card-action-row">';
        cardActions.forEach((actionDef, index) => {
            const labelRaw = resolveActionValue(actionDef.label || actionDef.text || actionDef.title || 'Action', row);
            const label = escapeHtml(String(labelRaw || 'Action'));
            leftHtml += `<button type="button" class="compact-btn card-action-btn" data-card-action-index="${index}">${label}</button>`;
        });
        leftHtml += '</div>';
    }

    leftHtml += '</div></div></div>';

    let rightHtml = '';
    rightImages.forEach((imgDef) => {
        const visible = imgDef.visibilityToggleId ? !!fieldVisibility[imgDef.visibilityToggleId] : true;
        if (!visible) return;
        const src = imgDef.render(row);
        if (!src) return;
        rightHtml += `
            <div class="card-right-qr-wrapper">
                <img data-img-id="${escapeAttr(imgDef.id)}" src="${escapeAttr(src)}" class="card-side-qr-graphic">
                ${imgDef.label ? `<div class="card-side-qr-label">${escapeHtml(imgDef.label)}</div>` : ''}
            </div>`;
    });

    card.innerHTML = leftHtml + rightHtml;

    card.querySelectorAll('[data-card-action-index]').forEach((button) => {
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const index = Number(button.dataset.cardActionIndex || -1);
            const action = cardActions[index];
            if (!action) return;
            void runCardAction(row, action, card, cfg);
        });
    });

    images.forEach((imgDef) => {
        if (!imgDef.popup) return;
        const imgEl = card.querySelector(`[data-img-id="${imgDef.id}"]`);
        if (!imgEl) return;
        const popupTitle = typeof imgDef.popup.title === 'function' ? imgDef.popup.title(row) : (imgDef.popup.title || '');
        const popupCaption = typeof imgDef.popup.caption === 'function' ? imgDef.popup.caption(row) : (imgDef.popup.caption || '');
        imgEl.addEventListener('click', () => triggerLightboxPopup(imgEl.src, popupTitle, popupCaption));
        imgEl.style.cursor = 'pointer';
    });

    return card;
}

function syncBusStickyOffsets() {
    if (!window.__STANDALONE_BUS__) return;
    const header = document.querySelector('.content-header');
    const pills = document.getElementById('inline-filter-pills');
    const headerH = header ? Math.round(header.getBoundingClientRect().height) : 0;
    // Round (not ceil) so sticky top does not sit 1px below the filter strip.
    const pillsH = pills && pills.offsetParent !== null ? Math.round(pills.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--bus-chrome-header-h', `${Math.max(0, headerH)}px`);
    document.documentElement.style.setProperty('--bus-sticky-filters-h', `${Math.max(0, pillsH)}px`);
}

/** Page scroll root: document for standalone (Events-like); .view-canvas otherwise / map mode. */
function getBusScrollRootEl() {
    if (window.__STANDALONE_BUS__ && !document.body.classList.contains('map-layout-mode')) {
        return document.scrollingElement || document.documentElement;
    }
    return document.querySelector('.view-canvas');
}

/** Desktop drag-to-scroll; movement under threshold still counts as a click (list expand). */
function wireDragToScroll(el, { axis = 'both', scrollTarget = null } = {}) {
    if (!el || el.dataset.dragScrollWired === '1') return;
    el.dataset.dragScrollWired = '1';
    el.classList.add('is-drag-scroll');
    const scroller = scrollTarget || el;
    const isDocScroll = scroller === document.scrollingElement
        || scroller === document.documentElement
        || scroller === document.body;

    const threshold = 6;
    let active = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let pointerId = null;

    // List row heads are buttons but must allow drag; click expands when under threshold.
    const isInteractive = (target) => {
        if (target?.closest?.('.bus-list-row-head')) return false;
        return !!(target?.closest?.('a, button, input, select, textarea, label, .bus-fav-btn'));
    };

    el.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'touch') return;
        if (event.button != null && event.button !== 0) return;
        if (isInteractive(event.target)) return;
        active = true;
        dragging = false;
        startX = event.clientX;
        startY = event.clientY;
        originLeft = isDocScroll ? (window.scrollX || 0) : (scroller.scrollLeft || 0);
        originTop = isDocScroll ? (window.scrollY || 0) : (scroller.scrollTop || 0);
        pointerId = event.pointerId;
    });

    el.addEventListener('pointermove', (event) => {
        if (!active || pointerId !== event.pointerId) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (!dragging && (Math.abs(dx) > threshold || Math.abs(dy) > threshold)) {
            dragging = true;
            el.classList.add('is-drag-scrolling');
            try { el.setPointerCapture(pointerId); } catch (error) { /* ignore */ }
        }
        if (!dragging) return;
        event.preventDefault();
        if (isDocScroll) {
            const nx = (axis === 'x' || axis === 'both') ? originLeft - dx : window.scrollX;
            const ny = (axis === 'y' || axis === 'both') ? originTop - dy : window.scrollY;
            window.scrollTo(nx, ny);
            return;
        }
        if (axis === 'x' || axis === 'both') scroller.scrollLeft = originLeft - dx;
        if (axis === 'y' || axis === 'both') scroller.scrollTop = originTop - dy;
    });

    const endDrag = (event) => {
        if (!active || (event.pointerId != null && pointerId !== event.pointerId)) return;
        if (dragging) {
            // Suppress the click that follows a drag (so list rows don't toggle).
            const suppress = (clickEvent) => {
                clickEvent.preventDefault();
                clickEvent.stopImmediatePropagation();
            };
            el.addEventListener('click', suppress, { capture: true, once: true });
            el.classList.remove('is-drag-scrolling');
            try { el.releasePointerCapture(pointerId); } catch (error) { /* ignore */ }
        }
        active = false;
        dragging = false;
        pointerId = null;
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
}

function wireBusDragScrollSurfaces() {
    if (!window.__STANDALONE_BUS__) return;
    const root = getBusScrollRootEl();
    const list = document.getElementById('view-list');
    if (list && currentLayoutMode === 'list') {
        const docScroll = document.scrollingElement || document.documentElement;
        if (root && root !== docScroll) {
            wireDragToScroll(list, { axis: 'y', scrollTarget: root });
        } else {
            wireDragToScroll(list, { axis: 'y', scrollTarget: docScroll });
        }
    }
    document.querySelectorAll('.bus-grouped-table-view .table-responsive-wrapper').forEach((wrap) => {
        wireDragToScroll(wrap, { axis: 'x' });
    });
}

function enhanceTableView(container, dataset) {
    if (!container || !dataset.length) return;

    container.classList.toggle('table-density-compact', viewEnhancementState.tableDense);
    // Standalone bus uses its own wide/scroll table sizing — don't force fit-page width:100%.
    if (window.__STANDALONE_BUS__ && container.classList.contains('bus-grouped-table-view')) {
        container.classList.remove('table-fit-page', 'table-fit-content');
        return;
    }
    container.classList.add('table-fit-page');
    container.classList.remove('table-fit-content');
}

function renderBusScheduleGroupedTableView() {
    const container = document.getElementById('view-table');
    if (!container) return;

    const dataset = getBusScheduleTableRecords();
    container.className = 'view-container bus-grouped-table-view';
    container.innerHTML = '';

    if (!dataset.length) {
        container.innerHTML = '<div class="view-empty-state">No entries match the current filters.</div>';
        syncBusStickyOffsets();
        return;
    }

    const sectionsHtml = getBusScheduleTableSections(dataset)
        .map((section) => buildBusScheduleRegionTableSection(
            section.title,
            section.rows,
            section.bandClass,
            { includeStar: true, legend: section.legend || '' }
        ))
        .join('');

    container.innerHTML = sectionsHtml;
    container.querySelectorAll('.bus-fav-btn').forEach((btn) => {
        btn.addEventListener('click', (event) => {
            toggleBusRouteStar(event.currentTarget.getAttribute('data-star-key'), event);
        });
    });
    enhanceTableView(container, dataset);
    syncBusStickyOffsets();
    requestAnimationFrame(() => {
        syncBusStickyOffsets();
        syncBusTableColumnWidths();
        syncTableScrollFadeState();
        wireBusDragScrollSurfaces();
        scheduleTimePillsColumnSync(container);
    });
}

function renderTableView(dataset) {
    if (activeScope === 'bus_schedule') {
        renderBusScheduleGroupedTableView();
        return;
    }

    if (window.ViewModules?.renderTableView) {
        window.ViewModules.renderTableView(dataset, {
            activeScopeConfig,
            fieldVisibility,
            escapeHtml,
            resolveFieldValue,
            pagination: getTablePaginationConfig(dataset.length),
            containerId: 'view-table',
            rowClass: activeScope === 'bus_schedule' ? getBusTableRowClass : null
        });
        const container = document.getElementById('view-table');
        enhanceTableView(container, dataset);
        return;
    }

    const container = document.getElementById('view-table');
    if (!container) return;
    container.className = 'view-container';
    container.innerHTML = '<div class="view-empty-state">Table renderer module is not available.</div>';
}

function initializeScrollTopButton() {
    const button = document.getElementById('scroll-top-fab');
    if (!button || button.dataset.init === '1') return;

    let scrollFadeTimer = null;
    const markScrolling = () => {
        button.classList.add('scrolling');
        clearTimeout(scrollFadeTimer);
        scrollFadeTimer = setTimeout(() => button.classList.remove('scrolling'), 700);
    };

    const syncButton = () => {
        const root = getBusScrollRootEl();
        if (!root) return;
        const threshold = 260;
        const top = root.scrollTop;
        const show = top > threshold;
        const nearBottom = top + (root.clientHeight || window.innerHeight) >= root.scrollHeight - 24;
        button.classList.toggle('visible', show);
        button.classList.toggle('at-bottom', nearBottom);
        if (show) markScrolling();
    };

    const onScroll = () => syncButton();
    const canvas = document.querySelector('.view-canvas');
    if (window.__STANDALONE_BUS__) {
        window.addEventListener('scroll', onScroll, { passive: true });
    }
    if (canvas) {
        canvas.addEventListener('scroll', onScroll, { passive: true });
    }
    button.addEventListener('click', () => {
        const root = getBusScrollRootEl();
        if (root) root.scrollTop = 0;
        if (canvas && canvas !== root) canvas.scrollTop = 0;
        window.scrollTo(0, 0);
        syncButton();
    });
    button.dataset.init = '1';
    syncButton();
}

const BUS_MAP_REGION_COLORS = {
    east: '#ea580c',
    west: '#2563eb',
    unknown: '#64748b'
};

let busRegionDestinationSetsCache = null;

function invalidateBusRegionDestinationSetsCache() {
    busRegionDestinationSetsCache = null;
}

function getBusRegionDestinationSets() {
    if (busRegionDestinationSetsCache) return busRegionDestinationSetsCache;
    const east = new Set();
    const west = new Set();
    (activeDataset || []).forEach((row) => {
        const region = normalizeText(resolveFieldValue(row, ['region', 'Region']));
        const dest = normalizeText(resolveFieldValue(row, ['to', 'To', 'destination']));
        if (!dest) return;
        if (region === 'east') east.add(dest);
        else if (region === 'west' || region === 'city') west.add(dest);
    });
    busRegionDestinationSetsCache = { east, west };
    return busRegionDestinationSetsCache;
}

function stationMatchesBusRegionNeedles(station, needles) {
    if (!needles) return true;
    if (!needles.size) return false;
    const name = normalizeText(station?.name || '');
    if (!name) return false;
    for (const needle of needles) {
        if (!needle) continue;
        if (name.includes(needle) || needle.includes(name)) return true;
        // Strip common prefixes like "36 " line codes in station names.
        const stripped = name.replace(/^\d+\s+/, '');
        if (stripped && (stripped.includes(needle) || needle.includes(stripped))) return true;
    }
    return false;
}

function resolveFieldValue(row, fieldSpec) {
    const candidates = getFieldCandidates(fieldSpec);
    for (const candidate of candidates) {
        if (!candidate) continue;
        if (row[candidate] !== undefined && row[candidate] !== null && row[candidate] !== '') {
            return row[candidate];
        }
    }
    return '';
}

function getCoordinateValue(row, fieldSpec, fallback = '') {
    const value = resolveFieldValue(row, fieldSpec);
    return value === '' ? fallback : value;
}

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

function busDayMatchesSelection(rowDay, selected) {
    const row = normalizeText(rowDay);
    if (!row) return false;
    // East uses "All"; West uses "Mon-Fri" — filter chips say "Weekdays".
    if (row === 'all') return true;

    const sel = normalizeText(selected);
    if (!sel || sel === 'all') return true;

    const weekdayLabels = new Set([
        'weekdays', 'mon-fri', 'monday-friday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
        'mon-wed-fri', 'tue-thu', 'tuesday-thursday'
    ]);
    const isWeekdayRow = weekdayLabels.has(row) || row === 'mon-sat';
    const isSaturdayRow = row === 'saturday' || row === 'mon-sat' || row === 'saturday-sunday';
    const isSundayRow = row === 'sunday' || row === 'saturday-sunday';

    if (sel === 'weekdays') return isWeekdayRow;
    if (sel === 'saturday') return isSaturdayRow;
    if (sel === 'sunday') return isSundayRow;
    return row === sel;
}

function normalizeTimeList(source) {
    if (Array.isArray(source)) return source;
    if (typeof source === 'string') {
        try {
            const parsed = JSON.parse(source.replace(/'/g, '"'));
            return Array.isArray(parsed) ? parsed : parsed.split(',').map((item) => item.trim());
        } catch (e) {
            return source.split(',').map((item) => item.trim());
        }
    }
    return [];
}

function getDisplayName(row) {
    return `${row.FirstName || ''} ${row.LastName || ''}`.trim() || 'Unknown Contact';
}

function getImageFallback(value, fallback) {
    if (!value || String(value).trim() === '' || String(value).toLowerCase() === 'null') {
        return fallback;
    }
    return value;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
    return String(value ?? '').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
}

function triggerLightboxPopup(path, name, typeLabel) {
    const target = document.getElementById('modal-body-target');
    if (!target) return;
    const safeCaption = escapeHtml(typeLabel).replace(/\n/g, '<br>');
    target.innerHTML = `
        <button class="close-modal" onclick="document.getElementById('lightbox').style.display='none'">&times;</button>
        <img src="${path || 'event_placeholder.png'}" class="qr-modal-graphic" alt="Spotlight Component Media Frame" onerror="this.onerror=null;this.src='event_placeholder.png';">
        <div class="qr-modal-headline">${escapeHtml(name)}</div>
        <div class="qr-modal-caption">${safeCaption}</div>
    `;
    document.getElementById('lightbox').style.display = 'flex';
}

function getActiveViewElement() {
    const el = document.getElementById(`view-${currentLayoutMode}`);
    if (!el) return null;
    const hidden = el.style.display === 'none' || window.getComputedStyle(el).display === 'none';
    return hidden ? null : el;
}

function flattenLiveMasonryLayout() {
    if (globalBusMasonryInstance) {
        try { globalBusMasonryInstance.destroy(); } catch (error) {}
        globalBusMasonryInstance = null;
    }
    document.querySelectorAll('.layout-masonry-buses .profile-card, .layout-masonry-buses').forEach((el) => {
        el.removeAttribute('style');
    });
}

function allTableViewColumnIds() {
    return (activeScopeConfig?.tableColumns || [])
        .map((col) => String(col.id || col.label || '').trim())
        .filter(Boolean);
}

function defaultTableViewColumnIds() {
    // Independent of card-meta settings (distance/est on cards).
    return allTableViewColumnIds().slice();
}

function getTableViewColumnIds() {
    const all = allTableViewColumnIds();
    if (!all.length) return [];
    if (!Array.isArray(tableViewColumnIds) || !tableViewColumnIds.length) {
        return defaultTableViewColumnIds();
    }
    const allowed = new Set(all);
    const picked = tableViewColumnIds.filter((id) => allowed.has(id));
    return picked.length ? picked : defaultTableViewColumnIds();
}

function setTableViewColumnIds(ids) {
    const allowed = new Set(allTableViewColumnIds());
    const next = (Array.isArray(ids) ? ids : [])
        .map((id) => String(id || '').trim())
        .filter((id) => allowed.has(id));
    tableViewColumnIds = next.length ? next : defaultTableViewColumnIds();
    saveStandaloneBusState();
    return tableViewColumnIds;
}

function isTableViewColumnEnabled(column) {
    const id = String(column?.id || column?.label || '').trim();
    if (!id) return true;
    return getTableViewColumnIds().includes(id);
}

/* One "View options" button: List layout in List view, columns + times per row in Table view. */
function syncTableColsButton() {
    const wrap = document.getElementById('table-cols-wrap');
    const btn = document.getElementById('table-cols-btn');
    if (!wrap || !btn) return;
    const mode = window.__STANDALONE_BUS__ ? currentLayoutMode : '';
    const can = mode === 'table' || mode === 'list';
    wrap.hidden = false;
    wrap.classList.remove('is-dormant');
    btn.disabled = !can;
    btn.setAttribute('aria-disabled', can ? 'false' : 'true');
    btn.title = mode === 'table' ? 'Table columns' : mode === 'list' ? 'List layout' : 'View options (List or Table view)';
    btn.classList.toggle('active', mode === 'list' && shouldSplitListColumns());
    if (mode !== 'table') closeTableColsPopup();
    if (mode !== 'list') closeListLayoutPopup();
}

function closeTableColsPopup() {
    const popup = document.getElementById('table-cols-popup');
    if (popup) popup.hidden = true;
}

function openTableColsPopup() {
    const popup = document.getElementById('table-cols-popup');
    if (!popup) return;
    const enabled = new Set(getTableViewColumnIds());
    const cols = activeScopeConfig?.tableColumns || [];
    const options = cols.map((col) => {
        const id = String(col.id || col.label || '').trim();
        if (!id) return '';
        const checked = enabled.has(id) ? ' checked' : '';
        return `<label class="print-cols-option"><input type="checkbox" data-table-col-id="${escapeHtml(id)}"${checked}/> ${escapeHtml(col.label || id)}</label>`;
    }).filter(Boolean).join('');
    const timeCols = String(getEffectiveTimePillsColumnsSetting(true));
    const timeOpts = ['auto', 1, 2, 3, 4, 5].map((opt) => {
        const val = String(opt);
        return `<label class="print-cols-option is-inline"><input type="radio" name="table-time-cols" value="${val}"${timeCols === val ? ' checked' : ''}/> ${opt === 'auto' ? 'Auto' : val}</label>`;
    }).join('');
    popup.innerHTML = `
        <p class="print-cols-popup-title">Columns</p>
        ${options || '<p class="print-cols-popup-title">No columns</p>'}
        <div class="print-cols-popup-actions">
            <button type="button" class="print-pages-reset" data-table-cols-action="all">All</button>
        </div>
        <p class="print-cols-popup-title">Times per row</p>
        <div class="print-cols-inline">${timeOpts}</div>`;
    popup.hidden = false;
}

function applyTableColsPopup({ close = false } = {}) {
    const popup = document.getElementById('table-cols-popup');
    if (!popup) return;
    const inputs = [...popup.querySelectorAll('input[data-table-col-id]')];
    const ids = inputs
        .filter((input) => input.checked)
        .map((input) => input.getAttribute('data-table-col-id'))
        .filter(Boolean);
    if (!ids.length) {
        const fallback = inputs[0];
        if (fallback) fallback.checked = true;
        alert('Keep at least one column checked.');
        return;
    }
    setTableViewColumnIds(ids);
    if (close) closeTableColsPopup();
    if (currentLayoutMode === 'table') filterAndRenderEngine();
}

function closeViewOptionsPopups() {
    closeTableColsPopup();
    closeListLayoutPopup();
}

function wireTableColsPicker() {
    const wrap = document.getElementById('table-cols-wrap');
    if (!wrap || wrap.dataset.wired === '1') return;
    wrap.dataset.wired = '1';

    document.getElementById('table-cols-btn')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const btn = document.getElementById('table-cols-btn');
        if (btn?.disabled) return;
        const isList = currentLayoutMode === 'list';
        const popup = document.getElementById(isList ? 'list-layout-popup' : 'table-cols-popup');
        const wasOpen = popup && !popup.hidden;
        closeViewOptionsPopups();
        if (wasOpen) return;
        if (isList) openListLayoutPopup();
        else openTableColsPopup();
    });

    const popup = document.getElementById('table-cols-popup');
    popup?.addEventListener('click', (event) => {
        event.stopPropagation();
        const action = event.target?.closest?.('[data-table-cols-action]')?.getAttribute('data-table-cols-action');
        if (action === 'all') {
            popup.querySelectorAll('input[data-table-col-id]').forEach((input) => {
                input.checked = true;
            });
            applyTableColsPopup();
        }
    });
    popup?.addEventListener('change', (event) => {
        if (!(event.target instanceof HTMLInputElement)) return;
        if (event.target.name === 'table-time-cols') {
            const n = Number(event.target.value);
            tablePillsColumns = event.target.value === 'auto' ? 'auto' : (n >= 1 && n <= 5 ? n : 'auto');
            saveStandaloneBusState();
            if (currentLayoutMode === 'table') filterAndRenderEngine();
            return;
        }
        if (!event.target.hasAttribute('data-table-col-id')) return;
        applyTableColsPopup();
    });

    document.addEventListener('click', (event) => {
        if (!event.target.closest?.('#table-cols-wrap')) closeViewOptionsPopups();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeViewOptionsPopups();
    });
}

function syncListLayoutButton() {
    syncTableColsButton();
}

function closeListLayoutPopup() {
    const popup = document.getElementById('list-layout-popup');
    if (popup) popup.hidden = true;
}

function syncListLayoutPopupCityOptions(popup) {
    if (!popup) return;
    const splitOn = popup.querySelector('input[name="list-layout-mode"][value="split"]')?.checked;
    popup.querySelectorAll('input[name="list-city-placement"]').forEach((input) => {
        input.disabled = !splitOn;
    });
    popup.querySelector('.list-city-placement-group')?.classList.toggle('is-disabled', !splitOn);
}

function openListLayoutPopup() {
    const popup = document.getElementById('list-layout-popup');
    if (!popup) return;
    const split = shouldSplitListColumns();
    const city = getListCityPlacement();
    popup.innerHTML = `
        <p class="print-cols-popup-title">List layout</p>
        <label class="print-cols-option"><input type="radio" name="list-layout-mode" value="single"${split ? '' : ' checked'}/> Single column</label>
        <label class="print-cols-option"><input type="radio" name="list-layout-mode" value="split"${split ? ' checked' : ''}/> KTEL | RODA columns</label>
        <div class="list-city-placement-group">
            <p class="print-cols-popup-title">City</p>
            <label class="print-cols-option"><input type="radio" name="list-city-placement" value="above-roda"${city === 'above-roda' ? ' checked' : ''}/> Above RODA</label>
            <label class="print-cols-option"><input type="radio" name="list-city-placement" value="under-roda"${city === 'under-roda' ? ' checked' : ''}/> Under RODA</label>
            <label class="print-cols-option"><input type="radio" name="list-city-placement" value="above"${city === 'above' ? ' checked' : ''}/> Above both (wide)</label>
            <label class="print-cols-option"><input type="radio" name="list-city-placement" value="below"${city === 'below' ? ' checked' : ''}/> Below both (wide)</label>
        </div>`;
    syncListLayoutPopupCityOptions(popup);
    popup.hidden = false;
}

function applyListLayoutPopup({ close = false } = {}) {
    const popup = document.getElementById('list-layout-popup');
    if (!popup) return;
    const mode = popup.querySelector('input[name="list-layout-mode"]:checked')?.value;
    const city = popup.querySelector('input[name="list-city-placement"]:checked')?.value;
    listSplitColumns = mode === 'split';
    if (
        city === 'above-roda'
        || city === 'under-roda'
        || city === 'above'
        || city === 'below'
    ) {
        listCityPlacement = city;
    }
    saveStandaloneBusState();
    if (close) closeListLayoutPopup();
    syncListLayoutButton();
    syncListLayoutPopupCityOptions(popup);
    if (currentLayoutMode === 'list') filterAndRenderEngine();
}

function wireListLayoutPicker() {
    const popup = document.getElementById('list-layout-popup');
    if (!popup || popup.dataset.wired === '1') return;
    popup.dataset.wired = '1';
    popup.addEventListener('click', (event) => {
        event.stopPropagation();
    });
    popup.addEventListener('change', (event) => {
        if (!(event.target instanceof HTMLInputElement)) return;
        applyListLayoutPopup();
    });
}


function getAppStylesheetHref() {
    const existing = document.querySelector('link[rel="stylesheet"][href*="styles.css"]');
    if (existing?.href) return existing.href;
    try {
        return new URL('src/css/styles.css', window.location.href).href;
    } catch (error) {
        return 'src/css/styles.css';
    }
}

function buildBusScheduleRegionTableSection(title, rows, bandClass, { includeStar = false, forPrint = false, leanColumns = false, legend = '' } = {}) {
    let columns = (activeScopeConfig?.tableColumns || []).filter(
        (col) => !col.visibilityToggleId || !!fieldVisibility[col.visibilityToggleId]
    );
    if (forPrint) {
        columns = columns.filter((col) => isPrintTableColumnEnabled(col));
        columns = columns.filter((col) => printColumnHasContent(col, rows));
        // Side-by-side sections only: Dest + times so Out/Return can flex.
        if (leanColumns) {
            const keep = new Set(['destination', 'outbound', 'return', 'day']);
            columns = columns.filter((col) => keep.has(col.id));
        }
    } else {
        columns = columns.filter((col) => isTableViewColumnEnabled(col));
    }
    // Combined East: Day column is redundant (band + time marks carry the meaning).
    if (legend && getEastTableDayBands() === 'combined') {
        columns = columns.filter((col) => col.id !== 'day');
    }
    if (!columns.length) return '';

    const starHeader = includeStar ? '<th class="col-star" aria-label="Starred">★</th>' : '';
    const headers = columns.map((column) => {
        const cls = printColClass(column);
        return `<th class="${cls}">${escapeHtml(column.label || '')}</th>`;
    }).join('');
    const shownLegend = String(legend || '').trim() || busMarksLegendText(rows);
    const legendHtml = shownLegend
        ? `<div class="bus-table-band-legend">${escapeHtml(shownLegend)}</div>`
        : '';

    if (!rows.length) {
        if (forPrint) {
            return `<section class="bus-print-table-section">
            <h2 class="bus-print-table-band ${escapeHtml(bandClass)}">${escapeHtml(title)}</h2>
            ${legendHtml}
            <div class="tt-empty">No routes</div>
        </section>`;
        }
        return `<section class="bus-print-table-section">
            <div class="bus-table-sticky-head">
                <h2 class="bus-print-table-band ${escapeHtml(bandClass)}">${escapeHtml(title)}</h2>
                ${legendHtml}
            </div>
            <div class="tt-empty">No routes</div>
        </section>`;
    }

    const body = rows.map((row) => {
        const rowClass = getBusTableRowClass(row);
        const starCell = includeStar
            ? `<td class="col-star">${renderBusFavButtonHtml(row)}</td>`
            : '';
        const cells = columns.map((column) => {
            const content = column.render ? column.render(row) : escapeHtml(String(row[column.field] || ''));
            return `<td class="${printColClass(column)}">${content}</td>`;
        }).join('');
        return `<tr class="${escapeHtml(rowClass)}">${starCell}${cells}</tr>`;
    }).join('');

    const tableClass = `flat-data-table bus-print-table${includeStar ? ' has-star-col' : ''}`;
    if (forPrint) {
        return `<section class="bus-print-table-section">
        <h2 class="bus-print-table-band ${escapeHtml(bandClass)}">${escapeHtml(title)}</h2>
        ${legendHtml}
        <div class="table-responsive-wrapper">
            <table class="${tableClass}">
                <thead><tr>${starHeader}${headers}</tr></thead>
                <tbody>${body}</tbody>
            </table>
        </div>
    </section>`;
    }

    // Screen: one sticky block (band + col headers) so nothing peeks between them.
    return `<section class="bus-print-table-section">
        <div class="bus-table-sticky-head">
            <h2 class="bus-print-table-band ${escapeHtml(bandClass)}">${escapeHtml(title)}</h2>
            ${legendHtml}
            <div class="bus-table-cols-frame">
                <div class="bus-table-sticky-cols">
                    <table class="${tableClass}">
                        <thead><tr>${starHeader}${headers}</tr></thead>
                    </table>
                </div>
                <button type="button" class="bus-table-hscroll-cue" data-dir="right" hidden aria-label="More columns to the right" title="More columns">···›</button>
                <button type="button" class="bus-table-hscroll-cue is-left" data-dir="left" hidden aria-label="More columns to the left" title="More columns">‹···</button>
            </div>
        </div>
        <div class="table-responsive-wrapper">
            <table class="${tableClass}">
                <tbody>${body}</tbody>
            </table>
        </div>
    </section>`;
}

function renderTimetablePills(times, inbound = false, marks = null) {
    let list = normalizeTimeList(times);
    if (fieldVisibility['btn-rem']) {
        list = list.filter((time) => !isTimePassed(time));
    }
    if (!list.length) return '<div class="tt-empty-times">—</div>';
    const markMap = marks && typeof marks === 'object' ? marks : {};
    return list.map((time) => formatBusTimePillHtml(time, {
        inbound,
        mark: markMap[time] || ''
    })).join('');
}

function renderTimetableMiniCard(row, { showDayTag = true } = {}) {
    const title = escapeHtml(row.to || 'Route');
    const day = String(row.day || '').trim();
    const dayLabel = formatBusDayLabel(day, row.region);
    const badges = showDayTag && dayLabel
        ? `<div class="bus-badge-row"><span>${escapeHtml(dayLabel)}</span></div>`
        : '';
    let outTimes = normalizeTimeList(row.timesOut || row.outbound || row.times || []);
    let backTimes = normalizeTimeList(row.timesBack || row.inbound || row.returns || []);
    if (fieldVisibility['btn-rem']) {
        outTimes = outTimes.filter((time) => !isTimePassed(time));
        backTimes = backTimes.filter((time) => !isTimePassed(time));
    }
    if (!outTimes.length && !backTimes.length) {
        if (fieldVisibility['btn-hide-empty-dest']) return '';
    }

    const note = buildBusNotesWithSourceHtml(row);
    const price = formatBusPriceTagHtml(row.price);
    const metaFooter = buildBusRouteMetaFooterHtml(row);

    const regionSlug = String(row.region || '').trim().toLowerCase().replace(/\s+/g, '-') || 'unknown';
    const splitFaliraki = String(row.to || '').trim().toLowerCase() === 'kalithea-faliraki';
    const cardClass = [
        'tt-print-card',
        `region-${regionSlug}`,
        splitFaliraki ? 'region-split-faliraki' : ''
    ].filter(Boolean).join(' ');

    return `<article class="${cardClass}">
      <div class="bus-header">
        <div>
          <div class="bus-route-title">${title}</div>
          ${badges}
        </div>
        ${price}
      </div>
      ${outTimes.length ? `
      <div class="bus-schedule-block">
        <div class="schedule-direction dir-out">${escapeHtml(busDirectionLabels(row).out)}</div>
        <div class="schedule-pills">${renderTimetablePills(outTimes, false, getTimeMarksForBusRow(row).out)}</div>
      </div>` : ''}
      ${backTimes.length ? `
      <div class="bus-schedule-block inbound">
        <div class="schedule-direction dir-in">${escapeHtml(busDirectionLabels(row).back)}</div>
        <div class="schedule-pills">${renderTimetablePills(backTimes, true, getTimeMarksForBusRow(row).back)}</div>
      </div>` : ''}
      ${metaFooter}
      ${note}
    </article>`;
}

function closeModalEngine(event) {
    if (event.target.id !== 'lightbox') return;
    if (document.getElementById('lightbox')?.classList.contains('is-drawer')) {
        closeStandaloneDrawer();
        return;
    }
    document.getElementById('lightbox').style.display = 'none';
}

const IS_LOCAL_TEST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);
if ('serviceWorker' in navigator && IS_LOCAL_TEST) {
    // Local testing (_serve.bat): drop any old worker + caches so edits show on reload.
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
} else if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        const appVer = document.querySelector('meta[name="app-version"]')?.content || '1';
        const swUrl = `./service-worker.js?app=${encodeURIComponent(appVer)}`;
        navigator.serviceWorker.register(swUrl).catch((err) => {
            console.error('Service worker registration failed:', err);
        });
    });
}

document.addEventListener('DOMContentLoaded', bootApp);

window.setTablePageSize = setTablePageSize;
window.setTablePage = setTablePage;
window.setCardsPageSize = setCardsPageSize;
window.loadMoreCards = loadMoreCards;
window.setCardsInteriorMode = setCardsInteriorMode;
window.setCardsMaxColumns = setCardsMaxColumns;
window.setCardsLabelLayout = setCardsLabelLayout;
window.setScopeFilterValue = setScopeFilterValue;
window.toggleBusRouteStar = toggleBusRouteStar;
window.clearStarredBusRoutes = clearStarredBusRoutes;
window.handleSearchInput = handleSearchInput;
window.clearSearchQuery = clearSearchQuery;
window.toggleStarredFilterOnly = toggleStarredFilterOnly;
window.syncSearchClearButton = syncSearchClearButton;
window.saveStandaloneBusState = saveStandaloneBusState;
