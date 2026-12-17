import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableColumns, getTableName, type SQL } from "drizzle-orm";
import { Pool } from "pg";

type Row = Record<string, unknown>;

type MockState = {
  tables: Record<string, Row[]>;
  seqs: Record<string, number>;
  pgDead: boolean;
};

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __aiStudioMockState?: MockState;
};

const dialect = new PgDialect();

function createDefaultStoreSettings(): Row {
  return {
    id: 1,
    isOpen: true,
    openTime: "11:00 ص",
    closeTime: "04:00 ص",
    autoScheduleEnabled: false,
    scheduleCountry: "EG",
    scheduleCity: "Africa/Cairo",
    scheduleTimezone: "Africa/Cairo",
    customerNote: "",
    deliveryFee: 20,
    transferNumber: "0123456789",
    supportNumber: "0123456789",
    profitResetAt: null,
    adminPinHash: null,
    relaySender: "",
    relayRecipient: "",
    relayCountryCode: "20",
    relaySecretHash: null,
    updatedAt: new Date(),
  };
}

function getMockState(): MockState {
  if (!globalForDb.__aiStudioMockState) {
    globalForDb.__aiStudioMockState = {
      tables: {
        store_settings: [createDefaultStoreSettings()],
        orders: [],
        daily_deals: [],
        relay_queue: [],
        relay_events: [],
      },
      seqs: {
        store_settings: 1,
        orders: 0,
        daily_deals: 0,
        relay_queue: 0,
        relay_events: 0,
      },
      pgDead: !process.env.DATABASE_URL,
    };
  }
  return globalForDb.__aiStudioMockState;
}

function colMapForTable(table: unknown): Map<string, string> {
  const cols = getTableColumns(table as Parameters<typeof getTableColumns>[0]);
  const map = new Map<string, string>();
  for (const [prop, col] of Object.entries(cols)) {
    map.set(col.name, prop);
  }
  return map;
}

function colDefsForTable(table: unknown) {
  return getTableColumns(table as Parameters<typeof getTableColumns>[0]);
}

function toComparable(val: unknown): number | string | boolean | null {
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" || typeof val === "string" || typeof val === "boolean") return val;
  if (val === null || val === undefined) return null;
  return String(val);
}

