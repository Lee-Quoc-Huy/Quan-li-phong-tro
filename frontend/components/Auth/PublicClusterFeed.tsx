import { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, Building2, Droplet, MapPin, Search, X, Zap } from 'lucide-react';
import { getRoomPhotoUrls } from '../../lib/roomPhotos';
import {
  loadPublicClusters, loadPublicClusterRooms,
  type ClusterFilters, type FeedPage, type PublicCluster, type PublicRoom, type RoomStatusFilter,
} from '../../lib/publicRentalFeed';
import { RoomPhotoGallery } from './RoomPhotoGallery';

const number = new Intl.NumberFormat('vi-VN');
const inputClass = 'min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700';
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-900/20 px-3.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700';
const initialFilters: ClusterFilters = { query: '', price: ':', vacant: false, sort: 'name' };

function MapsLink({ address }: { address: string | null }) {
  if (!address?.trim()) return null;
  return (
    <a className={buttonClass} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
      target="_blank" rel="noopener noreferrer">
      <MapPin size={16} aria-hidden="true" /> Google Maps
    </a>
  );
}

function Pagination({ page, hasNext, onPage }: { page: number; hasNext: boolean; onPage: (page: number) => void }) {
  if (!page && !hasNext) return null;
  return (
    <nav aria-label="Phân trang" className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm">
      <button type="button" disabled={!page} onClick={() => onPage(page - 1)} className={`${buttonClass} disabled:opacity-40`}>Trang trước</button>
      <span>Trang {page + 1}</span>
      <button type="button" disabled={!hasNext} onClick={() => onPage(page + 1)} className={`${buttonClass} disabled:opacity-40`}>Trang sau</button>
    </nav>
  );
}

export type ViewingRoom = { id: string; name: string; houseName: string };

