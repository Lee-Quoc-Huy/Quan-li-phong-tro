import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getVerifiedRentalAccount, rentalRpc, formatVisit, visitTime, type Viewing, type LandlordApplication } from '../lib/rentalViewings';
import type { ViewingRoom } from './Auth/PublicClusterFeed';
import type { User } from '../types';

const input = 'block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2';
const button = 'rounded-xl border border-slate-300 px-3 py-2 font-medium hover:bg-slate-100 disabled:opacity-50';
const primary = 'rounded-xl bg-emerald-900 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50';
const labels = { pending: 'Chờ duyệt', accepted: 'Đã xác nhận', proposed: 'Đề xuất giờ mới', rejected: 'Từ chối', cancelled: 'Đã hủy' };

export function ViewingForm({ room, user, onClose, onSent }: { room: ViewingRoom; user: User; onClose: () => void; onSent: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (field: string) => String(fields.get(field) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      const account = await getVerifiedRentalAccount();
      if (!('id' in account) || account.id !== user.id || account.role !== 'tenant' || account.status !== 'active') {
        throw new Error('Hãy đăng nhập bằng email của tài khoản khách thuê đã xác minh.');
      }
      await rentalRpc('rental_viewings', {
        action: 'request', room_id_arg: room.id, guest: value('name'), telephone: value('phone'),
        visit_time: visitTime(value('date'), value('time')),
        backup_time: value('backup') ? visitTime(value('date'), value('backup')) : null,
        message: value('note'),
      });
      onSent();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Chưa gửi được lịch.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} aria-labelledby="viewing-title" className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg rounded-2xl bg-white p-5 shadow-xl backdrop:bg-slate-950/55"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="flex flex-wrap justify-between gap-2"><h2 id="viewing-title" className="text-xl font-bold">Đăng ký xem phòng</h2>
        <button type="button" onClick={onClose} disabled={busy} className={button}>Đóng</button></div>
      <p className="mb-4 text-slate-600">{room.name} · {room.houseName}</p>
      <form className="space-y-3" onSubmit={submit}>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block">Họ và tên<input className={input} name="name" defaultValue={user.name} required minLength={2} maxLength={100} /></label>
          <label className="block">Số điện thoại<input className={input} name="phone" type="tel" defaultValue={user.phone} pattern="[0-9]{10}" required aria-describedby="viewing-phone-help" /></label>
          <p id="viewing-phone-help" className="text-sm text-slate-600">Nhập 10 chữ số. Chủ trọ nhận lịch sẽ thấy số này để liên hệ.</p>
          <div className="grid grid-cols-2 gap-2">
            <label>Ngày đến xem<input className={input} name="date" type="date" required /></label>
            <label>Giờ Việt Nam<input className={input} name="time" type="time" required /></label>
          </div>
          <label className="block">Giờ dự phòng cùng ngày (tùy chọn)<input className={input} name="backup" type="time" /></label>
          <label className="block">Ghi chú (tùy chọn)<textarea className={input} name="note" maxLength={500} rows={2} /></label>
        </fieldset>
        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <button disabled={busy} className={primary}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
      </form>
    </dialog>
  );
}

