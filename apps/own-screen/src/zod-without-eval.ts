// Keeps zod from compiling its parsers with `Function`, which a chrome:// page
// refuses. Imported before any module that makes a schema.

import { config } from "zod";

config({ jitless: true });
