import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMMON_PASSWORDS } from "@/lib/common-passwords";
import { BREACHED, HAS_CONTEXT_WORD, passwordProblem, pwnedPasswords, TOO_COMMON } from "@/server/password-policy";

const who = { email: "nimal.perera@shop.lk", name: "Nimal Perera", businessName: "Lanka Auto Spares" };
const never = async () => false;

describe("passwordProblem", () => {
  it("accepts a long, uncommon password with nothing about the person in it", async () => {
    await expect(passwordProblem("green-ledger-river-42", who, { breached: never })).resolves.toBeNull();
  });

  it("keeps the length rules", async () => {
    await expect(passwordProblem("short1", who, { breached: never })).resolves.toBe("Use at least 8 characters");
    await expect(passwordProblem("a".repeat(73), who, { breached: never })).resolves.toBe("Use at most 72 characters");
  });

  it("refuses the 3000 most used passwords of 8+ characters, whatever the capitals", async () => {
    expect(COMMON_PASSWORDS.size).toBe(3000);
    for (const p of ["password", "12345678", "Password1", "QWERTYUIOP", "iloveyou"]) {
      await expect(passwordProblem(p, who, { breached: never })).resolves.toBe(TOO_COMMON);
    }
  });

  it("refuses the person's name, email name, the business name and the app's name", async () => {
    for (const p of ["nimal-2026-x", "PERERA-secure", "nimal.perera99", "lanka-counter-9", "my-spares-2026", "sparepartslk!!"]) {
      await expect(passwordProblem(p, who, { breached: never }), p).resolves.toBe(HAS_CONTEXT_WORD);
    }
  });

  it("ignores words shorter than 4 letters (a name like 'Ali' would ban too much)", async () => {
    await expect(passwordProblem("ali-counter-77", { name: "Ali", businessName: "AB Motors" }, { breached: never })).resolves.toBeNull();
  });

  it("refuses a password found in a data leak, and allows it when the check can't run", async () => {
    await expect(passwordProblem("green-ledger-river-42", who, { breached: async () => true })).resolves.toBe(BREACHED);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(passwordProblem("green-ledger-river-42", who, { breached: async () => null })).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

describe("pwnedPasswords", () => {
  afterEach(() => vi.unstubAllGlobals());

  const sha1 = (p: string) => createHash("sha1").update(p).digest("hex").toUpperCase();

  it("sends only the first 5 characters of the SHA-1, asks for padding, and finds the rest in the answer", async () => {
    const hash = sha1("green-ledger-river-42");
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      new Response(`0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:12\r\n`),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(pwnedPasswords("green-ledger-river-42")).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`);
    expect(url).not.toContain(hash.slice(5));
    expect((init?.headers as Record<string, string>)["Add-Padding"]).toBe("true");
  });

  it("treats padding lines (count 0) as not leaked", async () => {
    const hash = sha1("green-ledger-river-42");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`${hash.slice(5)}:0\r\n`)));
    await expect(pwnedPasswords("green-ledger-river-42")).resolves.toBe(false);
  });

  it("gives null when the service fails or can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("busy", { status: 503 })));
    await expect(pwnedPasswords("x-any-password")).resolves.toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(pwnedPasswords("x-any-password")).resolves.toBeNull();
  });
});
