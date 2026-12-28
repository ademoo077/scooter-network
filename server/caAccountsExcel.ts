import crypto from 'crypto';
import JSZip from 'jszip';

export type CaAccountAction = 'create' | 'reset' | 'reactivate';

export interface CaAccountCredential {
  circonscriptionId: string;
  label: string;
  labelAr: string;
  userId: number;
  username: string;
  temporaryPassword: string;
  action: CaAccountAction;
}

export const CA_ACCOUNT_ACTION_LABELS: Record<CaAccountAction, string> = {
  create: 'Compte créé',
  reset: 'Mot de passe réinitialisé',
  reactivate: 'Compte réactivé',
};

// No look-alike characters (0/O, 1/l/I) so the password is easy to type from a printout.
const UPPER = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';
const ALL = UPPER + LOWER + DIGITS;

function pick(alphabet: string): string {
  return alphabet[crypto.randomInt(alphabet.length)];
}

/** Temporary password such as `Kp7m-Xq4t-Hn9w`, lengthened to meet `minLength`. */
export function generateCaTemporaryPassword(minLength = 8): string {
  const groups = Math.max(3, Math.ceil((minLength + 1) / 5));
  const parts: string[] = [];
  for (let g = 0; g < groups; g += 1) {
    const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(ALL)];
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    parts.push(chars.join(''));
  }
  return parts.join('-');
}

function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function columnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

type Cell = string | number;

function sheetXml(rows: Cell[][], widths: number[], withHeader: boolean): string {
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const body = rows
    .map((row, r) => {
      const style = withHeader && r === 0 ? 1 : 2;
      const cells = row
        .map((value, c) => {
          const ref = `${columnName(c)}${r + 1}`;
          if (typeof value === 'number') {
            return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
          }
          // Inline strings are never evaluated as formulas.
          return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const pane = withHeader
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
}

export async function buildCaAccountsWorkbook(
  accounts: CaAccountCredential[],
  loginUrl: string
): Promise<Buffer> {
  const header = [
    'N°',
    'Daïra (CA)',
    'الدائرة',
    'Identifiant',
    'Mot de passe provisoire',
    'Action',
    'Lien de connexion',
  ];
  const rows: Cell[][] = [
    header,
    ...accounts.map((a, i) => [
      i + 1,
      a.label,
      a.labelAr,
      a.username,
      a.temporaryPassword,
      CA_ACCOUNT_ACTION_LABELS[a.action],
      loginUrl,
    ]),
  ];
  const instructions: Cell[][] = [
    ['Étape', 'Consigne'],
    [1, `Ouvrir ${loginUrl}`],
    [2, "Se connecter avec l'identifiant et le mot de passe provisoire de la feuille « Comptes CA »."],
    [3, 'Choisir un nouveau mot de passe personnel : la plateforme le demande dès la première connexion.'],
    [4, 'Pour le modifier plus tard : menu « Mon compte » en haut à droite, puis « Modifier mon mot de passe ».'],
    [5, 'Document confidentiel : transmettre à chaque daïra uniquement sa propre ligne, puis supprimer ce fichier.'],
  ];

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Comptes CA" sheetId="1" r:id="rId1"/><sheet name="Instructions" sheetId="2" r:id="rId2"/></sheets></workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
  );
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B3A8F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD0D7E2"/></left><right style="thin"><color rgb="FFD0D7E2"/></right><top style="thin"><color rgb="FFD0D7E2"/></top><bottom style="thin"><color rgb="FFD0D7E2"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  );
  zip.file('xl/worksheets/sheet1.xml', sheetXml(rows, [6, 22, 20, 24, 26, 26, 44], true));
  zip.file('xl/worksheets/sheet2.xml', sheetXml(instructions, [8, 110], true));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
