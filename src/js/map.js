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

function getBusMapRegionFilterKey() {
    return String(activeFilterState.region || 'ALL').trim() || 'ALL';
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
                    const popupHTML = `<strong>${escapeHtml(station.name || '')}</strong><br>Code: ${escapeHtml(station.code || '')}<br>Type: ${escapeHtml(station.type ? station.type.toUpperCase() : '')}`;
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
