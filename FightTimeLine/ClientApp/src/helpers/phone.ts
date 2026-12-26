/** A phone, for the pages of the rotations: a window this narrow, as in their style sheets. */
export const PHONE_QUERY = "(max-width: 600px)";

/** The window is as narrow as a phone's now. Not where the browser cannot say. */
export function isPhone(): boolean {
  return !!globalThis.matchMedia?.(PHONE_QUERY)?.matches;
}

/** Tells when the window becomes as narrow as a phone's, or wider again, until what it returns is called. */
export function onPhoneChange(changed: (phone: boolean) => void): () => void {
  const query = globalThis.matchMedia?.(PHONE_QUERY);
  const listener = (event: { matches: boolean }) => changed(event.matches);
  query?.addEventListener?.("change", listener);
  return () => query?.removeEventListener?.("change", listener);
}
