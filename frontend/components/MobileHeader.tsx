import React, { useState } from 'react';
import { useRental } from '../context/RentalContext';
import { AppLogo } from './Common/AppLogo';
import { Menu, Bell, User, LogOut, Copy, Check, ShieldAlert, RefreshCw } from 'lucide-react';

interface MobileHeaderProps {
  onBrowse?: () => void;
  rentalUnread?: number;
  onToggleSidebar: () => void;
  onOpenNotifications: () => void;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  onToggleSidebar,
  onOpenNotifications,
  onBrowse,
  rentalUnread = 0,
}) => {
  const { currentUser, settings, currentHouseName, joinRequests, unreadNotifsCount, logout, regenerateHostCode } = useRental();
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyHostCode = () => {
    navigator.clipboard.writeText(settings.hostCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleRandomizeHostCode = () => {
    if (window.confirm('Tạo lại Mã Chủ Trọ ngẫu nhiên mới?\n\nMã cũ sẽ ngừng hoạt động.')) {
      const newCode = regenerateHostCode();
      alert(`Đã tạo mã ngẫu nhiên mới: ${newCode}`);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-2 border-b border-emerald-900 bg-linear-to-r from-emerald-950 to-emerald-900 px-3.5 py-2 text-white shadow-2xs lg:hidden">
      {/* Left: Hamburger & Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleSidebar}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-emerald-100 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
          aria-label="Mở danh mục"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 p-1 text-emerald-100">
            <AppLogo className="w-full h-full" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-white text-xs leading-tight truncate">
              {currentUser.role === 'admin' 
                ? 'Quản Trị Hệ Thống' 
                : (currentUser.role === 'tenant' && !currentUser.landlordId) 
                  ? 'Chưa kết nối trọ' 
                  : currentHouseName}
            </div>
            <div className="text-[10px] text-emerald-100 font-medium truncate flex items-center gap-1 mt-0.5">
              <span className="px-1.5 py-0.2 rounded bg-white/15 text-emerald-50 text-[9px] font-bold uppercase">
                {currentUser.role === 'landlord' ? 'Chủ trọ' : currentUser.role === 'tenant' ? 'Khách thuê' : 'Admin'}
              </span>
              {currentUser.role === 'landlord' && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyHostCode}
                    className="text-emerald-100 hover:text-white font-mono font-bold hover:underline flex items-center gap-0.5"
                  >
                    <span>Mã: {settings.hostCode}</span>
                    {copiedCode ? <Check className="w-2.5 h-2.5 text-emerald-200" /> : <Copy className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    onClick={handleRandomizeHostCode}
                    title="Đổi mã mới"
                    className="p-1 rounded hover:bg-white/15 text-emerald-100"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onBrowse && <button type="button" onClick={onBrowse} className="min-h-11 rounded-lg px-2 text-xs font-semibold text-emerald-50 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">Xem trọ</button>}
        {/* Notification Bell */}
        <button
          onClick={onOpenNotifications}
          className="relative grid size-11 place-items-center rounded-xl text-emerald-100 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
          aria-label="Thông báo"
        >
          <Bell className="w-5 h-5" />
          {unreadNotifsCount + rentalUnread > 0 && (
            <span className="absolute top-1 right-1 px-1.5 py-0.2 text-[9px] font-bold bg-amber-500 text-white rounded-full border border-white">
              {unreadNotifsCount + rentalUnread}
            </span>
          )}
        </button>

        {/* User Profile Avatar */}
        <div className="pl-1 flex items-center gap-1">
          <img
            src={currentUser.avatar}
            alt={currentUser.name}
            className="w-8 h-8 rounded-xl object-cover border border-slate-200 shadow-2xs"
          />
        </div>
      </div>
    </header>
  );
};

