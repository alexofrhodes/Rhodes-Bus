/* Rhodes Bus — stations map (Leaflet + markercluster). Classic script, globals shared with app.js. */
function toggleMapLayout() {
    if (currentLayoutMode === 'map') {
        const back = mapReturnLayout && mapReturnLayout !== 'map' ? mapReturnLayout : 'list';
        setLayout(back);
        return;
    }
    mapReturnLayout = currentLayoutMode === 'signs' ? 'list' : (currentLayoutMode || 'list');
    setLayout('map');
}

function syncMapToggleButton() {
    const btn = document.getElementById('map-toggle-btn');
    if (!btn) return;
    const onMap = currentLayoutMode === 'map';
    btn.classList.toggle('active', onMap);
    btn.setAttribute('aria-pressed', onMap ? 'true' : 'false');
    btn.title = onMap ? 'Back to previous view' : 'Map';
    btn.disabled = false;
}

/* The region / day chips are hidden on the map, so the map always shows every station. */
function getBusMapRegionFilterKey() {
    return 'ALL';
}

function classifyBusStationRegion(station, sets = null) {
    const { east, west } = sets || getBusRegionDestinationSets();
    const onEast = stationMatchesBusRegionNeedles(station, east);
    const onWest = stationMatchesBusRegionNeedles(station, west);
    if (onEast && !onWest) return 'east';
    if (onWest && !onEast) return 'west';
    if (onEast && onWest) return 'east';
    const type = normalizeText(station?.type || '');
    if (type === 'ktel') return 'east';
    // RODA / City / unmatched → blue (West family)
    return 'west';
}

function stationPassesMapRegionFilter(stationClass) {
    const regionKey = normalizeText(getBusMapRegionFilterKey());
    if (regionKey === 'all') return true;
    if (regionKey === 'city') return stationClass === 'west';
    return stationClass === regionKey;
}

function getBusMapMarkerFillColor(stationClass) {
    if (stationClass === 'east') return BUS_MAP_REGION_COLORS.east;
    return BUS_MAP_REGION_COLORS.west;
}

