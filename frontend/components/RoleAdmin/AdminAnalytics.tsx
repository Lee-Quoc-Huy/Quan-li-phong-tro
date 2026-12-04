import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Building2, ChartNoAxesCombined, ClipboardList, DoorOpen, RefreshCw, Users } from 'lucide-react';
import { accountRequest } from '../../lib/accountSession';

export type AnalyticsCluster = { id: string; name: string; landlordId: string | null; total: number; occupied: number; available: number };
type Item = 'approvals' | 'complaints' | 'contracts';
type Signups = { date: string; landlords: number; tenants: number };
type Stats = {
  updatedAt: string; accounts: { landlords: number; tenants: number }; clusterCount: number;
  rooms: { total: number; occupied: number; available: number }; clusters: AnalyticsCluster[]; signups: Signups[];
  funnel: { viewed: number; assigned: number; confirmed: number };
  counts: Record<Item, number>; oldest: Partial<Record<Item, string>>;
  drafts: { landlordId: string | null; name: string; count: number }[];
  invoices: { issued: number; paid: number; outstanding: number };
  activity: { createdAt: string; actor: string; action: string; target?: string }[] | null;
  operationalErrors: number;
  uploadErrors: number;
};

const number = new Intl.NumberFormat('vi-VN');
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const dateOnly = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const button = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-900/15 bg-white px-3 text-sm font-semibold text-emerald-950 hover:bg-emerald-50';
const actions: Record<string, string> = { approve: 'Duyệt chủ trọ', reject: 'Từ chối hồ sơ', lock: 'Khóa tài khoản', unlock: 'Mở khóa tài khoản', delete: 'Xóa tài khoản', delete_all: 'Xóa tài khoản ngoài admin' };

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 space-y-3 rounded-2xl border border-emerald-950/10 bg-white p-4 sm:p-5">
    <h2 className="text-base font-bold text-emerald-950">{title}</h2>{children}
  </section>;
}

function SignupChart({ rows }: { rows: Signups[] }) {
  const group = rows.length > 7 ? 7 : 1;
  const buckets = rows.filter((_, index) => index % group === 0).map((row) => ({
    ...row, landlords: 0, tenants: 0, lastDay: row.date,
  }));
  rows.forEach((row, index) => {
    const bucket = buckets[Math.floor(index / group)];
    bucket.landlords += row.landlords;
    bucket.tenants += row.tenants;
    bucket.lastDay = row.date;
  });
  const [chosen, setChosen] = useState<number | null>(null);
  const selected = buckets[chosen ?? buckets.length - 1] ?? buckets.at(-1);
  if (!selected) return <p className="text-sm text-slate-600">Chưa có dữ liệu.</p>;
  const maximum = Math.max(1, ...buckets.map((row) => Math.max(row.landlords, row.tenants)));
  const x = (index: number) => 8 + index * 384 / Math.max(1, buckets.length - 1);
  const y = (value: number) => 126 - value * 111 / maximum;
  const label = (date: string) => date.slice(5).split('-').reverse().join('/');
  return <>
    <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700"><span className="text-emerald-800">● Chủ trọ</span><span className="text-indigo-700">◆ Khách thuê</span></div>
    <p className="text-sm text-slate-700" aria-live="polite">{selected.date === selected.lastDay ? `Ngày ${label(selected.date)}` : `${label(selected.date)} – ${label(selected.lastDay)}`} · {selected.landlords} chủ trọ · {selected.tenants} khách</p>
    <svg viewBox="0 0 400 137" className="w-full overflow-visible" aria-hidden="true">
      {[15, 52, 89, 126].map((line) => <line key={line} x1="5" x2="395" y1={line} y2={line} stroke="#dfeae4" />)}
      <polyline fill="none" stroke="#087352" strokeWidth="3" points={buckets.map((row, i) => `${x(i)},${y(row.landlords)}`).join(' ')} />
      <polyline fill="none" stroke="#5354ad" strokeDasharray="5 3" strokeWidth="2.5" points={buckets.map((row, i) => `${x(i)},${y(row.tenants)}`).join(' ')} />
      <line x1={x(buckets.indexOf(selected))} x2={x(buckets.indexOf(selected))} y1="8" y2="130" stroke="#68756e" strokeDasharray="2 3" />
      <circle cx={x(buckets.indexOf(selected))} cy={y(selected.landlords)} r="4" fill="#087352" />
      <circle cx={x(buckets.indexOf(selected))} cy={y(selected.tenants)} r="4" fill="#5354ad" />
    </svg>
    <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      Xem từng mốc
      <select className={button} value={buckets.indexOf(selected)} onChange={(event) => setChosen(Number(event.target.value))}>
        {buckets.map((row, index) => <option key={row.date} value={index}>{label(row.date)}</option>)}
      </select>
    </label>
  </>;
}

