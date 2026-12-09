// What the planner's Worker is given (wrangler.jsonc): the people's Durable Objects, the bucket of
// images, the built planner, and how Cloudflare Access is reached. Written here, so it meets the house's
// bar from birth.

import type { AccessEnv } from './auth';
import type { PlannerRoom } from './room';

export interface Env extends AccessEnv {
  readonly ROOM: DurableObjectNamespace<PlannerRoom>;
  readonly IMAGES: R2Bucket;
  readonly ASSETS: Fetcher;
}
