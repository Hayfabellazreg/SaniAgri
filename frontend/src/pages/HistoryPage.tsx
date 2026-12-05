import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { fetchFirebaseSensors, getStoredFirebaseConfig } from '../services/firebaseSensors';
import { Measure, MeasuresResponse, SensorType } from '../types/iot';

interface FilterFarmerOption {
  id: string;
  fullName: string;
  email: string;
}

interface FilterZoneOption {
  id: string;
  name: string;
  farmName: string;
  farmerId: string;
  farmerName: string;
}

interface FilterSensorTypeOption {
  value: SensorType;
  label: string;
}

interface HistoryFiltersResponse {
  farmers: FilterFarmerOption[];
  zones: FilterZoneOption[];
  sensorTypes: FilterSensorTypeOption[];
}

interface DropdownOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface MultiSelectDropdownProps {
  label: string;
  required?: boolean;
  placeholder: string;
  options: DropdownOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}

const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  required,
  placeholder,
  options,
  selected,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q))
    );
  }, [options, search]);

  const toggleValue = (val: string) => {
    onChange(selected.includes(val) ? selected.filter((v) => v !== val) : [...selected, val]);
  };

  const displayText = useMemo(() => {
    if (selected.length === 0) return placeholder;
    if (selected.length <= 2) {
      return selected
        .map((v) => options.find((o) => o.value === v)?.label || v)
        .join(', ');
    }
    return `${selected.length} sélectionné(s)`;
  }, [options, placeholder, selected]);

  return (
    <div ref={wrapperRef} style={{ position: 'relative' }}>
      <label className="form-label" style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600 }}>
        {label} {required && <span style={{ color: '#ef4444' }}>*</span>}
      </label>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="form-input"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          cursor: 'pointer',
          textAlign: 'left',
          background: 'var(--bg-input, var(--card-bg))',
          borderColor: open ? '#10b981' : undefined,
        }}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: selected.length === 0 ? 'var(--text-secondary)' : 'var(--text-primary)',
            fontWeight: selected.length > 0 ? 600 : 400,
            fontSize: '0.88rem',
          }}
        >
          {displayText}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          {selected.length > 0 && (
            <span style={{
              background: 'rgba(16,185,129,0.16)',
              color: '#10b981',
              borderRadius: '99px',
              padding: '1px 7px',
              fontSize: '0.72rem',
              fontWeight: 700,
            }}>
              {selected.length}
            </span>
          )}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            zIndex: 60,
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.22)',
            overflow: 'hidden',
          }}
        >
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.55rem 0.75rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-secondary)',
            fontSize: '0.78rem',
          }}>
            <button
              type="button"
              onClick={() => onChange(options.map((o) => o.value))}
              style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 700, cursor: 'pointer', padding: 0 }}
            >
              Tout sélectionner
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
            >
              Effacer
            </button>
          </div>

          {options.length > 5 && (
            <div style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid var(--border)' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Filtrer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ padding: '5px 8px', fontSize: '0.8rem' }}
              />
            </div>
          )}

          <div style={{ maxHeight: '220px', overflowY: 'auto', padding: '0.35rem' }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Aucune option disponible
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selected.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      padding: '0.5rem 0.6rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      background: checked ? 'rgba(16,185,129,0.1)' : 'transparent',
                      fontSize: '0.85rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleValue(opt.value)}
                      style={{ accentColor: '#10b981', width: '15px', height: '15px', cursor: 'pointer' }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: checked ? 600 : 400 }}>{opt.label}</div>
                      {opt.subtitle && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{opt.subtitle}</div>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const DEFAULT_DATA_OPTIONS: FilterSensorTypeOption[] = [
  { value: 'SoilMoisture', label: 'Capteur de sol (Humidité)' },
  { value: 'Temperature', label: 'DHT11 — Température' },
  { value: 'Humidity', label: "DHT11 — Humidité de l'air" },
  { value: 'Flame', label: 'Capteur de flamme' },
  { value: 'Rain', label: 'Capteur de pluie' },
  { value: 'Flow', label: 'Débitmètre' },
];

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

export const HistoryPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const todayStr = new Date().toISOString().slice(0, 10);

  const [farmers, setFarmers] = useState<FilterFarmerOption[]>([]);
  const [zones, setZones] = useState<FilterZoneOption[]>([]);
  const [dataOptions, setDataOptions] = useState<FilterSensorTypeOption[]>(DEFAULT_DATA_OPTIONS);

  const [selectedFarmerIds, setSelectedFarmerIds] = useState<string[]>([]);
  const [selectedZoneIds, setSelectedZoneIds] = useState<string[]>([]);
  const [selectedDataTypes, setSelectedDataTypes] = useState<string[]>([]);

  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');

  const [measures, setMeasures] = useState<Measure[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedMeasure, setSelectedMeasure] = useState<Measure | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  useEffect(() => {
    api.get<HistoryFiltersResponse>('/measures/filters')
      .then((res) => {
        setFarmers(res.data.farmers || []);
        setZones(res.data.zones || []);
        if (res.data.sensorTypes?.length > 0) {
          setDataOptions(res.data.sensorTypes);
        }
      })
      .catch(() => {
        setFarmers([]);
        setZones([]);
      });
  }, []);

  const visibleZones = useMemo(() => {
    if (!isAdmin || selectedFarmerIds.length === 0) return zones;
    return zones.filter((z) => selectedFarmerIds.includes(z.farmerId));
  }, [isAdmin, selectedFarmerIds, zones]);

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    if (dateDebut) params.append('dateDebut', new Date(`${dateDebut}T00:00:00`).toISOString());
    if (dateFin) params.append('dateFin', new Date(`${dateFin}T23:59:59`).toISOString());
    selectedFarmerIds.forEach((id) => params.append('farmerIds', id));
    selectedZoneIds.forEach((id) => params.append('zoneIds', id));
    selectedDataTypes.forEach((t) => params.append('sensorTypes', t));
    return params;
  }, [dateDebut, dateFin, selectedFarmerIds, selectedZoneIds, selectedDataTypes]);

  const buildFirebaseFallbackMeasures = useCallback(async (currentZones: FilterZoneOption[]): Promise<Measure[]> => {
    if (currentZones.length === 0) return [];
    const fbRes = await fetchFirebaseSensors(getStoredFirebaseConfig());
    if (fbRes.status !== 'live' || !fbRes.data) return [];

    const d = fbRes.data;
    const rawDate = d.date ? d.date.replace(' ', 'T') : new Date().toISOString();
    const parsedDt = new Date(rawDate);
    const isoTime = Number.isNaN(parsedDt.getTime()) ? new Date().toISOString() : parsedDt.toISOString();

    const farmerName = user ? `${user.firstName} ${user.lastName}`.trim() : 'Exploitant SaniAgri';
    const primaryZone = currentZones[0];
    const items: Measure[] = [];

    if (d.humidite_sol != null) {
      items.push({
        id: `fb-soil-${primaryZone.id}`,
        valeur: Number(d.humidite_sol),
        unite: '%',
        horodatage: isoTime,
        sensorReference: 'HW-080-SOL',
        sensorName: 'Capteur de sol',
        sensorType: 'SoilMoisture',
        sensorTypeLabel: 'Humidité du sol',
        zoneName: primaryZone.name,
        farmName: primaryZone.farmName,
        farmerName: primaryZone.farmerName || farmerName,
      });
    }

    currentZones.forEach((z) => {
      if (d.temperature != null) {
        items.push({
          id: `fb-temp-${z.id}`,
          valeur: Number(d.temperature),
          unite: '°C',
          horodatage: isoTime,
          sensorReference: 'DHT11-TEMP',
          sensorName: 'DHT11 — Température',
          sensorType: 'Temperature',
          sensorTypeLabel: 'Température',
          zoneName: z.name,
          farmName: z.farmName,
          farmerName: z.farmerName || farmerName,
        });
      }
      if (d.humidite_air != null) {
        items.push({
          id: `fb-air-${z.id}`,
          valeur: Number(d.humidite_air),
          unite: '%',
          horodatage: isoTime,
          sensorReference: 'DHT11-AIR',
          sensorName: "DHT11 — Humidité de l'air",
          sensorType: 'Humidity',
          sensorTypeLabel: "Humidité de l'air",
          zoneName: z.name,
          farmName: z.farmName,
          farmerName: z.farmerName || farmerName,
        });
      }
      items.push(
        {
          id: `fb-flame-${z.id}`,
          valeur: d.flamme ? 1 : 0,
          unite: 'état',
          horodatage: isoTime,
          sensorReference: 'IR-PIN13',
          sensorName: 'Capteur de flamme',
          sensorType: 'Flame',
          sensorTypeLabel: 'Flamme',
          zoneName: z.name,
          farmName: z.farmName,
          farmerName: z.farmerName || farmerName,
        },
        {
          id: `fb-rain-${z.id}`,
          valeur: d.pluie ? 1 : 0,
          unite: 'mm',
          horodatage: isoTime,
          sensorReference: 'RAIN-PIN16',
          sensorName: 'Capteur de pluie',
          sensorType: 'Rain',
          sensorTypeLabel: 'Pluie',
          zoneName: z.name,
          farmName: z.farmName,
          farmerName: z.farmerName || farmerName,
        },
        {
          id: `fb-flow-${z.id}`,
          valeur: Number(d.debit_eau || 0),
          unite: 'L/min',
          horodatage: isoTime,
          sensorReference: 'YF-S201',
          sensorName: 'Débitmètre',
          sensorType: 'Flow',
          sensorTypeLabel: "Débit d'eau",
          zoneName: z.name,
          farmName: z.farmName,
          farmerName: z.farmerName || farmerName,
        }
      );
    });

    return items.filter((m) => {
      const ts = new Date(m.horodatage).getTime();
      if (dateDebut && ts < new Date(`${dateDebut}T00:00:00`).getTime()) return false;
      if (dateFin && ts > new Date(`${dateFin}T23:59:59`).getTime()) return false;
      if (selectedDataTypes.length > 0 && !selectedDataTypes.includes(m.sensorType)) return false;
      if (selectedZoneIds.length > 0) {
        const matchedZone = currentZones.find((z) => z.name === m.zoneName);
        if (matchedZone && !selectedZoneIds.includes(matchedZone.id)) return false;
      }
      return true;
    });
  }, [dateDebut, dateFin, selectedDataTypes, selectedZoneIds, user]);

  const loadHistory = useCallback(async () => {
    if (dateDebut && dateFin && new Date(dateDebut) > new Date(dateFin)) {
      setError('La date de début doit être antérieure ou égale à la date de fin.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const params = buildQueryParams();
      const res = await api.get<MeasuresResponse>(`/measures?${params.toString()}`);
      const apiRows = res.data.data || [];
      if (apiRows.length > 0) {
        setMeasures(apiRows);
        setTotalCount(res.data.total ?? apiRows.length);
      } else {
        const fbRows = await buildFirebaseFallbackMeasures(visibleZones);
        setMeasures(fbRows);
        setTotalCount(fbRows.length);
      }
    } catch {
      const fbRows = await buildFirebaseFallbackMeasures(visibleZones);
      setMeasures(fbRows);
      setTotalCount(fbRows.length);
      if (fbRows.length === 0) {
        setError('Impossible de charger les mesures.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [buildFirebaseFallbackMeasures, buildQueryParams, dateDebut, dateFin, visibleZones]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const hasValidPeriod = Boolean(dateDebut && dateFin && new Date(dateDebut) <= new Date(dateFin));
  const hasSelectedData = selectedDataTypes.length > 0;
  const canExport = hasValidPeriod && hasSelectedData && measures.length > 0 && exporting === null;

  const applyQuickPeriod = (days: number) => {
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    setDateDebut(start.toISOString().slice(0, 10));
    setDateFin(end.toISOString().slice(0, 10));
  };

  const handleExport = async (format: 'csv' | 'pdf') => {
    if (!hasValidPeriod) {
      setError('Veuillez définir une période (date début et date fin) avant le téléchargement.');
      return;
    }
    if (!hasSelectedData) {
      setError('Veuillez choisir au moins une donnée (ex : Humidité du sol, Flamme, Température) avant le téléchargement.');
      return;
    }
    setError(null);
    setExporting(format);
    try {
      const params = buildQueryParams();
      const res = await api.get(`/measures/export/${format}?${params.toString()}`, { responseType: 'blob' });
      const blob = new Blob([res.data]);
      if (blob.size > 200) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `historique_saniagri_${dateDebut}_${dateFin}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
      throw new Error('Empty export');
    } catch (err: any) {
      if (format === 'csv' && measures.length > 0) {
        const header = 'Date/Heure;Fermier;Exploitation;Zone;Capteur;Donnée;Référence;Valeur;Unité';
        const lines = measures.map((m) =>
          [
            new Date(m.horodatage).toLocaleString('fr-FR'),
            m.farmerName || '',
            m.farmName || '',
            m.zoneName,
            m.sensorName || m.sensorReference,
            m.sensorTypeLabel || m.sensorType,
            m.sensorReference,
            m.valeur.toFixed(2),
            m.unite,
          ].join(';')
        );
        const csvContent = `\uFEFF${header}\n${lines.join('\n')}`;
        const url = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `historique_saniagri_${dateDebut}_${dateFin}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else if (format === 'pdf' && measures.length > 0) {
        const rowsHtml = measures
          .map(
            (m) => `<tr><td>${new Date(m.horodatage).toLocaleString('fr-FR')}</td><td>${m.farmerName || ''}</td><td>${m.zoneName}</td><td>${m.sensorName || m.sensorReference}</td><td>${m.sensorTypeLabel || m.sensorType}</td><td>${m.valeur.toFixed(2)}</td><td>${m.unite}</td></tr>`
          )
          .join('');
        const win = window.open('', '_blank');
        if (win) {
          win.document.write(`<html><head><title>Historique SaniAgri</title><style>body{font-family:Arial,sans-serif;padding:24px;}table{width:100%;border-collapse:collapse;margin-top:16px;}th,td{border:1px solid #ccc;padding:6px 8px;font-size:12px;text-align:left;}th{background:#15803d;color:#fff;}</style></head><body><h2>SaniAgri — Historique des Mesures</h2><p>Période : ${dateDebut} → ${dateFin}</p><table><thead><tr><th>Date/Heure</th><th>Fermier</th><th>Zone</th><th>Capteur</th><th>Donnée</th><th>Valeur</th><th>Unité</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`);
          win.document.close();
          win.print();
        }
      } else {
        const msg = err?.response?.data?.message;
        setError(msg || `Erreur lors de l'export ${format.toUpperCase()}.`);
      }
    } finally {
      setExporting(null);
    }
  };

  const chartData = useMemo(() => {
    const byTime = new Map<string, Record<string, number | string>>();
    measures.forEach((m) => {
      const key = new Date(m.horodatage).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      if (!byTime.has(key)) byTime.set(key, { time: key });
      const seriesKey = `${m.sensorTypeLabel || m.sensorType} (${m.zoneName})`;
      byTime.get(key)![seriesKey] = m.valeur;
    });
    return Array.from(byTime.values()).slice(0, 100).reverse();
  }, [measures]);

  const seriesKeys = useMemo(() => {
    const keys = new Set<string>();
    measures.forEach((m) => keys.add(`${m.sensorTypeLabel || m.sensorType} (${m.zoneName})`));
    return Array.from(keys).slice(0, 8);
  }, [measures]);

  const statsSummary = useMemo(() => {
    if (measures.length === 0) return null;
    const vals = measures.map((m) => m.valeur);
    return {
      min: Math.min(...vals),
      max: Math.max(...vals),
      avg: vals.reduce((a, b) => a + b, 0) / vals.length,
    };
  }, [measures]);

  return (
    <div className="app-layout">
      <Sidebar activeItem="history" />
      <main className="main-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
              Historique complet des Mesures
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              {isAdmin
                ? 'Filtrez par période, fermier(s), zone(s) et donnée(s) via les menus déroulants puis exportez en CSV ou PDF'
                : 'Filtrez par période, zone(s) et donnée(s) via les menus déroulants puis exportez en CSV ou PDF'}
            </p>
          </div>
          <span style={{ fontSize: '0.85rem', padding: '6px 14px', borderRadius: '99px', background: 'rgba(16,185,129,0.12)', color: '#10b981', fontWeight: 600 }}>
            {totalCount} mesure(s) trouvée(s)
          </span>
        </div>

        {/* Barre de recherche professionnelle avec menus déroulants multi-sélection */}
        <div style={{
          background: 'var(--card-bg)', borderRadius: '14px',
          border: '1px solid var(--border)', padding: '1.35rem',
          marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem',
        }}>
          {error && <div className="alert alert-error">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Critères de recherche &amp; d&apos;export</span>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-farmer-outline" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => applyQuickPeriod(1)}>24h</button>
              <button type="button" className="btn-farmer-outline" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => applyQuickPeriod(7)}>7 jours</button>
              <button type="button" className="btn-farmer-outline" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => applyQuickPeriod(30)}>30 jours</button>
              {(dateDebut || dateFin || selectedDataTypes.length > 0 || selectedFarmerIds.length > 0 || selectedZoneIds.length > 0) && (
                <button
                  type="button"
                  className="btn-farmer-outline"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => {
                    setDateDebut('');
                    setDateFin('');
                    setSelectedDataTypes([]);
                    setSelectedFarmerIds([]);
                    setSelectedZoneIds([]);
                  }}
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600 }}>
                Date début <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input type="date" className="form-input" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} max={dateFin || todayStr} />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: '0.4rem', fontWeight: 600 }}>
                Date fin <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input type="date" className="form-input" value={dateFin} onChange={(e) => setDateFin(e.target.value)} min={dateDebut || undefined} max={todayStr} />
            </div>

            <MultiSelectDropdown
              label="Données recherchées"
              required
              placeholder="Choisir les données..."
              options={dataOptions.map((d) => ({ value: d.value, label: d.label }))}
              selected={selectedDataTypes}
              onChange={setSelectedDataTypes}
            />

            {isAdmin && (
              <MultiSelectDropdown
                label="Fermiers disponibles"
                placeholder="Tous les fermiers"
                options={farmers.map((f) => ({ value: f.id, label: f.fullName, subtitle: f.email }))}
                selected={selectedFarmerIds}
                onChange={setSelectedFarmerIds}
              />
            )}

            <MultiSelectDropdown
              label="Zones agricoles"
              placeholder="Toutes les zones"
              options={visibleZones.map((z) => ({
                value: z.id,
                label: z.name,
                subtitle: isAdmin ? `${z.farmerName} · ${z.farmName}` : z.farmName,
              }))}
              selected={selectedZoneIds}
              onChange={setSelectedZoneIds}
            />
          </div>

          {/* Validation + Boutons d'export CSV et PDF */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            flexWrap: 'wrap', gap: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)',
          }}>
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <span style={{ color: hasValidPeriod ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
                {hasValidPeriod ? '✓ Période définie' : '⚠ Définissez la période (début & fin)'}
              </span>
              <span style={{ color: hasSelectedData ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
                {hasSelectedData ? `✓ ${selectedDataTypes.length} donnée(s) choisie(s)` : '⚠ Choisissez au moins une donnée'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                disabled={!canExport}
                title={!canExport ? 'Définissez la période et choisissez au moins une donnée' : 'Exporter en CSV'}
                style={{
                  background: canExport ? '#10b981' : 'rgba(148,163,184,0.25)',
                  color: canExport ? '#fff' : 'var(--text-secondary)',
                  border: 'none', borderRadius: '8px', padding: '9px 18px',
                  cursor: canExport ? 'pointer' : 'not-allowed', fontWeight: 600, fontSize: '0.85rem',
                }}
              >
                {exporting === 'csv' ? 'Export CSV...' : 'Télécharger CSV'}
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                disabled={!canExport}
                title={!canExport ? 'Définissez la période et choisissez au moins une donnée' : 'Exporter en PDF'}
                style={{
                  background: canExport ? '#ef4444' : 'rgba(148,163,184,0.25)',
                  color: canExport ? '#fff' : 'var(--text-secondary)',
                  border: 'none', borderRadius: '8px', padding: '9px 18px',
                  cursor: canExport ? 'pointer' : 'not-allowed', fontWeight: 600, fontSize: '0.85rem',
                }}
              >
                {exporting === 'pdf' ? 'Export PDF...' : 'Télécharger PDF'}
              </button>
            </div>
          </div>
        </div>

        {/* Résumé statistique */}
        {statsSummary && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div style={{ background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border)', padding: '1rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Minimum</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#3b82f6' }}>{statsSummary.min.toFixed(2)}</div>
            </div>
            <div style={{ background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border)', padding: '1rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Moyenne</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#10b981' }}>{statsSummary.avg.toFixed(2)}</div>
            </div>
            <div style={{ background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--border)', padding: '1rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Maximum</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#f59e0b' }}>{statsSummary.max.toFixed(2)}</div>
            </div>
          </div>
        )}

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
            <div className="spinner-large" />
            <p>Chargement de l&apos;historique...</p>
          </div>
        ) : measures.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '4rem',
            background: 'var(--card-bg)', borderRadius: '16px',
            border: '1px solid var(--border)', color: 'var(--text-secondary)',
          }}>
            <p style={{ fontWeight: 600 }}>Aucune mesure trouvée pour ces critères.</p>
          </div>
        ) : (
          <>
            <div style={{
              background: 'var(--card-bg)', borderRadius: '14px',
              border: '1px solid var(--border)', padding: '1.5rem',
              marginBottom: '1.5rem',
            }}>
              <h3 style={{ margin: '0 0 1.25rem', fontSize: '1rem', fontWeight: 600 }}>
                Évolution temporelle — {measures.length} mesure(s) affichée(s)
              </h3>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                  <Tooltip
                    contentStyle={{ background: 'var(--bg-modal)', border: '1px solid var(--border)', borderRadius: '8px' }}
                    labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                  />
                  <Legend />
                  {seriesKeys.map((key, i) => (
                    <Line key={key} type="monotone" dataKey={key} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {selectedMeasure && (
              <div style={{
                background: 'var(--card-bg)', borderRadius: '14px',
                border: '1px solid #10b981', padding: '1.25rem',
                marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem',
              }}>
                <div>
                  <strong style={{ color: '#10b981' }}>Détail complet de la mesure</strong>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>
                    <strong>{selectedMeasure.sensorTypeLabel || selectedMeasure.sensorType}</strong> :{' '}
                    <strong>{selectedMeasure.valeur.toFixed(2)} {selectedMeasure.unite}</strong> — Capteur{' '}
                    {selectedMeasure.sensorName || selectedMeasure.sensorReference} ({selectedMeasure.sensorReference}) · Zone{' '}
                    {selectedMeasure.zoneName} · Exploitation {selectedMeasure.farmName || '—'} · Fermier{' '}
                    {selectedMeasure.farmerName || '—'} · Le{' '}
                    {new Date(selectedMeasure.horodatage).toLocaleString('fr-FR')}
                  </p>
                </div>
                <button type="button" className="btn-farmer-outline" onClick={() => setSelectedMeasure(null)}>Fermer</button>
              </div>
            )}

            <div style={{
              background: 'var(--card-bg)', borderRadius: '14px',
              border: '1px solid var(--border)', overflow: 'hidden',
            }}>
              <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)', fontWeight: 600 }}>
                Tableau détaillé des mesures (cliquez sur une ligne pour voir tous les détails)
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-secondary)' }}>
                      {['Date/Heure', ...(isAdmin ? ['Fermier'] : []), 'Exploitation', 'Zone', 'Capteur', 'Donnée', 'Valeur', 'Unité'].map((h) => (
                        <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {measures.slice(0, 200).map((m, i) => (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedMeasure(m)}
                        style={{
                          borderTop: '1px solid var(--border)',
                          background: i % 2 === 0 ? 'transparent' : 'var(--bg-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        <td style={{ padding: '10px 14px' }}>
                          {new Date(m.horodatage).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        {isAdmin && <td style={{ padding: '10px 14px', fontWeight: 600 }}>{m.farmerName || '—'}</td>}
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{m.farmName || '—'}</td>
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{m.zoneName}</td>
                        <td style={{ padding: '10px 14px', fontWeight: 600 }}>{m.sensorName || m.sensorReference}</td>
                        <td style={{ padding: '10px 14px' }}>{m.sensorTypeLabel || m.sensorType}</td>
                        <td style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--accent)' }}>{m.valeur.toFixed(2)}</td>
                        <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{m.unite}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {measures.length > 200 && (
                  <div style={{ padding: '0.75rem 1.5rem', color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
                    Affichage des 200 premières lignes sur {measures.length}. Utilisez l&apos;export CSV ou PDF pour obtenir l&apos;ensemble.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
