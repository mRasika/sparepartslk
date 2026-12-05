import { and, eq } from "drizzle-orm";
import { verifyPassword } from "@/lib/password-hash";
import type { SessionUser } from "@/server/auth";
import { setPassword } from "@/server/auth-admin";
import { db } from "@/server/db/client";
import { account, passwordResetCodes } from "@/server/db/schema";
import { type BreachCheck, passwordProblem } from "@/server/password-policy";
import { giveBack, HOUR, takeLimit } from "@/server/rate-limit";

/** Wrong current passwords per login per hour (someone at an unlocked, signed-in computer). */
export const CHANGE_TRIES_PER_LOGIN = 10;

export type ChangeInput = { currentPassword: string; newPassword: string; confirmPassword: string };
export type ChangeResult =
  | { ok: true }
  | { ok: false; field?: "currentPassword" | "newPassword" | "confirmPassword"; message: string };

/**
 * A signed-in person chooses a new password (ASVS 5.0 6.2.2, 6.2.3): they must type the current one,
 * and the new one passes the same rules as everywhere else. Every device is signed out, the caller
 * signs this one back in, the "must change" flag is cleared and any reset code is thrown away.
 */
export async function changeOwnPassword(
  user: SessionUser,
  input: ChangeInput,
  deps: { breached?: BreachCheck } = {},
): Promise<ChangeResult> {
  // New-password problems first, so fixing them doesn't cost a try.
  if (input.newPassword !== input.confirmPassword) {
    return { ok: false, field: "confirmPassword", message: "The two new passwords don't match" };
  }
  const problem = await passwordProblem(input.newPassword, { email: user.email, name: user.fullName }, deps);
  if (problem) return { ok: false, field: "newPassword", message: problem };

  const limitKey = `change-password/${user.id}`;
  if (!(await takeLimit(limitKey, CHANGE_TRIES_PER_LOGIN, HOUR))) {
    return { ok: false, message: "Too many tries. Wait a while and try again." };
  }
  const [row] = await db
    .select({ hash: account.password })
    .from(account)
    .where(and(eq(account.userId, user.id), eq(account.providerId, "credential")));
  const hash = row?.hash ?? "";
  if (!(await verifyPassword({ hash, password: input.currentPassword }))) {
    return { ok: false, field: "currentPassword", message: "The current password is wrong" };
  }
  await giveBack(limitKey);
  if (await verifyPassword({ hash, password: input.newPassword })) {
    return { ok: false, field: "newPassword", message: "Choose a password different from the current one" };
  }

  await db.transaction(async (tx) => {
    await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.userId, user.id));
    await setPassword(user.id, input.newPassword, tx);
  });
  return { ok: true };
}
