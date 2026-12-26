import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";
import {
  ALL_TARGETS, ALL_WEAPONS, AVERAGE, AXE, CANDELABRA, DAGGER, FISTS, KNIGHT, LONGSWORD,
  WeaponType, attackMetrics, weaponById,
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
  const { METRIC_MAP, METRICS, abilityLabels } = await server.ssrLoadModule("/src/metrics.ts");
  assert.equal(presets.size, 31);
  for (const [label, members] of presets) {
    assert.ok(members.every(weapon => ALL_WEAPONS.includes(weapon)), label);
  }
  assert.ok(presets.get(WeaponType.SWORD).includes(LONGSWORD));
  assert.equal(METRIC_MAP.get("sld").generate(AXE, KNIGHT, 3, 1), 187.5);

  const actions = new Map([
    ["sp", "special"], ["la", "sprintAttack"], ["sc", "sprintCharge"], ["t", "throw"],
  ]);
  for (const [prefix, swing] of Object.entries({ s: "slash", o: "overhead", st: "stab" })) {
    for (const strength of ["light", "heavy"]) {
      actions.set(prefix + strength[0], { swing, strength });
    }
  }
  const fields = { d: "totalDamage", htk: "hitsToKill", sd: "totalStaminaDamage" };
  let comparisons = 0;
  for (const weapon of ALL_WEAPONS) {
    for (const target of ALL_TARGETS) {
      for (const [prefix, action] of actions) {
        for (const targetCount of [1, 3]) {
          for (const horsebackMultiplier of [1, 1.25]) {
            const expected = attackMetrics(weapon, action, target, { targetCount, horsebackMultiplier });
            for (const [suffix, field] of Object.entries(fields)) {
              const metric = METRIC_MAP.get(prefix + suffix);
              const value = metric.generate(weapon, target, targetCount, horsebackMultiplier);
              assert.equal(value, expected?.[field], `${weapon.name}, ${target.characterClass}, ${metric.idString}`);
              comparisons++;
            }
          }
        }
      }
    }
  }
  assert.equal(comparisons, 26400);

  const read = (id, weapon, count = 1) => METRIC_MAP.get(id).generate(weapon, AVERAGE, count, 1);
  assert.equal(read("sld", DAGGER, 3), 30);
  assert.equal(read("slsd", DAGGER, 3), 9);
  assert.equal(read("lahtk", CANDELABRA), undefined);
  assert.equal(read("sphtk", FISTS), undefined);
  assert.equal(read("jabrl", LONGSWORD), 250);
  assert.equal(read("jabd", LONGSWORD, 3), undefined);
  assert.equal(read("jabhtk", LONGSWORD, 3), read("jabhtk", LONGSWORD));
  assert.equal(read("spearChargerl", CANDELABRA), 500);
  assert.equal(METRIC_MAP.has("spearCharged"), false);
  const { default: categories } = await server.ssrLoadModule("/src/components/category_presets.ts");
  assert.equal(METRIC_MAP.size, 192);
  assert.equal(new Set(METRICS.map(m => m.label)).size, METRICS.length);
  assert.ok(categories.get("Special").every(m => m.id[0] === "sp"));
  for (const [key, label] of Object.entries(abilityLabels)) {
    assert.ok(categories.get(label).length > 0);
    assert.deepEqual(categories.get(label), METRICS.filter(m => m.id[0] === key));
  }

  // A missing phase must neither lower the mean nor mask an explicit zero.
  const withWindups = (...values) => {
    const weapon = structuredClone(AXE);
    ["slash", "overhead", "stab"].forEach((key, i) => { weapon.attacks[key].light.windup = values[i]; });
    return weapon;
  };
  assert.equal(read("alw", withWindups(0, -1, 200)), 100);
  assert.equal(read("alw", withWindups(-1, -1, -1)), undefined);

  const { generateMetrics, metricRanges, generateNormalizedChartData } = await server.ssrLoadModule("/src/data.ts");
  const metrics = ["sdn", "spearChargerl", "jabd"].map(id => METRIC_MAP.get(id));
  const ranges = metricRanges(metrics, ALL_WEAPONS, AVERAGE, 3, 1);
  const rows = generateMetrics(metrics, [CANDELABRA, LONGSWORD], 3, 1, AVERAGE);
  assert.deepEqual(ranges.get(metrics[0].label), { min: 0, max: 10 });
  assert.equal(ranges.has(metrics[2].label), false);
  const chart = generateNormalizedChartData(ranges, rows, false);
  assert.deepEqual(chart.datasets.map(d => d.data), [[0, 0.5, null], [0, null, null]]);
  console.log(`${pin} — ${files.length} weapons, ${presets.size} presets, ${comparisons} metric comparisons passed.`);
} finally {
  await server.close();
}
