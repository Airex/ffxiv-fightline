import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import Effects from "../../core/Defensives/effects";
import {
  Role,
  AbilityType,
  IAbility,
  MapStatuses,
  IMitigator,
  MitigationVisitorContext,
  settings,
  IJobTemplate,
  ITrait,
} from "../../core/Models";
import { getAbilitiesFrom, withRangeSharedAbilities } from "./shared";
import { abilityTrait } from "./traits";

/**
 * Improvised Finish's shield in % of max HP by the stacks of Rising Rhythm it is used with: one
 * for every 3 s of Improvisation, 4 at most (the Dancer job guide).
 */
export const IMPROVISED_FINISH_SHIELD = [5, 6, 7, 8, 10] as const;

/** The stacks of Rising Rhythm after Improvisation was held this long. */
export const risingRhythmStacks = (seconds: number): number =>
  Math.min(IMPROVISED_FINISH_SHIELD.length - 1, Math.max(0, Math.floor(seconds / 3)));

/** Its shield by the time since the latest Improvisation before it; none without one. */
class ImprovisationFinishModifier implements IMitigator {
  /** Shown in the help's mitigation reference. */
  static readonly noteKey = marker("help.reference.note.improvisationFinish");
  apply(context: MitigationVisitorContext) {
    const current = context.holders.itemUsages.get(context.sourceAbilityId);
    const improvisation = context.holders.abilities.getByParentAndAbility(
      context.sourceJobId,
      "Improvisation"
    );

    if (!improvisation) {
      return;
    }

    const improvisations = context.holders.itemUsages.getByAbility(
      improvisation.id
    );
    const found = improvisations
      .filter((ab) => ab.start < current.start)
      .sort((a, b) => b.startAsNumber - a.startAsNumber)[0];
    if (found) {
      const seconds = (current.startAsNumber - found.startAsNumber) / 1000;
      context.addShieldForParty(IMPROVISED_FINISH_SHIELD[risingRhythmStacks(seconds)]);
    }
  }
}

const statuses = MapStatuses({
  shieldSamba: {
    duration: 15,
    shareGroup: "rangeDef",
    effects: [Effects.mitigation.party(10)],
  },
  improvisation: {
    duration: 15,
  },
  improvisationFinish: {
    duration: 30,
    effects: [
      Effects.shield.party(5).withModifier(ImprovisationFinishModifier),
    ],
  },
  devilment: {
    duration: 20,
  },
  standardStep: {
    duration: 30,
    effects: [Effects.delay(2)],
  },
  technicalStep: {
    duration: 20,
    effects: [Effects.delay(4)],
  },
});

