import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ExternalLink, FileSpreadsheet } from 'lucide-react';
import type { GoogleSheetState } from '../../../shared/googleSheets';
import { accountRequest } from '../../lib/accountSession';
import appsScript from '../../lib/googleSheetsAppsScript.js?raw';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50';
const input = 'min-h-11 w-full rounded-xl border border-emerald-300 bg-white px-3 text-sm text-slate-900';

export function LandlordGoogleSheets() {
  const [state, setState] = useState<GoogleSheetState>();
  const [webhookUrl, setWebhookUrl] = useState('');
  const [key, setKey] = useState('');
  const [clusterId, setClusterId] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();

  function applyState(next: GoogleSheetState) {
    setState(next);
    setWebhookUrl(next.webhookUrl);
    setKey('');
    setClusterId(next.clusterId);
    setAutoSync(next.autoSync);
  }

  useEffect(() => {
    let active = true;
    accountRequest<GoogleSheetState>('google-sheets')
      .then(next => { if (active) applyState(next); })
      .catch(error => { if (active) setFeedback({ error: true, text: error.message }); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if ((!state?.autoSync || !state.pending) && !state?.syncing) return;
    let active = true;
    const timer = window.setInterval(() => {
      accountRequest<GoogleSheetState>('google-sheets')
        .then(next => { if (active) setState(next); })
        .catch(() => {});
    }, 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [state?.autoSync, state?.pending, state?.syncing]);

  async function act(action: 'test' | 'save' | 'sync' | 'disconnect' | 'refresh') {
    setBusy(action);
    setFeedback(undefined);
    try {
      if (action === 'test') {
        await accountRequest('google-sheets/test', { webhookUrl, key, clusterId });
        setFeedback({ error: false, text: 'Kết nối thành công. Bạn có thể lưu cấu hình.' });
      } else if (action === 'save' || action === 'disconnect') {
        const next = await accountRequest<GoogleSheetState>(`google-sheets/${action}`, { webhookUrl, key, clusterId, autoSync });
        applyState(next);
        setFeedback({ error: false, text: action === 'save' ? 'Đã lưu kết nối.' : 'Đã ngắt kết nối.' });
      } else {
        if (action === 'sync') await accountRequest('google-sheets/sync', {});
        const next = await accountRequest<GoogleSheetState>('google-sheets');
        if (state) setState(next);
        else applyState(next);
        if (action === 'sync') setFeedback({ error: false, text: 'Google Sheet đã xác nhận cập nhật.' });
      }
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Thao tác thất bại. Hãy thử lại.' });
      if (action === 'sync') {
        const next = await accountRequest<GoogleSheetState>('google-sheets').catch(() => null);
        if (next) setState(next);
      }
    } finally { setBusy(''); }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void act('save');
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(appsScript);
      setFeedback({ error: false, text: 'Đã sao chép mã Apps Script.' });
    } catch {
      setFeedback({ error: true, text: 'Hãy chọn và sao chép mã trong khung hướng dẫn.' });
    }
  }

  const dirty = !!state && (webhookUrl.trim() !== state.webhookUrl || !!key.trim()
    || clusterId !== state.clusterId || autoSync !== state.autoSync);

  return (
    <section aria-labelledby="sheet-heading" className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <FileSpreadsheet aria-hidden="true" className="mt-1 size-6 shrink-0 text-emerald-700" />
          <div>
            <h2 id="sheet-heading" className="font-bold text-slate-900">Google Sheet của chủ trọ</h2>
            <p className="mt-1 text-sm text-slate-600">Xem phòng, khách đang thuê, hợp đồng và hóa đơn trong các tab riêng.</p>
          </div>
        </div>
        {state?.spreadsheetUrl && (
          <a className={button} href={state.spreadsheetUrl} target="_blank" rel="noreferrer">
            Mở Google Sheet <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        )}
      </div>

      <details className="rounded-xl border border-emerald-200 bg-white p-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-emerald-900">Hướng dẫn kết nối</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5">
          <li>Tạo Google Sheet riêng tư. Sao chép ID trong địa chỉ, nằm giữa <code>/d/</code> và <code>/edit</code>.</li>
          <li>Trong Sheet, mở <b>Tiện ích mở rộng → Apps Script</b> và dán mã dưới đây.</li>
          <li>Trong Apps Script, mở <b>Cài đặt dự án → Thuộc tính tập lệnh</b>. Thêm <code>WLDT_SHEET_ID</code> với ID Sheet và <code>WLDT_KEY</code> với mã kết nối từ mẫu bên dưới.</li>
          <li>Chọn <b>Triển khai → Bản triển khai mới → Ứng dụng web</b>. Chạy với quyền của bạn và đặt quyền truy cập ứng dụng web là <b>Bất kỳ ai</b>. Giữ quyền chia sẻ của tệp Sheet ở chế độ hạn chế.</li>
          <li>Dán URL kết thúc bằng <code>/exec</code>, kiểm tra kết nối rồi lưu. Ghi chú riêng nên để ở tab tự tạo.</li>
          <li>Để nhận ngày sinh và số CCCD, cập nhật mã trong bản triển khai Apps Script hiện tại. Giữ quyền chia sẻ tệp ở chế độ hạn chế vì tab khách đang thuê chứa số CCCD đầy đủ.</li>
        </ol>
        <button type="button" className={`${button} mt-3`} onClick={copyScript}>Sao chép mã Apps Script</button>
        <pre tabIndex={0} className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{appsScript}</pre>
      </details>

      <p className="text-sm text-slate-700" aria-live="polite">
        {state ? (state.connected ? 'Đã kết nối' : 'Chưa kết nối') : feedback?.error ? 'Chưa tải được cấu hình' : 'Đang tải cấu hình…'}
        {state?.syncing ? ' · Đang đồng bộ' : state?.pending && state.autoSync && !state.lastError ? ' · Đang chờ đồng bộ' : ''}
        {state?.lastSuccessAt ? ` · Đồng bộ thành công lúc ${new Date(state.lastSuccessAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` : ''}
      </p>
      {(feedback || state?.lastError) && (
        <p role={feedback?.error || !feedback ? 'alert' : 'status'}
          className={`rounded-xl p-3 text-sm ${feedback?.error || !feedback ? 'bg-rose-50 text-rose-800' : 'bg-emerald-100 text-emerald-900'}`}>
          {feedback?.text ?? state?.lastError}
        </p>
      )}

      <form onSubmit={save} className="space-y-3">
        <fieldset disabled={!!busy || !state} className="min-w-0 space-y-3">
          <label className="block space-y-1 text-sm font-semibold text-slate-800">
            URL triển khai Apps Script
            <input className={input} type="url" required value={webhookUrl} onChange={event => setWebhookUrl(event.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="sheet-connection-key" className="text-sm font-semibold text-slate-800">Mã kết nối</label>
              <div className="flex flex-wrap gap-2">
                <input id="sheet-connection-key" className={`${input} min-w-36 flex-1`} type="text" autoComplete="off" spellCheck={false}
                  value={key} onChange={event => setKey(event.target.value)} placeholder={state?.connected ? 'Để trống để dùng mã đã lưu' : 'Nhập hoặc tạo mã'} />
                <button type="button" className={button} onClick={() => setKey(crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''))}>Tạo mã</button>
              </div>
            </div>
            <label className="space-y-1 text-sm font-semibold text-slate-800">
              Dãy trọ cần đồng bộ
              <select className={input} value={clusterId} onChange={event => setClusterId(event.target.value)}>
                <option value="">Tất cả dãy trọ của tôi</option>
                {state?.clusters.map(cluster => <option key={cluster.id} value={cluster.id}>{cluster.name}</option>)}
                {clusterId && !state?.clusters.some(cluster => cluster.id === clusterId) && <option value={clusterId} disabled>Dãy đã bị xóa</option>}
              </select>
            </label>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={autoSync} onChange={event => setAutoSync(event.target.checked)} />
            Tự động đồng bộ khi dữ liệu thay đổi
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={!webhookUrl} onClick={() => void act('test')}>{busy === 'test' ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}</button>
            <button type="submit" className="min-h-11 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50" disabled={!webhookUrl || !dirty || state?.syncing}>
              {busy === 'save' ? 'Đang lưu…' : 'Lưu kết nối'}
            </button>
          </div>
        </fieldset>
        {(state?.connected || !state && feedback?.error) && (
          <div className="flex flex-wrap gap-2 border-t border-emerald-200 pt-3">
            {state?.connected && <>
              <button type="button" className={button} disabled={!!busy || state.syncing || dirty} onClick={() => void act('sync')}>{busy === 'sync' ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}</button>
              <button type="button" className={button} disabled={!!busy || state.syncing} onClick={() => void act('disconnect')}>Ngắt kết nối</button>
            </>}
            <button type="button" className={button} disabled={!!busy} onClick={() => void act('refresh')}>Cập nhật trạng thái</button>
          </div>
        )}
      </form>
    </section>
  );
}
