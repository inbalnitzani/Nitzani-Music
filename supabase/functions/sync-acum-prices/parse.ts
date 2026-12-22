// Reads ACUM's sync tariff tables and compares them with price_table.
// No imports, so it can be tested on its own.

export const ACUM_URL =
  'https://apps.acum.org.il/licenses/general/register-payment?action=info&sourceTypeCode=T08';

export const TABLES: { license: string; heading: string }[] = [
  { license: 'עלילתי', heading: 'לסינכרוניזציה בהפקה עלילתית' },
  { license: 'דוקומנטרי', heading: 'לסינכרוניזציה בהפקה דוקומנטרית' },
];
// Rows on ACUM's page without a territory cell cover both
const DEFAULT_TERRITORY = 'ישראל + עולם';
// A price moving more than this, or many rows vanishing, is held for an admin
const MAX_CHANGE = 0.5;
const MAX_REMOVED = 4;
const MIN_ROWS_PER_TABLE = 10;

export type Prices = { level_1: number; level_2: number; level_3: number; level_4: number; extra_minute: number };
export type Row = Prices & { license_type: string; media_type: string; territory: string };
export type DbRow = Row & { id: number };
export type Change =
  | { kind: 'added'; row: Row }
  | { kind: 'removed'; row: Row }
  | { kind: 'updated'; row: Row; before: Prices };

const PRICE_KEYS = ['level_1', 'level_2', 'level_3', 'level_4', 'extra_minute'] as const;

const decode = (s: string) =>
  s.replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();

// Matching ignores spacing, so "ישראל+ עולם" and "ישראל + עולם" are the same
const norm = (s: string) => s.replace(/\s+/g, ' ').replace(/\s*\+\s*/g, '+').trim();
const key = (license: string, media: string, territory: string) =>
  `${license}|${norm(media)}|${norm(territory)}`;

// "1,000" → 1000. ACUM sometimes types a dot as the thousands mark ("8.280").
function toPrice(cell: string): number | null {
  const s = cell.replace(/\s/g, '');
  if (!/^\d{1,3}([.,]\d{3})*$/.test(s)) return null;
  return Number(s.replace(/[.,]/g, ''));
}

export function parseAcum(html: string): { rows: Row[]; warnings: string[]; skipped: Set<string> } {
  const rows: Row[] = [];
  const warnings: string[] = [];
  // license|media of rows we could not use, so they are not taken as removed
  const skipped = new Set<string>();
  for (const { license, heading } of TABLES) {
    const at = html.indexOf(heading);
    if (at < 0) throw new Error(`Table not found on ACUM's page: ${heading}`);
    const table = html.slice(at).match(/<table[\s\S]*?<\/table>/);
    if (!table) throw new Error(`No table after: ${heading}`);
    let count = 0;
    for (const tr of table[0].match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
      const cells = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(m => decode(m[1]));
      if (cells.length < 6 || cells[0] === 'מדיה') continue;
      const nums = cells.slice(-5).map(toPrice);
      const labels = cells.slice(0, cells.length - 5);
      if (nums.some(n => n === null) || labels.length > 2 || !labels[0]) {
        warnings.push(`Skipped a row we could not read: ${cells.join(' | ')}`);
        skipped.add(`${license}|${norm(cells[0])}`);
        continue;
      }
      const [l1, l2, l3, l4, extra] = nums as number[];
      if (!(l1 > 0 && l1 <= l2 && l2 <= l3 && l3 <= l4 && extra > 0)) {
        warnings.push(`Skipped a row whose prices look wrong: ${cells.join(' | ')}`);
        skipped.add(`${license}|${norm(cells[0])}`);
        continue;
      }
      rows.push({
        license_type: license,
        media_type: labels[0],
        territory: labels[1] || DEFAULT_TERRITORY,
        level_1: l1, level_2: l2, level_3: l3, level_4: l4, extra_minute: extra,
      });
      count++;
    }
    if (count < MIN_ROWS_PER_TABLE) throw new Error(`Only ${count} rows read for ${license}; the page layout may have changed`);
  }
  return { rows, warnings, skipped };
}

export function diff(current: DbRow[], fresh: Row[], skippedKeys: Set<string>) {
  const byKey = new Map(current.map(r => [key(r.license_type, r.media_type, r.territory), r]));
  // A row ACUM lists without a territory keeps the territory we already had for it
  const byMedia = new Map<string, DbRow[]>();
  for (const r of current) {
    const k = `${r.license_type}|${norm(r.media_type)}`;
    byMedia.set(k, [...(byMedia.get(k) ?? []), r]);
  }
  const changes: Change[] = [];
  const updates: { id: number; row: Row }[] = [];
  const seen = new Set<number>();
  const suspicious: string[] = [];
  for (const f of fresh) {
    let match = byKey.get(key(f.license_type, f.media_type, f.territory));
    if (!match && f.territory === DEFAULT_TERRITORY) {
      const same = byMedia.get(`${f.license_type}|${norm(f.media_type)}`) ?? [];
      if (same.length === 1) match = same[0];
    }
    if (!match) { changes.push({ kind: 'added', row: f }); continue; }
    seen.add(match.id);
    // Keep our own spelling of names, so the site's translations still apply
    const row = { ...f, media_type: match.media_type, territory: match.territory };
    if (PRICE_KEYS.some(k => match![k] !== f[k])) {
      const before = Object.fromEntries(PRICE_KEYS.map(k => [k, match![k]])) as Prices;
      changes.push({ kind: 'updated', row, before });
      updates.push({ id: match.id, row });
      for (const k of PRICE_KEYS) {
        if (Math.abs(f[k] - match[k]) / match[k] > MAX_CHANGE) {
          suspicious.push(`${f.license_type} · ${match.media_type} · ${match.territory}: ${match[k]} → ${f[k]}`);
          break;
        }
      }
    }
  }
  const removed = current.filter(r => !seen.has(r.id) &&
    !skippedKeys.has(`${r.license_type}|${norm(r.media_type)}`));
  for (const r of removed) changes.push({ kind: 'removed', row: r });
  if (removed.length > MAX_REMOVED) suspicious.push(`${removed.length} categories would be removed`);
  return { changes, updates, removed, suspicious };
}
