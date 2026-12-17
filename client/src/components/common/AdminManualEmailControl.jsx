import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from './Toast';

const AdminManualEmailControl = ({ plantCode }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusInfo, setStatusInfo] = useState(null);

  const normalizedPlant = String(plantCode || '').trim().toUpperCase().replace(/^PLANT_/, '');
  const resolvedPlant = normalizedPlant === 'OFFSET' ? 'OFFSITE' : normalizedPlant;
  const isAdmin = user?.role === 'super_admin' || user?.role === 'company_admin';

  const fetchStatus = async () => {
    if (!isAdmin || !resolvedPlant) return;
    try {
      const res = await api.get(`/manual-shift-email/status?plant=${encodeURIComponent(resolvedPlant)}`);
      if (res.data?.success) {
        setStatusInfo(res.data);
      }
    } catch (_) {}
  };

  useEffect(() => {
    fetchStatus();
  }, [plantCode, isAdmin]);

  if (!isAdmin || !plantCode) return null;

  const handleSend = async () => {
    if (!checked || loading) return;
    const shift = statusInfo?.shift || 'Completed Shift';
    const opDate = statusInfo?.operatingDate || '';
    const count = statusInfo?.recipientCount ?? 0;

    const confirmed = window.confirm(
      `Send Shift Entry Email?\n\nPlant: ${plantCode}\nShift: ${shift}\nOperating Date: ${opDate}\nRecipients: ${count} active user(s)`
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const res = await api.post('/manual-shift-email/send', { plant: resolvedPlant });
      showToast(res.data?.message || 'Shift entry email sent.', 'success');
      await fetchStatus();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to send shift entry email.';
      showToast(msg, 'error');
      await fetchStatus();
    } finally {
      setChecked(false);
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          disabled={loading}
          className="h-4 w-4 rounded border-slate-300"
        />
        Send Shift Entry Email
      </label>
      <button
        type="button"
        onClick={handleSend}
        disabled={!checked || loading}
        className="rounded bg-blue-800 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? 'Sending...' : 'Send Email'}
      </button>
    </div>
  );
};

export default AdminManualEmailControl;
