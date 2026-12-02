import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';
import { AgriTask, CreateTaskPayload, TaskStatut } from '../types/iot';

const statutConfig: Record<TaskStatut, { color: string; bg: string; label: string }> = {
  en_attente: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', label: 'En attente' },
  en_cours: { color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', label: 'En cours' },
  termine: { color: '#10b981', bg: 'rgba(16,185,129,0.12)', label: 'Terminé' },
};

const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const DAYS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];

export const CalendarPage: React.FC = () => {
  const today = new Date();
  const [tasks, setTasks] = useState<AgriTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<number | null>(today.getDate());
  const [modalOpen, setModalOpen] = useState(false);
  const [editTask, setEditTask] = useState<AgriTask | null>(null);
  const [form, setForm] = useState<CreateTaskPayload>({ titre: '', description: '', dateLimite: '', rappel: false, statut: 'en_attente' });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<AgriTask[]>('/tasks');
      setTasks(res.data);
    } catch {
      setTasks([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Calendar logic
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstDay === 0 ? 6 : firstDay - 1); // Mon-based

  const tasksForDay = (day: number): AgriTask[] => {
    return tasks.filter(t => {
      if (!t.dateLimite) return false;
      // Gère "YYYY-MM-DD" sans décalage horaire ainsi que les dates ISO complètes
      if (/^\d{4}-\d{2}-\d{2}$/.test(t.dateLimite)) {
        const [y, m, d] = t.dateLimite.split('-').map(Number);
        return y === year && (m - 1) === month && d === day;
      }
      const d = new Date(t.dateLimite);
      return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day;
    });
  };

  const selectedDayTasks = selectedDay ? tasksForDay(selectedDay) : [];

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const openAddModal = () => {
    setEditTask(null);
    const dl = selectedDay ? `${year}-${String(month + 1).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}` : '';
    setForm({ titre: '', description: '', dateLimite: dl, rappel: false, statut: 'en_attente' });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.titre.trim()) return;
    setSaving(true);
    try {
      if (editTask) {
        await api.put(`/tasks/${editTask.id}`, { statut: form.statut });
        setTasks(prev => prev.map(t => t.id === editTask.id ? { ...t, statut: form.statut } : t));
        showToast('Tâche mise à jour.');
      } else {
        const payload: CreateTaskPayload = {
          ...form,
          dateLimite: form.dateLimite ? form.dateLimite : undefined,
        };
        const res = await api.post<AgriTask>('/tasks', payload);
        setTasks(prev => [res.data, ...prev]);
        showToast('Tâche créée avec succès.');
      }
    } catch {
      showToast('Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
      setModalOpen(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/tasks/${id}`);
      setTasks(prev => prev.filter(t => t.id !== id));
      showToast('Tâche supprimée.');
    } catch {
      showToast('Erreur lors de la suppression.', 'error');
    }
  };

  const handleUpdateStatut = async (task: AgriTask, statut: TaskStatut) => {
    try {
      await api.put(`/tasks/${task.id}`, { statut });
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, statut } : t));
      showToast('Statut mis à jour.');
    } catch {
      showToast('Erreur lors de la mise à jour.', 'error');
    }
  };

  const stats = {
    total: tasks.length,
    enAttente: tasks.filter(t => t.statut === 'en_attente').length,
    enCours: tasks.filter(t => t.statut === 'en_cours').length,
    termine: tasks.filter(t => t.statut === 'termine').length,
    rappels: tasks.filter(t => t.rappel && t.statut !== 'termine').length,
  };

  return (
    <div className="app-layout">
      <Sidebar activeItem="calendar" />
      <main className="main-content">
        {/* Toast */}
        {toast && (
          <div style={{
            position: 'fixed', top: '1.5rem', right: '1.5rem', zIndex: 9999,
            background: toast.type === 'error' ? '#ef4444' : '#10b981', color: '#fff', padding: '12px 20px',
            borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
            fontWeight: 600, fontSize: '0.9rem',
          }}>
            {toast.type === 'error' ? '✕' : '✓'} {toast.msg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Calendrier Agricole</h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>Planifiez et suivez vos tâches agricoles</p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <button
              onClick={openAddModal}
              style={{ background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: '8px', padding: '10px 20px', fontWeight: 600, cursor: 'pointer' }}
            >
              + Nouvelle tâche
            </button>
          </div>
        </div>

        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          {[
            { label: 'Total', value: stats.total, color: 'var(--accent)' },
            { label: 'En attente', value: stats.enAttente, color: '#f59e0b' },
            { label: 'En cours', value: stats.enCours, color: '#3b82f6' },
            { label: 'Terminées', value: stats.termine, color: '#10b981' },
            { label: 'Rappels actifs', value: stats.rappels, color: '#8b5cf6' },
          ].map((s, i) => (
            <div key={i} style={{ background: 'var(--card-bg)', borderRadius: '10px', padding: '1rem', border: '1px solid var(--border)', textAlign: 'center' }}>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{s.label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
          {/* Calendar */}
          <div style={{ background: 'var(--card-bg)', borderRadius: '14px', border: '1px solid var(--border)', overflow: 'hidden' }}>
            {/* Nav */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)' }}>
              <button onClick={prevMonth} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '6px 12px', cursor: 'pointer', color: 'var(--text-primary)' }}>‹</button>
              <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>{MONTHS[month]} {year}</span>
              <button onClick={nextMonth} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '6px 12px', cursor: 'pointer', color: 'var(--text-primary)' }}>›</button>
            </div>
            {/* Day headers */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1, padding: '0.5rem 0.5rem 0' }}>
              {DAYS.map(d => (
                <div key={d} style={{ textAlign: 'center', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', padding: '0.5rem 0' }}>{d}</div>
              ))}
            </div>
            {/* Days */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, padding: '0.25rem 0.5rem 0.75rem' }}>
              {Array.from({ length: startOffset }).map((_, i) => <div key={`e${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const dayTasks = tasksForDay(day);
                const isToday = today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;
                const isSelected = selectedDay === day;
                return (
                  <button
                    key={day}
                    onClick={() => setSelectedDay(day)}
                    style={{
                      border: isSelected ? '2px solid var(--accent)' : isToday ? '2px solid var(--accent)' : '1px solid var(--border)',
                      borderRadius: '8px', padding: '6px 4px', cursor: 'pointer',
                      background: isSelected ? 'var(--accent)' : isToday ? 'rgba(var(--accent-rgb),0.1)' : 'var(--bg-secondary)',
                      color: isSelected ? '#fff' : 'var(--text-primary)',
                      minHeight: '52px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px',
                      transition: 'all 0.15s',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem', fontWeight: isToday || isSelected ? 700 : 400 }}>{day}</span>
                    {dayTasks.length > 0 && (
                      <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap', justifyContent: 'center' }}>
                        {dayTasks.slice(0, 3).map(t => (
                          <span key={t.id} style={{
                            width: '7px', height: '7px', borderRadius: '50%',
                            background: isSelected ? '#fff' : statutConfig[t.statut].color,
                          }} />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day Tasks Panel */}
          <div style={{ background: 'var(--card-bg)', borderRadius: '14px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 700 }}>
                  {selectedDay ? `${selectedDay} ${MONTHS[month]}` : 'Sélectionnez un jour'}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {selectedDayTasks.length} tâche(s) ce jour
                </div>
              </div>
              <button
                onClick={openAddModal}
                style={{ background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: '8px', padding: '6px 14px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}
              >+</button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem' }}>
              {isLoading ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                  <div className="spinner-large" />
                </div>
              ) : selectedDayTasks.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                  <div style={{ fontSize: '2rem' }}>📅</div>
                  <p style={{ fontSize: '0.85rem' }}>Aucune tâche ce jour</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {selectedDayTasks.map(task => {
                    const sc = statutConfig[task.statut];
                    return (
                      <div key={task.id} style={{ background: 'var(--bg-secondary)', borderRadius: '10px', padding: '1rem', border: `1px solid ${sc.color}30` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '4px' }}>{task.titre}</div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ background: sc.bg, color: sc.color, padding: '2px 8px', borderRadius: '99px', fontSize: '0.72rem', fontWeight: 600 }}>
                                {sc.label}
                              </span>
                              {task.rappel && (
                                <span style={{ background: 'rgba(139,92,246,0.1)', color: '#8b5cf6', padding: '2px 8px', borderRadius: '99px', fontSize: '0.72rem', fontWeight: 600 }}>
                                  🔔 Rappel
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => handleDelete(task.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: '1rem', padding: '2px' }}
                            title="Supprimer"
                          >🗑️</button>
                        </div>
                        {task.statut !== 'termine' && (
                          <div style={{ display: 'flex', gap: '6px', marginTop: '0.75rem' }}>
                            {task.statut === 'en_attente' && (
                              <button onClick={() => handleUpdateStatut(task, 'en_cours')} style={{ flex: 1, background: 'rgba(59,130,246,0.1)', color: '#3b82f6', border: '1px solid #3b82f640', borderRadius: '6px', padding: '5px', fontSize: '0.75rem', cursor: 'pointer', fontWeight: 600 }}>
                                ▶ Démarrer
                              </button>
                            )}
                            <button onClick={() => handleUpdateStatut(task, 'termine')} style={{ flex: 1, background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid #10b98140', borderRadius: '6px', padding: '5px', fontSize: '0.75rem', cursor: 'pointer', fontWeight: 600 }}>
                              ✓ Terminer
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* All tasks section */}
            <div style={{ borderTop: '1px solid var(--border)', padding: '0.75rem 1rem' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Toutes les tâches à venir
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '180px', overflowY: 'auto' }}>
                {tasks.filter(t => t.statut !== 'termine').map(task => (
                  <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: statutConfig[task.statut].color, flexShrink: 0 }} />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.titre}</span>
                    {task.dateLimite && (
                      <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
                        {new Date(task.dateLimite).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Modal */}
        {modalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <div style={{ background: 'var(--card-bg)', borderRadius: '16px', padding: '2rem', width: '100%', maxWidth: '480px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
              <h2 style={{ margin: '0 0 1.5rem', fontSize: '1.2rem', fontWeight: 700 }}>
                {editTask ? 'Modifier la tâche' : 'Nouvelle tâche agricole'}
              </h2>

              <div className="form-group">
                <label className="form-label">Titre *</label>
                <input className="form-input" value={form.titre} onChange={e => setForm(f => ({ ...f, titre: e.target.value }))} placeholder="Ex: Traitement phytosanitaire Zone A" />
              </div>

              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={3} placeholder="Détails optionnels..." style={{ resize: 'vertical' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Date limite</label>
                  <input type="date" className="form-input" value={form.dateLimite} onChange={e => setForm(f => ({ ...f, dateLimite: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Statut</label>
                  <select className="form-input" value={form.statut} onChange={e => setForm(f => ({ ...f, statut: e.target.value as TaskStatut }))}>
                    <option value="en_attente">En attente</option>
                    <option value="en_cours">En cours</option>
                    <option value="termine">Terminé</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '0.5rem 0 1.5rem', padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '10px' }}>
                <input type="checkbox" id="rappel" checked={form.rappel} onChange={e => setForm(f => ({ ...f, rappel: e.target.checked }))} style={{ width: '18px', height: '18px', cursor: 'pointer' }} />
                <label htmlFor="rappel" style={{ cursor: 'pointer', fontWeight: 500 }}>
                  🔔 Activer le rappel pour cette tâche
                </label>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button onClick={() => setModalOpen(false)} style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Annuler
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || !form.titre.trim()}
                  style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: 'var(--accent)', color: '#fff', cursor: 'pointer', fontWeight: 600, opacity: saving ? 0.7 : 1 }}
                >
                  {saving ? '...' : editTask ? 'Modifier' : 'Créer la tâche'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
