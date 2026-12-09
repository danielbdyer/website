// The planner's Worker (EPIC.md Phase 2): the built planner, served as it is; the sync, handed to the
// person's own room; their log, exported whole for the fabric (DECISIONS.md D-009); and their images,
// kept in R2 under their name. Only the person Cloudflare Access let in reaches the sync, the log or
// the images (auth.ts). Written here, so it meets the house's bar from birth.

import { tenantOf } from './auth';
import type { Env } from './env';

export { PlannerRoom } from './room';

/** The largest image kept, in bytes: a cover photo, with room to spare. */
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

const said = (status: number, text: string) => new Response(text, { status });

const hexOf = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** An image kept: its key must be the sha-256 of its bytes, so an image is only ever itself. */
const putImage = async (request: Request, env: Env, name: string, key: string) => {
  const type = request.headers.get('Content-Type') ?? '';
  if (!type.startsWith('image/')) return said(415, 'an image says it is one');
  if (Number(request.headers.get('Content-Length') ?? 0) > MOST_IMAGE_BYTES)
    return said(413, 'that image is too large');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MOST_IMAGE_BYTES) return said(413, 'that image is too large');
  if (hexOf(await crypto.subtle.digest('SHA-256', bytes)) !== key)
    return said(400, 'the key is not the sha-256 of the bytes');
  await env.IMAGES.put(name, bytes, { httpMetadata: { contentType: type } });
  return new Response(null, { status: 201 });
};

/** An image given back. It never changes, so it can be kept; it is served so it can only be an image. */
const getImage = async (env: Env, name: string) => {
  const object = await env.IMAGES.get(name);
  if (object === null) return said(404, 'no such image');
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
  if (!IMAGE_KEY.test(key)) return said(404, 'no such image');
  const name = `${tenant}/${key}`;
  switch (request.method) {
    case 'PUT': {
      return putImage(request, env, name, key);
    }
    case 'GET': {
      return getImage(env, name);
    }
    default: {
      return said(405, 'images are put and got');
    }
  }
};

/** A page of another site can open a WebSocket with the person's cookie: only the planner's own may. */
const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get('Origin');
  return origin === null || origin === new URL(request.url).origin;
};

const sync = (request: Request, env: Env, tenant: string) => {
  if (request.method !== 'GET') return said(405, 'the sync is reached with GET');
  if (!sameOrigin(request)) return said(403, 'the sync answers the planner’s own pages');
  return env.ROOM.get(env.ROOM.idFromName(tenant)).fetch(request);
};

/** The person's whole log, keys stripped, for the fabric to read (DECISIONS.md D-009). */
const exported = (request: Request, env: Env, tenant: string) =>
  request.method === 'GET'
    ? env.ROOM.get(env.ROOM.idFromName(tenant)).fetch(request)
    : said(405, 'the log is exported with GET');

export default {
  async fetch(request, env) {
    const route = routeOf(new URL(request.url).pathname);
    if (route.kind === 'assets') return env.ASSETS.fetch(request);
    const tenant = await tenantOf(request, env);
    if (tenant === undefined) return said(401, 'sign in through Cloudflare Access');
    switch (route.kind) {
      case 'sync': {
        return sync(request, env, tenant);
      }
      case 'export': {
        return exported(request, env, tenant);
      }
      case 'image': {
        return image(request, env, tenant, route.key);
      }
    }
  },
} satisfies ExportedHandler<Env>;
