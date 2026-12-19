const base = import.meta.env.VITE_API_URL || 'http://localhost:5001';

export async function api(path, options = {}) {
  const response = await fetch(base + '/api' + path, {
    ...options, headers: { 'Content-Type': 'application/json', ...options.headers },
  });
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
