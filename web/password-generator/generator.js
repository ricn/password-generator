// Headless ES module. Also used by the widget's dedicated worker.
import init, { generateBatch } from "./wasm/generator.js";

import { CHUNK_SIZE, DEFAULT_CHARACTERS, MAX_COUNT, MAX_LENGTH } from "./settings.js";

let initialized;

/** Generate a batch using Web Crypto. Length counts Unicode scalar values. */
export async function generatePasswords({ count = 20, length = 16, characters = DEFAULT_CHARACTERS } = {}) {
  // Check before wasm-bindgen converts numbers to unsigned 32-bit integers.
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new RangeError(`Choose between 1 and ${MAX_COUNT} passwords.`);
  }
  if (!Number.isInteger(length) || length < 1 || length > MAX_LENGTH) {
    throw new RangeError(`Choose a password length between 1 and ${MAX_LENGTH}.`);
  }
  if (typeof characters !== "string" || !characters.isWellFormed()) {
    throw new TypeError("Enter a valid Unicode character set.");
  }
  if (characters.length > 16_384) {
    throw new RangeError("Use at most 16384 UTF-8 bytes in the character set.");
  }

  initialized ??= init().catch((error) => {
    initialized = undefined;
    throw error;
  });
  await initialized;
  try {
    const passwords = [];
    for (let start = 0; start < count; start += CHUNK_SIZE) {
      const size = Math.min(CHUNK_SIZE, count - start);
      const chunk = generateBatch(size, length, characters).split("\n");
      if (size === count) return chunk;
      passwords.push(...chunk);
    }
    return passwords;
  } catch (error) {
    throw new Error(String(error));
  }
}
