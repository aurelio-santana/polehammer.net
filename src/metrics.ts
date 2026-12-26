import { ALL_WEAPONS, AVERAGE, attackMetrics, type AttackSelection, type Swing, type Target, type Weapon } from "chivalry2-weapons";

type GenerateMetricValue = (w: Weapon, t: Target, numTargets: number, horsebackDamageMult: number) => number | undefined;

export type Range = { min: number; max: number; };

// Negative markers remain in the source profiles, outside the comparison scale.
function available(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

export class Metric {
  id: string[];
  idString: string;
  label: string;
  higherIsBetter: boolean;
  generate: GenerateMetricValue;

  constructor(id: string[], label: string, higherIsBetter: boolean, generate: GenerateMetricValue) {
    this.id = id;
    this.label = label;
    this.higherIsBetter = higherIsBetter;
    this.generate = (...args) => {
      const value = generate(...args);
      return available(value) ? value : undefined;
    };

    this.idString = id.join("");
  }

  getMinMax(weapons: Weapon[], t: Target, numTargets: number, horsebackDamageMult: number): Range | undefined {
    const values = weapons.map(w => this.generate(w, t, numTargets, horsebackDamageMult)).filter(available);
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : undefined;
  }
}

function averageMetric(id: string[], label: string, metrics: Metric[]): Metric {
  const [, ...idSuffix] = id;
  const validMetrics = metrics.filter(m => m.id.slice(-idSuffix.length).join(".") == idSuffix.join("."));

  return new Metric(
    id,
    label,
    validMetrics.every(m => m.higherIsBetter),
    (w, t, numTargets, horsebackDamageMult) => {
      const values = validMetrics.map(m => m.generate(w, t, numTargets, horsebackDamageMult)).filter(available);
      return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;
    }
  );
}

function attackStats(id: string[], label: string, selection: AttackSelection): Metric[] {
  const getAttack = (w: Weapon) => typeof selection === "string"
    ? w.attacks[selection] : w.attacks[selection.swing][selection.strength];
  const output = (field: "totalDamage" | "hitsToKill" | "totalStaminaDamage"): GenerateMetricValue =>
    (weapon, target, targetCount, horsebackMultiplier) =>
      attackMetrics(weapon, selection, target, { targetCount, horsebackMultiplier })?.[field];

  return [
    new Metric(id.concat("d"), `Damage - ${label}`, true, output("totalDamage")),
    new Metric(id.concat("htk"), `Hits To Kill - ${label}`, false, output("hitsToKill")),
    new Metric(id.concat("sd"), `Stamina Damage - ${label}`, true, output("totalStaminaDamage")),
    new Metric(id.concat(["w"]), `Windup - ${label}`, false, (w) => getAttack(w)?.windup),
    new Metric(id.concat(["rp"]), `Riposte - ${label}`, false, (w) => getAttack(w)?.riposte),
    new Metric(id.concat(["rl"]),`Release - ${label}`, true, (w) => getAttack(w)?.release),
    new Metric(id.concat(["rc"]),`Recovery - ${label}`, false, (w) => getAttack(w)?.recovery),
    new Metric(id.concat(["t"]), `Thwack - ${label}`, false, (w) => getAttack(w)?.thwack),
    new Metric(id.concat(["c"]), `Combo - ${label}`, false, (w) => getAttack(w)?.combo),
    new Metric(id.concat(["h"]), `Holding - ${label}`, false, (w) => getAttack(w)?.holding),
    new Metric(id.concat(["tls"]), `Turn Limit Strength - ${label}`, false, (w) => getAttack(w)?.turnLimitStrength),
  ];
}

function generateRangeMetrics(id: string[], label: string, getSwing: (w: Weapon) => Swing) {
  return [
    new Metric(id.concat("r"), `Range - ${label}`, true, w => getSwing(w).range),
    new Metric(id.concat("ar"), `Alt Range - ${label}`, true, w => getSwing(w).altRange),
  ];
}

const baseMetrics = [
  new Metric(["sdn"], "Stamina Damage Negation", true, w => w.staminaDamageNegation ?? 0),

  ...attackStats(["s", "l"], "Slash (Light)", { swing: "slash", strength: "light" }),
  ...attackStats(["s", "h"], "Slash (Heavy)", { swing: "slash", strength: "heavy" }),
  ...generateRangeMetrics(["s"], "Slash", w => w.attacks.slash),

  ...attackStats(["o", "l"], "Overhead (Light)", { swing: "overhead", strength: "light" }),
  ...attackStats(["o", "h"], "Overhead (Heavy)", { swing: "overhead", strength: "heavy" }),
  ...generateRangeMetrics(["o"], "Overhead", w => w.attacks.overhead),

  ...attackStats(["st", "l"], "Stab (Light)", { swing: "stab", strength: "light" }),
  ...attackStats(["st", "h"], "Stab (Heavy)", { swing: "stab", strength: "heavy" }),
  ...generateRangeMetrics(["st"], "Stab", w => w.attacks.stab),

  ...attackStats(["sp"], "Special", "special"),
  ...attackStats(["la"], "Leaping Strike", "sprintAttack"),
  ...attackStats(["sc"], "Sprint Charge", "sprintCharge"),
  ...attackStats(["t"], "Throw", "throw"),
];

// Average the calculated swings because their cleave rules can differ.
const averageAttackMetrics = [
  averageMetric(["a", "l", "d"], "Damage - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "htk"], "Hits To Kill - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "sd"], "Stamina Damage - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "w"], "Windup - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "rp"], "Riposte - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "rl"], "Release - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "rc"], "Recovery - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "t"], "Thwack - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "c"], "Combo - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "h"], "Holding - Average (Light)", baseMetrics),
  averageMetric(["a", "l", "tls"], "Turn Limit Strength - Average (Light)", baseMetrics),
  
  averageMetric(["a", "h", "d"], "Damage - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "htk"], "Hits To Kill - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "sd"], "Stamina Damage - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "w"], "Windup - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "rp"], "Riposte - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "rl"], "Release - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "rc"], "Recovery - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "t"], "Thwack - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "c"], "Combo - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "h"], "Holding - Average (Heavy)", baseMetrics),
  averageMetric(["a", "h", "tls"], "Turn Limit Strength - Average (Heavy)", baseMetrics),

  averageMetric(["a", "r"], "Range - Average", baseMetrics),
  averageMetric(["a", "ar"], "Alt Range - Average", baseMetrics)
]

// Offer a field only if at least one catalog weapon can supply it.
export const abilityLabels = {
  jab: "Jab",
  shove: "Shove",
  sprintShove: "Sprint Shove",
  horseSpecial: "Horse Special",
  spearPlant: "Spear Plant",
  spearCharge: "Spear Charge",
  headbutt: "Headbutt",
  fistSpecial: "Fist Special",
} as const;

const abilityMetrics = (Object.keys(abilityLabels) as (keyof typeof abilityLabels)[]).flatMap(key =>
  attackStats([key], abilityLabels[key], key).filter(metric =>
    ALL_WEAPONS.some(w => metric.generate(w, AVERAGE, 1, 1) !== undefined)
  )
);

export const METRICS: Metric[] = [
  ...baseMetrics,
  ...averageAttackMetrics,
  ...abilityMetrics,
];

export const METRIC_MAP = new Map<string, Metric>();
METRICS.forEach(m => METRIC_MAP.set(m.idString, m));

let acc: string[] = []
METRICS.map(m => m.idString).forEach((cur) => {
  if(acc.indexOf(cur) == -1) {
    acc.push(cur);
  } else {
    throw new Error(`Duplicate metric id: ${cur}`);
  }
})
