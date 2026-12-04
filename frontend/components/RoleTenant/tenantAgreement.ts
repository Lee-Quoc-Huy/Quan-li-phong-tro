import templateUrl from './rental-contract-template.docx?url';
import type { Contract, LandlordSettings, Room, User } from '../../types';

const number = new Intl.NumberFormat('vi-VN');
export const agreementDate = (value?: string) => value?.replace(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/, '$3/$2/$1') || '—';
export const agreementMoney = (value?: number, unit = '') => Number.isFinite(value) ? `${number.format(value!)} VNĐ${unit}` : '—';
const xmlEscapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const wordMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function makeTenantAgreement(contract: Contract, tenant?: User, landlord?: User, room?: Room, settings?: LandlordSettings) {
  const [response, { strFromU8, strToU8, unzipSync, zipSync }] = await Promise.all([fetch(templateUrl), import('fflate')]);
  if (!response.ok) throw new Error('Không tải được mẫu Word.');
  const archive = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const documentPath = 'word/document.xml';
  const rates = contract.agreementRates ?? settings;
  const address = rates?.houseAddress || landlord?.houseAddress;
  const roomNumber = contract.agreementProperty ? contract.roomNumber : room?.roomNumber || contract.roomNumber;
  const area = contract.agreementProperty ? contract.agreementProperty.areaM2 : room?.areaM2;
  const signingDate = agreementDate(contract.signedAt);
  const property = (label: string, value?: string) => `${label}: ${value?.trim() || '—'}`;
  const deposit = agreementMoney(contract.depositAmount);
  const houseFields: Record<number, string> = {
    5: property('Số', contract.status === 'pending' ? `${contract.contractCode} (BẢN NHÁP)` : contract.contractCode),
    6: `Hôm nay, ngày ${signingDate}, tại ${address || '—'}, chúng tôi gồm:`,
    9: property('Họ và tên', contract.landlordName === 'Chủ trọ' ? landlord?.name : contract.landlordName || landlord?.name),
    10: 'Ngày sinh: —', 11: property('Số CCCD', contract.agreementProperty?.landlordIdCard ?? landlord?.idCard), 12: 'Ngày cấp: —  Nơi cấp: —',
    13: 'Địa chỉ thường trú: —', 14: property('Số điện thoại', contract.agreementProperty?.landlordPhone ?? landlord?.phone),
    15: property('Số tài khoản ngân hàng (nếu có)', rates?.accountNumber),
    17: property('Họ và tên', contract.tenantName === 'Khách thuê' ? tenant?.name || contract.tenantName : contract.tenantName || tenant?.name),
    18: 'Ngày sinh: —', 19: property('Số CCCD', contract.tenantIdCard || tenant?.idCard),
    20: 'Ngày cấp: —  Nơi cấp: —', 21: 'Địa chỉ thường trú: —',
    22: property('Số điện thoại', contract.tenantPhone || tenant?.phone), 23: 'Nghề nghiệp: —', 24: 'Số người dự kiến ở: —',
    44: property('Địa chỉ khu trọ', address), 45: property('Số phòng', roomNumber),
    46: property('Diện tích phòng', area ? `${number.format(area)} m²` : undefined),
    47: 'Loại phòng: —', 49: 'Số người tối đa được phép ở: —', 50: 'Tình trạng phòng khi bàn giao: —',
    51: property('Các trang thiết bị đi kèm', (contract.agreementProperty?.amenities ?? room?.amenities)?.join(', ')),
    54: `Thời hạn thuê: Từ ${agreementDate(contract.startDate)} đến ${agreementDate(contract.endDate)}.`,
    55: `Ngày bắt đầu thuê: ${agreementDate(contract.startDate)}`,
    56: `Ngày kết thúc hợp đồng: ${agreementDate(contract.endDate)}`, 57: 'Ngày bàn giao phòng: —',
    65: agreementMoney(contract.monthlyRent), 67: agreementMoney(rates?.electricityRate, '/kWh'),
    69: agreementMoney(rates?.waterRate, '/m³'), 71: agreementMoney(rates?.internetFee, '/tháng'),
    73: agreementMoney(rates?.garbageFee, '/tháng'), 75: '—', 77: agreementMoney(rates?.serviceFee), 79: deposit,
    86: 'Ngày bắt đầu tính tiền thuê hằng tháng: —',
    87: 'Thời hạn thanh toán hằng tháng: —', 88: 'Ngày thanh toán chậm nhất hằng tháng: —',
    92: property('Chủ tài khoản', rates?.accountName), 93: property('Số tài khoản', rates?.accountNumber),
    94: property('Ngân hàng', rates?.bankName), 97: `Bên B đặt cọc cho Bên A số tiền: ${deposit}.`,
    106: 'Thời gian gia hạn thanh toán: —', 108: 'Lãi chậm trả (nếu có): — và phải phù hợp quy định pháp luật.',
    154: property('Các quy định nội quy bổ sung', contract.terms?.join(' ')), 169: 'Thời gian báo trước khi chấm dứt theo thỏa thuận thông thường: —',
    189: 'Hợp đồng có hiệu lực từ ngày — hoặc từ thời điểm khác do hai bên thỏa thuận.', 197: 'Ngày bàn giao: —',
    198: property('Địa chỉ phòng', [roomNumber, address].filter(Boolean).join(', ')),
    237: 'Chỉ số điện: —', 238: 'Chỉ số nước: —', 239: 'Tình trạng tường, trần, nền, cửa, nhà vệ sinh: —',
    240: 'Ghi chú và hình ảnh hiện trạng đính kèm: —',
  };

  const details = contract.agreementDetails;
  if (details) {
    const from = (key: string) => /(?:Birth|IdDate)$/.test(key) ? agreementDate(details[key]) : details[key]?.trim() || '—';
    const ff = (label: string, key: string) => property(label, /(?:Birth|IdDate)$/.test(key) ? agreementDate(details[key]) : details[key]);
    Object.assign(houseFields, {
      10: ff('Ngày sinh', 'landlordBirth'), 12: `Ngày cấp: ${from('landlordIdDate')}  Nơi cấp: ${from('landlordIdPlace')}`,
      13: ff('Địa chỉ thường trú', 'landlordAddress'), 18: ff('Ngày sinh', 'tenantBirth'),
      20: `Ngày cấp: ${from('tenantIdDate')}  Nơi cấp: ${from('tenantIdPlace')}`, 21: ff('Địa chỉ thường trú', 'tenantAddress'),
      23: ff('Nghề nghiệp', 'occupation'), 24: ff('Số người dự kiến ở', 'occupants'),
      47: ff('Loại phòng', 'roomType'), 49: ff('Số người tối đa được phép ở', 'capacity'), 50: ff('Tình trạng phòng khi bàn giao', 'condition'),
      57: `Ngày bàn giao phòng: ${agreementDate(details.handoverDate)}`, 75: agreementMoney(details.parking ? Number(details.parking) : undefined, '/xe/tháng'),
      86: ff('Ngày bắt đầu tính tiền thuê hằng tháng', 'paymentStart'),
      87: `Thời hạn thanh toán hằng tháng: Từ ngày ${from('paymentStart')} đến ngày ${from('paymentEnd')}.`,
      88: ff('Ngày thanh toán chậm nhất hằng tháng', 'paymentEnd'), 106: ff('Thời gian gia hạn thanh toán (ngày)', 'grace'),
      108: `Lãi chậm trả (nếu có): ${from('lateInterest')} và phải phù hợp quy định pháp luật.`,
      154: ff('Các quy định nội quy bổ sung', 'rules'), 169: ff('Thời gian báo trước khi chấm dứt theo thỏa thuận thông thường (ngày)', 'notice'),
      189: `Hợp đồng có hiệu lực từ ngày ${agreementDate(details.effectiveDate)} hoặc từ thời điểm khác do hai bên thỏa thuận.`,
      197: `Ngày bàn giao: ${agreementDate(details.handoverDate)}`,
      237: ff('Chỉ số điện (kWh)', 'electricity'), 238: ff('Chỉ số nước (m³)', 'water'),
      239: ff('Tình trạng tường, trần, nền, cửa, nhà vệ sinh', 'condition'), 240: ff('Ghi chú và hình ảnh hiện trạng đính kèm', 'notes'),
    });
    ['', '2', '3'].filter((suffix) => details[`companionName${suffix}`]?.trim()).forEach((suffix, index) => {
      const row = 30 + index * 4;
      houseFields[row] = String(index + 1);
      houseFields[row + 1] = from(`companionName${suffix}`);
      houseFields[row + 2] = from(`companionId${suffix}`);
      houseFields[row + 3] = from(`companionRelation${suffix}`);
    });
    for (let index = 0; index < 8; index++) {
      houseFields[205 + index * 4] = from(`quantity${index}`);
      houseFields[206 + index * 4] = from(`condition${index}`);
    }
  }

  const filled = strFromU8(archive[documentPath]).replace(/\[\[SLOT_(\d+)\]\]/g, (_, index: string) =>
    (houseFields[Number(index)] ?? '—').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, (character) => xmlEscapes[character]));
  archive[documentPath] = strToU8(filled);
  const packed = zipSync(archive);
  const output = new ArrayBuffer(packed.length);
  new Uint8Array(output).set(packed);
  return new Blob([output], { type: wordMimeType });
}
