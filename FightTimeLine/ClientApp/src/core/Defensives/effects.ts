import {
  DamageType,
  EffectInfo,
  IAbilityEffect,
  IEffectVisitor,
  IMitigator,
  IMitigatorOverride,
  MitigationCalculateContext,
  MitigationVisitorContext,
} from "../Models";

export enum AbilityTarget {
  Solo,
  Party,
  Owner,
  Self,
}

const TARGETS: Record<AbilityTarget, EffectInfo["target"]> = {
  [AbilityTarget.Solo]: "solo",
  [AbilityTarget.Party]: "party",
  [AbilityTarget.Owner]: "owner",
  [AbilityTarget.Self]: "self",
};

/** The note of a modifier: a class with a static `noteKey` says what the value depends on. */
function noteOf(modifier: unknown): string | undefined {
  return (modifier as { constructor?: { noteKey?: string } } | undefined)?.constructor?.noteKey;
}

function asKeysIfDefined<T>(obj: T): T {
  return Object.keys(obj).reduce((acc, key) => {
    if (obj[key] !== undefined) acc[key] = key;
    return acc;
  }, {}) as T;
}

class MitigationEffect implements IAbilityEffect, IMitigator {
  describe(): EffectInfo {
    return { kind: "mitigation", value: this.value, damageType: this.damageType, target: TARGETS[this.targetType], noteKey: noteOf(this.modifier) };
  }
  constructor(
    private damageType: DamageType,
    private value: number,
    private targetType: AbilityTarget = AbilityTarget.Solo
  ) {}

  private modifier: IMitigatorOverride;
  apply(context: MitigationVisitorContext) {
    switch (this.targetType) {
      case AbilityTarget.Party:
        context.addMitigationForParty(this.value, this.damageType);
        break;
      case AbilityTarget.Solo:
        context.addMitigationForTarget(this.value, this.damageType);
        break;
    }
  }
  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.accept(
      new MitigatorWithOverride(this.modifier, this),
      targetContext
    );
  }

  withModifier<T extends IMitigatorOverride>(
    t: new (value: number, damageType: DamageType) => T
  ): this {
    this.modifier = new t(this.value, this.damageType);
    return this;
  }
}

class ShieldEffect implements IAbilityEffect, IMitigator {
  describe(): EffectInfo {
    return { kind: "shield", value: this.value, target: TARGETS[this.targetType], noteKey: noteOf(this.modifier) };
  }
  constructor(
    private value: number,
    private targetType: AbilityTarget = AbilityTarget.Solo
  ) {}

  private modifier: IMitigatorOverride;

  apply(context: MitigationVisitorContext) {
    switch (this.targetType) {
      case AbilityTarget.Party:
        context.addShieldForParty(this.value);
        break;
      case AbilityTarget.Solo:
        context.addShieldForTarget(this.value);
        break;
    }
  }

  withModifier<T extends IMitigatorOverride>(
    t: new (value: number) => T
  ): this {
    this.modifier = new t(this.value);
    return this;
  }

  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.accept(
      new MitigatorWithOverride(this.modifier, this),
      targetContext
    );
  }
}

class ShieldFromHealEffect implements IAbilityEffect, IMitigator {
  describe(): EffectInfo {
    return {
      kind: "shieldFromHeal",
      value: this.value,
      target: TARGETS[this.targetType],
      noteKey: noteOf(this.modifier),
      renewals: this.renewals,
    };
  }
  constructor(
    private value: number,
    private targetType: AbilityTarget = AbilityTarget.Solo
  ) {}

  private modifier: IMitigatorOverride;
  renewals?: number;

  /** A new shield of the same size is put on each time a hit uses it up, `times` times at most. */
  renewing(times: number): this {
    this.renewals = times;
    return this;
  }

  apply(context: MitigationVisitorContext) {
    switch (this.targetType) {
      case AbilityTarget.Party:
        context.addAbsorbFromAbilityForParty(this.value);
        break;
      case AbilityTarget.Solo:
        context.addAbsorbFromAbilityForTarget(this.value);
        break;
    }
  }

  withModifier<T extends IMitigatorOverride>(
    t: new (value: number) => T
  ): this {
    this.modifier = new t(this.value);
    return this;
  }

  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.accept(
      new MitigatorWithOverride(this.modifier, this),
      targetContext
    );
  }
}

