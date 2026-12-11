import React, { useState } from 'react';
import { useRental } from '../../context/RentalContext';
import { 
  Sparkles, 
  Plus, 
  CheckCircle2, 
  AlertCircle,
  Clock, 
  QrCode, 
  Zap, 
  Droplet, 
  Check, 
  X, 
  FileCheck
} from 'lucide-react';
import { VietQRModal } from '../Common/VietQRModal';
import { Invoice } from '../../types';

export const LandlordInvoices: React.FC<{ roomId?: string }> = ({ roomId }) => {
  const { 
    rooms, 
    telemetry,
    invoices: allInvoices, 
    createManualInvoice, 
    generateAIInvoicesBatch, 
    verifyPaymentByHost
  } = useRental();

  const isRoomScoped = Boolean(roomId);
  const invoices = roomId ? allInvoices.filter((inv) => inv.roomId === roomId) : allInvoices;

  const now = new Date();
  const defaultMonthYear = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  const [selectedInvoiceForQR, setSelectedInvoiceForQR] = useState<Invoice | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'paid'>('all');

  // Form State for manual invoice
  const [targetType, setTargetType] = useState<'single' | 'all'>('single');
  const [selectedRoomId, setSelectedRoomId] = useState(roomId || rooms[0]?.id || '');
  const [monthYear, setMonthYear] = useState(defaultMonthYear);
  const [elecStart, setElecStart] = useState(0);
  const [elecEnd, setElecEnd] = useState(0);
  const [waterStart, setWaterStart] = useState(0);
  const [waterEnd, setWaterEnd] = useState(0);
  const [customExtraFee, setCustomExtraFee] = useState(0);
  const [customExtraFeeReason, setCustomExtraFeeReason] = useState('');
  const [isAIProcessing, setIsAIProcessing] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const syncMetersForRoom = (roomId: string) => {
    const rm = rooms.find((r) => r.id === roomId) || rooms[0];
    if (!rm) {
      setElecStart(0);
      setElecEnd(0);
      setWaterStart(0);
      setWaterEnd(0);
      return;
    }
    const tel = telemetry[rm.id];
    const eS = rm.electricityMeterStart || 0;
    const wS = rm.waterMeterStart || 0;
    setSelectedRoomId(rm.id);
    setElecStart(eS);
    setElecEnd(tel?.currentKwh ?? eS);
    setWaterStart(wS);
    setWaterEnd(tel?.currentWaterM3 ?? wS);
  };

  const openManualModal = () => {
    if (roomId) setTargetType('single');
    syncMetersForRoom(roomId || selectedRoomId || rooms[0]?.id || '');
    setMonthYear(defaultMonthYear);
    setCustomExtraFee(0);
    setCustomExtraFeeReason('');
    setIsModalOpen(true);
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (filter === 'pending') return inv.status === 'pending';
    if (filter === 'paid') return inv.status === 'paid' || inv.status === 'verified_by_host';
    return true;
  });

  const handleCreateManual = (e: React.FormEvent) => {
    e.preventDefault();

    if (targetType === 'single') {
      const targetRoom = selectedRoomId || rooms[0]?.id;
      if (!targetRoom) {
        setActionFeedback({
          type: 'error',
          message: 'Chưa có phòng nào trong hệ thống! Vui lòng tạo phòng tại mục Quản lý phòng trọ trước khi tạo hóa đơn.',
        });
        setIsModalOpen(false);
        return;
      }
      if (Number(elecEnd) < Number(elecStart) || Number(waterEnd) < Number(waterStart)) {
        setActionFeedback({
          type: 'error',
          message: 'Chỉ số điện/nước cuối kỳ không được nhỏ hơn chỉ số đầu kỳ.',
        });
        return;
      }
      createManualInvoice({
        roomId: targetRoom,
        monthYear,
        extraFee: Number(customExtraFee) || 0,
        extraFeeReason: customExtraFeeReason.trim(),
        applyToAllRooms: false,
        electricityStart: Number(elecStart),
        electricityEnd: Number(elecEnd),
        waterStart: Number(waterStart),
        waterEnd: Number(waterEnd),
      });
      setActionFeedback({
        type: 'success',
        message: `Đã lập hóa đơn kỳ ${monthYear} và gửi thông báo kèm VietQR tới khách thuê.`,
      });
    } else {
      const occupiedCount = rooms.filter((r) => r.status === 'occupied').length;
      if (occupiedCount === 0) {
        setActionFeedback({
          type: 'error',
          message: 'Không có phòng nào đang có khách thuê để tạo hóa đơn hàng loạt.',
        });
        setIsModalOpen(false);
        return;
      }
      createManualInvoice({
        roomId: rooms[0]?.id || '',
        monthYear,
        extraFee: Number(customExtraFee) || 0,
        extraFeeReason: customExtraFeeReason.trim(),
        applyToAllRooms: true,
      });
      setActionFeedback({
        type: 'success',
        message: `Đã lập hóa đơn hàng loạt kỳ ${monthYear} cho ${occupiedCount} phòng đang thuê.`,
      });
    }

    setIsModalOpen(false);
    setTimeout(() => setActionFeedback(null), 5000);
  };

  const handleRunAIAuto = () => {
    setIsAIProcessing(true);
    setActionFeedback(null);
    setTimeout(() => {
      const res = generateAIInvoicesBatch();
      setIsAIProcessing(false);
      if (res.count > 0) {
        setActionFeedback({
          type: 'success',
          message: `AI đã lập thành công ${res.count} hóa đơn từ chỉ số điện nước thực tế (Tổng: ${res.totalSum.toLocaleString('vi-VN')} đ).`,
        });
      } else {
        setActionFeedback({
          type: 'error',
          message: 'Chưa thể lập hóa đơn AI: Cần có phòng đang thuê và đã cập nhật chỉ số điện/nước thực tế lớn hơn chỉ số đầu kỳ tại mục "Đồng hồ Điện Nước".',
        });
      }
      setTimeout(() => setActionFeedback(null), 6000);
    }, 600);
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center gap-4 ${isRoomScoped ? 'justify-end' : 'justify-between'}`}>
        {!isRoomScoped && (
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Quản lý Hóa đơn & Thu tiền
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi hóa đơn từng phòng, mã thanh toán VietQR và trạng thái đóng tiền
          </p>
        </div>
        )}

        <div className="flex items-center gap-2.5">
          {!isRoomScoped && (
          <button
            onClick={handleRunAIAuto}
            disabled={isAIProcessing}
            className="px-3.5 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 font-semibold text-xs flex items-center gap-1.5 transition-all shadow-2xs"
          >
            {isAIProcessing ? (
              <div className="w-3.5 h-3.5 border-2 border-teal-700 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-teal-600" />
            )}
            <span>AI Lập hóa đơn tự động</span>
          </button>
          )}

          <button
            onClick={openManualModal}
            className="px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{isRoomScoped ? 'Tạo hóa đơn cho phòng này' : 'Tạo hóa đơn thủ công'}</span>
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {actionFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="font-medium">{actionFeedback.message}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            filter === 'all'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Tất cả ({invoices.length})
        </button>
        <button
          onClick={() => setFilter('pending')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            filter === 'pending'
              ? 'bg-amber-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Chờ thanh toán ({invoices.filter(i => i.status === 'pending').length})
        </button>
        <button
          onClick={() => setFilter('paid')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            filter === 'paid'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Đã thanh toán ({invoices.filter(i => i.status !== 'pending').length})
        </button>
      </div>

      {/* Invoices List */}
      <div className="space-y-3">
        {filteredInvoices.length === 0 && (
          <div className="p-8 text-center bg-white rounded-2xl border border-slate-200/90 text-slate-400 text-xs">
            {isRoomScoped ? 'Phòng này chưa có hóa đơn nào.' : 'Chưa có hóa đơn nào.'}
          </div>
        )}
        {filteredInvoices.map((inv) => (
          <div
            key={inv.id}
            className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <span className="font-bold text-slate-900 text-sm">
                  {inv.roomNumber} · {inv.tenantName}
                </span>
                <span className="text-slate-400 font-mono text-[11px]">
                  ({inv.invoiceCode})
                </span>
                {inv.aiGenerated && (
                  <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-medium border border-teal-200">
                    AI Auto
                  </span>
                )}
                {inv.isRentPrepaid && (
                  <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-medium border border-purple-200">
                    Đã trả trước tiền phòng
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-slate-500 text-[11px]">
                <span>Tháng: <strong className="text-slate-700">{inv.monthYear}</strong></span>
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-500" />
                  Điện: {inv.electricityUsed} kWh ({inv.electricityTotal.toLocaleString('vi-VN')} đ)
                </span>
                <span className="flex items-center gap-1">
                  <Droplet className="w-3 h-3 text-blue-500" />
                  Nước: {inv.waterUsed} m³ ({inv.waterTotal.toLocaleString('vi-VN')} đ)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="text-right">
                <div className="text-base font-bold text-slate-900 font-mono">
                  {inv.totalAmount.toLocaleString('vi-VN')} đ
                </div>
                <div className="text-[10px]">
                  {inv.status === 'pending' ? (
                    <span className="text-amber-600 font-semibold flex items-center gap-1 justify-end">
                      <Clock className="w-3 h-3" /> Chưa thanh toán
                    </span>
                  ) : inv.status === 'verified_by_host' ? (
                    <span className="text-emerald-700 font-semibold flex items-center gap-1 justify-end">
                      <CheckCircle2 className="w-3 h-3" /> Đã duyệt thu
                    </span>
                  ) : (
                    <span className="text-blue-700 font-semibold flex items-center gap-1 justify-end">
                      <FileCheck className="w-3 h-3" /> Khách báo đã CK
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedInvoiceForQR(inv)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                  title="Mã QR nhận tiền gửi cho khách thuê"
                >
                  <QrCode className="w-3.5 h-3.5 text-teal-600" />
                  <span>Mã QR thu tiền</span>
                </button>

                {inv.status !== 'verified_by_host' && (
                  <button
                    onClick={() => verifyPaymentByHost(inv.id)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Duyệt đã thu tiền</span>
                  </button>
                )}
              </div>
            </div>

          </div>
        ))}
      </div>

      {/* Manual Create Modal */}
      {isModalOpen && (
        <div data-nested-modal className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-lg bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Tạo Hóa Đơn Mới{isRoomScoped ? ` — ${rooms.find((r) => r.id === roomId)?.roomNumber ?? ''}` : ''}</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateManual} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                {!isRoomScoped && (
                <div className="space-y-1">
                  <label className="text-slate-700 font-semibold">Hình thức:</label>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 outline-none"
                  >
                    <option value="single">Tạo cho 1 phòng</option>
                    <option value="all">Tạo hàng loạt cho cả dãy</option>
                  </select>
                </div>
                )}

                <div className="space-y-1">
                  <label className="text-slate-700 font-semibold">Kỳ hóa đơn:</label>
                  <input
                    type="text"
                    required
                    value={monthYear}
                    onChange={(e) => setMonthYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 outline-none"
                  />
                </div>
              </div>

              {targetType === 'single' && !isRoomScoped && (
                <div className="space-y-1">
                  <label className="text-slate-700 font-semibold">Chọn phòng:</label>
                  {rooms.length === 0 ? (
                    <div className="p-3 bg-amber-50 text-amber-800 rounded-xl text-xs font-medium border border-amber-200">
                      ⚠️ Chưa có phòng nào trong hệ thống. Vui lòng tạo phòng tại mục Quản lý phòng trọ trước khi tạo hóa đơn.
                    </div>
                  ) : (
                    <select
                      value={selectedRoomId || rooms[0]?.id}
                      onChange={(e) => syncMetersForRoom(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 outline-none font-semibold"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.roomNumber} ({r.basePrice.toLocaleString('vi-VN')} đ/tháng)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {targetType === 'single' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-slate-700 font-semibold">Số điện đầu - cuối (kWh):</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.1"
                        value={elecStart}
                        onChange={(e) => setElecStart(Number(e.target.value))}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={elecEnd}
                        onChange={(e) => setElecEnd(Number(e.target.value))}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-slate-700 font-semibold">Số nước đầu - cuối (m³):</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.1"
                        value={waterStart}
                        onChange={(e) => setWaterStart(Number(e.target.value))}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={waterEnd}
                        onChange={(e) => setWaterEnd(Number(e.target.value))}
                        className="w-1/2 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                  Hệ thống sẽ tự động lấy chỉ số đầu kỳ của từng phòng và chỉ số thực tế mới nhất đã lưu trong mục <strong>Đồng hồ Điện Nước</strong> để tính cho tất cả phòng đang thuê.
                </div>
              )}

              {/* Chi phí phát sinh (nếu có) */}
              <div className="p-3 bg-amber-50/50 border border-amber-200/60 rounded-xl space-y-2">
                <label className="text-amber-900 font-bold flex items-center gap-1.5">
                  ⚡ Khoản phát sinh thêm (nếu có)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-600 font-semibold">Lý do phát sinh:</span>
                    <input
                      type="text"
                      value={customExtraFeeReason}
                      onChange={(e) => setCustomExtraFeeReason(e.target.value)}
                      placeholder="VD: Sửa ống nước, Thay khóa, Gửi xe thêm..."
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-900 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-600 font-semibold">Số tiền (VNĐ):</span>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={customExtraFee}
                      onChange={(e) => setCustomExtraFee(Number(e.target.value))}
                      placeholder="0"
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-900 text-xs font-mono font-bold text-amber-700"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-amber-700 italic">
                  * Khi bấm tạo, hệ thống sẽ lập hóa đơn kèm khoản phát sinh này và <strong>gửi thông báo kèm VietQR liền tức thì</strong> cho khách (hoặc toàn dãy nếu chọn tất cả).
                </p>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-2xs"
                >
                  Tạo và gửi VietQR
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VietQR Modal */}
      {selectedInvoiceForQR && (
        <VietQRModal
          invoice={selectedInvoiceForQR}
          mode="landlord"
          onClose={() => setSelectedInvoiceForQR(null)}
        />
      )}

    </div>
  );
};