async function mountMapCoordinates(dataset = null, options = {}) {
    const mapContainer = options.containerId ? document.getElementById(options.containerId) : document.getElementById('map-container');
    if (!mapContainer) return;

    const mapView = document.getElementById('view-map');
    if (mapView && !mapView.querySelector('.map-toolbar')) {
        const toolbar = document.createElement('div');
        toolbar.className = 'map-toolbar';
        toolbar.innerHTML = `
            <button type="button" class="compact-btn" data-map-action="fit">Fit Markers</button>
            <button type="button" class="compact-btn" data-map-action="reset">Reset Area</button>
            <button type="button" class="compact-btn" data-map-action="me">My location</button>
            <span id="bx-walk-status" class="bx-route-info" aria-live="polite"></span>
        `;
        mapView.prepend(toolbar);

        toolbar.querySelector('[data-map-action="fit"]')?.addEventListener('click', () => {
            if (leafletMap && latestMapBounds?.isValid?.()) {
                leafletMap.fitBounds(latestMapBounds, { padding: [28, 28], maxZoom: 13 });
            }
        });

        toolbar.querySelector('[data-map-action="reset"]')?.addEventListener('click', () => {
            if (leafletMap) {
                leafletMap.setView([36.4349, 28.2175], 11, { animate: true });
            }
        });

        toolbar.querySelector('[data-map-action="me"]')?.addEventListener('click', () => {
            startBusMapLocation({ center: true });
        });
    }

    const regionKey = getBusMapRegionFilterKey();
    // Bus stations: ignore Day (and other schedule noise) but remount when Region changes.
    if (
        activeScope === 'bus_schedule'
        && leafletMap
        && mapContainer.dataset.stationsMounted === '1'
        && mapContainer.dataset.stationsRegion === regionKey
        && (busClusterGroup || mapClusterGroup)
    ) {
        startBusMapLocation();
        return;
    }

    const isFirstMap = !leafletMap;
    const savedCenter = leafletMap ? leafletMap.getCenter() : null;
    const savedZoom = leafletMap ? leafletMap.getZoom() : null;

    if (!leafletMap) {
        leafletMap = L.map('map-container', { preferCanvas: true }).setView([36.4349, 28.2175], 11);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(leafletMap);
        if (typeof ResizeObserver !== 'undefined' && mapContainer && !mapContainer._leafletResizeObs) {
            const obs = new ResizeObserver(() => {
                if (leafletMap) leafletMap.invalidateSize({ animate: false });
            });
            obs.observe(mapContainer);
            mapContainer._leafletResizeObs = obs;
        }
        requestAnimationFrame(() => {
            if (leafletMap) leafletMap.invalidateSize({ animate: false });
        });
    }

    if (mapClusterGroup) {
        leafletMap.removeLayer(mapClusterGroup);
        mapClusterGroup = null;
    }
    if (busClusterGroup) {
        leafletMap.removeLayer(busClusterGroup);
        busClusterGroup = null;
    }

    leafletMap.eachLayer((layer) => {
        if (layer.toGeoJSON && !layer.getMaxZoom) {
            leafletMap.removeLayer(layer);
        }
    });

    const markerStyle = getMapMarkerStyle(activeScope);
    const clusterOptions = getMapClusterOptions(activeScope);
    const clusterFactory = typeof L.markerClusterGroup === 'function' ? L.markerClusterGroup : null;
    const scopeClusterGroup = clusterFactory ? clusterFactory(clusterOptions) : null;
    mapClusterGroup = scopeClusterGroup;
    const markerBounds = L.latLngBounds([]);

    if (activeScope === 'bus_schedule') {
        busClusterGroup = scopeClusterGroup;
        try {
            const stations = dataProvider
                ? await dataProvider.getStationsData('src/data/bus_stations.json')
                : await (await fetch('src/data/bus_stations.json')).json();
            const regionSets = getBusRegionDestinationSets();
            stations.forEach((station) => {
                const stationClass = classifyBusStationRegion(station, regionSets);
                if (!stationPassesMapRegionFilter(stationClass)) return;
                const lat = parseFloat(station.lat || station.latitude);
                const lon = parseFloat(station.lon || station.longitude || station.lng);
                if (!isNaN(lat) && !isNaN(lon)) {
                    const popupHTML = busStationPopupHtml(station, lat, lon);
                    const circleMarker = L.circleMarker([lat, lon], {
                        radius: markerStyle.radius,
                        fillColor: getBusMapMarkerFillColor(stationClass || 'west'),
                        color: '#ffffff',
                        weight: 2,
                        opacity: 1,
                        fillOpacity: 0.92,
                        busRegion: stationClass === 'east' ? 'east' : 'west'
                    }).bindPopup(popupHTML);
                    if (busClusterGroup) {
                        busClusterGroup.addLayer(circleMarker);
                    } else {
                        circleMarker.addTo(leafletMap);
                    }
                    markerBounds.extend([lat, lon]);
                }
            });
            if (busClusterGroup) {
                leafletMap.addLayer(busClusterGroup);
            }
            mapContainer.dataset.stationsMounted = '1';
            wireBusMapWalk(mapContainer);
            mapContainer.dataset.stationsRegion = regionKey;
        } catch (e) {
            console.error('Cluster generation failed:', e);
        }
    } else {
        mapContainer.dataset.stationsMounted = '';
        mapContainer.dataset.stationsRegion = '';
        const points = dataset || activeDataset;
        points.forEach((point) => {
            const lat = parseFloat(getCoordinateValue(point, ['Latitude', 'latitude', 'lat'], null));
            const lng = parseFloat(getCoordinateValue(point, ['Longitude', 'longitude', 'lng', 'lon'], null));
            if (!isNaN(lat) && !isNaN(lng)) {
                const title = activeScope === 'contacts'
                    ? `${getDisplayName(point)}`
                    : activeScope === 'locations'
                        ? (point.name || point.title || 'Location Point')
                    : activeScope === 'hotels'
                        ? (point.name || point.NAMEEN || `Hotel ${point.ID || ''}`)
                    : (point.title || point.name || 'Location Point');
                const desc = activeScope === 'contacts'
                    ? (point.Company || point.JobTitle || '')
                    : activeScope === 'locations'
                        ? `${point.type || ''}${point.area ? ` • ${point.area}` : ''}`
                    : activeScope === 'hotels'
                        ? `${point.category || point.CATEG || ''}${point.city ? ` • ${point.city}` : ''}`
                    : (point.location || point.Company || '');
                const circleMarker = L.circleMarker([lat, lng], {
                    radius: markerStyle.radius,
                    fillColor: markerStyle.fillColor,
                    color: '#ffffff',
                    weight: 2,
                    opacity: 1,
                    fillOpacity: 0.92
                }).bindPopup(`<strong>${escapeHtml(title)}</strong><br>${escapeHtml(desc)}`);

                if (scopeClusterGroup) {
                    scopeClusterGroup.addLayer(circleMarker);
                } else {
                    circleMarker.addTo(leafletMap);
                }
                markerBounds.extend([lat, lng]);
            }
        });

        if (scopeClusterGroup) {
            leafletMap.addLayer(scopeClusterGroup);
        }
    }
    latestMapBounds = markerBounds;
    if (!isFirstMap && savedCenter) {
        leafletMap.setView(savedCenter, savedZoom, { animate: false });
    }
    if (activeScope === 'bus_schedule') startBusMapLocation();
}

