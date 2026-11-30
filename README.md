# Rust WebAssembly password generator

An embeddable password generator with a standalone browser demo. It starts with the pictured defaults of 20 passwords, 16 characters, uppercase and lowercase letters, digits, and both ID and date enabled. Each click on **Generate passwords** appends a batch.

## Run the demo

Use stable Rust, Node.js 20 or later, npm, and Python 3. From the project directory, install the WebAssembly build tools once. The CLI version matches the Rust dependency in Cargo.toml.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm ci
npm run build
npm start
```

Open the [local demo](http://127.0.0.1:8080/). The build writes the release Wasm module and its JavaScript bindings into `web/password-generator/wasm/`.

## Embed the widget

Copy the entire built `web/password-generator/` directory into the host app's static assets. For example, if the directory is served at `/assets/password-generator/`, include these two lines in your page.

```html
<script type="module" src="/assets/password-generator/index.js"></script>
<password-generator></password-generator>
```

Serve the assets from the host app's origin over HTTPS or localhost, with the Wasm file served as `application/wasm`. The component loads its stylesheet, module worker, and Wasm relative to its own files. Each instance uses a shadow root and owns its list. The widget fits the host column. The standalone demo uses the same 720 px measure and locally served DM Sans as a [Mooseoft essay](https://mooseoft.com/essays/they-came-back-for-two-more/). The embed uses DM Sans when the host has loaded it and picks up Mooseoft’s CSS color variables.

- The caption below the list reports the last completed batch size and elapsed milliseconds on the reader’s device. It starts at Generate and stops when all rows are ready, including worker startup, Wasm loading when needed, and chunk transfers. List rendering is outside the measurement.
- **Characters** accepts custom symbols and Unicode. **Reset to default** restores the original alphanumeric character set.
- **ID** and **Date** toggle columns in both the displayed list and the downloaded file. IDs start at 1. Dates record the generation day in UTC.
- **Copy** copies the selected password. **Save list** downloads every row as plain text, one password per line. Enabled metadata columns are tab-separated in the order ID, password, date.
- **Clear list** removes all rows and keeps the current settings. **Cancel** stops an in-flight batch. While idle, it clears and closes the widget, leaving a button to reopen it. A host can handle the bubbling, cancelable `password-generator-cancel` event to provide its own dismissal behavior.
- The widget keeps results in memory until cleared, closed, removed, or reloaded. It sends no passwords to a server.

## Use the generator directly

```js
import { generatePasswords } from "/assets/password-generator/generator.js";

const passwords = await generatePasswords({
  count: 100,
  length: 24,
  characters: "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$",
});
```

The function returns a `Promise<string[]>`. All options are optional. Invalid settings and unavailable secure randomness reject the promise. The module initializes Wasm once and can run in a page or a module worker. The headless API executes on its caller's thread. The widget uses a dedicated worker.

A batch supports 1–1,000,000 passwords of 1–256 Unicode scalar values each. The character set accepts up to 16,384 UTF-8 bytes and requires at least two distinct characters. Duplicate characters have equal weight with characters that occur once. Control characters and line separators are rejected to keep plain-text exports unambiguous. The widget holds up to 1,000,000 passwords and renders 50 rows per page.

## Performance and tests

Rust reads cryptographic randomness in blocks of up to 8 KiB, rejects samples outside a whole multiple of the alphabet size, and preallocates its output buffer. The browser processes large batches in chunks of up to 8,192 passwords to bound temporary Wasm allocations and worker messages. The random source is Web Crypto. [getrandom WebAssembly backend](https://docs.rs/getrandom/latest/getrandom/#webassembly-support)

```sh
npx playwright install chromium
npm test
npm run bench
```

`npm test` runs the native Rust suite, rebuilds release Wasm, and exercises the widget and the headless API in Chromium. The tests cover sampling boundaries, Unicode, input validation, entropy and asset-loading failures, generation, selection, clipboard, all four export formats, pagination, cancellation, independent embeds, and narrow layouts. For Rust-only checks, run `cargo test --locked`.

The benchmark measures warmed headless API calls, including Web Crypto, Wasm execution and conversion into JavaScript strings. It reports the median of 11 timed groups. Initial download, worker startup, messaging and rendering are outside the measurement.
