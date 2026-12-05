import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/(auth)/login/actions";
import { getSignedInUser } from "@/server/auth";
import { cachedBusinessName } from "@/server/cached";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { robots: { index: false } };

// Per signed-in person, so it is never pre-rendered at build.
export const dynamic = "force-dynamic";

/** Change password: open to anyone signed in, and the only page a login that must change it can open. */
export default async function PasswordPage() {
  const user = await getSignedInUser();
  if (!user) redirect("/login");
  const name = await cachedBusinessName();
  const forced = user.mustChangePassword;

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12">
      <title>{`Change password · ${name}`}</title>
      <div className="w-full max-w-sm">
        <div className="mb-8 border-l-4 border-warning pl-4">
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            {forced ? "Choose your own password" : "Change password"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {forced
              ? "The admin set your password. Choose one only you know before you carry on."
              : "Every other device you're signed in on will be signed out."}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <PasswordForm />
        </div>
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted-foreground">
          {!forced && (
            <Link href="/dashboard" className="underline-offset-4 hover:text-foreground hover:underline">
              Back
            </Link>
          )}
          <form action={logoutAction}>
            <button type="submit" className="underline-offset-4 hover:text-foreground hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
