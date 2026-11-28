/* Rhodes Bus — extras (plan 2026-11).
   Classic script loaded after app.js / map.js: wraps a few app.js globals instead of editing them.
   - Day chip defaults to today (Greek public holidays count as Sunday service)
   - "Next bus in N min" + next two departures on each route, next time highlighted
   - "Last return" line, exceptions from the free-text comments turned into data
   - Favourites pinned to the top, stops near me, deep links (?q=)
   - Settings: theme, allow zoom, text size, time-mark style */
(function () {
    'use strict';

    const store = {
        get: (k, d) => (window.RK ? window.RK.store.get(k, d) : d),
        set: (k, v) => window.RK && window.RK.store.set(k, v)
    };

    /* ---------------- Greek public holidays (national) ---------------- */
    function orthodoxEaster(year) {
        // Meeus Julian algorithm, +13 days to Gregorian (valid 1900–2099).
        const a = year % 4, b = year % 7, c = year % 19;
        const d = (19 * c + 15) % 30;
        const e = (2 * a + 4 * b - d + 34) % 7;
        const month = Math.floor((d + e + 114) / 31);
        const day = ((d + e + 114) % 31) + 1;
        const date = new Date(Date.UTC(year, month - 1, day));
        date.setUTCDate(date.getUTCDate() + 13);
        return date;
    }
    const isoUTC = (d) => d.toISOString().slice(0, 10);
    const holidayCache = {};
    function holidaysFor(year) {
        if (holidayCache[year]) return holidayCache[year];
        const easter = orthodoxEaster(year);
        const off = (n) => {
            const d = new Date(easter);
            d.setUTCDate(d.getUTCDate() + n);
            return isoUTC(d);
        };
        holidayCache[year] = {
            [`${year}-01-01`]: "New Year's Day",
            [`${year}-01-06`]: 'Epiphany',
            [off(-48)]: 'Clean Monday',
            [`${year}-03-25`]: 'Independence Day',
            [off(-2)]: 'Good Friday',
            [off(1)]: 'Easter Monday',
            [`${year}-05-01`]: 'Labour Day',
            [off(50)]: 'Whit Monday',
            [`${year}-08-15`]: 'Assumption Day',
            [`${year}-10-28`]: 'Ohi Day',
            [`${year}-12-25`]: 'Christmas Day',
            [`${year}-12-26`]: 'Synaxis of the Theotokos'
        };
        return holidayCache[year];
    }
    function localISO(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function holidayToday() {
        const now = new Date();
        return holidaysFor(now.getFullYear())[localISO(now)] || '';
    }
    window.BusHolidays = { holidaysFor, holidayToday, orthodoxEaster };

    /** The day chip that matches today: holidays run the Sunday timetable. */
    function todayBand() {
        if (holidayToday()) return 'Sunday';
        const dow = new Date().getDay();
        if (dow === 0) return 'Sunday';
        if (dow === 6) return 'Saturday';
        return 'Weekdays';
    }

    const DAY_NAMES = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
    const DOW_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    /* ---------------- Exceptions as data ---------------- */
    function parseDayList(text) {
        return (String(text).match(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi) || [])
            .map((m) => DAY_NAMES[m.slice(0, 3).toLowerCase()])
            .filter(Boolean);
    }
    /** Turn "except Saturday", "Mon/Wed/Fri only", "ONLY EVERY MONDAY" into row.exceptDays / row.onlyDays. */
    function normalizeExceptions(row) {
        if (!row || row.__bxExceptions) return row;
        row.__bxExceptions = true;
        let c = String(row.comments || '');
        const except = c.match(/except\s+((?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*[\s,/&and]*)+)/i);
        if (except) {
            row.exceptDays = parseDayList(except[1]);
            c = c.replace(except[0], '');
        }
        const only = c.match(/only\s+every\s+((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)|((?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*\/?\s*)+)\s+only/i);
        if (only) {
            row.onlyDays = parseDayList(only[1] || only[2]);
            c = c.replace(only[0], '');
        }
        row.comments = c.replace(/^[\s;,.]+|[\s;,]+$/g, '').replace(/\s*;\s*;\s*/g, '; ');
        return row;
    }
    function rowRunsToday(row) {
        const today = DOW_KEYS[new Date().getDay()];
        if (row.onlyDays && row.onlyDays.length && !row.onlyDays.includes(today)) return false;
        return true;
    }
    function hasMark(row, mark) {
        return [row.timesOutMarks, row.timesBackMarks].some((m) => m && Object.values(m).includes(mark));
    }
    /** Saturday timetable on screen: the day chip says Saturday (or "all" on a Saturday). */
    function saturdayView() {
        const day = String((window.activeFilterState || activeFilterState || {}).day || '').toLowerCase();
        if (day === 'saturday') return true;
        return (!day || day === 'all') && todayBand() === 'Saturday';
    }
    /** Weekday timetable for today on Tue–Fri: "M" (Mondays only) times are not running. */
    function notMondayView() {
        const day = String((window.activeFilterState || activeFilterState || {}).day || '').toLowerCase();
        const dow = new Date().getDay();
        return dow >= 2 && dow <= 5 && todayBand() === 'Weekdays' && (!day || day === 'all' || day === 'weekdays');
    }
    function markOffToday(mark) {
        if (mark === 'nosaturday') return todayBand() === 'Saturday';
        if (mark === 'monday') return new Date().getDay() !== 1 || !!holidayToday();
        return false;
    }
    function syncDayAttr() {
        document.body.toggleAttribute('data-bx-saturday', saturdayView());
        document.body.toggleAttribute('data-bx-notmonday', notMondayView());
    }
    function exceptionNote(row) {
        const parts = [];
        // The day label already says e.g. "Tue-Thu"; only add "Mon only" when the label says every day.
        const everyDay = !row.day || String(row.day).toLowerCase() === 'all';
        if (row.onlyDays && row.onlyDays.length && everyDay) parts.push(`${row.onlyDays.join('/')} only`);
        const marked = hasMark(row, 'nosaturday') || hasMark(row, 'monday');
        if (hasMark(row, 'nosaturday')) parts.push(typeof timeMarkTitle === 'function' ? timeMarkTitle('nosaturday') : '* not on Saturday');
        if (hasMark(row, 'monday')) parts.push('M Mondays only');
        if (!marked && row.exceptDays && row.exceptDays.length) parts.push(`some times not ${row.exceptDays.join('/')}`);
        return parts.join(' · ');
    }

    /* ---------------- Time helpers ---------------- */
    function minutesOf(t) {
        const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    }
    function nowMinutes() {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes();
    }
    /** Is the selected day chip "today"? (Holidays = Sunday.) */
    function viewingToday() {
        const day = String((window.activeFilterState || activeFilterState || {}).day || '').toLowerCase();
        return !day || day === 'all' || day === todayBand().toLowerCase();
    }
    function upcomingTimes(list) {
        const now = nowMinutes();
        return (list || [])
            .map((t) => ({ t, m: minutesOf(t) }))
            .filter((x) => x.m != null && x.m >= now)
            .sort((a, b) => a.m - b.m);
    }
    function inText(mins) {
        if (mins <= 0) return 'now';
        if (mins < 60) return `in ${mins} min`;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `in ${h}h${m ? ` ${String(m).padStart(2, '0')}m` : ''}`;
    }

    /* ---------------- Row decoration ---------------- */
    function nextLineFor(row) {
        if (!viewingToday()) return null;
        if (!rowRunsToday(row)) return { text: 'Not running today', cls: 'is-none' };
        const outMarks = row.timesOutMarks || {};
        const out = upcomingTimes(normalizeTimeList(row.timesOut || row.outbound || row.times || [])
            .filter((t) => !markOffToday(outMarks[t])));
        if (!out.length) return { text: 'No more departures today', cls: 'is-none' };
        const first = out[0];
        const soon = first.m - nowMinutes();
        const two = out.slice(0, 2).map((x) => x.t).join(' · ');
        return { text: `Next ${two}`, when: inText(soon), cls: soon <= 15 ? 'is-soon' : '', next: first.t };
    }
    function lastReturn(row) {
        const backMarks = row.timesBackMarks || {};
        const back = normalizeTimeList(row.timesBack || row.inbound || row.returns || [])
            .filter((t) => !(viewingToday() && markOffToday(backMarks[t])))
            .map((t) => ({ t, m: minutesOf(t) }))
            .filter((x) => x.m != null && x.m >= 4 * 60) // ignore after-midnight runs
            .sort((a, b) => a.m - b.m);
        return back.length ? back[back.length - 1].t : '';
    }
    function markPills(root, nextTime) {
        root.querySelectorAll('.bus-pill, .bus-table-time').forEach((pill) => {
            const t = (pill.firstChild && pill.firstChild.textContent || pill.textContent || '').trim().slice(0, 5);
            pill.classList.toggle('bx-is-next', !!nextTime && t === nextTime && !pill.classList.contains('inbound') && !pill.classList.contains('is-inbound'));
        });
    }
    function decorate(el, row) {
        if (!el || !row) return;
        syncDayAttr();
        normalizeExceptions(row);
        el.__bxRow = row;
        const main = el.querySelector('.bus-list-row-main');
        const dayEl = el.querySelector('.bus-list-row-day');
        const note = exceptionNote(row);
        if (dayEl && note && !dayEl.querySelector('.bx-ex')) {
            dayEl.insertAdjacentHTML('beforeend', ` <span class="bx-ex" title="${escapeAttr(note)}">· ${escapeHtml(note)}</span>`);
        }
        const info = nextLineFor(row);
        let line = el.querySelector('.bx-next');
        if (info && main) {
            if (!line) {
                line = document.createElement('span');
                line.className = 'bx-next';
                main.appendChild(line);
            }
            line.className = `bx-next ${info.cls || ''}`.trim();
            line.innerHTML = `${escapeHtml(info.text)}${info.when ? ` <strong>${escapeHtml(info.when)}</strong>` : ''}`;
        } else if (line) {
            line.remove();
        }
        markPills(el, info && info.next);
        el.__bxNext = info && info.next;
        if (!el.__bxObserver && typeof MutationObserver !== 'undefined') {
            // Expanding / resizing re-renders the pills (column sync): mark the next one again.
            el.__bxObserver = new MutationObserver(() => markPills(el, el.__bxNext));
            el.__bxObserver.observe(el, { childList: true, subtree: true });
        }
        const body = el.querySelector('.bus-list-row-body, .bus-schedule-dirs')?.closest('.bus-list-row-body') || el.querySelector('.bus-list-row-body');
        if (body && !body.querySelector('.bx-row-extra')) {
            const last = lastReturn(row);
            const meta = body.querySelector(':scope > .bus-meta-footer');
            const extra = document.createElement('div');
            extra.className = 'bx-row-extra';
            if (last) extra.innerHTML = `<span class="bx-last">Last bus back <strong>${escapeHtml(last)}</strong></span>`;
            if (meta) extra.appendChild(meta);
            if (last || meta) body.appendChild(extra);
        }
    }
    function refreshAll() {
        document.querySelectorAll('.bus-list-row').forEach((el) => {
            if (el.__bxRow) decorate(el, el.__bxRow);
        });
        document.querySelectorAll('[data-bx-card]').forEach((el) => {
            if (el.__bxRow) decorateCard(el, el.__bxRow);
        });
    }
    function decorateCard(el, row) {
        syncDayAttr();
        normalizeExceptions(row);
        el.__bxRow = row;
        el.setAttribute('data-bx-card', '1');
        const info = nextLineFor(row);
        let line = el.querySelector('.bx-next');
        if (info) {
            if (!line) {
                line = document.createElement('div');
                const anchor = el.querySelector('.bus-schedule-dirs') || el.firstElementChild;
                if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(line, anchor);
                else el.appendChild(line);
            }
            line.className = `bx-next bx-next-card ${info.cls || ''}`.trim();
            line.innerHTML = `${escapeHtml(info.text)}${info.when ? ` <strong>${escapeHtml(info.when)}</strong>` : ''}`;
        } else if (line) {
            line.remove();
        }
        markPills(el, info && info.next);
    }

    /* ---------------- Wraps ---------------- */
    function wrap(name, make) {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = make(orig);
    }

    wrap('buildBusListRow', (orig) => function (row) {
        const el = orig.apply(this, arguments);
        try { decorate(el, row); } catch (e) { console.warn('bus-extras row', e); }
        return el;
    });
    wrap('buildBusScheduleCardElement', (orig) => function (row) {
        const el = orig.apply(this, arguments);
        try { if (el && el.nodeType === 1) decorateCard(el, row); } catch (e) { console.warn('bus-extras card', e); }
        return el;
    });
    wrap('augmentScopeData', (orig) => async function (scopeKey) {
        const out = await orig.apply(this, arguments);
        if (scopeKey === 'bus_schedule' && Array.isArray(out)) out.forEach(normalizeExceptions);
        return out;
    });
    wrap('shouldApplyClockPassedFilter', (orig) => function () {
        if (holidayToday() && activeScope === 'bus_schedule') {
            const day = String(activeFilterState.day || '').toLowerCase();
            if (day === 'sunday') return true;
            if (day === 'weekdays' || day === 'saturday') return false;
        }
        return orig.apply(this, arguments);
    });
    // Day chip defaults to today on every visit (saved state no longer pins it to Weekdays).
    wrap('applyStandaloneBusState', (orig) => function () {
        const r = orig.apply(this, arguments);
        const p = new URLSearchParams(location.search);
        const want = p.get('day');
        activeFilterState.day = ['Weekdays', 'Saturday', 'Sunday'].includes(want) ? want : todayBand();
        if (pinStarred()) activeFilterState.starred = 'ALL';
        return r;
    });
    // Favourites first inside each band.
    wrap('sortBusScheduleRowsWithinBand', (orig) => function (list) {
        const sorted = orig.apply(this, arguments);
        if (!pinStarred()) return sorted;
        const star = (row) => (isBusRouteStarred(getBusRouteStarKey(row)) ? 0 : 1);
        return sorted.map((row, i) => ({ row, i })).sort((a, b) => star(a.row) - star(b.row) || a.i - b.i).map((x) => x.row);
    });
    wrap('setLayout', (orig) => function () {
        const args = arguments;
        let result;
        if (window.RK) window.RK.transition(() => { result = orig.apply(this, args); });
        else result = orig.apply(this, args);
        return result;
    });
    // Runs near the end of boot: deep links + one-time UI.
    wrap('startStandaloneLiveClock', (orig) => function () {
        const r = orig.apply(this, arguments);
        if (!startStandaloneLiveClock.__bxBooted) {
            startStandaloneLiveClock.__bxBooted = true;
            setTimeout(afterBoot, 0);
        }
        return r;
    });

    /* ---------------- Settings ---------------- */
    function pinStarred() {
        return store.get('bx-pin-starred', '1') === '1';
    }
    function applyPinUi() {
        document.body.classList.toggle('bx-pin-starred', pinStarred());
    }
    function applyViewPrefs() {
        // Carry over the old Bus-only zoom choice once.
        const old = store.get('bx-allow-zoom', null);
        if (old != null && store.get('rk-allow-zoom', null) == null) store.set('rk-allow-zoom', old);
        if (window.RK && window.RK.applyViewPrefs) window.RK.applyViewPrefs({ zoom: true, select: true });
    }
    const SCALES = [0.9, 1, 1.1, 1.2, 1.35, 1.5];
    function applyTextScale() {
        const s = Number(store.get('bx-text-scale', '1')) || 1;
        document.documentElement.style.setProperty('--bx-scale', String(s));
        document.body.classList.toggle('bx-scaled', s !== 1);
    }
    function stepTextScale(dir) {
        const cur = Number(store.get('bx-text-scale', '1')) || 1;
        let i = SCALES.findIndex((x) => Math.abs(x - cur) < 0.001);
        if (i < 0) i = 1;
        i = Math.max(0, Math.min(SCALES.length - 1, i + dir));
        store.set('bx-text-scale', String(SCALES[i]));
        applyTextScale();
        const out = document.getElementById('bx-scale-val');
        if (out) out.textContent = `${Math.round(SCALES[i] * 100)}%`;
    }

    /* Time marks (* ** M): badge (round coloured background) or plain text. */
    function applyMarkStyle() {
        document.body.classList.toggle('bx-marks-plain', store.get('bx-mark-style', 'badge') === 'plain');
    }

    /* Top bars at the bottom (thumb reach on phones): opt-in, header + filters move above the status bar. */
    function barsBottom() {
        return store.get('bx-bars-bottom', '0') === '1';
    }
    function applyBarsBottom() {
        document.body.classList.toggle('bx-bars-bottom', barsBottom());
        syncBarsHeights();
    }
    function syncBarsHeights() {
        const head = document.querySelector('.content-header');
        const foot = document.getElementById('live-info-bar');
        const root = document.documentElement.style;
        root.setProperty('--bx-head-h', `${head ? head.offsetHeight : 0}px`);
        root.setProperty('--bx-foot-h', `${foot ? foot.offsetHeight : 0}px`);
    }

    /* Logo = home: today's timetable, every route, no search / time / stop filters, back to the top. */
    function goHome() {
        selectedOrigin = 'Rodos';
        selectedDestinations.clear();
        const search = document.getElementById('app-search');
        if (search) search.value = '';
        ['time-filter-start', 'time-filter-end'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        window.ClockTimePicker?.syncTriggers();
        activeFilterState.region = 'ALL';
        activeFilterState.day = todayBand();
        activeFilterState.starred = 'ALL';
        syncOriginPickerUI();
        syncDestinationPickerUI();
        syncSearchClearButton();
        if (currentLayoutMode === 'map') toggleMapLayout();
        filterAndRenderEngine();
        saveStandaloneBusState();
        syncHeaderActionButtons();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function settingsHtml() {
        const scale = Number(store.get('bx-text-scale', '1')) || 1;
        const plain = store.get('bx-mark-style', 'badge') === 'plain';
        return busSettingsGroupHtml('bx-display', 'Display & accessibility', `
            <div class="bx-settings">
                <div class="bus-settings-row"><span>Theme</span><div id="bx-theme"></div></div>
                <div id="bx-view-prefs" class="bus-settings-checks"></div>
                <div class="bus-settings-row"><span>Text size</span>
                    <button type="button" class="bx-step" data-bx-scale="-1" aria-label="Smaller text">A−</button>
                    <output id="bx-scale-val">${Math.round(scale * 100)}%</output>
                    <button type="button" class="bx-step" data-bx-scale="1" aria-label="Larger text">A+</button>
                </div>
                <div class="bus-settings-row"><span>Time marks (*, **, M)</span>
                    <label class="bus-settings-check"><input type="radio" name="bx-mark-style" value="badge"${plain ? '' : ' checked'}/> <span>Coloured badge</span></label>
                    <label class="bus-settings-check"><input type="radio" name="bx-mark-style" value="plain"${plain ? ' checked' : ''}/> <span>Plain</span></label>
                </div>
                <label class="bus-settings-check"><input id="bx-bars-bottom" type="checkbox"${barsBottom() ? ' checked' : ''}/> <span>Top bars at the bottom</span></label>
                <label class="bus-settings-check"><input id="bx-pin" type="checkbox"${pinStarred() ? ' checked' : ''}/> <span>Pin starred routes to the top</span></label>
                ${holidayToday() ? `<p class="bus-settings-hint">Today is a public holiday (${escapeHtml(holidayToday())}): the Sunday timetable is selected.</p>` : ''}
            </div>`);
    }
    wrap('openBusSettingsPopup', (orig) => function () {
        const r = orig.apply(this, arguments);
        const body = document.querySelector('.bus-settings-body');
        if (body && !body.querySelector('.bx-settings')) {
            const kicker = body.querySelector('.standalone-about-kicker');
            const holder = document.createElement('div');
            holder.innerHTML = settingsHtml();
            const group = holder.firstElementChild;
            if (kicker && kicker.nextSibling) body.insertBefore(group, kicker.nextSibling);
            else body.appendChild(group);
            if (window.RK) window.RK.themeControl(document.getElementById('bx-theme'));
            if (window.RK && window.RK.viewPrefsControl) window.RK.viewPrefsControl(document.getElementById('bx-view-prefs'));
            body.querySelectorAll('[data-bx-scale]').forEach((b) => b.addEventListener('click', () => stepTextScale(Number(b.dataset.bxScale))));
            body.querySelectorAll('input[name="bx-mark-style"]').forEach((radio) => radio.addEventListener('change', () => {
                store.set('bx-mark-style', radio.value);
                applyMarkStyle();
            }));
            body.querySelector('#bx-bars-bottom').addEventListener('change', (e) => {
                store.set('bx-bars-bottom', e.target.checked ? '1' : '0');
                applyBarsBottom();
            });
            body.querySelector('#bx-pin').addEventListener('change', (e) => {
                store.set('bx-pin-starred', e.target.checked ? '1' : '0');
                applyPinUi();
                if (e.target.checked) activeFilterState.starred = 'ALL';
                filterAndRenderEngine();
            });
        }
        return r;
    });

    /* ---------------- Stops near me ---------------- */
    let stationsPromise = null;
    function loadStations() {
        if (!stationsPromise) {
            stationsPromise = fetch('src/data/bus_stations.json').then((r) => r.json()).catch(() => []);
        }
        return stationsPromise;
    }
    function distanceM(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = (x) => (x * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(a));
    }
    function showNearMe() {
        const drawer = (html) => openStandaloneDrawer({ cardClass: 'bx-near-card', bodyHtml: `<div class="bx-near"><p class="standalone-about-kicker">Stops near me</p>${html}</div>` });
        if (!navigator.geolocation) {
            drawer('<p>Location is not available in this browser.</p>');
            return;
        }
        drawer('<p class="bx-muted">Finding your location…</p>');
        navigator.geolocation.getCurrentPosition(async (pos) => {
            const { latitude, longitude } = pos.coords;
            const stations = await loadStations();
            const near = stations
                .filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)))
                .map((s) => ({ ...s, d: distanceM(latitude, longitude, Number(s.lat), Number(s.lon)) }))
                .sort((a, b) => a.d - b.d)
                .slice(0, 8);
            if (!near.length) {
                drawer('<p>No stops found.</p>');
                return;
            }
            const rows = near.map((s, i) => {
                const walk = Math.max(1, Math.round(s.d / 80));
                const dist = s.d < 1000 ? `${Math.round(s.d)} m` : `${(s.d / 1000).toFixed(1)} km`;
                return `<li><button type="button" class="bx-near-item" data-i="${i}">
                    <span class="bx-near-name">${escapeHtml(s.name || s.code || 'Stop')}</span>
                    <span class="bx-near-meta">${escapeHtml(dist)} · ${walk} min walk · ${escapeHtml(String(s.type || '').toUpperCase())}</span>
                </button></li>`;
            }).join('');
            drawer(`<ol class="bx-near-list">${rows}</ol><p class="bus-settings-hint">Tap a stop to see it on the map.</p>`);
            document.querySelectorAll('.bx-near-item').forEach((btn) => btn.addEventListener('click', () => {
                const s = near[Number(btn.dataset.i)];
                closeModalEngine({ target: document.getElementById('lightbox'), currentTarget: document.getElementById('lightbox') });
                if (typeof currentLayoutMode !== 'undefined' && currentLayoutMode !== 'map') toggleMapLayout();
                setTimeout(() => {
                    try { if (leafletMap) leafletMap.setView([Number(s.lat), Number(s.lon)], 17); } catch (e) { /* map not ready */ }
                }, 600);
            }));
        }, (err) => {
            drawer(`<p>Location was not shared (${escapeHtml(err.message || 'denied')}). Allow location for this site and try again.</p>`);
        }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    }

    /* ---------------- Data stamp ---------------- */
    /** Footer: "Timetable: <date> · App: <date>" from the files' Last-Modified (Events-site style). */
    function lastModified(url) {
        return fetch(url, { method: 'HEAD', cache: 'no-cache' })
            .then((r) => Date.parse(r.headers.get('last-modified') || '') || 0)
            .catch(() => 0);
    }
    function stampData() {
        if (!window.RK) return;
        const show = (id, ms, label) => window.RK.dataStamp(document.getElementById(id), ms ? new Date(ms).toISOString() : '', label);
        lastModified('src/data/bus_schedule.json').then((ms) => {
            show('bx-updated', ms, 'Timetable');
            syncFooterSep();
        });
        Promise.all(['index.html', 'src/js/app.js', 'src/js/bus-extras.js', 'src/css/styles.css'].map(lastModified))
            .then((list) => {
                show('bx-app-updated', Math.max(...list), 'App');
                syncFooterSep();
            });
    }
    function syncFooterSep() {
        const sep = document.querySelector('.bx-info-sep');
        if (sep) sep.hidden = !!(document.getElementById('bx-updated')?.hidden || document.getElementById('bx-app-updated')?.hidden);
    }

    /* Table rows with one time per row get tall: slide the star / From / Destination down with the
       page so they stay just under the sticky column headers until the row ends. The table scrolls
       sideways in its own box, so CSS position: sticky cannot do this vertically. */
    const STICK_CELLS = 'td.col-star, td.col-from, td.col-destination';
    function stickTableNames() {
        if (typeof currentLayoutMode === 'undefined' || currentLayoutMode !== 'table') return;
        document.querySelectorAll('.bus-grouped-table-view .bus-print-table-section').forEach((sec) => {
            const head = sec.querySelector('.bus-table-sticky-head');
            const line = head ? head.getBoundingClientRect().bottom : 0;
            const secRect = sec.getBoundingClientRect();
            if (secRect.bottom < line || secRect.top > window.innerHeight) return;
            sec.querySelectorAll('.table-responsive-wrapper tbody tr').forEach((tr) => {
                const r = tr.getBoundingClientRect();
                const inRow = r.top < line && r.bottom > line;
                if (!inRow && !tr.__bxStuck) return;
                tr.__bxStuck = inRow;
                tr.querySelectorAll(STICK_CELLS).forEach((td) => {
                    let box = td.firstElementChild && td.firstElementChild.classList.contains('bx-stick') ? td.firstElementChild : null;
                    if (!box) {
                        if (!inRow) return;
                        box = document.createElement('div');
                        box.className = 'bx-stick';
                        while (td.firstChild) box.appendChild(td.firstChild);
                        td.appendChild(box);
                    }
                    const room = Math.max(0, r.height - box.offsetHeight - 10);
                    const dy = inRow ? Math.min(room, line - r.top) : 0;
                    box.style.transform = dy ? `translateY(${Math.round(dy)}px)` : '';
                });
            });
        });
    }
    let stickQueued = false;
    window.addEventListener('scroll', () => {
        if (stickQueued) return;
        stickQueued = true;
        requestAnimationFrame(() => {
            stickQueued = false;
            stickTableNames();
        });
    }, { passive: true });

    /* Scroll hints: mark scrollable panels and say which edge has more (CSS draws the shadows). */
    const HINT_PANELS = '.modal-card.is-drawer:not(.bus-settings-card), .bus-settings-body, .bus-info-route-list, .dest-picker-list';
    function syncScrollHint(el) {
        const more = el.scrollHeight - el.clientHeight;
        el.classList.add('bx-scroll-hint');
        el.classList.toggle('bx-sc-up', more > 2 && el.scrollTop > 2);
        el.classList.toggle('bx-sc-down', more > 2 && el.scrollTop < more - 2);
    }
    function syncScrollHints() {
        document.querySelectorAll(HINT_PANELS).forEach(syncScrollHint);
    }
    document.addEventListener('scroll', (e) => {
        if (e.target && e.target.matches && e.target.matches(HINT_PANELS)) syncScrollHint(e.target);
    }, true);
    // Panels open on clicks (drawers, pickers, settings groups): check again once they are drawn.
    document.addEventListener('click', () => requestAnimationFrame(() => requestAnimationFrame(syncScrollHints)), true);
    document.addEventListener('toggle', () => requestAnimationFrame(syncScrollHints), true);
    window.addEventListener('resize', syncScrollHints);

    function afterBoot() {
        const p = new URLSearchParams(location.search);
        const q = p.get('q');
        const input = document.getElementById('app-search');
        if (q && input) {
            input.value = q;
            try { handleSearchInput(); } catch (e) { /* ignore */ }
        }
        if (activeFilterState.day !== todayBand() && !p.get('day')) {
            activeFilterState.day = todayBand();
            filterAndRenderEngine();
        }
        stampData();
        if (window.RK) {
            window.RK.switcher(document.getElementById('bx-apps'), 'bus');
            window.RK.whatsNew('bus', '2026.11', 'next-bus countdowns, today’s day picked automatically, stops near me, text size and dark mode in Settings.');
        }
        setInterval(refreshAll, 60 * 1000);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) refreshAll();
        });
    }

    // Early, before boot renders.
    applyViewPrefs();
    document.addEventListener('DOMContentLoaded', () => {
        applyTextScale();
        applyPinUi();
        applyMarkStyle();
        applyBarsBottom();
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(syncBarsHeights);
            ['.content-header', '#live-info-bar'].forEach((sel) => {
                const el = document.querySelector(sel);
                if (el) ro.observe(el);
            });
        }
        const logo = document.querySelector('.brand-bus');
        if (logo) {
            logo.setAttribute('role', 'button');
            logo.setAttribute('tabindex', '0');
            logo.title = 'Home: today, all routes';
            logo.addEventListener('click', goHome);
            logo.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    goHome();
                }
            });
        }
        document.getElementById('bx-near-btn')?.addEventListener('click', showNearMe);
    });
})();
