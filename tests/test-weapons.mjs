import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";
import {
  ALL_TARGETS, ALL_WEAPONS, AXE, KNIGHT, LONGSWORD, WeaponType, attackMetrics, weaponById,
} from "chivalry2-weapons";

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const name = "chivalry2-weapons";
const installed = `node_modules/${name}`;
const pin = readJson("../package.json").dependencies[name];
assert.match(pin, /^git\+https:\/\/github\.com\/aurelio-santana\/chivalry2-weapons\.git#[0-9a-f]{40}$/);
const lock = readJson("../package-lock.json").packages;
assert.equal(lock[""].dependencies[name], pin);
const actual = readJson("../node_modules/.package-lock.json").packages[installed];
const manifest = readJson(`../${installed}/package.json`);
for (const entry of [lock[installed], actual]) {
  // npm may normalize the GitHub URL to SSH in its installation metadata.
  assert.equal(entry.resolved.replace("git+ssh://git@", "git+https://"), pin);
  assert.equal(entry.version, manifest.version);
}
const root = new URL(`../${installed}/`, import.meta.url);
assert.equal(import.meta.resolve(name), new URL("dist/index.js", root).href);
assert.equal(manifest.types, "./dist/index.d.ts");
assert.ok(readFileSync(new URL(manifest.types, root)).length);

const files = readdirSync(new URL("dist/weapons/", root)).filter(file => file.endsWith(".json"));
assert.equal(files.length, 44);
assert.equal(ALL_WEAPONS.length, files.length);
const profiles = files.map(file => readJson(`../${installed}/dist/weapons/${file}`));
assert.equal(new Set(profiles.map(profile => profile.id)).size, files.length);
for (const profile of profiles) {
  assert.deepEqual(weaponById(profile.id), profile);
}

const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { disabled: true },
  appType: "custom",
});
try {
  const { default: presets } = await server.ssrLoadModule("/src/components/weapon_presets.ts");
  const { METRIC_MAP } = await server.ssrLoadModule("/src/metrics.ts");
  assert.equal(presets.size, 31);
  for (const [label, members] of presets) {
    assert.ok(members.every(weapon => ALL_WEAPONS.includes(weapon)), label);
  }
  assert.ok(presets.get(WeaponType.SWORD).includes(LONGSWORD));
  assert.equal(METRIC_MAP.get("sld").generate(AXE, KNIGHT, 3, 1), 187.5);

  // Compare single-target melee attacks without making assumptions about cleave.
  const swings = { s: "slash", o: "overhead", st: "stab" };
  const fields = { d: "totalDamage", htk: "hitsToKill", sd: "totalStaminaDamage" };
  let comparisons = 0;
  for (const weapon of ALL_WEAPONS) {
    for (const target of ALL_TARGETS) {
      for (const [prefix, swing] of Object.entries(swings)) {
        for (const strength of ["light", "heavy"]) {
          const expected = attackMetrics(weapon, { swing, strength }, target);
          for (const [suffix, field] of Object.entries(fields)) {
            const id = prefix + strength[0] + suffix;
            const value = METRIC_MAP.get(id).generate(weapon, target, 1, 1);
            assert.equal(value, expected[field], `${weapon.name}, ${target.characterClass}, ${id}`);
            comparisons++;
          }
        }
      }
    }
  }
  assert.equal(comparisons, 3960);
  console.log(`${pin} — ${files.length} weapons, ${presets.size} presets, ${comparisons} metric comparisons passed.`);
} finally {
  await server.close();
}
