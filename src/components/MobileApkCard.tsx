import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Upload } from 'lucide-react';
import { api, type MobileApkInfo } from '../utils/api';
import { Button } from './ui';

function formatMb(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '?';
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '?';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '?';
  return d.toLocaleString('fr-DZ');
}

export const MobileApkCard: React.FC<{ compact?: boolean; lang?: 'fr' | 'ar' }> = ({ compact, lang = 'fr' }) => {
  const [info, setInfo] = useState<MobileApkInfo | null>(null);
  const isAr = lang === 'ar';
  useEffect(() => {
    let alive = true;
    api.getMobileApkInfo().then((r) => { if (alive) setInfo(r); }).catch(() => { if (alive) setInfo(null); });
    return () => { alive = false; };
  }, []);
  return (
    <div className={compact ? 'rounded-xl border border-line bg-surface p-3' : 'rounded-2xl border border-line bg-surface p-4 shadow-sm'}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary"><Smartphone className="h-4 w-4" /></div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold text-ink">{isAr ? '????? ??????? (APK)' : 'Application Mobile Android (APK)'}</div>
          <div className="mt-1 text-[11px] text-muted">
            {isAr ? '???????' : 'Version'}: {info?.version || '?'} ? {isAr ? '?????' : 'Taille'}: {formatMb(info?.sizeBytes ?? null)} ? {isAr ? '?????' : 'MAJ'}: {formatDate(info?.updatedAt ?? null)}
          </div>
          {!compact && (
            <div className="mt-2 text-[11px] text-muted leading-relaxed">
              {isAr
                ? '???????: ???? APK? ???? ?????? ????????? ?? ????? ??? ??????? ?? ???? ???? ?????? ??? ????? ??????.'
                : "Installation : t?l?chargez l'APK, autorisez les sources inconnues sur Android, puis saisissez l'URL du serveur ? la connexion."}
            </div>
          )}
          <div className="mt-3">
            {info?.available ? (
              <a href={info.downloadUrl} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-primary-solid px-3 text-xs font-bold text-white hover:brightness-110">
                <Download className="h-3.5 w-3.5" /> {isAr ? '????? APK' : "T?l?charger l'APK"}
              </a>
            ) : (
              <span className="inline-flex min-h-9 items-center rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-muted">
                {isAr ? 'APK ??? ????? ??????' : 'APK non disponible pour le moment'}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminMobileApkPanel: React.FC = () => {
  const [info, setInfo] = useState<MobileApkInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => { api.getAdminMobileApkInfo().then(setInfo).catch(() => {}); };
  useEffect(() => { load(); }, []);
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-sm font-extrabold text-ink"><Smartphone className="h-4 w-4 text-primary" />Application Mobile Android (APK)</div>
      <div className="mt-2 text-xs text-muted">Statut: {info?.available ? 'Disponible' : 'Indisponible'} ? Version: {info?.version || '?'} ? Taille: {formatMb(info?.sizeBytes ?? null)} ? MAJ: {formatDate(info?.updatedAt ?? null)}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {info?.available && <a href={info.downloadUrl} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-bold text-ink"><Download className="h-3.5 w-3.5" />T?l?charger</a>}
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-primary-solid px-3 text-xs font-bold text-white">
          <Upload className="h-3.5 w-3.5" />{busy ? 'Envoi?' : 'Uploader un APK'}
          <input type="file" accept=".apk,application/vnd.android.package-archive" className="hidden" disabled={busy} onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value=''; if (!f) return;
            setBusy(true); setMsg(null);
            try { const r = await api.uploadMobileApk(f); setInfo(r as MobileApkInfo); setMsg('APK mis ? jour.'); }
            catch (err: any) { setMsg(err?.message || '?chec upload APK.'); }
            finally { setBusy(false); }
          }} />
        </label>
        {msg && <span className="text-xs text-muted">{msg}</span>}
      </div>
    </div>
  );
};
