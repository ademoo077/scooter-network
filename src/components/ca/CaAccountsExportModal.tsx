import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, X } from 'lucide-react';
import type { CirconscriptionId } from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';

type Action = 'create' | 'reset' | 'reactivate';
type ProvisionResult = Awaited<ReturnType<typeof api.provisionAdminCaAccounts>>;

export interface CaAccountsExportItem {
  id: CirconscriptionId;
  label: string;
  labelAr: string;
  activeAccount: { id: number; username: string } | null;
  inactiveAccounts: { id: number; username: string }[];
}

const ACTION_LABELS: Record<Action, string> = {
  create: 'Créer le compte',
  reset: 'Nouveau mot de passe',
  reactivate: 'Réactiver + nouveau mot de passe',
};

const DONE_LABELS: Record<Action, string> = {
  create: 'Compte créé',
  reset: 'Mot de passe réinitialisé',
  reactivate: 'Compte réactivé',
};

function downloadWorkbook(result: ProvisionResult) {
  const bytes = Uint8Array.from(atob(result.xlsxBase64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = result.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface Props {
  items: CaAccountsExportItem[];
  onClose: () => void;
  onProvisioned: () => void;
}

export const CaAccountsExportModal: React.FC<Props> = ({ items, onClose, onProvisioned }) => {
  const rows = useMemo(
    () =>
      items.map((item) => {
        if (item.activeAccount) {
          return { item, action: 'reset' as Action, account: item.activeAccount };
        }
        if (item.inactiveAccounts.length > 0) {
          return { item, action: 'reactivate' as Action, account: item.inactiveAccounts[0] };
        }
        return { item, action: 'create' as Action, account: null };
      }),
    [items]
  );

  const [selected, setSelected] = useState<Set<CirconscriptionId>>(
    () => new Set(rows.filter((r) => r.action === 'create').map((r) => r.item.id))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProvisionResult | null>(null);

  const chosen = rows.filter((r) => selected.has(r.item.id));
  const touchedExisting = chosen.filter((r) => r.action !== 'create').length;

  const toggle = (id: CirconscriptionId) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.provisionAdminCaAccounts(
        chosen.map((r) => ({
          circonscriptionId: r.item.id,
          action: r.action,
          ...(r.account ? { userId: r.account.id } : {}),
        }))
      );
      setResult(res);
      downloadWorkbook(res);
      onProvisioned();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de générer les comptes CA.');
    } finally {
      setBusy(false);
    }
  };

  const thCls = 'px-3 py-2 text-start text-[11px] font-bold tracking-wide uppercase';
  const tdCls = 'px-3 py-2 align-middle';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Comptes CA en Excel"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#e1e7f0] bg-white text-[#0a192f] shadow-2xl sm:rounded-2xl dark:border-slate-700 dark:bg-[#0b192b] dark:text-slate-100"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#eef3fa] px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="flex items-center gap-2 text-base font-extrabold">
              <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              Comptes CA en Excel
            </h3>
            <p className="mt-1 text-xs text-[#5b6b82] dark:text-slate-400">
              {result
                ? 'Ces mots de passe ne sont affichés qu’une seule fois. Conservez le fichier Excel en lieu sûr.'
                : 'La plateforme génère un mot de passe provisoire par daïra. Chaque CA devra le changer à sa première connexion.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#dce4f0] disabled:opacity-50 dark:border-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {error && (
            <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/40 dark:text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result ? (
            <>
              <div role="status" className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {result.accounts.length} compte(s) prêt(s). Le fichier {result.fileName} a été téléchargé.
                </span>
              </div>
              <table className="w-full min-w-[560px] text-xs">
                <thead className="bg-[#0b3a8f] text-white">
                  <tr>
                    <th className={thCls}>Daïra</th>
                    <th className={thCls}>Identifiant</th>
                    <th className={thCls}>Mot de passe provisoire</th>
                    <th className={thCls}>Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef3fa] dark:divide-slate-800">
                  {result.accounts.map((a) => (
                    <tr key={a.circonscriptionId}>
                      <td className={`${tdCls} font-semibold`}>{a.label}</td>
                      <td className={`${tdCls} font-mono`}>{a.username}</td>
                      <td className={`${tdCls} font-mono font-bold`}>{a.temporaryPassword}</td>
                      <td className={tdCls}>{DONE_LABELS[a.action]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelected(new Set(rows.filter((r) => r.action === 'create').map((r) => r.item.id)))}
                  className="cursor-pointer rounded-lg border border-[#dce4f0] px-2.5 py-1.5 font-semibold dark:border-slate-700"
                >
                  Daïras sans compte
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set(rows.map((r) => r.item.id)))}
                  className="cursor-pointer rounded-lg border border-[#dce4f0] px-2.5 py-1.5 font-semibold dark:border-slate-700"
                >
                  Tout sélectionner
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="cursor-pointer rounded-lg border border-[#dce4f0] px-2.5 py-1.5 font-semibold dark:border-slate-700"
                >
                  Tout désélectionner
                </button>
              </div>
              <table className="w-full min-w-[520px] text-xs">
                <thead className="bg-[#f4f6fa] text-[#5b6b82] dark:bg-[#132640] dark:text-slate-300">
                  <tr>
                    <th className={thCls}>Daïra</th>
                    <th className={thCls}>Identifiant</th>
                    <th className={thCls}>Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef3fa] dark:divide-slate-800">
                  {rows.map(({ item, action, account }) => (
                    <tr key={item.id}>
                      <td className={tdCls}>
                        <label className="flex cursor-pointer items-center gap-2 font-semibold">
                          <input
                            type="checkbox"
                            checked={selected.has(item.id)}
                            disabled={busy}
                            onChange={() => toggle(item.id)}
                            className="h-4 w-4 accent-[#0b3a8f]"
                          />
                          {item.label}
                        </label>
                      </td>
                      <td className={`${tdCls} font-mono`}>{account?.username ?? `ca_${item.id}`}</td>
                      <td className={`${tdCls} ${action === 'create' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                        {ACTION_LABELS[action]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[11px] leading-relaxed text-[#5b6b82] dark:text-slate-400">
                Les mots de passe existants sont chiffrés et ne peuvent pas être relus. Pour inclure un compte déjà existant, un nouveau mot de passe provisoire est généré.
              </p>
              {touchedExisting > 0 && (
                <div role="note" className="mt-2 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {touchedExisting} compte(s) existant(s) perdront leur mot de passe actuel et seront déconnectés.
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#eef3fa] px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-10 cursor-pointer rounded-xl border border-[#dce4f0] px-4 text-xs font-semibold disabled:opacity-50 dark:border-slate-700"
          >
            {result ? 'Terminer' : 'Annuler'}
          </button>
          {result ? (
            <button
              type="button"
              onClick={() => downloadWorkbook(result)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Télécharger à nouveau l’Excel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={busy || chosen.length === 0}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#0b3a8f] px-4 text-xs font-bold text-white hover:bg-[#0a3279] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              {busy ? 'Génération en cours…' : `Générer ${chosen.length} compte(s) et l’Excel`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
