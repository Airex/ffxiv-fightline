/**
 * Added to the addresses of the help pages and of the notes of What's new. Until December 2026
 * the server let browsers keep these files for 30 days, so a release's new help showed only
 * after a hard refresh. A new address leaves those kept copies unused. The server now has the
 * browser ask for them each time (`Startup.CacheControlFor`), so this does not change again.
 */
export const TEXT_ASSET_QUERY = "?v=2";

/** The address of a text the site serves as a file, as the browser is to ask for it. */
export function textAssetUrl(path: string): string {
  return path + TEXT_ASSET_QUERY;
}
