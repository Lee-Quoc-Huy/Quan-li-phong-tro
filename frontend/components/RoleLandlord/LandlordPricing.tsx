import React, { useState, useEffect } from 'react';
import { LandlordGoogleSheets } from './LandlordGoogleSheets';
import { useRental } from '../../context/RentalContext';
import { maxRoomPhotoBytes, roomPhotoTypes, roomPhotoUploadConfigured, uploadRoomPhoto } from '../../lib/roomPhotos';
import { 
  DollarSign, 
  Zap, 
  Droplet, 
  Wifi, 
  Check, 
  Send, 
  Bell, 
  Table, 
  AlertCircle, 
  Building, 
  MapPin,
} from 'lucide-react';

export const LandlordPricing: React.FC = () => {
  const { 
    settings,
    isSupabaseConnected,
    updatePricing, 
    notifications, 
    broadcastNotice
  } = useRental();

  const [houseName, setHouseName] = useState(settings.houseName || '');
  const [houseAddress, setHouseAddress] = useState(settings.houseAddress || '');
  const [coverChange, setCoverChange] = useState<File | string | null>();
  const [coverPreview, setCoverPreview] = useState('');
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingError, setPricingError] = useState('');
  const [electricityRate, setElectricityRate] = useState(settings.electricityRate);
  const [waterRate, setWaterRate] = useState(settings.waterRate);
  const [garbageFee, setGarbageFee] = useState(settings.garbageFee);
  const [internetFee, setInternetFee] = useState(settings.internetFee);
  const [serviceFee, setServiceFee] = useState(settings.serviceFee);

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [noticeSentSuccess, setNoticeSentSuccess] = useState(false);

  useEffect(() => {
    setHouseName(settings.houseName || '');
    setHouseAddress(settings.houseAddress || '');
    setElectricityRate(settings.electricityRate);
    setWaterRate(settings.waterRate);
    setGarbageFee(settings.garbageFee);
    setInternetFee(settings.internetFee);
    setServiceFee(settings.serviceFee);
  }, [settings]);

  useEffect(() => {
    if (!(coverChange instanceof File)) {
      setCoverPreview(coverChange === undefined ? settings.houseCoverUrl || '' : coverChange || '');
      return;
    }
    const url = URL.createObjectURL(coverChange);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverChange, settings.houseCoverUrl]);

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPricing) return;
    setSavingPricing(true);
    setPricingError('');
    setSaveSuccess(false);
    try {
      let coverUrl = coverChange;
      if (coverUrl instanceof File) {
        coverUrl = await uploadRoomPhoto(coverUrl);
        setCoverChange(coverUrl);
      }
      const saved = await updatePricing({
        houseName: houseName.trim() || settings.houseName,
        houseAddress: houseAddress.trim(),
        electricityRate: Number(electricityRate),
        waterRate: Number(waterRate),
        garbageFee: Number(garbageFee),
        internetFee: Number(internetFee),
        serviceFee: Number(serviceFee),
        ...(coverUrl !== undefined ? { houseCoverUrl: coverUrl } : {}),
      });
      if (!saved) throw new Error('Chưa đồng bộ xong thông tin dãy trọ với Supabase. Hãy thử lưu lại.');
      setCoverChange(undefined);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      setPricingError(error instanceof Error ? error.message : 'Chưa lưu được thông tin dãy trọ. Hãy thử lại.');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleSendNotice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim()) return;
    broadcastNotice(noticeTitle.trim(), noticeBody.trim(), 'normal');
    setNoticeTitle('');
    setNoticeBody('');
    setNoticeSentSuccess(true);
    setTimeout(() => setNoticeSentSuccess(false), 3000);
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Giá, Thông báo & Tích Hợp Google Sheet
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Thiết lập đơn giá dịch vụ điện nước, kết nối Google Apps Script và phát tin tức
          </p>
        </div>
      </div>

      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Đã lưu bảng giá mới! Khách thuê đã được tự động thông báo.</span>
        </div>
      )}

      {noticeSentSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Đã phát sóng thông báo tới toàn bộ người thuê trọ!</span>
        </div>
      )}

      <LandlordGoogleSheets />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Pricing Configuration Form */}
        <form onSubmit={handleSavePricing} className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs space-y-4 text-xs">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2 pb-2 border-b border-slate-100">
            <Building className="w-4 h-4 text-teal-600" />
            Thông Tin Dãy Trọ & Biểu Phí Dịch Vụ
          </h2>

          <fieldset disabled={savingPricing} className="min-w-0 space-y-4">
          <div className="space-y-3 p-3 bg-teal-50/50 rounded-xl border border-teal-100">
            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Tên Dãy Trọ của bạn:</label>
              <input
                type="text"
                required
                value={houseName}
                onChange={(e) => setHouseName(e.target.value)}
                placeholder="Ví dụ: Trọ 1, Nhà Trọ Hoa Mai, ..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-teal-300 text-slate-900 font-semibold outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="house-cover" className="block font-semibold text-slate-700">Ảnh bìa dãy trọ</label>
              <p id="house-cover-help" className="text-slate-600">
                {isSupabaseConnected && roomPhotoUploadConfigured
                  ? 'Ảnh JPG, PNG hoặc WebP tối đa 8 MB. Ảnh này hiển thị trên trang tìm dãy trọ.'
                  : 'Cần kết nối Supabase và Cloudinary để thêm ảnh bìa.'}
              </p>
              {coverPreview && <img src={coverPreview} alt="Ảnh bìa dãy trọ" className="aspect-video w-full rounded-xl object-cover" />}
              <input id="house-cover" type="file" accept={roomPhotoTypes.join(',')} aria-describedby="house-cover-help"
                disabled={!isSupabaseConnected || !roomPhotoUploadConfigured}
                className="block min-h-11 w-full rounded-xl border border-teal-200 bg-white p-2 file:mr-2 file:rounded-lg file:border-0 file:bg-teal-50 file:p-2 file:font-semibold file:text-teal-900 disabled:opacity-60"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) return;
                  if (!roomPhotoTypes.includes(file.type) || file.size === 0 || file.size > maxRoomPhotoBytes) {
                    setPricingError('Chọn ảnh JPG, PNG hoặc WebP tối đa 8 MB.');
                    return;
                  }
                  setPricingError('');
                  setCoverChange(file);
                }}
              />
              {coverPreview && <button type="button" onClick={() => setCoverChange(null)} className="min-h-11 font-semibold text-rose-700 hover:underline">Gỡ ảnh bìa</button>}
            </div>
            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Địa chỉ Dãy Trọ:</label>
              <input
                type="text"
                value={houseAddress}
                onChange={(e) => setHouseAddress(e.target.value)}
                placeholder="Số 123 Đường Số 1, Quận 9, TP.HCM"
                className="w-full px-3 py-2 rounded-xl bg-white border border-teal-200 text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Giá Điện (VNĐ / kWh):</label>
              <input
                type="number"
                step={100}
                required
                value={electricityRate}
                onChange={(e) => setElectricityRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Giá Nước (VNĐ / m³):</label>
              <input
                type="number"
                step={1000}
                required
                value={waterRate}
                onChange={(e) => setWaterRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Wifi Internet / phòng:</label>
              <input
                type="number"
                step={10000}
                required
                value={internetFee}
                onChange={(e) => setInternetFee(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Rác & Vệ sinh / phòng:</label>
              <input
                type="number"
                step={5000}
                required
                value={garbageFee}
                onChange={(e) => setGarbageFee(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900 outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-slate-700 font-semibold block">Phí quản lý & dịch vụ chung / phòng:</label>
            <input
              type="number"
              step={5000}
              required
              value={serviceFee}
              onChange={(e) => setServiceFee(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900 outline-none"
            />
          </div>

          </fieldset>
          {pricingError && <p role="alert" className="text-sm text-rose-700">{pricingError}</p>}
          <div className="pt-2">
            <button
              type="submit"
              disabled={savingPricing}
              className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-2xs transition-all"
            >
              {savingPricing ? 'Đang lưu thông tin…' : 'Lưu & Cập Nhật Biểu Phí'}
            </button>
          </div>
        </form>

        {/* Broadcast Notice Form & History */}
        <div className="p-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs space-y-4 text-xs">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2 pb-2 border-b border-slate-100">
            <Bell className="w-4 h-4 text-teal-600" />
            Gửi Thông Báo Tới Khách Thuê
          </h2>

          <form onSubmit={handleSendNotice} className="space-y-3">
            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Tiêu đề thông báo:</label>
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder="vd: Lịch cắt điện bảo trì ngày 15/08..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-700 font-semibold block">Nội dung chi tiết:</label>
              <textarea
                rows={3}
                required
                value={noticeBody}
                onChange={(e) => setNoticeBody(e.target.value)}
                placeholder="Nhập nội dung gửi tới điện thoại của toàn bộ khách thuê..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-2xs transition-all flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Phát sóng thông báo ngay</span>
            </button>
          </form>

          {/* History */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="font-semibold text-slate-800">Lịch sử thông báo gần đây:</div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {notifications.slice(0, 3).map((n) => (
                <div key={n.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-0.5">
                  <div className="flex items-center justify-between font-semibold text-slate-900 text-xs">
                    <span>{n.title}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{n.timestamp}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-1">{n.message}</p>
                </div>
              ))}
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};

