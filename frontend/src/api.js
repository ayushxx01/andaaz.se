import { fetchAuthSession, signOut } from 'aws-amplify/auth';

const base = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5001' : '')).replace(/\/+$/, '');

async function accessToken(forceRefresh = false) {
  const session = await fetchAuthSession({ forceRefresh });
  const token = session.tokens?.accessToken?.toString();
  if (!token) throw new Error('Please sign in again');
  return token;
}

export async function api(path, options = {}) {
  if (!base) throw new Error('VITE_API_URL is not configured');
  async function request(forceRefresh = false) {
    const token = await accessToken(forceRefresh);
    return fetch(base + '/api' + path, {
      ...options,
      headers: { ...options.headers, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    });
  }

  let response = await request();
  if (response.status === 401) {
    try {
      response = await request(true);
      if (response.status === 401) throw new Error('Session expired');
    } catch {
      await signOut().catch(() => {});
      throw new Error('Please sign in again');
    }
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}

export function post(path, body = {}) {
  return api(path, { method: 'POST', body: JSON.stringify(body) });
}

export async function upload(url, blob, type) {
  const response = await fetch(url, {
    method: 'PUT', headers: { 'Content-Type': type, 'If-None-Match': '*' }, body: blob,
  });
  if (!response.ok && response.status !== 412) throw new Error('Media upload failed');
}
