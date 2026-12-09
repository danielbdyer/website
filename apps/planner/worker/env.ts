// What the planner's Worker is given (wrangler.jsonc): the people's Durable Objects, the bucket of
// images, the built planner, Cloudflare Access settings, and the KV namespace for OAuth. Written here, so it meets the house's
// bar from birth.

import type { AccessEnv } from './auth';
import type { PlannerRoom } from './room';

export interface Env extends AccessEnv {
  readonly ROOM: DurableObjectNamespace<PlannerRoom>;
  readonly IMAGES: R2Bucket;
  readonly ASSETS: Fetcher;
  /** OAuth clients, grants and hashed tokens, managed by @cloudflare/workers-oauth-provider. */
  readonly OAUTH_KV: KVNamespace;
}
