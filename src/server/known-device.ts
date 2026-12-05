import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * "This browser has signed in to this login before": a cookie that holds a short HMAC per login
 * (never the email itself), set after each successful sign-in. A known device skips the per-email
 * daily limit, so someone guessing passwords for an email from elsewhere can't lock its owner out
 * (ASVS 5.0 6.3.1). It only lives on the login page's path.
 */
export const KNOWN_DEVICE_COOKIE = "known-device";
export const KNOWN_DEVICE_DAYS = 365;
/** A shared counter computer may be used by a few people; the newest five are kept. */
const MAX_LOGINS = 5;

function deviceSecret(secret?: string): string {
  const value = secret ?? process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is not set");
  return value;
}

function tokenFor(email: string, secret?: string): string {
  return createHmac("sha256", `known-device:${deviceSecret(secret)}`).update(email).digest("base64url").slice(0, 22);
}

const tokensIn = (cookie: string | undefined) => (cookie ?? "").split(".").filter((t) => /^[\w-]{22}$/.test(t));

/** Whether this cookie says the browser has signed in to `email` (already normalised) before. */
export function isKnownDevice(cookie: string | undefined, email: string, secret?: string): boolean {
  const want = Buffer.from(tokenFor(email, secret));
  return tokensIn(cookie).some((t) => {
    const have = Buffer.from(t);
    return have.length === want.length && timingSafeEqual(have, want);
  });
}

/** The cookie value after a successful sign-in to `email`: its token first, the newest five kept. */
export function rememberDevice(cookie: string | undefined, email: string, secret?: string): string {
  const token = tokenFor(email, secret);
  return [token, ...tokensIn(cookie).filter((t) => t !== token)].slice(0, MAX_LOGINS).join(".");
}
