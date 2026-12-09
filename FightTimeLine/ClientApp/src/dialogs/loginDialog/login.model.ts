import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/**
 * The key of the text that says why a sign-in with a password failed: the server answers
 * 401 to a wrong name or password, anything else is a failure to reach it.
 */
export const loginFailureKey = (error: unknown): string => {
  const status = (error as { status?: number } | null)?.status;
  return status === 400 || status === 401 ? marker("dialog.login.invalid") : marker("dialog.login.failed");
};