/* ---------- My location + walking route (stations map) ---------- */
let busMeWatch = null;
let busMeLatLng = null;
let busMeMarker = null;
let busMeAccuracy = null;
let busWalkLayer = null;

function busStationPopupHtml(station, lat, lon) {
    const name = String(station.name || station.code || 'Stop');
    const meta = [station.code ? `Code ${station.code}` : '', station.type ? String(station.type).toUpperCase() : ''].filter(Boolean).join(' · ');
    const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
    return `<div class="bx-map-popup">
        <strong>${escapeHtml(name)}</strong>
        ${meta ? `<span class="bx-route-info">${escapeHtml(meta)}</span>` : ''}
        <span class="bx-route-info" data-bx-walk-info></span>
        <div class="bx-map-popup-actions">
            <button type="button" class="is-primary" data-bx-walk="${lat},${lon}">Walk here</button>
            <a href="${gmaps}" target="_blank" rel="noopener">Maps app</a>
        </div>
    </div>`;
}

/** Blue dot for the phone's position while the map is on screen. */
function startBusMapLocation({ center = false } = {}) {
    if (!leafletMap || !navigator.geolocation) return;
    if (center && busMeLatLng) leafletMap.setView(busMeLatLng, Math.max(leafletMap.getZoom(), 16));
    if (busMeWatch != null) return;
    let first = center;
    busMeWatch = navigator.geolocation.watchPosition((pos) => {
        if (currentLayoutMode !== 'map' || !leafletMap) {
            stopBusMapLocation();
            return;
        }
        busMeLatLng = L.latLng(pos.coords.latitude, pos.coords.longitude);
        const acc = Math.min(pos.coords.accuracy || 0, 2000);
        if (!busMeMarker) {
            busMeAccuracy = L.circle(busMeLatLng, { radius: acc, color: '#2563eb', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(leafletMap);
            busMeMarker = L.marker(busMeLatLng, {
                icon: L.divIcon({ className: 'bx-me-dot', iconSize: [16, 16] }),
                keyboard: false,
                zIndexOffset: 1000,
                title: 'You are here'
            }).addTo(leafletMap);
        } else {
            busMeMarker.setLatLng(busMeLatLng);
            busMeAccuracy.setLatLng(busMeLatLng).setRadius(acc);
        }
        if (first) {
            first = false;
            leafletMap.setView(busMeLatLng, Math.max(leafletMap.getZoom(), 16));
        }
    }, () => stopBusMapLocation(), { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}

function stopBusMapLocation() {
    if (busMeWatch != null) navigator.geolocation.clearWatch(busMeWatch);
    busMeWatch = null;
}

function formatBusWalk(meters, seconds) {
    const dist = meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
    const mins = Math.max(1, Math.round(seconds ? seconds / 60 : meters / 80));
    return `${dist} · about ${mins} min walk`;
}

/**
 * "Walk here": a walking route from the blue dot to the stop, drawn on this map
 * (OSRM foot profile on routing.openstreetmap.de, no key needed). Offline or on error:
 * a straight dashed line with the distance as the crow flies.
 */
async function drawBusWalkRoute(toLat, toLon, infoEl) {
    if (!leafletMap) return;
    const status = document.getElementById('bx-walk-status');
    const say = (text) => {
        if (infoEl) infoEl.textContent = text;
        if (status) status.textContent = text;
    };
    if (!busMeLatLng) {
        say('Finding your location…');
        startBusMapLocation();
        const t0 = Date.now();
        while (!busMeLatLng && Date.now() - t0 < 12000) await new Promise((r) => setTimeout(r, 300));
        if (!busMeLatLng) {
            say('Location not shared: allow location for this site.');
            return;
        }
    }
    const from = busMeLatLng;
    const to = L.latLng(toLat, toLon);
    if (busWalkLayer) leafletMap.removeLayer(busWalkLayer);
    busWalkLayer = null;
    say('Finding a walking route…');
    try {
        const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        const data = await res.json();
        const route = data && data.routes && data.routes[0];
        if (!route) throw new Error('no route');
        busWalkLayer = L.geoJSON(route.geometry, { style: { color: '#2563eb', weight: 5, opacity: 0.85 } }).addTo(leafletMap);
        say(formatBusWalk(route.distance, route.duration));
    } catch (e) {
        busWalkLayer = L.polyline([from, to], { color: '#2563eb', weight: 4, dashArray: '6 8' }).addTo(leafletMap);
        say(`${formatBusWalk(from.distanceTo(to))} (straight line, no route found)`);
    }
    leafletMap.fitBounds(busWalkLayer.getBounds().extend(from).extend(to), { padding: [40, 40], maxZoom: 17 });
}

function wireBusMapWalk(mapContainer) {
    if (mapContainer.dataset.walkWired === '1') return;
    mapContainer.dataset.walkWired = '1';
    mapContainer.addEventListener('click', (event) => {
        const btn = event.target.closest?.('[data-bx-walk]');
        if (!btn) return;
        event.preventDefault();
        const [lat, lon] = btn.getAttribute('data-bx-walk').split(',').map(Number);
        const info = btn.closest('.bx-map-popup')?.querySelector('[data-bx-walk-info]');
        drawBusWalkRoute(lat, lon, info);
    });
}

function getMapMarkerStyle(scopeKey) {
    switch (scopeKey) {
        case 'contacts':
            return { radius: 7, fillColor: '#0f766e' };
        case 'locations':
            return { radius: 7, fillColor: '#d97706' };
        case 'events':
            return { radius: 7, fillColor: '#be123c' };
        case 'bus_schedule':
            return { radius: 7, fillColor: '#2563eb' };
        case 'hotels':
            return { radius: 7, fillColor: '#0891b2' };
        default:
            return { radius: 7, fillColor: '#e11d48' };
    }
}

function getMapClusterOptions(scopeKey) {
    const iconCreateFunction = (cluster) => {
        const children = cluster.getAllChildMarkers?.() || [];
        const count = cluster.getChildCount();
        let east = 0;
        let west = 0;
        children.forEach((marker) => {
            const region = marker?.options?.busRegion;
            if (region === 'east') east += 1;
            else west += 1;
        });

        if (scopeKey === 'bus_schedule') {
            const regionClass = east >= west ? 'east' : 'west';
            const fill = east >= west ? BUS_MAP_REGION_COLORS.east : BUS_MAP_REGION_COLORS.west;
            // Fixed 36px disc; shrink digits so 3–4 figure counts still fit.
            const fontPx = count < 10 ? 13 : count < 100 ? 12 : count < 1000 ? 10 : 8;
            const px = 36;
            return L.divIcon({
                html: `<div style="background-color:${fill}"><span style="font-size:${fontPx}px">${count}</span></div>`,
                className: `marker-cluster marker-cluster-bus marker-cluster-${regionClass}`,
                iconSize: L.point(px, px),
                iconAnchor: L.point(px / 2, px / 2)
            });
        }

        const size = count < 10 ? 'small' : count < 40 ? 'medium' : 'large';
        const px = size === 'small' ? 30 : size === 'medium' ? 34 : 38;
        return L.divIcon({
            html: `<div><span>${count}</span></div>`,
            className: `marker-cluster marker-cluster-${size}`,
            iconSize: L.point(px, px)
        });
    };
    const base = {
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        spiderfyOnMaxZoom: true,
        spiderfyDistanceMultiplier: 1.5,
        iconCreateFunction
    };
    switch (scopeKey) {
        case 'contacts':
            return { ...base, maxClusterRadius: 56 };
        case 'locations':
            return { ...base, maxClusterRadius: 58 };
        case 'events':
            return { ...base, maxClusterRadius: 52 };
        case 'bus_schedule':
            return { ...base, maxClusterRadius: 55 };
        case 'hotels':
            return { ...base, maxClusterRadius: 54 };
        default:
            return { ...base, maxClusterRadius: 54 };
    }
}
