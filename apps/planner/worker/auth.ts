// Identifies a request's tenant by the email Cloudflare Access verified (EPIC.md Phase 2). Access signs
// a token for every request it lets through. The Worker checks the signature against the team's keys and
// this application's audience, and reads the email from the token. A plain email header is never trusted
// on its own.

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AccessEnv {
  /** The Access team's host, e.g. `danny.cloudflareaccess.com`; empty until Access is set up. */
  readonly ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's audience tag; empty until Access is set up. */
  readonly ACCESS_AUD?: string;
  /** For local runs only (.dev.vars), while Access is not set up: the tenant of every request. */
  readonly DEV_TENANT?: string;
}

const keySets = new Map<string, JWTVerifyGetKey>();

/** The team's signing keys, fetched once per isolate and refreshed by jose as they rotate. */
const teamKeys = (team: string): JWTVerifyGetKey => {
  const known = keySets.get(team);
  if (known !== undefined) return known;
  const keys = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
  keySets.set(team, keys);
  return keys;
};

const cookie = (header: string, name: string): string | undefined =>
  header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Returns the Access token from the request header, or from the cookie Access sets in the browser. */
const tokenOf = (request: Request): string | undefined =>
  request.headers.get('Cf-Access-Jwt-Assertion') ??
  cookie(request.headers.get('Cookie') ?? '', 'CF_Authorization');

const verifiedEmail = async (
  token: string,
  team: string,
  aud: string,
  keys: JWTVerifyGetKey,
): Promise<string | undefined> => {
  try {
    const { payload } = await jwtVerify(token, keys, { audience: aud, issuer: `https://${team}` });
    return typeof payload.email === 'string' && payload.email !== ''
      ? payload.email.toLowerCase()
      : undefined;
  } catch {
    return undefined;
  }
};

/** Returns the request's tenant, or undefined. With Access set up, the tenant comes only from a token
 *  Access signed. With Access not set up, a local run sets the tenant in DEV_TENANT. */
export const tenantOf = async (
  request: Request,
  env: AccessEnv,
  keys: (team: string) => JWTVerifyGetKey = teamKeys,
): Promise<string | undefined> => {
  const team = env.ACCESS_TEAM_DOMAIN ?? '';
  const aud = env.ACCESS_AUD ?? '';
  if (team === '' && aud === '') {
    const dev = env.DEV_TENANT ?? '';
    return dev === '' ? undefined : dev.toLowerCase();
  }
  const token = tokenOf(request);
  return team === '' || aud === '' || token === undefined
    ? undefined
    : verifiedEmail(token, team, aud, keys(team));
};
