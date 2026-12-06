import {
  ANOMALY_DOMAINS,
  resolveEpicForDomainAndCirc,
} from '../src/data/anomalyTaxonomy';
import {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
  EpicCode,
  SocialPageRecord,
  SocialPlatform,
} from '../src/types/anomaly';
import { getWeekIdForDate } from '../src/utils/weekCalendar';

export function parseSemicolonCsv(rawText: string): Record<string, string>[] {
  const text =
    rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ';') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows
    .slice(1)
    .filter((r) => r.some((c) => c.trim() !== ''))
    .map((r) => {
      const rec: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rec[h] = r[idx] ?? '';
      });
      return rec;
    });
}

const DAIRA_LABEL_TO_ID: Record<string, CirconscriptionId> = {
  "Sidi M'Hamed": 'sidi_mhamed',
  'Bab El Oued': 'bab_el_oued',
  'Hussein Dey': 'hussein_dey',
  'Bir Mourad Raïs': 'bir_mourad_rais',
  'El Harrach': 'el_harrach',
  Bouzareah: 'bouzareah',
  Draria: 'draria',
  Birtouta: 'birtouta',
  Zéralda: 'zeralda',
  'Sidi Abdallah': 'sidi_abdallah',
  Chéraga: 'cheraga',
  Baraki: 'baraki',
  'Dar El Beïda': 'dar_el_beida',
  Rouiba: 'rouiba',
};

const CATEGORY_ALIASES: Record<string, string> = {
  'الملاعب الجوارية نقص في عملية الكنس': 'الملاعب الجوارية',
};

const SUBTYPE_ALIASES: Record<string, string> = {
  'إهتراء الطريق': 'إهتراء',
  'تسرب المياه الصالحة للشرب': 'عام',
};

function mapPlatform(raw: string): SocialPlatform {
  const norm = raw.trim().toLowerCase();
  if (norm === 'facebook') return 'facebook';
  if (norm === 'instagram') return 'instagram';
  if (norm === 'tiktok') return 'tiktok';
  if (norm === 'x' || norm === 'twitter') return 'x';
  return 'autre';
}

function mapPriority(raw: string): AnomalyPriority {
  const norm = raw.trim().toLowerCase();
  if (norm === 'urgente' || norm === 'critique') return 'critique';
  if (norm === 'haute') return 'haute';
  return 'normale';
}

function mapEpic(
  raw: string,
  suggestedEpic: EpicCode,
  circonscription: CirconscriptionId
): EpicCode {
  const norm = raw.trim();
  if (!norm) return resolveEpicForDomainAndCirc(suggestedEpic, circonscription);
  const upper = norm.toUpperCase();
  if (upper === 'ASROUT') return 'ASROUT';
  if (upper === 'ERMA') return 'ERMA';
  if (upper === 'SEAAL' || upper === 'DRE' || upper === 'DRE_SEAAL') {
    return 'DRE_SEAAL';
  }
  if (upper === 'EXTRANET') return 'EXTRANET';
  if (upper === 'NETCOM') return 'NETCOM';
  if (upper === 'EDEVAL' || upper === 'EDIVAL') return 'EDEVAL';
  if (upper === 'HUPE' || upper === 'HURBAL') return 'HUPE';
  if (upper === 'DTP') return 'DTP';
  if (upper === 'EMCU') return 'EMCU';
  if (upper === 'EGCTU') return 'EGCTU';
  if (norm === 'البلدية' || upper === 'COMMUNES') return 'COMMUNES';
  if (upper === 'GESTIMMO') return 'GESTIMMO';
  if (upper === 'OPGI') return 'OPGI';
  if (upper === 'DEPTIC') return 'DEPTIC';
  return resolveEpicForDomainAndCirc(suggestedEpic, circonscription);
}

