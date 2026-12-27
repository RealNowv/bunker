import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App.jsx';

if (import.meta.env.PROD) {
  // Suppress default browser "View Source / Inspect" right-click menu
  // while keeping custom user context menus and input copy/paste working.
  document.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented) return;
    const tag = e.target?.tagName?.toLowerCase();
    const isEditable =
      tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);
    if (!isEditable) {
      e.preventDefault();
    }
  });

  // Block common View Source / DevTools keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const key = (e.key || '').toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    if (
      e.key === 'F12' ||
      (ctrlOrMeta && key === 'u') ||
      (ctrlOrMeta && key === 's') ||
      (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
      (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c' || key === 'u'))
    ) {
      e.preventDefault();
    }
  });
}

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  !navigator.userAgent.includes('BunkerDesktop')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
