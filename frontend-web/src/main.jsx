import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'

// Chi gan header bo qua canh bao ngrok cho request noi bo hoac ngrok de tranh loi CORS
function isInternalOrNgrokUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  if (urlStr.startsWith('/')) return true;
  try {
    const parsed = new URL(urlStr, window.location.origin);
    return (
      parsed.origin === window.location.origin ||
      parsed.hostname.includes('ngrok')
    );
  } catch {
    return false;
  }
}

const nativeFetch = window.fetch.bind(window);
window.fetch = function (resource, init = {}) {
  const urlStr = typeof resource === 'string' ? resource : resource?.url || '';
  if (!isInternalOrNgrokUrl(urlStr)) {
    return nativeFetch(resource, init);
  }
  const headers = new Headers(init.headers || {});
  if (!headers.has('ngrok-skip-browser-warning')) {
    headers.set('ngrok-skip-browser-warning', 'true');
  }
  return nativeFetch(resource, { ...init, headers });
};

axios.interceptors.request.use((config) => {
  const urlStr = config.url || '';
  if (isInternalOrNgrokUrl(urlStr)) {
    config.headers = config.headers || {};
    config.headers['ngrok-skip-browser-warning'] = 'true';
  }
  return config;
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
