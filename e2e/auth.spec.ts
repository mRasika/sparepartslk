import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { E2E_USERS, login } from "./users";

const testDb = () => postgres(process.env.TEST_DATABASE_URL!, { max: 1, onnotice: () => {} });

test.describe("sign in and out", () => {
  test("a signed-out visitor is sent to /login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("staff signs in, signs out, and is signed out", async ({ page }) => {
    await login(page, "staff");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("a wrong password says so", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_USERS.staff.email);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is incorrect")).toBeVisible();
  });

  test("an old Supabase cookie lands on /login without errors", async ({ page, context, baseURL }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await context.addCookies([{ name: "sb-127-auth-token", value: "base64-eyJ4IjoxfQ", url: baseURL! }]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a cookie for a deleted session lands on /login", async ({ page }) => {
    await login(page, "staff");
    const sql = testDb();
    try {
      await sql`delete from session`;
    } finally {
      await sql.end();
    }
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("Set password signs the login out in another browser", async ({ browser }) => {
    const staffContext = await browser.newContext();
    const adminContext = await browser.newContext();
    try {
      const staff = await staffContext.newPage();
      await login(staff, "staff");

      const admin = await adminContext.newPage();
      await login(admin, "admin");
      await admin.goto("/users");
      const row = admin.getByRole("row").filter({ hasText: E2E_USERS.staff.email });
      await row.getByRole("button", { name: "Set password" }).click();
      const dialog = admin.getByRole("dialog");
      // The same password, so the other specs can still sign in as staff.
      await dialog.getByLabel("New password").fill(E2E_USERS.staff.password);
      await dialog.getByRole("button", { name: "Set password" }).click();
      await expect(admin.getByText(`New password set for ${E2E_USERS.staff.fullName}`)).toBeVisible();

      await staff.goto("/invoices");
      await expect(staff).toHaveURL(/\/login$/);
    } finally {
      // Set password makes staff choose their own on next sign-in; the other specs sign in as staff.
      const sql = testDb();
      await sql`update profiles set must_change_password = false where email = ${E2E_USERS.staff.email}`.finally(() => sql.end());
      await staffContext.close();
      await adminContext.close();
    }
  });

  test("a login the admin made chooses its own password before anything else opens", async ({ page, browser }) => {
    const email = `fresh-${Date.now()}@test.local`;
    const adminChose = "lamp-shade-pass-1";
    const ownChoice = "river-stone-pass-8";
    await login(page, "admin");
    await page.goto("/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill("Fresh Start");
    await dialog.getByLabel("Email", { exact: true }).fill(email);
    await dialog.getByLabel("Password", { exact: true }).fill(adminChose);
    await dialog.getByRole("button", { name: "Add user" }).click();
    await expect(page.getByRole("row").filter({ hasText: email })).toBeVisible();

    const other = await browser.newContext();
    try {
      const p = await other.newPage();
      const signIn = async (password: string) => {
        await p.goto("/login");
        await p.getByLabel("Email").fill(email);
        await p.getByLabel("Password").fill(password);
        await p.getByRole("button", { name: "Sign in" }).click();
      };
      await signIn(adminChose);
      await expect(p).toHaveURL(/\/password$/, { timeout: 60_000 });
      await expect(p.getByRole("heading", { name: "Choose your own password" })).toBeVisible();
      await p.goto("/invoices");
      await expect(p).toHaveURL(/\/password$/);

      await p.getByLabel("Current password").fill(adminChose);
      await p.getByLabel("New password", { exact: true }).fill("password1");
      await p.getByLabel("New password again").fill("password1");
      await p.getByRole("button", { name: "Save new password" }).click();
      await expect(p.getByText("This password is too common")).toBeVisible();

      await p.getByLabel("Current password").fill(adminChose);
      await p.getByLabel("New password", { exact: true }).fill(ownChoice);
      await p.getByLabel("New password again").fill(ownChoice);
      await p.getByRole("button", { name: "Save new password" }).click();
      await expect(p).toHaveURL(/\/dashboard$/, { timeout: 60_000 });

      // Anyone can change their password later from the sidebar.
      await p.getByRole("link", { name: "Change password" }).click();
      await expect(p.getByRole("heading", { name: "Change password" })).toBeVisible();
      await p.getByRole("button", { name: "Sign out" }).click();
      await expect(p).toHaveURL(/\/login$/);
      await signIn(ownChoice);
      await expect(p).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
    } finally {
      await other.close();
    }
  });

  test("a turned-off login can't sign in", async ({ page, browser }) => {
    const email = `off-${Date.now()}@test.local`;
    const password = "quiet-lamp-pass-1";
    await login(page, "admin");
    await page.goto("/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill("Turned Off");
    await dialog.getByLabel("Email", { exact: true }).fill(email);
    await dialog.getByLabel("Password", { exact: true }).fill(password);
    await dialog.getByRole("button", { name: "Add user" }).click();
    const row = page.getByRole("row").filter({ hasText: email });
    await row.getByRole("button", { name: "Turn off" }).click();
    await expect(row.getByText("Turned off")).toBeVisible();

    const other = await browser.newContext();
    try {
      const p = await other.newPage();
      await p.goto("/login");
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill(password);
      await p.getByRole("button", { name: "Sign in" }).click();
      await expect(p.getByText("This account is turned off. Ask the owner to turn it back on.")).toBeVisible();
    } finally {
      await other.close();
    }
  });
});
