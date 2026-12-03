import React, { useEffect, useRef, useState } from 'react';
import { useRental } from '../../context/RentalContext';
import { AppLogo } from '../Common/AppLogo';
import { PublicClusterFeed } from './PublicClusterFeed';
import { supabase } from '../../lib/supabase';
import { getVerifiedRentalAccount } from '../../lib/rentalViewings';
import type { ViewingRoom } from './PublicClusterFeed';
import './AuthPage.css';
import { UserRole } from '../../types';
import { 
  LogIn, 
  Phone, 
  Lock, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  KeyRound, 
  Mail, 
  CreditCard, 
  Database,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy
} from 'lucide-react';

export const AuthPage: React.FC<{ onViewingRequest: (room: ViewingRoom) => void }> = ({ onViewingRequest }) => {
  const {
    login, registerUser, users, isSupabaseConnected, resetPasswordByEmailAndCccd, acceptVerifiedAccount,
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
  const [regIdCard, setRegIdCard] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regHouseName, setRegHouseName] = useState('');
  const [regHouseAddress, setRegHouseAddress] = useState('');
  const [regError, setRegError] = useState<string | null>(null);

  // Forgot password form state (Đổi mật khẩu qua Email & CCCD trên Supabase)
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCccd, setForgotCccd] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPw, setShowForgotPw] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // Modal xem mã SQL
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const finishVerifiedLogin = async () => {
    const account = await getVerifiedRentalAccount();
    if ('id' in account && account.status === 'active') {
      await acceptVerifiedAccount(account);
      return;
    }
    setShowAuth(true);
    setLoginSuccess(account.status === 'pending' ? 'Hồ sơ chủ trọ đang chờ quản trị viên duyệt.' : null);
    setLoginError(account.status === 'rejected' ? 'Hồ sơ chủ trọ đã bị từ chối.'
      : account.status === 'locked' ? 'Tài khoản hiện không hoạt động.' : null);
  };

  useEffect(() => {
    void supabase?.auth.getSession().then(async ({ data }) => {
      if (data.session) await finishVerifiedLogin();
    }).catch((error) => { setShowAuth(true); setLoginError(error.message); });
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);

    if (!loginIdentifier.trim()) {
      setLoginError('Vui lòng nhập Số điện thoại hoặc Email!');
      return;
    }

    setIsSubmitting(true);
    try {
      if (supabase && loginIdentifier.includes('@')) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginIdentifier.trim().toLowerCase(), password: loginPassword,
        });
        if (data.session) {
          await finishVerifiedLogin();
          return;
        }
        if (error && error.code !== 'invalid_credentials') throw error;
      }
      const res = await login(loginIdentifier, loginPassword);
      setIsSubmitting(false);

      if (!res.success) {
        setLoginError(res.message);
      } else {
        setLoginSuccess(res.message);
      }
    } catch (err: any) {
      setLoginError(err.message || 'Lỗi kết nối cơ sở dữ liệu khi xác thực tài khoản!');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (!regName.trim() || !regPhone.trim() || !regEmail.trim() || (!supabase && !regIdCard.trim())) {
      setRegError('Vui lòng điền đầy đủ thông tin bắt buộc.');
      return;
    }

    if (!/^\d{10}$/.test(regPhone.trim())) {
      setRegError('Số điện thoại bắt buộc phải có đúng 10 chữ số!');
      return;
    }

    if (!supabase && !/^\d{10,13}$/.test(regIdCard.trim())) {
      setRegError('Số CCCD bắt buộc phải từ 10 đến 13 chữ số!');
      return;
    }

    if (!regPassword.trim() || regPassword.trim().length < 6) {
      setRegError('Mật khẩu bảo mật phải có ít nhất 6 ký tự để bảo vệ tài khoản!');
      return;
    }

    if (regRole === 'landlord' && !regHouseName.trim()) {
      setRegError('Vui lòng nhập Tên dãy trọ / tòa nhà của bạn!');
      return;
    }

    setIsSubmitting(true);
    try {
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: regEmail.trim().toLowerCase(), password: regPassword.trim(),
          options: { emailRedirectTo: window.location.origin, data: {
            intent: regRole, name: regName.trim(), phone: regPhone.trim(),
            houseName: regHouseName.trim(), houseAddress: regHouseAddress.trim(),
          } },
        });
        if (error) throw error;
        setActiveMode('login');
        setLoginIdentifier(regEmail.trim());
        if (data.session) await finishVerifiedLogin();
        else setLoginSuccess('Mở email xác minh để hoàn tất đăng ký.');
        return;
      }
      if (regRole === 'landlord') throw new Error('Cần kết nối Supabase để gửi hồ sơ chủ trọ.');
      const res = await registerUser({
        name: regName,
        phone: regPhone,
        password: regPassword.trim(),
        email: regEmail,
        idCard: regIdCard,
        role: regRole,
        houseName: regHouseName,
        houseAddress: regHouseAddress,
      });
      setIsSubmitting(false);

      if (!res.success) {
        setRegError(res.message);
      }
    } catch (err: any) {
      setRegError(err.message || 'Lỗi đăng ký tài khoản!');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (!forgotEmail.trim() || !forgotCccd.trim()) {
      setForgotError('Vui lòng nhập đầy đủ Email và Số CCCD đã đăng ký!');
      return;
    }

    if (!forgotNewPassword.trim() || forgotNewPassword.trim().length < 6) {
      setForgotError('Mật khẩu mới phải có ít nhất 6 ký tự để bảo vệ tài khoản!');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('Xác nhận mật khẩu mới không trùng khớp! Vui lòng kiểm tra lại.');
      return;
    }

    setIsResetting(true);
    try {
      const res = await resetPasswordByEmailAndCccd(forgotEmail, forgotCccd, forgotNewPassword);
      setIsResetting(false);

      if (!res.success) {
        setForgotError(res.message);
      } else {
        setForgotSuccess(res.message);
        setLoginIdentifier(forgotEmail.trim());
        setLoginSuccess('Đã đổi mật khẩu thành công trên CSDL Supabase! Vui lòng đăng nhập với mật khẩu mới.');
        setTimeout(() => {
          setActiveMode('login');
          setForgotSuccess(null);
          setForgotNewPassword('');
          setForgotConfirmPassword('');
        }, 2200);
      }
    } catch (err: any) {
      setIsResetting(false);
      setForgotError(err.message || 'Lỗi khi kết nối CSDL Supabase để đổi mật khẩu!');
    }
  };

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
                  <p>Đăng nhập để tiếp tục vào tài khoản của bạn.</p>
                </div>
                
                {users.length === 0 && !isSupabaseConnected && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      Chưa có tài khoản trên hệ thống
                    </div>
                    <p className="text-[11px] text-amber-800">
                      Hệ thống đang ở trạng thái mới. Vui lòng bấm sang tab <strong>"Đăng Ký"</strong> bên trên để tạo tài khoản Chủ nhà hoặc Khách thuê đầu tiên.
                    </p>
                  </div>
                )}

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
                    Số điện thoại hoặc email
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      id="login-identifier"
                      autoComplete="username"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="0918 293 847 hoặc email@domain.com"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 font-medium"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-sm font-bold text-slate-700">
                      Mật khẩu
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMode('forgot-password');
                        setForgotError(null);
                        setForgotSuccess(null);
                        if (loginIdentifier.includes('@')) {
                          setForgotEmail(loginIdentifier);
                        }
                      }}
                      className="text-xs text-teal-600 hover:text-teal-700 font-semibold hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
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

                <div className="pt-2 text-center text-xs text-slate-500">
                  <span>
                    Chưa có tài khoản?{' '}
                    <button
                      type="button"
                      onClick={() => setActiveMode('register')}
                      className="text-teal-600 font-bold hover:underline"
                    >
                      Đăng ký ngay
                    </button>
                  </span>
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
                  <label className={supabase ? 'col-span-full' : undefined}>Email
                    <input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} autoComplete="email" placeholder="ten@example.com" required />
                  </label>
                  {!supabase && (
                    <label>CCCD / CMND
                      <input inputMode="numeric" value={regIdCard} onChange={(e) => setRegIdCard(e.target.value)} placeholder="10–13 chữ số" required />
                    </label>
                  )}
                </div>

                {regRole === 'landlord' && (
                  <fieldset>
                    <legend>Thông tin dãy trọ</legend>
                    <div className="signup-fields">
                      <label>Tên dãy trọ
                        <input value={regHouseName} onChange={(e) => setRegHouseName(e.target.value)} placeholder="Dãy trọ An Nhiên" required />
                      </label>
                      <label>Địa chỉ
                        <input value={regHouseAddress} onChange={(e) => setRegHouseAddress(e.target.value)} placeholder="Số nhà, đường, phường…" />
                      </label>
                    </div>
                  </fieldset>
                )}

                <div className="signup-password">
                  <label htmlFor="signup-password">Mật khẩu</label>
                  <div className="relative">
                    <input id="signup-password" type={showRegPassword ? 'text' : 'password'} autoComplete="new-password"
                      value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="Tối thiểu 6 ký tự" required />
                    <button type="button" aria-label={showRegPassword ? 'Ẩn mật khẩu đăng ký' : 'Hiện mật khẩu đăng ký'}
                      aria-controls="signup-password" onClick={() => setShowRegPassword((show) => !show)}>
                      {showRegPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={isSubmitting} className="account-submit">
                  <span>{isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {/* TAB 3: FORGOT / RESET PASSWORD FORM (XÁC THỰC EMAIL & CCCD) */}
            {activeMode === 'forgot-password' && (
              <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                <div className="account-form-heading">
                  <h2>Quên mật khẩu</h2>
                </div>
                
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
                    Đổi mật khẩu tài khoản qua CSDL Supabase
                  </div>
                  <p className="text-[11px] text-blue-800 leading-relaxed">
                    Hệ thống sẽ đối chiếu trực tiếp <strong>Email</strong> và <strong>Số CCCD</strong> trên bảng dữ liệu Supabase (<code>nguoi_thue</code>, <code>chu_tro</code>, <code>quan_tri_vien</code>). Khi khớp, bạn được phép thiết lập mật khẩu mới ngay lập tức.
                  </p>
                </div>

                {forgotError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{forgotError}</span>
                  </div>
                )}

                {forgotSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{forgotSuccess}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    1. Email đăng ký tài khoản: *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="vd: admin@gmail.com hoặc user@email.com"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    2. Số CCCD / CMND chính xác: *
                  </label>
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={forgotCccd}
                      onChange={(e) => setForgotCccd(e.target.value)}
                      placeholder="vd: 001200000001 hoặc số CCCD của bạn"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono font-medium"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    3. Mật khẩu mới (ít nhất 6 ký tự): *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showForgotPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      placeholder="Nhập mật khẩu mới..."
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                    <button
                      type="button"
                      aria-label={showForgotPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                      onClick={() => setShowForgotPw(!showForgotPw)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showForgotPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    4. Xác nhận mật khẩu mới: *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showForgotPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới..."
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isResetting}
                    className="account-submit"
                  >
                    <KeyRound className="w-4 h-4 text-white" />
                    <span>{isResetting ? 'Đang đối chiếu & băm mật khẩu...' : 'Xác Nhận Đổi Mật Khẩu Trên Supabase'}</span>
                  </button>
                </div>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveMode('login')}
                    className="text-xs text-slate-600 hover:text-slate-900 font-semibold inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Quay lại Đăng nhập
                  </button>
                </div>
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
