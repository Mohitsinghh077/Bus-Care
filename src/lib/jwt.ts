import { EncryptJWT, SignJWT, jwtDecrypt, jwtVerify } from "jose";
import { normalizeUserRole, type UserRole } from "./types";

export const SESSION_COOKIE_NAME = "buscare_session";
export const ACCOUNT_VAULT_COOKIE_NAME = "buscare_account_vault";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  sessionId?: string;
  tokenVersion?: number;
  rememberMe?: boolean;
  isDemo?: boolean;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
}

export interface VaultUserRecord {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  tokenVersion: number;
  createdAt: string;
}

function getRawSecret(): string {
  return (
    process.env.AUTH_SECRET || "buscare-dev-secret-change-in-production-2026"
  );
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getRawSecret());
}

async function getAes256Key(): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`vault:${getRawSecret()}`)
  );
  return new Uint8Array(digest);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  const expiration = payload.rememberMe ? "30d" : "24h";
  return new SignJWT({
    userId: payload.userId,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    sessionId: payload.sessionId ?? null,
    tokenVersion:
      typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0,
    rememberMe: Boolean(payload.rememberMe),
    isDemo: Boolean(payload.isDemo),
    departmentId: payload.departmentId ?? null,
    depotId: payload.depotId ?? null,
    responseTeamId: payload.responseTeamId ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiration)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.userId === "string" &&
      typeof payload.email === "string" &&
      typeof payload.name === "string" &&
      typeof payload.role === "string"
    ) {
      return {
        userId: payload.userId,
        email: payload.email,
        name: payload.name,
        role: normalizeUserRole(payload.role),
        sessionId:
          typeof payload.sessionId === "string" ? payload.sessionId : undefined,
        tokenVersion:
          typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0,
        rememberMe: Boolean(payload.rememberMe),
        isDemo: Boolean(payload.isDemo),
        departmentId:
          typeof payload.departmentId === "string" ? payload.departmentId : null,
        depotId: typeof payload.depotId === "string" ? payload.depotId : null,
        responseTeamId:
          typeof payload.responseTeamId === "string"
            ? payload.responseTeamId
            : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function encryptAccountVaultToken(
  users: VaultUserRecord[]
): Promise<string> {
  const key = await getAes256Key();
  const trimmed = users.slice(-5);
  return new EncryptJWT({ users: trimmed })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime("90d")
    .encrypt(key);
}

export async function decryptAccountVaultToken(
  token: string
): Promise<VaultUserRecord[]> {
  try {
    const key = await getAes256Key();
    const { payload } = await jwtDecrypt(token, key);
    if (!Array.isArray(payload.users)) return [];
    const safe: VaultUserRecord[] = [];
    for (const item of payload.users) {
      if (
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.email === "string" &&
        typeof item.name === "string" &&
        typeof item.passwordHash === "string"
      ) {
        safe.push({
          id: item.id,
          name: item.name,
          email: item.email.trim().toLowerCase(),
          phone: typeof item.phone === "string" ? item.phone : null,
          passwordHash: item.passwordHash,
          tokenVersion:
            typeof item.tokenVersion === "number" ? item.tokenVersion : 0,
          createdAt:
            typeof item.createdAt === "string"
              ? item.createdAt
              : new Date().toISOString(),
        });
      }
    }
    return safe;
  } catch {
    return [];
  }
}
