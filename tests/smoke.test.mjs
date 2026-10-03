/* Ada — smoke tests (node --test tests/smoke.test.mjs)
   Guards: offline knowledge answers, config integrity, versioned assets,
   the /Ada/ project-path 404 (regression: it used to redirect to the
   site root "/", which is a dead GitHub user-page 404), and the
   Escape-closes-settings keyboard handler. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

function loadWithWindow(files) {
  // window === the vm global, mirroring a browser (bare `ADA` in
  // config.js resolves through window, and `window.ADA_KB` lands globally)
  const sandbox = { console };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return sandbox;
}

test("offline knowledge base answers core topics and declines gibberish", () => {
  const w = loadWithWindow(["js/knowledge.js"]);
  assert.ok(w.ADA_KB && w.ADA_KB.size >= 10, "KB entries present");
  assert.match(w.ADA_KB.ask("what is Midnight?"), /NIGHT/);
  assert.match(w.ADA_KB.ask("how does staking work?"), /delegate/i);
  assert.match(w.ADA_KB.ask("what is an epoch?"), /432,000/);
  assert.equal(w.ADA_KB.ask("zqxjkvb flibberty"), null);
});

test("config: donation address, attribution and provider presets intact", () => {
  const w = loadWithWindow(["js/config.js"]);
  const cfg = w.ADA.CONFIG;
  assert.equal(
    cfg.donation.address,
    "addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v"
  );
  assert.equal(cfg.author.x, "https://x.com/kshot9000");
  assert.equal(cfg.author.xHandle, "@kshot9000");
  assert.equal(Object.keys(cfg.providers).length, 17);
  assert.equal(cfg.providers.local.needsKey, false);
  assert.match(cfg.priceApi, /^https:\/\/api\.coingecko\.com\//);
});

test("index.html: every css/js asset carries a ?v= cache key and og:url is set", () => {
  const html = read("index.html");
  const assets = [...html.matchAll(/(?:href|src)="(css\/[^"]+|js\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(assets.length >= 7, `expected 7+ assets, got ${assets.length}`);
  for (const a of assets) assert.match(a, /\?v=\d+$/, `unversioned asset: ${a}`);
  assert.match(html, /property="og:url" content="https:\/\/kshot3000\.github\.io\/Ada\/"/);
});

test("404.html stays inside the /Ada/ project path (never the dead site root)", () => {
  const html = read("404.html");
  assert.match(html, /url=\/Ada\//);
  assert.match(html, /href="\/Ada\/favicon\.svg"/);
  assert.match(html, /href="\/Ada\/"/);
  assert.doesNotMatch(html, /url=\/"|href="\/"/);
});

test("Escape closes the settings panel and restores aria-expanded", () => {
  const js = read("js/ada.js");
  assert.match(js, /e\.key === "Escape" && el\.settings\.classList\.contains\("open"\)/);
  assert.match(js, /el\.settingsToggle\.setAttribute\("aria-expanded", "false"\)/);
});

test("config: CardanoScan explorer link uses the canonical /address/ path", () => {
  const w = loadWithWindow(["js/config.js"]);
  const cfg = w.ADA.CONFIG;
  // Cardanoscan address pages live at /address/<addr> (singular) —
  // /addresses/ was a dead path, so the Support panel's "View on
  // CardanoScan" link and the `donate` reply both landed nowhere.
  assert.equal(cfg.donation.explorer, "https://cardanoscan.io/address/" + cfg.donation.address);
});

test("epoch topic states 432,000 slots (21,600 is the block count)", () => {
  const js = read("js/ada.js");
  assert.doesNotMatch(js, /21,600 slots/);
  assert.match(js, /432,000 slots of 1 second/);
});

/* Boot ada.js in a stub DOM with a preset localStorage and read back the
   settings fields boot fills from restored state. Regression guard for
   the persistence bug where state.keys/models were pre-seeded with only
   google/groq/openrouter and loadState() dropped every other provider's
   saved key + model on reload (the visitor kept their provider choice
   but silently lost the key, and Ada then refused to answer). */
function bootWithStorage(stored) {
  function makeEl(tag) {
    return {
      tagName: (tag || "div").toUpperCase(),
      value: "", textContent: "", innerHTML: "", className: "",
      style: {}, dataset: {}, children: [], scrollTop: 0, scrollHeight: 0,
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
        toggle(c, f) { if (f === undefined) f = !this._s.has(c); if (f) this._s.add(c); else this._s.delete(c); return f; },
        contains(c) { return this._s.has(c); },
      },
      setAttribute() {}, getAttribute() { return null; },
      addEventListener() {}, removeEventListener() {},
      appendChild(c) { this.children.push(c); return c; },
      querySelector() { return makeEl("div"); },
      focus() {}, remove() {}, select() {},
    };
  }
  const bySelector = new Map(), byId = new Map();
  let domReady = null;
  const sandbox = {
    console, setTimeout, clearTimeout, AbortController,
    setInterval: () => 0, clearInterval: () => {},
    fetch: () => Promise.reject(new Error("offline in test")),
    navigator: { onLine: true },
    location: { origin: "https://kshot3000.github.io" },
    localStorage: {
      _v: JSON.stringify(stored),
      getItem() { return this._v; },
      setItem(k, v) { this._v = v; },
      removeItem() { this._v = null; },
    },
    document: {
      readyState: "loading",
      querySelector(sel) { if (!bySelector.has(sel)) bySelector.set(sel, makeEl("div")); return bySelector.get(sel); },
      querySelectorAll() { return []; },
      getElementById(id) { if (!byId.has(id)) byId.set(id, makeEl("div")); return byId.get(id); },
      createElement(tag) { return makeEl(tag); },
      createDocumentFragment() { return makeEl("fragment"); },
      addEventListener(ev, fn) { if (ev === "DOMContentLoaded") domReady = fn; },
      head: makeEl("head"), body: makeEl("body"),
    },
    addEventListener() {},
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read("js/config.js"), ctx, { filename: "config.js" });
  vm.runInContext(read("js/ada.js"), ctx, { filename: "ada.js" });
  assert.ok(domReady, "boot handler registered");
  domReady();
  return bySelector;
}

test("saved key + model restore on reload for EVERY key provider, not just google/groq/openrouter", async () => {
  const els = bootWithStorage({
    provider: "cerebras",
    keys: { cerebras: "test-cerebras-key", google: "test-google-key" },
    models: { cerebras: "test-cerebras-model" },
    messages: [],
  });
  assert.equal(els.get("#provider-select").value, "cerebras");
  assert.equal(els.get("#key-input").value, "test-cerebras-key");
  assert.equal(els.get("#model-input").value, "test-cerebras-model");
  assert.match(els.get("#console-sub").textContent, /key ✓/);
  await new Promise((r) => setTimeout(r, 10)); // let the stubbed price fetch settle
});