export function AppointmentList({ user, sent = false }: { user: User; sent?: boolean }) {
  const [rows, setRows] = useState<Viewing[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [proposing, setProposing] = useState('');
  const [filter, setFilter] = useState('all');
  const isHost = user.role === 'landlord';
  async function refresh() {
    try {
      const account = await getVerifiedRentalAccount();
      if (!('id' in account) || account.id !== user.id || account.role !== user.role) throw new Error('Hãy đăng nhập bằng tài khoản đã xác minh.');
      setRows(await rentalRpc<Viewing[]>('rental_viewings'));
      setError('');
    } catch (problem) { setError((problem as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); const timer = window.setInterval(refresh, 30000); return () => window.clearInterval(timer); }, [user.id, user.role]);
  async function change(id: string, action: string, time?: string) {
    setBusy(id);
    setError('');
    try {
      setRows(await rentalRpc<Viewing[]>('rental_viewings', { action, viewing_id: id, ...(time ? { visit_time: time } : {}) }));
      setProposing('');
    } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(''); }
  }
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">{isHost ? 'Lịch xem trọ' : 'Lịch xem phòng'}</h1>
      {sent && <p role="status" className="rounded-xl bg-emerald-50 p-3">Đã gửi yêu cầu. Lịch đang chờ chủ trọ duyệt.</p>}
      <div className="flex flex-wrap gap-2">
        <label>Trạng thái <select className={button} value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Tất cả</option>{Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <button type="button" className={button} onClick={() => void refresh()}>Tải lại</button>
      </div>
      {loading && <p role="status">Đang tải lịch…</p>}
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {!loading && !error && !rows.some((row) => filter === 'all' || filter === row.status) && <p>Chưa có lịch ở trạng thái này.</p>}
      {rows.filter((row) => filter === 'all' || filter === row.status).map((row) => (
        <article key={row.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold">{row.room_name} · {row.house_name}</h2>
          <p>{formatVisit(row.starts_at)} <span className="rounded-lg bg-emerald-50 px-2 py-1 text-sm">{labels[row.status]}</span></p>
          {row.alternative_at && <p>Giờ dự phòng: {formatVisit(row.alternative_at)}</p>}
          {isHost && <p>{row.name} · <a className="font-semibold text-emerald-800 underline" href={`tel:${row.phone}`}>{row.phone}</a></p>}
          {row.note && <p className="whitespace-pre-wrap">{row.note}</p>}
          <div className="flex flex-wrap gap-2">
            {isHost && ['pending','proposed'].includes(row.status) && <>
              {row.status === 'pending' && <button disabled={Boolean(busy)} className={primary} onClick={() => void change(row.id,'accept')}>Duyệt lịch</button>}
              <button disabled={Boolean(busy)} className={button} onClick={() => setProposing(row.id)}>Đề xuất giờ khác</button>
              <button disabled={Boolean(busy)} className={button} onClick={() => void change(row.id,'reject')}>Từ chối</button>
            </>}
            {!isHost && row.status === 'proposed' && <button disabled={Boolean(busy)} className={primary} onClick={() => void change(row.id,'accept')}>Xác nhận giờ mới</button>}
            {!isHost && ['pending','accepted','proposed'].includes(row.status) && <button disabled={Boolean(busy)} className={button} onClick={() => void change(row.id,'cancel')}>Hủy lịch</button>}
          </div>
          {proposing === row.id && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void change(row.id, 'propose', visitTime(String(data.get('date')),String(data.get('time'))));
          }}>
            <label>Ngày mới <input name="date" type="date" required className={input} /></label>
            <label>Giờ Việt Nam <input name="time" type="time" required className={input} /></label>
            <button disabled={Boolean(busy)} className={primary}>Gửi giờ mới</button>
          </form>}
        </article>
      ))}
    </section>
  );
}

export function LandlordApprovals() {
  const [rows, setRows] = useState<LandlordApplication[]>([]);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function refresh(id?: string, approve?: boolean) {
    setBusy(true);
    setError('');
    try { setRows(await rentalRpc<LandlordApplication[]>('rental_landlord_requests', id ? { decide_id: id, approve } : undefined)); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); setDone(true); }
  }
  useEffect(() => { void refresh(); }, []);
  return <section className="space-y-4" aria-labelledby="landlord-approval-title">
    <header className="flex flex-wrap items-end justify-between gap-3 rounded-3xl bg-linear-to-r from-[#102f24] to-[#0c4b37] p-5 text-white sm:p-8">
      <div>
        <h1 id="landlord-approval-title" className="text-3xl font-bold tracking-tight sm:text-4xl">Duyệt chủ trọ</h1>
        <p className="mt-2 text-sm text-emerald-50">Xem hồ sơ đăng ký và thông tin liên hệ của chủ trọ.</p>
      </div>
      <button type="button" className="min-h-11 rounded-xl bg-lime-200 px-4 text-sm font-bold text-emerald-950 hover:bg-lime-100 disabled:opacity-60" disabled={busy} onClick={() => void refresh()}>Tải lại hồ sơ</button>
    </header>
    {!done && <p role="status" className="rounded-2xl bg-white p-4">Đang tải hồ sơ…</p>}
    {error && <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800">{error}</p>}
    {done && !error && rows.length === 0 && <p className="rounded-2xl border border-emerald-950/10 bg-white p-4">Chưa có hồ sơ đăng ký.</p>}
    {rows.map((row) => <article key={row.auth_id} className="space-y-3 rounded-2xl border border-emerald-950/10 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-emerald-950">{row.name} · {row.house_name}</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${row.status === 'pending' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-950'}`}>{row.status === 'approved' ? 'Đã duyệt' : row.status === 'rejected' ? 'Đã từ chối' : 'Chờ duyệt'}</span>
      </div>
      <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">{row.address || 'Chưa có địa chỉ'} · {row.email}</p>
      <p className="text-sm text-slate-700">Điện thoại: <a href={`tel:${row.phone}`} className="font-semibold text-emerald-800 underline">{row.phone}</a></p>
      {row.status === 'pending' && <div className="flex flex-wrap gap-2 border-t border-emerald-950/10 pt-3">
        <button type="button" className={primary} disabled={busy} onClick={() => void refresh(row.auth_id,true)}>Duyệt tài khoản</button>
        <button type="button" className={button} disabled={busy} onClick={() => void refresh(row.auth_id,false)}>Từ chối</button>
      </div>}
    </article>)}
  </section>;
}
