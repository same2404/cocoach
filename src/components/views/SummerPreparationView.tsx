import React, { useState } from 'react';
import { CalendarDays, Copy, Sun, X } from 'lucide-react';
import { SummerPrepUnit } from '../../types';
import { PreparationView } from './PreparationView';
import { TenDayPlanSection } from '../TenDayPlanSection';
import { DEFAULT_WINTER_PREP_START, SUMMER_PREP_END, SUMMER_PREP_START } from '../../utils/duplicatePreparation';

interface SummerPreparationViewProps {
  data: SummerPrepUnit[];
  onAddOrUpdate: (item: SummerPrepUnit) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  isEditing?: boolean;
  setToast?: (toast: { message: string; id: number }) => void;
  opponents?: { id: string, name: string }[];
  winterStartDate?: string;
  onDuplicateToWinter?: (
    startDate: string,
    trainingDays: number[],
    selectedUnitIds?: string[]
  ) => Promise<{ units: number; sessions: number }>;
}

const DAY_OPTIONS = [
  { label: 'Montag', value: 1 },
  { label: 'Dienstag', value: 2 },
  { label: 'Mittwoch', value: 3 },
  { label: 'Donnerstag', value: 4 },
  { label: 'Freitag', value: 5 },
  { label: 'Samstag', value: 6 },
  { label: 'Sonntag', value: 0 }
];

