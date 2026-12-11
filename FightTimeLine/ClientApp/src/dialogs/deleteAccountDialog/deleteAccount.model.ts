/**
 * Deleting an account cannot be undone: the user types its name again first. Spaces around the
 * name are forgiven; anything else must match exactly, as the server compares it.
 */
export function confirmsDeletion(typed: string | null | undefined, username: string | null | undefined): boolean {
  return !!username && (typed ?? "").trim() === username;
}
