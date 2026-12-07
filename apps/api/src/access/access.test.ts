// The access catalogue (5 Dec 2026): every check in the code is in it, once. Changing who may do
// what is tested in admin.test.ts; the engine in engine.test.ts.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESS_ACTIONS, actionKey } from "./catalogue";

describe("the catalogue", () => {
  it("names every action the code checks, once", () => {
    const keys = ACCESS_ACTIONS.map((one) => one.key);
    expect(new Set(keys).size).toBe(keys.length);
    // Every allow(…, "what") in the code is in the catalogue (the roles are checked as they run).
    const words = new Set<string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith(".ts") && !name.endsWith(".test.ts") && !path.includes("access"))
          for (const found of readFileSync(path, "utf8").matchAll(/\ballow\([^;]*?,\s*"([^"]+)"\)/gs)) words.add(found[1] as string);
      }
    };
    walk(join(__dirname, ".."));
    const missing = [...words].filter((what) => !keys.includes(actionKey(what)));
    expect(missing).toEqual([]);
    expect(words.size).toBeGreaterThan(200);
  });
});
