import { useEffect, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { accountRequest } from '../../lib/accountSession';
import { PhotoPicker } from './PhotoPicker';

async function compressPhoto(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 12 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Chưa xử lý được ảnh.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', .82));
    if (!jpeg || jpeg.size > 1048576) throw new Error('Ảnh sau khi nén vẫn lớn hơn 1 MB. Hãy chọn ảnh nhỏ hơn.');
    return jpeg;
  } finally { bitmap.close(); }
}

function PhotoSide({ side, label }: { side: 'front' | 'back'; label: string }) {
  const [photo, setPhoto] = useState<Blob>();
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const path = `contract-identity-photo/${side}`;
  useEffect(() => {
    const request = new AbortController();
    void fetch(`/api/account/${path}`, { cache: 'no-store', signal: request.signal }).then(async (response) => {
      if (response.status === 404) return;
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg')) {
        throw new Error((await response.json().catch(() => null))?.message || 'Chưa tải được ảnh đã lưu.');
      }
      setPhoto(await response.blob());
    }).catch(error => { if (!request.signal.aborted) setMessage(error.message); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [path]);
  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function upload(file: File) {
    setBusy(true);
    setMessage('');
    try {
      const jpeg = await compressPhoto(file);
      const result = await fetch(`/api/account/${path}`, { method: 'POST', headers: {
        'Content-Type': 'image/jpeg', 'X-WLDT-Account': '1',
      }, body: jpeg });
      if (!result.ok) throw new Error((await result.json().catch(() => null))?.message || 'Chưa lưu được ảnh.');
      setPhoto(jpeg);
      setMessage('Đã lưu ảnh.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Chưa lưu được ảnh.'); }
    finally { setBusy(false); }
  }

  const picker = (text: string, camera = false) => <PhotoPicker compact label={text}
      aria-label={`${text} CCCD ${label.toLowerCase()}`} accept="image/jpeg,image/png,image/webp"
      capture={camera ? 'environment' : undefined} disabled={busy || loading} onChange={(event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (file) void upload(file);
      }} />;

  return <div className="space-y-3 rounded-xl border border-slate-200 p-3">
    <h3 className="font-semibold">{label}</h3>
    {preview ? <img src={preview} alt={`CCCD ${label.toLowerCase()}`} className="max-h-44 w-full rounded-lg bg-slate-100 object-contain" />
      : <div className="flex min-h-20 items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-200 bg-emerald-50 text-sm text-emerald-900">
          <ImagePlus size={18} aria-hidden="true" /> {loading ? 'Đang tải ảnh…' : 'Chưa có ảnh'}
        </div>}
    <div className="flex flex-wrap gap-2">
      {picker(photo ? 'Thay ảnh' : 'Thêm ảnh')}{picker('Chụp ảnh', true)}
      {photo && <button type="button" className="min-h-11 px-2 text-sm font-semibold text-rose-800" disabled={busy} onClick={async () => {
        if (!window.confirm(`Xóa ảnh CCCD ${label.toLowerCase()}?`)) return;
        setBusy(true);
        try { await accountRequest(path, { remove: true }); setPhoto(undefined); setMessage('Đã xóa ảnh.'); }
        catch (error) { setMessage(error instanceof Error ? error.message : 'Chưa xóa được ảnh.'); }
        finally { setBusy(false); }
      }}>Xóa ảnh</button>}
    </div>
    {(busy || message) && <p role="status" className="text-sm">{busy ? 'Đang xử lý ảnh…' : message}</p>}
  </div>;
}

export function ContractIdentityPhotos() {
  return <section className="space-y-3 border-t border-slate-200 pt-4" aria-labelledby="identity-photo-heading">
    <h3 id="identity-photo-heading" className="font-bold">Ảnh CCCD hai mặt <span className="text-sm font-normal">(tùy chọn)</span></h3>
    <p className="text-sm text-slate-600">Chỉ tài khoản của bạn xem được ảnh. Ảnh được lưu riêng với hợp đồng Word.</p>
    <p className="text-sm text-slate-600">Chọn ảnh JPG, PNG hoặc WebP tối đa 12 MB. Ảnh được lưu ngay sau khi chọn.</p>
    <p className="text-sm text-slate-600">Tài khoản đã lưu ảnh có thể liên hệ quản trị viên khi cần khôi phục mật khẩu.</p>
    <div className="grid gap-3 sm:grid-cols-2"><PhotoSide side="front" label="Mặt trước" /><PhotoSide side="back" label="Mặt sau" /></div>
  </section>;
}