function extractHandleFromUrl(url: string, platform: SocialPlatform): string | undefined {
  const clean = url.trim();
  if (!clean) return undefined;
  if (platform === 'tiktok') {
    const m = clean.match(/tiktok\.com\/(@[a-zA-Z0-9._-]+)/i);
    return m ? m[1] : undefined;
  }
  if (platform === 'facebook') {
    const m = clean.match(/facebook\.com\/([^/?#]+)/i);
    if (!m) return undefined;
    const slug = m[1];
    const reserved = new Set([
      'profile.php',
      'groups',
      'reel',
      'share',
      'story.php',
      'photo',
      'posts',
      'watch',
    ]);
    if (reserved.has(slug.toLowerCase()) || /^\d+$/.test(slug)) {
      return undefined;
    }
    return `@${slug}`;
  }
  return undefined;
}

function extractSocialMatchKeys(url: string): string[] {
  const keys: string[] = [];
  const u = url.trim();
  if (!u) return keys;

  const idMatch = u.match(/[?&]id=(\d{6,})/);
  if (idMatch) keys.push(`fbid:${idMatch[1]}`);

  const numPath = u.match(/facebook\.com\/(\d{8,})\//i);
  if (numPath) keys.push(`fbid:${numPath[1]}`);

  const grp = u.match(/facebook\.com\/groups\/([^/?#]+)/i);
  if (grp) keys.push(`grp:${grp[1].toLowerCase()}`);

  const idorvanity = u.match(/[?&]idorvanity=(\d{6,})/);
  if (idorvanity) keys.push(`grp:${idorvanity[1]}`);

  const tt = u.match(/tiktok\.com\/(@[a-zA-Z0-9._-]+)/i);
  if (tt) keys.push(`tt:${tt[1].toLowerCase()}`);

  const vanity = extractHandleFromUrl(u, 'facebook');
  if (vanity) keys.push(`fb:${vanity.toLowerCase()}`);

  return keys;
}

function deriveLocation(
  adresse: string,
  lieuDit: string,
  observations: string,
  commune: string,
  domaineAr: string
): string {
  const cleanAddr = adresse.trim();
  const cleanLieu = lieuDit.trim();
  const parts: string[] = [];
  if (cleanAddr.length >= 2) parts.push(cleanAddr);
  if (
    cleanLieu.length >= 2 &&
    cleanLieu.toLowerCase() !== cleanAddr.toLowerCase()
  ) {
    parts.push(cleanLieu);
  }
  if (parts.length > 0) {
    return parts.join(' · ').slice(0, 220);
  }

  const lines = observations
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^[#📍🚨📢🔴⚠️✅👉📹📩\s*_-]+/u, '')
        .replace(/[*_]+/g, '')
        .trim()
    )
    .filter(
      (l) =>
        l.length >= 8 &&
        !/^(السلام عليكم|bonjour|salut|message|écriture|@super|partagez|wilaya d'alger|circonscription|epic )/i.test(
          l
        )
    );

  if (lines.length > 0) {
    const candidate = lines[0];
    if (candidate.length <= 105) return candidate;
    return `${candidate.slice(0, 102).trim()}…`;
  }

  return `${commune} · ${domaineAr}`;
}

export function mapSocialPagesCsv(
  rows: Record<string, string>[]
): SocialPageRecord[] {
  return rows.map((row, idx) => {
    const id = `PAGE-${String(idx + 1).padStart(3, '0')}`;
    const platform = mapPlatform(row['Réseau'] || '');
    const pageUrl = (row['Lien fourni'] || '').trim();
    const rawCa = (row['CA'] || '').trim();
    const rawCommune = (row['Commune'] || '').trim();

    let circonscription: CirconscriptionId | '' =
      DAIRA_LABEL_TO_ID[rawCa] ?? '';
    let commune = rawCommune;
    const focusParts: string[] = [];
    if (row['Type']?.trim()) focusParts.push(row['Type'].trim());

    if (commune.toUpperCase() === 'AIN TAYA') {
      circonscription = 'rouiba';
      commune = 'Aïn Taya';
    } else if (commune.toUpperCase() === 'SIDI ABDELLAH') {
      circonscription = 'sidi_abdallah';
      commune = 'Mahelma';
      focusParts.push('Nouvelle Ville Sidi Abdallah');
    }

    if (row['Vérification']?.trim()) {
      focusParts.push(row['Vérification'].trim());
    }
    if (row['Observations']?.trim()) {
      focusParts.push(row['Observations'].trim());
    }

    return {
      id,
      name: (row['Nom'] || `Page ${idx + 1}`).trim(),
      handle: extractHandleFromUrl(pageUrl, platform),
      platform,
      pageUrl,
      circonscription,
      commune,
      focus: focusParts.length > 0 ? focusParts.join(' · ') : undefined,
      active: (row['Actif'] || '').trim().toLowerCase() !== 'non',
      createdAt: '01/12/2026',
    };
  });
}

export function mapAnomaliesCsv(
  rows: Record<string, string>[],
  socialPages: SocialPageRecord[]
): AnomalyRecord[] {
  const pageByKey = new Map<string, string>();
  for (const page of socialPages) {
    for (const k of extractSocialMatchKeys(page.pageUrl)) {
      if (!pageByKey.has(k)) {
        pageByKey.set(k, page.id);
      }
    }
  }

  return rows.map((row) => {
    const reference = (row['Référence'] || '').trim();
    const reportedAt = (row['Date signalement'] || '').trim() || '23/11/2026';
    const week = getWeekIdForDate(reportedAt);
    const rawDaira = (row['Daïra'] || '').trim();
    const circonscription: CirconscriptionId =
      DAIRA_LABEL_TO_ID[rawDaira] ?? 'sidi_mhamed';
    const commune = (row['Commune'] || '').trim();

    const rawCategory = (row['Catégorie'] || '').trim();
    const catName = CATEGORY_ALIASES[rawCategory] || rawCategory;
    const domain =
      ANOMALY_DOMAINS.find((d) => d.domaineAr.trim() === catName) ??
      ANOMALY_DOMAINS[0];

    const rawSub = (row['Type'] || '').trim();
    const subName = SUBTYPE_ALIASES[rawSub] || rawSub;
    const subType =
      domain.types.find((t) => t.labelAr.trim() === subName) ?? domain.types[0];

    const status: AnomalyStatus =
      (row['Statut'] || '').trim() === 'Traité' ? 'treated' : 'untreated';
    const rawResolved = (row['Date traitement'] || '').trim();
    const resolvedAt =
      status === 'treated' && rawResolved && rawResolved !== '—'
        ? rawResolved
        : undefined;

    const gpsRaw = (row['GPS'] || '').trim();
    let coordinates: { lat: number; lng: number } | undefined;
    if (gpsRaw) {
      const [latStr, lngStr] = gpsRaw.split(',').map((s) => s.trim());
      const lat = Number(latStr);
      const lng = Number(lngStr);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        coordinates = { lat, lng };
      }
    }

    const sourceUrl = (row['Lien'] || '').trim() || undefined;
    const sourcePlatform = mapPlatform(row['Plateforme'] || 'Facebook');
    let sourcePageId: string | undefined;
    if (sourceUrl) {
      for (const k of extractSocialMatchKeys(sourceUrl)) {
        const hit = pageByKey.get(k);
        if (hit) {
          sourcePageId = hit;
          break;
        }
      }
    }

    const notes = (row['Observations'] || '').trim();
    const location = deriveLocation(
      row['Adresse'] || '',
      row['Lieu-dit'] || '',
      notes,
      commune,
      domain.domaineAr
    );

    const epic = mapEpic(row['EPIC'] || '', domain.suggestedEpic, circonscription);

    return {
      id: reference,
      reference,
      week,
      circonscription,
      commune,
      type: domain.macroType,
      groupeOrdre: domain.groupeOrdre,
      domaineOrdre: domain.ordre,
      domaineAr: domain.domaineAr,
      subTypeOrdre: subType?.ordre ?? 1,
      subTypeAr: subType?.labelAr ?? domain.domaineAr,
      priority: mapPriority(row['Priorité'] || 'Normale'),
      epic,
      status,
      reportedAt,
      resolvedAt,
      location,
      notes,
      coordinates,
      origin: 'reseaux_sociaux',
      reportNature: status === 'treated' ? 'signalement' : 'interception',
      sourcePageId,
      sourcePlatform,
      sourceUrl,
    };
  });
}
