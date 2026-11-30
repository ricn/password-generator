import { test } from "@playwright/test";

test("warmed Chromium Wasm generation, including Web Crypto and JS decoding", async ({ page, browser }) => {
  await page.goto("/");
  const results = await page.evaluate(async () => {
    const { generatePasswords } = await import("/password-generator/generator.js");
    const results = [];
    for (const [count, iterations] of [[20, 500], [1000, 30], [10_000, 5]]) {
      const options = { count, length: 16 };
      for (let i = 0; i < 10; i++) await generatePasswords(options);
      const samples = [];
      for (let sample = 0; sample < 11; sample++) {
        const start = performance.now();
        for (let i = 0; i < iterations; i++) await generatePasswords(options);
        samples.push((performance.now() - start) / iterations);
      }
      samples.sort((a, b) => a - b);
      results.push({ passwords: count, median_ms_per_batch: samples[5].toFixed(3) });
    }
    return results;
  });
  console.log(`Chromium ${browser.version()}, 16 alphanumeric characters per password`);
  console.table(results);
});
