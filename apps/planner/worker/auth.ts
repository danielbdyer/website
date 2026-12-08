// Who is asking (EPIC.md Phase 2): the person Cloudflare Access let in, by the email it verified. Access
// signs a token for every request it lets through; the Worker checks that signature against the team's
// keys and this application's audience, and takes the email from inside it. A plain email header is
// never trusted on its own. Written here, so it meets the house's bar from birth.

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AccessEnv {
  /** The Access team's host, e.g. `danny.cloudflareaccess.com`; empty until Access is set up. */
  readonly ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's audience tag; empty until Access is set up. */
  readonly ACCESS_AUD?: string;
  /** Local runs only (.dev.vars), and only while Access is not set up: the person every request is. */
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

/** The token Access attached to the request: its header, or the cookie it sets in the browser. */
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

/** The person a request is from, or nothing. With Access set up, only a token it signed names them;
 *  with Access not set up at all, a local run names them in DEV_TENANT; otherwise no one. */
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
