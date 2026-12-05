import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { Farmer } from '../types/farmer';
import api from '../services/api';

// Types pour la cartographie
export type SensorMapStatus = 'connected' | 'disconnected' | 'low_battery' | 'inactive';

export interface SensorNode {
  id: string;
  sensorId?: string;
  name: string;
  type: string;
  dx: number; // Position X en mètres par rapport au centre de la parcelle
  dy: number; // Position Y en mètres par rapport au centre de la parcelle
  status?: SensorMapStatus;
  batteryAvailable?: boolean;
  batteryLevel?: number | null;
  lastValue?: string;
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
const STORAGE_KEY = 'saniagri-zones-mahdia-v3';
const LAT_M = 111320;
const lngM = (lat: number) => LAT_M * Math.cos((lat * Math.PI) / 180);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const SENSOR_STATUS_META: Record<
  SensorMapStatus,
  { label: string; color: string; bgLight: string }
> = {
  connected: {
    label: 'Connecté et opérationnel',
    color: '#10b981', // Vert
    bgLight: 'rgba(16, 185, 129, 0.16)',
  },
  disconnected: {
    label: 'Déconnecté',
    color: '#ef4444', // Rouge
    bgLight: 'rgba(239, 68, 68, 0.16)',
  },
  low_battery: {
    label: 'Batterie faible ou anomalie',
    color: '#f59e0b', // Orange
    bgLight: 'rgba(245, 158, 11, 0.16)',
  },
  inactive: {
    label: 'Inactif',
    color: '#64748b', // Gris
    bgLight: 'rgba(100, 116, 139, 0.16)',
  },
};

const getSensorIconSvg = (type: string): string => {
  const t = type.toLowerCase();
  if (t.includes('sol') || t.includes('humidité')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
  }
  if (t.includes('dht11') || t.includes('temp') || t.includes('climat')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>`;
  }
  if (t.includes('pompe')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>`;
  }
  if (t.includes('débit') || t.includes('deb') || t.includes('eau')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>`;
  }
  if (t.includes('pluie')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/><line x1="8" y1="13" x2="8" y2="21"/><line x1="16" y1="13" x2="16" y2="21"/><line x1="12" y1="15" x2="12" y2="23"/></svg>`;
  }
  if (t.includes('flamme') || t.includes('incendie')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>`;
};

const formatNodeBattery = (s: SensorNode): string => {
  if (!s.batteryAvailable || s.batteryLevel === null || s.batteryLevel === undefined) {
    return 'Non disponible';
  }
  return `${s.batteryLevel} %`;
};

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
  { label: 'Capteur de sol', code: 'SOL' },
  { label: 'DHT11 (Température & Air)', code: 'DHT11' },
  { label: 'Capteur de pluie', code: 'PLUIE' },
  { label: 'Capteur de flamme', code: 'FLAM' },
  { label: 'Débitmètre', code: 'DEB' },
  { label: 'Pompe', code: 'POMPE' },
];

const isSoilSensorType = (t: string): boolean => {
  const lower = (t || '').toLowerCase();
  return lower.includes('sol') || (lower.includes('humidit') && !lower.includes('air') && !lower.includes('dht'));
};

const isPumpSensorType = (t: string): boolean =>
  (t || '').toLowerCase().includes('pompe');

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

// Fermiers par défaut (alignés avec AuthContext)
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
  {
    id: '4',
    firstName: 'Khaled',
    lastName: 'Mansour',
    email: 'khaled.mansour@agri.tn',
    phoneNumber: '+216 29 456 789',
    isActive: true,
    farmsCount: 1,
    farms: [
      { id: 'f4', name: 'Domaine Sidi Thabet', location: 'Ariana', areaHectares: 18.2 },
    ],
    createdAt: '2026-03-18T09:00:00Z',
  },
  {
    id: '5',
    firstName: 'Khaled',
    lastName: 'Jouni',
    email: 'khaled.jouni@agri.tn',
    phoneNumber: '+216 24 890 123',
    isActive: true,
    farmsCount: 1,
    farms: [
      { id: 'f5', name: 'Exploitation Jouni — El Ktanine', location: 'Ksour Essef, Mahdia', areaHectares: 14.0 },
    ],
    createdAt: '2026-03-20T11:30:00Z',
  },
];

// Parcelles et capteurs IoT placés par l'administrateur pour chaque exploitant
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
      { id: 'ms1-1', sensorId: 'SOL-O1', name: 'Sonde Sol Olivier 1', type: 'Humidité du sol', dx: -50, dy: 30, status: 'connected', batteryAvailable: true, batteryLevel: 85, lastValue: '42 %' },
      { id: 'ms1-2', sensorId: 'CLIM-N1', name: 'Station Climat Nord', type: 'Température & Climat', dx: 45, dy: -25, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '23.4 °C' },
      { id: 'ms1-3', sensorId: 'PH-O2', name: 'Sonde pH Olivier', type: 'pH & Qualité du sol', dx: 55, dy: 35, status: 'low_battery', batteryAvailable: true, batteryLevel: 16, lastValue: '6.8 pH' },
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
      { id: 'ms2-1', sensorId: 'SOL-T1', name: 'Sonde Sol Tomates', type: 'Humidité du sol', dx: -40, dy: 10, status: 'connected', batteryAvailable: true, batteryLevel: 72, lastValue: '48 %' },
      { id: 'ms2-2', sensorId: 'DEB-P1', name: 'Débit Pompe Sania', type: "Niveau d'eau / Débit", dx: 50, dy: -30, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '14.5 L/min' },
      { id: 'ms2-3', sensorId: 'SOL-T2', name: 'Sonde Sol Tomates Sud', type: 'Humidité du sol', dx: 40, dy: 40, status: 'disconnected', batteryAvailable: false, batteryLevel: null, lastValue: 'N/D' },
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
      { id: 'ms3-1', sensorId: 'SOL-V1', name: 'Sonde Sol Verger', type: 'Humidité du sol', dx: -45, dy: 20, status: 'low_battery', batteryAvailable: true, batteryLevel: 18, lastValue: '28 %' },
      { id: 'ms3-2', sensorId: 'PLUIE-1', name: 'Pluviomètre Verger', type: 'Pluviomètre / Pluie', dx: 45, dy: -20, status: 'inactive', batteryAvailable: false, batteryLevel: null, lastValue: '0 mm' },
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
      { id: 'ms4-1', sensorId: 'SOL-P1', name: 'Sonde Sol Piments', type: 'Humidité du sol', dx: 0, dy: 0, status: 'connected', batteryAvailable: true, batteryLevel: 90, lastValue: '54 %' },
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
      { id: 'at-1', sensorId: 'CLIM-B1', name: 'Station Béja Nord', type: 'Température & Climat', dx: -40, dy: 30, status: 'connected', batteryAvailable: true, batteryLevel: 82, lastValue: '21.5 °C' },
      { id: 'at-2', sensorId: 'PLUIE-B1', name: 'Pluviomètre Béja', type: 'Pluviomètre / Pluie', dx: 60, dy: -40, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '0.0 mm' },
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
      { id: 'fg-1', sensorId: 'SOL-CB1', name: 'Sonde Humidité Cap Bon', type: 'Humidité du sol', dx: 30, dy: -20, status: 'connected', batteryAvailable: true, batteryLevel: 76, lastValue: '58 %' },
    ],
  },

  // Parcelles de Khaled Mansour (Sidi Thabet, Ariana - 36.9082, 10.0385)
  {
    id: 7,
    farmerId: '4',
    farmerName: 'Khaled Mansour',
    name: 'Domaine Sidi Thabet — Oliviers & Tomates',
    crop: 'Tomates maraîchères',
    center: [36.9082, 10.0385],
    w: 260,
    h: 180,
    rot: 5,
    status: 'sain',
    disease: 'Aucune',
    conf: 94,
    moist: 55,
    irr: 'Goutte à goutte automatisé',
    yield: 82,
    sensors: [
      { id: 'km-1', sensorId: 'SOL-ST1', name: 'Sonde Sol Sidi Thabet', type: 'Humidité du sol', dx: -45, dy: 25, status: 'connected', batteryAvailable: true, batteryLevel: 88, lastValue: '51 %' },
      { id: 'km-2', sensorId: 'CLIM-ST1', name: 'Station Climat Ariana', type: 'Température & Climat', dx: 55, dy: -20, status: 'low_battery', batteryAvailable: true, batteryLevel: 15, lastValue: '24.8 °C' },
    ],
  },

  // Parcelles de Khaled Jouni (Exploitation Jouni — El Ktanine, Mahdia - 35.398105, 10.989880)
  {
    id: 8,
    farmerId: '5',
    farmerName: 'Khaled Jouni',
    name: 'Zone A — Tomates El Ktanine',
    crop: 'Tomates maraîchères',
    center: [35.3994, 10.9888],
    w: 210,
    h: 155,
    rot: 8,
    status: 'sain',
    disease: 'Aucune',
    conf: 97,
    moist: 42,
    irr: 'Goutte à goutte automatisé',
    yield: 86,
    sensors: [
      { id: 'kj-1', sensorId: 'soil_A1', name: 'Humidité du sol A1', type: 'Humidité du sol', dx: -55, dy: 30, status: 'connected', batteryAvailable: true, batteryLevel: 85, lastValue: '42 %' },
      { id: 'kj-2', sensorId: 'soil_A2', name: 'Humidité du sol A2', type: 'Humidité du sol', dx: 15, dy: 20, status: 'low_battery', batteryAvailable: true, batteryLevel: 18, lastValue: '25 %' },
      { id: 'kj-3', sensorId: 'soil_A3', name: 'Humidité du sol A3', type: 'Humidité du sol', dx: 60, dy: -30, status: 'disconnected', batteryAvailable: false, batteryLevel: null, lastValue: 'N/D' },
      { id: 'kj-4', sensorId: 'temp_A1', name: 'Température Air A1', type: 'Température & Climat', dx: -25, dy: -35, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '23.4 °C' },
    ],
  },
  {
    id: 9,
    farmerId: '5',
    farmerName: 'Khaled Jouni',
    name: 'Zone B — Oliviers Nord',
    crop: 'Oliviers (Chemlali / Sayali)',
    center: [35.3994, 10.9915],
    w: 220,
    h: 160,
    rot: 8,
    status: 'sain',
    disease: 'Aucune',
    conf: 98,
    moist: 56,
    irr: 'Micro-irrigation au pied',
    yield: 84,
    sensors: [
      { id: 'kj-5', sensorId: 'soil_B1', name: 'Humidité du sol B1', type: 'Humidité du sol', dx: -45, dy: 15, status: 'connected', batteryAvailable: true, batteryLevel: 68, lastValue: '38 %' },
      { id: 'kj-6', sensorId: 'temp_B1', name: 'Température B1', type: 'Température & Climat', dx: 45, dy: -20, status: 'low_battery', batteryAvailable: true, batteryLevel: 16, lastValue: '21.0 °C' },
      { id: 'kj-7', sensorId: 'ph_B1', name: 'Sonde pH B1', type: 'pH & Qualité du sol', dx: 50, dy: 40, status: 'inactive', batteryAvailable: false, batteryLevel: null, lastValue: 'N/D' },
    ],
  },
  {
    id: 10,
    farmerId: '5',
    farmerName: 'Khaled Jouni',
    name: 'Zone C — Station & Pompage',
    crop: 'Agrumes & Grenadiers',
    center: [35.3978, 10.9901],
    w: 220,
    h: 145,
    rot: 8,
    status: 'alerte',
    disease: 'Surveillance irrigation',
    conf: 91,
    moist: 39,
    irr: 'Pompe YF-S201 active',
    yield: 74,
    sensors: [
      { id: 'kj-8', sensorId: 'flow_C1', name: 'Débitmètre YF-S201 C1', type: "Niveau d'eau / Débit", dx: -50, dy: 0, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '12.4 L/min' },
      { id: 'kj-9', sensorId: 'rain_D1', name: 'Pluviomètre D1', type: 'Pluviomètre / Pluie', dx: 10, dy: -25, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: '0 mm' },
      { id: 'kj-10', sensorId: 'flame_D1', name: 'Détecteur Flamme IR D1', type: 'Détecteur Flamme IR', dx: 65, dy: 25, status: 'connected', batteryAvailable: false, batteryLevel: null, lastValue: 'Normal' },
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
  const sensorsListRef = useRef<HTMLDivElement>(null);

  // Charger les fermiers ET les zones réelles depuis PostgreSQL
  useEffect(() => {
    const loadBackendData = async () => {
      try {
        const [farmersRes, zonesRes] = await Promise.all([
          api.get<Farmer[]>('/farmers'),
          api.get<Array<{
            id: string;
            name: string;
            crop?: string;
            areaHectares?: number;
            farmerId: string;
            farmerName: string;
            coordonnees?: string | null;
            sensors?: Array<{
              id: string;
              sensorId: string;
              name: string;
              type: string;
              dx: number;
              dy: number;
              status?: SensorMapStatus;
              batteryAvailable?: boolean;
              batteryLevel?: number | null;
            }>;
          }>>('/zones').catch(() => ({ data: null })),
        ]);

        if (Array.isArray(farmersRes.data) && farmersRes.data.length > 0) {
          setFarmers(farmersRes.data);
          setSelectedFarmerId((prev) => {
            if (user?.role === 'Farmer') {
              const matched = farmersRes.data.find(
                (f) => f.id === user.id || f.email?.toLowerCase() === user.email?.toLowerCase()
              );
              return matched ? matched.id : user.id;
            }
            return farmersRes.data.some((f) => f.id === prev) ? prev : farmersRes.data[0].id;
          });
        }

        if (Array.isArray(zonesRes.data)) {
          const dbZones: ZoneFeature[] = zonesRes.data.map((pz, idx) => {
            let geom: { center?: [number, number]; w?: number; h?: number; rot?: number } = {};
            if (pz.coordonnees) {
              try {
                geom = JSON.parse(pz.coordonnees);
              } catch {
                // ignore invalid JSON
              }
            }
            const areaSqm = (pz.areaHectares || 2.0) * 10000;
            const side = Math.max(80, Math.round(Math.sqrt(areaSqm)));
            return {
              id: idx + 1000,
              farmerId: pz.farmerId,
              farmerName: pz.farmerName,
              name: pz.name,
              crop: pz.crop || 'Culture mixte',
              center: geom.center || [
                Number((SANIA_DEFAULT_COORDS[0] + (idx % 3) * 0.0018).toFixed(6)),
                Number((SANIA_DEFAULT_COORDS[1] + Math.floor(idx / 3) * 0.0018).toFixed(6)),
              ],
              w: geom.w || side,
              h: geom.h || Math.round(side * 0.8),
              rot: geom.rot ?? 10,
              status: 'sain',
              disease: 'Aucune',
              conf: 95,
              moist: 55,
              irr: 'Micro-irrigation',
              yield: 80,
              sensors: (pz.sensors || []).map((s) => ({
                id: String(s.id),
                sensorId: s.sensorId,
                name: s.name,
                type: s.type,
                dx: s.dx || 0,
                dy: s.dy || 0,
                status: (s.status as SensorMapStatus) || 'connected',
                batteryAvailable: Boolean(s.batteryAvailable),
                batteryLevel: s.batteryLevel ?? null,
                lastValue: 'N/D',
              })),
            };
          });
          setZones(dbZones);
        }
      } catch {
        // Mode offline/mock
      }
    };
    loadBackendData();
  }, [user]);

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

      // Capteurs IoT — Marqueur goutte coloré selon état + icône selon type + identifiant
      z.sensors.forEach((s) => {
        const statusKey: SensorMapStatus = s.status || 'connected';
        const statusMeta = SENSOR_STATUS_META[statusKey] || SENSOR_STATUS_META.connected;
        const displayId = s.sensorId || s.id;
        const iconSvg = getSensorIconSvg(s.type);

        const sMarkerHtml = `
          <div class="sani-sensor-pin-wrap" title="${s.name} (${displayId})">
            <div class="sani-sensor-pin" style="--pin-color: ${statusMeta.color}">
              <span class="sani-pin-glyph">${iconSvg}</span>
            </div>
            <span class="sani-pin-id">${displayId}</span>
          </div>
        `;
        const sIcon = L.divIcon({
          className: 'custom-sensor-icon-wrap',
          html: sMarkerHtml,
          iconSize: [34, 48],
          iconAnchor: [17, 36],
        });
        const pos = sensorLL(z, s);
        const m = L.marker(pos, { icon: sIcon, zIndexOffset: 650 }).addTo(sensorsGroupRef.current);
        const tooltipHtml = `
          <div style="min-width:190px;font-size:12px;line-height:1.45;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;">
              <b>${s.name}</b>
              <code style="background:#e2e8f0;color:#0f172a;padding:1px 5px;border-radius:4px;font-weight:700;">${displayId}</code>
            </div>
            <div><b>Type :</b> ${s.type}</div>
            <div><b>État :</b> <span style="color:${statusMeta.color};font-weight:700;">● ${statusMeta.label}</span></div>
            <div><b>Position X / Y :</b> X: ${Math.round(s.dx)} m · Y: ${Math.round(s.dy)} m</div>
            <div><b>Batterie :</b> ${formatNodeBattery(s)}</div>
            <div><b>Dernière valeur :</b> ${s.lastValue || 'N/D'}</div>
            <div style="margin-top:3px;color:#64748b;font-size:11px;">GPS : ${fmtCoord(pos)}</div>
          </div>
        `;
        m.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -34], opacity: 0.98 });
        m.bindPopup(tooltipHtml);
      });
    });
  }, [visibleZones, editingDraft, activeZoneId, mode, leafletLoaded]);

  // Synchroniser selectedFarmerId et centrer automatiquement la carte sur les parcelles visibles du fermier connecté
  useEffect(() => {
    if (user?.role === 'Farmer' && resolvedFarmerId && selectedFarmerId !== resolvedFarmerId) {
      setSelectedFarmerId(resolvedFarmerId);
    }
  }, [user, resolvedFarmerId, selectedFarmerId]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !leafletLoaded || visibleZones.length === 0 || editingDraft) return;
    const L = (window as any).L;
    if (!L) return;

    if (user?.role === 'Farmer') {
      const bounds = L.latLngBounds(visibleZones.flatMap((z) => getCorners(z)));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 18 });
      }
      if (saniaPinMarkerRef.current) {
        const c = visibleZones[0].center;
        saniaPinMarkerRef.current.setLatLng(c);
        saniaPinMarkerRef.current.setPopupContent(
          `<b>Sania de ${visibleZones[0].farmerName}</b><br>Coordonnées: <code>${fmtCoord(c)}</code>`
        );
      }
    }
  }, [user, visibleZones, leafletLoaded, editingDraft]);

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

    // Capteurs éditables (uniquement Admin)
    editingDraft.sensors.forEach((s) => {
      const statusKey: SensorMapStatus = s.status || 'connected';
      const statusMeta = SENSOR_STATUS_META[statusKey] || SENSOR_STATUS_META.connected;
      const displayId = s.sensorId || s.id;
      const iconSvg = getSensorIconSvg(s.type);

      const sIcon = L.divIcon({
        className: 'draft-sensor-icon-wrap',
        html: `
          <div class="sani-sensor-pin-wrap is-dragging-pin" title="Glisser pour positionner ce capteur">
            <div class="sani-sensor-pin" style="--pin-color: ${statusMeta.color}">
              <span class="sani-pin-glyph">${iconSvg}</span>
            </div>
            <span class="sani-pin-id">${displayId}</span>
          </div>
        `,
        iconSize: [34, 48],
        iconAnchor: [17, 36],
      });

      const sPos = sensorLL(editingDraft, s);
      const sMarker = L.marker(sPos, {
        draggable: isAdmin,
        zIndexOffset: 1100,
        icon: sIcon,
      }).addTo(draftGroupRef.current);

      sMarker.bindTooltip(
        `<b>${s.name}</b> (${displayId})<br><small>${s.type}</small><br><code>X: ${Math.round(s.dx)} m · Y: ${Math.round(s.dy)} m</code>`,
        { direction: 'top', offset: [0, -34] }
      );

      sMarker.on('drag', (e: any) => {
        const p = e.target.getLatLng();
        const [dx, dy] = fromLL(editingDraft.center, [p.lat, p.lng], editingDraft.rot);
        s.dx = Number(dx.toFixed(1));
        s.dy = Number(dy.toFixed(1));
        clampSensor(editingDraft, s);
        const clampedPos = sensorLL(editingDraft, s);
        sMarker.setTooltipContent(
          `<b>${s.name}</b> (${displayId})<br><small>${s.type}</small><br><code>X: ${Math.round(s.dx)} m · Y: ${Math.round(s.dy)} m · GPS: ${fmtCoord(clampedPos)}</code>`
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
  }, [editingDraft, leafletLoaded, isAdmin]);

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

  // Démarrer l'ajout d'une zone (uniquement Administrateur)
  const handleStartAddZone = () => {
    if (!isAdmin) return;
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
          sensorId: `DHT11-${farmerZonesCount + 1}1`,
          name: 'DHT11 (Température & Air)',
          type: 'DHT11 (Température & Air)',
          dx: -35,
          dy: 20,
          status: 'connected',
          batteryAvailable: false,
          batteryLevel: null,
          lastValue: 'N/D',
        },
      ],
    };

    setWidthUnit('m');
    setHeightUnit('m');
    setFormError(null);
    setEditingDraft(newZone);
    setActiveZoneId(newZone.id);
  };

  // Démarrer l'édition (uniquement Administrateur)
  const handleStartEditZone = (z: ZoneFeature) => {
    if (!isAdmin) return;
    setEditingDraft(JSON.parse(JSON.stringify(z)));
    setWidthUnit(z.w >= 1000 && z.w % 1000 === 0 ? 'km' : 'm');
    setHeightUnit(z.h >= 1000 && z.h % 1000 === 0 ? 'km' : 'm');
    setFormError(null);
    setActiveZoneId(z.id);
  };

  // Sauvegarder la zone (uniquement Administrateur)
  const handleSaveDraft = async () => {
    if (!isAdmin || !editingDraft) return;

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

    // Règle matérielle stricte : 1 seul capteur de sol et 1 seule pompe sur l'ensemble des zones d'un fermier
    const otherFarmerZones = zones.filter(
      (z) => z.farmerId === editingDraft.farmerId && z.id !== editingDraft.id
    );
    const soilCountInDraft = editingDraft.sensors.filter((s) => isSoilSensorType(s.type)).length;
    const pumpCountInDraft = editingDraft.sensors.filter((s) => isPumpSensorType(s.type)).length;
    const soilExistsElsewhere = otherFarmerZones.some((z) =>
      z.sensors.some((s) => isSoilSensorType(s.type))
    );
    const pumpExistsElsewhere = otherFarmerZones.some((z) =>
      z.sensors.some((s) => isPumpSensorType(s.type))
    );

    if (soilCountInDraft > 1 || (soilCountInDraft > 0 && soilExistsElsewhere)) {
      setFormError('Un seul capteur de sol réel est autorisé par utilisateur (déjà affecté à une autre zone).');
      return;
    }
    if (pumpCountInDraft > 1 || (pumpCountInDraft > 0 && pumpExistsElsewhere)) {
      setFormError('Une seule pompe réelle est autorisée par utilisateur (déjà affectée à une autre zone).');
      return;
    }

    setFormError(null);
    const previousZone = zones.find((z) => z.id === editingDraft.id);
    const savedDraft = editingDraft;

    try {
      await api.post('/zones/upsert', {
        farmerId: savedDraft.farmerId,
        name: savedDraft.name,
        crop: savedDraft.crop,
        areaHectares: Number(((savedDraft.w * savedDraft.h) / 10000).toFixed(2)),
        valeurMin: 30,
        coordonnees: JSON.stringify({
          center: savedDraft.center,
          w: savedDraft.w,
          h: savedDraft.h,
          rot: savedDraft.rot,
        }),
        previousName: previousZone?.name || null,
        sensors: (savedDraft.sensors || []).map((s) => ({
          sensorId: s.sensorId || s.id,
          name: s.name,
          type: s.type,
          dx: s.dx,
          dy: s.dy,
          status: s.status || 'connected',
        })),
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      if (msg) {
        setFormError(msg);
        return;
      }
    }

    setZones((prev) => {
      const exists = prev.some((z) => z.id === savedDraft.id);
      if (exists) {
        return prev.map((z) => (z.id === savedDraft.id ? savedDraft : z));
      }
      return [savedDraft, ...prev];
    });

    setActiveZoneId(savedDraft.id);
    setEditingDraft(null);
  };

  // Déclencher la modal élégante de confirmation de suppression
  const requestDeleteZone = (z: ZoneFeature) => {
    if (!isAdmin) return;
    setZoneToDelete(z);
  };

  // Confirmer la suppression depuis la modal
  const confirmDeleteZone = () => {
    if (!isAdmin || !zoneToDelete) return;
    const id = zoneToDelete.id;
    api.post('/zones/delete-by-name', {
      farmerId: zoneToDelete.farmerId,
      name: zoneToDelete.name,
    }).catch(() => {
      // Ignore si hors ligne
    });
    setZones((prev) => prev.filter((z) => z.id !== id));
    if (activeZoneId === id) setActiveZoneId(null);
    if (editingDraft?.id === id) setEditingDraft(null);
    setZoneToDelete(null);
  };

  // Ajouter un capteur dans le brouillon (uniquement Administrateur)
  const handleAddSensorToDraft = () => {
    if (!isAdmin || !editingDraft) return;
    const otherFarmerZones = zones.filter(
      (z) => z.farmerId === editingDraft.farmerId && z.id !== editingDraft.id
    );
    const soilTaken =
      otherFarmerZones.some((z) => z.sensors.some((s) => isSoilSensorType(s.type))) ||
      editingDraft.sensors.some((s) => isSoilSensorType(s.type));
    const pumpTaken =
      otherFarmerZones.some((z) => z.sensors.some((s) => isPumpSensorType(s.type))) ||
      editingDraft.sensors.some((s) => isPumpSensorType(s.type));

    const availableTypes = SENSOR_TYPES.filter((t) => {
      if (isSoilSensorType(t.label) && soilTaken) return false;
      if (isPumpSensorType(t.label) && pumpTaken) return false;
      return true;
    });

    const num = editingDraft.sensors.length + 1;
    const pool = availableTypes.length > 0 ? availableTypes : SENSOR_TYPES;
    const typeEntry = pool.find((t) => !editingDraft.sensors.some((s) => s.type === t.label))
      || pool[(num - 1) % pool.length];

    const newSensor: SensorNode = {
      id: `s-${Date.now()}-${num}`,
      sensorId: `${typeEntry.code}-${num}`,
      name: typeEntry.label,
      type: typeEntry.label,
      dx: Number(((num % 2 === 0 ? 1 : -1) * (editingDraft.w * 0.25)).toFixed(1)),
      dy: Number((((num % 3) - 1) * (editingDraft.h * 0.25)).toFixed(1)),
      status: 'connected',
      batteryAvailable: false,
      batteryLevel: null,
      lastValue: 'N/D',
    };
    clampSensor(editingDraft, newSensor);
    setEditingDraft({
      ...editingDraft,
      sensors: [...editingDraft.sensors, newSensor],
    });
    window.setTimeout(() => {
      if (sensorsListRef.current) {
        sensorsListRef.current.scrollTop = sensorsListRef.current.scrollHeight;
      }
    }, 20);
  };

  // Supprimer un capteur
  const handleDeleteSensorFromDraft = (sId: string) => {
    if (!isAdmin || !editingDraft) return;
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

            {/* Légende des couleurs des capteurs IoT sur la carte */}
            <div className="floating-card map-sensors-legend-bar" aria-label="Légende des états des capteurs">
              <span className="legend-bar-title">Capteurs :</span>
              <span className="legend-pill-item">
                <span className="legend-dot-circle" style={{ background: '#10b981' }} />
                Connecté
              </span>
              <span className="legend-pill-item">
                <span className="legend-dot-circle" style={{ background: '#ef4444' }} />
                Déconnecté
              </span>
              <span className="legend-pill-item">
                <span className="legend-dot-circle" style={{ background: '#f59e0b' }} />
                Batterie faible / anomalie
              </span>
              <span className="legend-pill-item">
                <span className="legend-dot-circle" style={{ background: '#64748b' }} />
                Inactif
              </span>
            </div>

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
                  <div className="zone-sensors-sublist-head">
                    <h4>Capteurs IoT installés ({activeZone.sensors.length}) :</h4>
                  </div>
                  <div className="sensors-chips-grid">
                    {activeZone.sensors.map((s) => {
                      const sLLPos = sensorLL(activeZone, s);
                      const statusMeta = SENSOR_STATUS_META[s.status || 'connected'] || SENSOR_STATUS_META.connected;
                      const displayId = s.sensorId || s.id;
                      return (
                        <div key={s.id} className="sensor-chip-row">
                          <div className="chip-info">
                            <div className="chip-title-row">
                              <span className="chip-status-dot" style={{ background: statusMeta.color }} />
                              <b>{s.name}</b>
                              <code className="chip-id-code">{displayId}</code>
                            </div>
                            <small>
                              {s.type} · X: {Math.round(s.dx)} m, Y: {Math.round(s.dy)} m · {statusMeta.label}
                            </small>
                            <small>
                              Valeur : <b>{s.lastValue || 'N/D'}</b> · Batterie : <b>{formatNodeBattery(s)}</b> · GPS : <code>{fmtCoord(sLLPos)}</code>
                            </small>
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

            {/* Volet d'Édition & Création (réservé à l'Administrateur) */}
            {isAdmin && editingDraft && (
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

                    <div className="sensors-edit-list" ref={sensorsListRef}>
                      {editingDraft.sensors.map((s, idx) => {
                        const sPos = sensorLL(editingDraft, s);
                        const otherFarmerZones = zones.filter(
                          (z) => z.farmerId === editingDraft.farmerId && z.id !== editingDraft.id
                        );
                        const soilTakenOther =
                          otherFarmerZones.some((z) => z.sensors.some((x) => isSoilSensorType(x.type))) ||
                          editingDraft.sensors.some((x) => x.id !== s.id && isSoilSensorType(x.type));
                        const pumpTakenOther =
                          otherFarmerZones.some((z) => z.sensors.some((x) => isPumpSensorType(x.type))) ||
                          editingDraft.sensors.some((x) => x.id !== s.id && isPumpSensorType(x.type));
                        return (
                          <div key={s.id} className="sensor-edit-card">
                            <div className="sensor-edit-row">
                              <input
                                type="text"
                                className="sensor-id-input"
                                value={s.sensorId || s.id}
                                placeholder="ID (ex: SOL-1)"
                                title="Identifiant du capteur"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditingDraft((prev) => {
                                    if (!prev) return null;
                                    const nextSensors = [...prev.sensors];
                                    nextSensors[idx] = { ...nextSensors[idx], sensorId: val };
                                    return { ...prev, sensors: nextSensors };
                                  });
                                }}
                              />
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
                                {!SENSOR_TYPES.some((t) => t.label === s.type) && (
                                  <option value={s.type}>{s.type}</option>
                                )}
                                {SENSOR_TYPES.map((t) => {
                                  const blocked =
                                    (isSoilSensorType(t.label) && soilTakenOther) ||
                                    (isPumpSensorType(t.label) && pumpTakenOther);
                                  return (
                                    <option key={t.label} value={t.label} disabled={blocked}>
                                      {t.label}{blocked ? ' (déjà dans une autre zone)' : ''}
                                    </option>
                                  );
                                })}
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

                            <div className="sensor-edit-meta-row">
                              <select
                                className="sensor-status-select"
                                value={s.status || 'connected'}
                                onChange={(e) => {
                                  const val = e.target.value as SensorMapStatus;
                                  setEditingDraft((prev) => {
                                    if (!prev) return null;
                                    const nextSensors = [...prev.sensors];
                                    nextSensors[idx] = { ...nextSensors[idx], status: val };
                                    return { ...prev, sensors: nextSensors };
                                  });
                                }}
                              >
                                <option value="connected">Vert — Connecté</option>
                                <option value="disconnected">Rouge — Déconnecté</option>
                                <option value="low_battery">Orange — Batterie faible / anomalie</option>
                                <option value="inactive">Gris — Inactif</option>
                              </select>

                              <div className="sensor-xy-inputs">
                                <label>X</label>
                                <input
                                  type="number"
                                  value={Math.round(s.dx)}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setEditingDraft((prev) => {
                                      if (!prev) return null;
                                      const nextSensors = [...prev.sensors];
                                      const updated = { ...nextSensors[idx], dx: val };
                                      clampSensor(prev, updated);
                                      nextSensors[idx] = updated;
                                      return { ...prev, sensors: nextSensors };
                                    });
                                  }}
                                />
                                <label>Y</label>
                                <input
                                  type="number"
                                  value={Math.round(s.dy)}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setEditingDraft((prev) => {
                                      if (!prev) return null;
                                      const nextSensors = [...prev.sensors];
                                      const updated = { ...nextSensors[idx], dy: val };
                                      clampSensor(prev, updated);
                                      nextSensors[idx] = updated;
                                      return { ...prev, sensors: nextSensors };
                                    });
                                  }}
                                />
                              </div>
                            </div>

                            <div className="sensor-gps-preview">
                              GPS: <code>{fmtCoord(sPos)}</code> (glissable sur la carte par l&apos;admin)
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
