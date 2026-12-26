/** The user asked the system for less motion. Not where the browser cannot say. */
export function prefersReducedMotion(): boolean {
  return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}
