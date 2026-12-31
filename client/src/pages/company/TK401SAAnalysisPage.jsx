import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';
import api from '../../services/api';
import { getCellLimit, validateCellValue } from '../../services/analysisValidation';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Flame,
  FlaskConical,
  Lock,
} from 'lucide-react';
import { StatusSaveButton, SaveStatusBanner } from '../../components/common/AnalysisStatusBanner';
import ConfirmSaveModal from '../../components/common/ConfirmSaveModal';
import { getOperatingDateIST, LockedDateDisplay, RecordStatusBadge } from '../../utils/co2AnalysisHelper';

export const SA_TK401_LIMITS = {
  fnh3: {
    key: 'fnh3',
    paramName: 'FNH3',
    label: 'FNH₃',
    target: 3.97,
    tolerance: 0.10,
    min: 3.87,
    max: 4.07,
    unit: 'Kgm/m³',
    formattedRange: '3.87–4.07 Kgm/m³',
    formattedTarget: '3.97 Kgm/m³',
    formattedTolerance: '±0.10 Kgm/m³',
    placeholder: '3.97',
    hasLimit: true,
  },
  cnh3: {
    key: 'cnh3',
    paramName: 'CNH3',
    label: 'CNH₃',
    target: 1.92,
    tolerance: 0.10,
    min: 1.82,
    max: 2.02,
    unit: 'Kgm/m³',
    formattedRange: '1.82–2.02 Kgm/m³',
    formattedTarget: '1.92 Kgm/m³',
    formattedTolerance: '±0.10 Kgm/m³',
    placeholder: '1.92',
    hasLimit: true,
  },
  tcl: {
    key: 'tcl',
    paramName: 'TCL',
    label: 'TCl',
    target: 5.47,
    tolerance: 0.10,
    min: 5.37,
    max: 5.57,
    unit: 'Kgm/m³',
    formattedRange: '5.37–5.57 Kgm/m³',
    formattedTarget: '5.47 Kgm/m³',
    formattedTolerance: '±0.10 Kgm/m³',
    placeholder: '5.47',
    hasLimit: true,
  },
  pcl: {
    key: 'pcl',
    paramName: 'PCL',
    label: 'PCl',
    target: 3.55,
    tolerance: 0.10,
    min: 3.45,
    max: 3.65,
    unit: 'Kgm/m³',
    formattedRange: '3.45–3.65 Kgm/m³',
    formattedTarget: '3.55 Kgm/m³',
    formattedTolerance: '±0.10 Kgm/m³',
    placeholder: '3.55',
    hasLimit: true,
  },
  tcao: { key: 'tcao', paramName: 'TCAO', label: 'TCaO', unit: '', placeholder: '0.00', hasLimit: false },
  co2: { key: 'co2', paramName: 'CO2', label: 'CO₂', unit: 'Kgm/m³', placeholder: '0.00', hasLimit: false },
  komi: { key: 'komi', paramName: 'KOMI', label: 'KOMI', unit: 'g/L', placeholder: '0.00', hasLimit: false },
};

const PARAMETERS = [
  { key: 'fnh3', label: 'FNH₃', placeholder: '3.97', hasLimit: true, unit: 'Kgm/m³' },
  { key: 'cnh3', label: 'CNH₃', placeholder: '1.92', hasLimit: true, unit: 'Kgm/m³' },
  { key: 'tcl', label: 'TCl', placeholder: '5.47', hasLimit: true, unit: 'Kgm/m³' },
  { key: 'pcl', label: 'PCl', placeholder: '3.55', hasLimit: true, unit: 'Kgm/m³' },
  { key: 'tcao', label: 'TCaO', placeholder: '0.00', hasLimit: false, unit: '' },
  { key: 'co2', label: 'CO₂', placeholder: '0.00', hasLimit: false, unit: 'Kgm/m³' },
  { key: 'komi', label: 'KOMI', placeholder: '0.00', hasLimit: false, unit: 'g/L' },
  { key: 'notes', label: 'NOTES', placeholder: 'Reason / note...', hasLimit: false, isText: true },
];

