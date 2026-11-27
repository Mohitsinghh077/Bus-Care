import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/jwt";
import { getHomeRouteForRole } from "./lib/types";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/incidents",
  "/settings",
  "/transport",
  "/depot",
  "/response",
  "/admin",
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const homeRoute = getHomeRouteForRole(session.role);

  if (
    (pathname === "/transport" || pathname.startsWith("/transport/")) &&
    session.role !== "TRANSPORT_OFFICER" &&
    session.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.redirect(new URL(homeRoute, request.url));
  }

  if (
    (pathname === "/depot" || pathname.startsWith("/depot/")) &&
    session.role !== "DEPOT_MANAGER" &&
    session.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.redirect(new URL(homeRoute, request.url));
  }

  if (
    (pathname === "/response" || pathname.startsWith("/response/")) &&
    session.role !== "RESPONSE_TEAM" &&
    session.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.redirect(new URL(homeRoute, request.url));
  }

  if (
    (pathname === "/admin" || pathname.startsWith("/admin/")) &&
    session.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.redirect(new URL(homeRoute, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/incidents/:path*",
    "/settings/:path*",
    "/transport/:path*",
    "/depot/:path*",
    "/response/:path*",
    "/admin/:path*",
  ],
};