function evaluateWhereSql(
  sqlStr: string,
  params: unknown[],
  row: Row,
  colMap: Map<string, string>
): boolean {
  let pos = 0;
  const s = sqlStr.trim();

  function skipWs() {
    while (pos < s.length && /\s/.test(s[pos])) pos++;
  }

  function peekWord(): string {
    skipWs();
    const m = s.slice(pos).match(/^(and|or)\b/i);
    return m ? m[1].toLowerCase() : "";
  }

  function parseOr(): boolean {
    let val = parseAnd();
    while (peekWord() === "or") {
      skipWs();
      pos += 2;
      const rhs = parseAnd();
      val = val || rhs;
    }
    return val;
  }

  function parseAnd(): boolean {
    let val = parseAtom();
    while (peekWord() === "and") {
      skipWs();
      pos += 3;
      const rhs = parseAtom();
      val = val && rhs;
    }
    return val;
  }

  function parseAtom(): boolean {
    skipWs();
    if (s[pos] === "(") {
      pos++;
      const val = parseOr();
      skipWs();
      if (s[pos] === ")") pos++;
      return val;
    }

    // Handle right(regexp_replace("orders"."customer_phone", ...), 9) = $n
    const phoneMatch = s
      .slice(pos)
      .match(/^right\s*\(\s*regexp_replace\s*\(\s*(?:"[^"]+"\.)?"([^"]+)"[^)]*\)\s*,\s*9\s*\)\s*=\s*\$(\d+)/i);
    if (phoneMatch) {
      pos += phoneMatch[0].length;
      const colName = phoneMatch[1];
      const paramIdx = Number(phoneMatch[2]) - 1;
      const prop = colMap.get(colName) || colName;
      const digits = String(row[prop] ?? "").replace(/\D/g, "");
      return digits.slice(-9) === String(params[paramIdx] ?? "");
    }

    // Handle "table"."col" in ($1, $2, ...)
    const inMatch = s
      .slice(pos)
      .match(/^(?:"[^"]+"\.)?"([^"]+)"\s+in\s*\(([^)]*)\)/i);
    if (inMatch) {
      pos += inMatch[0].length;
      const colName = inMatch[1];
      const prop = colMap.get(colName) || colName;
      const rowVal = toComparable(row[prop]);
      const pRefs = [...inMatch[2].matchAll(/\$(\d+)/g)].map((m) =>
        toComparable(params[Number(m[1]) - 1])
      );
      return pRefs.includes(rowVal);
    }

    // Handle "table"."col" OP $n
    const cmpMatch = s
      .slice(pos)
      .match(/^(?:"[^"]+"\.)?"([^"]+)"\s*(=|<>|!=|<=|>=|<|>)\s*\$(\d+)/i);
    if (cmpMatch) {
      pos += cmpMatch[0].length;
      const colName = cmpMatch[1];
      const op = cmpMatch[2];
      const paramIdx = Number(cmpMatch[3]) - 1;
      const prop = colMap.get(colName) || colName;
      const lhs = toComparable(row[prop]);
      const rhs = toComparable(params[paramIdx]);
      if (lhs === null || rhs === null) {
        if (op === "=") return lhs === rhs;
        if (op === "<>" || op === "!=") return lhs !== rhs;
        return false;
      }
      switch (op) {
        case "=":
          return lhs === rhs;
        case "<>":
        case "!=":
          return lhs !== rhs;
        case "<=":
          return lhs <= rhs;
        case ">=":
          return lhs >= rhs;
        case "<":
          return lhs < rhs;
        case ">":
          return lhs > rhs;
        default:
          return false;
      }
    }

    // Fallback: consume until next logical boundary
    const rest = s.slice(pos).search(/\b(and|or)\b|\)/i);
    pos = rest === -1 ? s.length : pos + rest;
    return true;
  }

  return parseOr();
}

function projectRow(row: Row, fields: Record<string, unknown> | undefined, colMap: Map<string, string>): Row {
  if (!fields) return { ...row };
  const out: Row = {};
  for (const [alias, sel] of Object.entries(fields)) {
    if (sel && typeof sel === "object" && "name" in sel) {
      const colName = String((sel as { name: string }).name);
      const prop = colMap.get(colName) || colName;
      out[alias] = row[prop];
    } else if (sel) {
      const q = dialect.sqlToQuery(sel as SQL);
      const notNullMatch = q.sql.match(/(?:"[^"]+"\.)?"([^"]+)"\s+is\s+not\s+null/i);
      if (notNullMatch) {
        const prop = colMap.get(notNullMatch[1]) || notNullMatch[1];
        out[alias] = row[prop] !== null && row[prop] !== undefined;
      } else {
        out[alias] = null;
      }
    }
  }
  return out;
}

function buildRowWithDefaults(table: unknown, values: Row, state: MockState): Row {
  const tableName = getTableName(table as Parameters<typeof getTableName>[0]);
  const cols = colDefsForTable(table);
  const row: Row = {};
  const now = new Date();

  for (const [prop, col] of Object.entries(cols)) {
    if (values[prop] !== undefined) {
      row[prop] = values[prop];
    } else if (prop === "id") {
      state.seqs[tableName] = (state.seqs[tableName] ?? 0) + 1;
      row[prop] = state.seqs[tableName];
    } else if (col.default !== undefined) {
      row[prop] = col.default;
    } else if (col.defaultFn) {
      row[prop] = col.defaultFn();
    } else if (col.dataType === "date" && col.hasDefault) {
      row[prop] = now;
    } else {
      row[prop] = null;
    }
  }

  if (typeof row.id === "number" && row.id > (state.seqs[tableName] ?? 0)) {
    state.seqs[tableName] = row.id;
  }
  return row;
}

function createMockDb() {
  const mock = {
    select(fields?: Record<string, unknown>) {
      let fromTable: unknown;
      let whereExpr: SQL | undefined;
      let orderExprs: SQL[] = [];
      let limitVal: number | undefined;

      const execSelect = async (): Promise<Row[]> => {
        const state = getMockState();
        const tableName = getTableName(fromTable as Parameters<typeof getTableName>[0]);
        const colMap = colMapForTable(fromTable);
        let rows = [...(state.tables[tableName] || [])];

        if (whereExpr) {
          const q = dialect.sqlToQuery(whereExpr);
          rows = rows.filter((r) => evaluateWhereSql(q.sql, q.params, r, colMap));
        }

        if (orderExprs.length) {
          const orders = orderExprs.map((o) => {
            const q = dialect.sqlToQuery(o);
            const m = q.sql.match(/(?:"[^"]+"\.)?"([^"]+)"(?:\s+(asc|desc))?/i);
            const prop = m ? colMap.get(m[1]) || m[1] : "id";
            const desc = m?.[2]?.toLowerCase() === "desc";
            return { prop, desc };
          });
          rows.sort((a, b) => {
            for (const { prop, desc } of orders) {
              const av = toComparable(a[prop]);
              const bv = toComparable(b[prop]);
              if (av === bv) continue;
              if (av === null) return 1;
              if (bv === null) return -1;
              const cmp = av < bv ? -1 : 1;
              return desc ? -cmp : cmp;
            }
            return 0;
          });
        }

        if (limitVal !== undefined) {
          rows = rows.slice(0, limitVal);
        }

        return rows.map((r) => projectRow(r, fields, colMap));
      };

      const builder = {
        from(table: unknown) {
          fromTable = table;
          return builder;
        },
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        orderBy(...exprs: SQL[]) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitVal = n;
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execSelect().then(onfulfilled, onrejected);
        },
      };
      return builder;
    },

    insert(table: unknown) {
      let vals: Row | Row[] = [];
      let ignoreConflict = false;
      let retFields: Record<string, unknown> | undefined;
      let doReturn = false;

      const execInsert = async (): Promise<Row[]> => {
        const state = getMockState();
        const tableName = getTableName(table as Parameters<typeof getTableName>[0]);
        const colMap = colMapForTable(table);
        const list = Array.isArray(vals) ? vals : [vals];
        const tbl = (state.tables[tableName] ||= []);
        const inserted: Row[] = [];

        for (const item of list) {
          const row = buildRowWithDefaults(table, item, state);
          const dup = tbl.some(
            (existing) =>
              (row.id !== null && existing.id === row.id) ||
              (tableName === "orders" && row.orderCode && existing.orderCode === row.orderCode) ||
              (tableName === "relay_queue" && row.orderId && existing.orderId === row.orderId)
          );
          if (dup) {
            if (ignoreConflict) continue;
            throw new Error(`Duplicate key in ${tableName}`);
          }
          tbl.push(row);
          inserted.push(row);
        }

        return doReturn ? inserted.map((r) => projectRow(r, retFields, colMap)) : [];
      };

      const builder = {
        values(v: Row | Row[]) {
          vals = v;
          return builder;
        },
        onConflictDoNothing() {
          ignoreConflict = true;
          return builder;
        },
        returning(fields?: Record<string, unknown>) {
          doReturn = true;
          retFields = fields;
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execInsert().then(onfulfilled, onrejected);
        },
      };
      return builder;
    },

    update(table: unknown) {
      let patch: Row = {};
      let whereExpr: SQL | undefined;
      let retFields: Record<string, unknown> | undefined;
      let doReturn = false;

      const execUpdate = async (): Promise<Row[]> => {
        const state = getMockState();
        const tableName = getTableName(table as Parameters<typeof getTableName>[0]);
        const colMap = colMapForTable(table);
        const tbl = state.tables[tableName] || [];
        const q = whereExpr ? dialect.sqlToQuery(whereExpr) : null;
        const updated: Row[] = [];

        for (const row of tbl) {
          if (!q || evaluateWhereSql(q.sql, q.params, row, colMap)) {
            for (const [k, v] of Object.entries(patch)) {
              if (v !== undefined) row[k] = v;
            }
            updated.push(row);
          }
        }

        return doReturn ? updated.map((r) => projectRow(r, retFields, colMap)) : [];
      };

      const builder = {
        set(p: Row) {
          patch = p;
          return builder;
        },
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        returning(fields?: Record<string, unknown>) {
          doReturn = true;
          retFields = fields;
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execUpdate().then(onfulfilled, onrejected);
        },
      };
      return builder;
    },

    delete(table: unknown) {
      let whereExpr: SQL | undefined;

      const execDelete = async (): Promise<Row[]> => {
        const state = getMockState();
        const tableName = getTableName(table as Parameters<typeof getTableName>[0]);
        const colMap = colMapForTable(table);
        const tbl = state.tables[tableName] || [];
        if (!whereExpr) {
          state.tables[tableName] = [];
          return [];
        }
        const q = dialect.sqlToQuery(whereExpr);
        state.tables[tableName] = tbl.filter((r) => !evaluateWhereSql(q.sql, q.params, r, colMap));
        return [];
      };

      const builder = {
        where(expr: SQL) {
          whereExpr = expr;
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return execDelete().then(onfulfilled, onrejected);
        },
      };
      return builder;
    },

    async execute(stmt: SQL) {
      const state = getMockState();
      const q = dialect.sqlToQuery(stmt);
      const raw = q.sql.trim().toLowerCase();

      if (raw === "select 1") {
        return { rows: [{ "?column?": 1 }], rowCount: 1 };
      }
      if (raw.includes("nextval") && raw.includes("orders")) {
        state.seqs.orders = (state.seqs.orders ?? 0) + 1;
        return { rows: [{ n: String(state.seqs.orders) }], rowCount: 1 };
      }
      if (raw.startsWith("update orders set is_deleted_from_archive = true")) {
        const ids = new Set(q.params.map(Number));
        let count = 0;
        for (const o of state.tables.orders) {
          if (o.isArchived === true && ids.has(Number(o.id))) {
            o.isDeletedFromArchive = true;
            o.updatedAt = new Date();
            count++;
          }
        }
        return { rows: [], rowCount: count };
      }
      if (raw.startsWith("delete from relay_events")) {
        const events = state.tables.relay_events;
        if (events.length > 200) {
          events.sort((a, b) => Number(b.id) - Number(a.id));
          state.tables.relay_events = events.slice(0, 200);
        }
        return { rows: [], rowCount: 0 };
      }

      return { rows: [], rowCount: 0 };
    },
  };

  return mock;
}

const databaseUrl = process.env.DATABASE_URL;

export const pool = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 2500,
    }))
  : (null as unknown as Pool);

if (databaseUrl && process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

const realDb = databaseUrl ? drizzle(pool) : null;
const mockDb = createMockDb();

function isConnError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = String((err as Error)?.message || err);
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("Connection terminated") ||
    msg.includes("timeout")
  );
}

function wrapQueryBuilder<T extends object>(
  realCall: () => T,
  mockCall: () => T
): T {
  const state = getMockState();
  if (!realDb || state.pgDead) {
    return mockCall();
  }

  const realBuilder = realCall() as Record<string, unknown> & PromiseLike<unknown>;
  const mockBuilder = mockCall() as Record<string, unknown> & PromiseLike<unknown>;

  const proxy: Record<string, unknown> = new Proxy(mockBuilder, {
    get(_target, prop) {
      if (prop === "then") {
        return (
          onfulfilled?: ((v: unknown) => unknown) | null,
          onrejected?: ((e: unknown) => unknown) | null
        ) =>
          Promise.resolve(realBuilder).then(onfulfilled, (err) => {
            if (isConnError(err)) {
              if (!state.pgDead) {
                console.warn("[AI Studio] PostgreSQL unreachable — falling back to in-memory store");
                state.pgDead = true;
              }
              return Promise.resolve(mockBuilder).then(onfulfilled, onrejected);
            }
            if (onrejected) return onrejected(err);
            throw err;
          });
      }
      if (typeof mockBuilder[prop as string] === "function") {
        return (...args: unknown[]) => {
          const rbFn = realBuilder[prop as string] as ((...a: unknown[]) => unknown) | undefined;
          if (typeof rbFn === "function") rbFn.apply(realBuilder, args);
          const mbFn = mockBuilder[prop as string] as (...a: unknown[]) => unknown;
          mbFn.apply(mockBuilder, args);
          return proxy;
        };
      }
      return mockBuilder[prop as string];
    },
  });

  return proxy as unknown as T;
}

export const db = {
  select: ((fields?: Record<string, unknown>) =>
    wrapQueryBuilder(
      () => (realDb as NonNullable<typeof realDb>).select(fields as never) as never,
      () => mockDb.select(fields) as never
    )) as ReturnType<typeof drizzle>["select"],

  insert: ((table: unknown) =>
    wrapQueryBuilder(
      () => (realDb as NonNullable<typeof realDb>).insert(table as never) as never,
      () => mockDb.insert(table) as never
    )) as ReturnType<typeof drizzle>["insert"],

  update: ((table: unknown) =>
    wrapQueryBuilder(
      () => (realDb as NonNullable<typeof realDb>).update(table as never) as never,
      () => mockDb.update(table) as never
    )) as ReturnType<typeof drizzle>["update"],

  delete: ((table: unknown) =>
    wrapQueryBuilder(
      () => (realDb as NonNullable<typeof realDb>).delete(table as never) as never,
      () => mockDb.delete(table) as never
    )) as ReturnType<typeof drizzle>["delete"],

  execute: (async (stmt: SQL) => {
    const state = getMockState();
    if (!realDb || state.pgDead) {
      return mockDb.execute(stmt);
    }
    try {
      return await realDb.execute(stmt);
    } catch (err) {
      if (isConnError(err)) {
        if (!state.pgDead) {
          console.warn("[AI Studio] PostgreSQL unreachable — falling back to in-memory store");
          state.pgDead = true;
        }
        return mockDb.execute(stmt);
      }
      throw err;
    }
  }) as ReturnType<typeof drizzle>["execute"],
} as unknown as ReturnType<typeof drizzle>;
