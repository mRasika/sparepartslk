import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { verifyPassword } from "@/lib/password-hash";
import { db } from "@/server/db/client";
import { account, passwordResetCodes, profiles, session } from "@/server/db/schema";
import { BREACHED, TOO_COMMON } from "@/server/password-policy";
import { CHANGE_TRIES_PER_LOGIN, changeOwnPassword } from "@/server/services/change-password";
import { resetDb } from "../helpers/db";
import { LOGIN_PASSWORD, makeLogin } from "../helpers/factories";
import { signedInHeaders } from "../helpers/sessions";

const NEW = "green-ledger-river-42";

async function passwordIs(userId: string, password: string) {
  const [row] = await db.select({ hash: account.password }).from(account).where(eq(account.userId, userId));
  return verifyPassword({ hash: row?.hash ?? "", password });
}

const change = (user: Awaited<ReturnType<typeof makeLogin>>, over: Partial<Record<string, string>> = {}) =>
  changeOwnPassword(user, { currentPassword: LOGIN_PASSWORD, newPassword: NEW, confirmPassword: NEW, ...over });

describe("changeOwnPassword", () => {
  beforeEach(resetDb);

  it("saves the new password, signs out every device, clears the flag and throws away reset codes", async () => {
    const user = await makeLogin("staff");
    await signedInHeaders(user.email, LOGIN_PASSWORD);
    await db.update(profiles).set({ mustChangePassword: true }).where(eq(profiles.userId, user.id));
    await db.insert(passwordResetCodes).values({ email: user.email, userId: user.id, codeHash: "x", tries: 0, expiresAt: new Date(Date.now() + 60_000) });

    await expect(change(user)).resolves.toEqual({ ok: true });
    expect(await passwordIs(user.id, NEW)).toBe(true);
    expect(await db.select().from(session).where(eq(session.userId, user.id))).toHaveLength(0);
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
    expect(p.mustChangePassword).toBe(false);
    expect(await db.select().from(passwordResetCodes).where(eq(passwordResetCodes.userId, user.id))).toHaveLength(0);
  });

  it("needs the current password", async () => {
    const user = await makeLogin("staff");
    await expect(change(user, { currentPassword: "wrong-pass-9" })).resolves.toEqual({
      ok: false,
      field: "currentPassword",
      message: "The current password is wrong",
    });
    expect(await passwordIs(user.id, LOGIN_PASSWORD)).toBe(true);
  });

  it("applies the same rules as everywhere else, before using up a try", async () => {
    const user = await makeLogin("staff");
    await expect(change(user, { newPassword: "password1", confirmPassword: "password1" })).resolves.toMatchObject({ field: "newPassword", message: TOO_COMMON });
    await expect(change(user, {}, )).resolves.toEqual({ ok: true });
    const other = await makeLogin("staff");
    await expect(changeOwnPassword(other, { currentPassword: LOGIN_PASSWORD, newPassword: NEW, confirmPassword: NEW }, { breached: async () => true })).resolves.toMatchObject({ field: "newPassword", message: BREACHED });
    await expect(change(other, { confirmPassword: "something-else-1" })).resolves.toMatchObject({ field: "confirmPassword" });
  });

  it("refuses the same password again", async () => {
    const user = await makeLogin("staff");
    await expect(change(user, { newPassword: LOGIN_PASSWORD, confirmPassword: LOGIN_PASSWORD })).resolves.toEqual({
      ok: false,
      field: "newPassword",
      message: "Choose a password different from the current one",
    });
  });

  it(`after ${CHANGE_TRIES_PER_LOGIN} wrong current passwords in an hour, refuses even the right one`, async () => {
    const user = await makeLogin("staff");
    for (let i = 0; i < CHANGE_TRIES_PER_LOGIN; i++) {
      await expect(change(user, { currentPassword: "wrong-pass-9" })).resolves.toMatchObject({ field: "currentPassword" });
    }
    await expect(change(user)).resolves.toEqual({ ok: false, message: "Too many tries. Wait a while and try again." });
    expect(await passwordIs(user.id, LOGIN_PASSWORD)).toBe(true);
  });
});