class HealingIncreaseEffect implements IAbilityEffect, IMitigator {
  describe(): EffectInfo {
    // the healing its owner receives (incomingHealingIncrease), or the healing done
    const kind = this.targetType === AbilityTarget.Owner ? "incomingHealingIncrease" : "healingIncrease";
    return { kind, value: this.value, target: TARGETS[this.targetType], noteKey: noteOf(this.modifier) };
  }
  constructor(
    private value: number,
    private targetType: AbilityTarget = AbilityTarget.Solo
  ) {}

  private modifier: IMitigatorOverride;

  apply(context: MitigationVisitorContext): void {
    switch (this.targetType) {
      case AbilityTarget.Party:
        context.addHealIncreaseForParty(this.value);
        break;
      case AbilityTarget.Solo:
        context.addHealIncreaseForTarget(this.value);
        break;
      case AbilityTarget.Owner:
        context.addHealIncreaseForOwner(this.value);
        break;
      case AbilityTarget.Self:
        context.addHealIncreaseForSelf(this.value);
        break;
    }
  }

  withModifier<T extends IMitigatorOverride>(
    t: new (value: number) => T
  ): this {
    this.modifier = new t(this.value);
    return this;
  }

  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.accept(
      new MitigatorWithOverride(this.modifier, this),
      targetContext
    );
  }
}

class DelayEffect implements IAbilityEffect {
  describe(): EffectInfo {
    return { kind: "delay", value: this.value };
  }
  constructor(private value: number) {}
  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.delay(this.value);
  }
}

class HpIncreaseEffect implements IAbilityEffect, IMitigator {
  describe(): EffectInfo {
    return { kind: "hpIncrease", value: this.value, target: TARGETS[this.target], noteKey: noteOf(this.modifier) };
  }
  private modifier: IMitigatorOverride;
  constructor(private value: number, private target: AbilityTarget) {}
  apply(context: MitigationVisitorContext): void {
    switch (this.target) {
      case AbilityTarget.Solo:
        context.addHpIncreaseForTarget(this.value);
        break;
      case AbilityTarget.Self:
        context.addHpIncreaseForOwner(this.value);
        break;
      default:
        break;
    }
  }

  withModifier<T extends IMitigatorOverride>(
    t: new (value: number) => T
  ): this {
    this.modifier = new t(this.value);
    return this;
  }

  visit(visitor: IEffectVisitor, targetContext: MitigationCalculateContext) {
    visitor.accept(
      new MitigatorWithOverride(this.modifier, this),
      targetContext
    );
  }
}

class MitigatorWithOverride implements IMitigator {
  constructor(private ovr: IMitigatorOverride, private original: IMitigator) {}
  apply(context: MitigationVisitorContext): void {
    if (this.ovr) {
      this.ovr.apply(context, this.original);
    } else {
      this.original.apply(context);
    }
  }
}

export default {
  mitigation: {
    solo: (value: number, damageType: DamageType = DamageType.All) =>
      new MitigationEffect(damageType, value, AbilityTarget.Solo),
    party: (value: number, damageType: DamageType = DamageType.All) =>
      new MitigationEffect(damageType, value, AbilityTarget.Party),
  },
  shield: {
    solo: (value: number) => new ShieldEffect(value, AbilityTarget.Solo),
    party: (value: number) => new ShieldEffect(value, AbilityTarget.Party),
  },
  shieldFromHeal: {
    solo: (value: number) =>
      new ShieldFromHealEffect(value, AbilityTarget.Solo),
    party: (value: number) =>
      new ShieldFromHealEffect(value, AbilityTarget.Party),
  },
  damage: {},
  healingIncrease: {
    solo: (value: number) =>
      new HealingIncreaseEffect(value, AbilityTarget.Solo),
    self: (value: number) =>
      new HealingIncreaseEffect(value, AbilityTarget.Self),
    party: (value: number) =>
      new HealingIncreaseEffect(value, AbilityTarget.Party),
  },
  incomingHealingIncrease: {
    solo: (value: number) =>
      new HealingIncreaseEffect(value, AbilityTarget.Owner),
  },
  hpIncrease: {
    solo: (value: number) => new HpIncreaseEffect(value, AbilityTarget.Solo),
    self: (value: number) => new HpIncreaseEffect(value, AbilityTarget.Self),
  },
  delay: (value: number) => new DelayEffect(value),
};
