import { accountRequest, accountRpc } from './accountSession';
import type { User } from '../types';

export type Viewing = {
  id: string;
  room_name: string;
  house_name: string;
  name: string;
  phone: string;
  starts_at: string;
  alternative_at: string | null;
  note: string;
  status: 'pending' | 'accepted' | 'proposed' | 'rejected' | 'cancelled';
};
export type LandlordApplication = {
  auth_id: string; name: string; phone: string; email: string;
  house_name: string; address: string; status: 'pending' | 'approved' | 'rejected';
};

export const rentalRpc = accountRpc;

export async function getVerifiedRentalAccount() {
  return (await accountRequest<User | null>('session')) ?? { status: 'locked' as const };
}

export function visitTime(date: string, time: string) {
  return `${date}T${time}:00+07:00`;
}

const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
});
export const formatVisit = (value: string) => vietnamTime.format(new Date(value));
