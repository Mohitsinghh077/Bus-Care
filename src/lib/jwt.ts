import { SignJWT, jwtVerify } from "jose";
import { normalizeUserRole, type UserRole } from "./types";

export const SESSION_COOKIE_NAME = "buscare_session";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  departmentId?: string | null;
  depotId?: string | null;
  responseTeamId?: string | null;
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "buscare-dev-secret-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    departmentId: payload.departmentId ?? null,
    depotId: payload.depotId ?? null,
    responseTeamId: payload.responseTeamId ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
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
