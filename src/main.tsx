import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { TaxonomyProvider } from './context/TaxonomyContext';
import { I18nProvider } from './i18n';
import './index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // ignore SW registration failure in restricted frames
    });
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