function ClusterDetail({ cluster, onClose, loadRooms, onViewingRequest }: {
  cluster: PublicCluster; onClose: () => void; loadRooms: typeof loadPublicClusterRooms;
  onViewingRequest?: (room: ViewingRoom) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<RoomStatusFilter>('all');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<FeedPage<PublicRoom> | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = oldOverflow;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError(false);
    loadRooms(cluster.id, status, page, controller.signal).then((response) => {
      if (!controller.signal.aborted) setResult(response);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [cluster.id, status, page, retry, loadRooms]);

  const choices = [
    { value: 'all', label: 'Tất cả', count: cluster.so_phong_trong + cluster.so_phong_thue },
    { value: 'available', label: 'Còn trống', count: cluster.so_phong_trong },
    { value: 'occupied', label: 'Đang thuê', count: cluster.so_phong_thue },
  ] as const;

  return (
    <dialog ref={dialog} aria-labelledby="cluster-detail-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none overflow-y-auto bg-rental-canvas text-slate-900 shadow-2xl backdrop:bg-slate-950/65 sm:h-[min(90dvh,850px)] sm:w-[calc(100%_-_2rem)] sm:max-w-6xl sm:rounded-3xl">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="cluster-detail-title" className="text-2xl font-bold [overflow-wrap:anywhere] sm:text-3xl">{cluster.ten}</h2>
          <button type="button" aria-label="Đóng chi tiết dãy trọ" onClick={onClose} className={`${buttonClass} size-11 shrink-0 !p-0`}><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-700">
          <span>{cluster.dia_chi || 'Chưa có địa chỉ'}</span><MapsLink address={cluster.dia_chi} />
        </div>
        <div role="group" aria-label="Tình trạng phòng" className="mt-4 flex flex-wrap gap-2">
          {choices.map((choice) => (
            <button key={choice.value} type="button" aria-pressed={status === choice.value}
              onClick={() => { setStatus(choice.value); setPage(0); }}
              className={`${buttonClass} ${status === choice.value ? 'bg-emerald-900 text-white hover:bg-emerald-800' : 'bg-white'}`}>
              {choice.label} ({choice.count})
            </button>
          ))}
        </div>
      </div>
      <div className="p-4 sm:p-6">
        {error && <p role="alert">Chưa tải được phòng. <button className={buttonClass} onClick={() => setRetry((value) => value + 1)}>Thử lại</button></p>}
        {!error && !result && <p role="status">Đang tải danh sách phòng…</p>}
        {result?.items.length === 0 && <p role="status">Không có phòng ở trạng thái này.</p>}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result?.items.map((room) => (
            <li key={room.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <RoomPhotoGallery room={room} />
              <div className="space-y-2 p-4">
                <span className={`inline-block rounded-lg px-2 py-1 text-xs font-semibold ${room.status === 'available' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>
                  {room.status === 'available' ? 'Còn trống' : 'Đang thuê'}
                </span>
                <h3 className="text-lg font-bold [overflow-wrap:anywhere]">{room.roomNumber}</h3>
                <p className="font-semibold text-emerald-900">{room.basePrice > 0 ? `${number.format(room.basePrice)} đ/tháng` : 'Chưa có giá thuê'}</p>
                {room.areaM2 > 0 && <p className="text-sm text-slate-700">{number.format(room.areaM2)} m²</p>}
                {room.status === 'available' && onViewingRequest && (
                  <button type="button" className={`${buttonClass} bg-emerald-900 text-white hover:bg-emerald-800`}
                    onClick={() => { onClose(); onViewingRequest({ id: room.id, name: room.roomNumber, houseName: cluster.ten }); }}>
                    Đăng ký xem phòng
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Pagination page={page} hasNext={Boolean(result?.hasNext)} onPage={setPage} />
      </div>
    </dialog>
  );
}

export function PublicClusterFeed({ loadClusters = loadPublicClusters, loadRooms = loadPublicClusterRooms, onViewingRequest }: {
  loadClusters?: typeof loadPublicClusters; loadRooms?: typeof loadPublicClusterRooms;
  onViewingRequest?: (room: ViewingRoom) => void;
} = {}) {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<FeedPage<PublicCluster> | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<PublicCluster | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const resultsTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError(false);
    const timer = window.setTimeout(() => {
      loadClusters({ ...filters, query: filters.query.trim() }, page, controller.signal).then((response) => {
        if (!controller.signal.aborted) setResult(response);
      }).catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, page, retry, loadClusters]);

  function changeFilters(change: Partial<ClusterFilters>) {
    setFilters((current) => ({ ...current, ...change }));
    setPage(0);
  }

  return (
    <section aria-labelledby="public-cluster-title" className="mx-auto w-full max-w-6xl">
      <header className="rounded-3xl bg-linear-to-r from-emerald-950 to-emerald-900 px-5 pb-12 pt-7 text-white sm:px-9 sm:pt-10">
        <h1 id="public-cluster-title" className="text-3xl font-bold tracking-tight sm:text-5xl">Tìm dãy trọ</h1>
        <p className="mt-2 text-sm text-emerald-100 sm:text-base">So sánh giá thuê, điện nước và số phòng còn trống.</p>
      </header>
      <div role="search" aria-label="Tìm và lọc dãy trọ" className="relative mx-2 -mt-5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:mx-5">
        <label className="relative block">
          <span className="sr-only">Tên dãy trọ hoặc địa chỉ</span>
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-slate-500" />
          <input type="search" maxLength={120} className={`${inputClass} w-full pl-10`} placeholder="Tên dãy trọ hoặc địa chỉ"
            value={filters.query} onChange={(event) => changeFilters({ query: event.target.value })} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label><span className="sr-only">Khoảng giá thuê</span>
          <select className={inputClass} value={filters.price} onChange={(event) => changeFilters({ price: event.target.value })}>
            <option value=":">Mọi mức giá</option><option value=":2000000">Dưới 2 triệu</option>
            <option value="2000000:4000000">Từ 2 đến dưới 4 triệu</option><option value="4000000:6000000">Từ 4 đến dưới 6 triệu</option>
            <option value="6000000:">Từ 6 triệu</option>
          </select>
        </label>
        <label className={`${buttonClass} bg-white`}><input type="checkbox" checked={filters.vacant}
          className="size-4 accent-emerald-800" onChange={(event) => changeFilters({ vacant: event.target.checked })} /> Còn phòng trống</label>
        <label className="relative sm:ml-auto">
          <span className="sr-only">Sắp xếp dãy trọ</span>
          <ArrowDownUp size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-slate-600" />
          <select className={`${inputClass} pl-9`} value={filters.sort} onChange={(event) => changeFilters({ sort: event.target.value })}>
            <option value="name">Tên dãy A–Z</option><option value="price">Giá thấp nhất</option><option value="vacancy">Nhiều phòng trống nhất</option>
          </select>
        </label>
      </div>
      <h2 ref={resultsTitle} tabIndex={-1} className="mb-3 mt-6 text-xl font-bold">Dãy trọ</h2>
      {error && <p role="alert" className="rounded-xl bg-white p-4">Chưa tải được danh sách dãy trọ. <button type="button" className={buttonClass} onClick={() => setRetry((value) => value + 1)}>Thử lại</button></p>}
      {!error && !result && <p role="status">Đang tải danh sách dãy trọ…</p>}
      {result?.items.length === 0 && <p role="status" className="rounded-xl border border-dashed border-slate-300 bg-white p-4">Chưa tìm thấy dãy trọ. Bạn có thể đổi từ khóa hoặc mở rộng bộ lọc.</p>}
      <ul className="space-y-3">
        {result?.items.map((cluster) => (
          <li key={cluster.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:flex">
            <div className="sm:w-1/3 sm:max-w-80 sm:shrink-0">
              <RoomPhotoGallery room={{ id: cluster.id, roomNumber: cluster.ten, areaM2: 0, basePrice: 0, imageUrls: getRoomPhotoUrls([cluster.anh_bia]) }} />
            </div>
            <div className="min-w-0 flex-1 space-y-2 p-4 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-lg font-bold [overflow-wrap:anywhere]">{cluster.ten}</h3>
                <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${cluster.so_phong_trong ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>{cluster.so_phong_trong ? `${cluster.so_phong_trong} phòng trống` : 'Hết phòng trống'}</span>
              </div>
              <p className="flex items-start gap-2 text-sm text-slate-700 [overflow-wrap:anywhere]"><Building2 size={16} aria-hidden="true" className="mt-0.5 shrink-0" />{cluster.dia_chi || 'Chưa có địa chỉ'}</p>
              <p className="text-lg font-bold text-emerald-900">
                {cluster.gia_thap === null ? 'Chưa có giá thuê' : <>{number.format(cluster.gia_thap)}{cluster.gia_cao !== null && cluster.gia_cao !== cluster.gia_thap ? ` – ${number.format(cluster.gia_cao)}` : ''} <span className="text-sm font-medium">đ/tháng</span></>}
              </p>
              <div className="flex flex-wrap gap-2 text-sm text-slate-700">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1"><Zap size={15} aria-hidden="true" />Điện {cluster.gia_dien === null ? 'chưa có giá' : `${number.format(cluster.gia_dien)} đ/kWh`}</span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1"><Droplet size={15} aria-hidden="true" />Nước {cluster.gia_nuoc === null ? 'chưa có giá' : `${number.format(cluster.gia_nuoc)} đ/m³`}</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={(event) => { trigger.current = event.currentTarget; setSelected(cluster); }}
                  className={`${buttonClass} bg-emerald-900 text-white hover:bg-emerald-800`}>Xem dãy trọ</button>
                <MapsLink address={cluster.dia_chi} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={page} hasNext={Boolean(result?.hasNext)} onPage={(next) => { setPage(next); resultsTitle.current?.focus(); }} />
      {selected && <ClusterDetail cluster={selected} loadRooms={loadRooms} onViewingRequest={onViewingRequest} onClose={() => {
        setSelected(null);
        requestAnimationFrame(() => trigger.current?.focus());
      }} />}
    </section>
  );
}
