"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSignedInUser } from "@/server/auth";
import { auth } from "@/server/better-auth";
import { changeOwnPassword } from "@/server/services/change-password";

export type ChangePasswordState = { error?: string; field?: string };

export async function changePasswordAction(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  // Not requireUser: a login that must change its password is let in here (and only here).
  const user = await getSignedInUser();
  if (!user) redirect("/login");

  const value = (name: string) => String(formData.get(name) ?? "");
  const newPassword = value("newPassword");
  const result = await changeOwnPassword(user, {
    currentPassword: value("currentPassword"),
    newPassword,
    confirmPassword: value("confirmPassword"),
  });
  if (!result.ok) return { error: result.message, field: result.field };

  // Every device was signed out; sign this one back in with the new password.
  const signedIn = await auth.api
    .signInEmail({ body: { email: user.email, password: newPassword }, headers: await headers() })
    .then(() => true)
    .catch((e) => {
      console.error("Sign-in after a password change failed", e);
      return false;
    });
  redirect(signedIn ? "/dashboard" : "/login?reset=done");
}
