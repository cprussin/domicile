// What a shell may do beyond drawing the desktop, as its package lists it in
// `domicile.permissions`: `domicile-protocol`'s `Permission`, by its wire names,
// from the generated schema. See docs/SHELL-PERMISSIONS.md.

import type { z } from "zod";

import type { permissionSchema } from "./shell-wire-enums";

export type Permission = z.infer<typeof permissionSchema>;
