import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, KeyRound, LogOut, UserRound, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../utils/api';

interface Props {
  darkMode: boolean;
  isAr: boolean;
}

export const CaAccountMenu: React.FC<Props> = ({ darkMode, isAr }) => {
  const { user, settings, changePassword, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const minLen = settings?.minPasswordLength || 8;
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const openModal = () => {
    setMenuOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setDone(false);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < minLen) {
      setError(tr(`Le mot de passe doit contenir au moins ${minLen} caractères.`, `يجب أن تحتوي كلمة المرور على ${minLen} أحرف على الأقل.`));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(tr('Les deux nouveaux mots de passe ne correspondent pas.', 'كلمتا المرور الجديدتان غير متطابقتين.'));
      return;
    }
    setSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tr('Impossible de modifier le mot de passe.', 'تعذّر تغيير كلمة المرور.'));
    } finally {
      setSaving(false);
    }
  };

  const surfaceCls = darkMode
    ? 'border-slate-700 bg-[#0d1c30] text-slate-100'
    : 'border-[#dce4f0] bg-white text-[#0a192f]';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-[#5b6b82]';
  const itemCls = `flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-start text-xs font-semibold ${
    darkMode ? 'hover:bg-[#132640]' : 'hover:bg-[#eef3fa]'
  }`;
  const inputCls = `min-h-11 w-full rounded-xl border px-3 py-2 text-sm focus:outline-none ${
    darkMode
      ? 'border-slate-700 bg-[#07111f] text-white focus:border-sky-400'
      : 'border-[#dce4f0] bg-white text-[#0a192f] focus:border-[#0b3a8f]'
  }`;

  const fields: [string, string, string, (v: string) => void, string][] = [
    ['ca-pwd-current', tr('Mot de passe actuel', 'كلمة المرور الحالية'), currentPassword, setCurrentPassword, 'current-password'],
    ['ca-pwd-new', tr('Nouveau mot de passe', 'كلمة المرور الجديدة'), newPassword, setNewPassword, 'new-password'],
    ['ca-pwd-confirm', tr('Confirmer le nouveau mot de passe', 'تأكيد كلمة المرور الجديدة'), confirmPassword, setConfirmPassword, 'new-password'],
  ];

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={tr('Mon compte', 'حسابي')}
        title={tr('Mon compte', 'حسابي')}
        className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
          darkMode
            ? 'border-slate-700/80 bg-[#0d1c30] text-slate-200 hover:border-sky-400/60 hover:bg-[#132640] hover:text-white'
            : 'border-[#dce4f0] bg-white text-[#22344f] hover:border-[#0b3a8f]/45 hover:bg-[#eef3fa] hover:text-[#0b3a8f]'
        }`}
      >
        <UserRound className="h-4 w-4" />
        <span className="hidden md:inline">{tr('Mon compte', 'حسابي')}</span>
      </button>

      {menuOpen && (
        <div role="menu" className={`absolute end-0 top-12 z-40 w-60 rounded-xl border p-1.5 shadow-xl ${surfaceCls}`}>
          {user && (
            <p className={`truncate px-3 pt-1.5 pb-2 font-mono text-[11px] ${mutedCls}`}>
              <bdi dir="ltr">{user.username}</bdi>
            </p>
          )}
          <button type="button" role="menuitem" onClick={openModal} className={itemCls}>
            <KeyRound className="h-4 w-4" />
            {tr('Modifier mon mot de passe', 'تغيير كلمة المرور')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void logout()}
            className={`${itemCls} ${darkMode ? 'text-rose-300' : 'text-rose-700'}`}
          >
            <LogOut className="h-4 w-4" />
            {tr('Déconnexion', 'تسجيل الخروج')}
          </button>
        </div>
      )}

      {modalOpen &&
        createPortal(
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-[1400] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs print:hidden"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={tr('Modifier mon mot de passe', 'تغيير كلمة المرور')}
              className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${surfaceCls}`}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-extrabold">
                    <KeyRound className="h-4 w-4" />
                    {tr('Modifier mon mot de passe', 'تغيير كلمة المرور')}
                  </h2>
                  <p className={`mt-1 text-xs ${mutedCls}`}>
                    {tr(`Au moins ${minLen} caractères, avec une lettre et un chiffre.`, `${minLen} أحرف على الأقل، مع حرف ورقم.`)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label={tr('Fermer', 'إغلاق')}
                  className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border ${surfaceCls}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {done ? (
                <div className="space-y-4">
                  <div role="status" className={`flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-semibold ${darkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {tr('Votre mot de passe a été modifié.', 'تم تغيير كلمة المرور.')}
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-11 w-full cursor-pointer rounded-xl bg-[#0b3a8f] text-sm font-bold text-white"
                  >
                    {tr('Fermer', 'إغلاق')}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3">
                  {error && (
                    <div role="alert" className={`flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs ${darkMode ? 'text-rose-300' : 'text-rose-700'}`}>
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                  {fields.map(([id, label, value, setValue, autoComplete]) => (
                    <div key={id}>
                      <label htmlFor={id} className="mb-1 block text-xs font-bold">
                        {label}
                      </label>
                      <input
                        id={id}
                        type="password"
                        required
                        autoComplete={autoComplete}
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  ))}
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-11 w-full cursor-pointer rounded-xl bg-[#0b3a8f] text-sm font-bold text-white disabled:opacity-50"
                  >
                    {saving ? tr('Enregistrement…', 'جارٍ الحفظ…') : tr('Enregistrer le mot de passe', 'حفظ كلمة المرور')}
                  </button>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