// 2 entries per shift × 3 shifts = 6 sequential slots
const SLOTS = [
  { key: 's1_1', label: 'I SHIFT', entry: 'Entry 1', time: '07:00', rowStyle: 'bg-sky-50/40 border-l-4 border-l-blue-600' },
  { key: 's1_2', label: 'I SHIFT', entry: 'Entry 2', time: '11:00', rowStyle: 'bg-sky-50/20 border-l-4 border-l-blue-400' },
  { key: 's2_1', label: 'II SHIFT', entry: 'Entry 1', time: '15:00', rowStyle: 'bg-indigo-50/35 border-l-4 border-l-indigo-600' },
  { key: 's2_2', label: 'II SHIFT', entry: 'Entry 2', time: '19:00', rowStyle: 'bg-indigo-50/15 border-l-4 border-l-indigo-400' },
  { key: 's3_1', label: 'III SHIFT', entry: 'Entry 1', time: '23:00', rowStyle: 'bg-purple-50/35 border-l-4 border-l-purple-600' },
  { key: 's3_2', label: 'III SHIFT', entry: 'Entry 2', time: '03:00', rowStyle: 'bg-purple-50/15 border-l-4 border-l-purple-400' },
];

const buildEmptyData = () =>
  Object.fromEntries(SLOTS.map((s) => [s.key, Object.fromEntries(PARAMETERS.map((p) => [p.key, '']))]));

const isValidDecimal = (val) => val === '' || /^-?\d*\.?\d*$/.test(val);

