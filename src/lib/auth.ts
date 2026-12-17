import crypto from "node:crypto";
import { NextResponse } from "next/server";

const COOKIE = "chef_session";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function secret(): string {
  return (
    process.env.SESSION_SECRET ||
    crypto
      .createHash("sha256")
      .update("abu-habiba::" + (process.env.DATABASE_URL || "local"))
      .digest("hex")
  );
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signSession(): string {
  const payload = b64(JSON.stringify({ exp: Date.now() + TTL_MS, n: crypto.randomBytes(8).toString("hex") }));
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${h}`;
}

export function checkPinHash(pin: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, h] = stored.split(":");
  if (!salt || !h) return false;
  const calc = crypto.scryptSync(pin, salt, 32);
  const real = Buffer.from(h, "hex");
  return calc.length === real.length && crypto.timingSafeEqual(calc, real);
}

export function checkEnvPin(pin: string): boolean {
  const env = process.env.CHEF_PIN;
  if (!env) return false;
  const a = crypto.createHash("sha256").update(pin).digest();
  const b = crypto.createHash("sha256").update(env).digest();
  return crypto.timingSafeEqual(a, b);
}

const fails = new Map<string, { n: number; until: number }>();
export function rateLimited(ip: string): boolean {
  const f = fails.get(ip);
  return !!f && f.until > Date.now() && f.n >= 8;
}
export function noteFail(ip: string) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n += 1;
  f.until = Date.now() + 10 * 60_000;
  fails.set(ip, f);
}
export function clearFails(ip: string) {
  fails.delete(ip);
}
export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
}

function readCookie(req: Request, name: string): string | null {
  const c = req.headers.get("cookie") || "";
  const m = c.split(/;\s*/).find((p) => p.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}

/** Returns an error response when the request is not an authenticated admin, else null. */
export function requireAdmin(req: Request): NextResponse | null {
  const authz = req.headers.get("authorization") || "";
  if (authz.startsWith("Bearer ")) {
    return verifyToken(authz.slice(7)) ? null : NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const cookie = readCookie(req, COOKIE);
  if (!verifyToken(cookie)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const method = req.method.toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    let sameOrigin = false;
    if (origin && host) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {}
    }
    const xhr = req.headers.get("x-requested-with") === "XMLHttpRequest";
    if (!sameOrigin && !xhr) return NextResponse.json({ error: "csrf" }, { status: 403 });
  }
  return null;
}

export function sessionCookie(token: string, clear = false): string {
  const base = `${COOKIE}=${clear ? "" : encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`;
  return clear ? `${base}; Max-Age=0` : `${base}; Max-Age=${Math.floor(TTL_MS / 1000)}`;
}