export function AdminAnalytics({ onOpenApprovals, onOpenComplaints, onOpenAccounts, onLoadClusters }: {
  onOpenApprovals: () => void; onOpenComplaints: () => void;
  onOpenAccounts: (landlord?: string, cluster?: string) => void;
  onLoadClusters: (clusters: AnalyticsCluster[]) => void;
}) {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<{ data?: Stats; error?: string }>();
  useEffect(() => {
    let current = true;
    setState(undefined);
    void accountRequest<Stats>(`admin-analytics?days=${days}`)
      .then((data) => { if (current) { setState({ data }); onLoadClusters(data.clusters); } })
      .catch((error: Error) => { if (current) setState({ error: error.message }); });
    return () => { current = false; };
  }, [days, refresh, onLoadClusters]);

  const stats = state?.data;
  const metrics = stats ? [
    { label: 'Chủ trọ', value: number.format(stats.accounts.landlords), icon: Building2 },
    { label: 'Khách thuê', value: number.format(stats.accounts.tenants), icon: Users },
    { label: 'Phòng còn trống', value: `${stats.rooms.available} / ${stats.rooms.total}`, icon: DoorOpen },
    { label: 'Tỷ lệ lấp đầy', value: stats.rooms.total ? `${Math.round(stats.rooms.occupied / stats.rooms.total * 100)}%` : '—', icon: ChartNoAxesCombined },
  ] : [];
  const queue: { key: Item; label: string; open: () => void; link: string }[] = [
    { key: 'approvals', label: 'Hồ sơ chủ trọ chờ duyệt', open: onOpenApprovals, link: 'Mở hồ sơ' },
    { key: 'complaints', label: 'Khiếu nại chưa xử lý', open: onOpenComplaints, link: 'Mở khiếu nại' },
    { key: 'contracts', label: 'Hợp đồng đang ở bản nháp', open: () => onOpenAccounts(), link: 'Xem theo chủ trọ' },
  ];
  const [clusterPage, setClusterPage] = useState(0);

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-bold tracking-tight text-emerald-950">Tổng quan hệ thống</h2>
        <p className="text-sm text-slate-600">Tình trạng hiện tại của hệ thống và số liệu phát sinh theo kỳ.</p></div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Khoảng thời gian" className={button} value={days} onChange={(event) => { setClusterPage(0); setDays(Number(event.target.value)); }}>
          {[7, 30, 90].map((value) => <option key={value} value={value}>{value} ngày gần nhất</option>)}
        </select>
        <button type="button" className={button} onClick={() => { setClusterPage(0); setRefresh(refresh + 1); }}><RefreshCw size={15} /> Làm mới</button>
      </div>
    </div>
    {state?.error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{state.error}</p>}
    {!state && <p role="status" className="rounded-xl bg-white p-4 text-sm">Đang tải số liệu…</p>}
    {stats && <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon }) => <div key={label} className="rounded-2xl border border-emerald-950/10 bg-white p-4">
          <Icon className="mb-3 size-8 rounded-lg bg-emerald-50 p-1.5 text-emerald-800" aria-hidden="true" />
          <p className="text-2xl font-bold text-emerald-950">{value}</p><p className="mt-1 text-sm text-slate-600">{label}</p>
        </div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Tài khoản mới"><SignupChart rows={stats.signups} /></Panel>
        <Panel title="Việc cần xử lý">
          {queue.map(({ key, label, link, open }) => <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-950/10 pb-3 last:border-0 last:pb-0">
            <div><p className="flex items-center gap-2 text-sm font-semibold"><ClipboardList size={16} aria-hidden="true" /> {stats.counts[key]} {label.toLowerCase()}</p>
              {stats.oldest[key] && <p className="mt-1 text-xs text-slate-600">{key === 'contracts' ? 'Ngày bắt đầu thuê sớm nhất' : 'Chờ lâu nhất từ'} {(key === 'contracts' ? dateOnly : time).format(new Date(stats.oldest[key]!))}</p>}</div>
            <button className={button} type="button" onClick={open}>{link} <ArrowRight size={14} /></button>
          </div>)}
          {stats.drafts.length > 0 && <details className="rounded-lg bg-emerald-50 p-2.5 text-sm">
            <summary className="cursor-pointer font-semibold">Bản nháp theo chủ trọ</summary>
            {stats.drafts.map((entry) => <div key={entry.landlordId ?? 'unknown'} className="mt-1 flex flex-wrap items-center justify-between gap-2">
              {entry.landlordId ? <button type="button" className="min-h-9 text-left text-emerald-950 underline" onClick={() => onOpenAccounts(entry.landlordId!)}>{entry.name}</button> : entry.name}
              <strong>{entry.count} bản nháp</strong>
            </div>)}
          </details>}
        </Panel>
        <Panel title={`Phòng theo dãy · ${stats.clusterCount} dãy`}>
          <p className="text-xs text-slate-600">Xanh đậm: đã thuê · Xanh nhạt: còn trống</p>
          {stats.clusters.slice(clusterPage * 5, clusterPage * 5 + 5).map((cluster) => <div key={cluster.id} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {cluster.landlordId ? <button type="button" onClick={() => onOpenAccounts(cluster.landlordId!, cluster.id)} className="min-h-9 font-semibold text-emerald-900 hover:underline">{cluster.name}</button> : <span>{cluster.name}</span>}
              <span className="text-xs text-slate-600">{cluster.occupied} thuê · {cluster.available} trống · {cluster.total} tổng</span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <span className="bg-emerald-800" style={{ width: `${cluster.occupied / (cluster.total || 1) * 100}%` }} />
              <span className="bg-emerald-300" style={{ width: `${cluster.available / (cluster.total || 1) * 100}%` }} />
            </div>
          </div>)}
          {stats.clusters.length === 0 && <p className="text-sm text-slate-600">Chưa có dãy trọ.</p>}
          {stats.clusters.length > 5 && <div className="flex gap-2">
            <button className={button} type="button" disabled={!clusterPage} onClick={() => setClusterPage(clusterPage - 1)}>Trang trước</button>
            <button className={button} type="button" disabled={(clusterPage + 1) * 5 >= stats.clusters.length} onClick={() => setClusterPage(clusterPage + 1)}>Trang sau</button>
          </div>}
          {stats.clusterCount > stats.clusters.length && <p className="text-xs text-slate-600">Hiện tối đa {stats.clusters.length} dãy có nhiều phòng nhất.</p>}
        </Panel>
        <Panel title="Từ lịch xem đến hợp đồng">
          {([['Lịch được duyệt đã tới giờ', stats.funnel.viewed], ['Có hồ sơ gán đúng phòng', stats.funnel.assigned], ['Hợp đồng đang hiệu lực', stats.funnel.confirmed]] as const).map(([label, value]) =>
            <div key={label}><div className="mb-1 flex justify-between gap-2 text-sm"><span>{label}</span><strong>{value}</strong></div>
              <div className="h-2 rounded-full bg-emerald-50" aria-hidden="true"><div className="h-2 rounded-full bg-emerald-700" style={{ width: `${value / (stats.funnel.viewed || 1) * 100}%` }} /></div></div>)}
          <p className="text-xs text-slate-600">Ghép theo khách, chủ trọ và phòng. Lịch đã tới giờ chưa xác nhận khách thực sự đến.</p>
        </Panel>
        <Panel title="Hóa đơn phát hành trong kỳ">
          {([['Đã phát hành', stats.invoices.issued], ['Đã ghi nhận thanh toán', stats.invoices.paid], ['Chưa ghi nhận thanh toán', stats.invoices.outstanding]] as const)
            .map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2 border-b border-emerald-950/10 pb-2 text-sm"><span>{label}</span><strong>{money.format(value)}</strong></div>)}
        </Panel>
        <Panel title="Nhật ký và tình trạng hệ thống">
          <p className="text-sm text-slate-700">Supabase phản hồi lúc <strong>{time.format(new Date(stats.updatedAt))}</strong></p>
          <p className="text-sm text-slate-700">{stats.operationalErrors} lỗi máy chủ tài khoản kể từ lần khởi động gần nhất</p>
          <p className="text-sm text-slate-700">{stats.uploadErrors} lượt báo lỗi tải ảnh kể từ lần khởi động gần nhất</p>
          <p className="text-xs text-slate-600">Tải ảnh ghi nhận tối đa một báo lỗi mỗi phút cho mỗi chủ trọ.</p>
          {stats.activity?.map((item, index) => <div key={index} className="flex flex-wrap justify-between gap-2 border-t border-emerald-950/10 pt-2 text-xs">
            <span className="break-all"><strong>{actions[item.action] ?? item.action}</strong> · {item.actor}{item.target ? ` → ${item.target}` : ''}</span><span>{time.format(new Date(item.createdAt))}</span></div>)}
          {!stats.activity?.length && <p className="text-xs text-slate-600">{stats.activity ? 'Chưa có thao tác mới được ghi.' : 'Chưa cài SQL cho nhật ký quản trị.'}</p>}
        </Panel>
      </div>
    </>}
  </div>;
}
