import React, { useState } from 'react';
import { KeyRound, AlertCircle, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n';
import { ApiError } from '../utils/api';

export const ForcePasswordChangeModal: React.FC = () => {
  const { user, settings, changePassword, logout } = useAuth();
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!user || !user.mustChangePassword) return null;

  const minLen = settings?.minPasswordLength || 8;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < minLen) {
      setError(`Le mot de passe doit contenir au moins ${minLen} caractères.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Les deux nouveaux mots de passe ne correspondent pas.');
      return;
    }
    setSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de modifier le mot de passe.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="ui-card w-full max-w-md p-6 shadow-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber/15 text-amber">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-ink">
                {t('mustChangePwdTitle')}
              </h2>
              <p className="text-xs text-muted">
                {user.fullName} ({user.username})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t('logout')}</span>
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-muted">
          {t('mustChangePwdDesc')}
        </p>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-ruby/30 bg-ruby/10 p-3 text-xs text-ruby">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">
              {t('currentPassword')}
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary-bright focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink">
              {t('newPassword')}
            </label>
            <input
              type="password"
              required
              autoComplete="new-password"
              placeholder={`Min. ${minLen} caractères (lettre + chiffre)`}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary-bright focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-ink">
              {t('confirmPassword')}
            </label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary-bright focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-12 rounded-xl bg-emerald px-4 py-2.5 text-sm font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {saving ? t('loading') : t('savePassword')}
          </button>
        </form>
      </div>
    </div>
  );
};
