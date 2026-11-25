/* Rhodes Bus — print preview + printing (split out of app.js; classic script, globals shared with app.js). */
function getPrintLogoHtml(fileName, className = 'print-logo') {
    const src = escapeHtml(getLogoUrl(fileName));
    return `<img class="${escapeHtml(className)}" src="${src}" alt="" width="36" height="36" />`;
}

function getPrintQrHtml() {
    return getPrintLogoHtml('site-qr.png', 'print-qr');
}

function buildPrintMastheadHtml(sections) {
    const list = Array.isArray(sections) ? sections.filter(Boolean) : [];
    const keys = [...new Set(list.map((s) => s.regionKey).filter(Boolean))];
    let logoHtml;
    if (keys.length === 1 && keys[0] === 'east') {
        logoHtml = getPrintLogoHtml('EAST.png');
    } else if (keys.length === 1 && keys[0] === 'west') {
        logoHtml = getPrintLogoHtml('WEST.png');
    } else {
        logoHtml = getPrintLogoHtml('LOGO.png');
    }
    return `<div class="tt-page-masthead">${logoHtml}${getPrintQrHtml()}</div>`;
}

function getTimetablePrintRecords() {
    if (activeDataLoadError) return [];
    const skipRegionDay = shouldSkipBusRegionDayFilters();
    return activeDataset.filter((row) => matchesRowFilters(row, {
        skipDay: skipRegionDay,
        skipRegion: skipRegionDay
    }));
}

function getBusPrintRecords() {
    const rows = getTimetablePrintRecords();
    return sortBusScheduleRows(rows);
}

function rowMatchesWestPrintDay(rowDay, columnDay) {
    const row = normalizeText(rowDay);
    const col = normalizeText(columnDay);
    if (!row || row === 'all') return col === 'weekdays';
    if (col === 'weekdays') {
        return row !== 'saturday' && row !== 'sunday' && busDayMatchesSelection(rowDay, 'Weekdays');
    }
    if (col === 'saturday') return row === 'saturday';
    if (col === 'sunday') return row === 'sunday';
    return false;
}

function sanitizePrintClone(source) {
    const clone = source.cloneNode(true);
    clone.querySelectorAll(
        '.cards-view-toolbar, .cards-pagination-bar, .card-action-row, .calendar-toolbar-extension, .kanban-toolbar, .timeline-toolbar, .charts-toolbar, .flipbook-controls, .posters-toolbar, .table-view-toolbar, .advanced-table-toolbar, .map-toolbar, .cards-infinite-sentinel, .dashboard-composer-bar, .kanban-lane-snapbar, .scroll-top-fab'
    ).forEach((el) => el.remove());
    clone.querySelectorAll('.profile-card, .layout-masonry-buses, .layout-grid-flow').forEach((el) => {
        el.removeAttribute('style');
    });
    clone.classList.add('print-root');
    return clone;
}

function getPrintOrientation() {
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.printOrientation === 'portrait' || parsed?.printOrientation === 'landscape') {
            return parsed.printOrientation;
        }
    } catch (error) {
        /* ignore */
    }
    return 'landscape';
}

function setPrintOrientation(orientation) {
    const next = orientation === 'portrait' ? 'portrait' : 'landscape';
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.printOrientation = next;
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(parsed));
    } catch (error) {
        /* ignore */
    }
    syncPrintOrientationButtons();
    return next;
}

function getPrintMode() {
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.printMode === 'table' || parsed?.printMode === 'cards') {
            return parsed.printMode;
        }
        // List print removed — fall back if an older session still has it stored.
        if (parsed?.printMode === 'list') return 'cards';
    } catch (error) {
        /* ignore */
    }
    return 'cards';
}

function setPrintMode(mode) {
    const next = mode === 'table' ? 'table' : 'cards';
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.printMode = next;
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(parsed));
    } catch (error) {
        /* ignore */
    }
    syncPrintModeButtons();
    return next;
}

function getActivePrintRows(mode = getPrintMode()) {
    return mode === 'cards' ? getTimetablePrintRecords() : getBusPrintRecords();
}

function getActivePrintSections(rows) {
    return getBusPrintSections(rows);
}

function getPrintPages() {
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (typeof parsed?.printPages === 'string') return parsed.printPages;
    } catch (error) {
        /* ignore */
    }
    return '';
}

function setPrintPages(spec) {
    const next = String(spec || '').trim();
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.printPages = next;
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(parsed));
    } catch (error) {
        /* ignore */
    }
    return next;
}

function getPrintSectionLayout() {
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.printSectionLayout === 'horizontal' || parsed?.printSectionLayout === 'vertical') {
            return parsed.printSectionLayout;
        }
    } catch (error) {
        /* ignore */
    }
    return 'vertical';
}

function setPrintSectionLayout(layout) {
    const next = layout === 'horizontal' ? 'horizontal' : 'vertical';
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.printSectionLayout = next;
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(parsed));
    } catch (error) {
        /* ignore */
    }
    syncPrintSectionLayoutButtons();
    return next;
}

function syncPrintOrientationButtons() {
    const current = getPrintOrientation();
    document.querySelectorAll('[data-print-orient]').forEach((btn) => {
        const active = btn.getAttribute('data-print-orient') === current;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });
}

