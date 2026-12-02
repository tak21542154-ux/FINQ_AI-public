import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './styles/global.css'

// Service Worker 는 웹(HTTP) 배포에서만 등록. Capacitor APK(capacitor://)에서는 스킵.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {})
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* APK 는 루트('/')에서 로드 — 구 cafe24 '/m-admin' basename 제거 */}
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
