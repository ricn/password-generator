import { DEFAULT_CHARACTERS, MAX_COUNT, MAX_LENGTH } from "./settings.js";

const paths = {
  key: '<circle cx="8" cy="9" r="5"/><path d="m12 12 8 8h3v-3l-2-2h-3v-3h-3"/><path d="M6.8 7.7h.1"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/><path d="M8 14h.1m3.8 0h.1m3.8 0h.1" stroke-width="2.6"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7z"/>',
};
const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;

export const template = document.createElement("template");
template.innerHTML = `
  <link rel="stylesheet" href="${new URL("./styles.css", import.meta.url).href}">
  <section class="window" aria-labelledby="title">
    <header class="titlebar">
      <span class="app-icon">${icon("key")}</span>
      <h2 id="title">Password generator</h2>
    </header>
    <div class="workspace">
      <div class="list-toolbar">
        <div class="list-title"><h3>Password list</h3><output id="total" aria-label="Total passwords" aria-live="off">0</output></div>
        <div class="list-actions">
          <button id="clear" type="button" disabled>${icon("trash")} Clear list</button>
          <button id="save" type="button" disabled>${icon("save")} Save list</button>
        </div>
      </div>
      <div class="sheet">
        <div class="scroll" tabindex="-1">
          <table aria-label="Generated passwords">
            <thead><tr><th class="id-col" scope="col">ID</th><th scope="col">Password</th><th class="date-col" scope="col" title="Date generated (UTC)">Date</th></tr></thead>
            <tbody></tbody>
          </table>
          <div class="empty">
            ${icon("file")}
            <p>No passwords yet</p>
            <span>Generate a batch to see it here.</span>
          </div>
        </div>
        <div class="pager" hidden>
          <button type="button" id="prev" aria-label="Previous page">←</button>
          <span id="range"></span>
          <button type="button" id="next" aria-label="Next page">→</button>
        </div>
        <div class="selection">
          <input id="selected" aria-label="Selected password" dir="ltr" readonly placeholder="Select a password to copy">
          <button type="button" id="copy" disabled>${icon("copy")} <span>Copy</span></button>
        </div>
      </div>
      <p id="timing" hidden></p>
      <form>
        <fieldset>
          <legend>Generation settings</legend>
          <div class="settings-grid">
            <label for="count">Number of passwords<input id="count" type="number" min="1" max="${MAX_COUNT}" step="1" value="20" required></label>
            <label for="length">Password length<input id="length" type="number" min="1" max="${MAX_LENGTH}" step="1" value="16" required></label>
            <div class="metadata" role="group" aria-labelledby="metadata-label">
              <span id="metadata-label">Include in list</span>
              <div class="checks">
                <label><input type="checkbox" id="include-id" checked> ID</label>
                <label><input type="checkbox" id="include-date" checked> Date</label>
              </div>
            </div>
          </div>
          <div class="character-header"><label for="characters">Characters</label><button type="button" id="default" class="text-button">${icon("reset")} Reset to default</button></div>
          <input id="characters" type="text" value="${DEFAULT_CHARACTERS}" maxlength="16384" spellcheck="false" autocapitalize="off" autocomplete="off" dir="ltr" required>
        </fieldset>
        <p class="error" role="alert" hidden></p>
        <div class="footer">
          <button type="button" id="cancel">Cancel</button>
          <button type="submit" id="generate" class="primary">${icon("bolt")} <span>Generate passwords</span></button>
        </div>
      </form>
      <span id="status" class="sr-only" role="status"></span>
    </div>
  </section>
  <button type="button" id="open" class="primary" hidden>${icon("key")} Open password generator</button>
`;
