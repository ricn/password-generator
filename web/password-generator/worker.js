import { generatePasswords } from "./generator.js";

self.onmessage = async ({ data }) => {
  try {
    const passwords = await generatePasswords(data);
    self.postMessage({ passwords });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
