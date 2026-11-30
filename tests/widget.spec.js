import { test, expect } from "@playwright/test";
import { readFile, stat } from "node:fs/promises";
import { DEFAULT_CHARACTERS } from "../web/password-generator/settings.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("starts empty, generates the pictured defaults and appends a custom batch", async ({ page }) => {
  await expect(page.getByLabel("Number of passwords")).toHaveValue("20");
  await expect(page.getByLabel("Password length")).toHaveValue("16");
  await expect(page.getByLabel("Characters", { exact: true })).toHaveValue(DEFAULT_CHARACTERS);
  await expect(page.getByRole("checkbox", { name: "ID" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Date" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Save list" })).toBeDisabled();
  await page.getByRole("button", { name: "Generate passwords" }).click();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(20);
  for (const password of await page.locator(".row-password").allTextContents()) {
    expect(password).toMatch(/^[A-Za-z0-9]{16}$/);
  }
  await page.getByLabel("Number of passwords").fill("2");
  await page.getByLabel("Password length").fill("5");
  await page.getByLabel("Characters", { exact: true }).fill("🦀🔑");
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(rows).toHaveCount(22);
  await expect(rows.last().locator("td").first()).toHaveText("22");
  await expect(rows.last().getByRole("button")).toHaveText(/^[🦀🔑]{5}$/u);
  await page.getByRole("button", { name: "Reset to default" }).click();
  await expect(page.getByLabel("Characters", { exact: true })).toHaveValue(DEFAULT_CHARACTERS);
  await page.getByRole("button", { name: "Clear list" }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByLabel("Selected password")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeDisabled();
  await expect(page.getByLabel("Password length")).toHaveValue("5");
});

test("shows elapsed milliseconds for the entire last completed batch", async ({ page }) => {
  const timing = page.locator("#timing");
  const count = page.getByLabel("Number of passwords");
  const generate = page.getByRole("button", { name: "Generate passwords" });
  await expect(timing).toBeHidden();
  // Advance a monotonic test clock for each real chunk sent to the worker.
  await page.evaluate(() => {
    let now = 100;
    performance.now = () => now;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      now += 8.5;
      return post.apply(this, args);
    };
  });
  await count.fill("9000");
  await generate.click();
  await expect(timing).toBeVisible();
  await expect(timing).toHaveText("Generated 9,000 passwords in 17.0 ms.");
  await count.fill("1");
  await generate.click();
  await expect(timing).toHaveText("Generated 1 password in 8.5 ms.");
  await page.getByLabel("Characters", { exact: true }).fill("a");
  await generate.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(timing).toHaveText("Generated 1 password in 8.5 ms.");
  await page.getByRole("button", { name: "Clear list" }).click();
  await expect(timing).toBeHidden();
});

test("selection copies only the password to the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Generate passwords" }).click();
  const second = page.getByRole("button", { name: "Select password 2", exact: true });
  await second.click();
  const value = await second.textContent();
  await expect(page.getByLabel("Selected password")).toHaveValue(value);
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value);
});

test("plain text export follows the visible ID and date settings", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-01T15:30:00Z"));
  await page.getByLabel("Number of passwords").fill("3");
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(page.locator(".row-password")).toHaveCount(3);
  const passwords = await page.locator(".row-password").allTextContents();
  for (const [id, date] of [[true, true], [false, true], [true, false], [false, false]]) {
    await page.getByRole("checkbox", { name: "ID" }).setChecked(id);
    await page.getByRole("checkbox", { name: "Date" }).setChecked(date);
    await expect(page.getByRole("columnheader")).toHaveCount(1 + Number(id) + Number(date));
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save list" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("passwords-2026-06-01.txt");
    const text = await readFile(await download.path(), "utf8");
    expect(text).toBe(passwords.map((password, i) =>
      [id && String(i + 1), password, date && "2026-06-01"].filter(Boolean).join("\t")
    ).join("\n") + "\n");
  }
});

