import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { cache } from "react";
import { auth, sessionTooOld } from "@/server/better-auth";
import { db } from "@/server/db/client";
import { profiles, session } from "@/server/db/schema";
import { Forbidden } from "@/server/errors";

export type Role = "admin" | "staff";

export type SessionUser = { id: string; email: string; fullName: string; role: Role };

/** A signed-in login, which may still have to choose its own password before using the app. */
export type SignedInUser = SessionUser & { mustChangePassword: boolean };

/** The profile for a user id, or null when it is missing or turned off. */
export async function loadActiveUser(userId: string): Promise<SignedInUser | null> {
  const [row] = await db
    .select({
      id: profiles.userId,
      email: profiles.email,
      fullName: profiles.fullName,
      role: profiles.role,
      mustChangePassword: profiles.mustChangePassword,
    })
    .from(profiles)
    .where(and(eq(profiles.userId, userId), eq(profiles.isActive, true)));
  return row ?? null;
}

/**
 * The signed-in, active login for these request headers, even one that must still change its
 * password (only the Change password page and the app layout want that). Every call reads the
 * session row (the cookie cache is skipped), so signing out, Set password and turning a login off
 * take effect on the next request. A session past its maximum lifetime is ended here. It never
 * renews the session: a page render can't set the cookie, so the renewal is left to the proxy
 * (src/proxy.ts), which passes the new cookie on.
 */
export async function signedInUserFrom(headers: Headers): Promise<SignedInUser | null> {
  const found = await auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } }).catch((e) => {
    console.error("Session lookup failed", e);
    return null;
  });
  if (!found) return null;
  if (sessionTooOld(found.session.createdAt)) {
    await db.delete(session).where(eq(session.id, found.session.id));
    return null;
  }
  return loadActiveUser(found.user.id);
}

const withoutFlag = ({ id, email, fullName, role }: SignedInUser): SessionUser => ({ id, email, fullName, role });

/**
 * The signed-in, active user for these request headers. A login that must still change its
 * password counts as signed out here, so no page, action or download works for it until it has.
 */
export async function sessionUserFrom(headers: Headers): Promise<SessionUser | null> {
  const user = await signedInUserFrom(headers);
  return user && !user.mustChangePassword ? withoutFlag(user) : null;
}

/** The signed-in login for this request, flag included (memoised per request). */
export const getSignedInUser = cache(async (): Promise<SignedInUser | null> => signedInUserFrom(await headers()));

/** The signed-in, active user for this request (memoised per request). */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const user = await getSignedInUser();
  return user && !user.mustChangePassword ? withoutFlag(user) : null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Forbidden("Please sign in again");
  return user;
}

export function requireRole(user: SessionUser, role: Role): void {
  if (role === "admin" && user.role !== "admin") {
    throw new Forbidden("Only an admin can do this");
  }
}
