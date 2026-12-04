import React, { useEffect, useRef, useState } from 'react';
import type { Contract, LandlordSettings } from '../../types';
import { agreementMoney } from '../RoleTenant/tenantAgreement';
import { accountRequest } from '../../lib/accountSession';
import type { ContractIdentity } from '../Common/ContractIdentitySettings';

type Field = [key: string, label: string, type?: 'date' | 'number', optional?: boolean];
const equipment = ['Chìa khóa', 'Máy lạnh', 'Quạt', 'Giường', 'Tủ quần áo', 'Bóng đèn', 'Thiết bị vệ sinh', 'Thiết bị khác'];
const landlordFields = [
  ['landlordBirth', 'Ngày sinh'], ['landlordIdDate', 'Ngày cấp CCCD'],
  ['landlordIdPlace', 'Nơi cấp CCCD'], ['landlordAddress', 'Địa chỉ thường trú'],
];
const sections: [string, Field[]][] = [
  ['Hồ sơ khách thuê', [
    ['tenantBirth', 'Ngày sinh khách thuê', 'date'], ['tenantIdDate', 'Ngày cấp CCCD khách thuê', 'date'],
    ['tenantIdPlace', 'Nơi cấp CCCD khách thuê'], ['tenantAddress', 'Thường trú của khách thuê'], ['occupation', 'Nghề nghiệp', undefined, true],
  ]],
  ['Phòng và người ở cùng', [
    ['roomType', 'Loại phòng'], ['capacity', 'Số người tối đa', 'number'], ['occupants', 'Số người dự kiến ở', 'number'],
    ['companionName', 'Tên người ở cùng', undefined, true], ['companionId', 'CCCD người ở cùng', undefined, true], ['companionRelation', 'Quan hệ', undefined, true],
    ['companionName2', 'Tên người ở cùng thứ hai', undefined, true], ['companionId2', 'CCCD người thứ hai', undefined, true], ['companionRelation2', 'Quan hệ người thứ hai', undefined, true],
    ['companionName3', 'Tên người ở cùng thứ ba', undefined, true], ['companionId3', 'CCCD người thứ ba', undefined, true], ['companionRelation3', 'Quan hệ người thứ ba', undefined, true],
  ]],
  ['Thời hạn thuê và khoản thu', [
    ['signedAt', 'Ngày ký', 'date'], ['effectiveDate', 'Ngày hiệu lực', 'date'], ['startDate', 'Bắt đầu thuê', 'date'], ['endDate', 'Kết thúc thuê', 'date'],
    ['monthlyRent', 'Tiền thuê mỗi tháng (đ)', 'number'], ['depositAmount', 'Tiền cọc (đ)', 'number'], ['parking', 'Gửi xe (đ/xe/tháng)', 'number', true],
    ['paymentStart', 'Ngày bắt đầu thu', 'number'], ['paymentEnd', 'Ngày cuối thanh toán', 'number'], ['grace', 'Số ngày gia hạn', 'number', true],
    ['lateInterest', 'Lãi chậm trả', undefined, true], ['notice', 'Số ngày báo trước', 'number', true], ['rules', 'Nội quy bổ sung', undefined, true],
  ]],
  ['Biên bản bàn giao', [
    ['handoverDate', 'Ngày bàn giao', 'date'], ['electricity', 'Chỉ số điện (kWh)', 'number'], ['water', 'Chỉ số nước (m³)', 'number'],
    ['condition', 'Hiện trạng phòng'], ['notes', 'Ghi chú và ảnh đính kèm nếu có (đường dẫn)', undefined, true],
    ...equipment.flatMap<Field>((name, n) => [[`quantity${n}`, `${name} · Số lượng`, 'number', true], [`condition${n}`, `${name} · Tình trạng`, undefined, true]]),
  ]],
];

