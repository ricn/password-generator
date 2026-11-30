import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("direct API coalesces concurrent Wasm initialization and preserves Unicode text", async ({ page }) => {
  let loads = 0;
  page.on("request", req => { if (req.url().endsWith(".wasm")) loads++; });
  const results = await page.evaluate(async () => {
    const { generatePasswords } = await import("/password-generator/generator.js");
    return Promise.all([
      generatePasswords({ count: 1, length: 3, characters: "🔑🦀" }),
      generatePasswords({ count: 4, length: 6, characters: "<>!&" }),
    ]);
  });
  expect(loads).toBe(1);
  expect(results[0]).toHaveLength(1);
  expect(results[0][0]).toMatch(/^[🔑🦀]{3}$/u);
  expect(results[1]).toHaveLength(4);
  expect(results[1].every(p => /^[<>!&]{6}$/.test(p))).toBe(true);
});

test("API rejects malformed inputs before they can be coerced or truncated", async ({ page }) => {
  const accepted = await page.evaluate(async () => {
    const { generatePasswords } = await import("/password-generator/generator.js");
    const inputs = [
      { count: 0 }, { count: 1.5 }, { count: "2" }, { count: 2 ** 32 + 1 }, { count: 1_000_001 },
      { length: -1 }, { length: Infinity }, { length: NaN }, { length: 257 },
      { characters: "" }, { characters: "aaa" }, { characters: 12 }, { characters: "a\uD800b" },
      { characters: "a\tb" }, { characters: "a\nb" }, { characters: "🦀🔑".repeat(2100) },
    ];
    const results = await Promise.allSettled(inputs.map(options => generatePasswords(options)));
    return results.filter(result => result.status === "fulfilled").length;
  });
  expect(accepted).toBe(0);
});

test("missing Web Crypto fails closed", async ({ page }) => {
  const error = await page.evaluate(async () => {
    Object.defineProperty(Crypto.prototype, "getRandomValues", {
      value() { throw new Error("Entropy source disabled for test"); },
    });
    const { generatePasswords } = await import("/password-generator/generator.js");
    try {
      await generatePasswords();
      return null;
    } catch (error) {
      return error.message;
    }
  });
  expect(error).toContain("Secure randomness is unavailable");
});

test("a failed Wasm fetch can be retried on the same module", async ({ page }) => {
  await page.route("**/generator_bg.wasm", route => route.abort(), { times: 1 });
  const result = await page.evaluate(async () => {
    const { generatePasswords } = await import("/password-generator/generator.js");
    const first = await Promise.allSettled([generatePasswords()]);
    return [first[0].status, (await generatePasswords()).length];
  });
  expect(result).toEqual(["rejected", 20]);
});

test("multi-chunk Unicode batches support maximum length and a subsequent call", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { generatePasswords } = await import("/password-generator/generator.js");
    const batch = await generatePasswords({ count: 10_000, length: 256, characters: "🔑🦀" });
    const valid = batch.every(password => /^[🔑🦀]{256}$/u.test(password));
    const next = await generatePasswords({ count: 1, length: 8 });
    return { count: batch.length, valid, nextLength: next[0].length };
  });
  expect(result).toEqual({ count: 10_000, valid: true, nextLength: 8 });
});
