import { createHash } from "node:crypto";
import { COMMON_PASSWORDS } from "@/lib/common-passwords";
import { passwordSchema } from "@/lib/password";
import { findSettings } from "@/server/services/settings";

export const TOO_COMMON = "This password is too common. Choose one that is harder to guess.";
export const HAS_CONTEXT_WORD = "Don't use your name, your email or the business name in the password.";
export const BREACHED = "This password has appeared in a data leak elsewhere. Choose a different one.";

/** Words every company's passwords must not contain (the app's own name). */
const APP_WORDS = ["sparepart", "spareparts", "sparepartslk"];

/** Says whether a password is in a known data leak: true, false, or null when the check couldn't run. */
export type BreachCheck = (password: string) => Promise<boolean | null>;

/**
 * Asks Have I Been Pwned with k-anonymity: only the first 5 characters of the password's SHA-1 leave
 * the server, and the answer lists every leaked hash starting with them (padded, so its size says
 * nothing). Any failure (no internet, slow answer) gives null, and the password is not refused for it.
 */
export const pwnedPasswords: BreachCheck = async (password) => {
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  const [prefix, suffix] = [sha1.slice(0, 5), sha1.slice(5)];
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "password-check" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    // Lines are "SUFFIX:COUNT"; padding lines have a count of 0.
    return (await res.text()).split("\n").some((line) => {
      const [hash, count] = line.trim().split(":");
      return hash === suffix && Number(count) > 0;
    });
  } catch {
    return null;
  }
};

/** On unless PASSWORD_BREACH_CHECK=off (for tests, or a server with no internet). */
const breachCheckOn = () => process.env.PASSWORD_BREACH_CHECK !== "off";

/** Words of 4+ letters from the person's name, email and the business name, lower-cased. */
function contextWords(context: { email?: string; name?: string; businessName?: string }): string[] {
  const local = context.email?.split("@")[0] ?? "";
  const words = [local, ...[context.name, context.businessName, local].flatMap((v) => (v ?? "").split(/[^\p{L}\p{N}]+/u))];
  return [...new Set([...words, ...APP_WORDS].map((w) => w.toLowerCase()).filter((w) => w.length >= 4))];
}

/**
 * What is wrong with a new password, or null when it may be used (ASVS 5.0 6.2.1, 6.2.4, 6.2.11,
 * 6.2.12). Runs wherever a password is chosen: setup, Add user, Set password, the reset code and
 * Change password. Leave businessName out to read it from the settings.
 */
export async function passwordProblem(
  password: string,
  context: { email?: string; name?: string; businessName?: string },
  deps: { breached?: BreachCheck } = {},
): Promise<string | null> {
  const length = passwordSchema.safeParse(password);
  if (!length.success) return length.error.issues[0].message;

  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return TOO_COMMON;

  const businessName = context.businessName ?? (await findSettings().catch(() => null))?.businessName ?? undefined;
  if (contextWords({ ...context, businessName }).some((w) => lower.includes(w))) return HAS_CONTEXT_WORD;

  const check = deps.breached ?? (breachCheckOn() ? pwnedPasswords : null);
  if (check) {
    const leaked = await check(password);
    if (leaked) return BREACHED;
    if (leaked === null) console.warn("[password check] the data-leak check could not run; the password was allowed");
  }
  return null;
}
