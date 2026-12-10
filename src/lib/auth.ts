import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import {
  ACCOUNT_VAULT_COOKIE_NAME,
  decryptAccountVaultToken,
  encryptAccountVaultToken,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
  type VaultUserRecord,
} from "./jwt";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    return true;
  }
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

async function isHttpsRequest(): Promise<boolean> {
  try {
    const hdrs = await headers();
    const proto = hdrs.get("x-forwarded-proto");
    if (proto) {
      return proto.split(",")[0].trim() === "https";
    }
    const origin = hdrs.get("origin");
    if (origin) {
      return origin.startsWith("https://");
    }
    const host = hdrs.get("host") || "";
    if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) {
      return false;
    }
    return process.env.NODE_ENV === "production";
  } catch {
    return false;
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  const secure = await isHttpsRequest();
  const maxAge = payload.rememberMe
    ? 60 * 60 * 24 * 30 // 30 days
    : 60 * 60 * 24; // 24 hours

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function readAccountVaultCookie(): Promise<VaultUserRecord[]> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ACCOUNT_VAULT_COOKIE_NAME)?.value;
    if (!token) return [];
    return decryptAccountVaultToken(token);
  } catch {
    return [];
  }
}

export async function upsertAccountVaultCookie(
  record: VaultUserRecord
): Promise<void> {
  try {
    const existing = await readAccountVaultCookie();
    const normalizedEmail = record.email.trim().toLowerCase();
    const filtered = existing.filter(
      (u) => u.email.trim().toLowerCase() !== normalizedEmail && u.id !== record.id
    );
    filtered.push({
      ...record,
      email: normalizedEmail,
    });
    const encrypted = await encryptAccountVaultToken(filtered);
    const cookieStore = await cookies();
    const secure = await isHttpsRequest();
    cookieStore.set(ACCOUNT_VAULT_COOKIE_NAME, encrypted, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });
  } catch {
    // Ignore cookie errors when called outside HTTP request lifecycle (e.g. seed scripts)
  }
}
