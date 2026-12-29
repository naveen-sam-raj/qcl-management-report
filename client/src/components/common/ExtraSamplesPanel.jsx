import React, { useState, useEffect, useCallback } from 'react';
import { useMatch } from 'react-router-dom';
import { Plus, Trash2, Pencil, X, Save, FlaskConical, Calendar, Clock } from 'lucide-react';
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

const EMPTY_FORM = () => ({
  id: null,
  sampleLabel: '',
  time: '',
  notes: '',
  parameters: [{ name: '', value: '', unit: '' }],
});

const ExtraSamplesPanel = () => {
  const { user } = useAuth();
  const adminMatch = useMatch('/admin/:companyCode/plants/:plantId/options/:optionName');
  const portalMatch = useMatch('/portal/plants/:plantId/options/:optionName');
  const match = adminMatch || portalMatch;

  const plantId = match?.params?.plantId ? decodeURIComponent(match.params.plantId) : null;
  const rawOption = match?.params?.optionName ? decodeURIComponent(match.params.optionName) : null;
  const analysisType = rawOption ? rawOption.trim() : null;
  const isAdmin = user?.role === 'company_admin' || user?.role === 'super_admin';

  const [selectedDate, setSelectedDate] = useState(getTodayIST);
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [feedback, setFeedback] = useState(null);

  const fetchSamples = useCallback(async () => {
    if (!plantId || !analysisType || !selectedDate) return;
    setLoading(true);
    try {
      const res = await api.get('/extra-samples', {
        params: { plantId, analysisType, date: selectedDate },
      });
      setSamples(Array.isArray(res?.data?.data) ? res.data.data : []);
    } catch (err) {
      console.error('[ExtraSamplesPanel] Fetch error:', err);
      setSamples([]);
    } finally {
      setLoading(false);
    }
  }, [plantId, analysisType, selectedDate]);

  useEffect(() => {
    setShowForm(false);
    setForm(EMPTY_FORM());
    setFeedback(null);
    fetchSamples();
  }, [fetchSamples]);

  if (!match || !plantId || !analysisType) return null;

  const openAddForm = () => {
    setForm(EMPTY_FORM());
    setFeedback(null);
    setShowForm(true);
  };

  const openEditForm = (sample) => {
    setForm({
      id: sample._id,
      sampleLabel: sample.sampleLabel || '',
      time: sample.time || '',
      notes: sample.notes || '',
      parameters:
        Array.isArray(sample.parameters) && sample.parameters.length > 0
          ? sample.parameters.map((p) => ({
              name: p.name || '',
              value: p.value ?? '',
              unit: p.unit || '',
            }))
          : [{ name: '', value: '', unit: '' }],
    });
    setFeedback(null);
    setShowForm(true);
  };

  const updateParamRow = (idx, field, val) => {
    setForm((prev) => ({
      ...prev,
      parameters: prev.parameters.map((p, i) => (i === idx ? { ...p, [field]: val } : p)),
    }));
  };

  const addParamRow = () => {
    setForm((prev) => ({
      ...prev,
      parameters: [...prev.parameters, { name: '', value: '', unit: '' }],
    }));
  };

  const removeParamRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      parameters: prev.parameters.length > 1 ? prev.parameters.filter((_, i) => i !== idx) : [{ name: '', value: '', unit: '' }],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFeedback(null);

    if (!form.sampleLabel.trim()) {
      setFeedback({ type: 'error', text: 'Sample Name / Label is required.' });
      return;
    }

    const cleanedParams = form.parameters
      .map((p) => ({ name: p.name.trim(), value: String(p.value ?? '').trim(), unit: p.unit.trim() }))
      .filter((p) => p.name !== '');

    const hasVal = cleanedParams.some((p) => p.value !== '');
    if (!hasVal && !form.notes.trim()) {
      setFeedback({ type: 'error', text: 'Please enter at least one parameter value or a note/reason.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        plantId,
        analysisType,
        date: selectedDate,
        sampleLabel: form.sampleLabel.trim(),
        time: form.time.trim(),
        notes: form.notes.trim(),
        parameters: cleanedParams,
      };

      if (form.id) {
        await api.put(`/extra-samples/${form.id}`, payload);
        setFeedback({ type: 'success', text: 'Extra sample updated.' });
      } else {
        await api.post('/extra-samples', payload);
        setFeedback({ type: 'success', text: 'Extra sample added.' });
      }

      setShowForm(false);
      setForm(EMPTY_FORM());
      await fetchSamples();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to save extra sample.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setFeedback(null);
    try {
      await api.delete(`/extra-samples/${id}`);
      setFeedback({ type: 'success', text: 'Extra sample deleted.' });
      await fetchSamples();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to delete extra sample.',
      });
    }
  };

  return (
    <section className="mt-6 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-bold tracking-wide uppercase">Extra Samples</h3>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-700 text-slate-200">
            {samples.length}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200">
            <Calendar className="w-3.5 h-3.5 text-sky-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs text-white focus:outline-none [color-scheme:dark]"
            />
          </label>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Extra Sample
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2 text-xs font-medium flex items-center justify-between border-b ${
            feedback.type === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit Inline Form */}
      {isAdmin && showForm && (
        <form onSubmit={handleSave} className="p-4 bg-blue-50/40 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              {form.id ? 'Edit Extra Sample' : 'New Extra Sample'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Sample Name / Label *
              </label>
              <input
                type="text"
                value={form.sampleLabel}
                onChange={(e) => setForm((p) => ({ ...p, sampleLabel: e.target.value }))}
                placeholder="e.g. Grab Sample 1, TK 111, Re-test"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Time (Optional)
              </label>
              <input
                type="time"
                value={form.time}
                onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-slate-600">Parameters & Values</label>
              <button
                type="button"
                onClick={addParamRow}
                className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add Parameter
              </button>
            </div>
            {form.parameters.map((param, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={param.name}
                  onChange={(e) => updateParamRow(idx, 'name', e.target.value)}
                  placeholder="Parameter (e.g. pH, NaCl)"
                  className="col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={param.value}
                  onChange={(e) => updateParamRow(idx, 'value', e.target.value)}
                  placeholder="Value"
                  className="col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={param.unit}
                  onChange={(e) => updateParamRow(idx, 'unit', e.target.value)}
                  placeholder="Unit (%, ppm)"
                  className="col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => removeParamRow(idx)}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                  title="Remove row"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Notes / Reason (Optional)
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Reason / observation..."
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : form.id ? 'Update Sample' : 'Save Sample'}
            </button>
          </div>
        </form>
      )}

      {/* Samples Table */}
      <div className="overflow-x-auto">
        {loading ? (
          <div className="p-5 text-center text-xs text-slate-500">Loading extra samples...</div>
        ) : samples.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-400">
            No extra samples recorded for <span className="font-semibold text-slate-600">{selectedDate}</span>.
          </div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600 uppercase text-[11px] font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 w-10 text-center">#</th>
                <th className="px-3 py-2">Sample</th>
                <th className="px-3 py-2 w-24">Time</th>
                <th className="px-3 py-2">Parameters & Values</th>
                <th className="px-3 py-2">Notes</th>
                <th className="px-3 py-2 w-28">Entered By</th>
                {isAdmin && <th className="px-3 py-2 w-20 text-center">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {samples.map((s, idx) => (
                <tr key={s._id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 text-center text-slate-400 font-semibold">{idx + 1}</td>
                  <td className="px-3 py-2 font-semibold text-slate-800">{s.sampleLabel}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {s.time ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {s.time}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {Array.isArray(s.parameters) && s.parameters.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {s.parameters.map((p, pIdx) => (
                          <span
                            key={pIdx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-medium"
                          >
                            <span className="text-slate-500">{p.name}:</span>
                            <span className="font-bold text-slate-900">{p.value || '—'}</span>
                            {p.unit && <span className="text-slate-500 text-[10px]">{p.unit}</span>}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{s.notes || '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{s.enteredBy || '—'}</td>
                  {isAdmin && (
                    <td className="px-3 py-2 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(s)}
                          className="p-1 rounded hover:bg-blue-100 text-blue-600"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s._id)}
                          className="p-1 rounded hover:bg-red-100 text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};

export default ExtraSamplesPanel;
