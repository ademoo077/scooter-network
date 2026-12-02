import crypto from 'crypto';
import sharp from 'sharp';
import { CirconscriptionId } from '../src/types/anomaly';
import { hashPassword } from './auth';
import type { AppDatabase } from './db';
import { processAndSavePhoto } from './photos';
import { buildInitialAnomalies, CIRCONSCRIPTIONS } from './referentiel';

export interface SeededAccountSummary {
  username: string;
  fullName: string;
  role: 'admin' | 'chef_section' | 'scooter';
  temporaryPassword?: string;
}

const SECTION_1_CIRCS: CirconscriptionId[] = [
  'sidi_mhamed',
  'bab_el_oued',
  'bouzareah',
  'cheraga',
  'zeralda',
  'sidi_abdallah',
  'draria',
];

const SECTION_2_CIRCS: CirconscriptionId[] = [
  'hussein_dey',
  'bir_mourad_rais',
  'el_harrach',
  'baraki',
  'birtouta',
  'dar_el_beida',
  'rouiba',
];

const SCOOTER_DISTRIBUTION: {
  username: string;
  fullName: string;
  phone: string;
  sectionIndex: 0 | 1;
  circonscriptions: CirconscriptionId[];
  initialTelemetry: {
    batteryLevel: number;
    isCharging: boolean;
    avgSpeedKmh: number;
    currentSpeedKmh: number;
    connectionState: 'online' | 'charging' | 'idle' | 'offline';
    signalQuality: 'good' | 'fair' | 'poor' | 'none';
    lat: number;
    lng: number;
  };
}[] = [
  {
    username: 'scooter.centre',
    fullName: 'Karim Benali',
    phone: '0550 11 22 01',
    sectionIndex: 0,
    circonscriptions: ['sidi_mhamed', 'bab_el_oued'],
    initialTelemetry: {
      batteryLevel: 84,
      isCharging: false,
      avgSpeedKmh: 28.4,
      currentSpeedKmh: 31.2,
      connectionState: 'online',
      signalQuality: 'good',
      lat: 36.7689,
      lng: 3.0525,
    },
  },
  {
    username: 'scooter.ouest',
    fullName: 'Amine Boudiaf',
    phone: '0550 11 22 02',
    sectionIndex: 0,
    circonscriptions: ['bouzareah', 'cheraga'],
    initialTelemetry: {
      batteryLevel: 61,
      isCharging: false,
      avgSpeedKmh: 24.6,
      currentSpeedKmh: 18.5,
      connectionState: 'online',
      signalQuality: 'good',
      lat: 36.7812,
      lng: 2.9718,
    },
  },
  {
    username: 'scooter.littoral',
    fullName: 'Yacine Mansouri',
    phone: '0550 11 22 03',
    sectionIndex: 0,
    circonscriptions: ['zeralda', 'sidi_abdallah', 'draria'],
    initialTelemetry: {
      batteryLevel: 21,
      isCharging: false,
      avgSpeedKmh: 33.1,
      currentSpeedKmh: 0,
      connectionState: 'idle',
      signalQuality: 'fair',
      lat: 36.7124,
      lng: 2.9465,
    },
  },
  {
    username: 'scooter.hussein',
    fullName: 'Sofiane Khelifi',
    phone: '0550 11 22 04',
    sectionIndex: 1,
    circonscriptions: ['hussein_dey', 'bir_mourad_rais'],
    initialTelemetry: {
      batteryLevel: 92,
      isCharging: true,
      avgSpeedKmh: 22.8,
      currentSpeedKmh: 0,
      connectionState: 'charging',
      signalQuality: 'good',
      lat: 36.7422,
      lng: 3.0894,
    },
  },
  {
    username: 'scooter.harrach',
    fullName: 'Nabil Meziane',
    phone: '0550 11 22 05',
    sectionIndex: 1,
    circonscriptions: ['el_harrach', 'baraki', 'birtouta'],
    initialTelemetry: {
      batteryLevel: 73,
      isCharging: false,
      avgSpeedKmh: 29.7,
      currentSpeedKmh: 27.4,
      connectionState: 'online',
      signalQuality: 'good',
      lat: 36.7165,
      lng: 3.1378,
    },
  },
  {
    username: 'scooter.est',
    fullName: 'Riad Brahimi',
    phone: '0550 11 22 06',
    sectionIndex: 1,
    circonscriptions: ['dar_el_beida', 'rouiba'],
    initialTelemetry: {
      batteryLevel: 18,
      isCharging: false,
      avgSpeedKmh: 26.2,
      currentSpeedKmh: 0,
      connectionState: 'offline',
      signalQuality: 'none',
      lat: 36.7189,
      lng: 3.2141,
    },
  },
];

