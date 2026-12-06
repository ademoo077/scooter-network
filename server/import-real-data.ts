import fs from 'fs';
import path from 'path';
import { getServerConfig } from './config';
import { openDatabase } from './db';
import {
  mapAnomaliesCsv,
  mapSocialPagesCsv,
  parseSemicolonCsv,
} from './csvParser';

async function importData() {
  const cfg = getServerConfig();
  const db = await openDatabase(cfg.databaseUrl);

  const socialCsvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/reseaux-sociaux_75feb8ce.csv'
  );
  const anomaliesCsvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/anomalies_9093c2ed.csv'
  );

  const socialRows = parseSemicolonCsv(fs.readFileSync(socialCsvPath, 'utf-8'));
  const anomalyRows = parseSemicolonCsv(
    fs.readFileSync(anomaliesCsvPath, 'utf-8')
  );

  const socialPages = mapSocialPagesCsv(socialRows);
  const anomalies = mapAnomaliesCsv(anomalyRows, socialPages);

  console.log(
    `Importing ${socialPages.length} social pages and ${anomalies.length} anomalies...`
  );

  await db.transaction(async (tx) => {
    for (const p of socialPages) {
      await tx.run(
        `INSERT INTO social_pages
         (id, name, handle, platform, page_url, circonscription, commune, focus, active, created_at, source_project)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'real_csv')
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           handle = EXCLUDED.handle,
           platform = EXCLUDED.platform,
           page_url = EXCLUDED.page_url,
           circonscription = EXCLUDED.circonscription,
           commune = EXCLUDED.commune,
           focus = EXCLUDED.focus,
           active = EXCLUDED.active`,
        [
          p.id,
          p.name,
          p.handle ?? null,
          p.platform,
          p.pageUrl,
          p.circonscription,
          p.commune,
          p.focus ?? null,
          p.active,
          p.createdAt,
        ]
      );
    }

    for (const a of anomalies) {
      await tx.run(
        `INSERT INTO anomalies (
          id, reference, week, circonscription, commune, type,
          groupe_ordre, domaine_ordre, domaine_ar, sub_type_ordre, sub_type_ar,
          priority, epic, status, reported_at, resolved_at, location, notes,
          lat, lng, origin, report_nature, source_page_id, source_platform, source_url,
          validation_status, source_project, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16, $17, $18,
          $19, $20, $21, $22, $23, $24, $25,
          $26, 'real_csv', now()
        )
        ON CONFLICT (id) DO UPDATE SET
          week = EXCLUDED.week,
          status = EXCLUDED.status,
          resolved_at = EXCLUDED.resolved_at,
          epic = EXCLUDED.epic,
          priority = EXCLUDED.priority,
          notes = EXCLUDED.notes,
          source_page_id = EXCLUDED.source_page_id,
          updated_at = now()`,
        [
          a.id,
          a.reference,
          a.week,
          a.circonscription,
          a.commune,
          a.type,
          a.groupeOrdre ?? null,
          a.domaineOrdre ?? null,
          a.domaineAr ?? null,
          a.subTypeOrdre ?? null,
          a.subTypeAr ?? null,
          a.priority ?? 'normale',
          a.epic,
          a.status,
          a.reportedAt,
          a.resolvedAt ?? null,
          a.location,
          a.notes,
          a.coordinates?.lat ?? null,
          a.coordinates?.lng ?? null,
          a.origin ?? 'reseaux_sociaux',
          a.reportNature ?? (a.status === 'treated' ? 'signalement' : 'interception'),
          a.sourcePageId ?? null,
          a.sourcePlatform ?? null,
          a.sourceUrl ?? null,
          a.status === 'treated' ? 'valide' : 'na',
        ]
      );
    }
  });

  console.log('Real CSV import completed.');
  await db.close();
}

importData().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
