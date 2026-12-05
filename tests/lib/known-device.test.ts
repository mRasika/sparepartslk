import { describe, expect, it } from "vitest";
import { isKnownDevice, rememberDevice } from "@/server/known-device";

const SECRET = "known-device-test-secret-0000000000";

describe("known device cookie", () => {
  it("remembers a login without holding its email", () => {
    const cookie = rememberDevice(undefined, "admin@shop.lk", SECRET);
    expect(cookie).not.toContain("admin");
    expect(isKnownDevice(cookie, "admin@shop.lk", SECRET)).toBe(true);
    expect(isKnownDevice(cookie, "other@shop.lk", SECRET)).toBe(false);
  });

  it("can't be made without the secret", () => {
    const forged = rememberDevice(undefined, "admin@shop.lk", "some-other-secret-00000000000000000");
    expect(isKnownDevice(forged, "admin@shop.lk", SECRET)).toBe(false);
  });

  it("keeps the newest five logins on a shared computer, without repeats", () => {
    let cookie: string | undefined;
    for (let i = 1; i <= 6; i++) cookie = rememberDevice(cookie, `user${i}@shop.lk`, SECRET);
    cookie = rememberDevice(cookie, "user3@shop.lk", SECRET);
    expect(cookie!.split(".")).toHaveLength(5);
    expect(isKnownDevice(cookie, "user1@shop.lk", SECRET)).toBe(false);
    for (const n of [2, 3, 4, 5, 6]) expect(isKnownDevice(cookie, `user${n}@shop.lk`, SECRET)).toBe(true);
  });

  it("ignores rubbish in the cookie", () => {
    expect(isKnownDevice("not a token..%%", "admin@shop.lk", SECRET)).toBe(false);
    expect(isKnownDevice(undefined, "admin@shop.lk", SECRET)).toBe(false);
    expect(rememberDevice("junk.%%.x", "admin@shop.lk", SECRET).split(".")).toHaveLength(1);
  });
});