test("reports invalid alphabets, preserves prior results and allows retry", async ({ page }) => {
  const generate = page.getByRole("button", { name: "Generate passwords" });
  await generate.click();
  await expect(page.locator("tbody tr")).toHaveCount(20);
  await page.getByLabel("Characters", { exact: true }).fill("aaaa");
  await generate.click();
  await expect(page.getByRole("alert")).toContainText("at least two");
  await expect(page.locator("tbody tr")).toHaveCount(20);
  await page.getByRole("button", { name: "Reset to default" }).click();
  await generate.click();
  await expect(page.locator("tbody tr")).toHaveCount(40);
});

test("paginates and exports a million passwords and refuses one additional row", async ({ page }) => {
  const countInput = page.getByLabel("Number of passwords");
  await countInput.fill("1000001");
  expect(await countInput.evaluate(input => input.validity.rangeOverflow)).toBe(true);
  await countInput.fill("1000000");
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(page.locator("#range")).toHaveText("1–50 of 1,000,000");
  await expect(page.locator("tbody tr")).toHaveCount(50);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator("#range")).toHaveText("51–100 of 1,000,000");
  await expect(page.getByRole("button", { name: "Select password 51", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(page.locator("#range")).toHaveText("1–50 of 1,000,000");
  await page.getByRole("checkbox", { name: "ID" }).uncheck();
  await page.getByRole("checkbox", { name: "Date" }).uncheck();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save list" }).click();
  const file = await (await downloaded).path();
  // Each ASCII password contributes 16 bytes plus one newline.
  expect((await stat(file)).size).toBe(17_000_000);
  await countInput.fill("1");
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(page.getByRole("alert")).toContainText("clear the list");
});

test("a failed later chunk preserves the previously committed list", async ({ page }) => {
  const generate = page.getByRole("button", { name: "Generate passwords" });
  await generate.click();
  await expect(page.locator("tbody tr")).toHaveCount(20);
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    let requests = 0;
    Worker.prototype.postMessage = function (options) {
      // Make the second chunk fail Rust validation after the first one succeeded.
      if (++requests === 2) options = { ...options, characters: "x" };
      return post.call(this, options);
    };
  });
  await page.getByLabel("Number of passwords").fill("20000");
  await generate.click();
  await expect(page.getByRole("alert")).toContainText("at least two");
  await expect(page.locator("#total")).toHaveText("20");
  await page.getByLabel("Number of passwords").fill("1");
  await generate.click();
  await expect(page.locator("#total")).toHaveText("21");
});

test("two embedded instances work independently and idle Cancel can be handled by the host", async ({ page }) => {
  await page.evaluate(() => document.body.append(document.createElement("password-generator")));
  const [first, second] = await page.locator("password-generator").all();
  await first.getByRole("button", { name: "Generate passwords" }).click();
  await expect(first.locator("tbody tr")).toHaveCount(20);
  await expect(second.locator("tbody tr")).toHaveCount(0);
  await page.evaluate(() => document.addEventListener("password-generator-cancel", e => e.preventDefault(), { once: true }));
  await first.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(first.locator("tbody tr")).toHaveCount(20);
  await first.getByRole("button", { name: "Cancel", exact: true }).click();
  await first.getByRole("button", { name: "Open password generator" }).click();
  await expect(first.locator("tbody tr")).toHaveCount(0);
  await expect(second.getByRole("button", { name: "Generate passwords" })).toBeVisible();
});

test("cancel interrupts a pending generation and allows a fresh batch", async ({ page, context }) => {
  let started;
  const loading = new Promise(resolve => { started = resolve; });
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await context.route("**/generator_bg.wasm", async route => {
    started();
    await hold;
    await route.continue().catch(() => {}); // Worker may already have terminated.
  }, { times: 1 });
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await loading;
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  release();
  await expect(page.locator("#timing")).toBeHidden();
  await expect(page.getByRole("button", { name: "Generate passwords" })).toBeEnabled();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(20);
});

test("fits a narrow host container and still generates", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByRole("heading", { name: "Password generator", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Generate passwords" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
