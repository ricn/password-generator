import { CHUNK_SIZE, DEFAULT_CHARACTERS, MAX_COUNT } from "./settings.js";
import { template } from "./template.js";

const PAGE_SIZE = 50;

export class PasswordGenerator extends HTMLElement {
  #rows = [];
  #page = 0;
  #selected = -1;
  #worker;
  #busy = false;

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).append(template.content.cloneNode(true));
    this.#element("form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.#generate();
    });
    this.#element("#clear").onclick = () => {
      this.#clear();
      this.#announce("Password list cleared.");
      this.#element("#generate").focus();
    };
    this.#element("#save").onclick = () => this.#save();
    this.#element("#copy").onclick = () => this.#copy();
    this.#element("#cancel").onclick = () => this.#cancel();
    this.#element("#open").onclick = () => {
      this.#element("#open").hidden = true;
      this.#element(".window").hidden = false;
      this.#element("#count").focus();
    };
    this.#element("#default").onclick = () => {
      this.#element("#characters").value = DEFAULT_CHARACTERS;
      this.#error("");
      this.#announce("Default character set restored.");
    };
    this.#element("#prev").onclick = () => this.#goToPage(this.#page - 1);
    this.#element("#next").onclick = () => this.#goToPage(this.#page + 1);
    this.#element("#include-id").onchange = this.#element("#include-date").onchange = () => this.#renderList();
    this.#element("tbody").onclick = (event) => {
      const row = event.target.closest("tr");
      if (!row) return;
      this.#select(Number(row.dataset.index));
      this.#announce("Password selected.");
    };
    this.#element("form").oninput = () => this.#error("");
  }

  #element(selector) {
    return this.shadowRoot.querySelector(selector);
  }

  disconnectedCallback() {
    this.#clear();
  }

  #announce(message) {
    this.#element("#status").textContent = message;
  }

  #error(message) {
    const error = this.#element(".error");
    error.hidden = !message;
    error.textContent = message;
  }

  #setBusy(busy) {
    this.#busy = busy;
    this.#element("#generate").disabled = busy;
    this.#element("#generate span").textContent = busy ? "Generating…" : "Generate passwords";
    this.#element("#clear").disabled = busy || !this.#rows.length;
    this.#element("fieldset").disabled = busy;
  }

  #generate() {
    if (this.#busy) return;
    this.#error("");
    const count = this.#element("#count").valueAsNumber;
    if (this.#rows.length + count > MAX_COUNT) {
      this.#error(`The list holds ${MAX_COUNT.toLocaleString()} passwords. Choose a smaller batch or clear the list.`);
      return;
    }
    const startedAt = performance.now();
    this.#setBusy(true);
    try {
      this.#worker ??= new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      const worker = this.#worker;
      const length = this.#element("#length").valueAsNumber;
      const characters = this.#element("#characters").value;
      const date = new Date().toISOString().slice(0, 10);
      const pending = [];
      const requestChunk = () => worker.postMessage({
        count: Math.min(CHUNK_SIZE, count - pending.length), length, characters,
      });
      worker.onmessage = ({ data }) => {
        if (this.#worker !== worker) return;
        if (data.error) {
          this.#stopWorker();
          this.#error(data.error);
          return;
        }
        for (const password of data.passwords) pending.push({ password, date });
        if (pending.length < count) {
          requestChunk();
          return;
        }
        // Publish the complete batch together. Cancel and errors discard pending rows.
        const first = this.#rows.length;
        for (const row of pending) this.#rows.push(row);
        const elapsedMs = performance.now() - startedAt;
        pending.length = 0;
        worker.onmessage = null;
        this.#setBusy(false);
        this.#selected = first;
        this.#page = Math.floor(first / PAGE_SIZE);
        this.#renderList();
        this.#element("tr.selected")?.scrollIntoView({ block: "nearest", container: "nearest" });
        const duration = elapsedMs < 0.1 ? "<0.1" : elapsedMs.toLocaleString(undefined, {
          minimumFractionDigits: 1, maximumFractionDigits: 1,
        });
        const timing = this.#element("#timing");
        timing.textContent = `Generated ${count.toLocaleString()} ${count === 1 ? "password" : "passwords"} in ${duration} ms.`;
        timing.hidden = false;
        this.#announce(timing.textContent);
      };
      worker.onerror = () => {
        if (this.#worker !== worker) return;
        this.#stopWorker();
        this.#error("Could not load the password generator. Try generating again.");
      };
      requestChunk();
    } catch (error) {
      this.#stopWorker();
      this.#error(error.message);
    }
  }

  #stopWorker() {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#setBusy(false);
  }

  #clear() {
    this.#stopWorker();
    this.#rows = [];
    this.#element("#timing").hidden = true;
    this.#page = 0;
    this.#selected = -1;
    this.#error("");
    this.#announce("");
    this.#renderList();
  }

  #cancel() {
    if (this.#busy) {
      this.#stopWorker();
      this.#announce("Generation canceled.");
      this.#element("#generate").focus();
      return;
    }
    if (!this.dispatchEvent(new CustomEvent("password-generator-cancel", {
      bubbles: true, composed: true, cancelable: true,
    }))) return;
    this.#clear();
    this.#element("form").reset();
    this.#renderList();
    this.#element(".window").hidden = true;
    this.#element("#open").hidden = false;
    this.#element("#open").focus();
  }

  #goToPage(page) {
    this.#page = page;
    this.#renderList();
    this.#element(".scroll").scrollTop = 0;
  }

  #renderList() {
    const total = this.#rows.length;
    const showId = this.#element("#include-id").checked;
    const showDate = this.#element("#include-date").checked;
    this.#element("th.id-col").hidden = !showId;
    this.#element("th.date-col").hidden = !showDate;
    const body = this.#element("tbody");
    const fragment = document.createDocumentFragment();
    const start = this.#page * PAGE_SIZE;
    const end = Math.min(start + PAGE_SIZE, total);
    for (let index = start; index < end; index++) {
      const entry = this.#rows[index];
      const tr = document.createElement("tr");
      tr.dataset.index = index;
      if (showId) tr.insertCell().textContent = String(index + 1);
      const button = document.createElement("button");
      button.className = "row-password";
      button.type = "button";
      button.dir = "ltr";
      button.setAttribute("aria-label", `Select password ${index + 1}`);
      button.textContent = entry.password;
      tr.insertCell().append(button);
      if (showDate) tr.insertCell().textContent = entry.date;
      fragment.append(tr);
    }
    body.replaceChildren(fragment);
    this.#element("#total").textContent = total.toLocaleString();
    this.#element(".empty").hidden = total > 0;
    this.#element("#clear").disabled = this.#busy || !total;
    this.#element("#save").disabled = !total;
    this.#element(".pager").hidden = total <= PAGE_SIZE;
    this.#element("#range").textContent = `${(start + 1).toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()}`;
    this.#element("#prev").disabled = !start;
    this.#element("#next").disabled = end >= total;
    this.#select(this.#selected);
  }

  #select(index) {
    this.#selected = index;
    const entry = this.#rows[index];
    this.#element("#selected").value = entry?.password ?? "";
    this.#element("#copy").disabled = !entry;
    this.#element("#copy span").textContent = "Copy";
    for (const row of this.#element("tbody").rows) {
      const active = Number(row.dataset.index) === index;
      row.classList.toggle("selected", active);
      row.querySelector("button").setAttribute("aria-pressed", String(active));
    }
  }

  async #copy() {
    const entry = this.#rows[this.#selected];
    if (!entry) return;
    try {
      await navigator.clipboard.writeText(entry.password);
      if (this.#rows[this.#selected] !== entry) return;
      this.#error("");
      this.#element("#copy span").textContent = "Copied";
      this.#announce("Password copied.");
    } catch {
      if (this.#rows[this.#selected] !== entry) return;
      this.#element("#selected").focus();
      this.#element("#selected").select();
      this.#error("Clipboard access is unavailable. Use your device’s Copy command on the selected password.");
    }
  }

  #save() {
    const showId = this.#element("#include-id").checked;
    const showDate = this.#element("#include-date").checked;
    const parts = [];
    for (let start = 0; start < this.#rows.length; start += CHUNK_SIZE) {
      const rows = this.#rows.slice(start, start + CHUNK_SIZE);
      const lines = rows.map(({ password, date }, offset) => {
        const idColumn = showId ? `${start + offset + 1}\t` : "";
        const dateColumn = showDate ? `\t${date}` : "";
        return idColumn + password + dateColumn;
      });
      parts.push(new Blob([lines.join("\n"), "\n"]));
    }
    const blob = new Blob(parts, { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `passwords-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

if (!customElements.get("password-generator")) {
  customElements.define("password-generator", PasswordGenerator);
}
