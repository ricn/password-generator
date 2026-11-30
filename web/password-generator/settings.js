export const DEFAULT_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const MAX_COUNT = 1_000_000;
export const MAX_LENGTH = 256;

// At most 8 MiB of UTF-8 password data per Wasm call or worker message.
export const CHUNK_SIZE = 8192;
