import React from 'react';
import { useRental } from '../../context/RentalContext';
import { TenantAgreementPreview } from './TenantAgreementPreview';
import { 
  FileCheck, 
  ShieldCheck,
  KeyRound,
  Clock
} from 'lucide-react';

interface TenantContractProps {
  onNavigateTab: (tab: string) => void;
}

export const TenantContract: React.FC<TenantContractProps> = ({ onNavigateTab }) => {
  const { currentUser, rooms, contracts, settings, currentHouseName, joinRequests, users } = useRental();

  const matchedRoom = currentUser.roomId && rooms.find((room) => room.landlordId === currentUser.landlordId
    && (room.id === currentUser.roomId || room.roomNumber === currentUser.roomId));
  const contract = currentUser.roomId && currentUser.landlordId && contracts.find((entry) =>
    entry.tenantId === currentUser.id && entry.status === 'active' && entry.landlordId === currentUser.landlordId
    && (matchedRoom ? entry.roomId === matchedRoom.id : entry.roomId === currentUser.roomId));

  const pendingReq = joinRequests?.find(
    (r) => (r.tenantId === currentUser.id || (currentUser.phone && r.tenantPhone === currentUser.phone)) && r.status === 'pending'
  );

  if (!matchedRoom && pendingReq) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Hợp Đồng Điện Tử
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Thông tin hợp đồng thuê phòng số hóa giữa bạn và chủ nhà
          </p>
        </div>

        <div className="p-6 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-2xl space-y-4 max-w-xl mx-auto shadow-sm">
          <div className="flex items-center gap-3 border-b border-amber-200/60 pb-4">
            <div className="w-11 h-11 bg-amber-500 text-white rounded-xl flex items-center justify-center shadow-md shrink-0">
              <Clock className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <span className="px-2.5 py-0.5 bg-amber-200 text-amber-900 text-[10px] font-bold rounded-full uppercase tracking-wider">
                Đang chờ duyệt
              </span>
              <h3 className="font-bold text-slate-900 text-base mt-0.5">
                Chờ chủ trọ kích hoạt bàn giao phòng
              </h3>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-700 bg-white/80 p-4 rounded-xl border border-amber-100">
            <div className="flex justify-between">
              <span className="text-slate-500">Mã kết nối:</span>
              <span className="font-mono font-bold text-slate-900">{pendingReq.hostCodeInput}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Dãy trọ:</span>
              <span className="font-semibold text-slate-900">{currentHouseName}</span>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed italic">
            Bạn đã gửi mã kết nối. Hợp đồng sẽ xuất hiện khi chủ trọ gán phòng và xác nhận hợp đồng.
          </p>

          <button
            onClick={() => onNavigateTab('join')}
            className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs shadow-xs transition-all inline-flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>Xem chi tiết yêu cầu</span>
          </button>
        </div>
      </div>
    );
  }

  if (!matchedRoom && !currentUser.roomId && !currentUser.landlordId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Hợp Đồng Điện Tử
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Thông tin hợp đồng thuê phòng số hóa giữa bạn và chủ nhà
          </p>
        </div>

        <div className="p-8 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-4 max-w-xl mx-auto shadow-sm">
          <div className="w-12 h-12 bg-amber-500 text-white rounded-2xl flex items-center justify-center mx-auto shadow-md">
            <KeyRound className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-slate-900 text-base">Vui lòng nhập Mã chủ trọ và nhận phòng</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn chưa có phòng được gán. Vui lòng vào mục <strong>"Nhập mã chủ trọ"</strong> để kết nối và nhận hợp đồng.
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('join')}
            className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs shadow-md transition-all inline-flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>Đi đến trang Nhập Mã Chủ Trọ</span>
          </button>
        </div>
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Hợp Đồng Điện Tử
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Thông tin hợp đồng thuê phòng số hóa giữa bạn và chủ nhà
          </p>
        </div>

        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <FileCheck className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-slate-800">Chưa có hợp đồng được xác nhận</div>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Hợp đồng sẽ hiển thị tại đây sau khi chủ trọ xác nhận và gán phòng cho bạn.
          </p>
        </div>
      </div>
    );
  }

  const landlord = users.find((user) => user.id === contract.landlordId && user.role === 'landlord');
  return <div key={contract.id}>
    <TenantAgreementPreview contract={contract} tenant={currentUser} landlord={landlord}
      room={matchedRoom || undefined} settings={settings.landlordId === contract.landlordId ? settings : undefined} />
  </div>;
};
