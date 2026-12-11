import React, { useEffect, useRef, useState } from 'react';
import { accountRequest } from '../../lib/accountSession';
import { useRental } from '../../context/RentalContext';
import { Contract } from '../../types';
import { ContractConfirmation } from './ContractConfirmation';
import { TenantAgreementPreview } from '../RoleTenant/TenantAgreementPreview';
import { 
  Users, 
  Check, 
  X, 
  Phone, 
  CreditCard, 
  Clock, 
  LogOut, 
  FileSpreadsheet, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle,
  FileText,
  Edit3,
  Eye,
  Calendar,
  DollarSign,
  Plus,
  Trash2
} from 'lucide-react';

export const LandlordTenants: React.FC<{ onOpenProfile: () => void; roomId?: string }> = ({ onOpenProfile, roomId }) => {
  const { 
    users, 
    rooms, 
    joinRequests, 
    approveJoinRequest, 
    rejectJoinRequest, 
    checkoutTenant, 
    contracts: allContracts,
    confirmContract,
    deleteContract,
    settings,
    currentUser
  } = useRental();

  const [activeTab, setActiveTab] = useState<'tenants' | 'requests' | 'contracts'>('tenants');
  const [selectedRoomForApprove, setSelectedRoomForApprove] = useState<{ [reqId: string]: string }>({});
  const [customRoomInputs, setCustomRoomInputs] = useState<{ [reqId: string]: string }>({});
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [approving, setApproving] = useState(false);

  // Modals state
  const [viewContract, setViewContract] = useState<Contract | null>(null);
  const agreementDialog = useRef<HTMLDialogElement>(null);
  const [editContract, setEditContract] = useState<Contract | null>(null);
  useEffect(() => {
    const dialog = agreementDialog.current;
    if (viewContract && dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [viewContract]);

  const isRoomScoped = Boolean(roomId);
  const contracts = roomId ? allContracts.filter((c) => c.roomId === roomId) : allContracts;
  const pendingRequests = joinRequests.filter((r) => r.status === 'pending');
  const activeTenants = users.filter((u) => u.role === 'tenant' && u.roomId && (!roomId || u.roomId === roomId));
  const availableRooms = rooms.filter((r) => r.status === 'available');

  const defaultLandlordName = currentUser.role === 'landlord' ? currentUser.name : (settings.accountName || 'Chủ trọ');

  const handleSyncToGoogleSheet = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      await accountRequest('google-sheets/sync', {});
      setFeedback({ success: true, message: 'Google Sheet đã xác nhận cập nhật.' });
    } catch (error) {
      setFeedback({ success: false, message: error instanceof Error ? error.message : 'Chưa đồng bộ được Google Sheet.' });
    } finally { setIsSyncing(false); }
    setTimeout(() => setFeedback(null), 5000);
  };

  return (
    <div className="space-y-6">
      
      {/* Page Header & Actions */}
      {!isRoomScoped && (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Khách Thuê & Hợp Đồng
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Quản lý thông tin cư dân, hợp đồng thuê và các yêu cầu kết nối phòng
          </p>
        </div>

        {/* Sync Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleSyncToGoogleSheet}
            disabled={isSyncing}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 transition-all shadow-2xs"
            title="Cập nhật Google Sheet đã kết nối trong Giá & Thông báo"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ Google Sheet'}</span>
          </button>
        </div>
      </div>
      )}

      {feedback && (
        <div className={`p-3.5 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
          feedback.success 
            ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' 
            : 'bg-rose-50 text-rose-900 border border-rose-200'
        }`}>
          {feedback.success ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Tabs Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200/80 pb-1 overflow-x-auto">
        <button
          onClick={() => setActiveTab('tenants')}
          className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all shrink-0 ${
            activeTab === 'tenants'
              ? 'bg-teal-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{isRoomScoped ? 'Khách Trong Phòng' : 'Danh Sách Khách Thuê'} ({activeTenants.length})</span>
        </button>

        {!isRoomScoped && (
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all relative shrink-0 ${
            activeTab === 'requests'
              ? 'bg-teal-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Yêu Cầu Gia Nhập</span>
          {pendingRequests.length > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
              activeTab === 'requests' ? 'bg-white text-teal-700' : 'bg-amber-500 text-white'
            }`}>
              {pendingRequests.length}
            </span>
          )}
        </button>
        )}

        <button
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all shrink-0 ${
            activeTab === 'contracts'
              ? 'bg-teal-600 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{isRoomScoped ? 'Hợp Đồng Của Phòng' : 'Tất Cả Hợp Đồng'} ({contracts.length})</span>
        </button>
      </div>

      {/* TAB 1: Danh sách khách thuê đang ở */}
      {activeTab === 'tenants' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-slate-900 text-base">
                Khách Đang Thuê Phòng
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
                {activeTenants.length} người
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-medium hidden sm:inline-block">
              Quản lý hợp đồng & thông tin khách hàng trực tiếp
            </span>
          </div>

          {activeTenants.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <div>Chưa có khách thuê nào ở phòng.</div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeTenants.map((t) => {
                const room = rooms.find((r) => r.id === t.roomId);
                const contract = contracts.find((c) => c.tenantId === t.id && c.roomId === t.roomId && (c.status === 'active' || c.status === 'pending'));

                return (
                  <div
                    key={t.id}
                    className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-center gap-3.5">
                      <img
                        src={t.avatar}
                        alt={t.name}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                      <div>
                        <div className="text-sm font-bold text-slate-900">{t.name}</div>
                        <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
                          <span>SĐT: <strong className="text-slate-700">{t.phone}</strong></span>
                          <span>CCCD: <strong className="text-slate-700 font-mono">{t.idCard}</strong></span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {room && (
                        <div className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-800">
                          <span className="text-slate-400 mr-1">Phòng:</span>
                          <strong className="text-slate-900">{room.roomNumber}</strong> (Tầng {room.floor})
                        </div>
                      )}

                      {contract ? (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setViewContract(contract)}
                            className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-semibold transition-colors flex items-center gap-1.5"
                            title="Xem chi tiết hợp đồng điện tử"
                          >
                            <Eye className="w-3.5 h-3.5 text-teal-600" />
                            <span>Xem Hợp Đồng</span>
                          </button>

                          {contract.status === 'pending' && <button
                            onClick={() => setEditContract({
                              ...contract,
                              landlordName: contract.landlordName || defaultLandlordName
                            })}
                            className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold transition-colors flex items-center gap-1.5 text-xs"
                            title="Chỉnh sửa thông tin chủ trọ / điều khoản hợp đồng"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                            <span>Bổ sung và xác nhận</span>
                          </button>}

                          <button
                            onClick={() => {
                              if (window.confirm(`Xác nhận xóa hợp đồng [${contract.contractCode}] của ${contract.tenantName}?`)) {
                                void deleteContract(contract.id).catch((error) => setFeedback({ success: false, message: error.message }));
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold transition-colors flex items-center gap-1.5 text-xs"
                            title="Xóa / Hủy hợp đồng này"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                            <span>Xóa HĐ</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs italic">Chưa tạo hợp đồng</span>
                      )}

                      <button
                        onClick={() => {
                          if (window.confirm(`Xác nhận trả phòng cho khách ${t.name}? Dữ liệu khách cũng sẽ được tự động xóa khỏi Google Sheet.`)) {
                            void checkoutTenant(t.id).catch((error) => setFeedback({ success: false, message: error.message }));
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200 font-semibold transition-colors flex items-center gap-1"
                        title="Trả phòng và xóa khách khỏi Google Sheet"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Trả phòng</span>
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Yêu cầu gia nhập */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="p-4 bg-amber-50/90 border border-amber-200/90 rounded-2xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-bold text-amber-950">
              <Clock className="w-4 h-4 text-amber-700" />
              <span>Yêu cầu gia nhập chờ duyệt ({pendingRequests.length})</span>
            </div>
            <span className="text-amber-800 font-medium hidden sm:inline-block">
              Duyệt để gán phòng và tạo hợp đồng nháp. Khách thuê thấy hợp đồng sau khi bạn xác nhận.
            </span>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200/80 shadow-2xs space-y-2 text-slate-400 text-xs">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="font-bold text-slate-700 text-sm">Không có yêu cầu gia nhập nào đang chờ</div>
              <div>Khi khách thuê nhập Mã chủ trọ của bạn trên ứng dụng, yêu cầu sẽ hiển thị tại đây.</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingRequests.map((req) => {
                // Room options list matches actual rooms
                const roomList = rooms;

                // Auto select first available room if default requested room is occupied or invalid
                const firstAvailableRoom = roomList.find((r) => r.status === 'available');
                let defaultRoomChoice = selectedRoomForApprove[req.id];
                if (!defaultRoomChoice) {
                  const reqRoomObj = roomList.find((r) => r.id === req.roomIdRequested || r.roomNumber === req.roomIdRequested);
                  if (reqRoomObj && reqRoomObj.status === 'available') {
                    defaultRoomChoice = reqRoomObj.id;
                  } else if (firstAvailableRoom) {
                    defaultRoomChoice = firstAvailableRoom.id;
                  } else {
                    defaultRoomChoice = 'custom';
                  }
                }

                const currentChosenRoom = defaultRoomChoice;
                const isCustomSelected = currentChosenRoom === 'custom' || roomList.length === 0;

                // Real-time calculation: Check if chosen room is already occupied
                let targetRoomObj = roomList.find((r) => r.id === currentChosenRoom || r.roomNumber === currentChosenRoom);
                if (isCustomSelected) {
                  const typedInput = (customRoomInputs[req.id] || '').trim().toLowerCase();
                  if (typedInput) {
                    const formattedTyped = typedInput.startsWith('phòng') ? typedInput : `phòng ${typedInput}`;
                    targetRoomObj = roomList.find(
                      (r) => r.roomNumber.toLowerCase() === typedInput || r.roomNumber.toLowerCase() === formattedTyped
                    );
                  } else {
                    targetRoomObj = undefined;
                  }
                }

                const isTargetOccupied = targetRoomObj?.status === 'occupied';
                const occupantName = targetRoomObj?.currentTenantName;

                const handleApprove = async () => {
                  if (approving) return;
                  if (isTargetOccupied) {
                    alert(`Phòng này đã có người thuê (${occupantName || 'Khách thuê'}). Không thể cho thuê phòng đã có người!`);
                    return;
                  }

                  let finalRoomTarget = currentChosenRoom;
                  if (isCustomSelected) {
                    const typed = customRoomInputs[req.id]?.trim();
                    if (!typed) {
                      alert('Vui lòng nhập số phòng mới (VD: 101, 201...) để khởi tạo và bàn giao phòng cho khách!');
                      return;
                    }
                    finalRoomTarget = typed;
                  }
                  setApproving(true);
                  try {
                    await approveJoinRequest(req.id, finalRoomTarget);
                    setFeedback({ success: true, message: `Đã gán phòng cho ${req.tenantName} và tạo hợp đồng nháp.` });
                    setActiveTab('contracts');
                  } catch (error) {
                    setFeedback({ success: false, message: error instanceof Error ? error.message : 'Chưa thể gán phòng.' });
                  } finally { setApproving(false); }
                };

                return (
                  <div
                    key={req.id}
                    className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4 text-xs"
                  >
                    <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                      <div>
                        <div className="text-base font-bold text-slate-900">{req.tenantName}</div>
                        <div className="text-slate-500 flex items-center gap-1.5 mt-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" /> {req.tenantPhone}
                        </div>
                        <div className="text-slate-500 flex items-center gap-1.5 mt-1">
                          <CreditCard className="w-3.5 h-3.5 text-slate-400" /> CCCD: <span className="font-mono text-slate-700">{req.tenantIdCard}</span>
                        </div>
                      </div>

                      <div className="text-right space-y-1">
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold font-mono inline-block">
                          Mã kết nối: {req.hostCodeInput}
                        </span>
                        <div className="text-[10px] text-slate-400">{req.createdAt}</div>
                      </div>
                    </div>

                    {/* Room selection */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-bold text-slate-700">
                          Chọn phòng bàn giao & Lập HĐ:
                        </label>
                        <span className="text-[10px] text-teal-700 font-medium">
                          {roomList.filter((r) => r.status === 'available').length} phòng trống
                        </span>
                      </div>

                      <select
                        value={currentChosenRoom}
                        onChange={(e) =>
                          setSelectedRoomForApprove({
                            ...selectedRoomForApprove,
                            [req.id]: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-xs outline-none focus:border-teal-500 font-semibold"
                      >
                        {roomList.map((rm) => (
                          <option 
                            key={rm.id} 
                            value={rm.id}
                            disabled={rm.status === 'occupied'}
                            className={rm.status === 'occupied' ? 'text-rose-600 bg-rose-50 font-normal' : 'text-slate-900 font-semibold'}
                          >
                            {rm.roomNumber.startsWith('Phòng') ? rm.roomNumber : `Phòng ${rm.roomNumber}`}{' '}
                            {rm.status === 'available'
                              ? '🟢 (Còn trống)'
                              : `🔴 (Đã có người: ${rm.currentTenantName || 'Khách thuê'}) - ĐÃ THUÊ`}
                          </option>
                        ))}
                        <option value="custom">+ Tự nhập số phòng mới...</option>
                      </select>

                      {isCustomSelected && (
                        <div className="pt-1">
                          <input
                            type="text"
                            placeholder="VD: 101, 202, Phòng 301..."
                            value={customRoomInputs[req.id] || ''}
                            onChange={(e) =>
                              setCustomRoomInputs({
                                ...customRoomInputs,
                                [req.id]: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-teal-300 text-slate-900 text-xs outline-none focus:ring-2 focus:ring-teal-500 font-semibold"
                          />
                          <p className="text-[10px] text-slate-400 mt-1">
                            Hệ thống sẽ kiểm tra xem phòng này đã có người ở chưa trước khi lập HĐ.
                          </p>
                        </div>
                      )}

                      {/* Warning if room is occupied */}
                      {isTargetOccupied && (
                        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-[11px] font-semibold flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <div>Phòng này hiện đã có người ở (<strong>{occupantName || 'Khách thuê'}</strong>).</div>
                            <div className="text-[10px] text-rose-700 font-normal mt-0.5">
                              Hệ thống không cho phép duyệt cho thuê phòng đã có khách. Vui lòng chọn phòng trống khác.
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex gap-2.5 pt-1">
                      <button
                        onClick={handleApprove}
                        disabled={approving || isTargetOccupied || (isCustomSelected && !customRoomInputs[req.id]?.trim())}
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-all"
                      >
                        <Check className="w-4 h-4" />
                        <span>{isTargetOccupied ? 'Phòng Đã Có Người' : 'Duyệt Nhận Phòng & Lập HĐ'}</span>
                      </button>
                      
                      <button
                        onClick={() => rejectJoinRequest(req.id)}
                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-bold text-xs transition-colors"
                        title="Từ chối yêu cầu gia nhập"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Tất cả hợp đồng */}
      {activeTab === 'contracts' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden space-y-4 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="font-bold text-slate-900 text-base">
              Danh Sách Hợp Đồng Thuê Điện Tử
            </h2>
            <span className="text-xs text-slate-500 font-medium">
              Tổng số: {contracts.length} hợp đồng
            </span>
          </div>

          {contracts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              Chưa có hợp đồng nào trong hệ thống.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {contracts.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{c.contractCode}</div>
                      <div className="text-slate-500 text-[11px] mt-0.5">Phòng {c.roomNumber}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {c.status === 'active' ? 'Đã xác nhận' : c.status === 'pending' ? 'Bản nháp' : 'Đã kết thúc'}
                    </span>
                  </div>

                  <div className="space-y-1 text-slate-600">
                    <div><strong>Bên A (Chủ trọ):</strong> {c.landlordName || defaultLandlordName}</div>
                    <div><strong>Bên B (Khách):</strong> {c.tenantName} ({c.tenantPhone})</div>
                    <div><strong>Tiền thuê:</strong> {c.monthlyRent.toLocaleString('vi-VN')} đ/tháng</div>
                    <div><strong>Tiền cọc:</strong> {c.depositAmount.toLocaleString('vi-VN')} đ</div>
                    <div><strong>Thời hạn:</strong> {c.startDate} → {c.endDate}</div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
                    <button
                      onClick={() => setViewContract(c)}
                      className="flex-1 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold text-xs flex items-center justify-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5 text-teal-600" /> Xem HĐ
                    </button>
                    {c.status === 'pending' && <button
                      onClick={() => setEditContract({
                        ...c,
                        landlordName: c.landlordName || defaultLandlordName
                      })}
                      className="flex-1 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 text-amber-800 font-semibold text-xs flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-600" /> Bổ sung và xác nhận
                    </button>}
                    <button
                      onClick={() => {
                        if (window.confirm(`Bạn có chắc chắn muốn xóa hợp đồng [${c.contractCode}] không?`)) {
                          void deleteContract(c.id).catch((error) => setFeedback({ success: false, message: error.message }));
                        }
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-rose-700 font-semibold text-xs flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-600" /> Xóa HĐ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewContract && (
        <dialog ref={agreementDialog} aria-labelledby="tenant-agreement-heading"
          onCancel={(event) => { event.preventDefault(); setViewContract(null); }}
          className="fixed inset-0 m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-6xl overflow-auto overscroll-contain rounded-2xl border border-emerald-950/10 bg-slate-50 p-3 shadow-2xl backdrop:bg-emerald-950/60 sm:max-h-[92dvh] sm:p-5">
          <div className="sticky top-0 z-10 mb-2 flex justify-end rounded-xl bg-slate-50/95">
            <button type="button" onClick={() => setViewContract(null)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-950/15 bg-white px-3 text-sm font-semibold text-emerald-950 hover:bg-emerald-50">
              <X size={17} aria-hidden="true" /> Đóng hợp đồng
            </button>
          </div>
          <TenantAgreementPreview contract={viewContract}
            tenant={users.find((user) => user.role === 'tenant' && user.id === viewContract.tenantId)}
            landlord={currentUser.id === viewContract.landlordId ? currentUser : undefined}
            room={rooms.find((room) => room.id === viewContract.roomId && room.landlordId === viewContract.landlordId)}
            settings={settings.landlordId === viewContract.landlordId ? settings : undefined} />
        </dialog>
      )}
      {editContract && <ContractConfirmation contract={editContract} settings={settings} onClose={() => setEditContract(null)} onOpenProfile={onOpenProfile}
        onConfirm={async (draft) => {
          await confirmContract(draft);
          setEditContract(null);
          setFeedback({ success: true, message: 'Đã xác nhận. Khách thuê có thể xem và tải hợp đồng.' });
        }} />}
    </div>
  );
};
