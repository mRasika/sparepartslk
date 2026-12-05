import { z } from "zod";

/** Supabase stores passwords with bcrypt, which reads only the first 72 bytes, so longer ones are refused. */
export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Use at most 72 characters");

/** The hint under every new-password field (the rules are in src/server/password-policy.ts). */
export const NEW_PASSWORD_HINT = "At least 8 characters. Not a common password, and not your name, email or the business name.";
