import { supabase } from './supabase';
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

export async function rentalRpc<T>(functionName: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Chưa kết nối Supabase.');
  const { data, error } = await supabase.rpc(functionName, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function getVerifiedRentalAccount() {
  return rentalRpc<User | { status: 'pending' | 'rejected' | 'locked' }>('rental_account');
}

export function visitTime(date: string, time: string) {
  return `${date}T${time}:00+07:00`;
}

const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
});
export const formatVisit = (value: string) => vietnamTime.format(new Date(value));
