import { AttackColorKey, IColorsSettings } from "../services/SettingsService";

/** The CSS variable of each colour of the dot before a boss attack's name (see styles.css). */
export const ATTACK_COLOR_VARS: Record<AttackColorKey, string> = {
  AttackPhysical: "--atk-physical",
  AttackMagical: "--atk-magical",
  AttackRaidwide: "--atk-raidwide",
  AttackTargeted: "--atk-targeted",
  AttackStack: "--atk-stack",
};

/**
 * Gives the timeline the colours of Settings → Colors for the dot of a boss attack. Set as CSS
 * variables, so a change of colour needs no attack drawn again. A colour taken away hides the dot.
 */
export function applyAttackColors(colors: IColorsSettings | undefined, root: HTMLElement = document.documentElement): void {
  for (const [key, name] of Object.entries(ATTACK_COLOR_VARS) as [AttackColorKey, string][]) {
    const color = colors?.[key];
    if (color === undefined) {
      // not in the settings: the default of styles.css
      root.style.removeProperty(name);
    } else {
      root.style.setProperty(name, color || "transparent");
    }
  }
}
