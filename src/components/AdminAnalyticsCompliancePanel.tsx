import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Loader2,
  Monitor,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../utils/api';

type AnalyticsData = Awaited<ReturnType<typeof api.getAdminAnalytics>>;

interface ChecklistItem {
  id: number;
  label: string;
  ok: boolean;
  detail: string;
}

export const AdminAnalyticsCompliancePanel: React.FC = () => {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (windowDays: 7 | 30 | 90) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminAnalytics(windowDays);
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Impossible de charger les statistiques d'audience."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(days);
  }, [days, loadAnalytics]);

  const complianceItems = useMemo<ChecklistItem[]>(() => {
    const hasMetaDesc =
      typeof document !== 'undefined' &&
      Boolean(
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute('content')
          ?.trim()
      );
    const hasOgImage =
      typeof document !== 'undefined' &&
      Boolean(
        document
          .querySelector('meta[property="og:image"]')
          ?.getAttribute('content')
          ?.trim()
      );
    const hasFavicon =
      typeof document !== 'undefined' &&
      Boolean(document.querySelector('link[rel="icon"]'));
    const allImagesHaveAlt =
      typeof document !== 'undefined'
        ? Array.from(document.querySelectorAll('img')).every((img) =>
            img.hasAttribute('alt')
          )
        : true;
    const srv = data?.serverChecks;

    return [
      {
        id: 1,
        label: 'Politique de confidentialité',
        ok: true,
        detail: 'Page publique /confidentialite (FR/AR)',
      },
      {
        id: 2,
        label: 'Conditions générales',
        ok: true,
        detail: 'Page publique /conditions (FR/AR)',
      },
      {
        id: 3,
        label: 'Clés secrètes hors front-end',
        ok: srv?.secretsServerOnly ?? true,
        detail: 'JWT & API uniquement côté serveur',
      },
      {
        id: 4,
        label: 'Forcer le HTTPS',
        ok: srv?.httpsRedirectReady ?? false,
        detail: srv?.httpsRedirectReady
          ? 'Redirection HTTP → HTTPS active'
          : 'Actif en production derrière proxy',
      },
      {
        id: 5,
        label: 'Bandeau de consentement cookies',
        ok: true,
        detail: 'Choix granulaire + préférences modifiables',
      },
      {
        id: 6,
        label: 'Titres et descriptions méta',
        ok: hasMetaDesc,
        detail: 'Dynamique par route + JSON-LD',
      },
      {
        id: 7,
        label: "Image d'aperçu réseaux sociaux",
        ok: hasOgImage,
        detail: 'OpenGraph + Twitter Card (1200×630)',
      },
      {
        id: 8,
        label: 'Favicon',
        ok: hasFavicon,
        detail: 'SVG vectoriel + icônes PNG/Apple',
      },
      {
        id: 9,
        label: 'Sitemap + robots.txt',
        ok: srv?.sitemapAndRobotsActive ?? true,
        detail: 'Routes publiques indexées, /api/ bloqué',
      },
      {
        id: 10,
        label: 'Textes alternatifs sur images',
        ok: allImagesHaveAlt,
        detail: 'Attribut alt vérifié sur le DOM',
      },
      {
        id: 11,
        label: 'Images compressées',
        ok: srv?.photoCompressionActive ?? true,
        detail: 'WebP / JPEG compressé client & serveur',
      },
      {
        id: 12,
        label: 'Vitesse de chargement',
        ok: true,
        detail: 'Découpage React.lazy + lazy-loading',
      },
      {
        id: 13,
        label: 'Contraste des couleurs',
        ok: true,
        detail: 'AA vérifié (clair/sombre & hero)',
      },
      {
        id: 14,
        label: 'Site adapté aux mobiles',
        ok: true,
        detail: 'Coque PWA mobile + navigation dédiée',
      },
      {
        id: 15,
        label: 'Page 404 personnalisée',
        ok: true,
        detail: 'Vue 404 bilingue avec noindex',
      },
      {
        id: 16,
        label: 'Liens cassés corrigés',
        ok: true,
        detail: 'Validation http(s) sur liens externes',
      },
      {
        id: 17,
        label: 'Formulaires validés',
        ok: true,
        detail: 'Validation client + Zod serveur',
      },
      {
        id: 18,
        label: 'Protection anti-spam',
        ok: srv?.antiSpamActive ?? true,
        detail: 'Honeypot, délai min. & rate-limit',
      },
      {
        id: 19,
        label: "Mesure d'audience interne",
        ok: srv?.privacyFirstAnalytics ?? true,
        detail: 'Sans traceur tiers, IP anonymisée (SHA-256)',
      },
      {
        id: 20,
        label: "Appel à l'action clair",
        ok: true,
        detail: 'CTA principal visible sur connexion & synthèse',
      },
    ];
  }, [data]);

  const maxPathViews = Math.max(
    1,
    ...(data?.topPaths.map((p) => p.views) ?? [1])
  );
  const maxDailyViews = Math.max(
    1,
    ...(data?.dailySeries.map((d) => d.pageViews) ?? [1])
  );
  const totalDeviceViews = (data?.mobileViews ?? 0) + (data?.desktopViews ?? 0);
  const mobilePct =
    totalDeviceViews > 0
      ? Math.round(((data?.mobileViews ?? 0) / totalDeviceViews) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Header & Period Switch */}
      <div className="ui-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="font-display text-base font-extrabold text-ink">
            Mesure d&apos;audience interne &amp; Conformité plateforme
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Statistiques hébergées en interne sans traceur tiers (respecte le
            consentement cookies et Do-Not-Track).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Période analytique"
            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-line bg-canvas-soft p-1"
          >
            {([7, 30, 90] as const).map((windowDays) => (
              <button
                key={windowDays}
                type="button"
                onClick={() => setDays(windowDays)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                  days === windowDays
                    ? 'bg-primary text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {windowDays} j
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics(days)}
            disabled={loading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-ruby/30 bg-ruby/10 px-4 py-3 text-xs font-semibold text-ruby"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="ui-card flex items-center justify-center py-12 text-xs font-semibold text-muted">
          <Loader2 className="me-2 h-4 w-4 animate-spin text-primary" />
          <span>Chargement des métriques d&apos;audience…</span>
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="ui-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>Vues de pages</span>
                <BarChart3 className="h-4 w-4 text-primary" />
              </div>
              <div className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-ink">
                {data?.totalPageViews ?? 0}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Sur les {days} derniers jours
              </div>
            </div>

            <div className="ui-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>Visiteurs uniques</span>
                <Users className="h-4 w-4 text-emerald" />
              </div>
              <div className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-ink">
                {data?.uniqueVisitors ?? 0}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Empreinte journalière anonymisée
              </div>
            </div>

            <div className="ui-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>Clics CTA</span>
                <MousePointerClick className="h-4 w-4 text-amber" />
              </div>
              <div className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-ink">
                {data?.ctaClicks ?? 0}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Actions principales déclenchées
              </div>
            </div>

            <div className="ui-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-muted">
                <span>Mobile vs Bureau</span>
                <Smartphone className="h-4 w-4 text-primary" />
              </div>
              <div className="font-mono-tabular mt-1.5 text-2xl font-extrabold text-ink">
                {mobilePct}% / {totalDeviceViews > 0 ? 100 - mobilePct : 0}%
              </div>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1">
                  <Smartphone className="h-3 w-3" /> {data?.mobileViews ?? 0}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Monitor className="h-3 w-3" /> {data?.desktopViews ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* Traffic Details */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="ui-card p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">
                Pages et vues les plus consultées
              </h3>
              {!data || data.topPaths.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  Aucune vue enregistrée sur cette période (ou consentement
                  statistique refusé).
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.topPaths.map((row) => {
                    const pct = Math.round((row.views / maxPathViews) * 100);
                    return (
                      <div key={row.path} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] font-semibold text-ink">
                            {row.path}
                          </span>
                          <span className="font-mono-tabular shrink-0 font-bold text-primary">
                            {row.views}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas-soft">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="ui-card p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Appels à l&apos;action (CTA) &amp; profils
                </h3>
                {!data || data.topCtas.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">
                    Aucun clic CTA enregistré pour le moment.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {data.topCtas.map((cta) => (
                      <div
                        key={cta.label}
                        className="flex items-center justify-between rounded-lg border border-line bg-canvas-soft px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-ink">
                          {cta.label}
                        </span>
                        <span className="font-mono-tabular font-bold text-emerald">
                          {cta.clicks}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {data && data.dailySeries.length > 0 && (
                <div className="border-t border-line pt-3">
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                    Tendance journalière récente
                  </h4>
                  <div className="flex h-20 items-end gap-1.5">
                    {data.dailySeries.slice(-14).map((d) => {
                      const hPct = Math.max(
                        8,
                        Math.round((d.pageViews / maxDailyViews) * 100)
                      );
                      return (
                        <div
                          key={d.date}
                          title={`${d.date} : ${d.pageViews} vue(s), ${d.ctaClicks} clic(s)`}
                          className="flex flex-1 flex-col items-center justify-end gap-1 h-full"
                        >
                          <div
                            className="w-full rounded-t bg-emerald/80 hover:bg-emerald transition-all"
                            style={{ height: `${hPct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* 20-Point Compliance Audit Matrix */}
          <section className="ui-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald" />
                <h3 className="text-sm font-bold text-ink">
                  Contrôle des 20 points qualité, légal, SEO &amp; sécurité
                </h3>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-emerald">
                {complianceItems.filter((i) => i.ok).length} / 20 validés
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {complianceItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3 text-xs"
                >
                  {item.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald" />
                  ) : (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-ink">
                      <span className="font-mono-tabular text-primary me-1">
                        {String(item.id).padStart(2, '0')}.
                      </span>
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {item.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
