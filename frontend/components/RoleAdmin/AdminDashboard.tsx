import React, { useEffect, useRef, useState } from 'react';
import { useRental } from '../../context/RentalContext';
import { DEFAULT_FEATURE_FLAGS } from '../../mockData';
import type { Room, SystemFeatureFlags, User } from '../../types';
import { AdminAnalytics, type AnalyticsCluster } from './AdminAnalytics';
import { 
  Shield, 
  Users, 
  Building, 
  DollarSign, 
  ShieldAlert, 
  RefreshCw,
  Lock, 
  Unlock, 
  Check, 
  AlertTriangle,
  Sliders,
  ToggleLeft,
  ToggleRight,
  Zap,
  Droplets,
  FileText,
  CreditCard,
  FileCheck,
  Wrench,
  Sheet,
  MessageSquareWarning,
  Bell,
  Key,
  ShieldCheck,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  Layers,
  Trash2,
  Database,
} from 'lucide-react';

export const AdminDashboard: React.FC<{ onOpenApprovals: () => void }> = ({ onOpenApprovals }) => {
  const { 
    users, 
    currentUser,
    rooms, 
    invoices, 
    issues, 
    complaints,
    securityLogs, 
    settings, 
    updateFeatureFlags,
    triggerEmergencyAlarm, 
    dismissEmergencyAlarm,
    toggleUserLock,
    deleteUser,
    deleteAllNonAdminUsers,
    resolveComplaint,
    resetAllData,
    isSupabaseConnected 
  } = useRental();

  const [activeTab, setActiveTab] = useState<'overview' | 'features' | 'users' | 'complaints' | 'system'>('overview');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [searchUser, setSearchUser] = useState('');
  const [accountRole, setAccountRole] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [accountLandlord, setAccountLandlord] = useState('');
  const [accountCluster, setAccountCluster] = useState('');
  const [analyticsClusters, setAnalyticsClusters] = useState<AnalyticsCluster[]>([]);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const landlords = users.filter((u) => u.role === 'landlord');
  const tenants = users.filter((u) => u.role === 'tenant');
  const roomById = new Map<string, Room>(rooms.map((room: Room) => [room.id, room]));
  const tenantOwner = (tenant: User) => tenant.landlordId || roomById.get(tenant.roomId ?? '')?.landlordId;
  const search = searchUser.trim().toLocaleLowerCase('vi');
  const matches = (user: User) => (!accountStatus || user.status === accountStatus)
    && [user.name, user.email, user.phone, user.hostCode, user.houseName].some((text) => (text ?? '').toLocaleLowerCase('vi').includes(search));
  const selectedCluster = analyticsClusters.find((cluster) => cluster.id === accountCluster);
  const visibleLandlords = landlords.filter((landlord: User) => (!accountLandlord || landlord.id === accountLandlord)
    && (!selectedCluster || landlord.id === selectedCluster.landlordId));
  const clusterTenants = tenants.filter((tenant: User) => !selectedCluster || roomById.get(tenant.roomId ?? '')?.clusterId === selectedCluster.id);
  const accountMatchCount = (accountRole === 'tenant' ? 0 : visibleLandlords.filter(matches).length)
    + (accountRole === 'landlord' ? 0 : clusterTenants.filter((tenant: User) => matches(tenant)
      && (accountLandlord === 'unassigned' ? !tenantOwner(tenant) : !accountLandlord || tenantOwner(tenant) === accountLandlord)).length);
  const nonAdminCount = landlords.length + tenants.length;
  const displayRooms = landlords.length === 0 ? [] : rooms.filter((r) => landlords.some((l) => l.id === r.landlordId));
  const totalVolume = invoices.reduce((acc, i) => acc + i.totalAmount, 0);

  // Selected landlord for feature flags tab
  const [selectedLandlordId, setSelectedLandlordId] = useState<string>('');

  const activeLandlord = landlords.find((landlord) => landlord.id === selectedLandlordId);
  const activeLandlordId = activeLandlord?.id ?? '';
  const [savedFlags, setSavedFlags] = useState<{ target: string; values: Partial<SystemFeatureFlags> }>();
  const flags = { ...DEFAULT_FEATURE_FLAGS, ...(savedFlags?.target === activeLandlordId ? savedFlags.values : {}) };
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function runAction(action: () => Promise<unknown>, success: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setActionError('');
    setStatusMessage(null);
    try {
      await action();
      setStatusMessage(success);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Thao tác chưa hoàn tất. Vui lòng kiểm tra lại.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (activeTab !== 'features' || !isSupabaseConnected) return;
    let cancelled = false;
    setActionError('');
    setSavedFlags(undefined);
    void updateFeatureFlags({}, activeLandlordId || undefined).then((values) => {
      if (!cancelled) setSavedFlags({ target: activeLandlordId, values });
    }).catch((error: Error) => {
      if (!cancelled) setActionError(error.message);
    });
    return () => { cancelled = true; };
  }, [activeLandlordId, activeTab, isSupabaseConnected, updateFeatureFlags]);

  const featureActionsDisabled = busy || savedFlags?.target !== activeLandlordId;
  const saveFlags = (changes: Partial<SystemFeatureFlags>) => void runAction(async () => {
    const values = await updateFeatureFlags(changes, activeLandlordId || undefined);
    setSavedFlags({ target: activeLandlordId, values });
  }, 'Đã lưu cấu hình tính năng trên Supabase.');

  const handleToggle = (key: keyof SystemFeatureFlags) => saveFlags({ [key]: !flags[key] });
  const applyPreset = (type: 'all' | 'starter' | 'security_only') => {
    let presetFlags: Partial<SystemFeatureFlags> = {};
    if (type === 'all') {
      presetFlags = {
        enableIoTMeters: true,
        enableAutoBilling: true,
        enableVietQR: true,
        enableDigitalContracts: true,
        enableIssueTickets: true,
        enableGoogleSheetSync: true,
        enableComplaints: true,
        enableEmergencyAlarm: true,
      };
    } else if (type === 'starter') {
      presetFlags = {
        enableIoTMeters: true,
        enableAutoBilling: true,
        enableVietQR: true,
        enableDigitalContracts: true,
        enableIssueTickets: true,
        enableGoogleSheetSync: false,
        enableComplaints: true,
        enableEmergencyAlarm: false,
      };
    } else if (type === 'security_only') {
      presetFlags = {
        enableIoTMeters: false,
        enableAutoBilling: false,
        enableVietQR: false,
        enableDigitalContracts: false,
        enableIssueTickets: true,
        enableGoogleSheetSync: false,
        enableComplaints: true,
        enableEmergencyAlarm: true,
      };
    }

    saveFlags(presetFlags);
  };

  const featureList: Array<{
    key: keyof SystemFeatureFlags;
    name: string;
    description: string;
    category: 'iot_security' | 'billing_ops' | 'services';
    icon: React.ReactNode;
    color: string;
  }> = [
    {
      key: 'enableIoTMeters',
      name: 'Đo điện nước thời gian thực & Cảnh báo AI',
      description: 'Thu thập chỉ số kWh điện và m³ nước liên tục, vẽ biểu đồ tiêu thụ theo giờ và phát hiện rò rỉ hoặc quá tải.',
      category: 'iot_security',
      icon: <Zap className="w-5 h-5" />,
      color: 'text-amber-600 bg-amber-50 border-amber-200',
    },
    {
      key: 'enableAutoBilling',
      name: 'Tự động tính toán & Lập hóa đơn AI',
      description: 'Tự động chốt số điện nước ngày 25 hàng tháng, tính thành tiền theo đơn giá và xuất hóa đơn chi tiết cho từng phòng.',
      category: 'billing_ops',
      icon: <FileText className="w-5 h-5" />,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    },
    {
      key: 'enableVietQR',
      name: 'Cổng thanh toán quét mã VietQR Napas',
      description: 'Sinh mã QR chuyển khoản ngân hàng động kèm sẵn số tiền và nội dung hóa đơn để khách thuê chuyển khoản tức thì.',
      category: 'billing_ops',
      icon: <CreditCard className="w-5 h-5" />,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    },
    {
      key: 'enableDigitalContracts',
      name: 'Hợp đồng thuê điện tử & Chữ ký số',
      description: 'Quản lý thời hạn thuê phòng, tiền đặt cọc, thanh toán trả trước và điều khoản cam kết số hóa giữa hai bên.',
      category: 'billing_ops',
      icon: <FileCheck className="w-5 h-5" />,
      color: 'text-purple-600 bg-purple-50 border-purple-200',
    },
    {
      key: 'enableIssueTickets',
      name: 'Phiếu báo hỏng & Sửa chữa kỹ thuật',
      description: 'Khách thuê gửi yêu cầu sửa chữa (điện, nước, điều hòa, khóa cửa) kèm ảnh chụp; chủ trọ tiếp nhận và cập nhật tiến độ.',
      category: 'services',
      icon: <Wrench className="w-5 h-5" />,
      color: 'text-orange-600 bg-orange-50 border-orange-200',
    },
    {
      key: 'enableGoogleSheetSync',
      name: 'Đồng bộ Google Sheets & Apps Script Webhook',
      description: 'Tự động đẩy danh sách khách thuê, hóa đơn và phòng trọ sang bảng tính Google Sheets của chủ nhà.',
      category: 'services',
      icon: <Sheet className="w-5 h-5" />,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    },
    {
      key: 'enableComplaints',
      name: 'Kênh phản ánh vi phạm & Tiếng ồn',
      description: 'Cho phép cư dân gửi phản ánh tranh chấp, ồn ào hoặc góp ý lên trực tiếp ban quản trị và chủ trọ.',
      category: 'services',
      icon: <MessageSquareWarning className="w-5 h-5" />,
      color: 'text-rose-600 bg-rose-50 border-rose-200',
    },
    {
      key: 'enableEmergencyAlarm',
      name: 'Báo động an ninh khẩn cấp',
      description: 'Hệ thống chuông báo động diện rộng khi xảy ra sự cố đột nhập, cháy nổ hoặc cảnh báo an ninh toàn khu trọ.',
      category: 'iot_security',
      icon: <ShieldAlert className="w-5 h-5" />,
      color: 'text-rose-600 bg-rose-50 border-rose-200',
    },
  ];

  const activeFlagsCount = Object.values(flags).filter(Boolean).length;

  return (
    <div className="space-y-6">
      
      {/* Top Banner */}
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-[radial-gradient(ellipse_at_top_right,#287558,transparent_58%),linear-gradient(115deg,#102f24,#0c4b37)] p-5 text-white sm:p-8">
        <div>
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl">Quản trị hệ thống</h1>
          <p className="mt-2 max-w-[55ch] text-sm text-emerald-50 sm:text-base">Theo dõi phòng, tài khoản và cấu hình tính năng cho từng chủ trọ.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {isSupabaseConnected ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-300">
                <Database className="w-3 h-3 text-emerald-600" />
                CSDL Supabase: Đã xác thực Role
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-medium border border-slate-300">
                <Database className="w-3 h-3 text-slate-500" />
                CSDL: Nội bộ (Chờ kết nối Supabase)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenApprovals} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-lime-200 px-4 text-sm font-bold text-emerald-950 hover:bg-lime-100">
            Xem hồ sơ chờ duyệt <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <button
            onClick={() => setShowSqlModal(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/35 px-3 text-xs font-bold text-white hover:bg-white/15"
          >
            <Database className="size-3.5" aria-hidden="true" /> Mã SQL
          </button>

          {settings.adminAlarmReason ? (
            <button
              disabled={busy} onClick={() => void runAction(dismissEmergencyAlarm, 'Đã tắt báo động toàn hệ thống.')}
              className="min-h-11 rounded-xl bg-slate-100 px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-200"
            >
              Tắt Báo Động
            </button>
          ) : (
            <button
              disabled={busy} onClick={() => {
                const text = window.prompt('Nhập lý do kích hoạt báo động toàn hệ thống:', 'Cảnh báo an ninh toàn khu vực từ Ban Quản Trị!');
                if (text?.trim()) void runAction(() => triggerEmergencyAlarm(text), 'Đã gửi báo động toàn hệ thống.');
              }}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800"
            >
              <ShieldAlert className="w-4 h-4" /> Báo Động Khẩn Cấp
            </button>
          )}
        </div>
      </header>

      {busy && <p role="status" className="text-sm text-slate-600">Đang cập nhật Supabase…</p>}
      {actionError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{actionError}</p>}
      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          <span className="font-semibold">{statusMessage}</span>
        </div>
      )}

      {/* Metric Cards */}
      {activeTab !== 'overview' && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        
        <div className="min-w-0 space-y-2 rounded-2xl border border-emerald-950/10 bg-white p-3 shadow-2xs sm:p-4">
          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">
              {activeFlagsCount} / {featureList.length}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium">
              Tính năng đang được BẬT cho dãy trọ
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-2 rounded-2xl border border-emerald-950/10 bg-white p-3 shadow-2xs sm:p-4">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">
              {displayRooms.length} phòng
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium">
              {displayRooms.filter(r => r.status === 'occupied').length} phòng đang có khách ở
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-2 rounded-2xl border border-emerald-950/10 bg-white p-3 shadow-2xs sm:p-4">
          <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900 tracking-tight">
              {nonAdminCount} tài khoản
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium">
              {landlords.length} Chủ trọ • {tenants.length} Khách thuê
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-2 rounded-2xl border border-emerald-950/10 bg-white p-3 shadow-2xs sm:p-4">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold tracking-tight text-slate-900 [overflow-wrap:anywhere] sm:text-2xl">
              {totalVolume.toLocaleString('vi-VN')} đ
            </div>
            <div className="text-xs text-slate-500 mt-1 font-medium">
              Tổng sản lượng hóa đơn phát hành
            </div>
          </div>
        </div>

      </div>}

      {/* Main Tabs Navigation */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto text-xs font-bold">
        <button type="button" aria-pressed={activeTab === 'overview'} onClick={() => setActiveTab('overview')}
          className={`min-h-11 whitespace-nowrap border-b-2 px-3.5 ${activeTab === 'overview' ? 'border-teal-600 text-teal-800' : 'border-transparent text-slate-600'}`}>
          Tổng quan
        </button>
        <button
          onClick={() => setActiveTab('features')}
          className={`pb-3 px-3.5 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'features'
              ? 'border-teal-600 text-teal-700 font-extrabold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sliders className="w-4 h-4 text-teal-600" />
          <span>Bật / Tắt Tính Năng Cho Chủ Trọ</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-teal-100 text-teal-800">
            {activeFlagsCount}/{featureList.length} Bật
          </span>
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`pb-3 px-3.5 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'users'
              ? 'border-teal-600 text-teal-700 font-extrabold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Danh Sách Tài Khoản ({nonAdminCount})</span>
        </button>

        <button
          onClick={() => setActiveTab('complaints')}
          className={`pb-3 px-3.5 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'complaints'
              ? 'border-teal-600 text-teal-700 font-extrabold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <MessageSquareWarning className="w-4 h-4" />
          <span>Ý Kiến & Khiếu Nại ({complaints.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('system')}
          className={`pb-3 px-3.5 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'system'
              ? 'border-teal-600 text-teal-700 font-extrabold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <RefreshCw className="w-4 h-4" />
          <span>Bảo Trì & Dữ Liệu</span>
        </button>
      </div>

      {/* TAB 1: FEATURE TOGGLES MANAGEMENT */}
      {activeTab === 'overview' && <AdminAnalytics onOpenApprovals={onOpenApprovals} onOpenComplaints={() => setActiveTab('complaints')}
        onLoadClusters={setAnalyticsClusters} onOpenAccounts={(landlord, cluster) => {
          setAccountLandlord(cluster ? '' : landlord ?? ''); setAccountCluster(cluster ?? '');
          setAccountRole(''); setAccountStatus(''); setSearchUser(''); setActiveTab('users');
        }} />}
      {activeTab === 'features' && (
        <div className="space-y-6">
          
          <section className="rounded-[1.25rem] border border-emerald-950/10 bg-white p-4 sm:p-6" aria-labelledby="admin-feature-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="admin-feature-title" className="text-xl font-bold tracking-tight text-emerald-950">Tính năng cho chủ trọ</h2>
                <p className="mt-1 text-sm text-slate-600">{activeLandlord
                  ? 'Chọn chủ trọ để điều chỉnh quyền sử dụng.'
                  : 'Các thiết lập bên dưới áp dụng cho cấu hình mặc định.'}</p>
              </div>
              {landlords.length > 0 && (
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-700">
                  Áp dụng cho
                  <select disabled={busy} value={activeLandlordId} onChange={(event) => setSelectedLandlordId(event.target.value)}
                    className="min-h-11 max-w-64 rounded-xl border border-emerald-950/15 bg-white px-3 text-sm text-emerald-950">
                    <option value="">Mặc định hệ thống</option>{landlords.map((landlord) => <option key={landlord.id} value={landlord.id}>{landlord.name}</option>)}
                  </select>
                  {activeLandlord && <span className="text-slate-600">Mã kết nối: {activeLandlord.hostCode || settings.hostCode}</span>}
                </label>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Cài đặt nhanh">
              <button type="button" disabled={featureActionsDisabled} onClick={() => applyPreset('all')} className="min-h-11 rounded-xl border border-emerald-950/10 bg-emerald-50 px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-100">Gói đầy đủ</button>
              <button type="button" disabled={featureActionsDisabled} onClick={() => applyPreset('starter')} className="min-h-11 rounded-xl border border-emerald-950/10 bg-stone-50 px-3 text-sm font-semibold text-emerald-900 hover:bg-stone-100">Gói cơ bản</button>
              <button type="button" disabled={featureActionsDisabled} onClick={() => applyPreset('security_only')} className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-900 hover:bg-amber-100">Gói an ninh</button>
            </div>

          {/* Features Grid */}
          <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
            {featureList.map((feat) => {
              const isEnabled = flags[feat.key];

              return (
                <div
                  key={feat.key}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                    isEnabled
                      ? 'bg-white border-slate-200/90 shadow-2xs hover:border-teal-300'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isEnabled ? feat.color : 'bg-slate-200 text-slate-500 border-slate-300'
                      }`}>
                        {feat.icon}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-sm">
                            {feat.name}
                          </h3>
                        </div>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {feat.description}
                        </p>
                      </div>
                    </div>
                  </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label={feat.name}
                      aria-checked={isEnabled}
                      disabled={featureActionsDisabled} onClick={() => handleToggle(feat.key)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 before:absolute before:-inset-y-3 before:inset-x-0 ${
                        isEnabled ? 'bg-teal-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                          isEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                </div>
              );
            })}
          </div>
          </section>

        </div>
      )}

      {/* TAB 2: USERS LIST (HIERARCHICAL / GROUPED BY LANDLORD) */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          
          {/* Search & Header Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900 text-sm">
                Danh Sách Tài Khoản Hệ Thống ({nonAdminCount})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tài khoản được phân nhóm theo từng Chủ Trọ và danh sách Khách Thuê trực thuộc
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                aria-label="Tìm tài khoản"
                placeholder="Tên, email, số điện thoại, mã dãy…"
                value={searchUser}
                onChange={(e) => setSearchUser(e.target.value)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500 w-full sm:w-64"
              />

              <button
                disabled={busy} onClick={() => {
                  if (window.confirm('CẢNH BÁO QUAN TRỌNG:\n\nBạn có chắc chắn muốn XÓA TẤT CẢ các tài khoản (Chủ trọ, Khách thuê) trong hệ thống không?\n\nGiữ lại các tài khoản quản trị viên. Dãy trọ, phòng, hợp đồng, hóa đơn, lịch xem và hồ sơ chờ duyệt sẽ bị xóa.')) {
                    if (window.prompt('Nhập XÓA TẤT CẢ để xác nhận.') === 'XÓA TẤT CẢ') {
                      void runAction(deleteAllNonAdminUsers, 'Đã xóa dữ liệu nhà trọ và giữ lại các quản trị viên.');
                    }
                  }
                }}
                className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-xs shrink-0"
                title="Xóa sạch mọi tài khoản trừ Admin"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa Tất Cả (Trừ Admin)</span>
              </button>
            </div>
          </div>

          {/* GROUP 1: ROOT ADMIN */}
          <div className="bg-slate-900 rounded-2xl p-5 text-white shadow-xs space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Ban Quản Trị Hệ Thống (Root Admin)
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                <img src={currentUser.avatar} alt="" className="w-11 h-11 rounded-xl object-cover border-2 border-teal-400" />
                <div>
                  <div className="font-bold text-sm text-white flex items-center gap-2">
                    {currentUser.name}
                    <span className="px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 text-[10px] font-mono font-bold border border-teal-500/40">
                      {currentUser.email}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    SĐT: {currentUser.phone || 'Chưa cập nhật'} · Quản trị viên
                  </div>
                </div>
              </div>

              <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-400/20 text-teal-300 border border-teal-400/30 self-start sm:self-center">
                HOẠT ĐỘNG
              </span>
            </div>
          </div>

          {/* GROUP 2: LANDLORDS & THEIR DIRECT TENANTS */}
          <div className="grid gap-2 sm:grid-cols-3">
            <select aria-label="Lọc vai trò" value={accountRole} onChange={(e) => setAccountRole(e.target.value)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="">Mọi vai trò</option><option value="landlord">Chủ trọ</option><option value="tenant">Khách thuê</option>
            </select>
            <select aria-label="Lọc trạng thái" value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="">Mọi trạng thái</option><option value="active">Hoạt động</option><option value="pending_approval">Chờ duyệt</option><option value="locked">Đã khóa</option><option value="rejected">Từ chối</option>
            </select>
            <select aria-label="Lọc dãy trọ" value={accountCluster || accountLandlord} onChange={(e) => {
              const value = e.target.value;
              setAccountCluster(analyticsClusters.some((cluster) => cluster.id === value) ? value : '');
              setAccountLandlord(value === 'unassigned' || landlords.some((owner: User) => owner.id === value) ? value : '');
            }} className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm">
              <option value="">Mọi dãy trọ</option><option value="unassigned">Chưa thuộc dãy</option>
              {accountLandlord && accountLandlord !== 'unassigned' && <option value={accountLandlord}>{landlords.find((owner) => owner.id === accountLandlord)?.name || 'Chủ trọ đã chọn'}</option>}
              {analyticsClusters.filter((cluster) => cluster.landlordId).map((cluster) => <option key={cluster.id} value={cluster.id}>{cluster.name}</option>)}
            </select>
          </div>
          <p role="status" className="text-sm text-slate-600">{accountMatchCount ? `${accountMatchCount} tài khoản khớp bộ lọc` : 'Không có tài khoản khớp bộ lọc.'}</p>
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Building className="w-4 h-4 text-teal-600" />
                Danh Sách Chủ Trọ & Khách Thuê Trực Thuộc ({landlords.length} Chủ trọ)
              </h3>
            </div>

            {landlords.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-400 space-y-2">
                <Building className="w-8 h-8 mx-auto text-slate-300" />
                <div>Chưa có chủ trọ nào đăng ký trên hệ thống.</div>
              </div>
            ) : (
              visibleLandlords
                .map((l) => {
                  const landlordTenants = clusterTenants.filter((tenant) => tenantOwner(tenant) === l.id);
                  const filteredTenants = accountRole === 'landlord' ? [] : landlordTenants.filter(matches);
                  if (!(accountRole !== 'tenant' && matches(l)) && !filteredTenants.length) return null;
                  const landlordRooms = rooms.filter((room) => room.landlordId === l.id && (!selectedCluster || room.clusterId === selectedCluster.id));

                  return (
                    <div key={l.id} className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                      
                      {/* Landlord Header Box */}
                      <div className="p-4 bg-teal-50/50 border-b border-teal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <img src={l.avatar} alt={l.name} className="w-11 h-11 rounded-xl object-cover border border-teal-200 shadow-2xs" />
                          <div>
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                              <span>{l.name}</span>
                              <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold uppercase">
                                Chủ Trọ
                              </span>
                              {l.hostCode && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 font-mono text-[10px] font-bold">
                                  Mã: {l.hostCode}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              SĐT: <strong className="text-slate-800">{l.phone}</strong> • Email: {l.email || 'N/A'} • Ngày tham gia: {l.joinedAt}
                            </div>
                            <p className="mt-1 text-xs text-slate-600">{selectedCluster?.name || l.houseName || 'Chưa có tên dãy'} · {landlordRooms.length} phòng · {landlordRooms.filter((room) => room.status === 'available').length} trống · {landlordTenants.filter((tenant) => tenant.roomId).length} khách đã gán phòng</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          <span className="px-2.5 py-1 rounded-lg bg-teal-100 text-teal-900 text-xs font-bold">
                            {landlordTenants.length} Khách thuê
                          </span>

                          <button
                            disabled={busy} onClick={() => {
                              void runAction(() => toggleUserLock(l.id), 'Đã cập nhật trạng thái tài khoản.');
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                              l.status === 'locked'
                                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {l.status === 'locked' ? 'Mở Khóa' : 'Khóa'}
                          </button>

                          <button
                            disabled={busy} onClick={() => {
                              if (window.confirm(`XÁC NHẬN XÓA TÀI KHOẢN CHỦ TRỌ:\n\nBạn có chắc chắn muốn xóa vĩnh viễn chủ trọ "${l.name}" (${l.phone}) khỏi hệ thống không?`)) {
                                void runAction(() => deleteUser(l.id), 'Đã xóa tài khoản và dữ liệu liên quan.');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 transition-colors flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>

                      {/* Direct Tenants Nested List */}
                      <div className="p-4 bg-slate-50/40 space-y-3">
                        <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          Danh sách khách thuê thuộc dãy trọ của {l.name} ({filteredTenants.length}):
                        </div>

                        {filteredTenants.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-400 italic bg-white rounded-xl border border-slate-200/60">
                            Chưa có khách thuê nào đăng ký hoặc được duyệt vào dãy trọ này.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {filteredTenants.map((t) => {
                              const myRoom = rooms.find((r) => r.id === t.roomId || r.currentTenantId === t.id);

                              return (
                                <div
                                  key={t.id}
                                  className="p-3.5 bg-white rounded-xl border border-slate-200/80 shadow-2xs flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <img src={t.avatar} alt={t.name} className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                        <span>{t.name}</span>
                                        {myRoom && (
                                          <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200">
                                            {myRoom.roomNumber}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                        SĐT: <strong className="text-slate-700">{t.phone}</strong> • CCCD: {t.idCard || 'Chưa cập nhật'}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      disabled={busy} onClick={() => {
                                        void runAction(() => toggleUserLock(t.id), 'Đã cập nhật trạng thái tài khoản.');
                                      }}
                                      className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                                        t.status === 'locked'
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                                      }`}
                                    >
                                      {t.status === 'locked' ? 'Mở Khóa' : 'Khóa'}
                                    </button>

                                    <button
                                      disabled={busy} onClick={() => {
                                        if (window.confirm(`Xóa vĩnh viễn khách thuê "${t.name}" (${t.phone})?`)) {
                                          void runAction(() => deleteUser(t.id), 'Đã xóa tài khoản và dữ liệu liên quan.');
                                        }
                                      }}
                                      className="p-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 transition-colors"
                                      title="Xóa khách thuê"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                    </div>
                  );
                })
            )}
          </div>

          {/* GROUP 3: UNASSIGNED / UNVERIFIED USERS */}
          {(() => {
            if (accountRole === 'landlord' || selectedCluster || (accountLandlord && accountLandlord !== 'unassigned')) return null;
            const unassignedList = tenants.filter((tenant) => !tenantOwner(tenant));

            const filteredUnassigned = unassignedList.filter(matches);

            return (
              <div className="bg-white rounded-2xl border border-amber-200/90 shadow-2xs p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-amber-100">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <h3 className="font-bold text-slate-900 text-sm">
                      Tài Khoản Chưa Xác Minh / Chưa Thuộc Chủ Trọ Nào ({unassignedList.length})
                    </h3>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                    Cần ghép trọ / Xác minh
                  </span>
                </div>

                {filteredUnassigned.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400 italic">
                    Không có tài khoản nào chưa thuộc chủ trọ hoặc đang chờ xác minh.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {filteredUnassigned.map((u) => (
                      <div key={u.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-xl object-cover border border-slate-200" />
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-2">
                              {u.name}
                              <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.2 rounded-full">
                                Chưa có Chủ trọ
                              </span>
                            </div>
                            <div className="text-slate-500 text-[11px] mt-0.5">
                              SĐT: <strong className="text-slate-700">{u.phone}</strong> • Email: {u.email || 'N/A'} • CCCD: {u.idCard || 'N/A'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <button
                            disabled={busy} onClick={() => {
                              void runAction(() => toggleUserLock(u.id), 'Đã cập nhật trạng thái tài khoản.');
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                              u.status === 'locked'
                                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {u.status === 'locked' ? 'Mở Khóa' : 'Khóa'}
                          </button>

                          <button
                            disabled={busy} onClick={() => {
                              if (window.confirm(`Xác nhận xóa tài khoản "${u.name}" (${u.phone})?`)) {
                                void runAction(() => deleteUser(u.id), 'Đã xóa tài khoản và dữ liệu liên quan.');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 transition-colors flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

        </div>
      )}

      {/* TAB 3: COMPLAINTS & REPORTS */}
      {activeTab === 'complaints' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
          <h2 className="font-bold text-slate-900 text-sm pb-2 border-b border-slate-100">
            Kênh Phản Ánh & Khiếu Nại Của Cư Dân
          </h2>

          {complaints.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 space-y-2">
              <MessageSquareWarning className="w-8 h-8 mx-auto text-slate-300" />
              <div>Chưa có khiếu nại hoặc phản ánh nào từ người dùng.</div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {complaints.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-slate-900 text-sm">{c.title}</div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      c.status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {c.status === 'resolved' ? 'Đã giải quyết' : 'Đang xử lý'}
                    </span>
                  </div>
                  <p className="text-slate-600">{c.content}</p>
                  <div className="text-[11px] text-slate-400">
                    Người gửi: {c.userName} ({c.userRole}) • {c.createdAt}
                  </div>
                  {c.status !== 'resolved' && (
                    <div className="pt-2 flex justify-end">
                      <button
                        disabled={busy} onClick={() => {
                          const resp = window.prompt('Nhập phản hồi từ Admin:', 'Ban quản trị đã tiếp nhận và giải quyết xong.');
                          if (resp?.trim()) void runAction(() => resolveComplaint(c.id, resp), 'Đã lưu phản hồi khiếu nại.');
                        }}
                        className="px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs"
                      >
                        Đánh dấu Đã xử lý
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SYSTEM MAINTENANCE */}
      {activeTab === 'system' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4 text-xs">
          <div className="space-y-2">
            <h2 className="font-bold text-slate-900 text-sm pb-2 border-b border-slate-100">
              Công Cụ Đặt Lại & Bảo Trì Hệ Thống
            </h2>
            <p className="text-slate-500 leading-relaxed">
              Xóa bộ nhớ đệm trên trình duyệt này và tải lại dữ liệu từ Supabase.
            </p>
          </div>

          <div className="pt-3">
            <button
              disabled={busy} onClick={() => {
                if (window.confirm('Xóa bộ nhớ đệm trên trình duyệt này và tải lại trang?')) resetAllData();
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-2 transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-teal-400" />
              <span>Xóa bộ nhớ đệm</span>
            </button>
          </div>
        </div>
      )}

      {/* MODAL XEM MÃ SQL CHO SUPABASE (CHUẨN 16 BẢNG ERD) */}
      {showSqlModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-slate-100 rounded-3xl max-w-2xl w-full border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-teal-400" />
                  Mã SQL Tạo 16 Bảng Supabase (Chuẩn Sơ Đồ ERD)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Đã tạo sẵn file <code>/sql/supabase_schema.sql</code>. Sao chép và chạy trên Supabase SQL Editor.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowSqlModal(false)}
                className="text-slate-400 hover:text-white px-2 py-1 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto font-mono text-[11px] text-teal-300 bg-slate-950/80 space-y-2 flex-1">
              <pre className="whitespace-pre-wrap leading-relaxed">
{`-- DANH SÁCH 16 BẢNG THEO ĐÚNG SƠ ĐỒ ERD_Quan_Ly_Phong_Tro.drawio:
1.  chu_tro (ma_chu_tro, ho_ten, sdt, email, dia_chi, cccd, password_hash, avatar, host_code, trang_thai)
2.  nguoi_thue (ma_nt, ho_ten, sdt, email, cccd, ngay_sinh, dia_chi, password_hash, avatar, trang_thai)
3.  quan_tri_vien (ma_qtv, ho_ten, sdt, email, cccd, vai_tro, password_hash, avatar, trang_thai)
4.  khu_tro (ma_khu, ma_chu_tro, ten_khu, dia_chi, mo_ta)
5.  phong (ma_phong, ma_chu_tro, ma_khu, so_phong, loai_phong, dien_tich, gia_thue, mo_ta, trang_thai)
6.  thiet_bi (ma_tb, ma_phong, ten_tb, loai_tb, ngay_lap, trang_thai)
7.  dich_vu (ma_dv, ten_dv, don_gia, ghi_chu)
8.  hop_dong_thue (ma_hd, ma_phong, ma_nguoi_thue, ngay_bat_dau, ngay_ket_thuc, tien_coc, trang_thai)
9.  hoa_don (ma_hdon, ma_hd, thang_nam, chi_so_cu, chi_so_moi, tong_tien, ngay_lap, trang_thai)
10. thanh_toan (ma_tt, ma_hdon, so_tien, phuong_thuc, ma_gd_vietqr, ngay_thanh_toan, trang_thai)
11. dang_ky (ma_dk, ma_nt, ma_phong, ngay_hen, ngay_di, trang_thai)
12. phieu_thu (ma_pt, ma_hd, ma_nt, ngay_thu, so_tien, ghi_chu)
13. phieu_chi (ma_pc, ma_khu, ngay_chi, noi_dung, so_tien, loai_chi)
14. chi_so (ma_cs, ma_phong, thang_nam, chi_so_dien, chi_so_nuoc, ngay_ghi, nguoi_ghi)
15. phan_hoi (ma_ph, ma_nt, ngay_ph, noi_dung, trang_thai)
16. bao_tri (ma_bt, ma_phong, ma_nt, ngay_yc, mo_ta_su_co, trang_thai)

* Bảng tổng hợp & cấu hình bổ sung:
  - profiles (id, name, email, phone, role, avatar, id_card, password_hash)
  - cai_dat_he_thong (landlord_id, house_name, house_address, electricity_rate, water_rate, vietqr, webhook, feature_flags...)
  - thong_bao, giay_phep, nhat_ky_an_ninh
* File schema đầy đủ: /sql/supabase_schema.sql`}
              </pre>
            </div>

            <div className="p-4 border-t border-slate-800 flex items-center justify-between bg-slate-900">
              <span className="text-xs text-slate-400">
                File nguồn: <code>sql/supabase_schema.sql</code>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy} onClick={() => void runAction(async () => {
                    await navigator.clipboard.writeText('sql/supabase_schema.sql\nsql/rental_viewings.sql\nsql/admin_operations.sql');
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }, 'Đã sao chép đường dẫn các tệp SQL.')}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <CreditCard className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'Đã sao chép!' : 'Sao chép đường dẫn SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSqlModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
