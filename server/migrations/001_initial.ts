import type { QueryableDb } from '../db';
import { EPICS } from '../../src/data/anomaliesData';
import { buildInitialAnomalies } from '../../src/data/initialSeedData';

export interface Migration {
  version: number;
  name: string;
  up: (db: QueryableDb) => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_postgres_schema',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS sections (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          name_ar TEXT NOT NULL DEFAULT '',
          chef_user_id INTEGER NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('admin', 'chef_section', 'scooter')),
          section_id INTEGER NULL REFERENCES sections(id) ON DELETE SET NULL,
          phone TEXT NULL,
          password_hash TEXT NOT NULL,
          must_change_password INTEGER NOT NULL DEFAULT 1,
          active INTEGER NOT NULL DEFAULT 1,
          last_login_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS assignments (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          circonscription_id TEXT NOT NULL,
          commune TEXT NOT NULL,
          is_primary INTEGER NOT NULL DEFAULT 1,
          active_from TIMESTAMPTZ NOT NULL DEFAULT now(),
          active_to TIMESTAMPTZ NULL,
          assigned_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          reason TEXT NULL
        );

        CREATE TABLE IF NOT EXISTS assignment_proposals (
          id SERIAL PRIMARY KEY,
          section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          proposed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
          communes_json TEXT NOT NULL,
          reason TEXT NOT NULL,
          admin_note TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          resolved_at TIMESTAMPTZ NULL
        );

        CREATE TABLE IF NOT EXISTS social_pages (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          handle TEXT NULL,
          platform TEXT NOT NULL,
          page_url TEXT NOT NULL,
          circonscription TEXT,
          commune TEXT,
          focus TEXT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TEXT,
          source_project TEXT,
          source JSONB
        );

        CREATE TABLE IF NOT EXISTS anomalies (
          id TEXT PRIMARY KEY,
          reference TEXT NOT NULL,
          week TEXT NOT NULL,
          circonscription TEXT NOT NULL,
          commune TEXT NOT NULL,
          type TEXT NOT NULL,
          groupe_ordre INTEGER NULL,
          domaine_ordre INTEGER NULL,
          domaine_ar TEXT NULL,
          domaine_fr TEXT NULL,
          sub_type_ordre INTEGER NULL,
          sub_type_ar TEXT NULL,
          sub_type_fr TEXT NULL,
          priority TEXT DEFAULT 'normale',
          epic TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'untreated',
          reported_at TEXT,
          resolved_at TEXT NULL,
          location TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          lat DOUBLE PRECISION NULL,
          lng DOUBLE PRECISION NULL,
          place_id TEXT NULL,
          origin TEXT NOT NULL DEFAULT 'terrain',
          source_page_id TEXT NULL,
          source_platform TEXT NULL,
          source_url TEXT NULL,
          photo_before TEXT NULL,
          photo_after TEXT NULL,
          photo_before_legacy TEXT NULL,
          photo_after_legacy TEXT NULL,
          source_project TEXT NULL,
          source JSONB NULL,
          created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          assigned_to INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          treated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          validation_status TEXT NOT NULL DEFAULT 'na',
          validated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          validation_comment TEXT NULL,
          deleted_at TIMESTAMPTZ NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'terrain';
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS photo_before TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS photo_after TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS photo_before_legacy TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS photo_after_legacy TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS source_project TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS assigned_to INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS treated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS validation_status TEXT NOT NULL DEFAULT 'na';
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS validated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS validation_comment TEXT NULL;
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

        UPDATE anomalies
        SET origin = 'reseaux_sociaux'
        WHERE origin = 'terrain'
          AND (source_page_id IS NOT NULL OR source_url IS NOT NULL OR source_project = 'reseux socieux app');

        UPDATE anomalies
        SET validation_status = 'valide'
        WHERE status = 'treated' AND validation_status = 'na';

        UPDATE anomalies
        SET photo_before_legacy = photo_before
        WHERE photo_before_legacy IS NULL AND photo_before IS NOT NULL;

        UPDATE anomalies
        SET photo_after_legacy = photo_after
        WHERE photo_after_legacy IS NULL AND photo_after IS NOT NULL;

        CREATE TABLE IF NOT EXISTS photos (
          id SERIAL PRIMARY KEY,
          anomaly_id TEXT NOT NULL REFERENCES anomalies(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK(kind IN ('avant', 'apres')),
          file_path TEXT NOT NULL,
          mime TEXT NOT NULL,
          size INTEGER NOT NULL,
          taken_at TEXT NULL,
          exif_lat DOUBLE PRECISION NULL,
          exif_lng DOUBLE PRECISION NULL,
          uploaded_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS anomaly_events (
          id SERIAL PRIMARY KEY,
          anomaly_id TEXT NOT NULL REFERENCES anomalies(id) ON DELETE CASCADE,
          user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          event TEXT NOT NULL,
          from_value TEXT NULL,
          to_value TEXT NULL,
          comment TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS audit_log (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          entity TEXT NOT NULL,
          entity_id TEXT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          ip TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS login_attempts (
          key TEXT PRIMARY KEY,
          count INTEGER NOT NULL DEFAULT 0,
          locked_until TIMESTAMPTZ NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS sessions (
          jti TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ NULL
        );

        CREATE INDEX IF NOT EXISTS idx_anomalies_scope ON anomalies(circonscription, commune, status);
        CREATE INDEX IF NOT EXISTS idx_anomalies_assigned ON anomalies(assigned_to);
        CREATE INDEX IF NOT EXISTS idx_assignments_active ON assignments(user_id, active_to);
        CREATE INDEX IF NOT EXISTS idx_photos_anomaly ON photos(anomaly_id, kind);
        CREATE INDEX IF NOT EXISTS idx_events_anomaly ON anomaly_events(anomaly_id);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at);
      `);
    },
  },
  {
    version: 2,
    name: '002_anomaly_report_nature',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE anomalies
        ADD COLUMN IF NOT EXISTS report_nature TEXT NOT NULL DEFAULT 'signalement';

        UPDATE anomalies
        SET report_nature = 'interception'
        WHERE NULLIF(BTRIM(source_url), '') IS NOT NULL
          AND photo_before IS NULL
          AND photo_before_legacy IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM photos p
            WHERE p.anomaly_id = anomalies.id AND p.kind = 'avant'
          );
      `);
    },
  },
  {
    version: 3,
    name: '003_dynamic_taxonomy',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS taxonomy_types (
          id TEXT PRIMARY KEY,
          label_fr TEXT NOT NULL,
          label_ar TEXT NOT NULL,
          short_label_ar TEXT NOT NULL DEFAULT '',
          color TEXT NOT NULL DEFAULT '#0f766e',
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS taxonomy_epics (
          code TEXT PRIMARY KEY,
          display_code TEXT NOT NULL,
          label TEXT NOT NULL,
          full_name TEXT NOT NULL DEFAULT '',
          missions_ar JSONB NOT NULL DEFAULT '[]'::jsonb,
          missions_fr JSONB NOT NULL DEFAULT '[]'::jsonb,
          scope_ar TEXT NOT NULL DEFAULT '',
          scope_fr TEXT NOT NULL DEFAULT '',
          allowed_circonscriptions JSONB NOT NULL DEFAULT '"all"'::jsonb,
          note_scope TEXT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS taxonomy_groups (
          ordre INTEGER PRIMARY KEY,
          label_fr TEXT NOT NULL,
          label_ar TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS taxonomy_domains (
          ordre INTEGER PRIMARY KEY,
          group_ordre INTEGER NOT NULL REFERENCES taxonomy_groups(ordre) ON DELETE RESTRICT,
          label_fr TEXT NOT NULL DEFAULT '',
          domaine_ar TEXT NOT NULL,
          macro_type TEXT NOT NULL REFERENCES taxonomy_types(id) ON DELETE RESTRICT,
          suggested_epic TEXT NOT NULL REFERENCES taxonomy_epics(code) ON DELETE RESTRICT,
          priority TEXT NOT NULL DEFAULT 'normale',
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS taxonomy_subtypes (
          domain_ordre INTEGER NOT NULL REFERENCES taxonomy_domains(ordre) ON DELETE CASCADE,
          ordre INTEGER NOT NULL,
          label_fr TEXT NOT NULL DEFAULT '',
          label_ar TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (domain_ordre, ordre)
        );

        CREATE INDEX IF NOT EXISTS idx_taxonomy_domains_group ON taxonomy_domains(group_ordre);
        CREATE INDEX IF NOT EXISTS idx_taxonomy_domains_type ON taxonomy_domains(macro_type);
        CREATE INDEX IF NOT EXISTS idx_taxonomy_domains_epic ON taxonomy_domains(suggested_epic);
        CREATE INDEX IF NOT EXISTS idx_taxonomy_subtypes_domain ON taxonomy_subtypes(domain_ordre);
      `);
    },
  },
  {
    version: 4,
    name: '004_scooter_telemetry',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS scooter_telemetry (
          user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          battery_level INTEGER NOT NULL DEFAULT 100,
          is_charging BOOLEAN NOT NULL DEFAULT false,
          avg_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
          current_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
          connection_state TEXT NOT NULL DEFAULT 'offline',
          signal_quality TEXT NOT NULL DEFAULT 'none',
          lat DOUBLE PRECISION NULL,
          lng DOUBLE PRECISION NULL,
          source TEXT NOT NULL DEFAULT 'fleet',
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
    },
  },
  {
    version: 5,
    name: '005_disable_mandatory_chef_validation',
    up: async (db) => {
      const row = await db.get<{ value_json: string }>(
        'SELECT value_json FROM app_settings WHERE key = $1',
        ['global']
      );
      if (row?.value_json) {
        try {
          const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
          if (parsed.validationRequired !== false) {
            parsed.validationRequired = false;
            await db.run(
              'UPDATE app_settings SET value_json = $1, updated_at = now() WHERE key = $2',
              [JSON.stringify(parsed), 'global']
            );
          }
        } catch {
          // ignore invalid JSON
        }
      }
      await db.run(
        `UPDATE anomalies SET validation_status = 'valide', updated_at = now() WHERE status = 'treated' AND validation_status = 'en_attente'`
      );
    },
  },
  {
    version: 6,
    name: '006_real_datasets_sync',
    up: async (db) => {
      // 1. Ensure newly added EPICs (GESTIMMO, OPGI, DEPTIC) exist in taxonomy_epics
      for (const epic of EPICS) {
        await db.run(
          `INSERT INTO taxonomy_epics
             (code, display_code, label, full_name, missions_ar, missions_fr,
              scope_ar, scope_fr, allowed_circonscriptions, note_scope)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb, $10)
           ON CONFLICT (code) DO NOTHING`,
          [
            epic.code,
            epic.displayCode,
            epic.label,
            epic.fullName,
            JSON.stringify(epic.missionsAr ?? []),
            JSON.stringify(epic.missionsFr ?? []),
            epic.scopeAr ?? '',
            epic.scopeFr ?? '',
            JSON.stringify(epic.allowedCirconscriptions ?? 'all'),
            epic.noteScope ?? null,
          ]
        );
      }

      // 2. Remove legacy synthetic anomalies (S46/S47/S48 generated cells & DEMO-FIELD)
      const allAnomRows = await db.all<{ id: string }>('SELECT id FROM anomalies');
      const syntheticAnomIds = allAnomRows
        .map((r) => r.id)
        .filter((id) => /^(S4[678]-\d{3}|DEMO-FIELD-\d+)$/.test(id));

      if (syntheticAnomIds.length > 0) {
        await db.run(
          'DELETE FROM photos WHERE anomaly_id = ANY($1::text[])',
          [syntheticAnomIds]
        );
        await db.run(
          'DELETE FROM anomaly_events WHERE anomaly_id = ANY($1::text[])',
          [syntheticAnomIds]
        );
        await db.run('DELETE FROM anomalies WHERE id = ANY($1::text[])', [
          syntheticAnomIds,
        ]);
      }

      // 3. Remove legacy 2-digit synthetic social pages (PAGE-01..PAGE-12)
      const allPageRows = await db.all<{ id: string }>('SELECT id FROM social_pages');
      const syntheticPageIds = allPageRows
        .map((r) => r.id)
        .filter((id) => /^PAGE-\d{2}$/.test(id));

      if (syntheticPageIds.length > 0) {
        await db.run('DELETE FROM social_pages WHERE id = ANY($1::text[])', [
          syntheticPageIds,
        ]);
      }

      // 4. If this was an existing DB whose anomalies became empty after removing synthetic rows, seed the real CSV anomalies
      if (syntheticAnomIds.length > 0) {
        const remainingRow = await db.get<{ cnt: number }>(
          'SELECT COUNT(*)::int AS cnt FROM anomalies'
        );
        if (Number(remainingRow?.cnt ?? 0) === 0) {
          const adminUser = await db.get<{ id: number }>(
            "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
          );
          const assignmentRows = await db.all<{
            user_id: number;
            circonscription_id: string;
          }>(
            'SELECT user_id, circonscription_id FROM assignments WHERE active_to IS NULL'
          );
          const scooterByCirc = new Map<string, number>();
          for (const a of assignmentRows) {
            if (!scooterByCirc.has(a.circonscription_id)) {
              scooterByCirc.set(a.circonscription_id, a.user_id);
            }
          }

          const baseline = buildInitialAnomalies();
          for (const item of baseline) {
            const assignedScooter = scooterByCirc.get(item.circonscription) ?? null;
            const isSocial =
              item.origin === 'reseaux_sociaux' ||
              Boolean(item.sourcePageId || item.sourceUrl);
            await db.run(
              `INSERT INTO anomalies (
                 id, reference, week, circonscription, commune, type,
                 groupe_ordre, domaine_ordre, domaine_ar, sub_type_ordre, sub_type_ar,
                 priority, epic, status, reported_at, resolved_at, location, notes,
                 lat, lng, place_id, origin, report_nature, source_page_id, source_platform, source_url,
                 created_by, assigned_to, treated_by, validation_status, source_project, updated_at
               ) VALUES (
                 $1, $2, $3, $4, $5, $6,
                 $7, $8, $9, $10, $11,
                 $12, $13, $14, $15, $16, $17, $18,
                 $19, $20, $21, $22, $23, $24, $25, $26,
                 $27, $28, $29, $30, 'scooter', now()
               )
               ON CONFLICT (id) DO NOTHING`,
              [
                item.id,
                item.reference,
                item.week,
                item.circonscription,
                item.commune,
                item.type,
                item.groupeOrdre ?? null,
                item.domaineOrdre ?? null,
                item.domaineAr ?? null,
                item.subTypeOrdre ?? null,
                item.subTypeAr ?? null,
                item.priority ?? 'normale',
                item.epic,
                item.status,
                item.reportedAt,
                item.resolvedAt ?? null,
                item.location,
                item.notes,
                item.coordinates?.lat ?? null,
                item.coordinates?.lng ?? null,
                item.placeId ?? null,
                isSocial ? 'reseaux_sociaux' : 'terrain',
                item.reportNature ?? 'signalement',
                item.sourcePageId ?? null,
                item.sourcePlatform ?? null,
                item.sourceUrl ?? null,
                adminUser?.id ?? null,
                assignedScooter,
                item.status === 'treated' ? assignedScooter : null,
                item.status === 'treated' ? 'valide' : 'na',
              ]
            );
          }
        }
      }
    },
  },
  {
    version: 7,
    name: '007_fleet_broadcasts',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS fleet_broadcasts (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('urgent', 'normal', 'info')),
          target_type TEXT NOT NULL DEFAULT 'all' CHECK (target_type IN ('all', 'section', 'circonscription')),
          target_section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
          target_circonscription TEXT,
          active BOOLEAN NOT NULL DEFAULT true,
          expires_at TIMESTAMPTZ,
          created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS idx_fleet_broadcasts_active
          ON fleet_broadcasts(active, created_at DESC);
      `);
    },
  },
  {
    version: 8,
    name: '008_gps_tracks_and_notifications',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS scooter_gps_tracks (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          lat DOUBLE PRECISION NOT NULL,
          lng DOUBLE PRECISION NOT NULL,
          speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
          accuracy_m DOUBLE PRECISION,
          battery_level INTEGER NOT NULL DEFAULT 100,
          recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS idx_scooter_gps_tracks_user_time
          ON scooter_gps_tracks(user_id, recorded_at DESC);

        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('urgent', 'warning', 'info', 'success')),
          entity_type TEXT,
          entity_id TEXT,
          link_tab TEXT,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
          ON notifications(user_id, read_at, id DESC);
      `);
    },
  },
  {
    version: 9,
    name: '009_analytics_events',
    up: async (db) => {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS analytics_events (
          id SERIAL PRIMARY KEY,
          event_type TEXT NOT NULL CHECK (event_type IN ('page_view', 'cta_click', 'feature_use')),
          path TEXT NOT NULL,
          label TEXT,
          role TEXT DEFAULT 'public',
          device_type TEXT DEFAULT 'desktop',
          visitor_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at
          ON analytics_events(created_at DESC);
      `);
    },
  },
  {
    version: 10,
    name: '010_nullable_battery_level',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE scooter_telemetry ALTER COLUMN battery_level DROP DEFAULT;
        ALTER TABLE scooter_telemetry ALTER COLUMN battery_level DROP NOT NULL;
        UPDATE scooter_telemetry SET battery_level = NULL;

        ALTER TABLE scooter_gps_tracks ALTER COLUMN battery_level DROP DEFAULT;
        ALTER TABLE scooter_gps_tracks ALTER COLUMN battery_level DROP NOT NULL;
      `);
    },
  },
  {
    version: 11,
    name: '011_mobile_checklists_and_app_version',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE scooter_telemetry
        ADD COLUMN IF NOT EXISTS app_version TEXT NULL;

        CREATE TABLE IF NOT EXISTS mobile_checklist_submissions (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          submission_date TEXT NOT NULL,
          checked_ids_json TEXT NOT NULL DEFAULT '[]',
          required_count INTEGER NOT NULL DEFAULT 0,
          checked_required_count INTEGER NOT NULL DEFAULT 0,
          all_required_ok BOOLEAN NOT NULL DEFAULT true,
          app_version TEXT NULL,
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (user_id, submission_date)
        );

        CREATE INDEX IF NOT EXISTS idx_mobile_checklists_date
          ON mobile_checklist_submissions(submission_date, submitted_at DESC);
      `);
    },
  },
  {
    version: 12,
    name: '012_direction_role_and_broadcast_receipts',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('admin', 'chef_section', 'scooter', 'responsable_general'));

        ALTER TABLE fleet_broadcasts DROP CONSTRAINT IF EXISTS fleet_broadcasts_target_type_check;
        ALTER TABLE fleet_broadcasts ADD CONSTRAINT fleet_broadcasts_target_type_check
          CHECK (target_type IN ('all', 'section', 'circonscription', 'commune', 'scooter'));

        ALTER TABLE fleet_broadcasts
          ADD COLUMN IF NOT EXISTS target_communes_json TEXT NULL;
        ALTER TABLE fleet_broadcasts
          ADD COLUMN IF NOT EXISTS target_user_ids_json TEXT NULL;

        CREATE TABLE IF NOT EXISTS fleet_broadcast_receipts (
          broadcast_id INTEGER NOT NULL REFERENCES fleet_broadcasts(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          received_at TIMESTAMPTZ NULL,
          read_at TIMESTAMPTZ NULL,
          PRIMARY KEY (broadcast_id, user_id)
        );

        CREATE INDEX IF NOT EXISTS idx_fleet_broadcast_receipts_user
          ON fleet_broadcast_receipts(user_id, broadcast_id);
      `);
    },
  },

  {
    version: 13,
    name: '013_anomalies_week_id',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS week_id TEXT;
        UPDATE anomalies SET week_id = "week" WHERE week_id IS NULL AND "week" IS NOT NULL;
      `);
    },
  },

  {
    version: 14,
    name: '014_anomalies_week_id_trigger',
    up: async (db) => {
      await db.exec(`
        CREATE OR REPLACE FUNCTION anomalies_sync_week_id() RETURNS TRIGGER AS $$
        BEGIN
          IF NEW.week_id IS NULL AND NEW.week IS NOT NULL THEN
            NEW.week_id := NEW.week;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_anomalies_sync_week_id ON anomalies;
        CREATE TRIGGER trg_anomalies_sync_week_id
          BEFORE INSERT OR UPDATE ON anomalies
          FOR EACH ROW EXECUTE FUNCTION anomalies_sync_week_id();
      `);
    },
  },

  {
    version: 15,
    name: '015_intercepteur_role_and_qualified_at',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('admin', 'chef_section', 'scooter', 'responsable_general', 'intercepteur_reseaux'));

        ALTER TABLE anomalies
          ADD COLUMN IF NOT EXISTS qualified_at TIMESTAMPTZ NULL;
      `);
    },
  },
  {
    version: 16,
    name: '016_responsable_ca_role_and_permissions',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('admin', 'chef_section', 'scooter', 'responsable_general', 'intercepteur_reseaux', 'responsable_ca'));

        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS circonscription_id TEXT NULL;

        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_ca_circonscription_required;
        ALTER TABLE users ADD CONSTRAINT users_ca_circonscription_required
          CHECK (role <> 'responsable_ca' OR NULLIF(BTRIM(circonscription_id), '') IS NOT NULL);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_active_ca_unique
          ON users (circonscription_id)
          WHERE role = 'responsable_ca' AND active = 1;

        CREATE TABLE IF NOT EXISTS ca_permissions (
          circonscription_id TEXT PRIMARY KEY,
          can_treat BOOLEAN NULL,
          can_export BOOLEAN NULL,
          can_synthesis BOOLEAN NULL,
          can_social_pages BOOLEAN NULL,
          can_map BOOLEAN NULL,
          updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS ca_ai_summary_cache (
          circonscription_id TEXT NOT NULL,
          period_key TEXT NOT NULL,
          summary_json TEXT NOT NULL,
          generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (circonscription_id, period_key)
        );
      `);
    },
  },
  {
    version: 17,
    name: '017_granular_ca_permissions',
    up: async (db) => {
      await db.exec(`
        ALTER TABLE ca_permissions
          ADD COLUMN IF NOT EXISTS can_registry BOOLEAN NULL,
          ADD COLUMN IF NOT EXISTS can_bulk_export BOOLEAN NULL,
          ADD COLUMN IF NOT EXISTS can_print_pdf BOOLEAN NULL,
          ADD COLUMN IF NOT EXISTS can_ai_synthesis BOOLEAN NULL,
          ADD COLUMN IF NOT EXISTS can_customize_synthesis BOOLEAN NULL,
          ADD COLUMN IF NOT EXISTS can_view_history BOOLEAN NULL;
      `);
    },
  },
];
