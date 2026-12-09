// The planner Worker's bindings (wrangler.jsonc): the PlannerRoom Durable Objects, the R2 bucket for
// images, the built planner's assets, the Cloudflare Access settings, and the KV namespace for OAuth.

import type { AccessEnv } from './auth';
import type { PlannerRoom } from './room';

export interface Env extends AccessEnv {
  readonly ROOM: DurableObjectNamespace<PlannerRoom>;
  readonly IMAGES: R2Bucket;
  readonly ASSETS: Fetcher;
  /** OAuth clients, grants and hashed tokens, managed by @cloudflare/workers-oauth-provider. */
  readonly OAUTH_KV: KVNamespace;
}
