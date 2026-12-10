import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { tenantOf, type AccessEnv } from './auth';

const TEAM = 'danny.cloudflareaccess.com';
const AUD = 'planner-audience';

const access = async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'one', alg: 'RS256' };
  const keys = () => createLocalJWKSet({ keys: [jwk] });
  const sign = (claims: Record<string, unknown>, audience = AUD, issuer = `https://${TEAM}`) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'one' })
      .setAudience(audience)
      .setIssuer(issuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  return { keys, sign };
};

const request = (headers: Record<string, string> = {}) =>
  new Request('https://planner.example/sync', { headers });

const configured = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

describe('who is asking', () => {
  it('is the email inside a token Access signed for this application', async () => {
    const { keys, sign } = await access();
    const token = await sign({ email: 'Danny@Example.com' });
    expect(
      await tenantOf(request({ 'Cf-Access-Jwt-Assertion': token }), configured, { keys }),
    ).toBe('danny@example.com');
    expect(
      await tenantOf(request({ Cookie: `a=b; CF_Authorization=${token}` }), configured, { keys }),
    ).toBe('danny@example.com');
  });

  it('is no one with a token for another application, from another team, or without an email', async () => {
    const { keys, sign } = await access();
    const other = await access();
    const asks = [
      await sign({ email: 'd@example.com' }, 'someone-else'),
      await sign({ email: 'd@example.com' }, AUD, 'https://elsewhere.cloudflareaccess.com'),
      await sign({ sub: 'no-email' }),
      await other.sign({ email: 'd@example.com' }),
      'not-a-token',
    ];
    const tenants = await Promise.all(
      asks.map((token) =>
        tenantOf(request({ 'Cf-Access-Jwt-Assertion': token }), configured, { keys }),
      ),
    );
    expect(tenants).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('never takes an email header on its word', async () => {
    const { keys } = await access();
    const plain = request({ 'Cf-Access-Authenticated-User-Email': 'd@example.com' });
    expect(await tenantOf(plain, configured, { keys })).toBeUndefined();
    expect(
      await tenantOf(plain, { ...configured, DEV_TENANT: 'd@example.com' }, { keys }),
    ).toBeUndefined();
  });

  it('is DEV_TENANT only while Access is not set up at all', async () => {
    const { keys } = await access();
    expect(await tenantOf(request(), { DEV_TENANT: 'Test@Example.com' }, { keys })).toBe(
      'test@example.com',
    );
    expect(
      await tenantOf(
        request(),
        { ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', DEV_TENANT: 'test@example.com' },
        { keys },
      ),
    ).toBe('test@example.com');
    expect(
      await tenantOf(
        request(),
        { ACCESS_TEAM_DOMAIN: TEAM, DEV_TENANT: 'test@example.com' },
        { keys },
      ),
    ).toBeUndefined();
    expect(await tenantOf(request(), {}, { keys })).toBeUndefined();
  });

  it('is the person a service token is paired with, only where service tokens are allowed', async () => {
    const { keys, sign } = await access();
    const paired = {
      ...configured,
      SERVICE_TOKEN_TENANTS: JSON.stringify({ 'relay.access': 'Danny@Example.com' }),
    };
    const ask = async (
      claims: Record<string, unknown>,
      env: AccessEnv = paired,
      serviceTokens = true,
    ) =>
      tenantOf(request({ 'Cf-Access-Jwt-Assertion': await sign(claims) }), env, {
        serviceTokens,
        keys,
      });
    expect(await ask({ common_name: 'relay.access', sub: '' })).toBe('danny@example.com');
    expect(await ask({ common_name: 'relay.access', sub: '' }, paired, false)).toBeUndefined();
    expect(await ask({ common_name: 'other.access', sub: '' })).toBeUndefined();
    expect(await ask({ common_name: 'relay.access' }, configured)).toBeUndefined();
    expect(
      await ask(
        { common_name: 'relay.access' },
        { ...configured, SERVICE_TOKEN_TENANTS: 'not json' },
      ),
    ).toBeUndefined();
    expect(await ask({ email: 'd@example.com' }, paired, false)).toBe('d@example.com');
  });

  it('never takes a service token signed for another application', async () => {
    const { keys, sign } = await access();
    const env = {
      ...configured,
      SERVICE_TOKEN_TENANTS: JSON.stringify({ 'relay.access': 'd@example.com' }),
    };
    const token = await sign({ common_name: 'relay.access' }, 'someone-else');
    expect(
      await tenantOf(request({ 'Cf-Access-Jwt-Assertion': token }), env, {
        serviceTokens: true,
        keys,
      }),
    ).toBeUndefined();
  });
});
