import React, { useState, useEffect, useCallback } from 'react';
import { useMatch } from 'react-router-dom';
import { Plus, Trash2, Save, CheckCircle2, Clock } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const getTodayIST = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const getShiftFromTime = (timeStr) => {
  if (!timeStr || !timeStr.includes(':')) return 'CUSTOM';
  const hour = parseInt(timeStr.split(':')[0], 10);
  if (Number.isNaN(hour)) return 'CUSTOM';
  if (hour >= 6 && hour < 14) return 'SHIFT 1';
  if (hour >= 14 && hour < 22) return 'SHIFT 2';
  return 'SHIFT 3';
};

const IGNORED_HEADER_LABELS = new Set([
  '#',
  'TIME',
  'SAMPLING TIME',
  'SHIFT',
  'SHIFT & STATUS',
  'STATUS',
  'ACTION',
  'ACTIONS',
  'NOTES',
  'NOTES (REASON / NOTE)',
  'PARAMETER / TANK',
  'SAMPLE / STREAM',
  'TIME / SHIFT',
  'DATE',
  'EDIT',
]);

/**
 * Reads parameter column labels directly from the active analysis table above
 * so every "+ Add Custom Slot" row matches the page's exact parameters.
 */
const detectPageParameters = () => {
  try {
    const mainTables = Array.from(document.querySelectorAll('main table'));
    const candidate = mainTables.find((t) => !t.dataset.extraSamplesTable);
    if (!candidate) return [];

    const headers = Array.from(candidate.querySelectorAll('thead tr:first-child th'));
    const found = [];

    for (const th of headers) {
      const firstLineEl = th.querySelector('div:first-child, span:first-child');
      const raw = (firstLineEl ? firstLineEl.textContent : th.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      const upper = raw.toUpperCase();
      if (!raw || upper.length > 24) continue;
      if (IGNORED_HEADER_LABELS.has(upper)) continue;
      if (upper.includes('SHIFT &') || upper.includes('REASON /')) continue;
      if (!found.includes(raw)) {
        found.push(raw);
      }
    }
    return found.slice(0, 12);
  } catch {
    return [];
  }
};

const ExtraSamplesPanel = () => {
  const { user } = useAuth();
  const adminMatch = useMatch('/admin/:companyCode/plants/:plantId/options/:optionName');
  const portalMatch = useMatch('/portal/plants/:plantId/options/:optionName');
  const match = adminMatch || portalMatch;

  const plantId = match?.params?.plantId ? decodeURIComponent(match.params.plantId) : null;
  const rawOption = match?.params?.optionName ? decodeURIComponent(match.params.optionName) : null;
  const analysisType = rawOption ? rawOption.trim() : null;
  const isAdmin = user?.role === 'company_admin' || user?.role === 'super_admin';

  const [selectedDate] = useState(getTodayIST);
  const [customTime, setCustomTime] = useState('');
  const [detectedParams, setDetectedParams] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingRowId, setSavingRowId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const normalizeDbRow = (s) => ({
    localId: s._id,
    _id: s._id,
    isNew: false,
    isDirty: false,
    sampleLabel: s.sampleLabel || getShiftFromTime(s.time),
    time: s.time || '',
    notes: s.notes || '',
    parameters: Array.isArray(s.parameters)
      ? s.parameters.map((p) => ({ name: p.name || '', value: p.value ?? '', unit: p.unit || '' }))
      : [],
  });

  const fetchSamples = useCallback(async () => {
    if (!plantId || !analysisType || !selectedDate) return;
    setLoading(true);
    try {
      const res = await api.get('/extra-samples', {
        params: { plantId, analysisType, date: selectedDate },
      });
      const list = Array.isArray(res?.data?.data) ? res.data.data : [];
      setRows(list.map(normalizeDbRow));
    } catch (err) {
      console.error('[ExtraSamplesPanel] Fetch error:', err);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [plantId, analysisType, selectedDate]);

  useEffect(() => {
    setFeedback(null);
    setCustomTime('');
    fetchSamples();
    // Detect page parameters after the analysis page renders
    const timer = setTimeout(() => {
      setDetectedParams(detectPageParameters());
    }, 350);
    return () => clearTimeout(timer);
  }, [fetchSamples, analysisType, plantId]);

  if (!match || !plantId || !analysisType) return null;

  // Hide global panel on pages that already have their own built-in "+ Add Custom Slot" bar
  const lowerAnalysis = analysisType.toLowerCase();
  if (lowerAnalysis === 'lsa bagging' || lowerAnalysis === 'lsa-bagging') {
    return null;
  }

  // All columns to show in the custom slots table
  const allParamNames = (() => {
    const names = [...detectedParams];
    rows.forEach((r) => {
      (r.parameters || []).forEach((p) => {
        if (p.name && !names.includes(p.name)) {
          names.push(p.name);
        }
      });
    });
    return names.length > 0 ? names : ['Value'];
  })();

  const handleAddCustomSlot = () => {
    setFeedback(null);
    const liveDetected = detectPageParameters();
    const paramNames = liveDetected.length > 0 ? liveDetected : allParamNames;
    if (liveDetected.length > 0) setDetectedParams(liveDetected);

    const timeVal = customTime.trim() || new Date().toTimeString().slice(0, 5);
    const shiftLabel = getShiftFromTime(timeVal);
    const newRow = {
      localId: `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      _id: null,
      isNew: true,
      isDirty: true,
      sampleLabel: shiftLabel,
      time: timeVal,
      notes: '',
      parameters: paramNames.map((name) => ({ name, value: '', unit: '' })),
    };

    setRows((prev) => [...prev, newRow]);
    setCustomTime('');
  };

  const getParamValue = (row, paramName) => {
    const found = (row.parameters || []).find((p) => p.name === paramName);
    return found ? found.value : '';
  };

  const updateRowField = (localId, field, value) => {
    setRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, [field]: value, isDirty: true } : r))
    );
    setFeedback(null);
  };

  const updateRowParam = (localId, paramName, value) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const exists = (r.parameters || []).some((p) => p.name === paramName);
        const nextParams = exists
          ? r.parameters.map((p) => (p.name === paramName ? { ...p, value } : p))
          : [...(r.parameters || []), { name: paramName, value, unit: '' }];
        return { ...r, parameters: nextParams, isDirty: true };
      })
    );
    setFeedback(null);
  };

  const handleSaveRow = async (row) => {
    const cleanedParams = (row.parameters || []).filter((p) => p.name && String(p.value ?? '').trim() !== '');
    if (cleanedParams.length === 0 && !String(row.notes || '').trim()) {
      setFeedback({ type: 'error', text: 'Please enter at least one value or reason/note before saving.' });
      return;
    }

    setSavingRowId(row.localId);
    setFeedback(null);
    try {
      const payload = {
        plantId,
        analysisType,
        date: selectedDate,
        sampleLabel: String(row.sampleLabel || '').trim() || getShiftFromTime(row.time),
        time: String(row.time || '').trim(),
        notes: String(row.notes || '').trim(),
        parameters: cleanedParams,
      };

      let saved;
      if (row._id) {
        const res = await api.put(`/extra-samples/${row._id}`, payload);
        saved = res?.data?.data;
      } else {
        const res = await api.post('/extra-samples', payload);
        saved = res?.data?.data;
      }

      if (saved) {
        setRows((prev) =>
          prev.map((r) => (r.localId === row.localId ? normalizeDbRow(saved) : r))
        );
      }
      setFeedback({ type: 'success', text: `Custom slot ${payload.time || ''} saved.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to save custom slot.',
      });
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDeleteRow = async (row) => {
    setFeedback(null);
    if (!row._id) {
      setRows((prev) => prev.filter((r) => r.localId !== row.localId));
      return;
    }
    try {
      await api.delete(`/extra-samples/${row._id}`);
      setRows((prev) => prev.filter((r) => r.localId !== row.localId));
      setFeedback({ type: 'success', text: 'Custom slot removed.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to delete custom slot.',
      });
    }
  };

  // Hide empty bar for read-only users when there are no custom slots saved
  if (!isAdmin && rows.length === 0) return null;

  return (
    <div className="mt-4 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Inline Custom Slots Table (only shown when at least 1 custom slot exists) */}
      {(loading || rows.length > 0) && (
        <div className="overflow-x-auto">
          <table data-extra-samples-table="true" className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px] font-extrabold tracking-wide">
                <th className="py-2.5 px-3 w-12 text-center">#</th>
                <th className="py-2.5 px-3 w-28">SAMPLING TIME</th>
                <th className="py-2.5 px-3 w-28">SHIFT / LABEL</th>
                {allParamNames.map((pName) => (
                  <th key={pName} className="py-2.5 px-2.5 text-center min-w-[110px]">
                    {pName}
                  </th>
                ))}
                <th className="py-2.5 px-2.5 text-center min-w-[160px]">NOTES</th>
                <th className="py-2.5 px-2.5 text-center w-24">STATUS</th>
                {isAdmin && <th className="py-2.5 px-2.5 text-center w-24">ACTION</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={allParamNames.length + 6} className="py-4 text-center text-slate-400">
                    Loading custom slots...
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={row.localId} className="hover:bg-blue-50/30 transition-colors">
                    <td className="py-2.5 px-3 text-center text-slate-400 font-semibold">
                      C{idx + 1}
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                        {isAdmin ? (
                          <input
                            type="time"
                            value={row.time}
                            onChange={(e) => updateRowField(row.localId, 'time', e.target.value)}
                            className="px-2 py-1 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
                          />
                        ) : (
                          <span className="px-2 py-0.5 font-mono font-bold bg-slate-100 rounded text-slate-700 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {row.time || '—'}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      {isAdmin ? (
                        <input
                          type="text"
                          value={row.sampleLabel}
                          onChange={(e) => updateRowField(row.localId, 'sampleLabel', e.target.value)}
                          placeholder="SHIFT / Label"
                          className="w-24 px-2 py-1 text-[11px] font-bold uppercase text-blue-700 bg-blue-50/70 border border-blue-200 rounded-md focus:outline-none focus:border-blue-500"
                        />
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                          {row.sampleLabel}
                        </span>
                      )}
                    </td>

                    {allParamNames.map((pName) => (
                      <td key={pName} className="py-2.5 px-2 text-center">
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={getParamValue(row, pName)}
                          onChange={(e) => updateRowParam(row.localId, pName, e.target.value)}
                          placeholder="—"
                          className={`w-full max-w-[115px] mx-auto px-2.5 py-1.5 text-center text-xs font-semibold rounded-md border focus:outline-none ${
                            !isAdmin
                              ? 'bg-slate-50 border-slate-200 text-slate-700 cursor-not-allowed'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                          }`}
                        />
                      </td>
                    ))}

                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={row.notes}
                        onChange={(e) => updateRowField(row.localId, 'notes', e.target.value)}
                        placeholder={isAdmin ? 'Reason / note...' : '—'}
                        className={`w-full min-w-[140px] px-2.5 py-1.5 text-center text-xs rounded-md border focus:outline-none ${
                          !isAdmin
                            ? 'bg-slate-50 border-slate-200 text-slate-600 cursor-not-allowed'
                            : 'bg-white border-slate-300 text-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                        }`}
                      />
                    </td>

                    <td className="py-2.5 px-2 text-center">
                      {row._id && !row.isDirty ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Saved
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                          Pending
                        </span>
                      )}
                    </td>

                    {isAdmin && (
                      <td className="py-2.5 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={savingRowId === row.localId}
                            onClick={() => handleSaveRow(row)}
                            title="Save custom slot"
                            className="p-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row)}
                            title="Delete custom slot"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-1.5 text-xs font-medium border-t ${
            feedback.type === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Compact Footer Bar matching LSA Bagging "+ Add Custom Slot" */}
      <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          Showing <span className="font-bold text-slate-800">{rows.length}</span> custom sampling {rows.length === 1 ? 'slot' : 'slots'} for <span className="font-semibold text-slate-700">{selectedDate}</span>.
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500 shadow-2xs"
              aria-label="Custom slot time"
            />
            <button
              type="button"
              onClick={handleAddCustomSlot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Slot
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ExtraSamplesPanel;
