import type { QueryableDb } from './db';
import { CirconscriptionId, UserRole } from '../src/types/anomaly';
import { CIRCONSCRIPTIONS } from './referentiel';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  sectionId: number | null;
  circonscriptionId?: CirconscriptionId | null;
  phone: string | null;
  mustChangePassword: boolean;
  active: boolean;
}

export interface EffectiveScope {
  all: boolean;
  circonscriptions: Set<CirconscriptionId>;
  communes: Set<string>;
  sectionScooterIds: Set<number>;
}

export async function getEffectiveScope(
  db: QueryableDb,
  user: Pick<AuthUser, 'id' | 'role' | 'sectionId' | 'circonscriptionId'>
): Promise<EffectiveScope> {
  if (
    user.role === 'admin' ||
    user.role === 'responsable_general' ||
    user.role === 'intercepteur_reseaux'
  ) {
    const allCircs = new Set<CirconscriptionId>();
    const allCommunes = new Set<string>();
    for (const c of CIRCONSCRIPTIONS) {
      allCircs.add(c.id);
      for (const com of c.communes) {
        allCommunes.add(com);
      }
    }
    return {
      all: true,
      circonscriptions: allCircs,
      communes: allCommunes,
      sectionScooterIds: new Set(),
    };
  }

  if (user.role === 'responsable_ca') {
    const circId = user.circonscriptionId?.trim() as CirconscriptionId | undefined;
    const circMeta = circId
      ? CIRCONSCRIPTIONS.find((c) => c.id === circId)
      : undefined;
    if (!circMeta) {
      return {
        all: false,
        circonscriptions: new Set(),
        communes: new Set(),
        sectionScooterIds: new Set(),
      };
    }
    return {
      all: false,
      circonscriptions: new Set([circMeta.id]),
      communes: new Set(circMeta.communes),
      sectionScooterIds: new Set(),
    };
  }

  if (user.role === 'chef_section') {
    const scooters = user.sectionId
      ? await db.all<{ id: number }>(
          `SELECT id FROM users WHERE role = 'scooter' AND active = 1 AND section_id = $1`,
          [user.sectionId]
        )
      : [];
    const sectionScooterIds = new Set(scooters.map((s) => s.id));

    // The chef's own assignments take precedence. We only fall back to the
    // section scooters' assignments for legacy chefs not yet directly assigned.
    let rows = await db.all<{
      circonscription_id: CirconscriptionId;
      commune: string;
    }>(
      `SELECT DISTINCT circonscription_id, commune
       FROM assignments
       WHERE user_id = $1
         AND active_to IS NULL
         AND active_from <= now()`,
      [user.id]
    );

    if (rows.length === 0 && sectionScooterIds.size > 0) {
      rows = await db.all<{
        circonscription_id: CirconscriptionId;
        commune: string;
      }>(
        `SELECT DISTINCT circonscription_id, commune
         FROM assignments
         WHERE user_id = ANY($1::int[])
           AND active_to IS NULL
           AND active_from <= now()`,
        [Array.from(sectionScooterIds)]
      );
    }

    const circonscriptions = new Set<CirconscriptionId>();
    const communes = new Set<string>();
    for (const r of rows) {
      circonscriptions.add(r.circonscription_id);
      communes.add(r.commune);
    }

    return {
      all: false,
      circonscriptions,
      communes,
      sectionScooterIds,
    };
  }

  const rows = await db.all<{
    circonscription_id: CirconscriptionId;
    commune: string;
  }>(
    `SELECT DISTINCT circonscription_id, commune
     FROM assignments
     WHERE user_id = $1
       AND active_to IS NULL
       AND active_from <= now()`,
    [user.id]
  );

  const circonscriptions = new Set<CirconscriptionId>();
  const communes = new Set<string>();
  for (const r of rows) {
    circonscriptions.add(r.circonscription_id);
    communes.add(r.commune);
  }

  return {
    all: false,
    circonscriptions,
    communes,
    sectionScooterIds: new Set([user.id]),
  };
}

export function isLocationInScope(
  circonscription: string,
  commune: string,
  scope: EffectiveScope
): boolean {
  if (scope.all) return true;
  return (
    scope.circonscriptions.has(circonscription as CirconscriptionId) &&
    scope.communes.has(commune)
  );
}

export function canEditAnomalyContent(
  user: Pick<AuthUser, 'id' | 'role'>,
  anomaly: {
    circonscription: string;
    commune: string;
    status?: string | null;
    created_by?: number | null;
    validation_status?: string | null;
    validated_by?: number | null;
  },
  scope: EffectiveScope,
  options?: { validationRequired?: boolean }
): boolean {
  if (
    user.role === 'responsable_general' ||
    user.role === 'intercepteur_reseaux' ||
    user.role === 'responsable_ca'
  ) {
    return false;
  }
  if (user.role === 'admin') return true;
  if (!isLocationInScope(anomaly.circonscription, anomaly.commune, scope)) {
    return false;
  }
  if (user.role === 'chef_section') return true;
  // Treated points auto-marked 'valide' without explicit supervisor validation remain
  // editable (fields and photos) by scooter inspectors in their own perimeter.
  if (
    anomaly.validation_status === 'valide' &&
    anomaly.status === 'treated' &&
    !anomaly.validated_by &&
    !options?.validationRequired
  ) {
    return true;
  }
  return anomaly.validation_status !== 'valide';
}
