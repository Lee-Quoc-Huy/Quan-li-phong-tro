import { useEffect, useRef, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { Contract, LandlordSettings, Room, User } from '../../types';
import { agreementDate, agreementMoney, makeTenantAgreement } from './tenantAgreement';
import './TenantAgreementPreview.css';

type Props = { contract: Contract; tenant?: User; landlord?: User; room?: Room; settings?: LandlordSettings };

export function TenantAgreementPreview({ contract, tenant, landlord, room, settings }: Props) {
  const paper = useRef<HTMLDivElement>(null);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [appendix, setAppendix] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const target = paper.current;
    if (!target) return;
    let active = true;
    let objectUrl: string | undefined;
    setDownloadUrl('');
    setError('');
    setAppendix(null);
    target.replaceChildren();

    async function load() {
      const [file, { renderAsync }] = await Promise.all([
        makeTenantAgreement(contract, tenant, landlord, room, settings), import('docx-preview'),
      ]);
      if (!active) return;
      const preview = document.createElement('div');
      await renderAsync(file, preview, undefined, { className: 'lease-page', ignoreWidth: true, ignoreHeight: true });
      if (!active) return;
      const appendixHeading = Array.from(preview.querySelectorAll<HTMLElement>('section p'))
        .find((paragraph) => paragraph.textContent?.trim() === 'PHỤ LỤC 01');
      target?.replaceChildren(...preview.childNodes);
      setAppendix(appendixHeading ?? null);
      objectUrl = URL.createObjectURL(file);
      setDownloadUrl(objectUrl);
    }

    void load().catch(() => { if (active) setError('Chưa tải được hợp đồng. Vui lòng thử lại.'); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [contract, tenant, landlord, room, settings, retry]);

  const address = contract.agreementRates?.houseAddress || settings?.houseAddress || landlord?.houseAddress;
  const landlordName = contract.landlordName === 'Chủ trọ' ? landlord?.name : contract.landlordName || landlord?.name;
  const tenantName = contract.tenantName === 'Khách thuê' ? tenant?.name || contract.tenantName : contract.tenantName || tenant?.name;
  const draft = contract.status === 'pending';
  const status = { active: 'Đã nhận phòng', pending: 'Bản nháp', expired: 'Đã hết hạn', terminated: 'Đã kết thúc' }[contract.status];
  const info = [
    ['Bên cho thuê', landlordName || '—'], ['Bên thuê', tenantName || '—'], ['Địa chỉ dãy trọ', address || '—'],
    ['Thời hạn thuê', `${agreementDate(contract.startDate)} – ${agreementDate(contract.endDate)}`],
    ['Tiền thuê mỗi tháng', agreementMoney(contract.monthlyRent)], ['Tiền đặt cọc', agreementMoney(contract.depositAmount)],
  ];

  return (
    <section className="space-y-4" aria-labelledby="tenant-agreement-heading">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-linear-to-br from-emerald-950 to-emerald-800 p-5 text-white sm:p-7">
        <div className="min-w-0">
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${draft ? 'bg-amber-100 text-amber-950' : 'bg-emerald-100 text-emerald-950'}`}>{status}</span>
          <h1 id="tenant-agreement-heading" className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Hợp đồng thuê phòng</h1>
          <p className="mt-1 text-sm text-emerald-50">Phòng {contract.roomNumber}{address && ` · ${address}`}</p>
        </div>
        {downloadUrl && (
          <a className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-lime-200 px-4 text-sm font-bold text-emerald-950 hover:bg-lime-300"
            href={downloadUrl} download={`${draft ? 'Ban-nhap-' : ''}Hop-dong-${contract.contractCode.replace(/[^\p{L}\p{N}-]+/gu, '-')}.docx`}>
            <Download size={17} aria-hidden="true" /> Tải file Word
          </a>
        )}
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_235px]">
        <div className="min-w-0 overflow-hidden rounded-2xl border border-emerald-950/10 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4">
            <div>
              <h2 className="flex items-center gap-2 font-bold"><FileText size={18} aria-hidden="true" /> Xem trước hợp đồng</h2>
              <p className="mt-1 text-sm text-slate-600">Số {contract.contractCode}</p>
            </div>
            {appendix && <button type="button" className="min-h-11 rounded-xl border border-emerald-950/15 px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
              onClick={() => appendix.scrollIntoView({ block: 'start' })}>Đến phụ lục</button>}
          </div>
          {!downloadUrl && <div role="status" className="px-4 pb-4 text-sm text-slate-600">
            {error || 'Đang điền thông tin vào mẫu hợp đồng…'}
            {error && <button type="button" className="ml-3 font-semibold text-emerald-900 underline" onClick={() => setRetry(retry + 1)}>Thử lại</button>}
          </div>}
          <div ref={paper} className="tenant-agreement-paper" aria-busy={!downloadUrl && !error} />
        </div>
        <aside className="rounded-2xl border border-emerald-950/10 bg-white p-4">
          <h2 className="font-bold">Thông tin hợp đồng</h2>
          <dl className="mt-2 divide-y divide-emerald-950/10">
            {info.map(([label, value]) => <div key={label} className="py-2"><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-0.5 break-words text-sm font-semibold">{value}</dd></div>)}
          </dl>
          <p className="mt-2 text-xs text-slate-600">Dấu “—” là thông tin chưa được bổ sung.</p>
        </aside>
      </div>
    </section>
  );
}
