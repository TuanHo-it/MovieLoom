import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'

// Tự động bỏ qua trang cảnh báo của ngrok free cho toàn bộ fetch() và axios API calls
const nativeFetch = window.fetch;
window.fetch = function (resource, init = {}) {
  const headers = new Headers(init.headers || {});
  if (!headers.has('ngrok-skip-browser-warning')) {
    headers.set('ngrok-skip-browser-warning', 'true');
  }
  return nativeFetch(resource, { ...init, headers });
};

if (axios && axios.defaults) {
  axios.defaults.headers.common['ngrok-skip-browser-warning'] = 'true';
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