export const SummerPreparationView: React.FC<SummerPreparationViewProps> = ({
  data,
  onAddOrUpdate,
  onDelete,
  isEditing = false,
  setToast,
  opponents = [],
  winterStartDate,
  onDuplicateToWinter
}) => {
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateStartDate, setDuplicateStartDate] = useState(winterStartDate || DEFAULT_WINTER_PREP_START);
  const [duplicateDays, setDuplicateDays] = useState<number[]>([2, 4]);
  const [duplicateMode, setDuplicateMode] = useState<'all' | 'selected'>('all');
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [duplicating, setDuplicating] = useState(false);

  const sortedUnits = React.useMemo(
    () => [...data].sort((a, b) =>
      String(a.date || a.datum || '').localeCompare(String(b.date || b.datum || '')) ||
      (Number(a.te) || 0) - (Number(b.te) || 0)
    ),
    [data]
  );

  React.useEffect(() => {
    if (!showDuplicateModal && winterStartDate) setDuplicateStartDate(winterStartDate);
  }, [winterStartDate, showDuplicateModal]);

  const toggleDuplicateDay = (day: number) => {
    setDuplicateDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]
    );
  };

  const toggleUnitSelection = (id: string) => {
    setSelectedUnitIds(prev =>
      prev.includes(id) ? prev.filter(entry => entry !== id) : [...prev, id]
    );
  };

  const handleDuplicate = async () => {
    if (!onDuplicateToWinter) return;
    if (!duplicateStartDate) {
      setToast?.({ message: 'Bitte ein Startdatum wählen.', id: Date.now() });
      return;
    }
    if (duplicateDays.length === 0) {
      setToast?.({ message: 'Bitte mindestens einen Trainingstag auswählen.', id: Date.now() });
      return;
    }
    if (duplicateMode === 'selected' && selectedUnitIds.length === 0) {
      setToast?.({ message: 'Bitte mindestens eine Einheit auswählen.', id: Date.now() });
      return;
    }
    setDuplicating(true);
    try {
      const result = await onDuplicateToWinter(
        duplicateStartDate,
        duplicateDays,
        duplicateMode === 'selected' ? selectedUnitIds : undefined
      );
      setShowDuplicateModal(false);
      setToast?.({
        message: `${result.units} Vorbereitungs-Einheit(en) und ${result.sessions} Trainings-Einheit(en) in die Wintervorbereitung kopiert.`,
        id: Date.now()
      });
    } catch (e: any) {
      setToast?.({
        message: `Duplizieren fehlgeschlagen: ${e?.message || e}`,
        id: Date.now()
      });
    } finally {
      setDuplicating(false);
    }
  };

  return (
    <div className="flex flex-col h-full gap-4 overflow-y-auto custom-scrollbar p-2">
      {/* Duplizierung der Sommervorbereitung in den Winter (komplett oder einzeln) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-700/70 bg-sky-950/40 px-3 py-2">
        <div className="text-[10px] font-bold text-sky-200">
          <span className="block text-[11px] font-black uppercase tracking-wider text-sky-300">
            Sommervorbereitung → Wintervorbereitung
          </span>
          Komplett oder als Einzeleinheiten – Inhalte, Übungen und Bilder mit neuen Daten übernehmen.
        </div>
        <button
          type="button"
          onClick={() => setShowDuplicateModal(true)}
          title="Sommer-Einheiten komplett oder einzeln als neue, unabhängige Einträge in die Wintervorbereitung kopieren"
          className="inline-flex items-center gap-2 rounded-lg border border-sky-400 bg-sky-500 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-sky-900/40 transition-colors hover:bg-sky-400"
        >
          <Copy size={14} />
          In Wintervorbereitung duplizieren
        </button>
      </div>

      {/* 10-Tage-Aktiv Plan Module (17.06.26 - 03.07.26) */}
      <TenDayPlanSection isEditing={isEditing} />

      <div className="flex-1 min-h-[600px]">
        <PreparationView
          title="Sommer-Vorbereitung"
          subtitle={`Vorbereitungsplan ${SUMMER_PREP_START} - ${SUMMER_PREP_END}`}
          icon={<Sun size={14} className="text-yellow-400" />}
          startDate={SUMMER_PREP_START}
          endDate={SUMMER_PREP_END}
          data={data}
          onAddOrUpdate={onAddOrUpdate}
          onDelete={onDelete}
          isEditing={isEditing}
          setToast={setToast}
          opponents={opponents}
          config={{
            showAthletik: false,
            showVormittag: false,
            showIndividual: false,
            showVideo: false,
            showTraining: false,
            showOpponent: true,
            showStartEnd: true
          }}
        />
      </div>

      {showDuplicateModal && (
        <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[#1A1A1A] border border-[#2A2A2A] rounded-2xl shadow-2xl flex flex-col text-[#F5F5F5] overflow-hidden">
            <div className="p-4 bg-[#202020] flex justify-between items-center border-b border-[#2A2A2A]">
              <h2 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                <CalendarDays size={16} className="text-sky-400" />
                In Wintervorbereitung duplizieren
              </h2>
              <button
                type="button"
                onClick={() => setShowDuplicateModal(false)}
                disabled={duplicating}
                className="hover:text-red-400 text-[#C7C7C7] transition-colors p-1 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh] custom-scrollbar">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#C7C7C7]">
                  Umfang der Duplizierung
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'all', label: 'Komplett' },
                    { value: 'selected', label: 'Einzeleinheiten' }
                  ] as const).map(mode => {
                    const active = duplicateMode === mode.value;
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        onClick={() => setDuplicateMode(mode.value)}
                        className={`rounded-lg border px-3 py-2 text-[10px] font-black uppercase tracking-wider transition-colors
                          ${active
                            ? 'border-sky-400 bg-sky-500 text-slate-950'
                            : 'border-[#2A2A2A] bg-[#202020] text-[#C7C7C7] hover:border-sky-400'}`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[8px] font-medium text-[#888888] italic">
                  {duplicateMode === 'all'
                    ? 'Alle Sommer-Einheiten werden kopiert.'
                    : 'Nur die unten ausgewählten Sommer-Einheiten werden kopiert.'}
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#C7C7C7]">
                  Startdatum der Wintervorbereitung
                </label>
                <input
                  type="date"
                  value={duplicateStartDate}
                  onChange={e => setDuplicateStartDate(e.target.value)}
                  className="w-full p-2 bg-[#202020] border border-[#2A2A2A] rounded-lg text-xs font-bold text-[#F5F5F5] focus:outline-none focus:border-sky-400"
                />
                <p className="text-[8px] font-medium text-[#888888] italic">
                  Die erste Sommer-Einheit landet am 1. gewählten Trainingstag ab diesem Datum.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-[#C7C7C7]">
                  Trainingstage der Woche
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {DAY_OPTIONS.map(day => {
                    const checked = duplicateDays.includes(day.value);
                    return (
                      <label
                        key={day.value}
                        className={`flex items-center gap-2 p-2 border rounded-xl text-[10px] font-black uppercase cursor-pointer select-none transition-all
                          ${checked ? 'bg-sky-950/60 border-sky-400 text-sky-300' : 'bg-[#202020] border-[#2A2A2A] hover:border-sky-400 text-[#C7C7C7]'}`}
                      >
                        <input
                          type="checkbox"
                          className="hidden"
                          checked={checked}
                          onChange={() => toggleDuplicateDay(day.value)}
                        />
                        <div className={`w-3.5 h-3.5 border border-current flex items-center justify-center text-[8px] rounded ${checked ? 'bg-sky-400 text-slate-950' : 'bg-[#1A1A1A]'}`}>
                          {checked && '✓'}
                        </div>
                        {day.label}
                      </label>
                    );
                  })}
                </div>
                <p className="text-[8px] font-medium text-[#888888] italic">
                  {duplicateMode === 'all' ? 'Alle' : 'Die ausgewählten'} Sommer-Einheiten werden in chronologischer Reihenfolge auf diese Tage verteilt.
                  Für diese Duplizierung sind bewusst auch Mittwoch und Sonntag wählbar.
                </p>
              </div>

              {duplicateMode === 'selected' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#C7C7C7]">
                      Einzeleinheiten auswählen
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedUnitIds(sortedUnits.map(unit => String(unit.id)))}
                        className="text-[9px] font-black uppercase text-sky-300 hover:text-sky-200"
                      >
                        Alle
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedUnitIds([])}
                        className="text-[9px] font-black uppercase text-[#888888] hover:text-white"
                      >
                        Keine
                      </button>
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto custom-scrollbar rounded-xl border border-[#2A2A2A] bg-[#202020] divide-y divide-[#2A2A2A]">
                    {sortedUnits.length === 0 && (
                      <p className="p-3 text-[10px] text-[#888888]">Keine Sommer-Einheiten vorhanden.</p>
                    )}
                    {sortedUnits.map(unit => {
                      const checked = selectedUnitIds.includes(String(unit.id));
                      return (
                        <label
                          key={unit.id}
                          className={`flex items-start gap-2 p-2 cursor-pointer select-none transition-colors ${checked ? 'bg-sky-950/40' : 'hover:bg-[#252525]'}`}
                        >
                          <input
                            type="checkbox"
                            className="hidden"
                            checked={checked}
                            onChange={() => toggleUnitSelection(String(unit.id))}
                          />
                          <div className={`mt-0.5 w-3.5 h-3.5 shrink-0 border flex items-center justify-center text-[8px] rounded ${checked ? 'bg-sky-400 border-sky-400 text-slate-950' : 'border-[#555555] text-[#888888]'}`}>
                            {checked && '✓'}
                          </div>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-black text-[#F5F5F5]">
                              {unit.date || unit.datum || 'Ohne Datum'} · TE {unit.te ?? '–'} · {unit.type || 'Training'}
                            </span>
                            <span className="block truncate text-[9px] font-medium text-[#888888]">
                              {unit.content || unit.inhalt || 'Ohne Inhalt'}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[8px] font-medium text-[#888888] italic">
                    {selectedUnitIds.length} von {sortedUnits.length} Einheiten ausgewählt.
                    Trainingsdetails mit gleichem Ausgangsdatum werden mitkopiert.
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-sky-900/80 bg-sky-950/30 p-3 text-[9px] leading-relaxed text-sky-200">
                Es entstehen neue, unabhängige Einträge in der Wintervorbereitung und in der
                Trainingsplanung – inklusive Texte, Übungen, Bilder/URLs, Dauer und Schwerpunkte.
                Bereits gespeicherte Belastungs- und Intensitätswerte werden unverändert übernommen.
                Die Sommervorbereitung bleibt unverändert.
              </div>
            </div>

            <div className="p-4 bg-[#202020] border-t border-[#2A2A2A] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDuplicateModal(false)}
                disabled={duplicating}
                className="rounded-lg border border-[#2A2A2A] px-4 py-2 text-[10px] font-black uppercase tracking-wider text-[#C7C7C7] hover:text-white disabled:opacity-50"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicate()}
                disabled={duplicating}
                className="rounded-lg bg-sky-500 px-4 py-2 text-[10px] font-black uppercase tracking-wider text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {duplicating ? 'Kopiere …' : duplicateMode === 'selected' ? 'Auswahl duplizieren' : 'Duplizieren'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
