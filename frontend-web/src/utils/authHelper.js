import { apiUrl } from '../config/api';

const SESSION_KEYS_TO_CLEAR = [
  'movieloom_chatbot_session_v1',
  'lastBookingMovieId'
];

const LOCAL_SEARCH_HISTORY_KEY = 'movieloom_recent_searches_v1';

// Dong bo su kien dang nhap / dang xuat giua cac tab trinh duyet
if (typeof window !== 'undefined' && !window.__movieloomStorageSyncAttached) {
  window.__movieloomStorageSyncAttached = true;
  window.addEventListener('storage', (event) => {
    if (event.key === 'authToken' || event.key === 'authUser' || event.key === null) {
      window.dispatchEvent(new Event('auth-change'));
    }
  });
}

export function isTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const payload = JSON.parse(jsonPayload);
    if (!payload.exp) return false;
    // Tru hao 5 giay de tranh het han sat nut
    return Date.now() >= (payload.exp * 1000) - 5000;
  } catch {
    return true;
  }
}

export function clearAuth() {
  try {
    localStorage.removeItem('authToken');
    localStorage.removeItem('authUser');
    localStorage.removeItem(LOCAL_SEARCH_HISTORY_KEY);
  } catch {
    // Bo qua neu trinh duyet chan localStorage
  }

  try {
    SESSION_KEYS_TO_CLEAR.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Bo qua neu trinh duyet chan sessionStorage
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth-change'));
  }
}

export async function logoutUser() {
  let token = null;
  try {
    token = localStorage.getItem('authToken');
  } catch {
    token = null;
  }

  // Xoa ngay lap tuc trang thai o client de UI phan hoi tuc thi
  clearAuth();

  // Gui yeu cau thu hoi JWT len Gateway / Identity Service
  if (token) {
    try {
      await fetch(apiUrl('/api/v1/auth/logout'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        keepalive: true
      });
    } catch {
      // Bo qua loi mang khi dang xuat
    }
  }
}

export function getValidToken() {
  let token = null;
  try {
    token = localStorage.getItem('authToken');
  } catch {
    return null;
  }
  if (!token) return null;
  if (isTokenExpired(token)) {
    clearAuth();
    return null;
  }
  return token;
}

export function handleAuthError(responseOrStatus) {
  const status = typeof responseOrStatus === 'number' ? responseOrStatus : responseOrStatus?.status;
  if (status === 401 || status === 403) {
    clearAuth();
    return true;
  }
  return false;
}
