import React from 'react';
import { RefreshCw } from 'lucide-react';
import { WilayaLogo } from './WilayaLogo';

interface ErrorBoundaryState {
  hasError: boolean;
  message?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || String(error) };
  }

  componentDidCatch(error: Error) {
    console.error('[UI ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center text-ink">
          <div className="ui-card max-w-md p-6 shadow-3">
            <div className="mx-auto mb-4 flex justify-center">
              <WilayaLogo size="lg" />
            </div>
            <h1 className="font-display text-lg font-extrabold text-ink">
              Une erreur d&apos;affichage est survenue
            </h1>
            <p className="mt-2 text-sm text-muted">
              La plateforme Wilaya d&apos;Alger a rencontré un comportement inattendu.
              Rechargez la page pour reprendre votre session en toute sécurité.
            </p>
            {this.state.message && (
              <pre className="mt-3 max-h-32 overflow-auto rounded bg-canvas-soft p-2 text-left text-[10px] text-ruby whitespace-pre-wrap">{this.state.message}</pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-primary px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-primary/90 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={2} />
              <span>Recharger l&apos;application</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
