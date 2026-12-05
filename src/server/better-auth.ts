import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { hashPassword, verifyPassword } from "@/lib/password-hash";
import { db } from "@/server/db/client";
import { account, session, user, verification } from "@/server/db/schema";

function secret(): string {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("BETTER_AUTH_SECRET must be set to at least 32 characters");
  return value;
}

const HOUR = 60 * 60;

/** A session ends after this long without use (ASVS 5.0 7.3.1). Seconds. */
export const SESSION_IDLE_SECONDS = 12 * HOUR;
/**
 * And always this long after signing in, however busy (7.3.2): every device signs in once a day,
 * and never in the middle of a working day. Checked in src/server/auth.ts and src/proxy.ts. Seconds.
 */
export const SESSION_MAX_SECONDS = 16 * HOUR;

/** True when a session that started at `createdAt` has passed the maximum lifetime. */
export function sessionTooOld(createdAt: Date | string, now = new Date()): boolean {
  return now.getTime() - new Date(createdAt).getTime() >= SESSION_MAX_SECONDS * 1000;
}

/**
 * Logins and sessions in the app's own Postgres. Email + password only; nobody can sign up (logins
 * are made by an admin through src/server/auth-admin.ts). There is no /api/auth route: every call
 * goes through `auth.api.*` from server code.
 */
export const auth = betterAuth({
  secret: secret(),
  baseURL: process.env.BETTER_AUTH_URL || undefined,
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 72,
    password: { hash: hashPassword, verify: verifyPassword },
  },
  session: {
    // Each use pushes the end out to 12 hours from now, at most once an hour (one write per hour).
    expiresIn: SESSION_IDLE_SECONDS,
    updateAge: HOUR,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: { database: { generateId: "uuid" } },
  plugins: [nextCookies()],
});
