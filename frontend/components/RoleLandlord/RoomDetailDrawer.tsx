import React, { useEffect, useState } from 'react';
import { ClipboardList, DollarSign, Droplet, Edit3, FileText, Users, X, Zap } from 'lucide-react';
import { useRental } from '../../context/RentalContext';
import { Room } from '../../types';
import { LandlordInvoices } from './LandlordInvoices';
import { LandlordMeters } from './LandlordMeters';
import { LandlordTenants } from './LandlordTenants';

export type RoomDetailTab = 'overview' | 'tenants' | 'invoices' | 'meters';

interface RoomDetailDrawerProps {
  room: Room;
  initialTab?: RoomDetailTab;
  onClose: () => void;
  onEditRoom: (room: Room) => void;
  onOpenProfile: () => void;
}

export const getRoomUsage = (room: Room, currentKwh?: number, currentWaterM3?: number) => ({
  kwh: Math.max(0, (currentKwh ?? room.electricityMeterStart ?? 0) - (room.electricityMeterStart || 0)),
  water: Math.max(0, (currentWaterM3 ?? room.waterMeterStart ?? 0) - (room.waterMeterStart || 0)),
});

export const RoomDetailDrawer: React.FC<RoomDetailDrawerProps> = ({ room, initialTab = 'overview', onClose, onEditRoom, onOpenProfile }) => {
  const { users, invoices, telemetry, contracts } = useRental();
  const [tab, setTab] = useState<RoomDetailTab>(initialTab);

  const tenants = users.filter((u) => u.role === 'tenant' && u.roomId === room.id);
  const roomInvoices = invoices.filter((inv) => inv.roomId === room.id);
  const pendingCount = roomInvoices.filter((inv) => inv.status === 'pending').length;
  const activeContract = contracts.find((c) => c.roomId === room.id && (c.status === 'active' || c.status === 'pending'));
  const tel = telemetry[room.id];
  const usage = getRoomUsage(room, tel?.currentKwh, tel?.currentWaterM3);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      // Do not close the drawer while a nested dialog (contract, QR, meter form...) is open.
      if (e.key !== 'Escape' || document.querySelector('dialog[open], [data-nested-modal]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const tabs: { id: RoomDetailTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'overview', label: 'Tổng quan', icon: ClipboardList },
    { id: 'tenants', label: 'Khách thuê & Hợp đồng', icon: Users },
    { id: 'invoices', label: 'Hóa đơn', icon: DollarSign, badge: pendingCount },
    { id: 'meters', label: 'Điện nước', icon: Zap },
  ];

  const statusLabel = room.status === 'occupied' ? 'Đang thuê' : room.status === 'available' ? 'Phòng trống' : 'Bảo trì';
  const statusClass = room.status === 'occupied'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : room.status === 'available'
    ? 'bg-blue-50 text-blue-700 border-blue-200'
    : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <>
      <div className="fixed inset-0 z-40 bg-slate-900/55" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-detail-title"
        className="room-drawer-in fixed inset-y-0 right-0 z-40 flex w-full max-w-3xl flex-col bg-rental-canvas shadow-2xl"
      >
        {/* Header */}
        <div className="border-b border-slate-200 bg-white px-5 pt-5 sm:px-7">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 id="room-detail-title" className="text-xl font-bold tracking-tight text-slate-900">
                  {room.roomNumber}
                </h2>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusClass}`}>{statusLabel}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Tầng {room.floor} • {room.areaM2}m² • {room.basePrice.toLocaleString('vi-VN')} đ/tháng
                {room.amenities.length > 0 && ` • ${room.amenities.join(', ')}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết phòng"
              className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div role="tablist" className="mt-4 flex gap-1 overflow-x-auto">
            {tabs.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  tab === id ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
                {badge ? <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{badge}</span> : null}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-teal-100 bg-teal-50 p-3.5">
                  <div className="text-[11px] text-slate-500">Giá thuê</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{room.basePrice.toLocaleString('vi-VN')} đ</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1 text-[11px] text-slate-500"><Zap className="h-3 w-3 text-amber-500" />Điện kỳ này</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{usage.kwh.toFixed(1)} kWh</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1 text-[11px] text-slate-500"><Droplet className="h-3 w-3 text-blue-500" />Nước kỳ này</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{usage.water.toFixed(1)} m³</div>
                </div>
                <div className={`rounded-2xl border p-3.5 ${pendingCount ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
                  <div className="text-[11px] text-slate-500">Hóa đơn chưa thu</div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{pendingCount}</div>
                </div>
              </div>

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Người đang thuê</h3>
                  <button type="button" onClick={() => setTab('tenants')} className="text-xs font-semibold text-teal-700 hover:underline">
                    Xem chi tiết →
                  </button>
                </div>
                {tenants.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    {room.currentTenantName ? room.currentTenantName : 'Phòng chưa có khách thuê'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {tenants.map((t) => (
                      <div key={t.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <img src={t.avatar} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover" />
                        <div className="min-w-0 text-xs">
                          <div className="text-sm font-bold text-slate-900">{t.name}</div>
                          <div className="text-slate-500">SĐT: {t.phone}{t.idCard ? ` • CCCD: ${t.idCard}` : ''}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {activeContract && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5 text-teal-600" />{activeContract.contractCode}</span>
                    <span>{activeContract.startDate} → {activeContract.endDate}</span>
                    <span className={activeContract.status === 'active' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                      {activeContract.status === 'active' ? 'Đã xác nhận' : 'Bản nháp'}
                    </span>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-bold text-slate-900">Thao tác nhanh</h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setTab('invoices')} className="flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700">
                    <DollarSign className="h-4 w-4" /> Hóa đơn
                  </button>
                  <button type="button" onClick={() => setTab('meters')} className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                    <Zap className="h-4 w-4 text-amber-500" /> Ghi chỉ số điện nước
                  </button>
                  <button type="button" onClick={() => setTab('tenants')} className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                    <FileText className="h-4 w-4 text-teal-600" /> Khách thuê & Hợp đồng
                  </button>
                  <button type="button" onClick={() => onEditRoom(room)} className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                    <Edit3 className="h-4 w-4" /> Sửa thông tin phòng
                  </button>
                </div>
              </section>
            </div>
          )}

          {tab === 'tenants' && <LandlordTenants roomId={room.id} onOpenProfile={onOpenProfile} />}
          {tab === 'invoices' && <LandlordInvoices roomId={room.id} />}
          {tab === 'meters' && <LandlordMeters roomId={room.id} />}
        </div>
      </aside>
    </>
  );
};
