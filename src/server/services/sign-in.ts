import { APIError } from "better-auth/api";
import { normaliseEmail } from "@/lib/reset-code";
import { loadActiveUser } from "@/server/auth";
import { endSessions } from "@/server/auth-admin";
import { auth } from "@/server/better-auth";
import { isKnownDevice, rememberDevice } from "@/server/known-device";
import { DAY, giveBack, HOUR, takeLimit } from "@/server/rate-limit";

/** Wrong tries for one email from one device, per hour. Only that device is held up. */
export const LOGIN_TRIES_PER_EMAIL_DEVICE = 10;
/** Wrong tries for one email from devices that never signed in to it, per day (spread-out guessing). */
export const LOGIN_TRIES_PER_EMAIL_DAY = 100;
/** Wrong tries from one device for any emails, per hour. */
export const LOGIN_TRIES_PER_DEVICE = 30;

const INCORRECT = "Email or password is incorrect";
const TOO_MANY = "Too many tries. Wait a while and try again.";

export type SignInResult = { ok: true; headers: Headers; knownDevice: string } | { ok: false; error: string };

/**
 * Checks the password and starts a session (Better Auth sets the cookie). Each try is counted
 * first, and a success hands the counts back, so only failed tries use up a limit and tries
 * arriving at the same moment are all counted. Nobody can lock a login out from another device:
 * the per-email hourly limit is per device, and the per-email daily limit is skipped by a browser
 * that has signed in to this login before (`knownDevice`, the known-device cookie). On success the
 * cookie's new value comes back for the caller to set.
 */
export async function signIn(input: {
  email: string;
  password: string;
  ip: string;
  headers: Headers;
  knownDevice?: string;
}): Promise<SignInResult> {
  const email = normaliseEmail(input.email);
  const known = isKnownDevice(input.knownDevice, email);
  const keys: [key: string, max: number, windowMs: number][] = [
    [`login-email-ip/${email}/${input.ip}`, LOGIN_TRIES_PER_EMAIL_DEVICE, HOUR],
    [`login-ip/${input.ip}`, LOGIN_TRIES_PER_DEVICE, HOUR],
    ...(known ? [] : [[`login-email-day/${email}`, LOGIN_TRIES_PER_EMAIL_DAY, DAY] as [string, number, number]]),
  ];
  const allowed = await Promise.all(keys.map(([key, max, windowMs]) => takeLimit(key, max, windowMs)));
  if (allowed.includes(false)) return { ok: false, error: TOO_MANY };

  let result: { headers: Headers; response: { user: { id: string } } };
  try {
    result = await auth.api.signInEmail({
      body: { email, password: input.password },
      headers: input.headers,
      returnHeaders: true,
    });
  } catch (e) {
    // A wrong email or password is expected; anything else (database down, bad config) must reach the logs.
    if (!(e instanceof APIError && e.statusCode === 401)) console.error("Sign-in failed", e);
    return { ok: false, error: INCORRECT };
  }

  const user = await loadActiveUser(result.response.user.id);
  if (!user) {
    await endSessions(result.response.user.id);
    return { ok: false, error: "This account is turned off. Ask the owner to turn it back on." };
  }

  await Promise.all(keys.map(([key]) => giveBack(key)));
  return { ok: true, headers: result.headers, knownDevice: rememberDevice(input.knownDevice, email) };
}
