import "server-only";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { productionConfigured } from "./supabase";

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** All production endpoints answer 503 while the site is in Demo Mode or not configured. */
export function notConfigured() {
  return productionConfigured()
    ? null
    : json({ error: "Online booking is not live yet. Please call the shop." }, 503);
}

/** Salted SHA-256 of the client IP — the raw IP is never stored. */
export function ipHash(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") ?? "";
  const ip = fwd.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`${process.env.BOOKING_IP_SALT}:${ip}`).digest("hex");
}

/** Maps the database's error codes (raised in supabase/migrations) to HTTP responses. */
const STATUS: Record<string, number> = {
  SLOT_FULL: 409,
  DUPLICATE: 409,
  BLOCKED: 409,
  PHONE_LIMIT: 409,
  SAME_DAY: 409,
  NOT_ACTIVE: 409,
  NOT_FOUND: 404,
  RATE_LIMIT: 429,
  PAUSED: 503,
};

export function dbError(error: { message?: string; details?: string | null }) {
  const code = error.message ?? "";
  if (code in STATUS || /^[A-Z_]+$/.test(code)) {
    return json({ error: error.details || "Something went wrong.", code }, STATUS[code] ?? 400);
  }
  console.error("Unexpected database error", error);
  return json({ error: "Something went wrong. Please try again or call the shop." }, 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
