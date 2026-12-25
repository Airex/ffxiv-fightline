import { Holders } from "../Holders";
import {
  AbilityType,
  DamageType,
  IEffectVisitor,
  IMitigator,
  MitigationCalculateContext,
  MitigationVisitorContext,
} from "../Models";
import { baseHeal } from "./jobValues";
import { critMultiplier, isCriticalUse } from "./critical";
import { MitigationForAttack, emptyVisitorContextFunction } from "./types";

export type HealIncreaseContainer = {
  outgoingModifier?: number;
  incomingModifier?: number;
};

type MitigationSum = {
  absorbed: number;
  mitigation: number;
  hpIncrease?: number;
};

/** One shield on one player, as it is when it is put on. */
export type ShieldPart = {
  /** The use and status it comes from: the same for this shield at every hit. */
  key: string;
  /** When it was put on, ms. */
  start: number;
  /** When it runs out, ms. */
  end: number;
  amount: number;
  /** How many times a new one is put on when a hit uses it up (Haima), see ShieldTracker. */
  renewals?: number;
};

export class HealIncreaseVisitor implements IEffectVisitor {
  public Values: Record<string, HealIncreaseContainer> = {};

  constructor(private holders: Holders) {}

  accept(mitigator: IMitigator, context: MitigationCalculateContext): void {
    const self = this;
    const addOutgoingHeal = (target: string, value: number) => {
      self.Values[target] = self.Values[target] || {};
      self.Values[target].outgoingModifier =
        self.Values[target].outgoingModifier || 1;
      self.Values[target].outgoingModifier *= 1 + value / 100;
    };
    const addIncomingHeal = (target: string, value: number) => {
      self.Values[target] = self.Values[target] || {};
      self.Values[target].incomingModifier =
        self.Values[target].incomingModifier || 1;
      self.Values[target].incomingModifier *= 1 + value / 100;
    };

    mitigator.apply({
      ...emptyVisitorContextFunction,
      ...context,
      addHealIncreaseForTarget(value: number): void {
        addOutgoingHeal(context.targetJobId, value);
      },
      addHealIncreaseForParty(value: number): void {
        self.holders.jobs.getAll().forEach((job) => {
          addOutgoingHeal(job.id, value);
        });
      },
      addHealIncreaseForOwner(value) {
        addIncomingHeal(context.targetJobId, value);
      },
      addHealIncreaseForSelf(value) {
        // "self" buffs raise the healing done by whoever used them
        addOutgoingHeal(context.sourceJobId, value);
      },
    });
  }
  delay(value: number): void {}
}

export class MitigationVisitor implements IEffectVisitor {
  constructor(private holders: Holders) {}

  public sums: Record<string, MitigationSum> = {};
  /** The shields of each player, one by one: `sums` only has their total. */
  public shields: Record<string, ShieldPart[]> = {};

  initTarget(target: string) {
    if (!this.sums[target]) {
      this.sums[target] = {
        absorbed: 0,
        mitigation: 1,
      };
    }
  }

  addHpIncrease(target: string, value: number) {
    this.initTarget(target);
    // each buff scales max HP, so they compound: +20% and +10% give +32%
    const current = this.sums[target].hpIncrease || 0;
    this.sums[target].hpIncrease = (1 + current) * (1 + value) - 1;
  }

  addMitigation(target: string, value: number) {
    this.initTarget(target);
    this.sums[target].mitigation *= 1 - value;
  }

  addAbsorb(target: string, value: number, context?: MitigationCalculateContext) {
    this.initTarget(target);
    this.sums[target].absorbed += value || 0;
    if (value && context) {
      this.addShieldPart(target, value, context);
    }
  }

  private addShieldPart(target: string, value: number, context: MitigationCalculateContext) {
    const usage = this.holders.itemUsages.get(context.sourceAbilityId);
    const start = usage?.startAsNumber ?? context.attackAt.valueOf();
    const status = context.status;
    const key = `${context.sourceAbilityId}|${status?.name ?? ""}`;
    const parts = (this.shields[target] ||= []);
    const same = parts.find((p) => p.key === key);
    if (same) {
      // one status with two barrier effects is one shield
      same.amount += value;
      return;
    }
    const renewals = context.effect?.renewals;
    parts.push({
      key,
      start,
      end: start + ((status && usage ? usage.durationOf(status) : status?.duration) ?? 0) * 1000,
      amount: value,
      ...(renewals ? { renewals } : {}),
    });
  }

  calculateAbsorbFromTargetHp(target: string, vl: number) {
    const targetStats = this.holders.jobs.get(target).stats;
    const absorb = ((targetStats?.hp || 0) * vl) / 100;
    return absorb;
  }

