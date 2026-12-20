import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production') {
    const { VITE_API_URL } = loadEnv(mode, process.cwd(), 'VITE_');
    let url;
    try { url = new URL(VITE_API_URL); } catch { /* validated below */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        ['localhost', '0.0.0.0', '[::1]'].includes(url.hostname) || url.hostname.startsWith('127.')) {
      throw new Error('Set VITE_API_URL to the public HTTPS backend URL for production builds');
    }
  }
  return { plugins: [react()], server: { host: 'localhost', port: 5173, strictPort: true } };
});
