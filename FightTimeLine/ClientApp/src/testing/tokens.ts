// For specs only: nothing the application imports.

const base64url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** A token laid out as the server issues it; its signature is not real. */
export const tokenFor = (claims: object): string =>
  base64url({ alg: "HS256", typ: "JWT" }) + "." + base64url(claims) + ".signature";

/** A token of the user that expires in an hour. */
export const validTokenFor = (sub: string): string =>
  tokenFor({ sub, exp: Math.floor(Date.now() / 1000) + 3600 });
