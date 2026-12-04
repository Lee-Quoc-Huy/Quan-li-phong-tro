import type { User } from '../types';

export async function accountRequest<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/api/account/${path}`, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-WLDT-Account': '1' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || !('data' in result)) {
    if (response.status === 401) window.dispatchEvent(new Event('account-session-expired'));
    throw new Error(result?.message || 'Không kết nối được máy chủ đăng nhập.');
  }
  return result.data as T;
}

export const accountRpc = <T>(name: string, args: Record<string, unknown> = {}) =>
  accountRequest<T>(`rpc/${name}`, args);

export async function loginAccount(email: string, password: string) {
  const profile = await accountRequest<User | { status: 'pending_approval' | 'rejected' | 'locked' } | null>('login', { email, password });
  if (!profile) throw new Error('Email hoặc mật khẩu không đúng.');
  return profile;
}
