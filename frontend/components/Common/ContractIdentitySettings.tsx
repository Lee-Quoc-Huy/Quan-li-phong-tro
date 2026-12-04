import { useEffect, useState } from 'react';
import { accountRequest } from '../../lib/accountSession';
import { ContractIdentityPhotos } from './ContractIdentityPhotos';

export type ContractIdentity = Partial<Record<'birth' | 'idDate' | 'idPlace' | 'address' | 'occupation', string>>;

export function ContractIdentitySettings({ tenant }: { tenant: boolean }) {
  const [data, setData] = useState<ContractIdentity | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [photosEnabled, setPhotosEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    void accountRequest<ContractIdentity>('contract-identity').then((value) => { if (active) setData(value); })
      .catch(() => { if (active) setMessage('Chưa tải được hồ sơ hợp đồng. Hãy tải lại trang để thử lại.'); });
    void accountRequest<{ photosEnabled: boolean }>('contract-identity-status')
      .then((value) => { if (active) setPhotosEnabled(value.photosEnabled); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const fields = [
    { key: 'birth', label: 'Ngày sinh', type: 'date' }, { key: 'idDate', label: 'Ngày cấp CCCD', type: 'date' },
    { key: 'idPlace', label: 'Nơi cấp CCCD', type: 'text' }, { key: 'address', label: 'Địa chỉ thường trú', type: 'text' },
    ...(tenant ? [{ key: 'occupation', label: 'Nghề nghiệp', type: 'text' }] : []),
  ] as { key: keyof ContractIdentity; label: string; type: string }[];
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="contract-identity-heading">
    <h2 id="contract-identity-heading" className="font-bold text-emerald-950">Hồ sơ dùng cho hợp đồng</h2>
    <p className="text-sm text-slate-600">Điền một lần để dùng lại khi lập hợp đồng. Tên, số điện thoại và số CCCD lấy từ phần thông tin cá nhân.</p>
    {data && <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      setMessage('');
      setSaving(true);
      try {
        await accountRequest<ContractIdentity>('contract-identity', values);
        setMessage('Đã lưu hồ sơ dùng cho hợp đồng.');
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Chưa lưu được hồ sơ.'); }
      finally { setSaving(false); }
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(({ key, label, type }) => <label key={key} className="grid gap-1 text-sm font-medium">{label}
          <input name={key} type={type} defaultValue={data[key]} maxLength={250} className="min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3" />
        </label>)}
      </div>
      <button type="submit" disabled={saving} className="min-h-11 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white disabled:opacity-60">
        {saving ? 'Đang lưu…' : 'Lưu hồ sơ hợp đồng'}
      </button>
    </form>}
    {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
    <ContractIdentityPhotos enabled={photosEnabled} />
  </section>;
}
