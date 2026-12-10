// Identifies a request's tenant by the email Cloudflare Access verified (EPIC.md Phase 2). Access signs
// a token for every request it lets through. The Worker checks the signature against the team's keys and
// this application's audience, and reads the email from the token. A plain email header is never trusted
// on its own.
//
// A service token the person issued carries no email, only its client id (EPIC.md Phase 4, "The relay
// reaches his planner"). Where the caller allows service tokens, the tenant is the person that client id
// is paired with in SERVICE_TOKEN_TENANTS.

import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

export interface AccessEnv {
  /** The Access team's host, e.g. `danny.cloudflareaccess.com`; empty until Access is set up. */
  readonly ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's audience tag; empty until Access is set up. */
  readonly ACCESS_AUD?: string;
  /** For local runs only (.dev.vars), while Access is not set up: the tenant of every request. */
  readonly DEV_TENANT?: string;
  /** A Worker secret: JSON pairing each service token's client id with the email of the person it
   *  writes for. Empty or unset when no service token is let in. */
  readonly SERVICE_TOKEN_TENANTS?: string;
}

/** Where a tenant may come from: a person signed in, and on the sync door, a service token too. */
export interface TenantOptions {
  readonly serviceTokens?: boolean;
  readonly keys?: (team: string) => JWTVerifyGetKey;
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

const pairingsShape = z.record(z.string().min(1), z.email());

/** Returns the pairing of service tokens with people, or none if the secret is unset or malformed. */
const serviceTokenTenants = (json: string | undefined): Readonly<Record<string, string>> => {
  try {
    const read = pairingsShape.safeParse(JSON.parse(json ?? '{}'));
    return read.success ? read.data : {};
  } catch {
    return {};
  }
};

/** Returns the tenant a verified token names: the person's email, or for a service token, the person
 *  its client id is paired with. */
const tenantOfClaims = (
  payload: JWTPayload,
  pairings: Readonly<Record<string, string>>,
): string | undefined => {
  if (typeof payload.email === 'string' && payload.email !== '') return payload.email.toLowerCase();
  const id = payload.common_name;
  return typeof id === 'string' ? pairings[id]?.toLowerCase() : undefined;
};

const verifiedPayload = async (
  token: string,
  team: string,
  aud: string,
  keys: JWTVerifyGetKey,
): Promise<JWTPayload | undefined> => {
  try {
    const { payload } = await jwtVerify(token, keys, { audience: aud, issuer: `https://${team}` });
    return payload;
  } catch {
    return undefined;
  }
};

/** Returns the request's tenant, or undefined. With Access set up, the tenant comes only from a token
 *  Access signed, and from a service token only where `serviceTokens` is set. With Access not set up,
 *  a local run sets the tenant in DEV_TENANT. */
export const tenantOf = async (
  request: Request,
  env: AccessEnv,
  { serviceTokens = false, keys = teamKeys }: TenantOptions = {},
): Promise<string | undefined> => {
  const team = env.ACCESS_TEAM_DOMAIN ?? '';
  const aud = env.ACCESS_AUD ?? '';
  if (team === '' && aud === '') {
    const dev = env.DEV_TENANT ?? '';
    return dev === '' ? undefined : dev.toLowerCase();
  }
  const token = tokenOf(request);
  if (team === '' || aud === '' || token === undefined) return undefined;
  const payload = await verifiedPayload(token, team, aud, keys(team));
  const pairings = serviceTokens ? serviceTokenTenants(env.SERVICE_TOKEN_TENANTS) : {};
  return payload === undefined ? undefined : tenantOfClaims(payload, pairings);
};
