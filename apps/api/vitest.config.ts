import { defineConfig } from "vitest/config";

// Each test file opens its own embedded Postgres, migrates and seeds it: on a busy computer that
// can take longer than vitest's default ten seconds.
export default defineConfig({
  // Raised on 22 Dec 2026 (the audit, H9): with the computer busy, 18 tests ran out of time at
  // 30 and 60 seconds and passed when run alone. A test that hangs still fails, only later.
  test: { hookTimeout: 240_000, testTimeout: 120_000 },
});
