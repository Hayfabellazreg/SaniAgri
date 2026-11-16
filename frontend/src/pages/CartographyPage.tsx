import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { Farmer } from '../types/farmer';
import api from '../services/api';

// Types pour la cartographie
export interface SensorNode {
  id: string;
  name: string;
  type: string;
  dx: number; // Décalage en mètres par rapport au centre de la parcelle
  dy: number;
}

export interface ZoneFeature {
  id: number;
  farmerId: string;
  farmerName: string;
  name: string;
  crop: string;
  center: [number, number]; // [lat, lng]
  w: number; // Largeur en mètres
  h: number; // Hauteur en mètres
  rot: number; // Rotation en degrés
  status: 'sain' | 'alerte' | 'malade';
  disease: string;
  conf: number | null;
  moist: number;
  irr: string;
  yield: number;
  sensors: SensorNode[];
}

// Coordonnées de base par exploitant
export const SANIA_DEFAULT_COORDS: [number, number] = [35.398105, 10.98988];
const STORAGE_KEY = 'saniagri-zones-mahdia-v2';
const LAT_M = 111320;
const lngM = (lat: number) => LAT_M * Math.cos((lat * Math.PI) / 180);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// Transformations géométriques (mètres <-> lat/lng avec rotation)
const toLL = (c: [number, number], dx: number, dy: number, rot: number): [number, number] => {
  const r = (rot * Math.PI) / 180;
  const x = dx * Math.cos(r) - dy * Math.sin(r);
  const y = dx * Math.sin(r) + dy * Math.cos(r);
  return [Number((c[0] + y / LAT_M).toFixed(6)), Number((c[1] + x / lngM(c[0])).toFixed(6))];
};

const fromLL = (c: [number, number], ll: [number, number], rot: number): [number, number] => {
  const r = (rot * Math.PI) / 180;
  const x = (ll[1] - c[1]) * lngM(c[0]);
  const y = (ll[0] - c[0]) * LAT_M;
  return [x * Math.cos(r) + y * Math.sin(r), -x * Math.sin(r) + y * Math.cos(r)];
};

const getCorners = (z: ZoneFeature): [number, number][] => {
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as [number, number][]
  ).map(([a, b]) => toLL(z.center, (a * z.w) / 2, (b * z.h) / 2, z.rot));
};

const sensorLL = (z: ZoneFeature, s: SensorNode): [number, number] => toLL(z.center, s.dx, s.dy, z.rot);

const clampSensor = (z: ZoneFeature, s: SensorNode) => {
  s.dx = clamp(s.dx, -z.w / 2 + 5, z.w / 2 - 5);
  s.dy = clamp(s.dy, -z.h / 2 + 5, z.h / 2 - 5);
};

