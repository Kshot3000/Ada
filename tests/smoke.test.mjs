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
