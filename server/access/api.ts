// server/access/api.ts — face of `access`, the sign-in check (docs/design.md 2.4). Checks a request's Cloudflare
// Access token and names its caller, or says why it failed.

import { createCheck } from "./check.ts";

/** The Worker's settings, as the deployment gives them. Either MAY be missing or malformed: then every check fails. */
export interface AccessSettings {
  readonly teamDomain: string | undefined;
  readonly aud: string | undefined;
}

/** Fetches the team's published keys. The Worker passes the global fetch; tests pass their own. */
export type KeyFetch = (url: string) => Promise<Response>;

export type AccessResult =
  | { readonly ok: true; readonly caller: string }
  | { readonly ok: false; readonly why: string };

export interface AccessCheck {
  /**
   * Checks the request's Cf-Access-Jwt-Assertion at `nowSeconds`, which is always the real clock, never the test clock.
   */
  check(headers: Headers, nowSeconds: number): Promise<AccessResult>;
}

/** One per isolate: it keeps the fetched keys between requests, and fetches again for a key it does not hold. */
export const createAccessCheck: (settings: AccessSettings, fetchKeys: KeyFetch) => AccessCheck = createCheck;
