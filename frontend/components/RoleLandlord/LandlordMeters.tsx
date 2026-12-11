import React, { useState } from 'react';
import { useRental } from '../../context/RentalContext';
import { RealtimeTelemetry, Room } from '../../types';
import { 
  Zap, 
  Droplet, 
  Activity,
  Edit3,
  X,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export const LandlordMeters: React.FC<{ roomId?: string }> = ({ roomId }) => {
  const { rooms: allRooms, telemetry, updateRoomMeterReading } = useRental();
  const isRoomScoped = Boolean(roomId);
  const rooms = roomId ? allRooms.filter((r) => r.id === roomId) : allRooms;

  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [inputKwh, setInputKwh] = useState<string>('');
  const [inputWater, setInputWater] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const roomIds = new Set(rooms.map((r) => r.id));
  const telList = (Object.values(telemetry) as RealtimeTelemetry[]).filter((t) => roomIds.has(t.roomId));
  const totalCurrentWatts = telList.reduce((acc, t) => acc + (t.powerWatts || 0), 0);
  const totalWaterLpm = telList.reduce((acc, t) => acc + (t.waterFlowRateLpm || 0), 0);

  const openEditModal = (room: Room) => {
    const tel = telemetry[room.id];
    setEditingRoom(room);
    setInputKwh(String(tel?.currentKwh ?? room.electricityMeterStart ?? 0));
    setInputWater(String(tel?.currentWaterM3 ?? room.waterMeterStart ?? 0));
    setFormError(null);
  };

  const handleSaveReading = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;

    const kwhVal = Number(inputKwh);
    const waterVal = Number(inputWater);

    if (Number.isNaN(kwhVal) || Number.isNaN(waterVal) || kwhVal < 0 || waterVal < 0) {
      setFormError('Chỉ số điện và nước phải là số không âm hợp lệ.');
      return;
    }

    if (kwhVal < editingRoom.electricityMeterStart) {
      setFormError(`Chỉ số điện mới (${kwhVal}) không được nhỏ hơn chỉ số đầu kỳ (${editingRoom.electricityMeterStart} kWh).`);
      return;
    }

    if (waterVal < editingRoom.waterMeterStart) {
      setFormError(`Chỉ số nước mới (${waterVal}) không được nhỏ hơn chỉ số đầu kỳ (${editingRoom.waterMeterStart} m³).`);
      return;
    }

    updateRoomMeterReading(editingRoom.id, kwhVal, waterVal);
    setSavedNotice(`Đã lưu chỉ số thực tế phòng ${editingRoom.roomNumber} (${kwhVal} kWh · ${waterVal} m³) vào CSDL.`);
    setEditingRoom(null);
    setTimeout(() => setSavedNotice(null), 5000);
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      {!isRoomScoped && (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Đồng hồ Điện Nước
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi và cập nhật chỉ số điện nước thực tế từng phòng (dữ liệu dùng cho AI lập hóa đơn)
          </p>
        </div>

        <div className="flex items-center gap-4 bg-white px-4 py-2.5 rounded-2xl border border-slate-200 shadow-2xs">
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Tổng tải điện dãy:</div>
            <div className="font-mono font-bold text-amber-600 text-sm">{totalCurrentWatts.toFixed(0)} W</div>
          </div>
          <div className="h-6 w-px bg-slate-200" />
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Lưu lượng nước:</div>
            <div className="font-mono font-bold text-blue-600 text-sm">{totalWaterLpm.toFixed(1)} L/phút</div>
          </div>
        </div>
      </div>
      )}

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium">{savedNotice}</span>
        </div>
      )}

      {/* Grid of rooms telemetry */}
      {rooms.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200/80 shadow-2xs space-y-3 max-w-lg mx-auto">
          <Activity className="w-10 h-10 text-amber-500 mx-auto" />
          <h3 className="font-bold text-slate-800 text-base">Chưa có phòng nào trong hệ thống</h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            Chủ trọ chưa tạo danh sách phòng. Vui lòng vào mục <strong>"Quản lý Phòng"</strong> để khởi tạo phòng trọ trước khi theo dõi đồng hồ điện nước.
          </p>
        </div>
      ) : (
        <div className={isRoomScoped ? 'grid grid-cols-1 gap-5' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5'}>
          {rooms.map((room) => {
            const existingTel = telemetry[room.id];
            const tel: RealtimeTelemetry = existingTel || {
              roomId: room.id,
              currentKwh: room.electricityMeterStart || 0,
              currentWaterM3: room.waterMeterStart || 0,
              voltage: 220.0,
              currentAmps: 0,
              powerWatts: 0,
              waterFlowRateLpm: 0,
              lastTelemetryPing: 'Chưa ghi chỉ số',
              dailyKwhTrend: [],
              dailyWaterTrend: [],
            };

            const usedKwh = Math.max(0, tel.currentKwh - (room.electricityMeterStart || 0));
            const usedWater = Math.max(0, tel.currentWaterM3 - (room.waterMeterStart || 0));
            const isHighPower = tel.powerWatts > 2000;

            return (
              <div
                key={room.id}
                className={`p-5 rounded-2xl bg-white border transition-all space-y-4 shadow-2xs ${
                  isHighPower ? 'border-amber-300 ring-2 ring-amber-100' : 'border-slate-200/90'
                }`}
              >
                {/* Card top */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-base">{room.roomNumber}</h3>
                      <span className="text-xs text-slate-400 font-medium">Tầng {room.floor}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {room.status === 'occupied' ? `Đang thuê${room.currentTenantName ? ` (${room.currentTenantName})` : ''}` : 'Phòng trống'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                      existingTel
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : 'text-slate-600 bg-slate-50 border-slate-200'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${existingTel ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      <span>{existingTel ? 'Đã ghi số' : 'Mặc định'}</span>
                    </span>
                  </div>
                </div>

                {/* Electricity & Water stats */}
                <div className="grid grid-cols-2 gap-3">
                  
                  {/* Electricity */}
                  <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-100 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                      <Zap className="w-3.5 h-3.5 text-amber-600" />
                      <span>Điện kế</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-slate-900">
                      {tel.currentKwh.toFixed(1)} <span className="text-[10px] text-slate-500 font-normal">kWh</span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Đầu kỳ: <span className="font-mono">{room.electricityMeterStart || 0}</span> · Tiêu thụ: <strong className="text-slate-800 font-mono">{usedKwh.toFixed(1)}</strong> kWh
                    </div>
                    <div className="text-[10px] text-amber-700 font-mono pt-1 border-t border-amber-100">
                      Tải: {tel.powerWatts.toFixed(0)} W ({tel.currentAmps.toFixed(1)} A)
                    </div>
                  </div>

                  {/* Water */}
                  <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                      <Droplet className="w-3.5 h-3.5 text-blue-600" />
                      <span>Đồng hồ nước</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-slate-900">
                      {tel.currentWaterM3.toFixed(1)} <span className="text-[10px] text-slate-500 font-normal">m³</span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Đầu kỳ: <span className="font-mono">{room.waterMeterStart || 0}</span> · Tiêu thụ: <strong className="text-slate-800 font-mono">{usedWater.toFixed(1)}</strong> m³
                    </div>
                    <div className="text-[10px] text-blue-700 font-mono pt-1 border-t border-blue-100">
                      Chảy: {tel.waterFlowRateLpm.toFixed(1)} L/p
                    </div>
                  </div>

                </div>

                {/* Footer action */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-[10px] text-slate-400 font-mono truncate max-w-[160px]" title={tel.lastTelemetryPing}>
                    Cập nhật: {tel.lastTelemetryPing}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditModal(room)}
                    className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Cập nhật chỉ số</span>
                  </button>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* Update Meter Reading Modal */}
      {editingRoom && (
        <div data-nested-modal className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Ghi chỉ số điện nước — {editingRoom.roomNumber}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Chỉ số sẽ được lưu vào bảng <code className="font-mono text-teal-700">chi_so</code> trên Supabase SQL
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveReading} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-700 font-semibold flex items-center justify-between">
                  <span>Chỉ số điện mới (kWh):</span>
                  <span className="text-[11px] text-slate-400 font-mono">Đầu kỳ: {editingRoom.electricityMeterStart || 0} kWh</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={inputKwh}
                  onChange={(e) => setInputKwh(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 font-mono font-bold outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-700 font-semibold flex items-center justify-between">
                  <span>Chỉ số nước mới (m³):</span>
                  <span className="text-[11px] text-slate-400 font-mono">Đầu kỳ: {editingRoom.waterMeterStart || 0} m³</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={inputWater}
                  onChange={(e) => setInputWater(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 font-mono font-bold outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRoom(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-2xs"
                >
                  Lưu chỉ số thực tế
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
