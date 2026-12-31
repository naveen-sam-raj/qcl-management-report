import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';
import api from '../../services/api';
import {
  ArrowLeft,
  ChevronRight,
  Factory,
  PackageCheck,
  Clock,
  Layers,
  Lock,
} from 'lucide-react';
import { StatusSaveButton, SaveStatusBanner } from '../../components/common/AnalysisStatusBanner';
import ConfirmSaveModal from '../../components/common/ConfirmSaveModal';
import { getOperatingDateIST, LockedDateDisplay, RecordStatusBadge } from '../../utils/co2AnalysisHelper';

// ─── ACL 300# Parameters & 2-Hourly Shift Slots ──────────────────────────────

const ACL300_COMPONENTS = [
  { key: 'p18', label: '+18 %', subLabel: '+18 Mesh Particle Spec', unit: '%', placeholder: '00.5' },
  { key: 'p44', label: '+44 %', subLabel: '+44 Mesh Particle Spec', unit: '%', placeholder: '71.8' },
  { key: 'nacl', label: 'NaCl %', subLabel: 'Sodium Chloride Content', unit: '%', placeholder: '0.72' },
  { key: 'notes', label: 'NOTES', subLabel: 'Reason / Note', unit: '', placeholder: 'Reason / note...', isText: true },
];

