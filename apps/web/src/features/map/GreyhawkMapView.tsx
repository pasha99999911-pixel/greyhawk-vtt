import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import L from 'leaflet';
import type {
  AccessRule,
  LoreEntryDto,
  LoreFolderDto,
  MapMarker,
  MapRegion,
  MapStateDto,
  WorldStateDto
} from '@greyhawk/shared';
import {
  BookOpen,
  CalendarClock,
  CloudRain,
  Compass,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Layers,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { useEffectiveViewer } from '../../hooks/useAuth';
import { useSpellIndex } from '../../hooks/useSpellIndex';
import { apiFetch } from '../../lib/api';
import { rollDiceViaApi } from '../../lib/compendiumApi';
import { FormattedDiceText } from '../../lib/formatters';
import { useUiStore } from '../../stores/uiStore';
import { AccessPicker } from '../auth/AccessPicker';
import { formatClock } from '../calendar/calendarMath';
import {
  COLOR_SWATCHES,
  MAP_ICONS,
  MAP_ICON_CATEGORIES,
  getMapIconById
} from './mapIcons';
import {
  CATEGORY_LABEL_MAP,
  HEX30_HEIGHT_SVG,
  KM_PER_MILE,
  MARKER_CATEGORIES,
  PRESET_MAP,
  TERRAINS,
  TERRAIN_MAP,
  TRANSPORT_PRESETS,
  buildMarkerTooltipHtml,
  computeArrivalDate,
  computeEffectiveMph,
  computeElapsedMinutesWithRests,
  escapeHtml,
  extractWikiLinks,
  formatDurationHours,
  formatTripWithRests,
  getWeatherSummaryForWorld,
  stripWikiSyntaxForPreview,
  type TravelCalcConfig
} from './mapTravelMath';

const MAP_W = 44000;
const MAP_H = 34000;

const customCrs = L.extend({}, L.CRS.Simple, {
  transformation: new L.Transformation(1 / 160, 0, -1 / 160, 0)
});

function toLatLng(x: number, y: number): L.LatLng {
  return L.latLng(-y, x);
}

function getMarkerCoords(m: MapMarker): { x: number; y: number } {
  if (typeof m.x === 'number' && typeof m.y === 'number') {
    return { x: m.x, y: m.y };
  }
  const lat = typeof m.lat === 'number' ? m.lat : -MAP_H / 2;
  const lng = typeof m.lng === 'number' ? m.lng : MAP_W / 2;
  return { x: lng, y: -lat };
}

type SideTab = 'calc' | 'markers' | 'regions';

function getMarkerPinIconId(marker: MapMarker): string {
  const raw = typeof marker.iconId === 'string' && marker.iconId.trim()
    ? marker.iconId
    : typeof marker.icon === 'string' && marker.icon.trim()
      ? marker.icon
      : 'castle';
  return raw;
}

function MapPinSvg({
  iconId,
  emojiOverride,
  color = '#ffffff',
  size = 20
}: {
  iconId?: string | null;
  emojiOverride?: string;
  color?: string;
  size?: number;
}) {
  if (emojiOverride && emojiOverride.trim()) {
    return (
      <span style={{ fontSize: `${Math.round(size * 0.85)}px`, lineHeight: 1, fontWeight: 700, color }}>
        {emojiOverride.trim()}
      </span>
    );
  }
  const ic = getMapIconById(iconId);
  if (!ic) return <MapPin size={Math.round(size * 0.8)} style={{ color }} />;
  return (
    <svg
      viewBox={ic.viewBox || '0 0 512 512'}
      width={size}
      height={size}
      style={{ color, display: 'block', flexShrink: 0 }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ic.body }}
    />
  );
}

