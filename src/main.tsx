import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { TaxonomyProvider } from './context/TaxonomyContext';
import { I18nProvider } from './i18n';
import './index.css';

import { registerSW } from 'virtual:pwa-register';

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        window.setInterval(() => {
          registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError() {
      // ignore SW registration failure in restricted preview frames
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <I18nProvider>
      <AuthProvider>
        <TaxonomyProvider>
          <App />
        </TaxonomyProvider>
      </AuthProvider>
    </I18nProvider>
  </ErrorBoundary>
);