export function ContractConfirmation({ contract, settings, onClose, onConfirm, onOpenProfile }: {
  contract: Contract;
  settings: LandlordSettings;
  onClose: () => void;
  onConfirm: (contract: Contract) => Promise<void>;
  onOpenProfile: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [prefill, setPrefill] = useState<Record<string, string | number | undefined> | null>(null);
  const [prefillFailed, setPrefillFailed] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    void accountRequest<{ landlord: ContractIdentity; tenant: ContractIdentity; room: { rentalType?: string; maxOccupants?: number; parkingFee?: number } }>(
      `contract-identity?contractId=${encodeURIComponent(contract.id)}`,
    ).then(({ landlord, tenant: guest, room }) => {
      if (active) setPrefill({ landlordBirth: landlord.birth, landlordIdDate: landlord.idDate, landlordIdPlace: landlord.idPlace,
        landlordAddress: landlord.address, tenantBirth: guest.birth, tenantIdDate: guest.idDate, tenantIdPlace: guest.idPlace,
        tenantAddress: guest.address, occupation: guest.occupation, roomType: room.rentalType, capacity: room.maxOccupants, parking: room.parkingFee });
    }).catch(() => { if (active) { setPrefill({}); setPrefillFailed(true); } });
    return () => { active = false; };
  }, [contract.id]);

  const defaults = { ...prefill, ...contract.agreementDetails, startDate: contract.startDate, endDate: contract.endDate,
    signedAt: contract.signedAt, monthlyRent: contract.monthlyRent, depositAmount: contract.depositAmount } as Record<string, string | number>;
  const ownerReady = landlordFields.every(([key]) => prefill?.[key]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const { signedAt, startDate, endDate, monthlyRent, depositAmount, ...agreementDetails } = values;
    setSaving(true);
    setError('');
    try {
      await onConfirm({ ...contract, signedAt, startDate, endDate, monthlyRent: Number(monthlyRent), depositAmount: Number(depositAmount), agreementDetails });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa xác nhận được hợp đồng.');
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="confirm-contract-heading" onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[min(calc(100%-1.5rem),56rem)] max-w-none overflow-auto rounded-2xl bg-white p-0 text-emerald-950 backdrop:bg-emerald-950/60">
      <header className="bg-emerald-950 p-5 text-white sm:p-6">
        <p className="text-sm text-emerald-200">Bản nháp · {contract.contractCode}</p>
        <h2 id="confirm-contract-heading" className="text-xl font-bold sm:text-2xl">Xác nhận hợp đồng thuê</h2>
        <p className="mt-1 text-sm text-emerald-100">{contract.roomNumber} · {contract.landlordName} · {contract.tenantName}</p>
      </header>
      <form className="space-y-3 p-4 sm:p-6" onSubmit={submit} onInvalid={(event) => {
        const group = (event.target as HTMLElement).closest('details');
        if (group) group.open = true;
      }}>
        <p className="text-sm text-slate-600">Kiểm tra thông tin trước khi xác nhận. Khách thuê sẽ xem và tải hợp đồng ngay sau khi lưu.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-emerald-50 p-3 text-sm">
          <span>Điện <strong>{agreementMoney(settings.electricityRate, '/kWh')}</strong></span>
          <span>Nước <strong>{agreementMoney(settings.waterRate, '/m³')}</strong></span>
          <span>Internet <strong>{agreementMoney(settings.internetFee, '/tháng')}</strong></span>
          <span>Vệ sinh <strong>{agreementMoney(settings.garbageFee, '/tháng')}</strong></span>
          <span>Dịch vụ <strong>{agreementMoney(settings.serviceFee)}</strong></span>
        </div>
        {!prefill && <p role="status" className="text-sm">Đang lấy dữ liệu hồ sơ và phòng…</p>}
        {prefillFailed && <p role="status" className="text-sm">Chưa lấy được hồ sơ. Hãy đóng và mở lại hợp đồng.</p>}
        {prefill && !prefillFailed && <section className="space-y-2 rounded-xl border border-emerald-900/15 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Bên A · Chủ trọ</h3>
            <button type="button" onClick={onOpenProfile} disabled={saving} className="min-h-11 px-2 text-sm font-semibold text-emerald-800 underline">Sửa hồ sơ</button>
          </div>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {landlordFields.map(([key, label]) => <div key={key}><dt className="text-slate-600">{label}</dt><dd className="font-medium">{String(prefill[key] || 'Chưa bổ sung').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')}</dd></div>)}
          </dl>
          {!ownerReady && <p className="text-sm text-amber-900">Hoàn tất hồ sơ chủ trọ trước khi xác nhận.</p>}
        </section>}
        {prefill && sections.map(([title, fields]) => (
          <details key={title} className="rounded-xl border border-emerald-900/15 p-3">
            <summary className="cursor-pointer py-2 font-semibold">{title}</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(([key, label, type = 'text', optional]) => (
                <label key={key} className="grid content-start gap-1 text-sm font-medium">
                  {label}{optional ? ' (tùy chọn)' : ''}
                  <input name={key} type={type} defaultValue={defaults[key]} required={!optional} maxLength={500}
                    readOnly={title === 'Hồ sơ khách thuê' && Boolean(prefill[key])}
                    min={type === 'number' ? (key.startsWith('payment') || key === 'occupants' || key === 'capacity' ? 1 : 0) : undefined}
                    max={type === 'number' && key.startsWith('payment') ? 31 : undefined}
                    step={key === 'electricity' || key === 'water' ? 'any' : undefined}
                    className="min-h-11 min-w-0 rounded-lg border border-emerald-900/20 bg-white px-2.5" />
                </label>
              ))}
            </div>
          </details>
        ))}
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="min-h-11 rounded-lg border border-emerald-900/20 px-4">Hủy</button>
          <button type="submit" disabled={saving || !ownerReady} className="min-h-11 rounded-lg bg-emerald-800 px-4 font-semibold text-white disabled:opacity-60">
            {saving ? 'Đang xác nhận…' : 'Xác nhận hợp đồng'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
