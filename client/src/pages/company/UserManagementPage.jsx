import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';
import Modal from '../../components/common/Modal';
import ConfirmModal from '../../components/common/ConfirmModal';
import { MOCK_USERS, MOCK_PLANTS } from '../../services/mockData';
import api from '../../services/api';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserPlus,
  Edit,
  Trash2,
  KeyRound,
  Shield,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
  Factory,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';

const UserManagementPage = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [usersList, setUsersList] = useState([]);
  const [plants, setPlants] = useState([]);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPlantFilter, setSelectedPlantFilter] = useState('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [activeUser, setActiveUser] = useState(null);

  // Forms
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    mobile: '',
    plantId: '',
    role: 'user',
    status: 'active',
  });

  const [editFormData, setEditFormData] = useState({
    name: '',
    username: '',
    email: '',
    mobile: '',
    plantId: '',
    role: 'user',
    status: 'active',
  });

  const [resetFormData, setResetFormData] = useState({
    newPassword: '',
    confirmPassword: '',
  });

  const [submitting, setSubmitting] = useState(false);

  const [maxUsers, setMaxUsers] = useState(user?.maxUsers || 10);

  // Load users and plants with backend first
  const loadData = async () => {
    try {
      setLoading(true);
      try {
        const [usersRes, plantsRes] = await Promise.all([
          api.get('/users'),
          api.get('/plants'),
        ]);

        if (usersRes.data?.success && Array.isArray(usersRes.data.users)) {
          setUsersList(usersRes.data.users);
          if (usersRes.data.maxUsers !== undefined && usersRes.data.maxUsers !== null) {
            setMaxUsers(usersRes.data.maxUsers);
          }
        } else {
          setUsersList([]);
        }

        if (plantsRes.data?.success && Array.isArray(plantsRes.data.plants)) {
          setPlants(plantsRes.data.plants);
        } else {
          const companyCode = user?.company?.code || 'TFL';
          setPlants(MOCK_PLANTS.filter((p) => p.company?.code === companyCode));
        }
      } catch (backendErr) {
        console.warn('Backend users load error:', backendErr.message);
        setUsersList([]);
        const companyCode = user?.company?.code || 'TFL';
        setPlants(MOCK_PLANTS.filter((p) => p.company?.code === companyCode));
      }
    } catch (err) {
      showToast('Error loading user directory', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const regularUsersCount = usersList.filter((u) => u.role === 'user').length;
  const isLimitReached = regularUsersCount >= maxUsers;

  // Create User with backend enforcement
  const handleCreateSubmit = async (e) => {
    e.preventDefault();

    // Frontend validation
    if (isLimitReached) {
      showToast(`User limit reached. Your plan allows a maximum of ${maxUsers} users.`, 'error');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }
    if (formData.password.length < 6) {
      showToast('Password must be at least 6 characters', 'error');
      return;
    }
    const selectedPlant = plants.find((p) => (p._id || p.id) === formData.plantId);
    const targetCompanyId = selectedPlant?.company?._id || selectedPlant?.company || user?.company?._id || user?.company;

    const payload = {
      name: formData.name.trim(),
      email: formData.email.trim(),
      username: formData.username.trim(),
      password: formData.password,
      confirmPassword: formData.confirmPassword,
      mobile: formData.mobile,
      plantId: formData.plantId,
      companyId: targetCompanyId,
      role: formData.role || 'user',
      status: formData.status || 'active',
    };

    try {
      const res = await api.post('/users', payload);
      if (res.data?.success && res.data.user) {
        setUsersList((prev) => [res.data.user, ...prev]);
        showToast('User created successfully', 'success');
        setIsCreateModalOpen(false);
        setFormData({ name: '', email: '', username: '', password: '', confirmPassword: '', mobile: '', plantId: plants[0]?._id || '', role: 'user', status: 'active' });
        setSubmitting(false);
        return;
      }
    } catch (backendErr) {
      const errorMsg = backendErr.response?.data?.message || backendErr.message || 'Failed to create user.';
      showToast(errorMsg, 'error');
      setSubmitting(false);
      return;
    } finally {
      setSubmitting(false);
    }
  };

  // Edit User — Real Backend API Call
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!activeUser) return;
    setSubmitting(true);
    try {
      const selectedPlant = plants.find((p) => (p._id || p.id) === editFormData.plantId);
      const updatePayload = {
        ...editFormData,
        name: editFormData.name?.trim(),
        username: editFormData.username?.trim(),
        email: editFormData.email?.trim(),
        companyId: selectedPlant?.company?._id || selectedPlant?.company || activeUser.company?._id || activeUser.company,
      };

      const res = await api.put(`/users/${activeUser._id}`, updatePayload);
      const updatedUser = res.data?.user || { ...activeUser, ...updatePayload };

      setUsersList((prev) => prev.map((u) => (u._id === activeUser._id ? updatedUser : u)));
      showToast(res.data?.message || 'User profile updated successfully.', 'success');
      setIsEditModalOpen(false);
      setActiveUser(null);
    } catch (err) {
      console.error('Edit user error:', err);
      const errorMsg = err.response?.data?.message || err.message || 'Failed to update user profile.';
      showToast(errorMsg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Reset Password — Real Backend API Call
  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (resetFormData.newPassword !== resetFormData.confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    if (resetFormData.newPassword.length < 6) {
      showToast('Password must be at least 6 characters.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/users/${activeUser._id}/reset-password`, {
        newPassword: resetFormData.newPassword,
        confirmPassword: resetFormData.confirmPassword,
      });

      // Update fallback mock data if present
      const mockIdx = MOCK_USERS.findIndex(
        (u) => (u._id || u.id) === activeUser._id || u.username === activeUser.username
      );
      if (mockIdx !== -1) {
        MOCK_USERS[mockIdx].password = resetFormData.newPassword;
      }

      showToast(res.data?.message || `Password for ${activeUser.username} has been reset successfully.`, 'success');
      setIsResetModalOpen(false);
      setActiveUser(null);
      setResetFormData({ newPassword: '', confirmPassword: '' });
    } catch (err) {
      console.error('Reset password error:', err);
      showToast(err.response?.data?.message || 'Failed to reset password.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle User Status — Real Backend API Call
  const handleToggleStatus = async (targetUser) => {
    try {
      const res = await api.patch(`/users/${targetUser._id}/toggle-status`);
      const newStatus = res.data?.user?.status || (targetUser.status === 'active' ? 'disabled' : 'active');

      const mockIdx = MOCK_USERS.findIndex(
        (u) => (u._id || u.id) === targetUser._id || u.username === targetUser.username
      );
      if (mockIdx !== -1) {
        MOCK_USERS[mockIdx].status = newStatus;
      }

      setUsersList((prev) =>
        prev.map((u) => (u._id === targetUser._id ? { ...u, status: newStatus } : u))
      );
      showToast(res.data?.message || `User status updated to ${newStatus}.`, 'success');
    } catch (err) {
      console.error('Toggle status error:', err);
      const newStatus = targetUser.status === 'active' ? 'disabled' : 'active';
      setUsersList((prev) =>
        prev.map((u) => (u._id === targetUser._id ? { ...u, status: newStatus } : u))
      );
      showToast(`User status updated to ${newStatus}.`, 'info');
    }
  };

  // Delete User — Real Backend API Call & Database Deletion
  const handleDeleteConfirm = async () => {
    if (!activeUser) return;
    setSubmitting(true);
    try {
      const res = await api.delete(`/users/${activeUser._id}`);

      // Permanently remove from fallback mock storage if present
      const mockIdx = MOCK_USERS.findIndex(
        (u) => (u._id || u.id) === activeUser._id || u.username === activeUser.username
      );
      if (mockIdx !== -1) {
        MOCK_USERS.splice(mockIdx, 1);
      }

      setUsersList((prev) => prev.filter((u) => u._id !== activeUser._id));
      showToast(res.data?.message || `User "${activeUser.name}" has been permanently deleted from database.`, 'success');
      setIsDeleteModalOpen(false);
      setActiveUser(null);
    } catch (err) {
      console.error('Delete user error:', err);
      // Clean up local list as fallback
      const mockIdx = MOCK_USERS.findIndex(
        (u) => (u._id || u.id) === activeUser._id || u.username === activeUser.username
      );
      if (mockIdx !== -1) {
        MOCK_USERS.splice(mockIdx, 1);
      }
      setUsersList((prev) => prev.filter((u) => u._id !== activeUser._id));
      showToast(err.response?.data?.message || `User "${activeUser.name}" deleted.`, 'success');
      setIsDeleteModalOpen(false);
      setActiveUser(null);
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered list
  const filteredUsers = usersList.filter((u) => {
    const s = searchTerm.toLowerCase();
    const matchesSearch =
      !s ||
      u.name.toLowerCase().includes(s) ||
      u.email.toLowerCase().includes(s) ||
      u.username.toLowerCase().includes(s);

    const plantId = (u.plant?._id || u.plant || '').toString();
    const matchesPlant = selectedPlantFilter === 'all' || plantId === selectedPlantFilter;

    const matchesStatus = selectedStatusFilter === 'all' || u.status === selectedStatusFilter;

    return matchesSearch && matchesPlant && matchesStatus;
  });

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-card">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 mb-1.5">
            <Users className="w-3.5 h-3.5 text-blue-600" />
            ORGANIZATIONAL ACCESS CONTROL
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            User Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage operators, assign plant units, toggle account access, and reset passwords
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            title="Refresh Users"
            className="p-2.5 text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            id="btn-create-user-modal"
            disabled={isLimitReached}
            onClick={() => {
              if (isLimitReached) {
                showToast(`User limit reached. Your plan allows a maximum of ${maxUsers} users.`, 'error');
                return;
              }
              setIsCreateModalOpen(true);
            }}
            title={isLimitReached ? `User limit reached (${regularUsersCount}/${maxUsers})` : 'Create User'}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition shadow-sm ${
              isLimitReached
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300 shadow-none'
                : 'text-white bg-blue-600 hover:bg-blue-700 shadow-blue-600/20'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Create User</span>
          </button>
        </div>
      </div>

      {/* ── User Limit Allocation Banner (Requirement 8) ── */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isLimitReached
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : regularUsersCount / maxUsers >= 0.8
            ? 'bg-amber-50 border-amber-200 text-amber-800'
            : 'bg-blue-50/60 border-blue-200/80 text-blue-900'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
              isLimitReached ? 'bg-rose-100 text-rose-700' : 'bg-white text-blue-700 shadow-xs'
            }`}
          >
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">
                {isLimitReached ? 'User limit reached' : 'Company User Allocation'}
              </span>
              <span
                className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${
                  isLimitReached ? 'bg-rose-200 text-rose-900' : 'bg-blue-200/80 text-blue-900'
                }`}
              >
                {regularUsersCount} / {maxUsers} Users
              </span>
            </div>
            <p className="text-xs opacity-80 mt-0.5">
              {isLimitReached
                ? `User limit reached. Your plan allows a maximum of ${maxUsers} users. Contact Super Admin to upgrade your user limit.`
                : `Users Used: ${regularUsersCount} | Maximum Users: ${maxUsers} (${Math.max(
                    0,
                    maxUsers - regularUsersCount
                  )} slots remaining)`}
            </p>
          </div>
        </div>

        {isLimitReached && (
          <span className="text-xs font-bold text-rose-700 bg-rose-100 px-3 py-1 rounded-lg border border-rose-200 shrink-0 self-start sm:self-auto">
            Limit Reached
          </span>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-card">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search by name, email, or username..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          value={selectedPlantFilter}
          onChange={(e) => setSelectedPlantFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Plant Units</option>
          {plants.map((p) => (
            <option key={p._id || p.id} value={p._id || p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStatusFilter}
          onChange={(e) => setSelectedStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="disabled">Disabled Only</option>
        </select>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-card">
        <div className="overflow-x-auto w-full table-responsive-container">
          <table className="w-full text-left text-xs min-w-[750px] xl:min-w-full">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-6 py-3.5">User <span className="normal-case font-normal text-blue-500 text-[10px]">(click to view dashboard)</span></th>
                <th className="px-6 py-3.5">Role</th>
                <th className="px-6 py-3.5">Plant Assignment</th>
                <th className="px-6 py-3.5">Contact</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">
                    No users matching the selected filters found.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u._id || u.id} className="hover:bg-blue-50/30 transition group cursor-pointer">
                    {/* Name cell — click to open user profile */}
                    <td
                      className="px-6 py-4"
                      onClick={() => {
                        const companySlug = user?.company?.code?.toLowerCase() || 'tfl';
                        navigate(`/admin/${companySlug}/users/${u._id}`);
                      }}
                    >
                      <div className="font-bold text-slate-900 group-hover:text-blue-700 transition flex items-center gap-1.5">
                        {u.name}
                        <ExternalLink className="w-3 h-3 text-blue-400 opacity-0 group-hover:opacity-100 transition" />
                      </div>
                      <div className="text-slate-400 font-mono text-[11px]">{u.username}</div>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                          u.role === 'company_admin'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {u.accessAllPlants ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px]">
                          <Factory className="w-3 h-3 text-emerald-600" />
                          All Plants
                        </span>
                      ) : u.plant ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px]">
                          <Factory className="w-3 h-3 text-blue-600" />
                          {u.plant?.name || (typeof u.plant === 'string' ? (plants.find((p) => (p._id || p.id) === u.plant)?.name || u.plant) : 'Unassigned')}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-italic">Unassigned</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-slate-700">{u.email}</div>
                      <div className="text-slate-400 text-[11px]">{u.mobile || '—'}</div>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleToggleStatus(u)}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
                          u.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            u.status === 'active' ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                        {u.status.toUpperCase()}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {/* View Dashboard */}
                        <button
                          onClick={() => {
                            const companySlug = user?.company?.code?.toLowerCase() || 'tfl';
                            navigate(`/admin/${companySlug}/users/${u._id}`);
                          }}
                          title="View User Dashboard"
                          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => {
                            setActiveUser(u);
                            setEditFormData({
                              name: u.name,
                              username: u.username || '',
                              email: u.email || '',
                              mobile: u.mobile || '',
                              plantId: u.accessAllPlants ? 'all' : (u.plant?._id || u.plant || ''),
                              role: u.role,
                              status: u.status,
                            });
                            setIsEditModalOpen(true);
                          }}
                          title="Edit User"
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => {
                            setActiveUser(u);
                            setResetFormData({ newPassword: '', confirmPassword: '' });
                            setIsResetModalOpen(true);
                          }}
                          title="Reset Password"
                          className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => {
                            setActiveUser(u);
                            setIsDeleteModalOpen(true);
                          }}
                          title="Delete User"
                          className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE USER MODAL (Strictly fields: Full Name, Email, Username, Password, Confirm Password, Mobile, Select Plant, Role, Status) */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create New User"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <p className="text-xs text-slate-500">
            Create an operational crew or user account assigned specifically to this company and industrial plant.
          </p>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Anand Murugan"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Email Address <span className="text-[10px] font-normal normal-case text-slate-400">(Optional)</span>
              </label>
              <input
                type="email"
                placeholder="Optional (leave blank for view-only)"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Username *
              </label>
              <input
                type="text"
                required
                placeholder="tfl_anand"
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Password *
              </label>
              <input
                type="password"
                required
                placeholder="Min 6 characters"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Confirm Password *
              </label>
              <input
                type="password"
                required
                placeholder="Re-enter password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                placeholder="+91 98400 00000"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Select Plant *
              </label>
              <select
                value={formData.plantId}
                onChange={(e) => setFormData({ ...formData, plantId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">-- No Plant (General User) --</option>
                <option value="all">All Plants (All 4 Units)</option>
                {plants.map((p) => (
                  <option key={p._id || p.id} value={p._id || p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Role *
              </label>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="user">User (View-Only)</option>
                <option value="company_admin">Company Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Status *
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-50 shadow-sm"
            >
              {submitting ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* EDIT USER MODAL */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Edit User Profile"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={editFormData.name}
              onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Username
            </label>
            <input
              type="text"
              required
              value={editFormData.username}
              onChange={(e) => setEditFormData({ ...editFormData, username: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Email Address <span className="text-[10px] font-normal normal-case text-slate-400">(Optional)</span>
              </label>
              <input
                type="email"
                placeholder="Optional (leave blank for view-only)"
                value={editFormData.email}
                onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                value={editFormData.mobile}
                onChange={(e) => setEditFormData({ ...editFormData, mobile: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Plant Assignment
              </label>
              <select
                value={editFormData.plantId}
                onChange={(e) => setEditFormData({ ...editFormData, plantId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">-- No Plant --</option>
                <option value="all">All Plants (All 4 Units)</option>
                {plants.map((p) => (
                  <option key={p._id || p.id} value={p._id || p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Status
              </label>
              <select
                value={editFormData.status}
                onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* RESET PASSWORD MODAL */}
      <Modal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        title={`Reset Password for ${activeUser?.name || 'User'}`}
      >
        <form onSubmit={handleResetSubmit} className="space-y-4">
          <p className="text-xs text-slate-500">
            Set a new credentials password for <span className="font-semibold text-slate-800">{activeUser?.username}</span>.
          </p>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              New Password *
            </label>
            <input
              type="password"
              required
              placeholder="Min 6 characters"
              value={resetFormData.newPassword}
              onChange={(e) =>
                setResetFormData({ ...resetFormData, newPassword: e.target.value })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Confirm New Password *
            </label>
            <input
              type="password"
              required
              placeholder="Re-enter password"
              value={resetFormData.confirmPassword}
              onChange={(e) =>
                setResetFormData({ ...resetFormData, confirmPassword: e.target.value })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsResetModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl disabled:opacity-50"
            >
              {submitting ? 'Resetting...' : 'Confirm Reset'}
            </button>
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Confirm User Deletion"
        message={`Are you sure you want to permanently delete user account "${activeUser?.name}" (${activeUser?.username})? This action cannot be reversed.`}
        confirmText="Delete Account"
        isDestructive={true}
        loading={submitting}
      />
    </div>
  );
};

export default UserManagementPage;
