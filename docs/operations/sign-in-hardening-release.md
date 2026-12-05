# Release: sign-in hardening (ASVS items 3, 4, 5, 6 and 12)

The rules themselves are in [sign-in-security.md](sign-in-security.md).

The cloud database (`iuwjtvyyghefjkbiqiiq`) serves **both** Preview and Production. The migration
goes in through the Supabase MCP, with a hand-written drizzle tracking row, **before** the code.
It only adds a column with a default, so the code running now is not affected.

## Steps

1. **Apply migration 0014** (adds `profiles.must_change_password`, default false) through the MCP
   (`apply_migration`, name `0014_must_change_password`, the SQL from
   `drizzle/0014_must_change_password.sql`), with the tracking row in the same migration:

   ```sql
   insert into drizzle.__drizzle_migrations (hash, created_at)
   values ('9bb814e0d9fbe92f09fc89bc3ca0b3d952ab1df427f6ad48dfad27aee40063a3', 1796445181704);
   ```

   Hash = sha256 of `git show HEAD:drizzle/0014_must_change_password.sql` (LF endings); `created_at` =
   the journal's `when`. Check: `select count(*) from drizzle.__drizzle_migrations` → 15, and every
   profile has `must_change_password = false`.

2. **Merge and deploy.** Nothing to set on Vercel: the data-leak check is on by default.

3. **Check after the deploy:**
   - [ ] sign in as usual (existing logins aren't asked to change their password);
   - [ ] the key button next to Sign out opens **Change password**;
   - [ ] everyone is signed out once, on their first click after 16 hours (sessions made before this
         release started more than 16 hours ago are ended at once).

Docker companies get it with the next image release (`v1.0.2`); their `migrate` step applies 0014.

## Rollback

```bash
npx vercel@65.3.1 rollback <previous production deployment url>
```

The old code ignores the new column. Logins flagged to change their password can use the old code
normally.
