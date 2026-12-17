// Public Google Sheets multi-tab catalog sync with stale-while-revalidate caching.
export type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  categoryIdx: number;
  price: number;
  cost: number;
  profit: number;
  description: string;
  images: string[];
};

export type Catalog = {
  products: Product[];
  categories: { name: string; gid: string; count: number }[];
  syncedAt: number;
};

const SHEET_ID = () =>
  process.env.GOOGLE_SPREADSHEET_ID || "1UblXNRxr_CnUGINt-Zea3CkL2tnoSo9Zt7aAPNlpuEs";

const FRESH_TTL = 60_000;
const STALE_WINDOW = 15 * 60_000;

type Cache = { data: Catalog | null; at: number; promise: Promise<Catalog> | null };
const g = globalThis as typeof globalThis & { __catalogCache?: Cache };
const cache: Cache = (g.__catalogCache ||= { data: null, at: 0, promise: null });

function decodeSheetName(raw: string): string {
  try {
    const fixed = raw
      .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => "\\u00" + h)
      .replace(/\\\//g, "/");
    return JSON.parse('"' + fixed.replace(/"/g, '\\"').replace(/\\\\"/g, '\\"') + '"');
  } catch {
    return raw;
  }
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "user-agent": "Mozilla/5.0 (compatible; StoreSync/1.0)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);
  return res.text();
}

export async function discoverTabs(id: string): Promise<{ name: string; gid: string }[]> {
  const html = await fetchText(`https://docs.google.com/spreadsheets/d/${id}/htmlview`);
  const tabs: { name: string; gid: string }[] = [];
  const re = /items\.push\(\{name:\s*"((?:\\.|[^"\\])*)"[\s\S]*?gid:\s*"(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) tabs.push({ name: decodeSheetName(m[1]), gid: m[2] });
  if (!tabs.length) {
    const re2 = /<li[^>]*id="sheet-button-(\d+)"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/g;
    while ((m = re2.exec(html))) {
      tabs.push({ name: m[2].replace(/<[^>]+>/g, "").trim(), gid: m[1] });
    }
  }
  if (!tabs.length) tabs.push({ name: "المنيو", gid: "0" });
  return tabs;
}

export function parseCSV(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const toLatinDigits = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

function parseNum(v: string | undefined): number | null {
  if (v == null) return null;
  const s = toLatinDigits(String(v)).replace(/[,٬\s]/g, "").replace("٫", ".");
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

function extractUrls(v: string | undefined): string[] {
  if (!v) return [];
  const t = v.trim();
  if (t.startsWith("=")) return [];
  return t
    .split(/[\n\r,;|\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\/\S+$/i.test(s));
}

const H = {
  name: ["product name", "name", "اسم المنتج", "المنتج", "الاسم", "الصنف", "اسم الصنف"],
  price: ["price", "السعر", "سعر البيع", "سعر"],
  cost: ["cost", "التكلفة", "سعر التكلفة", "تكلفة"],
  profit: ["profit", "الربح", "ربح"],
  description: ["description", "desc", "الوصف", "وصف", "تفاصيل"],
  image: ["primary image", "image", "image url", "الصورة", "صورة", "الصورة الرئيسية", "photo"],
};

function matchHeader(h: string, list: string[]) {
  const n = h.trim().toLowerCase();
  return list.includes(n);
}

const AR_MAP: Record<string, string> = {
  ا: "a", أ: "a", إ: "a", آ: "a", ب: "b", ت: "t", ث: "th", ج: "g", ح: "h", خ: "kh", د: "d", ذ: "z",
  ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh", ف: "f", ق: "q",
  ك: "k", ل: "l", م: "m", ن: "n", ه: "h", ة: "a", و: "w", ي: "y", ى: "a", ئ: "e", ؤ: "o", ء: "",
};

export function slugify(name: string): string {
  const latin = toLatinDigits(name)
    .split("")
    .map((ch) => (AR_MAP[ch] !== undefined ? AR_MAP[ch] : ch))
    .join("");
  const s = latin
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "item";
}

function tabToProducts(
  rows: string[][],
  tabName: string,
  tabIdx: number,
  used: Set<string>
): Product[] {
  if (rows.length < 2) return [];
  const header = rows[0];
  const idx: Record<string, number> = {};
  const known = new Set<number>();
  header.forEach((h, i) => {
    const hn = h.trim().toLowerCase();
    if (!hn) return;
    for (const key of Object.keys(H) as (keyof typeof H)[]) {
      if (idx[key] === undefined && matchHeader(hn, H[key])) {
        idx[key] = i;
        known.add(i);
      }
    }
    if (/prev|preview|معاينة/.test(hn)) known.add(i);
  });
  if (idx.name === undefined) {
    idx.name = 0;
    idx.price = idx.price ?? 1;
    known.add(0);
    known.add(idx.price);
  }
  const out: Product[] = [];
  rows.slice(1).forEach((r, rowIdx) => {
    const name = (r[idx.name] || "").trim();
    if (!name || name.startsWith("=")) return;
    const price = parseNum(r[idx.price]) ?? 0;
    const cost = idx.cost !== undefined ? parseNum(r[idx.cost]) : null;
    let profit = idx.profit !== undefined ? parseNum(r[idx.profit]) : null;
    if (profit === null) profit = price - (cost ?? 0);
    const images: string[] = [];
    if (idx.image !== undefined) images.push(...extractUrls(r[idx.image]));
    r.forEach((cell, i) => {
      if (known.has(i)) return;
      if (i === idx.name || i === idx.description) return;
      images.push(...extractUrls(cell));
    });
    let slug = slugify(name);
    if (used.has(slug)) {
      let n = 2;
      while (used.has(`${slug}-${n}`)) n++;
      slug = `${slug}-${n}`;
    }
    used.add(slug);
    out.push({
      id: `p-${tabIdx}-${rowIdx}`,
      slug,
      name,
      category: tabName,
      categoryIdx: tabIdx,
      price,
      cost: cost ?? 0,
      profit,
      description: idx.description !== undefined ? (r[idx.description] || "").trim() : "",
      images: Array.from(new Set(images)),
    });
  });
  return out;
}

async function loadCatalog(): Promise<Catalog> {
  const id = SHEET_ID();
  const tabs = await discoverTabs(id);
  const used = new Set<string>();
  const products: Product[] = [];
  const categories: Catalog["categories"] = [];
  const results = await Promise.all(
    tabs.map(async (t) => {
      try {
        const csv = await fetchText(
          `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&gid=${t.gid}`
        );
        return parseCSV(csv);
      } catch {
        return [] as string[][];
      }
    })
  );
  tabs.forEach((t, i) => {
    const list = tabToProducts(results[i], t.name, i, used);
    products.push(...list);
    categories.push({ name: t.name, gid: t.gid, count: list.length });
  });
  return { products, categories, syncedAt: Date.now() };
}

function refresh(): Promise<Catalog> {
  if (cache.promise) return cache.promise;
  cache.promise = loadCatalog()
    .then((d) => {
      cache.data = d;
      cache.at = Date.now();
      return d;
    })
    .finally(() => {
      cache.promise = null;
    });
  return cache.promise;
}

export async function getCatalog(force = false): Promise<Catalog> {
  const age = Date.now() - cache.at;
  if (!force && cache.data && age < FRESH_TTL) return cache.data;
  if (!force && cache.data && age < STALE_WINDOW) {
    refresh().catch(() => {});
    return cache.data;
  }
  try {
    return await refresh();
  } catch (e) {
    if (cache.data) return cache.data;
    throw e;
  }
}

export function toPublicProduct(p: Product) {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    categoryIdx: p.categoryIdx,
    price: p.price,
    description: p.description,
    images: p.images,
  };
}
