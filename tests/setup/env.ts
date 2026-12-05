import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env.test", override: true, quiet: true });

process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-00";

// Tests never ask the online data-leak service; tests/services/password-policy.test.ts uses a fake.
process.env.PASSWORD_BREACH_CHECK = "off";
