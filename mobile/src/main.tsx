import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { MobileApp } from './App';

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore SW registration issues in restricted environments
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MobileApp />
  </React.StrictMode>
);
