"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NEW_PASSWORD_HINT } from "@/lib/password";
import { changePasswordAction, type ChangePasswordState } from "./actions";

export function PasswordForm() {
  const [state, formAction, saving] = useActionState<ChangePasswordState, FormData>(changePasswordAction, {});
  const fieldError = (name: string) => (state.field === name ? state.error : undefined);
  const formError = state.error && !state.field ? state.error : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="currentPassword">Current password</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(fieldError("currentPassword"))}
          aria-describedby={fieldError("currentPassword") ? "currentPassword-error" : undefined}
          required
          autoFocus
        />
        {fieldError("currentPassword") && (
          <p id="currentPassword-error" role="alert" className="text-sm text-destructive">
            {fieldError("currentPassword")}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newPassword">New password</Label>
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(fieldError("newPassword"))}
          aria-describedby="newPassword-hint"
          required
        />
        <p
          id="newPassword-hint"
          role={fieldError("newPassword") ? "alert" : undefined}
          className={fieldError("newPassword") ? "text-sm text-destructive" : "text-xs text-muted-foreground"}
        >
          {fieldError("newPassword") ?? NEW_PASSWORD_HINT}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmPassword">New password again</Label>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(fieldError("confirmPassword"))}
          aria-describedby={fieldError("confirmPassword") ? "confirmPassword-error" : undefined}
          required
        />
        {fieldError("confirmPassword") && (
          <p id="confirmPassword-error" role="alert" className="text-sm text-destructive">
            {fieldError("confirmPassword")}
          </p>
        )}
      </div>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <Button type="submit" size="lg" disabled={saving} className="mt-1">
        {saving ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
