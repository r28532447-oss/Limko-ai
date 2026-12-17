import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  const triggerReloadOnce = () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', triggerReloadOnce);
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'LIMKO_SW_UPDATED') {
      triggerReloadOnce();
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        const activateWaiting = () => {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        };

        activateWaiting();

        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });

        // Proactively check for updates on launch, when returning to the installed app, and periodically
        void reg.update().catch(() => undefined);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update().catch(() => undefined);
          }
        });
        window.setInterval(() => {
          void reg.update().catch(() => undefined);
        }, 30 * 60 * 1000);
      })
      .catch(() => {
        // Service worker registration skipped if blocked by environment
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