async function generateDemoPhotoBuffer(
  label: string,
  bgHex: string
): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
    <rect width="800" height="500" fill="${bgHex}"/>
    <rect x="32" y="32" width="736" height="436" rx="18" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>
    <text x="400" y="235" text-anchor="middle" font-family="sans-serif" font-size="34" font-weight="bold" fill="#ffffff">${label}</text>
    <text x="400" y="280" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#e2e8f0">Wilaya d'Alger · Photo de démonstration</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

export async function seedDemoDataset(
  db: AppDatabase,
  uploadDir: string,
  options: {
    adminPassword?: string;
    demoPassword?: string;
    assignedByAdminId?: number;
    includeBaselineAnomalies?: boolean;
  } = {}
): Promise<SeededAccountSummary[]> {
  const createdAccounts: SeededAccountSummary[] = [];
  let adminId = options.assignedByAdminId ?? null;

  const generateTempPwd = () =>
    options.demoPassword ||
    `Alg16!${crypto.randomBytes(4).toString('hex')}`;

  // 1. Admin account if requested
  if (options.adminPassword) {
    const existingAdmin = await db.get<{ id: number }>(
      'SELECT id FROM users WHERE username = $1',
      ['admin']
    );

    if (!existingAdmin) {
      const hash = await hashPassword(options.adminPassword);
      const inserted = await db.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, phone, password_hash, must_change_password, active)
         VALUES ($1, $2, 'admin', NULL, $3, $4, 0, 1)
         RETURNING id`,
        ['admin', 'Administrateur Wilaya', '021 00 00 16', hash]
      );
      adminId = inserted!.id;
      createdAccounts.push({
        username: 'admin',
        fullName: 'Administrateur Wilaya',
        role: 'admin',
      });
    } else {
      adminId = existingAdmin.id;
    }
  } else if (!adminId) {
    const anyAdmin = await db.get<{ id: number }>(
      "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
    );
    adminId = anyAdmin?.id ?? null;
  }

  // 2. Two Sections covering 14 CA
  const sectionSpecs = [
    {
      name: 'Section 1 · Alger Centre & Littoral Ouest',
      nameAr: 'القسم 1 · وسط الجزائر والساحل الغربي',
      chefUsername: 'chef.centre',
      chefFullName: 'Mourad Benmahmoud (Chef S1)',
      chefPhone: '0551 20 10 01',
    },
    {
      name: 'Section 2 · Alger Est & Périphérie Sud',
      nameAr: 'القسم 2 · شرق الجزائر والضاحية الجنوبية',
      chefUsername: 'chef.est',
      chefFullName: 'Samira Haddad (Chef S2)',
      chefPhone: '0551 20 10 02',
    },
  ];

  const sectionIds: number[] = [];
  for (const spec of sectionSpecs) {
    let sec = await db.get<{ id: number; chef_user_id: number | null }>(
      'SELECT id, chef_user_id FROM sections WHERE name = $1',
      [spec.name]
    );

    if (!sec) {
      const insertedSec = await db.get<{ id: number }>(
        'INSERT INTO sections (name, name_ar) VALUES ($1, $2) RETURNING id',
        [spec.name, spec.nameAr]
      );
      sec = { id: insertedSec!.id, chef_user_id: null };
    }
    sectionIds.push(sec.id);

    const existingChef = await db.get<{ id: number }>(
      'SELECT id FROM users WHERE username = $1',
      [spec.chefUsername]
    );

    let chefId = existingChef?.id ?? null;
    if (!chefId) {
      const pwd = generateTempPwd();
      const hash = await hashPassword(pwd);
      const insertedChef = await db.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, phone, password_hash, must_change_password, active)
         VALUES ($1, $2, 'chef_section', $3, $4, $5, 1, 1)
         RETURNING id`,
        [spec.chefUsername, spec.chefFullName, sec.id, spec.chefPhone, hash]
      );
      chefId = insertedChef!.id;
      createdAccounts.push({
        username: spec.chefUsername,
        fullName: spec.chefFullName,
        role: 'chef_section',
        temporaryPassword: pwd,
      });
    }

    if (sec.chef_user_id !== chefId) {
      await db.run('UPDATE sections SET chef_user_id = $1 WHERE id = $2', [
        chefId,
        sec.id,
      ]);
    }
  }

  // 3. Six Scooters covering 100% of 14 CA / 57 Communes
  const circMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c]));
  const scooterIdByCirc = new Map<CirconscriptionId, number>();

  for (const sc of SCOOTER_DISTRIBUTION) {
    const existing = await db.get<{ id: number }>(
      'SELECT id FROM users WHERE username = $1',
      [sc.username]
    );

    let scooterId = existing?.id ?? null;
    const sectionId = sectionIds[sc.sectionIndex] ?? null;

    if (!scooterId) {
      const pwd = generateTempPwd();
      const hash = await hashPassword(pwd);
      const insertedSc = await db.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, phone, password_hash, must_change_password, active)
         VALUES ($1, $2, 'scooter', $3, $4, $5, 1, 1)
         RETURNING id`,
        [sc.username, sc.fullName, sectionId, sc.phone, hash]
      );
      scooterId = insertedSc!.id;
      createdAccounts.push({
        username: sc.username,
        fullName: sc.fullName,
        role: 'scooter',
        temporaryPassword: pwd,
      });
    }

    const activeCountRow = await db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM assignments WHERE user_id = $1 AND active_to IS NULL',
      [scooterId]
    );

    if ((activeCountRow?.cnt ?? 0) === 0) {
      await db.transaction(async (tx) => {
        for (const circId of sc.circonscriptions) {
          const meta = circMap.get(circId);
          if (!meta) continue;
          for (const commune of meta.communes) {
            await tx.run(
              `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, assigned_by, reason)
               VALUES ($1, $2, $3, 1, $4, $5)`,
              [
                scooterId,
                circId,
                commune,
                adminId,
                'Affectation initiale de secteur (couverture 57 communes)',
              ]
            );
          }
        }
      });
    }

    await db.run(
      `INSERT INTO scooter_telemetry (
         user_id, battery_level, is_charging, avg_speed_kmh, current_speed_kmh,
         connection_state, signal_quality, lat, lng, source, last_seen_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'fleet', now(), now())
       ON CONFLICT (user_id) DO NOTHING`,
      [
        scooterId,
        sc.initialTelemetry.batteryLevel,
        sc.initialTelemetry.isCharging,
        sc.initialTelemetry.avgSpeedKmh,
        sc.initialTelemetry.currentSpeedKmh,
        sc.initialTelemetry.connectionState,
        sc.initialTelemetry.signalQuality,
        sc.initialTelemetry.lat,
        sc.initialTelemetry.lng,
      ]
    );

    for (const circId of sc.circonscriptions) {
      scooterIdByCirc.set(circId, scooterId);
    }
  }

  // Assign any unassigned anomalies in Postgres to their sector scooter
  for (const [circId, scooterId] of scooterIdByCirc.entries()) {
    await db.run(
      `UPDATE anomalies
       SET assigned_to = $1
       WHERE circonscription = $2 AND assigned_to IS NULL AND deleted_at IS NULL`,
      [scooterId, circId]
    );
  }

  // 4. Baseline anomalies + sample photos on disk only when table is empty
  const includeAnomalies = options.includeBaselineAnomalies ?? true;
  if (includeAnomalies) {
    const existingAnomaliesRow = await db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM anomalies'
    );

    if ((existingAnomaliesRow?.cnt ?? 0) === 0) {
      const baseline = buildInitialAnomalies();
      const insertSql = `
        INSERT INTO anomalies (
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
        ON CONFLICT (id) DO NOTHING
      `;

      await db.transaction(async (tx) => {
        for (const item of baseline) {
          const assignedScooter =
            scooterIdByCirc.get(item.circonscription) ?? null;
          const isSocial = Boolean(item.sourcePageId || item.sourceUrl);
          await tx.run(insertSql, [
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
            isSocial && !item.photoBefore ? 'interception' : 'signalement',
            item.sourcePageId ?? null,
            item.sourcePlatform ?? null,
            item.sourceUrl ?? null,
            adminId,
            assignedScooter,
            item.status === 'treated' ? assignedScooter : null,
            item.status === 'treated' ? 'valide' : 'na',
          ]);
        }
      });

      const beforeBuf = await generateDemoPhotoBuffer(
        'AVANT TRAITEMENT',
        '#be123c'
      );
      const afterBuf = await generateDemoPhotoBuffer(
        'APRES TRAITEMENT',
        '#0f766e'
      );

      const demoItems = [
        {
          id: 'DEMO-FIELD-01',
          reference: 'ANO-S48-901',
          circonscription: 'sidi_mhamed' as CirconscriptionId,
          commune: 'Alger-Centre',
          status: 'treated' as const,
          validationStatus: 'en_attente' as const,
          location: 'Rue Didouche Mourad, face n°42, Alger-Centre',
          notes:
            'Dépôt évacué et trottoir nettoyé par équipe NETCOM — en attente validation chef.',
          lat: 36.7689,
          lng: 3.0525,
          withAfter: true,
        },
        {
          id: 'DEMO-FIELD-02',
          reference: 'ANO-S48-902',
          circonscription: 'draria' as CirconscriptionId,
          commune: 'Draria',
          status: 'in_progress' as const,
          validationStatus: 'na' as const,
          location: 'Boulevard des Martyrs, entrée Draria',
          notes: 'Intervention ASROUT démarrée par le scooter secteur littoral.',
          lat: 36.7124,
          lng: 3.0012,
          withAfter: false,
        },
      ];

      for (const d of demoItems) {
        const scooterId = scooterIdByCirc.get(d.circonscription) ?? null;
        await db.run(insertSql, [
          d.id,
          d.reference,
          'S48',
          d.circonscription,
          d.commune,
          'dechets_menagers',
          1,
          1,
          'نفايات منزلية',
          1,
          'مفرغة عشوائية',
          'haute',
          d.circonscription === 'sidi_mhamed' ? 'NETCOM' : 'ASROUT',
          d.status,
          '28/11/2026',
          d.status === 'treated' ? '28/11/2026' : null,
          d.location,
          d.notes,
          d.lat,
          d.lng,
          null,
          'terrain',
          'signalement',
          null,
          null,
          null,
          scooterId,
          scooterId,
          d.status === 'treated' ? scooterId : null,
          d.validationStatus,
        ]);

        const storedBefore = await processAndSavePhoto(beforeBuf, uploadDir);
        await db.run(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, uploaded_by)
           VALUES ($1, 'avant', $2, $3, $4, $5)`,
          [
            d.id,
            storedBefore.relativeFilePath,
            storedBefore.mime,
            storedBefore.size,
            scooterId,
          ]
        );

        if (d.withAfter) {
          const storedAfter = await processAndSavePhoto(afterBuf, uploadDir);
          await db.run(
            `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, uploaded_by)
             VALUES ($1, 'apres', $2, $3, $4, $5)`,
            [
              d.id,
              storedAfter.relativeFilePath,
              storedAfter.mime,
              storedAfter.size,
              scooterId,
            ]
          );
        }
      }
    }
  }

  void SECTION_1_CIRCS;
  void SECTION_2_CIRCS;

  return createdAccounts;
}