  calculateAbsorbFromPotency(
    context: MitigationCalculateContext,
    value: number
  ) {
    const level = this.holders.level || 100;
    const jobMap = this.holders.jobs.get(context.sourceJobId);
    const jobStats = jobMap.stats;
    const ab = this.holders.itemUsages.get(context.sourceAbilityId);
    const potency =
      context.effect?.potency ||
      context.status?.potency ||
      ab.ability.ability.potency;

    const healingBuffs = this.holders.itemUsages.filter(
      (item) =>
        item.ability.hasAnyValue(
          AbilityType.HealingBuff,
          AbilityType.PartyHealingBuff
        ) && item.checkCoversDate(ab.start)
    );

    // console.debug(healingBuffs.map((it) => it.ability.ability.name));

    const visitor = new HealIncreaseVisitor(this.holders);
    healingBuffs.forEach((item) => {
      // a buff counts for whoever used it and whoever it was used on,
      // not for the source and target of the shield being calculated.
      // The barrier's size is fixed when it is cast, so a buff dispelled
      // later (Thrill of Battle by Shake It Off) still counts for it
      const lc: MitigationCalculateContext = {
        ...context,
        attackAt: ab.start,
        targetJobId: item.target,
        sourceJobId: item.ability.job.id,
        sourceAbilityId: item.id,
      };
      item.ability.ability.statuses?.forEach((status) => {
        status.effects?.forEach((effect) => {
          effect.visit(visitor, { ...lc, status, effect });
        });
      });
    });

    // console.debug(visitor.Values);

    const outgoingModifier =
      visitor.Values[context.sourceJobId]?.outgoingModifier;
    const incomingModifier =
      visitor.Values[context.targetJobId]?.incomingModifier;

    const modifier =
      [outgoingModifier, incomingModifier].reduce(
        (a, b) => (b ? (a || 1) * b : a),
        0
      );

    const normalHeal = baseHeal(jobMap, jobStats, level);
    // a critical heal gives a bigger barrier: Galvanize and Catalyze are shares of the heal
    const critical = isCriticalUse(this.holders, ab) ? critMultiplier(jobStats, level) : 1;

    return (
      (Number.isNaN(modifier) || !modifier ? 1 : modifier) *
      critical *
      normalHeal *
      (value / 100) *
      (potency / 100)
    );
  }

  delay(value: number) {}

  accept(mitigator: IMitigator, context: MitigationCalculateContext) {
    const self = this;
    const validateDamageType = (damageType: DamageType) =>
      damageType === DamageType.None ||
      damageType === DamageType.All ||
      (damageType & context.attackDamageType) === damageType;

    const visitorContext = {
      ...emptyVisitorContextFunction,
      ...context,
      addMitigationForTarget(value: number, damageType: DamageType) {
        if (context.targetJobId) {
          if (validateDamageType(damageType)) {
            self.addMitigation(context.targetJobId, (value || 0) / 100);
          }
        }
      },
      addMitigationForParty(value: number, damageType: DamageType) {
        if (validateDamageType(damageType)) {
          self.holders.jobs.getAll().forEach((j) => {
            self.addMitigation(j.id, (value || 0) / 100);
          });
        }
      },
      addShieldForTarget(value: number, hpFromJob?: string) {
        if (context.targetJobId) {
          self.addAbsorb(
            context.targetJobId,
            self.calculateAbsorbFromTargetHp(
              hpFromJob || context.targetJobId,
              value || 0
            ),
            context
          );
        }
      },
      addShieldForParty(value: number, hpFromJob?: string) {
        self.holders.jobs.getAll().forEach((j) => {
          self.addAbsorb(
            j.id,
            self.calculateAbsorbFromTargetHp(hpFromJob || j.id, value || 0),
            context
          );
        });
      },
      addAbsorbFromAbilityForTarget(value: number) {
        if (context.targetJobId) {
          self.addAbsorb(
            context.targetJobId,
            self.calculateAbsorbFromPotency(context, value),
            context
          );
        }
      },
      addAbsorbFromAbilityForParty(value: number) {
        self.holders.jobs.getAll().forEach((j) => {
          self.addAbsorb(
            j.id,
            self.calculateAbsorbFromPotency(
              { ...context, targetJobId: j.id },
              value
            ),
            context
          );
        });
      },
      addHpIncreaseForOwner(value) {
        self.addHpIncrease(context.sourceJobId, value / 100);
      },
      addHpIncreaseForTarget(value) {
        self.addHpIncrease(context.targetJobId, value / 100);
      },
      addHpIncreaseForParty(value: number) {
        self.holders.jobs.getAll().forEach((j) => {
          self.addHpIncrease(j.id, value / 100);
        });
      },
    } as MitigationVisitorContext;

    mitigator.apply(visitorContext);
  }

  public build() {
    const defStats = this.holders.jobs.getAll().map((jobMap) => {
      const agg = this.sums[jobMap.id];
      const mitigationValue =
        agg?.mitigation === undefined ? 1 : agg?.mitigation;

      const mitigation = 1 - Math.abs(mitigationValue);
      const hp = jobMap?.stats.hp;
      const shield = hp ? (agg?.absorbed ?? 0) / hp : 0;

      return {
        id: jobMap.id,
        name: jobMap.job.name,
        icon: jobMap.job.icon,
        mitigation: Number(mitigation.toFixed(3)),
        shield: Number(shield.toFixed(3)),
        absorb: Number((agg?.absorbed || 0).toFixed(3)),
        hpIncrease: Number((agg?.hpIncrease || 0).toFixed(3)),
      } as MitigationForAttack;
    });
    return defStats;
  }
}
