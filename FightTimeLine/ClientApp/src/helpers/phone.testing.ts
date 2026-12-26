/**
 * What the specs use for the width of the window, which jest does not have: a `matchMedia` that
 * says whether it is a phone's, and changes when a test says so.
 */
export function phoneWindow(phone: boolean) {
  const target = globalThis as { matchMedia?: unknown };
  const original = target.matchMedia;
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const query = {
    matches: phone,
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
  };
  target.matchMedia = (text: string) => (text === "(max-width: 600px)" ? query : { matches: false });
  return {
    change(to: boolean): void {
      query.matches = to;
      listeners.forEach((listener) => listener({ matches: to }));
    },
    /** How many still listen. */
    get listeners(): number {
      return listeners.size;
    },
    restore(): void {
      target.matchMedia = original;
    },
  };
}
