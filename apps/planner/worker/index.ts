// The planner's Worker (EPIC.md Phase 2). It serves the built planner, passes sync connections to the
// person's PlannerRoom, exports their log for the fabric (DECISIONS.md D-009), and stores their images in
// R2 under their tenant. Only a tenant verified by Cloudflare Access reaches the sync, the export or the
// images (auth.ts). A service token the person paired with themselves reaches the sync door alone.
//
// The whole Worker is wrapped in an OAuth provider for the MCP server (Milestone 5, DECISIONS.md D-010).
// Access tokens are accepted only on /mcp (mcp.ts). The consent page at /authorize (authorize.ts) is
// behind Access like the rest of the planner.

import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { tenantOf } from './auth';
import { handleAuthorize } from './authorize';
import type { Env } from './env';
import { mcpHandler } from './mcp';

export { PlannerRoom } from './room';

/** The largest image accepted, in bytes. Large enough for a cover photo. */
const MOST_IMAGE_BYTES = 20 * 1024 * 1024;

const IMAGE_PATH = /^\/images\/([^/]+)$/;
const IMAGE_KEY = /^[0-9a-f]{64}$/;

type Route =
  | { readonly kind: 'sync' }
  | { readonly kind: 'export' }
  | { readonly kind: 'image'; readonly key: string }
  | { readonly kind: 'assets' };

const routeOf = (pathname: string): Route => {
  if (pathname === '/sync') return { kind: 'sync' };
  if (pathname === '/export') return { kind: 'export' };
  const image = IMAGE_PATH.exec(pathname)?.[1];
  return image === undefined ? { kind: 'assets' } : { kind: 'image', key: image };
};

const textResponse = (status: number, text: string) => new Response(text, { status });

const hexOf = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Stores an image. The key must be the SHA-256 of the bytes, so a key always names the same image. */
const putImage = async (request: Request, env: Env, name: string, key: string) => {
  const type = request.headers.get('Content-Type') ?? '';
  if (!type.startsWith('image/')) return textResponse(415, 'Content-Type must be an image type');
  if (Number(request.headers.get('Content-Length') ?? 0) > MOST_IMAGE_BYTES)
    return textResponse(413, 'Image too large');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MOST_IMAGE_BYTES) return textResponse(413, 'Image too large');
  if (hexOf(await crypto.subtle.digest('SHA-256', bytes)) !== key)
    return textResponse(400, 'The key must be the SHA-256 of the image bytes');
  await env.IMAGES.put(name, bytes, { httpMetadata: { contentType: type } });
  return new Response(null, { status: 201 });
};

/** Returns a stored image. It never changes, so it is cached as immutable. The headers stop a browser
 *  from treating it as anything but an image. */
const getImage = async (env: Env, name: string) => {
  const object = await env.IMAGES.get(name);
  if (object === null) return textResponse(404, 'Image not found');
  const headers = new Headers({
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff',
    ETag: object.httpEtag,
  });
  object.writeHttpMetadata(headers);
  return new Response(object.body, { headers });
};

const image = (request: Request, env: Env, tenant: string, key: string) => {
  if (!IMAGE_KEY.test(key)) return textResponse(404, 'Image not found');
  const name = `${tenant}/${key}`;
  switch (request.method) {
    case 'PUT': {
      return putImage(request, env, name, key);
    }
    case 'GET': {
      return getImage(env, name);
    }
    default: {
      return textResponse(405, 'Use PUT or GET for images');
    }
  }
};

/** A browser sends the person's cookie on a WebSocket opened from any site, so only the planner's own
 *  origin is accepted. */
const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get('Origin');
  return origin === null || origin === new URL(request.url).origin;
};

/** Connects a device's socket with GET, or answers a request to the sync door with POST. */
const sync = (request: Request, env: Env, tenant: string) => {
  if (request.method !== 'GET' && request.method !== 'POST')
    return textResponse(405, 'Use GET to connect to the sync, or POST to send it messages');
  if (!sameOrigin(request)) return textResponse(403, 'Cross-origin sync requests are not allowed');
  return env.ROOM.get(env.ROOM.idFromName(tenant)).fetch(request);
};

/** Exports the person's whole log, without their secrets, for the fabric (DECISIONS.md D-009). */
const exportLog = (request: Request, env: Env, tenant: string) =>
  request.method === 'GET'
    ? env.ROOM.get(env.ROOM.idFromName(tenant)).fetch(request)
    : textResponse(405, 'Use GET to export the log');

/** Handles every path except /mcp and the OAuth endpoints. */
const plannerHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const route = routeOf(new URL(request.url).pathname);
    if (route.kind === 'assets') return env.ASSETS.fetch(request);
    const serviceTokens = route.kind === 'sync' && request.method === 'POST';
    const tenant = await tenantOf(request, env, { serviceTokens });
    if (tenant === undefined) return textResponse(401, 'Sign in through Cloudflare Access.');
    switch (route.kind) {
      case 'sync': {
        return sync(request, env, tenant);
      }
      case 'export': {
        return exportLog(request, env, tenant);
      }
      case 'image': {
        return image(request, env, tenant, route.key);
      }
    }
  },
};

/** The only OAuth scope: read and edit the planner. */
const SCOPE = 'planner';

/** Creates the OAuth provider for an origin: the public address in production, a loopback address locally. */
const createProvider = (origin: string) =>
  new OAuthProvider<Env>({
    apiRoute: '/mcp',
    apiHandler: mcpHandler,
    defaultHandler: {
      fetch: (request, env) =>
        new URL(request.url).pathname === '/authorize'
          ? handleAuthorize(request, env)
          : plannerHandler.fetch(request, env),
    },
    authorizeEndpoint: '/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register',
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: [SCOPE],
    requiredScopes: [SCOPE],
    resourceMetadata: {
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      resource_name: 'Planner',
    },
  });

const providers = new Map<string, OAuthProvider<Env>>();

const getProvider = (origin: string): OAuthProvider<Env> => {
  const existing = providers.get(origin);
  if (existing !== undefined) return existing;
  const provider = createProvider(origin);
  providers.set(origin, provider);
  return provider;
};

export default {
  fetch: (request, env, ctx) => getProvider(new URL(request.url).origin).fetch(request, env, ctx),
} satisfies ExportedHandler<Env>;
