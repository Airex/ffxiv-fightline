/** The address when it can be a link of a text somebody wrote: a whole one, of http or https. */
export function webAddress(href: string): string | undefined {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
