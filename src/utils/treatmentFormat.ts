import type { UserRole } from '../types/anomaly';

type RoleTranslator = (
  key:
    | 'roleAdmin'
    | 'roleScooter'
    | 'roleChef'
    | 'roleResponsableGeneral'
    | 'roleIntercepteurReseaux'
    | 'roleSystem'
) => string;

export function formatTreatmentRole(
  role: UserRole | null | undefined,
  t: RoleTranslator
): string {
  if (role === 'admin') return t('roleAdmin');
  if (role === 'responsable_general') return t('roleResponsableGeneral');
  if (role === 'intercepteur_reseaux') return t('roleIntercepteurReseaux');
  if (role === 'scooter') return t('roleScooter');
  if (role === 'chef_section') return t('roleChef');
  return t('roleSystem');
}

export function formatTreatmentDateTime(
  iso: string | null | undefined,
  locale = 'fr-FR'
): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toLocaleDateString(locale)} · ${date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}