const SLOTS = [
  // Shift 1 (06:00 – 14:00)
  { key: 's1_06', shift: 'SHIFT 1', shiftFilter: 'Shift 1', time: '06:00', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  { key: 's1_08', shift: 'SHIFT 1', shiftFilter: 'Shift 1', time: '08:00', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  { key: 's1_10', shift: 'SHIFT 1', shiftFilter: 'Shift 1', time: '10:00', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  { key: 's1_12', shift: 'SHIFT 1', shiftFilter: 'Shift 1', time: '12:00', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  // Shift 2 (14:00 – 22:00)
  { key: 's2_14', shift: 'SHIFT 2', shiftFilter: 'Shift 2', time: '14:00', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { key: 's2_16', shift: 'SHIFT 2', shiftFilter: 'Shift 2', time: '16:00', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { key: 's2_18', shift: 'SHIFT 2', shiftFilter: 'Shift 2', time: '18:00', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { key: 's2_20', shift: 'SHIFT 2', shiftFilter: 'Shift 2', time: '20:00', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  // Shift 3 (22:00 – 06:00)
  { key: 's3_22', shift: 'SHIFT 3', shiftFilter: 'Shift 3', time: '22:00', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  { key: 's3_00', shift: 'SHIFT 3', shiftFilter: 'Shift 3', time: '00:00', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  { key: 's3_02', shift: 'SHIFT 3', shiftFilter: 'Shift 3', time: '02:00', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  { key: 's3_04', shift: 'SHIFT 3', shiftFilter: 'Shift 3', time: '04:00', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
];

const SHIFT_TABS = ['All', 'Shift 1', 'Shift 2', 'Shift 3'];

const buildEmptySlotsData = () =>
  Object.fromEntries(SLOTS.map((s) => [s.key, { p18: '', p44: '', nacl: '', notes: '' }]));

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

const ACL300AnalysisPage = ({ plantId = 'acl' }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isViewOnly = user?.role === 'user';
  const basePath = isViewOnly ? '/portal' : '/admin/tfl';

  const [date] = useState(() => getOperatingDateIST());
  const [activeTab, setActiveTab] = useState('All');
  const [slotsData, setSlotsData] = useState(buildEmptySlotsData);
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
      if (idx === 0) return 'NEW';
      if (lockedSlots[`${SLOTS[idx - 1].key}Saved`]) return 'OPEN';
      return 'WAITING';
    },
    [lockedSlots]
  );

  const populateFromRecord = (record) => {
    const fetched = record?.shifts || record?.data?.shifts || {};
    const populated = buildEmptySlotsData();
    SLOTS.forEach((s) => {
      if (fetched[s.key]) {
        ACL300_COMPONENTS.forEach((comp) => {
          const v = fetched[s.key][comp.key];
          populated[s.key][comp.key] = v !== undefined && v !== null ? String(v) : '';
        });
      }
    });
    return populated;
  };

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const res = await api.get(`/api/acl-300-analysis?date=${date}`);
        if (!active) return;
        const payload = res?.data?.data;
        const record = Array.isArray(payload) ? payload[0] : payload;
        if (record) {
          const populated = populateFromRecord(record);
          setSlotsData(populated);
          setOriginalData(JSON.parse(JSON.stringify(populated)));
          setLockedSlots(record.lockedSlots || record.data?.lockedSlots || {});
          setEditedFields(record.editedFields || record.data?.editedFields || {});
        } else {
          setSlotsData(buildEmptySlotsData());
          setOriginalData(null);
          setLockedSlots({});
          setEditedFields({});
        }
      } catch (err) {
        if (!active) return;
        console.warn('Could not fetch ACL 300# data', err);
        setSlotsData(buildEmptySlotsData());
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

  const handleInputChange = useCallback(
    (slotIdx, paramKey, val) => {
      if (paramKey !== 'notes' && !isValidDecimal(val)) return;
      if (isSlotDisabled(slotIdx)) return;
      const slotKey = SLOTS[slotIdx].key;

      setSlotsData((prev) => ({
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
    ACL300_COMPONENTS.some((comp) => {
      const ov = oldSlot?.[comp.key] ?? '';
      const nv = newSlot?.[comp.key] ?? '';
      if (comp.isText) return String(ov).trim() !== String(nv).trim();
      if (ov === '' && nv === '') return false;
      if (ov === '' || nv === '') return true;
      return Number(ov) !== Number(nv);
    });

  const handleSaveClick = () => {
    if (isViewOnly) return;

    const newErrors = {};
    let valid = true;
    SLOTS.forEach((s) => {
      ACL300_COMPONENTS.forEach((c) => {
        if (c.isText) return;
        const v = slotsData[s.key]?.[c.key];
        if (v !== '' && v !== null && v !== undefined && isNaN(Number(v))) {
          newErrors[`${s.key}_${c.key}`] = 'Invalid';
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
      const cur = slotsData[s.key] || {};
      const old = originalData ? originalData[s.key] : null;
      const hasVal = ACL300_COMPONENTS.some((c) => String(cur[c.key] || '').trim() !== '');
      if (hasVal && isSlotDiff(old, cur)) {
        changedSlots.push({ ...s, idx });
      }
    });

    if (changedSlots.length === 0) {
      showToast?.('No new or modified 2-hourly slot found to save.', 'info');
      return;
    }
    if (changedSlots.length > 1) {
      showToast?.('Please save one 2-hourly slot at a time.', 'warning');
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
    const rawSlot = slotsData[target.key] || {};
    const cleanSlot = {
      p18: rawSlot.p18 !== '' ? parseFloat(rawSlot.p18) : null,
      p44: rawSlot.p44 !== '' ? parseFloat(rawSlot.p44) : null,
      nacl: rawSlot.nacl !== '' ? parseFloat(rawSlot.nacl) : null,
      notes: String(rawSlot.notes || '').trim(),
    };

    try {
      const response = await api.post('/api/acl-300-analysis', {
        date,
        plant: plantId ? plantId.toUpperCase() : 'ACL',
        analysisType: 'ACL 300# Analysis',
        unit: 'ACL 300#',
        frequency: 'Once in 2 Hrs',
        slotKey: target.key,
        shifts: { [target.key]: cleanSlot },
        submittedBy: user?.name || 'Plant Operator',
      });

      if (response?.data?.noChange) {
        setSavePhase('idle');
        showToast?.('No changes detected.', 'info');
        return;
      }

      if (!response?.data?.success) {
        setSavePhase('save_failed');
        showToast?.(response?.data?.message || 'Save failed.', 'error');
        return;
      }

      const savedDoc = response.data.data;
      const synced = populateFromRecord(savedDoc);
      setSlotsData(synced);
      setOriginalData(JSON.parse(JSON.stringify(synced)));
      if (savedDoc?.lockedSlots) setLockedSlots(savedDoc.lockedSlots);
      if (savedDoc?.editedFields) setEditedFields(savedDoc.editedFields);

      setSaveSuccess(true);
      setSavePhase('completed');
      showToast?.(`Saved ${target.shift} (${target.time}) ✓`, 'success');
    } catch (err) {
      setSavePhase('save_failed');
      showToast?.('Save Error: ' + (err?.response?.data?.message || err.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const visibleSlots = SLOTS.map((s, idx) => ({ ...s, idx })).filter(
    (s) => activeTab === 'All' || s.shiftFilter === activeTab
  );

  return (
    <div className="space-y-3 sm:space-y-3.5 animate-fadeIn font-sans">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-2.5 sm:px-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(`${basePath}/plants/${plantId}`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition border border-slate-200 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <Factory className="w-3 h-3" />
                <span>ACL Plant</span>
                <ChevronRight className="w-2.5 h-2.5" />
                <PackageCheck className="w-3 h-3 text-blue-500" />
                <span className="text-blue-600 font-semibold">ACL 300#</span>
              </div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight">
                  ACL 300# Analysis
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  Once in 2 Hrs
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <LockedDateDisplay date={date} id="acl300-date-display" badgeText="Operating Day" />
            {!isViewOnly ? (
              <StatusSaveButton
                id="btn-acl300-save"
                saving={saving}
                savePhase={savePhase}
                saveSuccess={saveSuccess}
                onClick={handleSaveClick}
                alwaysShowSaveText={true}
                defaultLabel="Save"
                title="Save active 2-hourly slot"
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
        id="acl300-status-banner"
        saveSuccess={saveSuccess}
        savePhase={savePhase}
        date={date}
        analysisName="ACL 300# Analysis"
        onDismiss={() => {
          setSaveSuccess(false);
          setSavePhase('idle');
        }}
        saving={saving}
      />

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-4 py-2 sm:px-5 sm:py-2.5 border-b border-slate-100 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1 bg-blue-600/30 rounded-md border border-blue-400/30">
              <Layers className="w-3.5 h-3.5 text-blue-300" />
            </div>
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-100">
                ACL 300# — 2-HOURLY SHIFT ANALYSIS
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-300">
                4 slots per shift (Once in 2 Hrs) • +18 %, +44 %, NaCl % & Notes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-800/70 p-0.5 rounded-lg border border-slate-700">
            {SHIFT_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  activeTab === tab
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200">
                <th className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-slate-600 w-52">
                  Time / Shift
                </th>
                <th className="py-2.5 px-3 text-center text-xs font-extrabold uppercase tracking-wider text-slate-600 w-28">
                  Status
                </th>
                {ACL300_COMPONENTS.map((comp) => (
                  <th key={comp.key} className={`py-2 px-3 text-center ${comp.isText ? 'min-w-[180px]' : ''}`}>
                    <div className="text-xs sm:text-sm font-extrabold text-slate-900 font-mono tracking-tight">
                      {comp.label}
                    </div>
                    <div className="text-[10px] text-slate-400 font-normal">
                      ({comp.subLabel})
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {visibleSlots.map((slot) => {
                const disabled = isSlotDisabled(slot.idx);
                return (
                  <tr
                    key={slot.key}
                    className={`transition-colors ${disabled ? 'bg-slate-50/50' : 'hover:bg-blue-50/30'}`}
                  >
                    <td className="py-2.5 px-4 align-middle">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-800">
                          <Clock className="w-3 h-3 text-slate-500" />
                          {slot.time}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${slot.badge}`}>
                          {slot.shift}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-center align-middle">
                      <RecordStatusBadge status={getSlotStatus(slot.idx)} />
                    </td>

                    {ACL300_COMPONENTS.map((comp) => {
                      const fieldKey = `${slot.key}_${comp.key}`;
                      const isTextField = Boolean(comp.isText);
                      const isEdited = !isTextField && Boolean(editedFields[fieldKey]);
                      const val = slotsData[slot.key]?.[comp.key] ?? '';

                      return (
                        <td key={comp.key} className="py-2 px-3 text-center align-middle">
                          <div className="relative inline-block">
                            <input
                              id={`acl300-${slot.key}-${comp.key}`}
                              type="text"
                              inputMode={isTextField ? 'text' : 'decimal'}
                              value={val}
                              placeholder={disabled ? '—' : comp.placeholder}
                              disabled={disabled}
                              onChange={(e) => handleInputChange(slot.idx, comp.key, e.target.value)}
                              className={`${isTextField ? 'w-44 text-xs' : 'w-28 text-xs sm:text-sm font-mono'} px-2.5 py-1.5 font-bold text-center rounded-lg transition-all focus:outline-none shadow-2xs ${
                                disabled
                                  ? 'border border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed opacity-85'
                                  : !isTextField && errors[fieldKey]
                                  ? 'border-2 border-red-500 bg-red-50 text-red-900'
                                  : val !== ''
                                  ? 'border-2 border-blue-500 bg-blue-50/50 text-blue-900'
                                  : 'border-2 border-slate-200 bg-white hover:border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-slate-900'
                              }`}
                            />
                            {isEdited && (
                              <span className="absolute -top-1.5 -right-2 px-1 rounded bg-amber-100 border border-amber-300 text-amber-800 text-[8px] font-black uppercase">
                                EDITED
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

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Sequential 2-hourly entry (4 slots per shift × 3 shifts = 12 slots). Saving the next slot locks the previous one.</span>
          <span className="font-semibold text-slate-700">TFL ACL Plant Standard</span>
        </div>
      </div>

      <ConfirmSaveModal
        isOpen={Boolean(showConfirmModal && confirmData)}
        onCancel={() => setShowConfirmModal(false)}
        onConfirm={handleConfirmSave}
        saving={saving}
        title={`Confirm Save — ${confirmData?.slot?.shift || ''} (${confirmData?.slot?.time || ''})`}
        subtitle={`ACL 300# Analysis for ${formatDateDisplay(date)}`}
        prompt={
          <>
            Save measurement data for{' '}
            <strong className="text-slate-900">
              {confirmData?.slot?.shift} • {confirmData?.slot?.time}
            </strong>{' '}
            on <strong className="text-slate-900">{formatDateDisplay(date)}</strong>?
          </>
        }
        isFinalEdit={confirmData?.isFinalEdit}
        warningNotice={
          confirmData?.isFinalEdit
            ? 'Final Edit: After this save, all 12 slots for today will be permanently locked.'
            : null
        }
        sectionTitle="Values to be saved:"
        items={ACL300_COMPONENTS.map((comp) => ({
          label: comp.label,
          value: confirmData?.slot ? slotsData[confirmData.slot.key]?.[comp.key] || '—' : '—',
        }))}
      />
    </div>
  );
};

export default ACL300AnalysisPage;
