import React, { useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/common/Sidebar';
import Navbar from '../components/common/Navbar';
import ExtraSamplesPanel from '../components/common/ExtraSamplesPanel';
import { Eye, ShieldAlert } from 'lucide-react';

/**
 * DashboardLayout
 * - requiredRole: if set, only this role can access the route
 * - requiredCompany: if set (e.g. 'TFL', 'SPIC', 'GSFL'), company_admin must belong to this company
 */
const DashboardLayout = ({ requiredRole = null, requiredCompany = null }) => {
  const { user, isAuthenticated, loading } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen w-screen overflow-hidden bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  // Not logged in → send super-admin attempts back to their login page, everyone else to landing
  if (!isAuthenticated) {
    // If the requested route is under /super-admin, redirect to super-admin login
    if (location.pathname.startsWith('/super-admin')) {
      return <Navigate to="/login/super-admin" state={{ from: location }} replace />;
    }
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  // Role check
  const userRole = (user?.role || '').toLowerCase();
  const reqRole = (requiredRole || '').toLowerCase();
  const isRoleMatch = !requiredRole || userRole === reqRole;

  if (!isRoleMatch) {
    // Redirect to the correct dashboard based on actual role
    if (userRole === 'super_admin') return <Navigate to="/super-admin" replace />;
    if (userRole === 'company_admin') {
      const code = user.company?.code?.toLowerCase() || 'tfl';
      return <Navigate to={`/admin/${code}`} replace />;
    }
    return <Navigate to="/portal" replace />;
  }

  // Company isolation check for company_admin
  if (requiredCompany && user?.role === 'company_admin') {
    const userCompanyCode = user.company?.code?.toUpperCase();
    if (userCompanyCode !== requiredCompany.toUpperCase()) {
      // Redirect them to their own company dashboard
      const theirCode = userCompanyCode?.toLowerCase() || 'tfl';
      return <Navigate to={`/admin/${theirCode}`} replace />;
    }
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-slate-50 text-slate-900 flex">
      {/* Sidebar */}
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      {/* Main Container */}
      <div className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden transition-all duration-300 ${isSidebarOpen ? 'lg:pl-64' : 'pl-0'}`}>
        <Navbar onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} isSidebarOpen={isSidebarOpen} />

        {/* View-Only Banner for Normal Users */}
        {user?.role === 'user' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 sm:px-6 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
              <Eye className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>View-Only Mode:</strong> You are browsing with read-only privileges.
              </span>
            </div>
            <span className="text-[11px] font-mono text-amber-700 uppercase tracking-wider hidden md:inline-block">
              {user.plant ? `Plant: ${user.plant.name}` : 'Company Portal'}
            </span>
          </div>
        )}

        {/* Page Content */}
        <main
          className={`flex-1 overflow-y-auto overflow-x-hidden min-h-0 w-full p-3 sm:p-5 lg:p-6 2xl:p-8 ${
            user?.role === 'user' ? 'portal-view-only' : ''
          }`}
        >
          <div className="w-full max-w-none">
            <Outlet />
            <ExtraSamplesPanel />
          </div>
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
