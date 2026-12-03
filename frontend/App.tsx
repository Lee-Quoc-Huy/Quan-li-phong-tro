import React, { useState } from 'react';
import { RentalProvider, useRental } from './context/RentalContext';
import { Sidebar } from './components/Sidebar';
import { MobileHeader } from './components/MobileHeader';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotificationDrawer } from './components/Common/NotificationDrawer';
import { EmergencyAlertModal } from './components/Common/EmergencyAlertModal';

// Tenant Components
import { TenantDashboard } from './components/RoleTenant/TenantDashboard';
import { TenantMeters } from './components/RoleTenant/TenantMeters';
import { TenantInvoices } from './components/RoleTenant/TenantInvoices';
import { TenantContract } from './components/RoleTenant/TenantContract';
import { TenantIssues } from './components/RoleTenant/TenantIssues';
import { TenantJoinHost } from './components/RoleTenant/TenantJoinHost';

// Landlord Components
import { LandlordDashboard } from './components/RoleLandlord/LandlordDashboard';
import { LandlordRooms } from './components/RoleLandlord/LandlordRooms';
import { LandlordTenants } from './components/RoleLandlord/LandlordTenants';
import { LandlordPricing } from './components/RoleLandlord/LandlordPricing';
import { LandlordInvoices } from './components/RoleLandlord/LandlordInvoices';
import { LandlordMeters } from './components/RoleLandlord/LandlordMeters';
import { LandlordSecurity } from './components/RoleLandlord/LandlordSecurity';
import { LandlordIssues } from './components/RoleLandlord/LandlordIssues';

// Admin Component
import { AdminDashboard } from './components/RoleAdmin/AdminDashboard';
import { AuthPage } from './components/Auth/AuthPage';
import { UserProfileSettings } from './components/Common/UserProfileSettings';
import { PublicClusterFeed, type ViewingRoom } from './components/Auth/PublicClusterFeed';
import { AppointmentList, LandlordApprovals, ViewingForm } from './components/RentalAppointments';
import { rentalRpc } from './lib/rentalViewings';

const pendingViewingKey = 'rental_pending_viewing';
function getPendingViewing(): ViewingRoom | null {
  try {
    const room = JSON.parse(sessionStorage.getItem(pendingViewingKey) || 'null');
    return room && typeof room.id === 'string' && typeof room.name === 'string' && typeof room.houseName === 'string' ? room : null;
  } catch { return null; }
}

