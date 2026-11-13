import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {recargarUnaVez} from './LimiteErrores.tsx';
import {registrarJuegoSW} from './pwa.ts';
import './fuentes/fuentes.css';
import './index.css';

// Vite fires this when a chunk (or its CSS) fails to load: almost always a tab with the
// HTML of an earlier deploy. One guarded reload fetches the new one; if no reload is
// started, the error goes on to the error boundary, which shows «Reintentar».
window.addEventListener('vite:preloadError', (e) => {
  if (recargarUnaVez()) e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registrarJuegoSW();
