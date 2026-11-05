// Khi chạy production qua Nginx hoặc ngrok, dùng relative path "" để request /api/* tự động đi qua reverse proxy.
// Xử lý triệt để trường hợp Docker build args truyền vào chuỗi rỗng có ngoặc kép '""'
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
