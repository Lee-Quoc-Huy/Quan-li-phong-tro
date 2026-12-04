import React, { useEffect, useRef, useState } from 'react';
import { useRental } from '../../context/RentalContext';
import { AppLogo } from '../Common/AppLogo';
import { PublicClusterFeed } from './PublicClusterFeed';
import { accountRequest, loginAccount } from '../../lib/accountSession';
import type { User } from '../../types';
import type { ViewingRoom } from './PublicClusterFeed';
import './AuthPage.css';
import './AuthRegistration.css';
import { passwordLengthLabel, passwordMaxLength, passwordMinLength } from '../../../shared/passwordPolicy.mjs';
import { UserRole } from '../../types';
import { 
  LogIn, 
  Phone, 
  Lock, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  Building2,
  CreditCard, 
  Database,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy
} from 'lucide-react';

export const AuthPage: React.FC<{ onViewingRequest: (room: ViewingRoom) => void }> = ({ onViewingRequest }) => {
  const {
    acceptVerifiedAccount,
  } = useRental();

  const [activeMode, setActiveMode] = useState<'login' | 'register' | 'forgot-password'>('login');
  const [showAuth, setShowAuth] = useState(false);
  const previousMode = useRef(activeMode);
  const lightSweep = useRef<HTMLDivElement>(null);
  const formPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const from = previousMode.current;
    previousMode.current = activeMode;
    if (!showAuth || from === activeMode || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const slide = formPanel.current?.animate(
      [{ opacity: 0.25, transform: `translateX(${activeMode === 'login' ? -16 : 16}px)` }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: 370, easing: 'cubic-bezier(.2,.75,.24,1)' },
    );
    const sweep = lightSweep.current?.animate(
      [{ opacity: 0, transform: 'translateX(-62%)' }, { opacity: 0.78, offset: 0.42 }, { opacity: 0, transform: 'translateX(65%)' }],
      { duration: 1150, easing: 'ease-in-out' },
    );
    return () => {
      slide?.cancel();
      sweep?.cancel();
    };
  }, [activeMode, showAuth]);
  
  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Register form state
  const [regRole, setRegRole] = useState<UserRole>('landlord');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [confirmPasswordTouched, setConfirmPasswordTouched] = useState(false);
  const confirmPasswordInput = useRef<HTMLInputElement>(null);
  const passwordMismatch = confirmPasswordTouched && regConfirmPassword !== '' && regPassword !== regConfirmPassword;
  const [regHouseName, setRegHouseName] = useState('');
  const [regHouseAddress, setRegHouseAddress] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState('');

  // Modal xem mã SQL
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    let active = true;
    void accountRequest<User | null>('session').then((profile) => {
      if (active && profile) void acceptVerifiedAccount(profile);
    }).catch((error: Error) => { if (active) setLoginError(error.message); });
    return () => { active = false; };
  }, []);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    setLoginError(null);
    setLoginSuccess(null);
    try {
      const account = await loginAccount(loginIdentifier, loginPassword);
      if ('id' in account) {
        await acceptVerifiedAccount(account);
      } else if (account.status === 'pending_approval') {
        setLoginSuccess('Hồ sơ chủ trọ đang chờ quản trị viên duyệt.');
      } else {
        setLoginError(account.status === 'rejected' ? 'Hồ sơ chủ trọ đã bị từ chối.' : 'Tài khoản hiện không hoạt động.');
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Không thể đăng nhập.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    if (regPassword !== regConfirmPassword) {
      setConfirmPasswordTouched(true);
      confirmPasswordInput.current?.focus();
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await accountRequest<{ status: string; profile?: User }>('register', {
        email: regEmail, password: regPassword, name: regName, phone: regPhone,
        role: regRole, houseName: regHouseName, houseAddress: regHouseAddress,
      });
      setRegPassword('');
      setRegConfirmPassword('');
      setConfirmPasswordTouched(false);
      setShowRegPassword(false);
      setShowRegConfirmPassword(false);
      if (result.profile) {
        await acceptVerifiedAccount(result.profile);
        return;
      }
      setActiveMode('login');
      setLoginIdentifier(regEmail.trim());
      setLoginPassword('');
      setLoginError(null);
      setLoginSuccess(result.status === 'pending_approval'
        ? 'Đã gửi hồ sơ. Bạn có thể đăng nhập sau khi quản trị viên duyệt.'
        : 'Đã tạo tài khoản. Bạn có thể đăng nhập ngay.');
    } catch (error) {
      setRegError(error instanceof Error ? error.message : 'Không thể đăng ký.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePasswordRecovery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { email, idCard, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
    setRecoveryError('');
    if (newPassword !== confirmPassword) {
      setRecoveryError('Hai mật khẩu chưa khớp.');
      form.querySelector<HTMLInputElement>('[name="confirmPassword"]')?.focus();
      return;
    }
    setIsSubmitting(true);
    try {
      const changed = await accountRequest<boolean>('password-recovery', { email, idCard, newPassword, confirmPassword });
      if (!changed) {
        setRecoveryError('Không thể đặt lại mật khẩu. Kiểm tra email và số CCCD đã lưu hoặc liên hệ quản trị viên.');
        return;
      }
      form.reset();
      setLoginIdentifier(String(email).trim());
      setLoginPassword('');
      setLoginError(null);
      setLoginSuccess('Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.');
      setActiveMode('login');
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : 'Chưa đặt lại được mật khẩu.');
    } finally {
      setIsSubmitting(false);
    }
  }
  const copySqlCode = () => {
    const sqlText = `-- Chạy mã này trong Supabase SQL Editor:
-- Xem chi tiết toàn bộ 16 bảng tại file /sql/supabase_schema.sql trong dự án`;
    navigator.clipboard.writeText(sqlText);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="relative isolate min-h-dvh bg-rental-canvas selection:bg-emerald-800 selection:text-white">
      {showAuth && <div className="account-scene" aria-hidden="true" />}

      <nav aria-label="Chuyển màn hình" className={`top-0 z-20 ${showAuth ? 'account-nav absolute inset-x-0' : 'sticky border-b border-emerald-950/10 bg-rental-canvas/95 px-4 py-3 backdrop-blur-sm sm:px-6'}`}>
        <div className={`flex items-center justify-between gap-3 ${showAuth ? 'account-gutter' : 'mx-auto max-w-6xl'}`}>
          {!showAuth && (
            <div className="flex min-w-0 items-center gap-2.5 text-sm font-bold text-emerald-950">
              <AppLogo className="size-9" />
              Quản lý trọ
            </div>
          )}
          <button
            type="button"
            aria-controls={showAuth ? 'public-feed-panel' : 'account-panel'}
            aria-label={showAuth ? 'Xem phòng trống' : 'Mở đăng nhập'}
            title={showAuth ? 'Xem phòng trống' : 'Mở đăng nhập'}
            onClick={() => {
              setShowAuth((previous) => !previous);
              window.scrollTo({ top: 0, behavior: 'instant' });
            }}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${showAuth ? 'account-back' : 'border border-emerald-900/20 bg-white text-emerald-950 hover:bg-emerald-50'}`}
          >
            {showAuth ? <ArrowLeft size={20} aria-hidden="true" /> : <LogIn size={20} aria-hidden="true" />}
            <span className={showAuth ? undefined : 'hidden sm:inline'}>{showAuth ? 'Xem phòng trống' : 'Đăng nhập'}</span>
          </button>
        </div>
      </nav>

      <main className="relative isolate overflow-clip">
        <div id="public-feed-panel" className="public-view public-view--feed min-h-[calc(100dvh-4.25rem)] bg-rental-canvas px-4 pb-12 pt-6 text-slate-900 sm:px-6 sm:pt-9" data-inactive={showAuth} inert={showAuth}>
          <PublicClusterFeed onViewingRequest={(room) => {
            onViewingRequest(room);
            setActiveMode('login');
            setLoginSuccess('Đăng nhập bằng email để tiếp tục đặt lịch xem phòng.');
            setShowAuth(true);
          }} />
        </div>

      <div id="account-panel" className="public-view public-view--account account-layout account-gutter" data-mode={activeMode} data-inactive={!showAuth} inert={!showAuth}>
        <section className="account-intro" aria-labelledby="account-heading">
          <div className="account-brand">
            <AppLogo className="size-8 min-[761px]:size-10" />
            Quản lý trọ
          </div>
          <h1 id="account-heading">Tìm phòng trọ.<br />Quản lý dãy trọ.</h1>
          <p>Dành cho khách thuê và chủ trọ.</p>
        </section>

        <section className="account-card" aria-label="Tài khoản" data-mode={activeMode}>
          <div className="account-light" aria-hidden="true"><div ref={lightSweep} /></div>
          <div className="account-tabs" role="group" aria-label="Chọn biểu mẫu">
            <div className="account-tab-marker" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={activeMode === 'login'}
              onClick={() => {
                setActiveMode('login');
                setLoginError(null);
              }}
            >
              Đăng nhập
            </button>

            <button
              type="button"
              aria-pressed={activeMode === 'register'}
              onClick={() => {
                setActiveMode('register');
                setRegError(null);
              }}
            >
              Đăng ký
            </button>
          </div>

          <div className="account-form-panel" ref={formPanel}>

            {/* TAB 1: LOGIN FORM */}
            {activeMode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="account-form-heading">
                  <h2>Chào mừng trở lại</h2>
                  <p>Đăng nhập bằng email bạn đã dùng để tạo tài khoản.</p>
                </div>
                
                {loginError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                {loginSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{loginSuccess}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="login-identifier" className="block text-sm font-bold text-slate-700">
                    Email
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      id="login-identifier"
                      autoComplete="username"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="ten@example.com"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 font-medium"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-sm font-bold text-slate-700">
                      Mật khẩu
                    </label>
                    <button type="button" onClick={() => { setRecoveryError(''); setActiveMode('forgot-password'); }}
                      className="text-xs font-semibold text-teal-700 hover:underline">Quên mật khẩu?</button>                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      id="login-password"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Nhập mật khẩu của bạn"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 font-medium"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="account-submit"
                  >
                    <span>{isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-2 pt-2 text-center text-xs text-slate-500">
                  <div>
                    Chưa có tài khoản?{' '}
                    <button
                      type="button"
                      onClick={() => setActiveMode('register')}
                      className="text-teal-600 font-bold hover:underline"
                    >
                      Đăng ký ngay
                    </button>
                  </div>
                </div>
              </form>
            )}

            {activeMode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="signup-form" aria-labelledby="signup-heading">
                <h2 id="signup-heading">Tạo tài khoản</h2>
                {regError && (
                  <p role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    {regError}
                  </p>
                )}

                <fieldset>
                  <legend>Loại tài khoản</legend>
                  <div className="signup-fields signup-roles">
                    <label><input type="radio" name="signup-role" checked={regRole === 'landlord'} onChange={() => setRegRole('landlord')} /> Chủ trọ</label>
                    <label><input type="radio" name="signup-role" checked={regRole === 'tenant'} onChange={() => setRegRole('tenant')} /> Khách thuê</label>
                  </div>
                </fieldset>

                <div className="signup-fields">
                  <label>Họ và tên
                    <input value={regName} onChange={(e) => setRegName(e.target.value)} autoComplete="name" placeholder="Nguyễn Văn A" required />
                  </label>
                  <label>Số điện thoại
                    <input type="tel" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} autoComplete="tel" placeholder="Số điện thoại" required />
                  </label>
                  <label className="col-span-full">Email
                    <input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} autoComplete="email" placeholder="ten@example.com" required />
                  </label>
                </div>

                {regRole === 'landlord' && (
                  <fieldset>
                    <legend className="signup-property-legend">
                      <span><Building2 size={17} aria-hidden="true" /> Thông tin dãy trọ</span>
                    </legend>
                    <div className="signup-fields">
                      <label>Tên dãy trọ
                        <input value={regHouseName} onChange={(e) => setRegHouseName(e.target.value)} placeholder="Nhập tên dãy trọ" required />
                      </label>
                      <label>Địa chỉ
                        <input value={regHouseAddress} onChange={(e) => setRegHouseAddress(e.target.value)} placeholder="Số nhà, đường, phường…" />
                      </label>
                    </div>
                  </fieldset>
                )}

                <div className="signup-fields signup-passwords">
                  <div className="signup-password">
                    <label htmlFor="signup-password">Mật khẩu</label>
                    <div className="relative">
                      <input id="signup-password" type={showRegPassword ? 'text' : 'password'} autoComplete="new-password"
                        value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder={passwordLengthLabel}
                        minLength={passwordMinLength} maxLength={passwordMaxLength} required />
                      <button type="button" aria-label={showRegPassword ? 'Ẩn mật khẩu đăng ký' : 'Hiện mật khẩu đăng ký'}
                        aria-controls="signup-password" onClick={() => setShowRegPassword((show) => !show)}>
                        {showRegPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                  <div className="signup-password">
                    <label htmlFor="signup-confirm-password">Xác nhận mật khẩu</label>
                    <div className="relative">
                      <input id="signup-confirm-password" ref={confirmPasswordInput} type={showRegConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password" value={regConfirmPassword} placeholder="Nhập lại mật khẩu"
                        minLength={passwordMinLength} maxLength={passwordMaxLength} required
                        onChange={(e) => setRegConfirmPassword(e.target.value)} onBlur={() => setConfirmPasswordTouched(true)}
                        aria-invalid={passwordMismatch} aria-describedby={passwordMismatch ? 'signup-password-error' : undefined} />
                      <button type="button" aria-label={showRegConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                        aria-controls="signup-confirm-password" onClick={() => setShowRegConfirmPassword((show) => !show)}>
                        {showRegConfirmPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                  {passwordMismatch && <p id="signup-password-error" role="alert" className="col-span-full text-sm text-rose-800">Hai mật khẩu chưa khớp.</p>}
                </div>

                <button type="submit" disabled={isSubmitting} className="account-submit">
                  <span>{isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {activeMode === 'forgot-password' && (
              <form className="signup-form" aria-labelledby="recovery-heading" onSubmit={handlePasswordRecovery}>
                <div className="account-form-heading">
                  <h2 id="recovery-heading">Quên mật khẩu</h2>
                  <p>Nhập email và số CCCD đã lưu trong tài khoản.</p>
                </div>
                <div className="signup-fields">
                  <label className="col-span-full">Email
                    <input type="email" name="email" defaultValue={loginIdentifier} autoComplete="email" required />
                  </label>
                  <label className="col-span-full">Số CCCD
                    <input name="idCard" inputMode="numeric" pattern="[0-9]{10,13}" maxLength={13} autoComplete="off" required />
                  </label>
                  <label>Mật khẩu mới
                    <input name="newPassword" type="password" autoComplete="new-password" minLength={passwordMinLength}
                      maxLength={passwordMaxLength} placeholder={passwordLengthLabel} required />
                  </label>
                  <label>Xác nhận mật khẩu
                    <input name="confirmPassword" type="password" autoComplete="new-password" minLength={passwordMinLength}
                      maxLength={passwordMaxLength} placeholder="Nhập lại mật khẩu" required />
                  </label>
                </div>
                {recoveryError && <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-sm text-rose-800">{recoveryError}</p>}
                <button type="submit" className="account-submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Đang cập nhật…' : 'Đặt lại mật khẩu'}
                </button>
                <button type="button" className="min-h-11 text-sm font-semibold text-teal-700 hover:underline" disabled={isSubmitting}
                  onClick={() => setActiveMode('login')}>Quay lại đăng nhập</button>
              </form>
            )}
          </div>
        </section>
      </div>
      </main>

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
                  Đã tạo sẵn file <code>/sql/supabase_schema.sql</code>. Bạn có thể sao chép và dán vào Supabase SQL Editor.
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
{`-- CÁC BẢNG TRONG CSDL SUPABASE (THEO ĐÚNG SƠ ĐỒ ERD):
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
+ Bảng tương thích: profiles (id, name, email, phone, role, avatar, id_card, password_hash)

* File schema đầy đủ: /sql/supabase_schema.sql
* Tài khoản Quản trị khởi tạo: admin@gmail.com / CCCD: 001200000001`}
              </pre>
            </div>

            <div className="p-4 border-t border-slate-800 flex items-center justify-between bg-slate-900">
              <span className="text-xs text-slate-400">
                File nguồn: <code>sql/supabase_schema.sql</code>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copySqlCode}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'Đã sao chép!' : 'Sao chép thông tin'}</span>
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