function syncPrintModeButtons() {
    const current = getPrintMode();
    document.querySelectorAll('[data-print-mode]').forEach((btn) => {
        const active = btn.getAttribute('data-print-mode') === current;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    syncPrintColsButtonVisibility();
}

function syncPrintColsButtonVisibility() {
    const wrap = document.getElementById('print-cols-wrap') || document.querySelector('.print-cols-wrap');
    const btn = document.getElementById('print-cols-btn');
    if (!wrap && !btn) return;
    const show = getPrintMode() === 'table';
    if (wrap) wrap.hidden = !show;
    if (btn) {
        btn.disabled = !show;
        btn.title = show ? 'Choose print table columns' : 'Cols available in Table print mode';
    }
    if (!show) closePrintColsPopup();
}

function syncPrintSectionLayoutButtons() {
    const current = getPrintSectionLayout();
    document.querySelectorAll('[data-print-section-layout]').forEach((btn) => {
        const active = btn.getAttribute('data-print-section-layout') === current;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
}

function allPrintTableColumnIds() {
    return (activeScopeConfig?.tableColumns || [])
        .map((col) => String(col.id || col.label || '').trim())
        .filter(Boolean);
}

function getPrintTableColumnIds() {
    const all = allPrintTableColumnIds();
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed?.printTableColumns) && parsed.printTableColumns.length) {
            if (!all.length) {
                return parsed.printTableColumns.map((id) => String(id || '').trim()).filter(Boolean);
            }
            const allowed = new Set(all);
            const picked = parsed.printTableColumns
                .map((id) => String(id || '').trim())
                .filter((id) => allowed.has(id));
            if (picked.length) {
                // Surface new From column when Destination was already selected for print.
                if (allowed.has('from') && !picked.includes('from') && picked.includes('destination')) {
                    const destIdx = picked.indexOf('destination');
                    picked.splice(destIdx, 0, 'from');
                }
                return picked;
            }
        }
    } catch (error) {
        /* ignore */
    }
    return all.slice();
}

function setPrintTableColumnIds(ids) {
    const allowed = new Set(allPrintTableColumnIds());
    const next = (Array.isArray(ids) ? ids : [])
        .map((id) => String(id || '').trim())
        .filter((id) => allowed.has(id));
    const payloadIds = next.length ? next : allPrintTableColumnIds();
    try {
        const raw = window.localStorage.getItem(STANDALONE_BUS_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.printTableColumns = payloadIds;
        window.localStorage.setItem(STANDALONE_BUS_STATE_KEY, JSON.stringify(parsed));
    } catch (error) {
        /* ignore */
    }
    return payloadIds;
}

function isPrintTableColumnEnabled(column) {
    const id = String(column?.id || column?.label || '').trim();
    if (!id) return true;
    return getPrintTableColumnIds().includes(id);
}

function defaultPrintPagesSpec(sectionCount) {
    const n = Math.max(0, Number(sectionCount) || 0);
    return Array.from({ length: n }, (_, i) => String(i + 1)).join(',');
}

function parsePrintPageGroups(spec, sectionCount) {
    const count = Math.max(0, Number(sectionCount) || 0);
    const defaults = Array.from({ length: count }, (_, i) => [i + 1]);
    if (!count) return [];
    const raw = String(spec || '').trim();
    if (!raw) return defaults;

    const expandPart = (part) => {
        const t = String(part || '').trim();
        if (!t) return [];
        const m = t.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
        if (!m) return [];
        let a = Number.parseInt(m[1], 10);
        let b = m[2] ? Number.parseInt(m[2], 10) : a;
        if (!Number.isFinite(a) || !Number.isFinite(b)) return [];
        if (a > b) {
            const tmp = a;
            a = b;
            b = tmp;
        }
        const out = [];
        for (let n = a; n <= b; n += 1) {
            if (n >= 1 && n <= count) out.push(n);
        }
        return out;
    };

    const groups = [];
    const used = new Set();
    raw.split(',').forEach((token) => {
        const t = String(token || '').trim();
        if (!t) return;
        const group = [];
        // "1+3" or "1-2+4" — + joins parts onto one sheet; - expands a range inside a part.
        t.split('+').forEach((part) => {
            expandPart(part).forEach((n) => {
                if (used.has(n)) return;
                used.add(n);
                group.push(n);
            });
        });
        if (group.length) groups.push(group);
    });
    return groups.length ? groups : defaults;
}

function assertPrintPageGroupsSelfCheck() {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    console.assert(same(parsePrintPageGroups('1,2,3-4', 5), [[1], [2], [3, 4]]), 'pages 1,2,3-4');
    console.assert(same(parsePrintPageGroups('1-2,3-4,5', 5), [[1, 2], [3, 4], [5]]), 'pages 1-2,3-4,5');
    console.assert(same(parsePrintPageGroups('1-3,4,5', 5), [[1, 2, 3], [4], [5]]), 'pages 1-3,4,5');
    console.assert(same(parsePrintPageGroups('1+3', 5), [[1, 3]]), 'pages 1+3');
    console.assert(same(parsePrintPageGroups('1+3,2+4', 5), [[1, 3], [2, 4]]), 'pages 1+3,2+4');
    console.assert(same(parsePrintPageGroups('1-2+4', 5), [[1, 2, 4]]), 'pages 1-2+4');
    console.assert(same(parsePrintPageGroups('', 3), [[1], [2], [3]]), 'pages default');
}

function getBusPrintSections(dataset) {
    const rows = Array.isArray(dataset) ? dataset : [];
    const sections = [];
    const eastCombined = getEastTableDayBands() === 'combined';

    const east = rows.filter((row) => normalizeText(row.region) === 'east');
    if (east.length) {
        if (eastCombined) {
            sections.push({
                title: 'East · Every day',
                bandClass: 'east',
                regionKey: 'east',
                legend: (typeof busMarksLegendText === 'function' && busMarksLegendText(section.rows)) || ' ',
                rows: collapseEastRowsForTable(east)
            });
        } else {
            ['weekdays', 'saturday', 'sunday'].forEach((band) => {
                const bandRows = sortBusScheduleRowsWithinBand(east.filter((row) => getBusDayBand(row) === band));
                if (!bandRows.length) return;
                sections.push({
                    title: `East · ${getBusDayBandSectionLabel('east', band)}`,
                    bandClass: 'east',
                    regionKey: 'east',
                    rows: bandRows
                });
            });
        }
    }

    const west = rows.filter((row) => normalizeText(row.region) === 'west');
    [
        { label: 'Mon–Fri', key: 'Weekdays' },
        { label: 'Saturday', key: 'Saturday' },
        { label: 'Sunday', key: 'Sunday' }
    ].forEach(({ label, key }) => {
        const dayRows = west.filter((row) => rowMatchesWestPrintDay(row.day, key));
        if (!dayRows.length) return;
        sections.push({
            title: `West · ${label}`,
            bandClass: 'west',
            regionKey: 'west',
            rows: sortBusScheduleRowsWithinBand(dayRows)
        });
    });

    const other = rows.filter((row) => {
        const region = normalizeText(row.region);
        return region && region !== 'east' && region !== 'west';
    });
    if (other.length) {
        sections.push({
            title: 'Other',
            bandClass: '',
            regionKey: 'other',
            rows: sortBusScheduleRowsWithinBand(other)
        });
    }

    return sections;
}

function renderPrintCardsSectionBody(section) {
    const showDayTag = section.regionKey === 'east';
    const cards = (section.rows || [])
        .map((row) => renderTimetableMiniCard(row, { showDayTag }))
        .filter(Boolean)
        .join('');
    const bandClass = section.regionKey === 'east' ? ' tt-band-east' : '';
    return `<div class="tt-section">
<div class="tt-band-title${bandClass}">${escapeHtml(section.title)}</div>
<div class="tt-pack">${cards || '<div class="tt-empty">No routes</div>'}</div>
</div>`;
}

function renderPrintTableSectionBody(section, { leanColumns = false } = {}) {
    return buildBusScheduleRegionTableSection(
        section.title,
        section.rows || [],
        section.bandClass || '',
        { forPrint: true, leanColumns, legend: section.legend || '' }
    );
}

function buildGroupedPrintPagesHtml(sections, pagesSpec, renderSectionBody, sectionLayout = getPrintSectionLayout()) {
    const layout = sectionLayout === 'horizontal' ? 'horizontal' : 'vertical';
    const groups = parsePrintPageGroups(pagesSpec, sections.length);
    return groups.map((group, index) => {
        const secs = group.map((n) => sections[n - 1]).filter(Boolean);
        const leanColumns = layout === 'horizontal' && secs.length > 1;
        const bodies = secs.map((section) => renderSectionBody(section, { leanColumns })).join('');
        const masthead = buildPrintMastheadHtml(secs);
        const cols = Math.min(4, Math.max(1, secs.length));
        const inner = leanColumns
            ? `<div class="tt-sections-row" data-cols="${cols}">${bodies}</div>`
            : bodies;
        return buildPrintPageHtml(`group-${index + 1}`, masthead, inner);
    }).join('');
}

function splitPrintHtmlDocument(html) {
    const styleMatch = String(html).match(/<style>([\s\S]*?)<\/style>/i);
    const bodyMatch = String(html).match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return {
        style: styleMatch ? styleMatch[1] : '',
        body: bodyMatch ? bodyMatch[1] : html
    };
}

function buildPrintDocumentHtml(mode = getPrintMode(), orientation = getPrintOrientation(), pagesSpec = getPrintPages()) {
    const nextMode = mode === 'table' ? 'table' : 'cards';
    const rows = getActivePrintRows(nextMode);
    if (nextMode === 'cards') return buildTimetablePrintHtml(rows, orientation, pagesSpec);
    return buildBusTablePrintHtml(rows, orientation, pagesSpec);
}

function getPrintPageMetrics(orientation = getPrintOrientation()) {
    const landscape = orientation !== 'portrait';
    return {
        orientation: landscape ? 'landscape' : 'portrait',
        pageSize: landscape ? 'A4 landscape' : 'A4 portrait',
        paperWidthMm: landscape ? 297 : 210,
        paperHeightMm: landscape ? 210 : 297,
        marginMm: 5,
        cardCols: landscape ? 4 : 3,
        // Grid columns — fill the full page width left→right (not CSS multi-column).
        eastCols: landscape ? 7 : 5,
        westInnerCols: landscape ? 2 : 2
    };
}

function getBusTablePrintCss(metrics) {
    return `@page { size: ${metrics.pageSize}; margin: ${metrics.marginMm}mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; background: #fff; color: #0f172a;
  font-family: Arial, Helvetica, sans-serif; font-size: 8.5pt;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.tt-sheet { width: 100%; }
.tt-page {
  width: 100%;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}
.tt-page:last-child { page-break-after: auto; break-after: auto; }
.tt-page-inner { width: 100%; }
.tt-page-masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 4px;
}
.tt-page-masthead .print-logo {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
}
.tt-page-masthead .print-qr {
  display: block;
  width: 48px;
  height: 48px;
  object-fit: contain;
  margin-left: auto;
}
.print-brand { display: none; }
.bus-print-table-section { margin: 0 0 6px; page-break-inside: avoid; }
.tt-section + .tt-section,
.bus-print-table-section + .bus-print-table-section { margin-top: 8px; }
.tt-sections-row {
  display: grid;
  gap: 6px;
  width: 100%;
  align-items: start;
}
.tt-sections-row[data-cols="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.tt-sections-row[data-cols="3"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.tt-sections-row[data-cols="4"] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.tt-sections-row > .tt-section,
.tt-sections-row > .bus-print-table-section {
  min-width: 0;
  margin-top: 0 !important;
}
.tt-sections-row .tt-pack {
  column-count: 1;
}
.bus-meta-footer {
  margin-top: 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  text-align: center;
}
.bus-meta-chip,
.bus-route-stops {
  font-size: 5pt;
  line-height: 1.25;
  color: #64748b;
}
.bus-print-table-band {
  margin: 0 0 4px;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 8pt;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  text-align: center;
  color: #fff;
  background: #2563eb;
}
.bus-print-table-band.east { background: #ea580c; }
.bus-print-table-band.west { background: #2563eb; }
.table-responsive-wrapper { overflow: visible; width: 100%; }
.flat-data-table.bus-print-table { width: 100%; max-width: 100%; border-collapse: collapse; table-layout: fixed; }
.bus-print-table th.col-fit-cell,
.bus-print-table td.col-fit-cell { white-space: nowrap; width: 6%; }
.bus-print-table th.col-from,
.bus-print-table td.col-from {
  width: 8%;
  white-space: normal;
  word-break: normal;
  overflow-wrap: normal;
  hyphens: none;
}
.bus-print-table th.col-destination,
.bus-print-table td.col-destination {
  width: 12%;
  white-space: normal;
  word-break: normal;
  overflow-wrap: normal;
  hyphens: none;
}
.tt-sections-row .bus-print-table th.col-from,
.tt-sections-row .bus-print-table td.col-from { width: 12%; }
.tt-sections-row .bus-print-table th.col-destination,
.tt-sections-row .bus-print-table td.col-destination { width: 22%; }
.bus-print-table th.col-day,
.bus-print-table td.col-day { width: 9%; white-space: nowrap; }
.bus-print-table th.col-distance,
.bus-print-table td.col-distance,
.bus-print-table th.col-est,
.bus-print-table td.col-est,
.bus-print-table th.col-price,
.bus-print-table td.col-price { width: 6%; white-space: nowrap; }
.bus-print-table th.col-notes,
.bus-print-table td.col-notes {
  width: 8%;
  white-space: normal;
  word-break: normal;
  overflow-wrap: break-word;
}
.bus-print-table th.col-outbound,
.bus-print-table th.col-return { white-space: nowrap; }
/* Times flex into leftover width after fixed meta columns. */
.bus-print-table th.col-outbound,
.bus-print-table td.col-outbound,
.bus-print-table th.col-return,
.bus-print-table td.col-return {
  word-break: normal;
  overflow-wrap: break-word;
}
.flat-data-table th {
  background: #f1f5f9; color: #0f172a; font-weight: 700;
  padding: 3px 4px; border: 1px solid #cbd5e1; text-align: left;
}
.flat-data-table th.col-outbound { color: #1e40af; }
.flat-data-table th.col-return { color: #5b21b6; }
.bus-table-time {
  display: inline-block;
  min-width: 2.6em;
  margin: 0 2px 1px 0;
  padding-right: 0.45em;
  position: relative;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-size: 9pt;
  box-sizing: border-box;
}
.bus-table-time.is-pill {
  min-width: 2.35em;
  padding: 0 3px;
  padding-right: 0.5em;
  border-radius: 2px;
  font-weight: 700;
  font-size: 9pt;
  line-height: 1.2;
  background: #eff6ff;
  color: #1e40af;
  text-align: center;
}
.bus-table-time.is-pill.is-inbound {
  background: #f5f3ff;
  color: #5b21b6;
}
.bus-table-time .bus-time-mark {
  position: absolute;
  top: -0.25em;
  right: 0;
  font-size: 0.55em;
  font-weight: 700;
  line-height: 1;
  color: #b45309;
}
.bus-table-time.is-pill .bus-time-mark {
  top: -0.15em;
  right: 1px;
}
.flat-data-table td {
  padding: 3px 4px; border: 1px solid #e2e8f0; vertical-align: top;
  word-break: normal; overflow-wrap: break-word; line-height: 1.25;
}
.flat-data-table tr:nth-child(even) td { background: #fafafa; }
.flat-data-table tr.bus-table-row td:first-child { border-left-width: 3px; border-left-style: solid; }
.flat-data-table tr.region-east td:first-child { border-left-color: #ea580c; }
.flat-data-table tr.region-west td:first-child { border-left-color: #2563eb; }
.flat-data-table tr.region-split-faliraki td:first-child {
  border-left-color: transparent;
  border-image: linear-gradient(180deg, #ea580c 0 50%, #2563eb 50% 100%) 1;
  border-left-width: 3px;
  border-left-style: solid;
}
.tt-empty { color: #94a3b8; font-size: 7pt; text-align: center; padding: 6px; }`;
}

function printColClass(column) {
    const id = column.id || '';
    if (id === 'outbound' || column.label === 'Outbound') return 'col-outbound';
    if (id === 'return' || column.label === 'Return') return 'col-return';
    if (id === 'from') return 'col-from';
    if (id === 'destination') return 'col-destination';
    if (id === 'day') return 'col-day';
    if (id === 'distance') return 'col-distance';
    if (id === 'est_time') return 'col-est';
    if (id === 'price') return 'col-price';
    if (id === 'notes') return 'col-notes';
    return 'col-fit-cell';
}

function printColumnCellText(column, row) {
    const content = column.render ? column.render(row) : escapeHtml(String(row[column.field] || ''));
    return String(content || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function printColumnHasContent(column, rows) {
    const id = column.id || '';
    if (id === 'destination' || id === 'outbound' || id === 'return') return true;
    if (id === 'from') {
        const labels = new Set((rows || []).map((row) => printColumnCellText(column, row)).filter(Boolean));
        // Hide when every row shares one From (typical single-origin filter).
        return labels.size > 1;
    }
    if (id === 'day') {
        const labels = new Set((rows || []).map((row) => printColumnCellText(column, row)).filter(Boolean));
        // Section band already names the day when every row shares one label.
        return labels.size > 1;
    }
    return (rows || []).some((row) => {
        const text = printColumnCellText(column, row);
        if (!text || text === '—' || text === '-') return false;
        if (id === 'price' && /^€?0([.,]0+)?$/.test(text.replace(/\s/g, ''))) return false;
        return true;
    });
}

function buildPrintPageHtml(pageId, mastheadHtml, innerContent) {
    return `<section class="tt-page" data-tt-page="${escapeHtml(pageId)}">
<div class="tt-page-inner">
${mastheadHtml || ''}
${innerContent}
</div>
</section>`;
}

function buildBusTablePrintHtml(dataset, orientation = getPrintOrientation(), pagesSpec = getPrintPages()) {
    const metrics = getPrintPageMetrics(orientation);
    const sections = getBusPrintSections(dataset);
    const pages = buildGroupedPrintPagesHtml(sections, pagesSpec, renderPrintTableSectionBody);

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>\u00A0</title>
<style>${getBusTablePrintCss(metrics)}</style>
</head>
<body>
<div class="tt-sheet">${pages || '<div class="tt-empty">No routes</div>'}</div>
</body>
</html>`;
}

function getCardsPrintCss(cardCount, metrics) {
    const cols = Math.max(2, Math.min(metrics.cardCols, Math.max(1, cardCount || 1)));
    return `@page { size: ${metrics.pageSize}; margin: ${metrics.marginMm}mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; background: #fff;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.print-doc-title { margin: 0 0 6px; font-size: 13px; font-weight: 800; }
.print-brand {
  display: flex;
  align-items: center;
  margin: 0 0 6px;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.print-brand .print-logo,
.print-logo {
  display: block;
  width: 32px;
  height: 32px;
  object-fit: contain;
}
.print-root,
.layout-masonry-buses.print-root,
.print-root.layout-masonry-buses {
  width: 100% !important;
  height: auto !important;
  position: static !important;
  display: grid !important;
  grid-template-columns: repeat(${cols}, minmax(0, 1fr));
  gap: 3mm;
  align-items: start;
}
.print-root .profile-card,
.layout-masonry-buses .profile-card {
  position: static !important;
  left: auto !important;
  top: auto !important;
  right: auto !important;
  bottom: auto !important;
  transform: none !important;
  display: block !important;
  width: 100% !important;
  max-width: 100% !important;
  margin: 0 !important;
  break-inside: avoid;
  page-break-inside: avoid;
  box-shadow: none !important;
}
.card-action-row,
.card-right-qr-wrapper,
.scroll-top-fab,
.schedule-label,
.bus-fav-btn { display: none !important; }
.schedule-direction {
  font-size: 4.8pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.15;
  margin-bottom: 2px;
}
.schedule-direction.dir-out { color: #1e40af; }
.schedule-direction.dir-in { color: #5b21b6; }
.schedule-pills { grid-template-columns: repeat(auto-fill, minmax(28px, 1fr)) !important; }
.bus-pill.passed-grey { opacity: 0.4; }
.profile-card.region-east::before { background: #ea580c !important; }
.profile-card.region-split-faliraki::before {
  background: linear-gradient(90deg, #ea580c 0 50%, #2563eb 50% 100%) !important;
}`;
}

function getFallbackPrintCss(cardCount, metrics) {
    const cols = Math.max(2, Math.min(metrics.cardCols + 1, Math.max(1, cardCount || 1)));
    return `@page { size: ${metrics.pageSize}; margin: ${metrics.marginMm}mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { color: #0f172a; font-family: Arial, sans-serif; font-size: 8pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1 { margin: 0 0 4mm; font-size: 12pt; }
.print-root {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(${cols}, minmax(0, 1fr));
  gap: 2.5mm;
  align-items: start;
}
.profile-card {
  break-inside: avoid; page-break-inside: avoid; display: block; width: 100%;
  margin: 0; padding: 5px; border: 1px solid #cbd5e1; border-radius: 8px;
  background: #fff; position: static !important;
}
.bus-header { display: flex; justify-content: space-between; gap: 4px; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 3px; }
.bus-route-title { font-size: 9pt; font-weight: 800; }
.bus-badge-row { display: flex; flex-wrap: wrap; gap: 2px; font-size: 6pt; color: #64748b; }
.bus-badge-row span { background: #f1f5f9; padding: 0 3px; border-radius: 2px; }
.bus-price-tag { background: #e6ffed; color: #1a7f37; font-weight: 700; padding: 1px 4px; border-radius: 3px; font-size: 7pt; }
.bus-schedule-block { background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 4px; padding: 3px 4px; margin-bottom: 3px; }
.bus-schedule-block.inbound { background: #faf5ff; border-color: #f3e8ff; }
.schedule-label { font-size: 5.5pt; text-transform: uppercase; font-weight: 700; color: #64748b; margin-bottom: 2px; }
.schedule-pills { display: grid; grid-template-columns: repeat(auto-fill, minmax(28px, 1fr)); gap: 1px; }
.bus-pill { text-align: center; padding: 1px 0; border-radius: 2px; font-size: 6pt; font-weight: 600; background: #eff6ff; color: #1e40af; border: 1px solid #dbeafe; }
.bus-pill.inbound { background: #f5f3ff; color: #5b21b6; border-color: #ede9fe; }
.bus-pill.passed-grey { opacity: 0.4; }
.bus-comments { margin-top: 2px; font-size: 5pt; line-height: 1.25; color: #64748b; white-space: pre-line; }
.bus-source-wrap { margin-top: 1px; }
.bus-source-link { font-size: 5pt; font-weight: 600; color: #0f766e; text-decoration: underline; }
.card-action-row, .card-right-qr-wrapper { display: none; }`;
}

function openPrintDocument(title, bodyHtml, cardCount, isTable, options = {}) {
    const metrics = getPrintPageMetrics(options.orientation || getPrintOrientation());
    const safeTitle = escapeHtml(title);
    const isBusTable = Boolean(options.isBusTable) && isTable;
    const useStyledCards = Boolean(options.styledCards) && !isTable;
    const styleHref = getAppStylesheetHref();
    const css = isBusTable
        ? getBusTablePrintCss(metrics)
        : useStyledCards
            ? getCardsPrintCss(cardCount, metrics)
            : getFallbackPrintCss(isTable ? 1 : cardCount, metrics);
    const linkedCss = useStyledCards
        ? `<link rel="stylesheet" href="${escapeHtml(styleHref)}" />`
        : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${useStyledCards || window.__STANDALONE_BUS__ ? '\u00A0' : safeTitle}</title>
${linkedCss}
<style>${css}</style>
</head>
<body>
${window.__STANDALONE_BUS__ || useStyledCards
    ? `<div class="print-brand">${getPrintLogoHtml('LOGO.png')}</div>`
    : `<h1 class="print-doc-title">${safeTitle}</h1>`}
${bodyHtml}
</body>
</html>`;
    writePrintFrame(html, {
        waitForStyles: useStyledCards,
        waitForImages: Boolean(window.__STANDALONE_BUS__ || useStyledCards),
        fitSelector: options.fitSelector || null,
        orientation: options.orientation || getPrintOrientation()
    });
}

function writePrintFrame(html, options = {}) {
    let frame = document.getElementById('print-frame');
    if (!frame) {
        frame = document.createElement('iframe');
        frame.id = 'print-frame';
        frame.setAttribute('aria-hidden', 'true');
        document.body.appendChild(frame);
    }

    const metrics = getPrintPageMetrics(options.orientation || getPrintOrientation());
    const usableW = metrics.paperWidthMm - (2 * metrics.marginMm);
    const usableH = metrics.paperHeightMm - (2 * metrics.marginMm);
    const frameW = Math.max(320, Math.round((usableW * 96) / 25.4));
    const frameH = Math.max(320, Math.round((usableH * 96) / 25.4));
    frame.style.cssText = `position:fixed;left:-12000px;top:0;width:${frameW}px;height:${frameH}px;border:0;opacity:0;pointer-events:none;`;

    const frameWindow = frame.contentWindow;
    const doc = frame.contentDocument || frameWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    const delayMs = (options.waitForStyles || options.waitForImages) ? 200 : 80;
    const runPrint = () => {
        if (options.fitSelector) {
            fitPrintPagesInFrame(doc, options.fitSelector, options.orientation || getPrintOrientation());
        }
        frameWindow.focus();
        frameWindow.print();
    };

    const waitAssets = () => {
        const waits = [];
        if (options.waitForStyles) {
            [...doc.querySelectorAll('link[rel="stylesheet"]')].forEach((link) => {
                if (link.sheet) return;
                waits.push(new Promise((resolve) => {
                    link.addEventListener('load', resolve, { once: true });
                    link.addEventListener('error', resolve, { once: true });
                }));
            });
        }
        if (options.waitForImages) {
            [...doc.images].forEach((img) => {
                if (img.complete) return;
                waits.push(new Promise((resolve) => {
                    img.addEventListener('load', resolve, { once: true });
                    img.addEventListener('error', resolve, { once: true });
                }));
            });
        }
        Promise.all(waits).finally(() => setTimeout(runPrint, delayMs));
    };

    const kick = () => {
        if (!options.waitForStyles && !options.waitForImages) {
            setTimeout(runPrint, delayMs);
            return;
        }
        waitAssets();
    };

    if (doc.readyState === 'complete') kick();
    else frame.onload = kick;
}

function fitPrintPagesInFrame(doc, selector, orientation) {
    fitPrintPagesInRoot(doc, selector, orientation, { setPageWidth: false });
    if (doc.body) {
        doc.body.style.margin = '0';
        doc.body.style.padding = '0';
        doc.documentElement.style.margin = '0';
        doc.documentElement.style.padding = '0';
    }
}

function fitPrintPagesInRoot(root, selector, orientation, { setPageWidth = false } = {}) {
    if (!root) return;
    const metrics = getPrintPageMetrics(orientation);
    const pxPerMm = 96 / 25.4;
    const availW = Math.max(1, (metrics.paperWidthMm - (2 * metrics.marginMm)) * pxPerMm);
    const availH = Math.max(1, (metrics.paperHeightMm - (2 * metrics.marginMm)) * pxPerMm);
    const pages = [...root.querySelectorAll(selector)];

    // Transform scale (not CSS zoom): upscale reflows via narrower width, preview ≈ print.
    const applyZoom = (inner, scale) => {
        const s = Math.max(0.22, Number(scale) || 1);
        if ('zoom' in inner.style) inner.style.zoom = '';
        inner.style.transformOrigin = 'top left';
        if (Math.abs(s - 1) < 0.001) {
            inner.style.transform = 'none';
            inner.style.width = '100%';
            return;
        }
        inner.style.transform = `scale(${s})`;
        inner.style.width = `${100 / s}%`;
    };

    // Binary-search scale with transform applied so upscale can exceed width ratio ≈ 1.
    const measureScale = (inner) => {
        applyZoom(inner, 1);
        const fitAt = (s) => {
            applyZoom(inner, s);
            const visualW = inner.scrollWidth * s;
            const visualH = inner.scrollHeight * s;
            return visualW <= availW * 1.002 && visualH <= availH * 1.002;
        };
        if (!fitAt(1)) {
            let lo = 0.22;
            let hi = 1;
            for (let i = 0; i < 10; i++) {
                const mid = (lo + hi) / 2;
                if (fitAt(mid)) lo = mid;
                else hi = mid;
            }
            applyZoom(inner, 1);
            return Math.max(0.22, lo * 0.98);
        }
        let lo = 1;
        let hi = 1.75;
        let best = 1;
        for (let i = 0; i < 10; i++) {
            const mid = (lo + hi) / 2;
            if (fitAt(mid)) {
                best = mid;
                lo = mid;
            } else {
                hi = mid;
            }
        }
        applyZoom(inner, 1);
        return Math.max(0.22, best * 0.98);
    };

    const optimizeMasonryPacks = (pageRoot, inner) => {
        const packs = [...pageRoot.querySelectorAll('.tt-pack')];
        if (!packs.length) return measureScale(inner);

        let bestScale = 0;
        let bestCols = metrics.eastCols;
        const minCols = 3;
        const maxCols = Math.max(minCols, metrics.orientation === 'landscape' ? 9 : 7);

        for (let cols = minCols; cols <= maxCols; cols++) {
            packs.forEach((pack) => {
                pack.style.columnCount = String(cols);
            });
            applyZoom(inner, 1);
            const scale = measureScale(inner);
            if (scale > bestScale + 0.002 || (Math.abs(scale - bestScale) <= 0.002 && cols < bestCols)) {
                bestScale = scale;
                bestCols = cols;
            }
        }

        packs.forEach((pack) => {
            pack.style.columnCount = String(bestCols);
        });
        return Math.max(0.22, bestScale);
    };

    pages.forEach((page, index) => {
        const inner = page.querySelector('.tt-page-inner') || page;
        if ('zoom' in inner.style) inner.style.zoom = '';
        inner.style.transform = 'none';
        inner.style.width = '100%';

        page.style.cssText = '';
        page.style.boxSizing = 'border-box';
        page.style.width = setPageWidth ? `${availW}px` : '100%';
        page.style.maxWidth = setPageWidth ? `${availW}px` : '';
        page.style.height = `${availH}px`;
        page.style.overflow = 'hidden';
        page.style.pageBreakAfter = index === pages.length - 1 ? 'auto' : 'always';
        page.style.breakAfter = index === pages.length - 1 ? 'auto' : 'page';
        if (setPageWidth) {
            page.style.marginLeft = 'auto';
            page.style.marginRight = 'auto';
            page.style.background = '#fff';
        }

        const westPacks = page.querySelectorAll('.tt-west-col .tt-pack');
        const tableSection = page.querySelector('.bus-print-table');
        const packs = page.querySelectorAll('.tt-pack');

        if (tableSection) {
            applyZoom(inner, Math.max(0.22, measureScale(inner)));
        } else if (westPacks.length) {
            let bestScale = 0;
            let bestInnerCols = 1;
            const maxInnerCols = metrics.orientation === 'landscape' ? 4 : 3;
            for (let cols = 1; cols <= maxInnerCols; cols++) {
                westPacks.forEach((pack) => {
                    pack.style.columnCount = String(cols);
                });
                applyZoom(inner, 1);
                const scale = measureScale(inner);
                if (scale > bestScale + 0.002) {
                    bestScale = scale;
                    bestInnerCols = cols;
                }
            }
            westPacks.forEach((pack) => {
                pack.style.columnCount = String(bestInnerCols);
            });
            applyZoom(inner, Math.max(0.22, bestScale));
        } else if (packs.length) {
            const scale = optimizeMasonryPacks(page, inner);
            applyZoom(inner, scale);
        } else {
            applyZoom(inner, Math.max(0.22, measureScale(inner)));
        }

        page.style.height = `${availH}px`;
        page.style.overflow = 'hidden';
    });
}

function triggerBusTablePrint() {
    const rows = getBusPrintRecords();
    if (!rows.length) {
        alert('No schedule data to print.');
        return;
    }
    const orientation = getPrintOrientation();
    try {
        writePrintFrame(buildBusTablePrintHtml(rows, orientation, getPrintPages()), {
            fitSelector: '.tt-page',
            orientation,
            waitForImages: true
        });
    } catch (error) {
        alert(error.message || String(error));
    }
}

function triggerSystemPrint() {
    const title = document.getElementById('canvas-title')?.textContent || document.title;
    const isBusTable = activeScope === 'bus_schedule' && currentLayoutMode === 'table';
    const isBusCards = activeScope === 'bus_schedule' && currentLayoutMode === 'cards';

    try {
        let bodyHtml;
        let cardCount = 0;
        let isTable = isBusTable;

        if (isBusTable) {
            const orientation = getPrintOrientation();
            writePrintFrame(buildBusTablePrintHtml(getBusPrintRecords(), orientation, getPrintPages()), {
                fitSelector: '.tt-page',
                orientation,
                waitForImages: true
            });
            return;
        } else if (isBusCards) {
            flattenLiveMasonryLayout();
            const source = getActiveViewElement();
            if (!source) {
                alert('Nothing to print in the current view.');
                return;
            }
            const clone = sanitizePrintClone(source);
            bodyHtml = clone.outerHTML;
            cardCount = clone.querySelectorAll('.profile-card').length;
        } else {
            const source = getActiveViewElement();
            if (!source) {
                alert('Nothing to print in the current view.');
                return;
            }
            const clone = sanitizePrintClone(source);
            isTable = !!clone.querySelector('.flat-data-table');
            if (isTable) clone.classList.add('print-table-root');
            bodyHtml = clone.outerHTML;
            cardCount = clone.querySelectorAll('.profile-card').length;
        }

        openPrintDocument(title, bodyHtml, cardCount, isTable, {
            styledCards: isBusCards && !isTable,
            isBusTable,
            orientation: getPrintOrientation()
        });
        if (isBusCards) scheduleBusMasonryRelayout();
    } catch (error) {
        alert(error.message || String(error));
    }
}

function getTimetablePrintCss(metrics) {
    // Self-contained styles (do NOT link app styles.css — its @page { margin: 10mm }
    // fights full-bleed page boxes and creates blank overflow pages).
    return `@page { size: ${metrics.pageSize}; margin: ${metrics.marginMm}mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; background: #fff; color: #0f172a;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
  font-family: Arial, Helvetica, sans-serif;
}
.tt-sheet { width: 100%; }
.tt-page {
  width: 100%;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}
.tt-page:last-child { page-break-after: auto; break-after: auto; }
.tt-page-inner { width: 100%; }
.tt-band-title {
  background: #1e3a8a;
  color: #fff;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11pt;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 0 0 5px;
  text-align: center;
}
.tt-band-title.tt-band-east {
  background: #ea580c;
}
.tt-page-masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 4px;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.tt-page-masthead .print-logo {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
}
.tt-page-masthead .print-qr {
  display: block;
  width: 48px;
  height: 48px;
  object-fit: contain;
  margin-left: auto;
}
.tt-section + .tt-section { margin-top: 8px; }
.tt-sections-row {
  display: grid;
  gap: 6px;
  width: 100%;
  align-items: start;
}
.tt-sections-row[data-cols="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.tt-sections-row[data-cols="3"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.tt-sections-row[data-cols="4"] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.tt-sections-row > .tt-section {
  min-width: 0;
  margin-top: 0 !important;
}
.tt-sections-row .tt-pack {
  column-count: 1;
}
.tt-print-card .schedule-direction {
  font-size: 5.5pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.15;
  margin-bottom: 2px;
}
.tt-print-card .schedule-direction.dir-out { color: #1e40af; }
.tt-print-card .schedule-direction.dir-in { color: #5b21b6; }
.tt-pack {
  width: 100%;
  column-count: ${metrics.eastCols};
  column-gap: 5px;
  column-fill: balance;
}
.tt-east-groups { width: 100%; }
.tt-day-group { margin: 0 0 6px; }
.tt-day-group .tt-band-title { margin-bottom: 3px; }
.tt-west-wrap {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
  align-items: start;
}
.tt-west-col { min-width: 0; width: 100%; }
.tt-west-col .tt-pack {
  column-count: ${metrics.westInnerCols};
  column-fill: balance;
}
.tt-print-card {
  position: relative;
  display: inline-block;
  width: 100%;
  min-width: 0;
  margin: 0 0 5px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: #fff;
  overflow: hidden;
  break-inside: avoid;
  page-break-inside: avoid;
}
.tt-print-card::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 3px;
  background: #2563eb;
}
.tt-print-card.region-east::before {
  background: #ea580c;
}
.tt-print-card.region-split-faliraki::before {
  background: linear-gradient(90deg, #ea580c 0 50%, #2563eb 50% 100%);
}
.tt-print-card .bus-header {
  display: flex; justify-content: space-between; gap: 4px; align-items: flex-start;
  border-bottom: 1px solid #e2e8f0; padding: 0 0 4px; margin-bottom: 4px;
}
.tt-print-card .bus-route-title { font-size: 9pt; font-weight: 800; color: #0f172a; line-height: 1.15; }
.tt-print-card .bus-badge-row { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 2px; }
.tt-print-card .bus-badge-row span {
  background: #f1f5f9; color: #64748b; font-size: 5.5pt; font-weight: 600;
  padding: 0 3px; border-radius: 2px;
}
.tt-print-card .bus-price-tag {
  background: #e6ffed; color: #1a7f37; font-weight: 700; font-size: 6.5pt;
  padding: 1px 4px; border-radius: 3px; white-space: nowrap;
}
.tt-print-card .bus-schedule-block {
  background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 5px;
  padding: 3px 4px; margin-bottom: 3px;
}
.tt-print-card .bus-schedule-block.inbound { background: #faf5ff; border-color: #f3e8ff; }
.tt-print-card .schedule-pills {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(28px, 1fr));
  gap: 2px;
}
.tt-print-card .bus-pill {
  text-align: center; padding: 1px 0; border-radius: 2px; font-size: 7.5pt; font-weight: 600;
  background: #eff6ff; color: #1e40af; border: 1px solid #dbeafe;
}
.tt-print-card .bus-pill.inbound { background: #f5f3ff; color: #5b21b6; border-color: #ede9fe; }
.tt-print-card .bus-pill.passed-grey { background: #e2e8f0; color: #94a3b8; border-color: #e2e8f0; }
.tt-print-card .bus-comments {
  font-size: 4.5pt; line-height: 1.2; color: #64748b; margin-top: 2px; padding-top: 2px;
  border-top: 1px dashed #e2e8f0; font-style: italic; white-space: pre-line;
}
.tt-print-card .bus-source-wrap { margin-top: 1px; }
.tt-print-card .bus-source-link { font-size: 4.5pt; font-weight: 600; color: #0f766e; text-decoration: underline; }
.tt-print-card .bus-meta-footer {
  margin-top: 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  text-align: center;
}
.tt-print-card .bus-meta-chip,
.tt-print-card .bus-route-stops {
  font-size: 4.5pt;
  line-height: 1.2;
  color: #64748b;
}
.tt-empty, .tt-empty-times { color: #94a3b8; font-size: 7pt; }
.tt-meta { margin-top: 4px; font-size: 6pt; color: #64748b; }
.print-brand { display: none; }
.print-logo { display: block; object-fit: contain; }`;
}

function buildTimetablePrintHtml(dataset, orientation = getPrintOrientation(), pagesSpec = getPrintPages()) {
    const metrics = getPrintPageMetrics(orientation);
    const rows = Array.isArray(dataset) ? sortBusScheduleRows(dataset.slice()) : [];
    const sections = getBusPrintSections(rows);
    const pages = sections.length
        ? buildGroupedPrintPagesHtml(sections, pagesSpec, renderPrintCardsSectionBody)
        : buildPrintPageHtml(
            'empty',
            buildPrintMastheadHtml([{ regionKey: 'other' }]),
            '<div class="tt-empty">No routes</div>'
        );

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>\u00A0</title>
<style>${getTimetablePrintCss(metrics)}</style>
</head>
<body>
<div class="tt-sheet">${pages}</div>
</body>
</html>`;
}

function triggerTimetablePrint() {
    const rows = getTimetablePrintRecords();
    if (!rows.length) {
        alert('No schedule data loaded to print.');
        return;
    }
    const orientation = getPrintOrientation();
    try {
        writePrintFrame(buildTimetablePrintHtml(rows, orientation, getPrintPages()), {
            fitSelector: '.tt-page',
            orientation,
            waitForImages: true
        });
    } catch (error) {
        alert(error.message || String(error));
    }
}

function runStandalonePrint(mode) {
    setPrintMode(mode === 'table' ? 'table' : 'cards');
    openPrintPreview();
}

function updatePrintPagesHint(sectionCount, pagesSpec) {
    const hint = document.getElementById('print-pages-hint');
    if (!hint) return;
    const n = Math.max(0, Number(sectionCount) || 0);
    if (!n) {
        hint.textContent = 'No sections to print.';
        return;
    }
    const groups = parsePrintPageGroups(pagesSpec, n);
    const sheetCount = groups.length;
    hint.textContent = `${n} section${n === 1 ? '' : 's'} → ${sheetCount} sheet${sheetCount === 1 ? '' : 's'}. Group with 1,2,3-4 or 1+3 · Stack/Columns arranges multi-section sheets.`;
}

function resetPrintPagesField() {
    const mode = getPrintMode();
    const rows = getActivePrintRows(mode);
    const sectionCount = getActivePrintSections(rows).length;
    const next = defaultPrintPagesSpec(sectionCount);
    const pagesInput = document.getElementById('print-pages-input');
    if (pagesInput) pagesInput.value = next;
    setPrintPages(next);
    fillPrintPreviewSheet();
}

function scopePrintCssForPreview(css) {
    const root = '#print-preview-sheet .print-preview-doc';
    return String(css || '')
        .replace(/html\s*,\s*body\s*\{/gi, `${root} {`)
        .replace(/(^|})\s*body\s*\{/gi, `$1${root} {`)
        .replace(/(^|})\s*html\s*\{/gi, `$1${root} {`);
}

function fillPrintPreviewSheet() {
    const host = document.getElementById('print-preview-sheet');
    if (!host) return false;
    const mode = getPrintMode();
    const orientation = getPrintOrientation();
    const pagesInput = document.getElementById('print-pages-input');
    const pagesSpec = pagesInput ? pagesInput.value : getPrintPages();
    const rows = getActivePrintRows(mode);
    if (!rows.length) {
        host.innerHTML = '<div class="tt-empty">No schedule data loaded to print.</div>';
        updatePrintPagesHint(0, '');
        return false;
    }
    const sectionCount = getActivePrintSections(rows).length;
    if (pagesInput && !String(pagesInput.value || '').trim()) {
        pagesInput.value = defaultPrintPagesSpec(sectionCount);
    }
    const effectiveSpec = pagesInput ? pagesInput.value : pagesSpec;
    updatePrintPagesHint(sectionCount, effectiveSpec);
    const html = buildPrintDocumentHtml(mode, orientation, effectiveSpec);
    const parts = splitPrintHtmlDocument(html);
    const scopedStyle = scopePrintCssForPreview(parts.style);
    host.innerHTML = `<style>${scopedStyle}
#print-preview-sheet .print-preview-doc .tt-page {
  page-break-after: always;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
  border-radius: 2px;
}
#print-preview-sheet .print-preview-doc .tt-page:last-child { page-break-after: auto; }
</style><div class="print-preview-doc">${parts.body}</div>`;
    const docRoot = host.querySelector('.print-preview-doc');
    if (docRoot) {
        // Match system print: same paper box + fitPrintPagesInRoot scaling
        requestAnimationFrame(() => {
            fitPrintPagesInRoot(docRoot, '.tt-page', orientation, { setPageWidth: true });
            // Phone preview: shrink sheets to scroll width; keep left-aligned (no center offset).
            const metrics = getPrintPageMetrics(orientation);
            const pxPerMm = 96 / 25.4;
            const paperW = Math.max(1, (metrics.paperWidthMm - (2 * metrics.marginMm)) * pxPerMm);
            const paperH = Math.max(1, (metrics.paperHeightMm - (2 * metrics.marginMm)) * pxPerMm);
            const viewW = Math.max(1, host.clientWidth || 1);
            const previewScale = Math.min(1, (viewW - 4) / paperW);
            const pages = docRoot.querySelectorAll('.tt-page');
            const pageCount = Math.max(1, pages.length);
            docRoot.style.transformOrigin = 'top left';
            docRoot.style.width = `${paperW}px`;
            docRoot.style.alignItems = 'stretch';
            if (previewScale < 0.999) {
                docRoot.style.transform = `scale(${previewScale})`;
                docRoot.style.marginBottom = `${Math.round(paperH * pageCount * (1 - previewScale) + 24)}px`;
            } else {
                docRoot.style.transform = '';
                docRoot.style.marginBottom = '';
            }
            docRoot.dataset.previewScale = String(previewScale);
        });
    }
    return true;
}

function openPrintPreview() {
    const overlay = document.getElementById('print-preview');
    if (!overlay) {
        if (getPrintMode() === 'cards') triggerTimetablePrint();
        else triggerBusTablePrint();
        return;
    }
    document.body.classList.add('print-preview-open');
    renderInlineFilterPills();
    const pagesInput = document.getElementById('print-pages-input');
    if (pagesInput) {
        const saved = getPrintPages();
        const rows = getActivePrintRows(getPrintMode());
        pagesInput.value = saved || defaultPrintPagesSpec(getActivePrintSections(rows).length);
    }
    syncPrintOrientationButtons();
    syncPrintModeButtons();
    syncPrintSectionLayoutButtons();
    fillPrintPreviewSheet();
    overlay.hidden = false;
    overlay.classList.remove('hidden');
}

function closePrintPreview() {
    const overlay = document.getElementById('print-preview');
    if (!overlay) return;
    overlay.hidden = true;
    overlay.classList.add('hidden');
    document.body.classList.remove('print-preview-open');
    renderInlineFilterPills();
    if (currentLayoutMode !== 'table') {
        filterAndRenderEngine();
    }
}

function printFromPreview() {
    const pagesInput = document.getElementById('print-pages-input');
    if (pagesInput) setPrintPages(pagesInput.value);
    if (getPrintMode() === 'cards') triggerTimetablePrint();
    else triggerBusTablePrint();
}

function closePrintColsPopup() {
    const popup = document.getElementById('print-cols-popup');
    if (popup) popup.hidden = true;
}

function openPrintColsPopup() {
    const popup = document.getElementById('print-cols-popup');
    if (!popup) return;
    if (getPrintMode() !== 'table') {
        closePrintColsPopup();
        return;
    }
    const enabled = new Set(getPrintTableColumnIds());
    const cols = activeScopeConfig?.tableColumns || [];
    const options = cols.map((col) => {
        const id = String(col.id || col.label || '').trim();
        if (!id) return '';
        const checked = enabled.has(id) ? ' checked' : '';
        return `<label class="print-cols-option"><input type="checkbox" data-print-col-id="${escapeHtml(id)}"${checked}/> ${escapeHtml(col.label || id)}</label>`;
    }).filter(Boolean).join('');
    popup.innerHTML = `
        <p class="print-cols-popup-title">Print table columns</p>
        ${options || '<p class="print-cols-popup-title">No columns</p>'}
        <div class="print-cols-popup-actions">
            <button type="button" class="print-pages-reset" data-print-cols-action="all">All</button>
        </div>`;
    popup.hidden = false;
}

function applyPrintColsPopup({ close = false } = {}) {
    const popup = document.getElementById('print-cols-popup');
    if (!popup) return;
    const inputs = [...popup.querySelectorAll('input[data-print-col-id]')];
    const ids = inputs
        .filter((input) => input.checked)
        .map((input) => input.getAttribute('data-print-col-id'))
        .filter(Boolean);
    if (!ids.length) {
        const fallback = inputs[0];
        if (fallback) fallback.checked = true;
        alert('Keep at least one column checked.');
        return;
    }
    setPrintTableColumnIds(ids);
    if (close) closePrintColsPopup();
    fillPrintPreviewSheet();
}

function wireStandalonePrintMenu() {
    const trigger = document.getElementById('master-print');
    const overlay = document.getElementById('print-preview');
    if (!trigger) return;

    syncPrintOrientationButtons();
    syncPrintModeButtons();
    syncPrintSectionLayoutButtons();

    trigger.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openPrintPreview();
    });

    if (!overlay) return;

    document.getElementById('print-preview-close')?.addEventListener('click', (event) => {
        event.preventDefault();
        closePrintColsPopup();
        closePrintPreview();
    });
    document.getElementById('print-preview-print')?.addEventListener('click', (event) => {
        event.preventDefault();
        closePrintColsPopup();
        printFromPreview();
    });

    overlay.querySelectorAll('[data-print-orient]').forEach((item) => {
        item.addEventListener('click', (event) => {
            event.preventDefault();
            setPrintOrientation(item.getAttribute('data-print-orient') || 'landscape');
            fillPrintPreviewSheet();
        });
    });
    overlay.querySelectorAll('[data-print-mode]').forEach((item) => {
        item.addEventListener('click', (event) => {
            event.preventDefault();
            setPrintMode(item.getAttribute('data-print-mode') || 'cards');
            const pagesInput = document.getElementById('print-pages-input');
            const mode = getPrintMode();
            const rows = getActivePrintRows(mode);
            if (pagesInput && !getPrintPages()) {
                pagesInput.value = defaultPrintPagesSpec(getActivePrintSections(rows).length);
            }
            fillPrintPreviewSheet();
        });
    });
    overlay.querySelectorAll('[data-print-section-layout]').forEach((item) => {
        item.addEventListener('click', (event) => {
            event.preventDefault();
            setPrintSectionLayout(item.getAttribute('data-print-section-layout') || 'vertical');
            fillPrintPreviewSheet();
        });
    });

    const pagesInput = document.getElementById('print-pages-input');
    if (pagesInput) {
        let timer = null;
        const applyPages = () => {
            setPrintPages(pagesInput.value);
            fillPrintPreviewSheet();
        };
        pagesInput.addEventListener('change', applyPages);
        pagesInput.addEventListener('input', () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(applyPages, 350);
        });
    }

    document.getElementById('print-pages-reset')?.addEventListener('click', (event) => {
        event.preventDefault();
        resetPrintPagesField();
    });

    document.getElementById('print-cols-btn')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const popup = document.getElementById('print-cols-popup');
        if (popup && !popup.hidden) closePrintColsPopup();
        else openPrintColsPopup();
    });

    const printColsPopup = document.getElementById('print-cols-popup');
    printColsPopup?.addEventListener('click', (event) => {
        event.stopPropagation();
        const action = event.target?.closest?.('[data-print-cols-action]')?.getAttribute('data-print-cols-action');
        if (action === 'all') {
            printColsPopup.querySelectorAll('input[data-print-col-id]').forEach((input) => {
                input.checked = true;
            });
            applyPrintColsPopup();
        }
    });
    printColsPopup?.addEventListener('change', (event) => {
        if (!(event.target instanceof HTMLInputElement)) return;
        if (!event.target.hasAttribute('data-print-col-id')) return;
        applyPrintColsPopup();
    });

    document.addEventListener('click', (event) => {
        if (!event.target.closest?.('.print-cols-wrap')) closePrintColsPopup();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && document.body.classList.contains('print-preview-open')) {
            if (document.getElementById('print-cols-popup') && !document.getElementById('print-cols-popup').hidden) {
                closePrintColsPopup();
                return;
            }
            closePrintPreview();
        }
    });
}

window.triggerSystemPrint = triggerSystemPrint;

window.triggerBusTablePrint = triggerBusTablePrint;

window.triggerTimetablePrint = triggerTimetablePrint;

window.runStandalonePrint = runStandalonePrint;

assertPrintPageGroupsSelfCheck();