const abilities: IAbility[] = [
  {
    name: "Shield Samba",
    translation: {
      de: "Schildsamba",
      ja: "\u5B88\u308A\u306E\u30B5\u30F3\u30D0",
      en: "Shield Samba",
      fr: "Samba protectrice",
      cn: "防守之桑巴",
    },
    cooldown: 120,
    xivDbId: "16012",
    statuses: [statuses.shieldSamba],
    // the other ranged jobs' first, then Feint and Addle
    counterpart: ["ranged.party", "dps.partyMit"],
    abilityType: AbilityType.PartyDefense,
    levelAcquired: 56,
  },
  {
    name: "Improvisation",
    translation: {
      de: "Tanzimprovisation",
      ja: "\u30A4\u30F3\u30D7\u30ED\u30D3\u30BC\u30FC\u30B7\u30E7\u30F3",
      en: "Improvisation",
      fr: "Improvisation",
      cn: "即兴表演",
    },
    cooldown: 120,
    xivDbId: "16014",
    statuses: [statuses.improvisation],
    abilityType: AbilityType.PartyHealing,
    settings: [settings.endsAfter],
    levelAcquired: 80,
  },
  {
    name: "Improvised Finish",
    translation: {
      de: "Improvisiertes Finale",
      en: "Improvised Finish",
      fr: "Final improvis\u00e9",
      cn: "即兴表演结束",
      ja: "\u30a4\u30f3\u30d7\u30ed\u30d3\u30bc\u30fc\u30b7\u30e7\u30f3\u30fb\u30d5\u30a3\u30cb\u30c3\u30b7\u30e5",
    },
    // "Can only be executed while Improvisation is active."; its recast is the game's 1.5 s
    cooldown: 1.5,
    followUp: { of: "Improvisation", window: 15, once: true },
    xivDbId: "25789",
    settings: [settings.improvisationStacks],
    statuses: [statuses.improvisationFinish],
    abilityType: AbilityType.PartyShield,
    levelAcquired: 80,
  },
  {
    name: "Flourish",
    translation: {
      de: "Trance",
      ja: "\u30D5\u30E9\u30EA\u30C3\u30B7\u30E5",
      en: "Flourish",
      fr: "Apoth\u00E9ose",
      cn: "百花争艳",
    },
    cooldown: 60,
    xivDbId: "16013",
    abilityType: AbilityType.Utility,
    levelAcquired: 72,
  },
  {
    name: "Devilment",
    translation: {
      de: "Todestango",
      ja: "\u653B\u3081\u306E\u30BF\u30F3\u30B4",
      en: "Devilment",
      fr: "Tango endiabl\u00E9",
      cn: "进攻之探戈",
    },
    cooldown: 120,
    xivDbId: "16011",
    statuses: [statuses.devilment],
    abilityType: AbilityType.SelfDamageBuff,
    levelAcquired: 62,
  },
  {
    name: "Closed Position",
    translation: {
      de: "Tanzpartner",
      ja: "\u30AF\u30ED\u30FC\u30BA\u30C9\u30DD\u30B8\u30B7\u30E7\u30F3",
      en: "Closed Position",
      fr: "Position rapproch\u00E9e",
      cn: "闭式舞姿",
    },
    cooldown: 30,
    xivDbId: "16006",
    abilityType: AbilityType.Utility,
    settings: [settings.target],
    levelAcquired: 60,
  },
  {
    name: "Curing Waltz",
    translation: {
      de: "Heilender Walzer",
      ja: "\u7652\u3084\u3057\u306E\u30EF\u30EB\u30C4",
      en: "Curing Waltz",
      fr: "Valse revigorante",
      cn: "治疗之华尔兹",
    },
    cooldown: 60,
    xivDbId: "16015",
    abilityType: AbilityType.PartyHealing,
    levelAcquired: 52,
  },
  {
    name: "Standard Step",
    translation: {
      de: "Einfache Choreographie",
      ja: "\u30B9\u30BF\u30F3\u30C0\u30FC\u30C9\u30B9\u30C6\u30C3\u30D7",
      en: "Standard Step",
      fr: "Pas classique",
      cn: "标准舞步",
    },
    cooldown: 30,
    xivDbId: "15997",
    statuses: [statuses.standardStep],
    abilityType: AbilityType.SelfDamageBuff,
    levelAcquired: 15,
  },
  {
    name: "Technical Step",
    translation: {
      de: "Komplexe Choreographie",
      ja: "\u30C6\u30AF\u30CB\u30AB\u30EB\u30B9\u30C6\u30C3\u30D7",
      en: "Technical Step",
      fr: "Pas technique",
      cn: "技巧舞步",
    },
    cooldown: 120,
    xivDbId: "15998",
    statuses: [statuses.technicalStep],
    abilityType: AbilityType.SelfDamageBuff | AbilityType.PartyDamageBuff,
    levelAcquired: 70,
  },
];

const traits: ITrait[] = [
  {
    level: 88,
    name: "Enhanced Shield Samba",
    apply: abilityTrait("Shield Samba", (ab) => (ab.cooldown = 90)),
  },
  {
    level: 98,
    name: "Enhanced shield Samba 2",
    apply: abilityTrait("Shield Samba", (ab) => {
      ab.statuses = [
        {
          ...statuses.shieldSamba,
          effects: [Effects.mitigation.party(15)],
        },
      ];
    }),
  },
];

export const DNC: IJobTemplate = withRangeSharedAbilities({
  translation: {
    de: "T\u00C4N",
    ja: "DNC",
    en: "DNC",
    fr: "DNS",
    cn: "DNC",
  },

  fullNameTranslation: {
    de: "T\u00E4nzer",
    ja: "\u8E0A\u308A\u5B50",
    en: "Dancer",
    fr: "Danseur",
    cn: "舞者",
  },
  role: Role.Range,
  abilities,
  traits,
});
