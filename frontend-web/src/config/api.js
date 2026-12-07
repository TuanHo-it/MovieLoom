// Dung duong dan tuong doi khi chay qua Nginx/ngrok va bo ngoac kep thua tu Docker arg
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
