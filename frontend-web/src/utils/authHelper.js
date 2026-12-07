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
  localStorage.removeItem('authToken');
  localStorage.removeItem('authUser');
  window.dispatchEvent(new Event('auth-change'));
}

export function getValidToken() {
  const token = localStorage.getItem('authToken');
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
