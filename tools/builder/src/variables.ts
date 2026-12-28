import { env } from "node:process";

import type { Variables } from "./reach";

/** The user's variables. A box is given only the ones `reach.ts` picks. */
export const variables: Variables = env;
