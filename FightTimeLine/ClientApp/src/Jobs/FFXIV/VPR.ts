import { IJobTemplate, Role } from "../../core/Models";
import { withDexterityMeleeSharedAbilities } from "./shared";

const abilities = [];

const traits = [];

export const VPR: IJobTemplate = withDexterityMeleeSharedAbilities({
  translation: {
    de: "VPR",
    ja: "VPR",
    en: "VPR",
    fr: "VPR",
    cn: "VPR",
  },

  fullNameTranslation: {
    de: "Viper",
    ja: "\u30F4\u30A1\u30A4\u30D1\u30FC",
    en: "Viper",
    fr: "R\u00F4deur Vip\u00E8re",
    cn: "蝰蛇剑士",
  },
  role: Role.Melee,
  abilities,
  traits,
});
