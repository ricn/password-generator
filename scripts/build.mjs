import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: "inherit" });
run("cargo", ["build", "--lib", "--locked", "--release", "--target", "wasm32-unknown-unknown"]);
const metadata = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--no-deps"], { cwd: root }));
run("wasm-bindgen", [
  metadata.target_directory + "/wasm32-unknown-unknown/release/password_generator.wasm",
  "--remove-name-section", "--remove-producers-section",
  "--target", "web", "--out-dir", "web/password-generator/wasm", "--out-name", "generator",
]);
