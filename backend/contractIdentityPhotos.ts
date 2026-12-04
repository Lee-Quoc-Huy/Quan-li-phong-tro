export function identityPhotoStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) return null;
  const endpoint = `${url.replace(/\/$/, '')}/storage/v1/object`;
  return {
    fetch(path: string, options: RequestInit = {}, authenticated = false) {
      return fetch(`${endpoint}/${authenticated ? 'authenticated/' : ''}contract-identity/${path}`, {
        ...options,
        headers: { apikey: key, Authorization: `Bearer ${key}`, ...options.headers },
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
      });
    },
    remove(path: string) {
      return fetch(`${endpoint}/contract-identity`, {
        method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [path] }), signal: AbortSignal.timeout(10_000), redirect: 'error',
      });
    },
  };
}