const nf = (v: number, d = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const fmtLen = (m: number) => (m >= 1000 ? `${nf(m / 1000, 2)} km` : `${nf(m, 0)} m`);
const fmtHa = (sqm: number) => `${nf(sqm / 10000, 2)} ha`;
const fmtArea = (sqm: number) => `${fmtHa(sqm)} (${nf(sqm, 0)} m²)`;
const fmtCoord = (ll: [number, number]) => `${ll[0].toFixed(6)}, ${ll[1].toFixed(6)}`;

const SENSOR_TYPES = [
  { label: 'Humidité du sol', icon: '' },
  { label: 'Température & Climat', icon: '' },
  { label: 'pH & Qualité du sol', icon: '' },
  { label: "Niveau d'eau / Débit", icon: '' },
];

const CROPS = [
  { name: 'Oliviers (Chemlali / Sayali)', icon: '' },
  { name: 'Tomates maraîchères', icon: '' },
  { name: 'Poivrons & Piments', icon: '' },
  { name: 'Pommes de terre', icon: '' },
  { name: 'Agrumes & Grenadiers', icon: '' },
  { name: 'Maïs & Fourrage', icon: '' },
  { name: 'Blé dur & Céréales', icon: '' },
  { name: 'Fraises & Petits fruits', icon: '' },
  { name: 'Vignes de table', icon: '' },
];

// Fermiers par défaut
const DEFAULT_FARMERS: Farmer[] = [
  {
    id: '1',
    firstName: 'Mohamed',
    lastName: 'Ben Salem',
    email: 'mohamed@saniagri.com',
    phoneNumber: '+216 98 123 456',
    isActive: true,
    farmsCount: 1,
    farms: [
      { id: 'f1', name: 'Sania El Ktanine', location: 'Ksour Essef, Mahdia', areaHectares: 12.5 },
    ],
    createdAt: '2026-03-10T08:00:00Z',
  },
  {
    id: '2',
    firstName: 'Ahmed',
    lastName: 'Trabelsi',
    email: 'ahmed@saniagri.com',
    phoneNumber: '+216 55 987 654',
    isActive: true,
    farmsCount: 1,
    farms: [
      { id: 'f2', name: 'Ferme Verte du Nord', location: 'Beja', areaHectares: 25.0 },
    ],
    createdAt: '2026-03-12T10:30:00Z',
  },
  {
    id: '3',
    firstName: 'Fatma',
    lastName: 'Gharbi',
    email: 'fatma.gharbi@agri.tn',
    phoneNumber: '+216 22 345 678',
    isActive: true,
    farmsCount: 1,
    farms: [
      { id: 'f3', name: 'Verger El Baraka', location: 'Cap Bon, Nabeul', areaHectares: 8.5 },
    ],
    createdAt: '2026-03-15T14:15:00Z',
  },
];

// Parcelles associées à chaque exploitant
const getInitialZones = (): ZoneFeature[] => [
  // Parcelles de Mohamed Ben Salem (Sania El Ktanine, Ksour Essef / Mahdia - 35.398105, 10.989880)
  {
    id: 1,
    farmerId: '1',
    farmerName: 'Mohamed Ben Salem',
    name: 'Sania — Oliviers Nord',
    crop: 'Oliviers (Chemlali / Sayali)',
    center: [35.3996, 10.9886],
    w: 220,
    h: 160,
    rot: 8,
    status: 'sain',
    disease: 'Aucune',
    conf: 98,
    moist: 58,
    irr: 'Micro-irrigation au pied',
    yield: 85,
    sensors: [
      { id: 'ms1-1', name: 'Sonde Sol Olivier 1', type: 'Humidité du sol', dx: -50, dy: 30 },
      { id: 'ms1-2', name: 'Station Climat Nord', type: 'Température & Climat', dx: 45, dy: -25 },
    ],
  },
  {
    id: 2,
    farmerId: '1',
    farmerName: 'Mohamed Ben Salem',
    name: 'Sania — Maraîchage Tomates',
    crop: 'Tomates maraîchères',
    center: [35.3996, 10.9914],
    w: 200,
    h: 160,
    rot: 8,
    status: 'sain',
    disease: 'Aucune',
    conf: 96,
    moist: 64,
    irr: 'Goutte à goutte · prochain 18:00',
    yield: 88,
    sensors: [
      { id: 'ms2-1', name: 'Sonde Sol Tomates', type: 'Humidité du sol', dx: -40, dy: 10 },
      { id: 'ms2-2', name: 'Débit Pompe Sania', type: "Niveau d'eau / Débit", dx: 50, dy: -30 },
    ],
  },
  {
    id: 3,
    farmerId: '1',
    farmerName: 'Mohamed Ben Salem',
    name: 'Sania — Grenadiers & Agrumes',
    crop: 'Agrumes & Grenadiers',
    center: [35.3981, 10.9882],
    w: 210,
    h: 155,
    rot: 10,
    status: 'alerte',
    disease: 'Stress hydrique modéré',
    conf: 89,
    moist: 38,
    irr: 'Irrigation programmée ce soir',
    yield: 68,
    sensors: [
      { id: 'ms3-1', name: 'Sonde Sol Verger', type: 'Humidité du sol', dx: -45, dy: 20 },
    ],
  },
  {
    id: 4,
    farmerId: '1',
    farmerName: 'Mohamed Ben Salem',
    name: 'Sania — Poivrons & Piments',
    crop: 'Poivrons & Piments',
    center: [35.3981, 10.9915],
    w: 200,
    h: 155,
    rot: 10,
    status: 'sain',
    disease: 'Aucune',
    conf: 97,
    moist: 60,
    irr: 'Goutte à goutte automatisé',
    yield: 78,
    sensors: [
      { id: 'ms4-1', name: 'Sonde Sol Piments', type: 'Humidité du sol', dx: 0, dy: 0 },
    ],
  },

  // Parcelles de Ahmed Trabelsi (Béja - 36.7256, 9.1817)
  {
    id: 5,
    farmerId: '2',
    farmerName: 'Ahmed Trabelsi',
    name: 'Ferme Trabelsi — Céréales & Blé',
    crop: 'Blé dur & Céréales',
    center: [36.7256, 9.1817],
    w: 320,
    h: 220,
    rot: 0,
    status: 'sain',
    disease: 'Aucune',
    conf: 95,
    moist: 52,
    irr: 'Pluviale naturelle',
    yield: 60,
    sensors: [
      { id: 'at-1', name: 'Station Béja Nord', type: 'Température & Climat', dx: 0, dy: 0 },
    ],
  },

  // Parcelles de Fatma Gharbi (Nabeul - 36.4650, 10.7220)
  {
    id: 6,
    farmerId: '3',
    farmerName: 'Fatma Gharbi',
    name: 'Verger Gharbi — Agrumes Cap Bon',
    crop: 'Agrumes & Grenadiers',
    center: [36.465, 10.722],
    w: 250,
    h: 180,
    rot: 15,
    status: 'sain',
    disease: 'Aucune',
    conf: 99,
    moist: 62,
    irr: 'Micro-jet automatisé',
    yield: 90,
    sensors: [
      { id: 'fg-1', name: 'Sonde Humidité Cap Bon', type: 'Humidité du sol', dx: 30, dy: -20 },
    ],
  },
];

export const CartographyPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role !== 'Farmer';

  // Liste des fermiers — toujours utiliser les DEFAULT_FARMERS propres (pas le localStorage)
  // pour éviter les données corrompues ou importées du backend avec des noms incorrects
  const [farmers, setFarmers] = useState<Farmer[]>(DEFAULT_FARMERS);

  // Sélection de fermier (pour filtrer la sania de chaque exploitant)
  // Si l'utilisateur connecté est un Farmer, on sélectionne automatiquement son compte
  const [selectedFarmerId, setSelectedFarmerId] = useState<string>(() => {
    if (user?.role === 'Farmer') {
      // Chercher parmi les DEFAULT_FARMERS par email ou nom
      const byEmail = DEFAULT_FARMERS.find(
        (f) => f.email?.toLowerCase() === user.email?.toLowerCase()
      );
      if (byEmail) return byEmail.id;
      const byName = DEFAULT_FARMERS.find(
        (f) =>
          f.firstName?.toLowerCase() === user.firstName?.toLowerCase() &&
          f.lastName?.toLowerCase() === user.lastName?.toLowerCase()
      );
      if (byName) return byName.id;
      return user.id || '1';
    }
    return '1'; // Par défaut Mohamed Ben Salem (Sania El Ktanine, Mahdia)
  });

  const [farmerSearchQuery, setFarmerSearchQuery] = useState('');

  // Parcelles sauvegardées
  const [zones, setZones] = useState<ZoneFeature[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return getInitialZones();
  });

  const [activeZoneId, setActiveZoneId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<ZoneFeature | null>(null);
  const [zoneToDelete, setZoneToDelete] = useState<ZoneFeature | null>(null);
  const [mode, setMode] = useState<'health' | 'irrig' | 'yield'>('health');
  const [searchQuery, setSearchQuery] = useState('');
  const [baseMap, setBaseMap] = useState<'sat' | 'osm'>('sat');
  const [showSensors, setShowSensors] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Recherche directe de coordonnées GPS
  const [gpsInput, setGpsInput] = useState('35.398105, 10.989880');
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  // Unités largeur et hauteur
  const [widthUnit, setWidthUnit] = useState<'m' | 'km'>('m');
  const [heightUnit, setHeightUnit] = useState<'m' | 'km'>('m');

  const [leafletLoaded, setLeafletLoaded] = useState(() => typeof (window as any).L !== 'undefined');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const osmLayerRef = useRef<any>(null);
  const satLayerRef = useRef<any>(null);

  const zonesGroupRef = useRef<any>(null);
  const labelsGroupRef = useRef<any>(null);
  const sensorsGroupRef = useRef<any>(null);
  const draftGroupRef = useRef<any>(null);
  const saniaPinMarkerRef = useRef<any>(null);
  const polygonRefs = useRef<{ [id: number]: any }>({});
  const draftSensorMarkersRef = useRef<{ [id: string]: any }>({});
  const draftCenterMarkerRef = useRef<any>(null);
  const draftPolyRef = useRef<any>(null);

  // Charger les fermiers depuis l'API backend si disponible
  useEffect(() => {
    const loadBackendFarmers = async () => {
      try {
        const res = await api.get<Farmer[]>('/farmers');
        if (Array.isArray(res.data) && res.data.length > 0) {
          setFarmers(res.data);
        }
      } catch {
        // Mode offline/mock
      }
    };
    loadBackendFarmers();
  }, []);

  // Détection et injection robuste de Leaflet si nécessaire
  useEffect(() => {
    if (typeof (window as any).L !== 'undefined') {
      setLeafletLoaded(true);
      return;
    }

    const interval = setInterval(() => {
      if (typeof (window as any).L !== 'undefined') {
        setLeafletLoaded(true);
        clearInterval(interval);
      }
    }, 100);

    if (!document.getElementById('leaflet-cdn-js')) {
      if (!document.getElementById('leaflet-cdn-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-cdn-css';
        link.rel = 'stylesheet';
        link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.id = 'leaflet-cdn-js';
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';
      script.onload = () => setLeafletLoaded(true);
      document.head.appendChild(script);
    }

    return () => clearInterval(interval);
  }, []);

  // Sauvegarder les parcelles dans localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(zones));
    } catch {}
  }, [zones]);

  // Initialisation de la carte Leaflet
  useEffect(() => {
    if (!leafletLoaded || !mapContainerRef.current) return;
    const L = (window as any).L;
    if (!L) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: SANIA_DEFAULT_COORDS,
        zoom: 17,
        zoomControl: false,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      });

      const sat = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Imagery © Esri',
        }
      ).addTo(map);

      osmLayerRef.current = osm;
      satLayerRef.current = sat;

      zonesGroupRef.current = L.layerGroup().addTo(map);
      labelsGroupRef.current = L.layerGroup().addTo(map);
      sensorsGroupRef.current = L.layerGroup().addTo(map);
      draftGroupRef.current = L.layerGroup().addTo(map);

      // Repère GPS fixe Sania
      const pinHtml = `
        <div class="sania-target-pulse" title="Point GPS Sania: 35.398105, 10.989880">
          <div class="pulse-ring"></div>
          <span class="pin-symbol"></span>
        </div>
      `;
      const pinIcon = L.divIcon({
        className: 'sania-pin-wrap',
        html: pinHtml,
        iconSize: [32, 32],
      });
      saniaPinMarkerRef.current = L.marker(SANIA_DEFAULT_COORDS, {
        icon: pinIcon,
        zIndexOffset: 800,
      })
        .addTo(map)
        .bindPopup(
          `<b>Sania</b><br>Propriétaire : Mohamed Ben Salem<br><code>GPS: 35.398105, 10.989880</code>`
        );

      mapInstanceRef.current = map;

      setTimeout(() => map.invalidateSize(), 150);
      setTimeout(() => map.invalidateSize(), 500);
      setTimeout(() => map.invalidateSize(), 1200);
    }

    const handleResize = () => {
      mapInstanceRef.current?.invalidateSize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [leafletLoaded]);

  // Bascule Fond de Carte (Satellite / OSM)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !osmLayerRef.current || !satLayerRef.current) return;

    if (baseMap === 'sat') {
      if (map.hasLayer(osmLayerRef.current)) map.removeLayer(osmLayerRef.current);
      satLayerRef.current.addTo(map).bringToBack();
    } else {
      if (map.hasLayer(satLayerRef.current)) map.removeLayer(satLayerRef.current);
      osmLayerRef.current.addTo(map).bringToBack();
    }
  }, [baseMap]);

  // Visibilité des calques
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (sensorsGroupRef.current) {
      if (showSensors) sensorsGroupRef.current.addTo(map);
      else map.removeLayer(sensorsGroupRef.current);
    }

    if (labelsGroupRef.current) {
      if (showLabels) labelsGroupRef.current.addTo(map);
      else map.removeLayer(labelsGroupRef.current);
    }
  }, [showSensors, showLabels]);

  // Fermier actif sélectionné
  const currentSelectedFarmer = useMemo(() => {
    if (selectedFarmerId === 'all') return null;
    return farmers.find((f) => f.id === selectedFarmerId) || null;
  }, [farmers, selectedFarmerId]);

  // Résoudre l'id mock vers l'id Farmer dans la liste
  // Ex: user.id = 'farmer-002' → chercher Ahmed Trabelsi dans farmers → f.id = '2'
  const resolvedFarmerId = useMemo(() => {
    if (!user || user.role !== 'Farmer') return null;
    // Correspondance exacte d'abord
    const exactMatch = farmers.find((f) => f.id === user.id);
    if (exactMatch) return exactMatch.id;
    // Correspondance par email (mock vs backend)
    const emailMatch = farmers.find(
      (f) => f.email?.toLowerCase() === user.email?.toLowerCase()
    );
    if (emailMatch) return emailMatch.id;
    // Correspondance par prénom + nom
    const nameMatch = farmers.find(
      (f) =>
        f.firstName?.toLowerCase() === user.firstName?.toLowerCase() &&
        f.lastName?.toLowerCase() === user.lastName?.toLowerCase()
    );
    if (nameMatch) return nameMatch.id;
    // Fallback: utiliser user.id directement
    return user.id;
  }, [user, farmers]);

  // Filtrage strict : N'afficher QUE les zones du fermier sélectionné !
  // (Si 'all' et admin, affiche toutes les parcelles)
  const visibleZones = useMemo(() => {
    if (user?.role === 'Farmer') {
      // Fermier connecté : voit UNIQUEMENT sa propre sania
      const fId = resolvedFarmerId || user.id;
      return zones.filter((z) => z.farmerId === fId);
    }
    if (selectedFarmerId === 'all') {
      return zones;
    }
    return zones.filter((z) => z.farmerId === selectedFarmerId);
  }, [zones, selectedFarmerId, user, resolvedFarmerId]);

  // Recherche parmi les fermiers
  const searchedFarmers = useMemo(() => {
    if (!farmerSearchQuery.trim()) return [];
    const q = farmerSearchQuery.toLowerCase();
    return farmers.filter(
      (f) =>
        f.firstName.toLowerCase().includes(q) ||
        f.lastName.toLowerCase().includes(q) ||
        `${f.firstName} ${f.lastName}`.toLowerCase().includes(q)
    );
  }, [farmers, farmerSearchQuery]);

  // Couleurs selon mode
  const getColor = (z: ZoneFeature) => {
    if (mode === 'health') {
      if (z.status === 'sain') return '#10b981';
      if (z.status === 'alerte') return '#f59e0b';
      return '#ef4444';
    }
    if (mode === 'irrig') {
      if (z.moist < 40) return '#60a5fa';
      if (z.moist <= 65) return '#2563eb';
      return '#1e3a8a';
    }
    // yield
    if (z.yield < 50) return '#bbf7d0';
    if (z.yield <= 75) return '#4ade80';
    return '#15803d';
  };

  // Rendu des polygones de zones filtrées
  useEffect(() => {
    const L = (window as any).L;
    const map = mapInstanceRef.current;
    if (!L || !map || !zonesGroupRef.current) return;

    zonesGroupRef.current.clearLayers();
    labelsGroupRef.current.clearLayers();
    sensorsGroupRef.current.clearLayers();
    polygonRefs.current = {};

    visibleZones.forEach((z) => {
      if (editingDraft && editingDraft.id === z.id) return;

      const polyCorners = getCorners(z);
      const isSelected = activeZoneId === z.id;
      const fillColor = getColor(z);

      const poly = L.polygon(polyCorners, {
        weight: isSelected ? 3.5 : 2.5,
        color: isSelected ? '#ffffff' : 'rgba(255,255,255,0.9)',
        fillColor: fillColor,
        fillOpacity: isSelected ? 0.75 : 0.62,
      }).addTo(zonesGroupRef.current);

      polygonRefs.current[z.id] = poly;

      poly.on('click', () => {
        setActiveZoneId(z.id);
      });

      // Badge compact sur la parcelle
      const areaHa = fmtHa(z.w * z.h);
      const labelHtml = `
        <div class="map-parcel-badge-compact ${isSelected ? 'active' : ''}">
          <span class="badge-dot" style="background:${fillColor}"></span>
          <b>${z.name.replace('Sania — ', '')}</b> · <small>${areaHa}</small>
        </div>
      `;
      const labelIcon = L.divIcon({
        className: 'custom-parcel-label-wrap',
        html: labelHtml,
        iconSize: [0, 0],
      });
      L.marker(z.center, { interactive: false, icon: labelIcon }).addTo(labelsGroupRef.current);

      // Capteurs IoT
      z.sensors.forEach((s) => {
        const sMarkerHtml = `
          <div class="map-sensor-pin" title="${s.name} (${s.type})">
            <span class="pin-icon"></span>
          </div>
        `;
        const sIcon = L.divIcon({
          className: 'custom-sensor-icon-wrap',
          html: sMarkerHtml,
          iconSize: [26, 26],
        });
        const m = L.marker(sensorLL(z, s), { icon: sIcon }).addTo(sensorsGroupRef.current);
        m.bindTooltip(
          `<b>${s.name}</b><br><small>${s.type}</small><br><code>GPS: ${fmtCoord(
            sensorLL(z, s)
          )}</code>`,
          { direction: 'top', offset: [0, -12] }
        );
      });
    });
  }, [visibleZones, editingDraft, activeZoneId, mode, leafletLoaded]);

  // Clic sur la carte pour repositionner le brouillon en cours
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const handleMapClick = (e: any) => {
      if (!editingDraft) return;
      setEditingDraft((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          center: [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))],
        };
      });
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [editingDraft]);

  // Prévisualisation en direct lors de l'ajout / modification
  useEffect(() => {
    const L = (window as any).L;
    const map = mapInstanceRef.current;
    if (!L || !map || !draftGroupRef.current) return;

    draftGroupRef.current.clearLayers();
    draftSensorMarkersRef.current = {};

    if (!editingDraft) return;

    const corners = getCorners(editingDraft);

    const draftPoly = L.polygon(corners, {
      color: '#10b981',
      weight: 3,
      dashArray: '8 6',
      fillColor: '#34d399',
      fillOpacity: 0.45,
      interactive: false,
    }).addTo(draftGroupRef.current);
    draftPolyRef.current = draftPoly;

    const topEdgeCenter = toLL(editingDraft.center, 0, editingDraft.h / 2, editingDraft.rot);
    const sideEdgeCenter = toLL(editingDraft.center, editingDraft.w / 2, 0, editingDraft.rot);

    const wBadge = L.divIcon({
      className: 'custom-dim-badge',
      html: `<div class="dim-pill">L: ${fmtLen(editingDraft.w)}</div>`,
      iconSize: [0, 0],
    });
    L.marker(topEdgeCenter, { interactive: false, icon: wBadge }).addTo(draftGroupRef.current);

    const hBadge = L.divIcon({
      className: 'custom-dim-badge',
      html: `<div class="dim-pill">H: ${fmtLen(editingDraft.h)}</div>`,
      iconSize: [0, 0],
    });
    L.marker(sideEdgeCenter, { interactive: false, icon: hBadge }).addTo(draftGroupRef.current);

    // Poignée centrale
    const centerIcon = L.divIcon({
      className: 'draft-handle-wrap',
      html: '<div class="draft-center-handle" title="Glisser pour déplacer la parcelle"><span class="handle-dot"></span></div>',
      iconSize: [26, 26],
    });

    const centerMarker = L.marker(editingDraft.center, {
      draggable: true,
      zIndexOffset: 1000,
      icon: centerIcon,
    }).addTo(draftGroupRef.current);
    draftCenterMarkerRef.current = centerMarker;

    centerMarker.on('drag', (e: any) => {
      const pos = e.target.getLatLng();
      setEditingDraft((prev) =>
        prev
          ? {
              ...prev,
              center: [Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6))],
            }
          : null
      );
    });

    // Capteurs éditables
    editingDraft.sensors.forEach((s) => {
      const sTypeObj = SENSOR_TYPES.find((t) => t.label === s.type) || SENSOR_TYPES[0];
      const sIcon = L.divIcon({
        className: 'draft-sensor-icon-wrap',
        html: `<div class="draft-sensor-draggable" title="Glisser ce capteur"><span>${sTypeObj.icon}</span></div>`,
        iconSize: [28, 28],
      });

      const sPos = sensorLL(editingDraft, s);
      const sMarker = L.marker(sPos, {
        draggable: true,
        zIndexOffset: 1100,
        icon: sIcon,
      }).addTo(draftGroupRef.current);

      sMarker.bindTooltip(
        `<b>${s.name}</b><br><small>${s.type}</small><br><code>GPS: ${fmtCoord(sPos)}</code>`,
        { direction: 'top', offset: [0, -14] }
      );

      sMarker.on('drag', (e: any) => {
        const p = e.target.getLatLng();
        const [dx, dy] = fromLL(editingDraft.center, [p.lat, p.lng], editingDraft.rot);
        s.dx = dx;
        s.dy = dy;
        clampSensor(editingDraft, s);
        const clampedPos = sensorLL(editingDraft, s);
        sMarker.setTooltipContent(
          `<b>${s.name}</b><br><small>${s.type}</small><br><code>GPS: ${fmtCoord(clampedPos)}</code>`
        );
      });

      sMarker.on('dragend', () => {
        clampSensor(editingDraft, s);
        const clampedPos = sensorLL(editingDraft, s);
        sMarker.setLatLng(clampedPos);
        setEditingDraft({ ...editingDraft });
      });

      draftSensorMarkersRef.current[s.id] = sMarker;
    });
  }, [editingDraft, leafletLoaded]);

  // Changer de fermier sélectionné et centrer la carte sur sa Sania
  const handleSelectFarmer = (farmerId: string) => {
    setSelectedFarmerId(farmerId);
    setActiveZoneId(null);
    setEditingDraft(null);

    const map = mapInstanceRef.current;
    if (!map) return;

    if (farmerId === 'all') {
      // Vue globale
      map.flyTo(SANIA_DEFAULT_COORDS, 13, { duration: 1.0 });
      return;
    }

    const targetFarmer = farmers.find((f) => f.id === farmerId);
    // Trouver les parcelles de ce fermier
    const farmerZones = zones.filter((z) => z.farmerId === farmerId);

    if (farmerZones.length > 0) {
      // Centrer sur la première parcelle du fermier
      map.flyTo(farmerZones[0].center, 17, { duration: 1.0 });
      if (saniaPinMarkerRef.current) {
        saniaPinMarkerRef.current.setLatLng(farmerZones[0].center);
        saniaPinMarkerRef.current.setPopupContent(
          `<b>Sania de ${targetFarmer?.firstName} ${targetFarmer?.lastName}</b><br>Coordonnées: <code>${fmtCoord(
            farmerZones[0].center
          )}</code>`
        );
      }
    } else if (farmerId === '1') {
      map.flyTo(SANIA_DEFAULT_COORDS, 17, { duration: 1.0 });
    }
  };

  // Aller directement aux coordonnées GPS
  const handleJumpToGps = (customCoords?: [number, number]) => {
    let lat: number;
    let lng: number;

    if (customCoords) {
      [lat, lng] = customCoords;
    } else {
      const cleaned = gpsInput.trim().replace(/[;]/g, ',').replace(/\s+/g, ' ');
      const parts = cleaned.includes(',') ? cleaned.split(',') : cleaned.split(' ');
      lat = parseFloat(parts[0]?.trim());
      lng = parseFloat(parts[1]?.trim());
    }

    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setGpsFeedback('Coordonnées GPS invalides. Format attendu : 35.398105, 10.989880');
      setTimeout(() => setGpsFeedback(null), 3500);
      return;
    }

    setGpsFeedback(`Centrage sur : ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    setTimeout(() => setGpsFeedback(null), 3000);

    const map = mapInstanceRef.current;
    if (map) {
      map.flyTo([lat, lng], 17, { duration: 1.0 });

      if (saniaPinMarkerRef.current) {
        saniaPinMarkerRef.current.setLatLng([lat, lng]);
        saniaPinMarkerRef.current.openPopup();
      }

      if (editingDraft) {
        setEditingDraft({
          ...editingDraft,
          center: [Number(lat.toFixed(6)), Number(lng.toFixed(6))],
        });
      }
    }
  };

  // Cadrer une zone
  const handleFlyToZone = (z: ZoneFeature) => {
    setActiveZoneId(z.id);
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo(z.center, 18, { duration: 0.8 });
  };

  // Démarrer l'ajout d'une zone (assignée au fermier sélectionné)
  const handleStartAddZone = () => {
    const map = mapInstanceRef.current;
    const centerPos: [number, number] = map
      ? [Number(map.getCenter().lat.toFixed(6)), Number(map.getCenter().lng.toFixed(6))]
      : SANIA_DEFAULT_COORDS;

    const assignedFarmer = currentSelectedFarmer || farmers[0];
    const farmerZonesCount = zones.filter((z) => z.farmerId === assignedFarmer.id).length;

    const newZone: ZoneFeature = {
      id: Date.now(),
      farmerId: assignedFarmer.id,
      farmerName: `${assignedFarmer.firstName} ${assignedFarmer.lastName}`,
      name: `Sania — Parcelle ${String.fromCharCode(65 + (farmerZonesCount % 26))}${Math.floor(farmerZonesCount / 26) + 1}`,
      crop: 'Oliviers (Chemlali / Sayali)',
      center: centerPos,
      w: 200,
      h: 150,
      rot: 10,
      status: 'sain',
      disease: 'Aucune',
      conf: 95,
      moist: 55,
      irr: 'Micro-irrigation au pied',
      yield: 80,
      sensors: [
        {
          id: `s-${Date.now()}-1`,
          name: 'Sonde Humidité Sol 1',
          type: 'Humidité du sol',
          dx: -35,
          dy: 20,
        },
      ],
    };

    setWidthUnit('m');
    setHeightUnit('m');
    setFormError(null);
    setEditingDraft(newZone);
    setActiveZoneId(newZone.id);
  };

  // Démarrer l'édition
  const handleStartEditZone = (z: ZoneFeature) => {
    setEditingDraft(JSON.parse(JSON.stringify(z)));
    setWidthUnit(z.w >= 1000 && z.w % 1000 === 0 ? 'km' : 'm');
    setHeightUnit(z.h >= 1000 && z.h % 1000 === 0 ? 'km' : 'm');
    setFormError(null);
    setActiveZoneId(z.id);
  };

  // Sauvegarder la zone
  const handleSaveDraft = () => {
    if (!editingDraft) return;

    if (!editingDraft.name.trim()) {
      setFormError('Veuillez renseigner un nom pour cette parcelle.');
      return;
    }
    if (editingDraft.w < 1 || editingDraft.h < 1) {
      setFormError('La largeur et la hauteur doivent faire au moins 1 mètre.');
      return;
    }
    if (editingDraft.sensors.length === 0) {
      setFormError('Chaque zone doit obligatoirement comporter au moins un capteur IoT.');
      return;
    }

    setFormError(null);
    setZones((prev) => {
      const exists = prev.some((z) => z.id === editingDraft.id);
      if (exists) {
        return prev.map((z) => (z.id === editingDraft.id ? editingDraft : z));
      }
      return [editingDraft, ...prev];
    });

    setActiveZoneId(editingDraft.id);
    setEditingDraft(null);
  };

  // Déclencher la modal élégante de confirmation de suppression
  const requestDeleteZone = (z: ZoneFeature) => {
    setZoneToDelete(z);
  };

  // Confirmer la suppression depuis la modal
  const confirmDeleteZone = () => {
    if (!zoneToDelete) return;
    const id = zoneToDelete.id;
    setZones((prev) => prev.filter((z) => z.id !== id));
    if (activeZoneId === id) setActiveZoneId(null);
    if (editingDraft?.id === id) setEditingDraft(null);
    setZoneToDelete(null);
  };

  // Ajouter un capteur dans le brouillon
  const handleAddSensorToDraft = () => {
    if (!editingDraft) return;
    const num = editingDraft.sensors.length + 1;
    const newSensor: SensorNode = {
      id: `s-${Date.now()}-${num}`,
      name: `Capteur ${num}`,
      type: SENSOR_TYPES[(num - 1) % SENSOR_TYPES.length].label,
      dx: Number(((num % 2 === 0 ? 1 : -1) * (editingDraft.w * 0.25)).toFixed(1)),
      dy: Number((((num % 3) - 1) * (editingDraft.h * 0.25)).toFixed(1)),
    };
    clampSensor(editingDraft, newSensor);
    setEditingDraft({
      ...editingDraft,
      sensors: [...editingDraft.sensors, newSensor],
    });
  };

  // Supprimer un capteur
  const handleDeleteSensorFromDraft = (sId: string) => {
    if (!editingDraft) return;
    setEditingDraft({
      ...editingDraft,
      sensors: editingDraft.sensors.filter((s) => s.id !== sId),
    });
  };

  // Liste filtrée par recherche textuelle
  const filteredZones = useMemo(() => {
    return visibleZones.filter(
      (z) =>
        z.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        z.crop.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [visibleZones, searchQuery]);

  const activeZone = useMemo(
    () => zones.find((z) => z.id === activeZoneId) || null,
    [zones, activeZoneId]
  );

  return (
    <div className="dashboard-page cartography-full-layout">
      <Sidebar activeItem="farms" />

      <main className="dashboard-main carto-main-content">
        {/* En-tête supérieur compact avec Barre de Sélection et Recherche Fermier */}
        <header className="carto-topbar">
          <div className="carto-title-wrap">
            <div className="carto-badge-chip">
              <span className="dot-pulse"></span>
              <span>
                {currentSelectedFarmer
                  ? `Sania de ${currentSelectedFarmer.firstName} ${currentSelectedFarmer.lastName}`
                  : 'Vue Globale de Toutes les Sanias'}
              </span>
            </div>
            <h2>Exploitation Agricole & Surveillance Spatiale de la Sania</h2>
          </div>

          {/* Barre de Sélection et Recherche Fermier (Nom & Prénom) */}
          <div className="carto-farmer-filter-bar">
            <div className="farmer-select-group">
              <label className="farmer-filter-label">Fermier :</label>
              <select
                className="farmer-select-dropdown"
                value={selectedFarmerId}
                onChange={(e) => handleSelectFarmer(e.target.value)}
                disabled={user?.role === 'Farmer'}
              >
                {user?.role !== 'Farmer' && (
                  <option value="all">Tous les exploitants</option>
                )}
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.firstName} {f.lastName}
                  </option>
                ))}
              </select>
            </div>

            {/* Recherche rapide par Nom et Prénom */}
            {user?.role !== 'Farmer' && (
              <div className="farmer-search-input-wrap">
                <input
                  type="text"
                  className="farmer-search-input"
                  placeholder="Chercher fermier (nom/prénom)..."
                  value={farmerSearchQuery}
                  onChange={(e) => setFarmerSearchQuery(e.target.value)}
                />
                {farmerSearchQuery && (
                  <div className="farmer-search-results-dropdown">
                    {searchedFarmers.length > 0 ? (
                      searchedFarmers.map((f) => (
                        <div
                          key={f.id}
                          className="farmer-search-result-item"
                          onClick={() => {
                            handleSelectFarmer(f.id);
                            setFarmerSearchQuery('');
                          }}
                        >
                          <b>{f.firstName} {f.lastName}</b>
                          <small>{f.farms[0]?.name || 'Sania'}</small>
                        </div>
                      ))
                    ) : (
                      <div className="farmer-search-no-result">Aucun fermier trouvé</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {isAdmin && (
              <button className="btn btn-primary btn-add-zone" onClick={handleStartAddZone}>
                <span className="btn-icon">+</span>
                <span>Ajouter une zone</span>
              </button>
            )}
          </div>
        </header>

        {/* Conteneur principal Cartographie + Volet latéral (Agrandit au maximum) */}
        <div className="carto-body-grid">
          {/* Panneau latéral gauche */}
          <aside className="carto-sidebar-panel">
            <div className="panel-search-box">
              <input
                type="text"
                placeholder="Rechercher une parcelle, culture..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button className="clear-search-btn" onClick={() => setSearchQuery('')}>
                  ✕
                </button>
              )}
            </div>

            {/* Onglets thématiques */}
            <div className="carto-mode-tabs">
              <button
                className={`mode-tab-btn ${mode === 'health' ? 'active' : ''}`}
                onClick={() => setMode('health')}
              >
                Santé
              </button>
              <button
                className={`mode-tab-btn ${mode === 'irrig' ? 'active' : ''}`}
                onClick={() => setMode('irrig')}
              >
                Irrigation
              </button>
              <button
                className={`mode-tab-btn ${mode === 'yield' ? 'active' : ''}`}
                onClick={() => setMode('yield')}
              >
                Rendement
              </button>
            </div>

            {/* Liste des parcelles filtrées par exploitant */}
            <div className="carto-parcels-list">
              <div className="list-header-info">
                <span>
                  {currentSelectedFarmer
                    ? `SANIA : ${currentSelectedFarmer.firstName} ${currentSelectedFarmer.lastName}`.toUpperCase()
                    : 'TOUTES LES PARCELLES'}
                </span>
                <span>{filteredZones.length} PARCELLES</span>
              </div>

              {filteredZones.map((z) => {
                const isSelected = activeZoneId === z.id;
                const statusColor = getColor(z);

                return (
                  <div
                    key={z.id}
                    className={`parcel-card-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleFlyToZone(z)}
                  >
                    <div className="parcel-card-color-bar" style={{ backgroundColor: statusColor }} />
                    <div className="parcel-card-body">
                      <div className="parcel-row-title">
                        <span className="parcel-title">{z.name}</span>
                      </div>

                      <div className="parcel-row-details">
                        <span className="crop-tag">
                          {z.crop}
                        </span>
                        <span className="area-tag">
                          {fmtLen(z.w)} × {fmtLen(z.h)} · <b>{fmtHa(z.w * z.h)}</b>
                        </span>
                      </div>

                      <div className="parcel-row-bottom">
                        <span className="sensors-tag">
                          {z.sensors.length} capteur{z.sensors.length > 1 ? 's' : ''} · {z.farmerName}
                        </span>
                        {isAdmin && (
                          <div className="parcel-actions-inline">
                            <button
                              className="btn-icon-action"
                              title="Modifier la zone"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartEditZone(z);
                              }}
                            >
                              Modifier
                            </button>
                            <button
                              className="btn-icon-action delete"
                              title="Supprimer la zone"
                              onClick={(e) => {
                                e.stopPropagation();
                                requestDeleteZone(z);
                              }}
                            >
                              Suppr.
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredZones.length === 0 && (
                <div className="empty-parcels-state">
                  <p>Aucune parcelle trouvée pour cet exploitant.</p>
                </div>
              )}
            </div>

            {/* Calques et bascules */}
            <div className="carto-layers-footer">
              <div className="layers-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={showSensors}
                    onChange={(e) => setShowSensors(e.target.checked)}
                  />
                  <span>Capteurs IoT ESP32</span>
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={showLabels}
                    onChange={(e) => setShowLabels(e.target.checked)}
                  />
                  <span>Noms et surfaces</span>
                </label>
              </div>

              <div className="basemap-switch">
                <button
                  className={`basemap-btn ${baseMap === 'sat' ? 'active' : ''}`}
                  onClick={() => setBaseMap('sat')}
                >
                  Satellite (Esri)
                </button>
                <button
                  className={`basemap-btn ${baseMap === 'osm' ? 'active' : ''}`}
                  onClick={() => setBaseMap('osm')}
                >
                  Plan OSM
                </button>
              </div>

              <button
                className="reset-demo-link"
                onClick={() => {
                  if (confirm('Recentrer la carte et rétablir les parcelles de la Sania ?')) {
                    setZones(getInitialZones());
                    setEditingDraft(null);
                    setActiveZoneId(null);
                    handleJumpToGps(SANIA_DEFAULT_COORDS);
                  }
                }}
              >
                Recentrer sur la Sania
              </button>
            </div>
          </aside>

          {/* Zone Carte Principale */}
          <div className="carto-map-viewport">
            {/* Barre de recherche GPS repositionnée pour éviter le widget météo */}
            <div className="floating-gps-searchbar">
              <input
                type="text"
                className="gps-input-field"
                placeholder="Coordonnées GPS (ex: 35.398105, 10.989880)"
                value={gpsInput}
                onChange={(e) => setGpsInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleJumpToGps()}
              />
              <button className="btn-jump-gps-action" onClick={() => handleJumpToGps()}>
                Voir Sania
              </button>
            </div>

            {gpsFeedback && <div className="floating-gps-feedback-pill">{gpsFeedback}</div>}

            <div id="carto-map-root" ref={mapContainerRef} />

            {/* Widget Météo flottant */}
            <div className="floating-card weather-card-top">
              <div className="weather-info-text">
                <div className="weather-temp-row">
                  <span className="temp-degrees">24°C</span>
                </div>
                <div className="weather-metrics">
                  <span>Humidité: 62%</span> · <span>Vent: 14 km/h (NE)</span>
                </div>
                <div className="weather-advice">Conditions météorologiques favorables</div>
              </div>
            </div>

            {/* Fiche de détail d'une parcelle sélectionnée */}
            {activeZone && !editingDraft && (
              <div className="floating-card zone-detail-card">
                <div className="zone-detail-header">
                  <div>
                    <h3>{activeZone.name}</h3>
                    <p className="zone-sub">{activeZone.crop} · {activeZone.farmerName}</p>
                  </div>
                  <button className="close-card-btn" onClick={() => setActiveZoneId(null)}>
                    ✕
                  </button>
                </div>

                <div className="zone-detail-grid">
                  <div className="detail-item">
                    <span className="detail-label">Dimensions</span>
                    <span className="detail-value">
                      {fmtLen(activeZone.w)} × {fmtLen(activeZone.h)}
                    </span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Superficie</span>
                    <span className="detail-value highlight">{fmtArea(activeZone.w * activeZone.h)}</span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Exploitant</span>
                    <span className="detail-value">{activeZone.farmerName}</span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Centre GPS</span>
                    <span className="detail-value mono">{fmtCoord(activeZone.center)}</span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">État Sanitaire</span>
                    <span className={`detail-status ${activeZone.status}`}>
                      {activeZone.status === 'sain'
                        ? 'Sain'
                        : activeZone.status === 'alerte'
                        ? 'À surveiller'
                        : 'Malade'}
                    </span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Diagnostic IA</span>
                    <span className="detail-value">{activeZone.disease}</span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Humidité du sol</span>
                    <span className="detail-value">{activeZone.moist}%</span>
                  </div>

                  <div className="detail-item">
                    <span className="detail-label">Irrigation</span>
                    <span className="detail-value">{activeZone.irr}</span>
                  </div>
                </div>

                <div className="zone-sensors-sublist">
                  <h4>Capteurs IoT installés ({activeZone.sensors.length}) :</h4>
                  <div className="sensors-chips-grid">
                    {activeZone.sensors.map((s) => {
                      const sLLPos = sensorLL(activeZone, s);
                      return (
                        <div key={s.id} className="sensor-chip-row">
                          <div className="chip-info">
                            <b>{s.name}</b>
                            <small>{s.type} · <code>{fmtCoord(sLLPos)}</code></small>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isAdmin && (
                  <div className="zone-detail-actions">
                    <button className="btn btn-primary" onClick={() => handleStartEditZone(activeZone)}>
                      Modifier cette zone
                    </button>
                    <button className="btn btn-danger" onClick={() => requestDeleteZone(activeZone)}>
                      Supprimer
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Volet d'Édition & Création avec sans défilement horizontal */}
            {editingDraft && (
              <div className="carto-editor-drawer">
                <div className="drawer-header">
                  <div>
                    <h3>{editingDraft.id ? 'Modifier la parcelle' : 'Ajouter une parcelle'}</h3>
                    <p className="drawer-subtitle">
                      {fmtLen(editingDraft.w)} × {fmtLen(editingDraft.h)} ·{' '}
                      <b>{fmtArea(editingDraft.w * editingDraft.h)}</b>
                    </p>
                  </div>
                  <button
                    className="close-drawer-btn"
                    onClick={() => {
                      setEditingDraft(null);
                      setFormError(null);
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div className="drawer-body">
                  {formError && <div className="drawer-error-alert">{formError}</div>}

                  {/* Choix de l'exploitant propriétaire */}
                  <div className="form-group">
                    <label>Fermier / Exploitant propriétaire</label>
                    <select
                      value={editingDraft.farmerId}
                      onChange={(e) => {
                        const fId = e.target.value;
                        const fObj = farmers.find((f) => f.id === fId);
                        setEditingDraft({
                          ...editingDraft,
                          farmerId: fId,
                          farmerName: fObj ? `${fObj.firstName} ${fObj.lastName}` : editingDraft.farmerName,
                        });
                      }}
                      disabled={user?.role === 'Farmer'}
                    >
                      {farmers.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.firstName} {f.lastName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Nom de la parcelle / zone de la Sania</label>
                    <input
                      type="text"
                      value={editingDraft.name}
                      placeholder="Ex. Sania — Parcelle Oliviers Nord"
                      onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label>Culture agricole</label>
                    <select
                      value={editingDraft.crop}
                      onChange={(e) => setEditingDraft({ ...editingDraft, crop: e.target.value })}
                    >
                      {CROPS.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Saisie exacte des coordonnées GPS (Latitude / Longitude) */}
                  <div className="gps-editor-block">
                    <div className="label-with-value">
                      <label>Position GPS du Centre</label>
                      <button
                        type="button"
                        className="btn-use-sania-coords"
                        onClick={() => {
                          setEditingDraft({
                            ...editingDraft,
                            center: SANIA_DEFAULT_COORDS,
                          });
                          mapInstanceRef.current?.flyTo(SANIA_DEFAULT_COORDS, 18);
                        }}
                      >
                        Recentrer sur Sania
                      </button>
                    </div>

                    <div className="dimensions-two-col">
                      <div className="form-group">
                        <label style={{ fontSize: '0.72rem' }}>Latitude</label>
                        <input
                          type="number"
                          step="0.000001"
                          value={Number(editingDraft.center[0].toFixed(6))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              setEditingDraft({
                                ...editingDraft,
                                center: [Number(val.toFixed(6)), editingDraft.center[1]],
                              });
                            }
                          }}
                        />
                      </div>

                      <div className="form-group">
                        <label style={{ fontSize: '0.72rem' }}>Longitude</label>
                        <input
                          type="number"
                          step="0.000001"
                          value={Number(editingDraft.center[1].toFixed(6))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              setEditingDraft({
                                ...editingDraft,
                                center: [editingDraft.center[0], Number(val.toFixed(6))],
                              });
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Dimensions avec conversion m / km sans troncature */}
                  <div className="dimensions-two-col">
                    <div className="form-group">
                      <label>Largeur</label>
                      <div className="input-with-unit">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={
                            widthUnit === 'km'
                              ? +(editingDraft.w / 1000).toFixed(3)
                              : editingDraft.w
                          }
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const newW = widthUnit === 'km' ? val * 1000 : val;
                            setEditingDraft({ ...editingDraft, w: Math.max(1, newW) });
                          }}
                        />
                        <select
                          value={widthUnit}
                          onChange={(e) => {
                            setWidthUnit(e.target.value as any);
                          }}
                        >
                          <option value="m">m</option>
                          <option value="km">km</option>
                        </select>
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Hauteur</label>
                      <div className="input-with-unit">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={
                            heightUnit === 'km'
                              ? +(editingDraft.h / 1000).toFixed(3)
                              : editingDraft.h
                          }
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const newH = heightUnit === 'km' ? val * 1000 : val;
                            setEditingDraft({ ...editingDraft, h: Math.max(1, newH) });
                          }}
                        />
                        <select
                          value={heightUnit}
                          onChange={(e) => {
                            setHeightUnit(e.target.value as any);
                          }}
                        >
                          <option value="m">m</option>
                          <option value="km">km</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Orientation */}
                  <div className="form-group">
                    <div className="label-with-value">
                      <label>Orientation géographique</label>
                      <span className="slider-value-pill">{editingDraft.rot}°</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="179"
                      value={editingDraft.rot}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, rot: parseInt(e.target.value, 10) || 0 })
                      }
                    />
                  </div>

                  {/* État sanitaire & Maladie */}
                  <div className="dimensions-two-col">
                    <div className="form-group">
                      <label>État Sanitaire</label>
                      <select
                        value={editingDraft.status}
                        onChange={(e) =>
                          setEditingDraft({ ...editingDraft, status: e.target.value as any })
                        }
                      >
                        <option value="sain">Sain</option>
                        <option value="alerte">À surveiller</option>
                        <option value="malade">Malade</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Maladie diagnostiquée</label>
                      <input
                        type="text"
                        value={editingDraft.disease}
                        placeholder="Ex. Aucune, Mildiou"
                        onChange={(e) => setEditingDraft({ ...editingDraft, disease: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Humidité & Irrigation */}
                  <div className="form-group">
                    <div className="label-with-value">
                      <label>Humidité du sol cible</label>
                      <span className="slider-value-pill">{editingDraft.moist}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={editingDraft.moist}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, moist: parseInt(e.target.value, 10) || 0 })
                      }
                    />
                  </div>

                  <div className="dimensions-two-col">
                    <div className="form-group">
                      <label>Système d'irrigation</label>
                      <input
                        type="text"
                        value={editingDraft.irr}
                        placeholder="Ex. Micro-irrigation"
                        onChange={(e) => setEditingDraft({ ...editingDraft, irr: e.target.value })}
                      />
                    </div>

                    <div className="form-group">
                      <label>Rendement estimé (q/ha)</label>
                      <input
                        type="number"
                        min="0"
                        value={editingDraft.yield}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            yield: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Gestion des capteurs IoT */}
                  <div className="drawer-sensors-section">
                    <div className="sensors-section-header">
                      <h4>Capteurs IoT obligatoires ({editingDraft.sensors.length})</h4>
                      <button
                        type="button"
                        className="btn-add-sensor-small"
                        onClick={handleAddSensorToDraft}
                      >
                        + Ajouter capteur
                      </button>
                    </div>

                    <div className="sensors-edit-list">
                      {editingDraft.sensors.map((s, idx) => {
                        const sPos = sensorLL(editingDraft, s);
                        return (
                          <div key={s.id} className="sensor-edit-card">
                            <div className="sensor-edit-row">
                              <input
                                type="text"
                                className="sensor-name-input"
                                value={s.name}
                                placeholder="Nom du capteur"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditingDraft((prev) => {
                                    if (!prev) return null;
                                    const nextSensors = [...prev.sensors];
                                    nextSensors[idx] = { ...nextSensors[idx], name: val };
                                    return { ...prev, sensors: nextSensors };
                                  });
                                }}
                              />

                              <select
                                className="sensor-type-select"
                                value={s.type}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditingDraft((prev) => {
                                    if (!prev) return null;
                                    const nextSensors = [...prev.sensors];
                                    nextSensors[idx] = { ...nextSensors[idx], type: val };
                                    return { ...prev, sensors: nextSensors };
                                  });
                                }}
                              >
                                {SENSOR_TYPES.map((t) => (
                                  <option key={t.label} value={t.label}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                className="sensor-del-btn"
                                title="Supprimer ce capteur"
                                onClick={() => handleDeleteSensorFromDraft(s.id)}
                              >
                                ✕
                              </button>
                            </div>
                            <div className="sensor-gps-preview">
                              Position: <code>{fmtCoord(sPos)}</code> (glissable sur la carte)
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="drawer-footer-actions">
                  <button className="btn btn-primary btn-save-zone" onClick={handleSaveDraft}>
                    Enregistrer la parcelle
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => {
                      setEditingDraft(null);
                      setFormError(null);
                    }}
                  >
                    Annuler
                  </button>
                  {isAdmin && editingDraft.id && (
                    <button
                      className="btn btn-danger"
                      onClick={() => {
                        const target = zones.find((z) => z.id === editingDraft.id) || editingDraft;
                        requestDeleteZone(target);
                      }}
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal de confirmation de suppression moderne et élégante */}
        {zoneToDelete && (
          <div className="carto-modal-backdrop" onClick={() => setZoneToDelete(null)}>
            <div className="carto-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="carto-modal-icon-wrap">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <line x1="10" y1="11" x2="10" y2="17" />
                  <line x1="14" y1="11" x2="14" y2="17" />
                </svg>
              </div>

              <h3 className="carto-modal-title">Supprimer la parcelle</h3>
              <p className="carto-modal-desc">
                Êtes-vous sûr de vouloir supprimer définitivement la parcelle{' '}
                <strong>« {zoneToDelete.name} »</strong> ({zoneToDelete.crop}) et ses{' '}
                <strong>{zoneToDelete.sensors.length} capteur{zoneToDelete.sensors.length > 1 ? 's' : ''}</strong> ?
              </p>

              <div className="carto-modal-alert">
                Cette action est irréversible. Les données et les capteurs associés seront définitivement retirés de la carte.
              </div>

              <div className="carto-modal-actions">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setZoneToDelete(null)}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="btn-modal-confirm-delete"
                  onClick={confirmDeleteZone}
                >
                  Confirmer la suppression
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
export default CartographyPage;
