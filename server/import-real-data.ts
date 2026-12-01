import { AppDatabase, openDatabase } from './db';
import fs from 'fs';
import path from 'path';
import { getServerConfig } from './config';

interface RawInput {
  lien_url: string;
  date_signalement: string;
  domaine_id: number;
  type_id: number;
  daira_id: number;
  commune_id: number;
  adresse_texte: string;
  gps: { lat: number; lng: number };
  priorite: string;
  statut: string;
  epic_id: number;
  date_traitement: string | null;
  motif: string;
}

async function importData() {
  const cfg = getServerConfig();
  const db = await openDatabase(cfg.databaseUrl);
  
  const inputPath = 'C:\\Users\\pc\\Downloads\\scooter\\reseux socieux app\\data\\imports\\test-local-30-input.json';
  const rawData: RawInput[] = JSON.parse(fs.readFileSync(inputPath, 'utf-8'));

  console.log(`Importing ${rawData.length} anomalies...`);

  for (const item of rawData) {
    const id = `IMPORT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    
    // Mapping: These mappings are heuristic based on the dynamic taxonomy requirements.
    // In a real scenario, you need to map these legacy IDs to your new taxonomy IDs.
    // Here I will use placeholders that should match your current seeded taxonomy.
    const type = 'dechets'; // Placeholder
    const epic = 'EPIC-01'; // Placeholder
    
    await db.run(
      `INSERT INTO anomalies (
        id, reference, week, circonscription, commune, type,
        priority, epic, status, reported_at, resolved_at, location,
        lat, lng, origin, report_nature, source_url, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'reseaux_sociaux', 'interception', $15, now())`,
      [
        id,
        item.motif,
        'S48', // Defaulting to S48
        String(item.daira_id),
        String(item.commune_id),
        type,
        item.priorite === 'urgente' ? 'critique' : 'normale',
        epic,
        item.statut === 'traite' ? 'treated' : 'untreated',
        item.date_signalement,
        item.date_traitement,
        item.adresse_texte,
        item.gps.lat,
        item.gps.lng,
        item.lien_url
      ]
    );
  }

  console.log('Import completed.');
  await db.close();
}

importData().catch(console.error);
