import { NextResponse } from "next/server";
import { findUserByEmail } from "@/lib/db";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { normalizeUserRole } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return NextResponse.json(
        {
          error:
            "No account found for this email. Please click 'Create an account' to register, or use Quick Demo Access below.",
        },
        { status: 401 }
      );
    }

    const valid =
      (await verifyPassword(password, user.password)) ||
      (password !== password.trim() &&
        (await verifyPassword(password.trim(), user.password)));
    if (!valid) {
      return NextResponse.json(
        {
          error:
            "Incorrect password. Please verify your password and try again.",
        },
        { status: 401 }
      );
    }

    const role = normalizeUserRole(user.role);
    await setSessionCookie({
      userId: user.id,
      email: user.email,
      name: user.name,
      role,
      departmentId: user.departmentId ?? null,
      depotId: user.depotId ?? null,
      responseTeamId: user.responseTeamId ?? null,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role,
        departmentId: user.departmentId ?? null,
        depotId: user.depotId ?? null,
        responseTeamId: user.responseTeamId ?? null,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
