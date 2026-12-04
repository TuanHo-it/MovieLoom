// Khi chay production qua Nginx hoac ngrok, dung relative path "" de request /api/* tu dong di qua reverse proxy.
// Xu ly triet de truong hop Docker build args truyen vao chuoi rong co ngoac kep '""'
let rawUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
if (rawUrl === '""' || rawUrl === "''") {
  rawUrl = '';
} else {
  rawUrl = rawUrl.replace(/^["']|["']$/g, '').replace(/\/$/, '');
}

const API_BASE_URL = rawUrl;

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export { API_BASE_URL };
