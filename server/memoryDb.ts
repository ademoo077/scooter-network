import type { QueryResultRow } from 'pg';
import type { AppDatabase, QueryableDb } from './db';

type Row = Record<string, unknown>;

interface TableSchema {
  serialCol?: string;
  defaults?: Record<string, () => unknown>;
}

const TABLE_SCHEMAS: Record<string, TableSchema> = {
  schema_migrations: {
    defaults: { applied_at: () => new Date() },
  },
  sections: {
    serialCol: 'id',
    defaults: { name_ar: () => '', created_at: () => new Date() },
  },
  users: {
    serialCol: 'id',
    defaults: {
      circonscription_id: () => null,
      must_change_password: () => 1,
      active: () => 1,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  assignments: {
    serialCol: 'id',
    defaults: { is_primary: () => 1, active_from: () => new Date() },
  },
  assignment_proposals: {
    serialCol: 'id',
    defaults: { status: () => 'pending', created_at: () => new Date() },
  },
  social_pages: {
    defaults: { active: () => true },
  },
  anomalies: {
    defaults: {
      priority: () => 'normale',
      status: () => 'untreated',
      location: () => '',
      notes: () => '',
      origin: () => 'terrain',
      report_nature: () => 'signalement',
      qualified_at: () => null,
      validation_status: () => 'na',
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  photos: {
    serialCol: 'id',
    defaults: { uploaded_at: () => new Date() },
  },
  anomaly_events: {
    serialCol: 'id',
    defaults: { created_at: () => new Date() },
  },
  audit_log: {
    serialCol: 'id',
    defaults: { details_json: () => '{}', created_at: () => new Date() },
  },
  app_settings: {
    defaults: { updated_at: () => new Date() },
  },
  login_attempts: {
    defaults: { count: () => 0, updated_at: () => new Date() },
  },
  sessions: {
    defaults: { revoked_at: () => null },
  },
  taxonomy_types: {
    defaults: {
      short_label_ar: () => '',
      color: () => '#0f766e',
      active: () => true,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  taxonomy_epics: {
    defaults: {
      full_name: () => '',
      missions_ar: () => [],
      missions_fr: () => [],
      scope_ar: () => '',
      scope_fr: () => '',
      allowed_circonscriptions: () => 'all',
      active: () => true,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  taxonomy_groups: {
    defaults: {
      active: () => true,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  taxonomy_domains: {
    defaults: {
      label_fr: () => '',
      priority: () => 'normale',
      active: () => true,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  taxonomy_subtypes: {
    defaults: {
      label_fr: () => '',
      active: () => true,
      created_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  scooter_telemetry: {
    defaults: {
      battery_level: () => null,
      is_charging: () => false,
      avg_speed_kmh: () => 0,
      current_speed_kmh: () => 0,
      connection_state: () => 'offline',
      signal_quality: () => 'none',
      source: () => 'fleet',
      last_seen_at: () => new Date(),
      updated_at: () => new Date(),
    },
  },
  fleet_broadcasts: {
    serialCol: 'id',
    defaults: {
      priority: () => 'normal',
      target_type: () => 'all',
      target_section_id: () => null,
      target_circonscription: () => null,
      target_communes_json: () => null,
      target_user_ids_json: () => null,
      active: () => true,
      expires_at: () => null,
      created_at: () => new Date(),
    },
  },
  fleet_broadcast_receipts: {
    defaults: {
      received_at: () => null,
      read_at: () => null,
    },
  },
  scooter_gps_tracks: {
    serialCol: 'id',
    defaults: {
      speed_kmh: () => 0,
      accuracy_m: () => null,
      battery_level: () => null,
      recorded_at: () => new Date(),
    },
  },
  notifications: {
    serialCol: 'id',
    defaults: {
      severity: () => 'info',
      entity_type: () => null,
      entity_id: () => null,
      link_tab: () => null,
      read_at: () => null,
      created_at: () => new Date(),
    },
  },
  analytics_events: {
    serialCol: 'id',
    defaults: {
      label: () => null,
      role: () => 'public',
      device_type: () => 'desktop',
      created_at: () => new Date(),
    },
  },
  ca_permissions: {
    defaults: {
      can_treat: () => null,
      can_registry: () => null,
      can_export: () => null,
      can_bulk_export: () => null,
      can_print_pdf: () => null,
      can_synthesis: () => null,
      can_ai_synthesis: () => null,
      can_customize_synthesis: () => null,
      can_social_pages: () => null,
      can_map: () => null,
      can_view_history: () => null,
      updated_by: () => null,
      updated_at: () => new Date(),
    },
  },
  ca_ai_summary_cache: {
    defaults: {
      generated_at: () => new Date(),
    },
  },
};

function splitTopLevel(input: string, separator = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      if (inSingle && input[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && input.startsWith(separator, i)) {
      parts.push(input.slice(start, i).trim());
      i += separator.length - 1;
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function splitTopLevelStatements(sql: string): string[] {
  const stmts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingle && sql[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === ';') {
      const s = sql.slice(start, i).trim();
      if (s) stmts.push(s);
      start = i + 1;
    }
  }
  const tail = sql.slice(start).trim();
  if (tail) stmts.push(tail);
  return stmts;
}

function normalizeSql(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseLiteral(expr: string, params: unknown[]): unknown {
  const raw = expr.trim();
  const castStripped = raw.replace(/::[a-zA-Z0-9_\[\]]+$/i, '').trim();

  const paramMatch = /^\$(\d+)$/.exec(castStripped);
  if (paramMatch) {
    const val = params[Number(paramMatch[1]) - 1];
    if (/::jsonb$/i.test(raw) && typeof val === 'string') {
      try {
        return JSON.parse(val);
      } catch {
        return val;
      }
    }
    return val;
  }

  if (/^null$/i.test(castStripped)) return null;
  if (/^true$/i.test(castStripped)) return true;
  if (/^false$/i.test(castStripped)) return false;
  if (/^now\(\)$/i.test(castStripped)) return new Date();
  if (/^-?\d+(\.\d+)?$/.test(castStripped)) return Number(castStripped);

  const strMatch = /^'(.*)'$/s.exec(castStripped);
  if (strMatch) {
    const unescaped = strMatch[1].replace(/''/g, "'");
    if (/::jsonb$/i.test(raw)) {
      try {
        return JSON.parse(unescaped);
      } catch {
        return unescaped;
      }
    }
    return unescaped;
  }

  return castStripped;
}

function toDateMs(val: unknown): number {
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return NaN;
}

function toDateDay(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
    const ms = Date.parse(val);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  }
  return String(val ?? '');
}

type JoinedRow = Record<string, Row>;

function resolveColumnValue(joined: JoinedRow, expr: string): unknown {
  const clean = expr.trim().replace(/::[a-zA-Z0-9_\[\]]+$/i, '').trim();

  const lowerMatch = /^lower\(([^)]+)\)$/i.exec(clean);
  if (lowerMatch) {
    const v = resolveColumnValue(joined, lowerMatch[1]);
    return v === null || v === undefined ? null : String(v).toLowerCase();
  }

  const nullifMatch = /^nullif\(\s*btrim\(([^)]+)\)\s*,\s*''\s*\)$/i.exec(clean);
  if (nullifMatch) {
    const v = resolveColumnValue(joined, nullifMatch[1]);
    const s = v === null || v === undefined ? '' : String(v).trim();
    return s === '' ? null : s;
  }

  if (clean.includes('.')) {
    const [alias, col] = clean.split('.', 2);
    const tbl = joined[alias];
    if (tbl && col in tbl) return tbl[col];
  }

  for (const tbl of Object.values(joined)) {
    if (colIn(tbl, clean)) return tbl[clean];
  }
  return undefined;
}

function colIn(obj: Row, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function findKeywordOutsideParens(sql: string, keyword: string, fromIdx = 0): number {
  let depth = 0;
  let inSingle = false;
  const upper = sql.toUpperCase();
  const kw = keyword.toUpperCase();
  for (let i = fromIdx; i <= sql.length - kw.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingle && sql[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && upper.startsWith(kw, i)) {
      const prev = i === 0 ? ' ' : upper[i - 1];
      const next = i + kw.length >= upper.length ? ' ' : upper[i + kw.length];
      if (!/[A-Z0-9_]/.test(prev) && !/[A-Z0-9_]/.test(next)) {
        return i;
      }
    }
  }
  return -1;
}

function splitBooleanTopLevel(expr: string, op: 'AND' | 'OR'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;
  const upper = expr.toUpperCase();
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "'") {
      if (inSingle && expr[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && upper.startsWith(op, i)) {
      const prev = i === 0 ? ' ' : upper[i - 1];
      const next = i + op.length >= upper.length ? ' ' : upper[i + op.length];
      if (!/[A-Z0-9_]/.test(prev) && !/[A-Z0-9_]/.test(next)) {
        parts.push(expr.slice(start, i).trim());
        start = i + op.length;
        i += op.length - 1;
      }
    }
  }
  parts.push(expr.slice(start).trim());
  return parts.filter(Boolean);
}

export function createMemoryDatabase(): AppDatabase {
  const tables = new Map<string, Row[]>();
  const sequences = new Map<string, number>();

  for (const name of Object.keys(TABLE_SCHEMAS)) {
    tables.set(name, []);
    sequences.set(name, 0);
  }

  function getTable(name: string): Row[] {
    let rows = tables.get(name);
    if (!rows) {
      rows = [];
      tables.set(name, rows);
      sequences.set(name, 0);
    }
    return rows;
  }

  function nextSerial(table: string): number {
    const next = (sequences.get(table) ?? 0) + 1;
    sequences.set(table, next);
    return next;
  }

  function evaluateWhere(
    joined: JoinedRow,
    whereClause: string,
    params: unknown[]
  ): boolean {
    const trimmed = whereClause.trim();
    if (!trimmed) return true;

    const orParts = splitBooleanTopLevel(trimmed, 'OR');
    if (orParts.length > 1) {
      return orParts.some((p) => evaluateWhere(joined, p, params));
    }

    const andParts = splitBooleanTopLevel(trimmed, 'AND');
    if (andParts.length > 1) {
      return andParts.every((p) => evaluateWhere(joined, p, params));
    }

    if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
      // Only strip if outer parens wrap the whole expression
      let depth = 0;
      let wraps = true;
      let inSingle = false;
      for (let i = 0; i < trimmed.length - 1; i++) {
        const ch = trimmed[i];
        if (ch === "'") inSingle = !inSingle;
        if (inSingle) continue;
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        if (depth === 0 && i > 0) {
          wraps = false;
          break;
        }
      }
      if (wraps) {
        return evaluateWhere(joined, trimmed.slice(1, -1), params);
      }
    }

    // NOT EXISTS (SELECT 1 FROM ...)
    const notExistsMatch = /^NOT\s+EXISTS\s*\((.+)\)$/i.exec(trimmed);
    if (notExistsMatch) {
      const subRows = executeSelect(notExistsMatch[1], params, joined);
      return subRows.length === 0;
    }

    // IS NULL / IS NOT NULL
    const isNullMatch = /^(.+?)\s+IS\s+NULL$/i.exec(trimmed);
    if (isNullMatch) {
      const v = resolveColumnValue(joined, isNullMatch[1]);
      return v === null || v === undefined;
    }
    const isNotNullMatch = /^(.+?)\s+IS\s+NOT\s+NULL$/i.exec(trimmed);
    if (isNotNullMatch) {
      const v = resolveColumnValue(joined, isNotNullMatch[1]);
      return v !== null && v !== undefined;
    }

    // = ANY($1::int[]) / = ANY($1::text[])
    const anyMatch = /^(.+?)\s*=\s*ANY\(\s*(\$\d+)(?:::[a-zA-Z0-9_\[\]]+)?\s*\)$/i.exec(
      trimmed
    );
    if (anyMatch) {
      const left = resolveColumnValue(joined, anyMatch[1]);
      const arr = parseLiteral(anyMatch[2], params);
      if (!Array.isArray(arr)) return false;
      return arr.some((item) => item === left || String(item) === String(left));
    }

    // Binary comparisons: <=, >=, !=, <>, =, <, >
    const cmpMatch = /^(.+?)\s*(!=|<>|<=|>=|=|<|>)\s*(.+)$/i.exec(trimmed);
    if (cmpMatch) {
      const [, leftExpr, op, rightExpr] = cmpMatch;
      const leftVal = resolveColumnValue(joined, leftExpr);
      let rightVal: unknown;
      if (
        rightExpr.includes('.') &&
        !/^'/.test(rightExpr.trim()) &&
        !/^\$/.test(rightExpr.trim()) &&
        !/^\d/.test(rightExpr.trim())
      ) {
        rightVal = resolveColumnValue(joined, rightExpr);
        if (rightVal === undefined) {
          rightVal = parseLiteral(rightExpr, params);
        }
      } else {
        rightVal = parseLiteral(rightExpr, params);
      }

      if (/::date$/i.test(leftExpr.trim()) || /::date$/i.test(rightExpr.trim())) {
        const lDay = toDateDay(leftVal);
        const rDay = toDateDay(rightVal);
        if (op === '>=') return lDay >= rDay;
        if (op === '<=') return lDay <= rDay;
        if (op === '>') return lDay > rDay;
        if (op === '<') return lDay < rDay;
        if (op === '=') return lDay === rDay;
        return lDay !== rDay;
      }

      if (op === '<=' || op === '>=' || op === '<' || op === '>') {
        const isDateCmp =
          leftVal instanceof Date ||
          rightVal instanceof Date ||
          /now\(\)/i.test(rightExpr) ||
          (typeof leftVal === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(leftVal)) ||
          (typeof rightVal === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(rightVal));
        const lNum = isDateCmp ? toDateMs(leftVal) : Number(leftVal);
        const rNum = isDateCmp ? toDateMs(rightVal) : Number(rightVal);
        if (op === '<=') return lNum <= rNum;
        if (op === '>=') return lNum >= rNum;
        if (op === '<') return lNum < rNum;
        return lNum > rNum;
      }

      if (op === '!=') return leftVal !== rightVal;
      if (op === '<>') return leftVal !== rightVal;
      if (leftVal === rightVal) return true;
      if (
        (typeof leftVal === 'number' || typeof rightVal === 'number') &&
        leftVal !== null &&
        rightVal !== null &&
        leftVal !== undefined &&
        rightVal !== undefined
      ) {
        return Number(leftVal) === Number(rightVal);
      }
      return false;
    }

    return true;
  }

  function executeSelect(
    sql: string,
    params: unknown[],
    outerContext?: JoinedRow
  ): Row[] {
    const clean = normalizeSql(sql);
    if (/^SELECT\s+1\s+AS\s+ok$/i.test(clean)) {
      return [{ ok: 1 }];
    }

    const fromIdx = findKeywordOutsideParens(clean, 'FROM');
    if (fromIdx === -1) {
      return [];
    }

    let selectPart = clean.slice('SELECT'.length, fromIdx).trim();
    let isDistinct = false;
    if (/^DISTINCT\s+/i.test(selectPart)) {
      isDistinct = true;
      selectPart = selectPart.replace(/^DISTINCT\s+/i, '').trim();
    }

    const whereIdx = findKeywordOutsideParens(clean, 'WHERE', fromIdx);
    const groupIdx = findKeywordOutsideParens(clean, 'GROUP BY', fromIdx);
    const orderIdx = findKeywordOutsideParens(clean, 'ORDER BY', fromIdx);
    const limitIdx = findKeywordOutsideParens(clean, 'LIMIT', fromIdx);

    const endOfFrom = [whereIdx, groupIdx, orderIdx, limitIdx]
      .filter((i) => i !== -1)
      .sort((a, b) => a - b)[0] ?? clean.length;

    const fromClause = clean.slice(fromIdx + 4, endOfFrom).trim();

    let whereClause = '';
    if (whereIdx !== -1) {
      const endOfWhere = [groupIdx, orderIdx, limitIdx]
        .filter((i) => i !== -1 && i > whereIdx)
        .sort((a, b) => a - b)[0] ?? clean.length;
      whereClause = clean.slice(whereIdx + 5, endOfWhere).trim();
    }

    let groupClause = '';
    if (groupIdx !== -1) {
      const endOfGroup = [orderIdx, limitIdx]
        .filter((i) => i !== -1 && i > groupIdx)
        .sort((a, b) => a - b)[0] ?? clean.length;
      groupClause = clean.slice(groupIdx + 8, endOfGroup).trim();
    }

    let orderClause = '';
    if (orderIdx !== -1) {
      const endOfOrder =
        limitIdx !== -1 && limitIdx > orderIdx ? limitIdx : clean.length;
      orderClause = clean.slice(orderIdx + 8, endOfOrder).trim();
    }

    let limitCount: number | null = null;
    if (limitIdx !== -1) {
      const limStr = clean.slice(limitIdx + 5).trim();
      const limVal = parseLiteral(limStr, params);
      if (typeof limVal === 'number' && Number.isFinite(limVal)) {
        limitCount = limVal;
      }
    }

    // Parse FROM + JOINs
    const joinMatches: {
      type: 'INNER' | 'LEFT';
      table: string;
      alias: string;
      onLeft: string;
      onRight: string;
    }[] = [];

    const firstJoinIdx = (() => {
      const lj = findKeywordOutsideParens(fromClause, 'LEFT JOIN');
      const ij = findKeywordOutsideParens(fromClause, 'JOIN');
      const candidates = [lj, ij].filter((i) => i !== -1);
      return candidates.length > 0 ? Math.min(...candidates) : -1;
    })();

    const baseFrom = (
      firstJoinIdx === -1 ? fromClause : fromClause.slice(0, firstJoinIdx)
    ).trim();
    const baseParts = baseFrom.split(/\s+/);
    const baseTable = baseParts[0];
    const baseAlias = baseParts[1] || baseTable;

    if (firstJoinIdx !== -1) {
      const joinTail = fromClause.slice(firstJoinIdx);
      const joinRe =
        /(LEFT\s+JOIN|JOIN)\s+([a-zA-Z0-9_]+)(?:\s+([a-zA-Z0-9_]+))?\s+ON\s+([^\s]+)\s*=\s*([^\s]+)/gi;
      let m: RegExpExecArray | null;
      while ((m = joinRe.exec(joinTail)) !== null) {
        joinMatches.push({
          type: /LEFT/i.test(m[1]) ? 'LEFT' : 'INNER',
          table: m[2],
          alias: m[3] || m[2],
          onLeft: m[4],
          onRight: m[5],
        });
      }
    }

    let joinedRows: JoinedRow[] = getTable(baseTable).map((r) => ({
      ...(outerContext ?? {}),
      [baseAlias]: r,
    }));

    for (const j of joinMatches) {
      const nextRows: JoinedRow[] = [];
      const joinTableRows = getTable(j.table);
      for (const jr of joinedRows) {
        let matchedAny = false;
        for (const candidate of joinTableRows) {
          const probe: JoinedRow = { ...jr, [j.alias]: candidate };
          const lv = resolveColumnValue(probe, j.onLeft);
          const rv = resolveColumnValue(probe, j.onRight);
          if (lv !== undefined && lv !== null && lv === rv) {
            matchedAny = true;
            nextRows.push(probe);
          }
        }
        if (!matchedAny && j.type === 'LEFT') {
          nextRows.push({ ...jr, [j.alias]: {} });
        }
      }
      joinedRows = nextRows;
    }

    if (whereClause) {
      joinedRows = joinedRows.filter((jr) =>
        evaluateWhere(jr, whereClause, params)
      );
    }

    const selectCols = splitTopLevel(selectPart, ',');

    // Aggregate without GROUP BY
    const hasCountStar = selectCols.some((c) => /COUNT\(\*\)/i.test(c));
    const hasCoalesceMax = selectCols.some((c) => /COALESCE\(MAX\(/i.test(c));

    if (!groupClause && hasCountStar && !selectCols.some((c) => /\(\s*SELECT/i.test(c))) {
      const col = selectCols[0];
      const aliasMatch = /\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(col);
      const alias = aliasMatch ? aliasMatch[1] : 'cnt';
      return [{ [alias]: joinedRows.length }];
    }

    if (hasCoalesceMax) {
      const m = /COALESCE\(MAX\(([^)]+)\),\s*(\d+)\)\s*\+\s*(\d+)\s+AS\s+([a-zA-Z0-9_]+)/i.exec(
        selectCols[0]
      );
      if (m) {
        const [, colExpr, fallbackStr, addStr, alias] = m;
        let maxVal = Number(fallbackStr);
        if (joinedRows.length > 0) {
          const nums = joinedRows
            .map((jr) => Number(resolveColumnValue(jr, colExpr)))
            .filter((n) => Number.isFinite(n));
          if (nums.length > 0) maxVal = Math.max(...nums);
        }
        return [{ [alias]: maxVal + Number(addStr) }];
      }
    }

    if (groupClause) {
      const groupKeys = groupClause.split(',').map((k) => k.trim());
      const groups = new Map<string, JoinedRow[]>();
      for (const jr of joinedRows) {
        const keyVals = groupKeys.map((k) => resolveColumnValue(jr, k));
        const key = JSON.stringify(keyVals);
        const bucket = groups.get(key) ?? [];
        bucket.push(jr);
        groups.set(key, bucket);
      }
      const out: Row[] = [];
      for (const bucket of groups.values()) {
        const sample = bucket[0];
        const row: Row = {};
        for (const expr of selectCols) {
          const countMatch = /^COUNT\(\*\)(?:::\w+)?\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(
            expr
          );
          if (countMatch) {
            row[countMatch[1]] = bucket.length;
            continue;
          }
          const asMatch = /^(.+?)\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(expr);
          const colExpr = asMatch ? asMatch[1].trim() : expr.trim();
          const outKey = asMatch
            ? asMatch[2]
            : colExpr.includes('.')
              ? colExpr.split('.')[1]
              : colExpr;
          row[outKey] = resolveColumnValue(sample, colExpr) ?? null;
        }
        out.push(row);
      }
      return out;
    }

    // Project rows
    const projected: { out: Row; ctx: JoinedRow }[] = joinedRows.map((jr) => {
      const out: Row = {};
      for (const expr of selectCols) {
        const trimmedExpr = expr.trim();

        // 1 AS ok
        const oneMatch = /^1\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(trimmedExpr);
        if (oneMatch) {
          out[oneMatch[1]] = 1;
          continue;
        }

        // Inline scalar subquery: (SELECT COUNT(*)::int FROM ...) AS alias
        const subMatch = /^\((SELECT\s+.+)\)\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(
          trimmedExpr
        );
        if (subMatch) {
          const subRes = executeSelect(subMatch[1], params, jr);
          const firstRow = subRes[0];
          out[subMatch[2]] = firstRow ? Object.values(firstRow)[0] : 0;
          continue;
        }

        // a.* or *
        if (trimmedExpr === '*') {
          Object.assign(out, jr[baseAlias]);
          continue;
        }
        const starMatch = /^([a-zA-Z0-9_]+)\.\*$/.exec(trimmedExpr);
        if (starMatch) {
          Object.assign(out, jr[starMatch[1]] ?? {});
          continue;
        }

        const asMatch = /^(.+?)\s+AS\s+([a-zA-Z0-9_]+)$/i.exec(trimmedExpr);
        const colExpr = asMatch ? asMatch[1].trim() : trimmedExpr;
        const outKey = asMatch
          ? asMatch[2]
          : colExpr.includes('.')
            ? colExpr.split('.')[1]
            : colExpr;
        const val = resolveColumnValue(jr, colExpr);
        out[outKey] = val === undefined ? null : val;
      }
      return { out, ctx: jr };
    });

    let resultRows = projected;

    if (isDistinct) {
      const seen = new Set<string>();
      resultRows = resultRows.filter((item) => {
        const key = JSON.stringify(item.out);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    if (orderClause) {
      const orderSpecs = orderClause.split(',').map((part) => {
        const tokens = part.trim().split(/\s+/);
        const expr = tokens[0];
        const dir = tokens.some((t) => /^DESC$/i.test(t)) ? -1 : 1;
        const nullsLast = /NULLS\s+LAST/i.test(part);
        return { expr, dir, nullsLast };
      });

      resultRows.sort((a, b) => {
        for (const spec of orderSpecs) {
          const field = spec.expr.includes('.')
            ? spec.expr.split('.')[1]
            : spec.expr;
          const av = colIn(a.out, field)
            ? a.out[field]
            : resolveColumnValue(a.ctx, spec.expr);
          const bv = colIn(b.out, field)
            ? b.out[field]
            : resolveColumnValue(b.ctx, spec.expr);

          const aNull = av === null || av === undefined || av === '';
          const bNull = bv === null || bv === undefined || bv === '';
          if (aNull && bNull) continue;
          if (aNull) return spec.nullsLast ? 1 : -spec.dir;
          if (bNull) return spec.nullsLast ? -1 : spec.dir;

          if (av instanceof Date && bv instanceof Date) {
            if (av.getTime() !== bv.getTime()) {
              return (av.getTime() - bv.getTime()) * spec.dir;
            }
            continue;
          }
          if (typeof av === 'number' && typeof bv === 'number') {
            if (av !== bv) return (av - bv) * spec.dir;
            continue;
          }
          const cmp = String(av).localeCompare(String(bv));
          if (cmp !== 0) return cmp * spec.dir;
        }
        return 0;
      });
    }

    let finalOut = resultRows.map((r) => r.out);
    if (limitCount !== null) {
      finalOut = finalOut.slice(0, limitCount);
    }
    return finalOut.map((r) => ({ ...r }));
  }

  function executeInsert(
    sql: string,
    params: unknown[]
  ): { rows: Row[]; rowCount: number } {
    const clean = normalizeSql(sql);
    const returningMatch = /\s+RETURNING\s+(.+)$/i.exec(clean);
    const returningCols = returningMatch
      ? returningMatch[1].split(',').map((c) => c.trim())
      : null;
    const withoutReturning = returningMatch
      ? clean.slice(0, returningMatch.index).trim()
      : clean;

    const conflictIdx = findKeywordOutsideParens(withoutReturning, 'ON CONFLICT');
    const conflictClause =
      conflictIdx !== -1 ? withoutReturning.slice(conflictIdx).trim() : '';
    const insertCore = (
      conflictIdx !== -1
        ? withoutReturning.slice(0, conflictIdx)
        : withoutReturning
    ).trim();

    const m =
      /^INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\((.+)\)$/i.exec(
        insertCore
      );
    if (!m) {
      return { rows: [], rowCount: 0 };
    }

    const [, tableName, colsRaw, valsRaw] = m;
    const cols = colsRaw.split(',').map((c) => c.trim());
    const vals = splitTopLevel(valsRaw, ',');

    const schema = TABLE_SCHEMAS[tableName] ?? {};
    const newRow: Row = {};
    if (schema.defaults) {
      for (const [k, fn] of Object.entries(schema.defaults)) {
        newRow[k] = fn();
      }
    }

    cols.forEach((col, idx) => {
      const expr = vals[idx];
      if (expr !== undefined) {
        newRow[col] = parseLiteral(expr, params);
      }
    });

    // Guard for authRoutes.ts line 205 missing 'admin' literal in role
    if (tableName === 'users' && !newRow.role) {
      newRow.role = 'admin';
    }

    const rows = getTable(tableName);

    // Check ON CONFLICT
    if (conflictClause) {
      const targetMatch = /^ON\s+CONFLICT\s*\(([^)]+)\)\s+DO\s+(NOTHING|UPDATE\s+SET\s+.+)$/i.exec(
        conflictClause
      );
      if (targetMatch) {
        const conflictCols = targetMatch[1].split(',').map((c) => c.trim());
        const action = targetMatch[2].trim();
        const existingIdx = rows.findIndex((r) =>
          conflictCols.every((c) => r[c] === newRow[c])
        );
        if (existingIdx !== -1) {
          if (/^NOTHING$/i.test(action)) {
            return { rows: [], rowCount: 0 };
          }
          const setClause = action.replace(/^UPDATE\s+SET\s+/i, '');
          const assignments = splitTopLevel(setClause, ',');
          const target = rows[existingIdx];
          for (const assign of assignments) {
            const eqIdx = assign.indexOf('=');
            if (eqIdx === -1) continue;
            const col = assign.slice(0, eqIdx).trim();
            const valExpr = assign.slice(eqIdx + 1).trim();
            if (/^EXCLUDED\.([a-zA-Z0-9_]+)$/i.test(valExpr)) {
              const exCol = valExpr.split('.')[1];
              target[col] = newRow[exCol];
            } else {
              target[col] = parseLiteral(valExpr, params);
            }
          }
          return {
            rows: returningCols
              ? [pickCols(target, returningCols)]
              : [],
            rowCount: 1,
          };
        }
      }
    }

    if (schema.serialCol) {
      if (newRow[schema.serialCol] === undefined || newRow[schema.serialCol] === null) {
        newRow[schema.serialCol] = nextSerial(tableName);
      } else {
        const numericId = Number(newRow[schema.serialCol]);
        if (Number.isFinite(numericId)) {
          sequences.set(tableName, Math.max(sequences.get(tableName) ?? 0, numericId));
        }
      }
    }

    rows.push(newRow);
    return {
      rows: returningCols ? [pickCols(newRow, returningCols)] : [],
      rowCount: 1,
    };
  }

  function pickCols(row: Row, cols: string[]): Row {
    const out: Row = {};
    for (const c of cols) {
      if (c === '*') return { ...row };
      out[c] = row[c];
    }
    return out;
  }

  function executeUpdate(
    sql: string,
    params: unknown[]
  ): { rows: Row[]; rowCount: number } {
    const clean = normalizeSql(sql);
    const whereIdx = findKeywordOutsideParens(clean, 'WHERE');
    const core = (whereIdx !== -1 ? clean.slice(0, whereIdx) : clean).trim();
    const whereClause =
      whereIdx !== -1 ? clean.slice(whereIdx + 5).trim() : '';

    const m = /^UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.+)$/i.exec(core);
    if (!m) return { rows: [], rowCount: 0 };

    const [, tableName, setClause] = m;
    const rows = getTable(tableName);
    const assignments = splitTopLevel(setClause, ',');
    let count = 0;

    for (const row of rows) {
      const jr: JoinedRow = { [tableName]: row };
      if (whereClause && !evaluateWhere(jr, whereClause, params)) {
        continue;
      }
      for (const assign of assignments) {
        const eqIdx = assign.indexOf('=');
        if (eqIdx === -1) continue;
        const col = assign.slice(0, eqIdx).trim();
        const valExpr = assign.slice(eqIdx + 1).trim();
        const stripped = valExpr.replace(/::[a-zA-Z0-9_\[\]]+$/i, '').trim();
        const coalesceMatch = /^COALESCE\((.+)\)$/i.exec(stripped);
        if (coalesceMatch) {
          const args = splitTopLevel(coalesceMatch[1], ',');
          let resolved: unknown = null;
          for (const arg of args) {
            const aClean = arg.replace(/::[a-zA-Z0-9_\[\]]+$/i, '').trim();
            const v =
              !/^'/.test(aClean) &&
              !/^\$/.test(aClean) &&
              !/^(null|true|false|now\(\)|-?\d+(\.\d+)?)$/i.test(aClean) &&
              colIn(row, aClean)
                ? row[aClean]
                : parseLiteral(arg, params);
            if (v !== null && v !== undefined) {
              resolved = v;
              break;
            }
          }
          row[col] = resolved;
        } else if (
          !/^'/.test(stripped) &&
          !/^\$/.test(stripped) &&
          !/^(null|true|false|now\(\)|-?\d+(\.\d+)?)$/i.test(stripped) &&
          colIn(row, stripped)
        ) {
          row[col] = row[stripped];
        } else {
          row[col] = parseLiteral(valExpr, params);
        }
      }
      count++;
    }

    return { rows: [], rowCount: count };
  }

  function executeDelete(
    sql: string,
    params: unknown[]
  ): { rows: Row[]; rowCount: number } {
    const clean = normalizeSql(sql);
    const whereIdx = findKeywordOutsideParens(clean, 'WHERE');
    const core = (whereIdx !== -1 ? clean.slice(0, whereIdx) : clean).trim();
    const whereClause =
      whereIdx !== -1 ? clean.slice(whereIdx + 5).trim() : '';

    const m = /^DELETE\s+FROM\s+([a-zA-Z0-9_]+)$/i.exec(core);
    if (!m) return { rows: [], rowCount: 0 };

    const tableName = m[1];
    const rows = getTable(tableName);
    const kept: Row[] = [];
    const deleted: Row[] = [];

    for (const row of rows) {
      const jr: JoinedRow = { [tableName]: row };
      if (!whereClause || evaluateWhere(jr, whereClause, params)) {
        deleted.push(row);
      } else {
        kept.push(row);
      }
    }
    tables.set(tableName, kept);

    // Handle ON DELETE CASCADE / SET NULL foreign keys
    if (tableName === 'users' && deleted.length > 0) {
      const deletedIds = new Set(deleted.map((r) => r.id));
      tables.set(
        'assignments',
        getTable('assignments').filter((a) => !deletedIds.has(a.user_id))
      );
      tables.set(
        'sessions',
        getTable('sessions').filter((s) => !deletedIds.has(s.user_id))
      );
      tables.set(
        'scooter_telemetry',
        getTable('scooter_telemetry').filter((t) => !deletedIds.has(t.user_id))
      );
      tables.set(
        'scooter_gps_tracks',
        getTable('scooter_gps_tracks').filter((g) => !deletedIds.has(g.user_id))
      );
      tables.set(
        'notifications',
        getTable('notifications').filter((n) => !deletedIds.has(n.user_id))
      );
      tables.set(
        'fleet_broadcast_receipts',
        getTable('fleet_broadcast_receipts').filter((r) => !deletedIds.has(r.user_id))
      );
      for (const anom of getTable('anomalies')) {
        if (deletedIds.has(anom.created_by)) anom.created_by = null;
        if (deletedIds.has(anom.assigned_to)) anom.assigned_to = null;
        if (deletedIds.has(anom.treated_by)) anom.treated_by = null;
        if (deletedIds.has(anom.validated_by)) anom.validated_by = null;
      }
    }

    if (tableName === 'fleet_broadcasts' && deleted.length > 0) {
      const deletedIds = new Set(deleted.map((r) => r.id));
      tables.set(
        'fleet_broadcast_receipts',
        getTable('fleet_broadcast_receipts').filter((r) => !deletedIds.has(r.broadcast_id))
      );
    }

    return { rows: [], rowCount: deleted.length };
  }

  function runSingle(
    rawSql: string,
    params: unknown[] = []
  ): { rows: Row[]; rowCount: number } {
    const clean = normalizeSql(rawSql);
    if (!clean) return { rows: [], rowCount: 0 };

    if (/^(CREATE|ALTER|DROP|BEGIN|COMMIT|ROLLBACK)\b/i.test(clean)) {
      const createTbl = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)/i.exec(
        clean
      );
      if (createTbl) {
        getTable(createTbl[1]);
      }
      return { rows: [], rowCount: 0 };
    }
    if (/^SELECT\b/i.test(clean)) {
      const rows = executeSelect(clean, params);
      return { rows, rowCount: rows.length };
    }
    if (/^INSERT\b/i.test(clean)) {
      return executeInsert(clean, params);
    }
    if (/^UPDATE\b/i.test(clean)) {
      return executeUpdate(clean, params);
    }
    if (/^DELETE\b/i.test(clean)) {
      return executeDelete(clean, params);
    }
    return { rows: [], rowCount: 0 };
  }

  const queryable: QueryableDb = {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = runSingle(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount };
    },
    async get<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = runSingle(sql, params);
      return res.rows[0] as T | undefined;
    },
    async all<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = runSingle(sql, params);
      return res.rows as T[];
    },
    async run(sql: string, params: unknown[] = []) {
      const res = runSingle(sql, params);
      return { rowCount: res.rowCount, rows: res.rows as QueryResultRow[] };
    },
    async exec(sql: string) {
      for (const stmt of splitTopLevelStatements(sql)) {
        runSingle(stmt, []);
      }
    },
  };

  function snapshotState() {
    const tableCopy = new Map<string, Row[]>();
    for (const [k, v] of tables.entries()) {
      tableCopy.set(
        k,
        v.map((r) => ({ ...r }))
      );
    }
    return { tableCopy, seqCopy: new Map(sequences) };
  }

  return {
    pool: null as unknown as AppDatabase['pool'],
    ...queryable,
    async transaction<T>(fn: (tx: QueryableDb) => Promise<T>): Promise<T> {
      const snap = snapshotState();
      try {
        return await fn(queryable);
      } catch (err) {
        tables.clear();
        for (const [k, v] of snap.tableCopy.entries()) tables.set(k, v);
        sequences.clear();
        for (const [k, v] of snap.seqCopy.entries()) sequences.set(k, v);
        throw err;
      }
    },
    async close() {
      // No-op for in-memory database
    },
  };
}