export function GreyhawkMapView() {
  const { isDm } = useEffectiveViewer();
  const queryClient = useQueryClient();
  const { spellIndex } = useSpellIndex();

  const selectedMapMarkerId = useUiStore((s) => s.selectedMapMarkerId);
  const setSelectedMapMarkerId = useUiStore((s) => s.setSelectedMapMarkerId);
  const setSelectedLoreEntryId = useUiStore((s) => s.setSelectedLoreEntryId);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setSpellModalQuery = useUiStore((s) => s.setSpellModalQuery);
  const showToast = useUiStore((s) => s.showToast);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const regionsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const partyLayerRef = useRef<L.LayerGroup | null>(null);

  const [interactionMode, setInteractionMode] = useState<'browse' | 'route' | 'add-marker' | 'move-party'>('browse');
  const [sideTab, setSideTab] = useState<SideTab>('calc');
  const [showMarkers, setShowMarkers] = useState(true);
  const [showRegions, setShowRegions] = useState(false);
  const [showParty, setShowParty] = useState(true);
  const [searchMarkers, setSearchMarkers] = useState('');
  const [markerCatFilter, setMarkerCatFilter] = useState('all');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);

  // Travel calculator state (v2-parity)
  const [routePoints, setRoutePoints] = useState<Array<{ x: number; y: number }>>([]);
  const [segmentTerrains, setSegmentTerrains] = useState<Record<number, string>>({});
  const [manualMiles, setManualMiles] = useState(24);
  const [calcCfg, setCalcCfg] = useState<TravelCalcConfig>({
    presetId: 'foot_30',
    speedFt: 30,
    fixedMph: null,
    formulaMode: 'phb',
    pace: 'normal',
    dash: false,
    riverFlow: 'none',
    weatherPenalty: false,
    hoursPerDay: 8,
    terrainId: 'road',
    ignoreTerrain: false,
    isShip: false
  });

  // Marker editor modal
  const [markerModalOpen, setMarkerModalOpen] = useState(false);
  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [draftX, setDraftX] = useState(MAP_W / 2);
  const [draftY, setDraftY] = useState(MAP_H / 2);
  const [mName, setMName] = useState('');
  const [mSubtitle, setMSubtitle] = useState('');
  const [mCategory, setMCategory] = useState('city');
  const [mIconId, setMIconId] = useState('castle');
  const [mEmoji, setMEmoji] = useState('');
  const [mSize, setMSize] = useState<'sm' | 'md' | 'lg' | 'xl'>('md');
  const [iconCatFilter, setIconCatFilter] = useState('all');
  const [iconSearchQuery, setIconSearchQuery] = useState('');
  const [mColor, setMColor] = useState('#d4a017');
  const [mDesc, setMDesc] = useState('');
  const [mLoreId, setMLoreId] = useState('');
  const [mAccess, setMAccess] = useState<AccessRule>({ mode: 'all', accounts: [] });

  const mapQuery = useQuery({
    queryKey: ['map'],
    queryFn: () => apiFetch<{ map: MapStateDto }>('/api/map'),
    staleTime: 20_000
  });

  const loreQuery = useQuery({
    queryKey: ['lore'],
    queryFn: () => apiFetch<{ folders: LoreFolderDto[]; entries: LoreEntryDto[] }>('/api/lore'),
    staleTime: 30_000
  });

  const worldQuery = useQuery({
    queryKey: ['world'],
    queryFn: () => apiFetch<{ world: WorldStateDto }>('/api/world'),
    staleTime: 20_000
  });

  const mapState = mapQuery.data?.map ?? null;
  const markers = mapState?.markers ?? [];
  const regions = mapState?.regions ?? [];
  const loreEntries = loreQuery.data?.entries ?? [];
  const worldState = worldQuery.data?.world ?? null;

  const weatherSummary = useMemo(() => getWeatherSummaryForWorld(worldState), [worldState]);

  const loreLookup = useMemo(() => {
    const byId = new Map<string, LoreEntryDto>();
    const byMarkerId = new Map<string, LoreEntryDto>();
    const byNameLower = new Map<string, LoreEntryDto>();
    for (const entry of loreEntries) {
      byId.set(entry.id, entry);
      byNameLower.set(entry.name.toLowerCase(), entry);
      if (typeof entry.meta?.mapMarkerId === 'string' && entry.meta.mapMarkerId.trim()) {
        byMarkerId.set(entry.meta.mapMarkerId.trim(), entry);
      }
    }
    return { byId, byMarkerId, byNameLower };
  }, [loreEntries]);

  const findLinkedLoreForMarker = (marker: MapMarker): LoreEntryDto | null => {
    const explicitId = typeof marker.loreEntryId === 'string' ? marker.loreEntryId.trim() : '';
    if (explicitId && loreLookup.byId.has(explicitId)) {
      return loreLookup.byId.get(explicitId) ?? null;
    }
    if (loreLookup.byMarkerId.has(marker.id)) {
      return loreLookup.byMarkerId.get(marker.id) ?? null;
    }
    const low = marker.name.trim().toLowerCase();
    return loreLookup.byNameLower.get(low) ?? null;
  };

  const findLinkedLoreForRegion = (reg: MapRegion): LoreEntryDto | null => {
    const loreQ = typeof reg.loreQuery === 'string' ? reg.loreQuery.trim().toLowerCase() : '';
    if (loreQ && loreLookup.byNameLower.has(loreQ)) {
      return loreLookup.byNameLower.get(loreQ) ?? null;
    }
    const low = reg.name.trim().toLowerCase();
    if (loreLookup.byNameLower.has(low)) return loreLookup.byNameLower.get(low) ?? null;
    return loreEntries.find((e) => e.name.toLowerCase().includes(low) || low.includes(e.name.toLowerCase())) ?? null;
  };

  const patchMapMutation = useMutation({
    mutationFn: (payload: Partial<MapStateDto>) =>
      apiFetch<{ ok: boolean; map: MapStateDto }>('/api/map', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['map'], { map: res.map });
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Не удалось обновить карту', 'err')
  });

  const advanceWorldMutation = useMutation({
    mutationFn: async (addMinutes: number) => {
      if (!worldState) throw new Error('Нет данных календаря');
      const nextMin = Math.round(worldState.currentMinute + addMinutes);
      return apiFetch<{ ok: boolean; world: WorldStateDto }>('/api/world', {
        method: 'PATCH',
        body: JSON.stringify({ currentMinute: nextMin })
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['world'], { world: res.world });
      const nextWx = getWeatherSummaryForWorld(res.world);
      showToast(nextWx ? `Время обновлено: ${nextWx.dateText}, ${nextWx.clockText}` : 'Время мира обновлено');
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'Ошибка обновления времени', 'err')
  });

  // Init Leaflet once
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const mapBounds = L.latLngBounds(toLatLng(0, MAP_H), toLatLng(MAP_W, 0));

    const map = L.map(el, {
      crs: customCrs,
      preferCanvas: true,
      minZoom: 0,
      maxZoom: 5.5,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      maxBounds: mapBounds.pad(0.15),
      maxBoundsViscosity: 0.7,
      attributionControl: false
    });

    L.tileLayer('/map_tiles/{z}/{x}/{y}.webp', {
      minZoom: 0,
      maxZoom: 6,
      maxNativeZoom: 5,
      bounds: mapBounds,
      noWrap: true,
      tileSize: 512,
      detectRetina: false
    }).addTo(map);

    const regionsLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);
    const partyLayer = L.layerGroup().addTo(map);

    map.fitBounds(mapBounds);
    map.on('zoomend', () => setZoomLevel(map.getZoom()));

    mapRef.current = map;
    regionsLayerRef.current = regionsLayer;
    routeLayerRef.current = routeLayer;
    markersLayerRef.current = markersLayer;
    partyLayerRef.current = partyLayer;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Handle map clicks depending on mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (e: L.LeafletMouseEvent) => {
      const x = Math.round(e.latlng.lng);
      const y = Math.round(-e.latlng.lat);

      if (interactionMode === 'route') {
        setRoutePoints((prev) => [...prev, { x, y }]);
      } else if (interactionMode === 'add-marker' && isDm) {
        setEditingMarkerId(null);
        setDraftX(x);
        setDraftY(y);
        setMName('');
        setMSubtitle('');
        setMCategory('city');
        setMIconId('castle');
        setMEmoji('');
        setMSize('md');
        setIconCatFilter('all');
        setIconSearchQuery('');
        setMColor('#d4a017');
        setMDesc('');
        setMLoreId('');
        setMAccess({ mode: 'all', accounts: [] });
        setMarkerModalOpen(true);
        setInteractionMode('browse');
      } else if (interactionMode === 'move-party' && isDm && mapState) {
        patchMapMutation.mutate({
          partyPos: { ...mapState.partyPos, x, y, visible: true }
        });
        setInteractionMode('browse');
        showToast('Позиция отряда обновлена');
      }
    };

    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [interactionMode, isDm, mapState, patchMapMutation, showToast]);

  // Render markers overlay with rich hover tooltips
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showMarkers) return;

    const baseScale = Math.max(0.75, Math.min(1.15, 0.72 + zoomLevel * 0.14));

    for (const m of markers) {
      const { x, y } = getMarkerCoords(m);
      const color = m.color || '#d4a017';
      const isSelected = m.id === selectedMapMarkerId;
      const linkedLore = findLinkedLoreForMarker(m);

      const mSizeVal = typeof m.size === 'string' ? m.size : 'md';
      let rawSize = 36;
      if (mSizeVal === 'sm') rawSize = 28;
      else if (mSizeVal === 'lg') rawSize = 44;
      else if (mSizeVal === 'xl') rawSize = 54;
      const sizePx = Math.round(rawSize * baseScale);

      const emojiStr = typeof m.emojiOverride === 'string' ? m.emojiOverride.trim() : '';
      let innerIcon = '';
      if (emojiStr) {
        innerIcon = `<text x="0" y="0" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="700" dominant-baseline="central" style="pointer-events:none;">${escapeHtml(emojiStr)}</text>`;
      } else {
        const ic = getMapIconById(getMarkerPinIconId(m));
        if (ic) {
          innerIcon = `<g transform="translate(-14.5,-14.5) scale(0.0566406)" style="color:#ffffff;pointer-events:none;">${ic.body}</g>`;
        }
      }

      const icon = L.divIcon({
        className: 'gh-map-pin-wrap',
        html: `<div class="gh-map-pin-icon" style="width:${sizePx}px;height:${sizePx}px;">
          <svg viewBox="-23 -23 46 46" width="${sizePx}" height="${sizePx}" style="display:block;overflow:visible;">
            ${isSelected ? '<circle cx="0" cy="0" r="24" fill="none" stroke="#ffd700" stroke-width="2.6" stroke-dasharray="5 3"/>' : ''}
            <circle cx="0" cy="0" r="20" fill="${escapeHtml(color)}" stroke="#0b0e14" stroke-width="2.4"/>
            <circle cx="0" cy="0" r="16.5" fill="rgba(12,17,22,0.34)"/>
            ${innerIcon}
          </svg>
        </div>`,
        iconSize: [sizePx, sizePx],
        iconAnchor: [sizePx / 2, sizePx / 2]
      });

      const marker = L.marker(toLatLng(x, y), { icon });
      marker.bindTooltip(buildMarkerTooltipHtml(m, linkedLore?.name), {
        direction: 'top',
        offset: [0, -sizePx / 2],
        className: 'gh-map-tooltip',
        opacity: 1
      });
      marker.on('click', () => {
        setSelectedRegionId(null);
        setSelectedMapMarkerId(m.id);
      });
      marker.addTo(layer);
    }
  }, [markers, showMarkers, zoomLevel, selectedMapMarkerId, setSelectedMapMarkerId, loreLookup]);

  // Focus map when selectedMapMarkerId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedMapMarkerId) return;
    const target = markers.find((m) => m.id === selectedMapMarkerId);
    if (!target) return;
    const { x, y } = getMarkerCoords(target);
    map.setView(toLatLng(x, y), Math.max(map.getZoom(), 2.5), { animate: true });
  }, [selectedMapMarkerId, markers]);

  // Render regions overlay with tooltips and clickable selection
  useEffect(() => {
    const layer = regionsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showRegions) return;

    for (const reg of regions) {
      const pts = Array.isArray(reg.points) ? reg.points : [];
      const latLngs: L.LatLng[] = [];
      for (const pt of pts) {
        if (pt && typeof pt === 'object' && 'x' in pt && 'y' in pt) {
          latLngs.push(toLatLng(Number((pt as { x: number }).x), Number((pt as { y: number }).y)));
        }
      }
      if (latLngs.length >= 3) {
        const isSel = selectedRegionId === reg.id;
        const poly = L.polygon(latLngs, {
          color: reg.color || '#38bdf8',
          weight: isSel ? 3 : 2,
          fillOpacity: isSel ? 0.24 : 0.14
        });
        const preview = reg.description ? stripWikiSyntaxForPreview(reg.description, 110) : '';
        const regTipHtml = `
          <div class="gh-tt-wrap">
            <div class="gh-tt-title">${escapeHtml(reg.name)}</div>
            <div class="gh-tt-sub">Регион карты</div>
            ${preview ? `<div class="gh-tt-desc">${escapeHtml(preview)}</div>` : ''}
          </div>
        `;
        poly.bindTooltip(regTipHtml, { sticky: true, className: 'gh-map-tooltip', opacity: 1 });
        poly.on('click', () => {
          setSelectedMapMarkerId(null);
          setSelectedRegionId(reg.id);
        });
        poly.addTo(layer);
      }
    }
  }, [regions, showRegions, selectedRegionId, setSelectedMapMarkerId]);

  // Render party token overlay
  useEffect(() => {
    const layer = partyLayerRef.current;
    if (!layer || !mapState) return;
    layer.clearLayers();
    if (!showParty || mapState.partyPos.visible === false) return;

    const px = Number(mapState.partyPos.x ?? MAP_W / 2);
    const py = Number(mapState.partyPos.y ?? MAP_H / 2);

    const partyIcon = L.divIcon({
      className: 'gh-party-icon',
      html: `<div style="width:28px;height:28px;border-radius:999px;background:#ef4444;border:3px solid #fef08a;box-shadow:0 0 14px rgba(239,68,68,0.85);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:12px;">О</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });

    const mk = L.marker(toLatLng(px, py), { icon: partyIcon });
    mk.bindTooltip(
      '<div class="gh-tt-wrap"><div class="gh-tt-title">Отряд игроков</div><div class="gh-tt-sub">Текущая позиция на карте</div></div>',
      { direction: 'top', className: 'gh-map-tooltip', opacity: 1 }
    );
    mk.addTo(layer);
  }, [mapState, showParty]);

  // Render route polyline + points
  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (routePoints.length === 0) return;

    const latLngs = routePoints.map((p) => toLatLng(p.x, p.y));
    if (latLngs.length >= 2) {
      L.polyline(latLngs, { color: '#facc15', weight: 4, dashArray: '8 6' }).addTo(layer);
    }

    for (let i = 0; i < latLngs.length; i += 1) {
      L.circleMarker(latLngs[i], {
        radius: i === 0 || i === latLngs.length - 1 ? 6 : 5,
        color: '#0c1116',
        fillColor: i === 0 ? '#4ade80' : '#facc15',
        fillOpacity: 1,
        weight: 2
      }).addTo(layer);
    }
  }, [routePoints]);

  // Full v2 Travel Breakdown calculation
  const travelStats = useMemo(() => {
    const milesPerHex30 = mapState?.milesPerHex30 ?? 30;
    const unitsPerMile = HEX30_HEIGHT_SVG / milesPerHex30;
    const baseMph = computeEffectiveMph(calcCfg);
    const weatherMult = calcCfg.weatherPenalty ? 0.5 : 1.0;
    const hpd = Math.max(1, Math.min(24, Number(calcCfg.hoursPerDay) || 8));

    const defaultTerrain = TERRAIN_MAP.get(calcCfg.terrainId) ?? TERRAINS[0];
    const effectiveDefaultMult = calcCfg.ignoreTerrain ? 1.0 : defaultTerrain.mult;
    const effectiveMphDisplay = baseMph * weatherMult * effectiveDefaultMult;
    const kmhDisplay = effectiveMphDisplay * KM_PER_MILE;
    const fpmDisplay = Math.round((effectiveMphDisplay * 5280) / 60);
    const milesPerDayDisplay = effectiveMphDisplay * hpd;

    const segments: Array<{ index: number; miles: number; terrainId: string; mult: number; hours: number }> = [];
    let totalMiles = 0;
    let totalActiveHours = 0;

    if (routePoints.length >= 2) {
      for (let i = 1; i < routePoints.length; i += 1) {
        const a = routePoints[i - 1];
        const b = routePoints[i];
        const distSvg = Math.hypot(b.x - a.x, b.y - a.y);
        const segMiles = distSvg / unitsPerMile;
        const segTerrainId = segmentTerrains[i] ?? calcCfg.terrainId;
        const tObj = TERRAIN_MAP.get(segTerrainId) ?? defaultTerrain;
        const mult = calcCfg.ignoreTerrain ? 1.0 : tObj.mult;
        const segMph = Math.max(0.05, baseMph * mult * weatherMult);
        const segHours = segMiles / segMph;
        totalMiles += segMiles;
        totalActiveHours += segHours;
        segments.push({ index: i, miles: segMiles, terrainId: segTerrainId, mult, hours: segHours });
      }
    } else {
      totalMiles = Math.max(0, manualMiles);
      const mph = Math.max(0.05, baseMph * effectiveDefaultMult * weatherMult);
      totalActiveHours = totalMiles / mph;
    }

    const { elapsedMinutes, nightsCount } = computeElapsedMinutesWithRests(totalActiveHours, hpd);
    const etaDate = computeArrivalDate(worldState?.currentMinute, totalActiveHours, hpd);

    return {
      hasRoute: routePoints.length >= 2,
      milesPerHex30,
      hexes30: totalMiles / milesPerHex30,
      hexes6: totalMiles / Math.max(1, milesPerHex30 / 5),
      effectiveMphDisplay,
      kmhDisplay,
      fpmDisplay,
      milesPerDayDisplay,
      hpd,
      totalMiles,
      totalActiveHours,
      elapsedMinutes,
      nightsCount,
      etaDate,
      segments
    };
  }, [routePoints, segmentTerrains, manualMiles, calcCfg, mapState?.milesPerHex30, worldState?.currentMinute]);

  const applyPreset = (presetId: string) => {
    const preset = PRESET_MAP.get(presetId) ?? TRANSPORT_PRESETS[0];
    setCalcCfg((prev) => ({
      ...prev,
      presetId: preset.id,
      speedFt: preset.speedFt !== null ? preset.speedFt : prev.speedFt,
      fixedMph: preset.fixedMph,
      hoursPerDay: preset.hoursPerDay,
      isShip: preset.isShip,
      ignoreTerrain: preset.ignoresTerrain,
      riverFlow: preset.isRiverCapable ? prev.riverFlow : 'none'
    }));
  };

  const openEditMarkerModal = (marker: MapMarker) => {
    const coords = getMarkerCoords(marker);
    setEditingMarkerId(marker.id);
    setDraftX(coords.x);
    setDraftY(coords.y);
    setMName(marker.name);
    setMSubtitle(typeof marker.subtitle === 'string' ? marker.subtitle : '');
    setMCategory(typeof marker.category === 'string' ? marker.category : 'city');
    setMIconId(getMarkerPinIconId(marker));
    setMEmoji(typeof marker.emojiOverride === 'string' ? marker.emojiOverride : '');
    setMSize(
      marker.size === 'sm' || marker.size === 'lg' || marker.size === 'xl' ? marker.size : 'md'
    );
    setIconCatFilter('all');
    setIconSearchQuery('');
    setMColor(marker.color || '#d4a017');
    setMDesc(marker.description || '');
    setMLoreId(typeof marker.loreEntryId === 'string' ? marker.loreEntryId : '');
    setMAccess(marker.access ?? { mode: 'all', accounts: [] });
    setMarkerModalOpen(true);
  };

  const handleSaveMarker = () => {
    if (!mapState || !mName.trim()) return;
    if (editingMarkerId) {
      const updated = markers.map((mk) =>
        mk.id === editingMarkerId
          ? {
              ...mk,
              name: mName.trim(),
              subtitle: mSubtitle.trim() || undefined,
              category: mCategory,
              iconId: mIconId || 'castle',
              icon: mIconId || 'castle',
              emojiOverride: mEmoji.trim() || undefined,
              size: mSize,
              color: mColor,
              description: mDesc.trim(),
              loreEntryId: mLoreId.trim() || undefined,
              access: mAccess
            }
          : mk
      );
      patchMapMutation.mutate({ markers: updated });
      showToast('Метка обновлена');
    } else {
      const nextMarker: MapMarker = {
        id: `m_${Date.now().toString(36)}`,
        name: mName.trim(),
        subtitle: mSubtitle.trim() || undefined,
        category: mCategory,
        iconId: mIconId || 'castle',
        icon: mIconId || 'castle',
        emojiOverride: mEmoji.trim() || undefined,
        size: mSize,
        x: draftX,
        y: draftY,
        color: mColor,
        description: mDesc.trim(),
        loreEntryId: mLoreId.trim() || undefined,
        access: mAccess
      };
      patchMapMutation.mutate({ markers: [...markers, nextMarker] });
      setSelectedMapMarkerId(nextMarker.id);
      showToast('Метка добавлена на карту');
    }
    setMarkerModalOpen(false);
    setEditingMarkerId(null);
  };

  const handleDeleteMarker = (id: string) => {
    if (!mapState) return;
    patchMapMutation.mutate({ markers: markers.filter((m) => m.id !== id) });
    if (selectedMapMarkerId === id) setSelectedMapMarkerId(null);
    showToast('Метка удалена');
  };

  const handleRoll = async (expr: string, label = 'Бросок с карты') => {
    try {
      const res = await rollDiceViaApi(expr, label);
      showToast(`${label}: ${res.total}`);
    } catch {
      showToast('Ошибка броска', 'err');
    }
  };

  const handleOpenLoreByTitle = (title: string) => {
    const clean = title.trim().toLowerCase();
    const hit =
      loreLookup.byNameLower.get(clean) ??
      loreEntries.find((e) => e.name.toLowerCase().includes(clean));
    if (hit) {
      setSelectedLoreEntryId(hit.id);
      setActiveTab('lore');
    } else {
      showToast(`Статья «${title}» не найдена в Лоре`, 'err');
    }
  };

  const renderMapRichText = (rawText: string, labelPrefix: string) => {
    const parts = rawText.split(/(\[\[[^\]]+\]\])/g);
    return parts.map((part, idx) => {
      if (part.startsWith('[[') && part.endsWith(']]')) {
        const inner = part.slice(2, -2).trim();
        return (
          <button
            key={`wiki-${idx}-${inner}`}
            type="button"
            className="wiki-link-btn"
            onClick={() => handleOpenLoreByTitle(inner)}
          >
            {inner}
          </button>
        );
      }
      return (
        <FormattedDiceText
          key={`txt-${idx}`}
          text={part}
          labelPrefix={labelPrefix}
          spellIndex={spellIndex}
          onRoll={handleRoll}
          onSpellClick={(name) => setSpellModalQuery(name)}
        />
      );
    });
  };

  const filteredMarkers = useMemo(() => {
    const q = searchMarkers.trim().toLowerCase();
    return markers.filter((m) => {
      if (markerCatFilter !== 'all' && String(m.category || '') !== markerCatFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        String(m.description || '').toLowerCase().includes(q) ||
        String(m.subtitle || '').toLowerCase().includes(q)
      );
    });
  }, [markers, searchMarkers, markerCatFilter]);

  const selectedMarker = markers.find((m) => m.id === selectedMapMarkerId) ?? null;
  const selectedRegion = regions.find((r) => r.id === selectedRegionId) ?? null;

  const selectedMarkerLore = selectedMarker ? findLinkedLoreForMarker(selectedMarker) : null;
  const selectedRegionLore = selectedRegion ? findLinkedLoreForRegion(selectedRegion) : null;

  const currentPreset = PRESET_MAP.get(calcCfg.presetId) ?? TRANSPORT_PRESETS[0];

  const startRouteFromPartyToMarker = (marker: MapMarker) => {
    const coords = getMarkerCoords(marker);
    const px = Number(mapState?.partyPos?.x ?? MAP_W / 2);
    const py = Number(mapState?.partyPos?.y ?? MAP_H / 2);
    setRoutePoints([
      { x: px, y: py },
      { x: coords.x, y: coords.y }
    ]);
    setSegmentTerrains({});
    setSideTab('calc');
    setInteractionMode('browse');
    showToast(`Построен маршрут от отряда до «${marker.name}»`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Toolbar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            className={`btn btn-sm ${interactionMode === 'browse' ? 'btn-primary' : ''}`}
            onClick={() => setInteractionMode('browse')}
          >
            <Compass size={15} />
            Обзор
          </button>

          <button
            type="button"
            className={`btn btn-sm ${interactionMode === 'route' ? 'btn-primary' : ''}`}
            onClick={() => {
              setInteractionMode(interactionMode === 'route' ? 'browse' : 'route');
              setSideTab('calc');
            }}
          >
            <RouteIcon size={15} />
            Маршрут {routePoints.length > 0 ? `(${routePoints.length})` : ''}
          </button>

          {routePoints.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setRoutePoints([]);
                setSegmentTerrains({});
              }}
            >
              Сбросить путь
            </button>
          )}

          {isDm && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${interactionMode === 'add-marker' ? 'btn-gold' : ''}`}
                onClick={() => setInteractionMode(interactionMode === 'add-marker' ? 'browse' : 'add-marker')}
              >
                <Plus size={15} />
                Метка на карте
              </button>
              <button
                type="button"
                className={`btn btn-sm ${interactionMode === 'move-party' ? 'btn-gold' : ''}`}
                onClick={() => setInteractionMode(interactionMode === 'move-party' ? 'browse' : 'move-party')}
              >
                <Navigation size={15} />
                Переместить отряд
              </button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            className={`btn btn-sm ${showMarkers ? 'btn-primary' : ''}`}
            onClick={() => setShowMarkers((v) => !v)}
          >
            {showMarkers ? <Eye size={14} /> : <EyeOff size={14} />}
            Метки ({markers.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showRegions ? 'btn-primary' : ''}`}
            onClick={() => setShowRegions((v) => !v)}
          >
            <Layers size={14} />
            Регионы ({regions.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showParty ? 'btn-primary' : ''}`}
            onClick={() => setShowParty((v) => !v)}
          >
            <Users size={14} />
            Отряд
          </button>
        </div>
      </div>

      <div className="gh-map-workspace">
        {/* Sidebar */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Selected Marker Card */}
          {selectedMarker && (
            <div className="statblock-card" style={{ padding: '12px', gap: '8px', borderColor: selectedMarker.color || 'var(--accent-gold)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
                  <div
                    className="gh-mli-icon"
                    style={{ background: selectedMarker.color || '#d4a017', width: '36px', height: '36px' }}
                  >
                    <MapPinSvg
                      iconId={getMarkerPinIconId(selectedMarker)}
                      emojiOverride={typeof selectedMarker.emojiOverride === 'string' ? selectedMarker.emojiOverride : undefined}
                      size={22}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ color: 'var(--text-gold)', fontSize: '1rem', display: 'block' }}>{selectedMarker.name}</strong>
                    {Boolean(selectedMarker.category || selectedMarker.subtitle) && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {[
                          CATEGORY_LABEL_MAP.get(String(selectedMarker.category || '')) || '',
                          typeof selectedMarker.subtitle === 'string' ? selectedMarker.subtitle : ''
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Закрыть карточку метки"
                  onClick={() => setSelectedMapMarkerId(null)}
                >
                  <X size={15} />
                </button>
              </div>

              {selectedMarker.description && (
                <div style={{ fontSize: '0.86rem', color: 'var(--text-main)', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                  {renderMapRichText(selectedMarker.description, selectedMarker.name)}
                </div>
              )}

              {/* Direct Lore Link + Inline [[Wiki]] Links */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {selectedMarkerLore && (
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => {
                      setSelectedLoreEntryId(selectedMarkerLore.id);
                      setActiveTab('lore');
                    }}
                  >
                    <BookOpen size={14} />
                    Открыть в Лоре
                    {Boolean(selectedMarkerLore.meta?.isShop) && (
                      <ShoppingBag size={12} style={{ marginLeft: '3px' }} />
                    )}
                  </button>
                )}

                {extractWikiLinks(selectedMarker.description || '')
                  .filter((w) => !selectedMarkerLore || w.toLowerCase() !== selectedMarkerLore.name.toLowerCase())
                  .map((wikiTitle) => (
                    <button
                      key={wikiTitle}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleOpenLoreByTitle(wikiTitle)}
                    >
                      <Sparkles size={13} />
                      {wikiTitle}
                    </button>
                  ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', borderTop: '1px solid var(--border-color)', paddingTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => startRouteFromPartyToMarker(selectedMarker)}
                >
                  <RouteIcon size={13} />
                  Маршрут от отряда
                </button>
                {isDm && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        if (!mapState) return;
                        const c = getMarkerCoords(selectedMarker);
                        patchMapMutation.mutate({ partyPos: { ...mapState.partyPos, x: c.x, y: c.y, visible: true } });
                        showToast(`Отряд перемещён в «${selectedMarker.name}»`);
                      }}
                    >
                      <Flag size={13} />
                      Отряд сюда
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Редактировать метку"
                      onClick={() => openEditMarkerModal(selectedMarker)}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      aria-label="Удалить метку"
                      onClick={() => handleDeleteMarker(selectedMarker.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Selected Region Card */}
          {selectedRegion && (
            <div className="statblock-card" style={{ padding: '12px', gap: '8px', borderColor: selectedRegion.color || '#38bdf8' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <strong style={{ color: 'var(--text-main)', fontSize: '1rem' }}>{selectedRegion.name}</strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Регион Оэрта</div>
                </div>
                <button type="button" className="btn-icon" aria-label="Закрыть регион" onClick={() => setSelectedRegionId(null)}>
                  <X size={15} />
                </button>
              </div>
              {selectedRegion.description && (
                <div style={{ fontSize: '0.86rem', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                  {renderMapRichText(selectedRegion.description, selectedRegion.name)}
                </div>
              )}
              {isDm && selectedRegion.dmNotes && (
                <div style={{ fontSize: '0.82rem', padding: '6px 8px', borderRadius: '6px', border: '1px dashed var(--border-color)' }}>
                  <strong style={{ color: 'var(--text-gold)', display: 'block' }}>Заметки Мастера:</strong>
                  {selectedRegion.dmNotes}
                </div>
              )}
              {selectedRegionLore && (
                <div>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => {
                      setSelectedLoreEntryId(selectedRegionLore.id);
                      setActiveTab('lore');
                    }}
                  >
                    <BookOpen size={14} />
                    Открыть в Лоре: {selectedRegionLore.name}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Sidebar Subtabs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '6px' }}>
            <button
              type="button"
              className={`btn btn-sm ${sideTab === 'calc' ? 'btn-primary' : ''}`}
              onClick={() => setSideTab('calc')}
            >
              Путь и метки
            </button>
            <button
              type="button"
              className={`btn btn-sm ${sideTab === 'regions' ? 'btn-primary' : ''}`}
              onClick={() => setSideTab('regions')}
            >
              Список областей
            </button>
          </div>

          {sideTab === 'calc' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Current Oerth Weather Strip */}
              {weatherSummary && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-input)',
                    fontSize: '0.82rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                    <strong>{weatherSummary.dateText}</strong>
                    <span className="badge">{weatherSummary.clockText}</span>
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    Погода: <strong style={{ color: weatherSummary.isSevere ? '#f87171' : 'var(--text-main)' }}>{weatherSummary.condition}</strong> ({weatherSummary.tempC > 0 ? `+${weatherSummary.tempC}` : weatherSummary.tempC} °C)
                  </div>
                </div>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={calcCfg.weatherPenalty}
                  onChange={(e) => setCalcCfg((prev) => ({ ...prev, weatherPenalty: e.target.checked }))}
                />
                <CloudRain size={14} />
                Штраф тяжёлой погоды (×0.5)
              </label>

              {/* Transport Preset */}
              <div className="form-field">
                <label className="form-label" htmlFor="map-transport-preset">Способ передвижения / Транспорт</label>
                <select
                  id="map-transport-preset"
                  className="select"
                  value={calcCfg.presetId}
                  onChange={(e) => applyPreset(e.target.value)}
                >
                  {TRANSPORT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
                {currentPreset.hint && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px' }}>{currentPreset.hint}</div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="map-speed-ft">Скорость (фт / ход)</label>
                  <input
                    id="map-speed-ft"
                    type="number"
                    min={1}
                    max={5000}
                    step={5}
                    className="input"
                    value={calcCfg.speedFt}
                    onChange={(e) =>
                      setCalcCfg((prev) => ({
                        ...prev,
                        presetId: 'custom',
                        fixedMph: null,
                        speedFt: Math.max(1, Number(e.target.value) || 30)
                      }))
                    }
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="map-formula-mode">Режим расчёта</label>
                  <select
                    id="map-formula-mode"
                    className="select"
                    value={calcCfg.formulaMode}
                    onChange={(e) =>
                      setCalcCfg((prev) => ({ ...prev, formulaMode: e.target.value as 'phb' | 'tactical' }))
                    }
                  >
                    <option value="phb">Походный темп (фт/10)</option>
                    <option value="tactical">Точный (600 х/ч)</option>
                  </select>
                </div>
              </div>

              {calcCfg.formulaMode === 'phb' ? (
                <div className="form-field">
                  <label className="form-label" htmlFor="map-pace">Походный темп</label>
                  <select
                    id="map-pace"
                    className="select"
                    value={calcCfg.pace}
                    onChange={(e) => setCalcCfg((prev) => ({ ...prev, pace: e.target.value as 'slow' | 'normal' | 'fast' }))}
                  >
                    <option value="slow">Медленный (×2/3 — можно скрываться)</option>
                    <option value="normal">Обычный (×1 — стандарт)</option>
                    <option value="fast">Быстрый (×4/3 — −5 к пасс. Внимательности)</option>
                  </select>
                </div>
              ) : (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={calcCfg.dash}
                    onChange={(e) => setCalcCfg((prev) => ({ ...prev, dash: e.target.checked }))}
                  />
                  Рывок каждый ход (×2 скорости)
                </label>
              )}

              {currentPreset.isRiverCapable && (
                <div className="form-field">
                  <label className="form-label" htmlFor="map-river-flow">Течение реки</label>
                  <select
                    id="map-river-flow"
                    className="select"
                    value={calcCfg.riverFlow}
                    onChange={(e) =>
                      setCalcCfg((prev) => ({ ...prev, riverFlow: e.target.value as 'none' | 'downstream' | 'upstream' }))
                    }
                  >
                    <option value="none">Стоячая вода (0 миль/ч)</option>
                    <option value="downstream">По течению (+1.5 миль/ч)</option>
                    <option value="upstream">Против течения (−1.0 миль/ч)</option>
                  </select>
                </div>
              )}

              {/* Live Speed Cards */}
              <div className="gh-speed-grid">
                <div className="gh-speed-card is-primary">
                  <span className="gh-sc-label">Скорость в пути</span>
                  <strong className="gh-sc-val">{travelStats.effectiveMphDisplay.toFixed(2)} миль/ч</strong>
                  <span className="gh-sc-sub">{travelStats.kmhDisplay.toFixed(2)} км/ч • {travelStats.fpmDisplay} фт/мин</span>
                </div>
                <div className="gh-speed-card">
                  <span className="gh-sc-label">Дневной переход</span>
                  <strong className="gh-sc-val">{travelStats.milesPerDayDisplay.toFixed(1)} миль/сут</strong>
                  <span className="gh-sc-sub">
                    {(travelStats.milesPerDayDisplay / travelStats.milesPerHex30).toFixed(2)} бол. / {(travelStats.milesPerDayDisplay / Math.max(1, travelStats.milesPerHex30 / 5)).toFixed(1)} мал.
                  </span>
                </div>
              </div>

              {/* Distance & March Hours per Day */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="map-manual-miles">
                    {travelStats.hasRoute ? 'По маршруту (миль)' : 'Расстояние (миль)'}
                  </label>
                  <input
                    id="map-manual-miles"
                    type="number"
                    min={0}
                    step={0.5}
                    className="input"
                    disabled={travelStats.hasRoute}
                    value={travelStats.hasRoute ? Number(travelStats.totalMiles.toFixed(1)) : manualMiles}
                    onChange={(e) => setManualMiles(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="map-hours-day">Часов марша в сутки</label>
                  <input
                    id="map-hours-day"
                    type="number"
                    min={1}
                    max={24}
                    step={1}
                    className="input"
                    value={calcCfg.hoursPerDay}
                    onChange={(e) =>
                      setCalcCfg((prev) => ({
                        ...prev,
                        hoursPerDay: Math.max(1, Math.min(24, Number(e.target.value) || 8))
                      }))
                    }
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="map-terrain">Местность</label>
                <select
                  id="map-terrain"
                  className="select"
                  value={calcCfg.terrainId}
                  onChange={(e) => setCalcCfg((prev) => ({ ...prev, terrainId: e.target.value }))}
                >
                  {TERRAINS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={calcCfg.ignoreTerrain}
                  onChange={(e) => setCalcCfg((prev) => ({ ...prev, ignoreTerrain: e.target.checked }))}
                />
                Игнорировать штраф рельефа (полёт / вода)
              </label>

              {calcCfg.hoursPerDay > 8 && !calcCfg.isShip && (
                <div className="gh-forced-warn">
                  <strong>Форсированный марш ({calcCfg.hoursPerDay} ч/сут):</strong> после 8-го часа — спасбросок Телосложения каждый лишний час (до <strong>СЛ {10 + Math.round(calcCfg.hoursPerDay - 8)}</strong>), провал даёт 1 уровень Истощения.
                </div>
              )}

              {/* Route segments breakdown */}
              {travelStats.segments.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '150px', overflowY: 'auto' }}>
                  <span className="form-label">Участки маршрута ({travelStats.segments.length})</span>
                  {travelStats.segments.map((seg) => (
                    <div
                      key={seg.index}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr auto',
                        gap: '6px',
                        alignItems: 'center',
                        fontSize: '0.78rem',
                        padding: '4px 6px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)'
                      }}
                    >
                      <span>#{seg.index}: {seg.miles.toFixed(1)} м.</span>
                      <select
                        className="select"
                        style={{ padding: '2px 6px', fontSize: '0.76rem' }}
                        value={seg.terrainId}
                        onChange={(e) =>
                          setSegmentTerrains((prev) => ({ ...prev, [seg.index]: e.target.value }))
                        }
                      >
                        {TERRAINS.map((t) => (
                          <option key={t.id} value={t.id}>{t.badge}</option>
                        ))}
                      </select>
                      <span style={{ color: 'var(--text-muted)' }}>{formatDurationHours(seg.hours)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Final Rest & Arrival Box */}
              <div className="gh-trip-result-box">
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Дистанция: <strong style={{ color: 'var(--text-main)' }}>{travelStats.totalMiles.toFixed(1)} миль</strong> ({travelStats.hexes30.toFixed(2)} гексов по {travelStats.milesPerHex30} м.)
                </div>
                <div className="gh-trip-times">
                  <div>
                    <span>Чистое ходовое время:</span>
                    <strong>{formatDurationHours(travelStats.totalActiveHours)}</strong>
                  </div>
                  <div>
                    <span>С учётом привалов и ночёвок:</span>
                    <strong style={{ color: 'var(--text-gold)' }}>
                      {formatTripWithRests(travelStats.totalActiveHours, travelStats.hpd)}
                    </strong>
                  </div>
                  {travelStats.etaDate && (
                    <div>
                      <span>Прибытие (Оэрт):</span>
                      <strong style={{ color: 'var(--text-main)' }}>
                        {travelStats.etaDate.dayInPeriod} {travelStats.etaDate.period.name} {travelStats.etaDate.year} ОЛ,{' '}
                        {formatClock(travelStats.etaDate.hour, travelStats.etaDate.minute)}
                      </strong>
                    </div>
                  )}
                </div>

                {isDm && travelStats.totalActiveHours > 0 && worldState && (
                  <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      disabled={advanceWorldMutation.isPending}
                      onClick={() => advanceWorldMutation.mutate(Math.round(travelStats.totalActiveHours * 60))}
                    >
                      <CalendarClock size={13} />
                      +Ходовое
                    </button>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      style={{ flex: 1 }}
                      disabled={advanceWorldMutation.isPending}
                      onClick={() => advanceWorldMutation.mutate(travelStats.elapsedMinutes)}
                    >
                      <CalendarClock size={13} />
                      +С ночёвками
                    </button>
                  </div>
                )}
              </div>

              {/* Markers list directly accessible under calculator */}
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="form-label">Метки на карте ({filteredMarkers.length})</span>
                <input
                  className="input"
                  value={searchMarkers}
                  onChange={(e) => setSearchMarkers(e.target.value)}
                  placeholder="Поиск меток..."
                />
                <select
                  className="select"
                  value={markerCatFilter}
                  onChange={(e) => setMarkerCatFilter(e.target.value)}
                >
                  {MARKER_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '260px', overflowY: 'auto' }}>
                  {filteredMarkers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`list-item-card ${selectedMapMarkerId === m.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedRegionId(null);
                        setSelectedMapMarkerId(m.id);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <div className="gh-mli-icon" style={{ background: m.color || '#d4a017' }}>
                          <MapPinSvg
                            iconId={getMarkerPinIconId(m)}
                            emojiOverride={typeof m.emojiOverride === 'string' ? m.emojiOverride : undefined}
                            size={19}
                          />
                        </div>
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.name}
                          </div>
                          {Boolean(m.category) && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {CATEGORY_LABEL_MAP.get(String(m.category)) ?? String(m.category)}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {sideTab === 'regions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '440px', overflowY: 'auto' }}>
              {regions.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>Регионы ещё не добавлены.</p>
              ) : (
                regions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`list-item-card ${selectedRegionId === r.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedMapMarkerId(null);
                      setSelectedRegionId(r.id);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: r.color || '#38bdf8', flexShrink: 0 }} />
                      <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.name}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Leaflet canvas */}
        <div className="gh-map-stage" ref={mapContainerRef} />
      </div>

      {/* Add / Edit Marker Modal */}
      {markerModalOpen && (
        <div className="modal-overlay" onClick={() => setMarkerModalOpen(false)}>
          <div className="modal-dialog" style={{ width: 'min(650px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editingMarkerId ? 'Редактировать метку' : 'Новая метка на карте'}</h2>
              <button type="button" className="btn-icon" onClick={() => setMarkerModalOpen(false)} aria-label="Закрыть">
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <div className="form-field">
                <label className="form-label">Название *</label>
                <input className="input" value={mName} onChange={(e) => setMName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">Подзаголовок (необяз.)</label>
                <input className="input" value={mSubtitle} onChange={(e) => setMSubtitle(e.target.value)} placeholder="Напр. Вольный город" />
              </div>
              <div className="form-field">
                <label className="form-label">Категория</label>
                <select className="select" value={mCategory} onChange={(e) => setMCategory(e.target.value)}>
                  {MARKER_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Размер на карте</label>
                <select className="select" value={mSize} onChange={(e) => setMSize(e.target.value as 'sm' | 'md' | 'lg' | 'xl')}>
                  <option value="sm">Мелкая</option>
                  <option value="md">Средняя</option>
                  <option value="lg">Крупная</option>
                  <option value="xl">Огромная</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '10px', alignItems: 'end' }}>
              <div className="form-field">
                <label className="form-label">Цвет метки</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    type="color"
                    value={mColor}
                    onChange={(e) => setMColor(e.target.value)}
                    style={{ width: '44px', height: '34px', padding: '2px' }}
                  />
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`gh-color-swatch ${mColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
                      style={{ background: hex }}
                      title={hex}
                      onClick={() => setMColor(hex)}
                    />
                  ))}
                </div>
              </div>
              <div className="form-field" style={{ width: '150px' }}>
                <label className="form-label">Свой символ (опц.)</label>
                <input
                  className="input"
                  maxLength={4}
                  value={mEmoji}
                  onChange={(e) => setMEmoji(e.target.value)}
                  placeholder="Напр.: A, IV, !"
                />
              </div>
            </div>

            {/* Visual 48-icon Picker Grid */}
            <div className="gh-icon-picker-wrap">
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.84rem' }}>Выбор иконки:</strong>
                <select
                  className="select"
                  value={iconCatFilter}
                  onChange={(e) => setIconCatFilter(e.target.value)}
                  style={{ width: 'auto', minWidth: '150px', padding: '4px 8px', fontSize: '0.82rem' }}
                >
                  {MAP_ICON_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <input
                  type="search"
                  className="input"
                  value={iconSearchQuery}
                  onChange={(e) => setIconSearchQuery(e.target.value)}
                  placeholder="Фильтр иконок..."
                  style={{ flex: 1, minWidth: '130px', padding: '4px 8px', fontSize: '0.82rem' }}
                />
              </div>
              <div className="gh-icon-picker-grid">
                {MAP_ICONS.filter((ic) => {
                  if (iconCatFilter !== 'all' && ic.category !== iconCatFilter) return false;
                  const q = iconSearchQuery.trim().toLowerCase();
                  if (q && !ic.label.toLowerCase().includes(q) && !ic.slug.toLowerCase().includes(q)) return false;
                  return true;
                }).map((ic) => {
                  const active = mIconId === ic.id;
                  return (
                    <button
                      key={ic.id}
                      type="button"
                      className={`gh-icon-pick-btn ${active ? 'active' : ''}`}
                      title={ic.label}
                      onClick={() => {
                        setMIconId(ic.id);
                        if (!editingMarkerId && ic.defaultColor) {
                          setMColor(ic.defaultColor);
                        }
                      }}
                    >
                      <svg
                        viewBox={ic.viewBox || '0 0 512 512'}
                        width={26}
                        height={26}
                        style={{ color: active ? '#facc15' : 'currentColor' }}
                        dangerouslySetInnerHTML={{ __html: ic.body }}
                      />
                      <span>{ic.label.split('/')[0].trim()}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Статья Лора (привязка)</label>
              <select className="select" value={mLoreId} onChange={(e) => setMLoreId(e.target.value)}>
                <option value="">Не выбрано (автопоиск по имени)</option>
                {loreEntries.map((le) => (
                  <option key={le.id} value={le.id}>{le.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Описание (поддерживает [[Вики-ссылки]] и броски)</label>
              <textarea className="textarea" rows={3} value={mDesc} onChange={(e) => setMDesc(e.target.value)} />
            </div>
            <AccessPicker value={mAccess} onChange={setMAccess} />
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Иконки: Game-icons.net (Lorc, Delapouite, Skoll, sbed) — CC BY 3.0
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn" onClick={() => setMarkerModalOpen(false)}>Отмена</button>
              <button type="button" className="btn btn-primary" disabled={!mName.trim()} onClick={handleSaveMarker}>
                {editingMarkerId ? 'Сохранить' : 'Создать метку'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