const MainApp: React.FC = () => {
  const { currentUser, settings, isAuthenticated } = useRental();
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isNotifDrawerOpen, setIsNotifDrawerOpen] = useState(false);
  const [viewing, setViewing] = useState<ViewingRoom | null>(getPendingViewing);
  const [viewingSent, setViewingSent] = useState(false);
  const [alerts, setAlerts] = useState<{ id: string; kind: string; text_body: string; read_at: string | null }[]>([]);

  React.useEffect(() => {
    if (!isAuthenticated) { setAlerts([]); return; }
    let cancelled = false;
    const refresh = () => void rentalRpc<typeof alerts>('rental_alerts').then((items) => {
      if (!cancelled) setAlerts(items);
    }).catch(() => {});
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [isAuthenticated, currentUser.id]);

  function selectViewing(room: ViewingRoom | null) {
    setViewing(room);
    if (room) sessionStorage.setItem(pendingViewingKey, JSON.stringify(room));
    else sessionStorage.removeItem(pendingViewingKey);
  }

  if (!isAuthenticated) {
    return <AuthPage onViewingRequest={selectViewing} />;
  }

  // Render role view contents
  const renderContent = () => {
    if (activeTab === 'browse' && currentUser.role === 'tenant') {
      return <PublicClusterFeed onViewingRequest={selectViewing} />;
    }
    if (activeTab === 'viewings' && currentUser.role !== 'admin') {
      return <AppointmentList user={currentUser} sent={viewingSent} />;
    }
    if (activeTab === 'approve-landlords' && currentUser.role === 'admin') return <LandlordApprovals />;
    if (activeTab === 'profile') {
      return <UserProfileSettings />;
    }

    if (currentUser.role === 'admin') {
      return <AdminDashboard onOpenApprovals={() => setActiveTab('approve-landlords')} />;
    }

    if (currentUser.role === 'tenant') {
      switch (activeTab) {
        case 'meters':
          return <TenantMeters onNavigateTab={setActiveTab} />;
        case 'invoices':
          return <TenantInvoices onNavigateTab={setActiveTab} />;
        case 'contract':
          return <TenantContract onNavigateTab={setActiveTab} />;
        case 'issues':
          return <TenantIssues onNavigateTab={setActiveTab} />;
        case 'join':
          return <TenantJoinHost />;
        case 'dashboard':
        default:
          return <TenantDashboard onNavigateTab={setActiveTab} />;
      }
    }

    if (currentUser.role === 'landlord') {
      switch (activeTab) {
        case 'rooms':
          return <LandlordRooms />;
        case 'tenants':
          return <LandlordTenants />;
        case 'pricing':
          return <LandlordPricing />;
        case 'invoices':
          return <LandlordInvoices />;
        case 'meters':
          return <LandlordMeters />;
        case 'security':
          return <LandlordSecurity />;
        case 'issues':
          return <LandlordIssues />;
        case 'dashboard':
        default:
          return <LandlordDashboard onNavigateTab={setActiveTab} />;
      }
    }

    return <TenantDashboard onNavigateTab={setActiveTab} />;
  };

  return (
    <div className="rental-workspace flex min-h-screen bg-rental-canvas font-sans text-slate-900 selection:bg-emerald-800 selection:text-white">
      
      {/* Left Sidebar (Desktop & Mobile Drawer) */}
      <Sidebar
        activeTab={activeTab}
        rentalUnread={alerts.filter((item) => !item.read_at).length}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          setIsMobileSidebarOpen(false);
        }}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenNotifications={() => setIsNotifDrawerOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        
        {/* Mobile Header (Hidden on lg screens) */}
        <MobileHeader
          onBrowse={currentUser.role === 'tenant' ? () => setActiveTab('browse') : undefined}
          rentalUnread={alerts.filter((item) => !item.read_at).length}
          onToggleSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenNotifications={() => setIsNotifDrawerOpen(true)}
        />

        {/* Content Container (extra padding-bottom for Mobile Bottom Bar) */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-6 pb-24 lg:pb-8">
          {renderContent()}
        </main>

        {/* Mobile Bottom Navigation Bar (Hidden on lg screens) */}
        <MobileBottomNav
          activeTab={activeTab}
          onNavigateTab={(tab) => {
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenMenu={() => setIsMobileSidebarOpen(true)}
        />

      </div>

      {/* Notification Drawer */}
      <NotificationDrawer
        isOpen={isNotifDrawerOpen}
        onClose={() => setIsNotifDrawerOpen(false)}
        rentalAlerts={alerts}
        onOpenRentalAlert={(kind) => {
          setIsNotifDrawerOpen(false);
          setActiveTab(kind === 'application' ? 'approve-landlords' : 'viewings');
          void rentalRpc<typeof alerts>('rental_alerts', { mark_read: true }).then(setAlerts).catch(() => {});
        }}
      />
      {viewing && currentUser.role === 'tenant' && (
        <ViewingForm room={viewing} user={currentUser} onClose={() => selectViewing(null)} onSent={() => {
          selectViewing(null); setViewingSent(true); setActiveTab('viewings');
        }} />
      )}

      {/* Emergency modal if active */}
      <EmergencyAlertModal />

    </div>
  );
};


export function App() {
  return (
    <RentalProvider>
      <MainApp />
    </RentalProvider>
  );
}

export default App;