const formatDateDisplay = (isoDate) => {
  if (!isoDate) return '—';
  try {
    return new Date(isoDate + 'T00:00:00').toLocaleDateString('en-IN', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  } catch {
    return isoDate;
  }
};

const TK401SAAnalysisPage = ({ plantId = 'sa' }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isViewOnly = user?.role === 'user';
  const basePath = isViewOnly ? '/portal' : '/admin/tfl';

  const [date] = useState(() => getOperatingDateIST());
  const [data, setData] = useState(buildEmptyData);
  const [originalData, setOriginalData] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [savePhase, setSavePhase] = useState('idle');
  const [lockedSlots, setLockedSlots] = useState({});
  const [editedFields, setEditedFields] = useState({});
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmData, setConfirmData] = useState(null);

  const isSlotDisabled = useCallback(
    (idx) => {
      if (isViewOnly) return true;
      const key = SLOTS[idx].key;
      if (idx > 0 && !lockedSlots[`${SLOTS[idx - 1].key}Saved`]) return true;
      if (lockedSlots[key] || lockedSlots[`${key}Locked`]) return true;
      if (idx === SLOTS.length - 1 && lockedSlots[`${key}Saved`] && (lockedSlots[`${key}Edits`] || 0) >= 1) {
        return true;
      }
      return false;
    },
    [isViewOnly, lockedSlots]
  );

  const getSlotStatus = useCallback(
    (idx) => {
      const key = SLOTS[idx].key;
      const isLast = idx === SLOTS.length - 1;
      if (
        lockedSlots[key] ||
        lockedSlots[`${key}Locked`] ||
        (isLast && lockedSlots[`${key}Saved`] && (lockedSlots[`${key}Edits`] || 0) >= 1)
      ) {
        return 'LOCKED';
      }
      if (lockedSlots[`${key}Saved`]) return 'EDITABLE';
      if (idx === 0) return 'OPEN';
      if (lockedSlots[`${SLOTS[idx - 1].key}Saved`]) return 'OPEN';
      return 'WAITING';
    },
    [lockedSlots]
  );

  const populateFromRecord = (record) => {
    const fetched = record?.shifts || record?.data?.shifts || {};
    const populated = buildEmptyData();
    SLOTS.forEach((s) => {
      if (fetched[s.key]) {
        PARAMETERS.forEach((p) => {
          const v = fetched[s.key][p.key];
          populated[s.key][p.key] = v !== undefined && v !== null ? String(v) : '';
        });
      }
    });
    return populated;
  };

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const res = await api.get(`/api/sa-tk-401-analysis?date=${date}`);
        if (!active) return;
        const payload = res?.data?.data;
        const record = Array.isArray(payload) ? payload[0] : payload;
        if (record) {
          const populated = populateFromRecord(record);
          setData(populated);
          setOriginalData(JSON.parse(JSON.stringify(populated)));
          setLockedSlots(record.lockedSlots || record.data?.lockedSlots || {});
          setEditedFields(record.editedFields || record.data?.editedFields || {});
        } else {
          setData(buildEmptyData());
          setOriginalData(null);
          setLockedSlots({});
          setEditedFields({});
        }
      } catch (err) {
        if (!active) return;
        console.warn('Could not fetch SA TK 401 data', err);
        setData(buildEmptyData());
        setOriginalData(null);
        setLockedSlots({});
        setEditedFields({});
      }
    };
    fetchData();
    return () => {
      active = false;
    };
  }, [date]);

  const handleCellChange = useCallback(
    (slotIdx, paramKey, val) => {
      if (paramKey !== 'notes' && !isValidDecimal(val)) return;
      if (isSlotDisabled(slotIdx)) return;
      const slotKey = SLOTS[slotIdx].key;

      setData((prev) => ({
        ...prev,
        [slotKey]: { ...(prev[slotKey] || {}), [paramKey]: val },
      }));
      setErrors((prev) => {
        const next = { ...prev };
        delete next[`${slotKey}_${paramKey}`];
        return next;
      });
      setSaveSuccess(false);
      setSavePhase('idle');
    },
    [isSlotDisabled]
  );

  const isSlotDiff = (oldSlot, newSlot) =>
    PARAMETERS.some((p) => {
      const ov = oldSlot?.[p.key] ?? '';
      const nv = newSlot?.[p.key] ?? '';
      if (p.isText) return String(ov).trim() !== String(nv).trim();
      if (ov === '' && nv === '') return false;
      if (ov === '' || nv === '') return true;
      return Number(ov) !== Number(nv);
    });

  const handleSaveClick = () => {
    if (isViewOnly) return;
    const newErrors = {};
    let valid = true;
    SLOTS.forEach((s) => {
      PARAMETERS.forEach((p) => {
        if (p.isText) return;
        const v = data[s.key]?.[p.key];
        if (v !== '' && v !== null && v !== undefined && isNaN(Number(v))) {
          newErrors[`${s.key}_${p.key}`] = 'Invalid';
          valid = false;
        }
      });
    });
    setErrors(newErrors);
    if (!valid) {
      showToast?.('Please enter valid numbers before saving.', 'error');
      return;
    }

    const changedSlots = [];
    SLOTS.forEach((s, idx) => {
      if (isSlotDisabled(idx)) return;
      const cur = data[s.key] || {};
      const old = originalData ? originalData[s.key] : null;
      const hasVal = PARAMETERS.some((p) => String(cur[p.key] || '').trim() !== '');
      if (hasVal && isSlotDiff(old, cur)) {
        changedSlots.push({ ...s, idx });
      }
    });

    if (changedSlots.length === 0) {
      showToast?.('No new or modified entry found to save.', 'info');
      return;
    }
    if (changedSlots.length > 1) {
      showToast?.('Please save one entry at a time.', 'warning');
      return;
    }

    const target = changedSlots[0];
    const isFinalEdit = target.idx === SLOTS.length - 1 && Boolean(lockedSlots[`${target.key}Saved`]);
    setConfirmData({ slot: target, isFinalEdit });
    setShowConfirmModal(true);
  };

  const handleConfirmSave = async () => {
    if (saving || !confirmData?.slot) return;
    setSaving(true);
    setSavePhase('saving');
    setSaveSuccess(false);
    setShowConfirmModal(false);

    const target = confirmData.slot;
    const rawSlot = data[target.key] || {};
    const cleanSlot = Object.fromEntries(
      PARAMETERS.map((p) => {
        const v = rawSlot[p.key];
        if (p.isText) return [p.key, String(v || '').trim()];
        return [p.key, v !== '' && v !== null && v !== undefined ? parseFloat(v) : null];
      })
    );

    try {
      const res = await api.post('/api/sa-tk-401-analysis', {
        date,
        plant: 'SA',
        unit: 'TK 401',
        analysisType: 'TK 401 Analysis',
        frequency: 'Twice in a Shift',
        slotKey: target.key,
        shifts: { [target.key]: cleanSlot },
        submittedBy: user?.name || 'Plant Operator',
      });

      if (res?.data?.noChange) {
        setSavePhase('idle');
        showToast?.('No changes detected.', 'info');
        return;
      }
      if (!res?.data?.success) {
        setSavePhase('save_failed');
        showToast?.(res?.data?.message || 'Save failed.', 'error');
        return;
      }

      const savedDoc = res.data.data;
      const synced = populateFromRecord(savedDoc);
      setData(synced);
      setOriginalData(JSON.parse(JSON.stringify(synced)));
      if (savedDoc?.lockedSlots) setLockedSlots(savedDoc.lockedSlots);
      if (savedDoc?.editedFields) setEditedFields(savedDoc.editedFields);

      setSaveSuccess(true);
      setSavePhase('completed');
      showToast?.(`Saved ${target.label} — ${target.entry} ✓`, 'success');
    } catch (err) {
      setSavePhase('save_failed');
      showToast?.('Save Error: ' + (err?.response?.data?.message || err.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn font-sans">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs px-5 py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              onClick={() => navigate(`${basePath}/plants/${plantId}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs transition shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                <span>SA Plant</span>
                <ChevronRight className="w-3 h-3" />
                <span className="text-indigo-600 font-bold">TK 401</span>
                <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Twice in a Shift (2 Entries / Shift)
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                TK 401 ANALYSIS
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <LockedDateDisplay date={date} id="tk401-date-display" badgeText="Operating Day" />
            {!isViewOnly ? (
              <StatusSaveButton
                id="btn-tk401-save"
                saving={saving}
                savePhase={savePhase}
                saveSuccess={saveSuccess}
                onClick={handleSaveClick}
                alwaysShowSaveText={true}
                defaultLabel="Save"
              />
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Read-Only View</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <SaveStatusBanner
        id="tk401-status-banner"
        saveSuccess={saveSuccess}
        savePhase={savePhase}
        date={date}
        analysisName="TK 401 Analysis"
        onDismiss={() => {
          setSaveSuccess(false);
          setSavePhase('idle');
        }}
        saving={saving}
      />

      {/* Table Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-indigo-600" />
            <h2 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
              TK 401 Shift Measurements
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-indigo-700">
            ● Twice in a Shift (6 Entries Total) • Units: Kgm/m³ & g/L
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider font-extrabold">
                <th className="py-3 px-4 border-r border-slate-700 min-w-[165px]">
                  Shift / Entry
                </th>
                {PARAMETERS.map((param) => {
                  const limit = !param.isText && param.hasLimit
                    ? getCellLimit('sa', 'tk401', 's1', param.key) || SA_TK401_LIMITS[param.key]
                    : null;
                  return (
                    <th key={param.key} className="py-3 px-3 text-center border-r border-slate-700 last:border-r-0 min-w-[130px]">
                      <div className="text-xs font-extrabold">{param.label}</div>
                      <div className="text-[10px] text-slate-300 font-medium normal-case tracking-normal">
                        {param.isText ? 'Reason / Note' : param.unit ? param.unit : '—'}
                      </div>
                      {limit && (
                        <div className="mt-1 inline-block text-[9px] bg-slate-800 text-indigo-200 px-1.5 py-0.5 rounded border border-slate-700 font-semibold whitespace-nowrap">
                          {limit.formattedRange}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs">
              {SLOTS.map((slot, idx) => {
                const disabled = isSlotDisabled(idx);
                return (
                  <tr key={slot.key} className={`${slot.rowStyle} hover:bg-slate-50/80 transition-colors`}>
                    <td className="py-3 px-4 border-r border-slate-200/70 align-middle">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-slate-900 text-xs">{slot.label}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                            {slot.entry}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-slate-500">{slot.time}</span>
                          <RecordStatusBadge status={getSlotStatus(idx)} />
                        </div>
                      </div>
                    </td>

                    {PARAMETERS.map((param) => {
                      const fieldKey = `${slot.key}_${param.key}`;
                      const cellVal = data[slot.key]?.[param.key] ?? '';
                      const isTextField = Boolean(param.isText);
                      const hasValue = cellVal !== '' && cellVal !== null && cellVal !== undefined;
                      const limit = !isTextField && param.hasLimit
                        ? getCellLimit('sa', 'tk401', 's1', param.key) || SA_TK401_LIMITS[param.key]
                        : null;
                      const validation = isTextField ? { isOutOfLimit: false, isNormal: false } : validateCellValue(cellVal, limit);
                      const isOutOfLimit = validation.isOutOfLimit;
                      const isNormal = validation.isNormal;
                      const isEdited = !isTextField && Boolean(editedFields[fieldKey]);

                      return (
                        <td key={param.key} className="py-2.5 px-2.5 border-r border-slate-100 last:border-r-0 text-center align-top">
                          <div className="flex flex-col items-center">
                            <div className={`relative w-full ${isTextField ? 'max-w-[170px]' : 'max-w-[115px]'}`}>
                              <input
                                id={`tk401-input-${slot.key}-${param.key}`}
                                type="text"
                                inputMode={isTextField ? 'text' : 'decimal'}
                                disabled={disabled}
                                value={cellVal}
                                onChange={(e) => handleCellChange(idx, param.key, e.target.value)}
                                placeholder={disabled ? '—' : param.placeholder}
                                className={`w-full text-center ${isTextField ? 'text-xs' : 'font-mono text-xs'} font-bold py-1.5 px-2 rounded-lg border transition focus:outline-none ${
                                  disabled
                                    ? isOutOfLimit
                                      ? 'bg-rose-50 text-rose-900 border-rose-300 cursor-not-allowed'
                                      : 'bg-slate-50 text-slate-500 border-slate-200 cursor-not-allowed'
                                    : isOutOfLimit
                                    ? 'border-2 border-rose-500 bg-rose-50 text-rose-950 font-black'
                                    : errors[fieldKey]
                                    ? 'border-red-500 bg-red-50 text-red-900'
                                    : hasValue && isNormal && limit
                                    ? 'border-2 border-emerald-500 bg-emerald-50/50 text-emerald-950'
                                    : hasValue
                                    ? 'border-2 border-blue-500 bg-blue-50/50 text-blue-900'
                                    : 'border-slate-300 bg-white text-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100'
                                }`}
                              />
                              {isOutOfLimit && (
                                <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full w-3.5 h-3.5 flex items-center justify-center pointer-events-none">
                                  <AlertCircle className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            {isEdited && (
                              <span className="mt-1 px-1 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[8px] font-extrabold uppercase">
                                EDITED
                              </span>
                            )}
                            {hasValue && !isTextField && limit && (
                              <span className={`mt-0.5 text-[9px] font-bold ${isOutOfLimit ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {isOutOfLimit ? 'OUT OF LIMIT' : 'NORMAL'}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>TK 401 Analysis: <strong>Twice in a Shift</strong> (2 entries × 3 shifts = 6 entries) • Parameters: FNH₃, CNH₃, TCl, PCl, TCaO, CO₂ (Kgm/m³), KOMI (g/L)</span>
          <span>Saving the next entry locks the previous one.</span>
        </div>
      </div>

      <ConfirmSaveModal
        isOpen={Boolean(showConfirmModal && confirmData)}
        onCancel={() => setShowConfirmModal(false)}
        onConfirm={handleConfirmSave}
        saving={saving}
        title={`Confirm Save — ${confirmData?.slot?.label || ''} (${confirmData?.slot?.entry || ''})`}
        subtitle={`TK 401 Analysis for ${formatDateDisplay(date)}`}
        prompt={`Save measurements for ${confirmData?.slot?.label} — ${confirmData?.slot?.entry} (${confirmData?.slot?.time})?`}
        isFinalEdit={confirmData?.isFinalEdit}
        warningNotice={
          confirmData?.isFinalEdit
            ? 'Final Edit: After this save, all 6 entries for today will be permanently locked.'
            : null
        }
        sectionTitle="Values to be saved:"
        items={PARAMETERS.map((p) => ({
          label: p.unit ? `${p.label} (${p.unit})` : p.label,
          value: confirmData?.slot ? data[confirmData.slot.key]?.[p.key] || '—' : '—',
        }))}
      />
    </div>
  );
};

export default TK401SAAnalysisPage;
