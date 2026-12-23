// The permissions a shell may list, and which of them Domicile asks about.

import type { Permission } from "@domicile-desktop/sdk/permission";
import { SHELL_PERMISSION_WORDS } from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { z } from "zod";

export const permissionSchema = z.enum(
  Object.keys(SHELL_PERMISSION_WORDS) as [Permission, ...Permission[]],
);

/** Whether the user is asked before a shell may use it. */
export const isAsked = (permission: Permission): boolean =>
  ASKED.has(permission);

const ASKED: ReadonlySet<Permission> = new Set<Permission>([
  "agents",
  "app-requests",
  "assistant",
  "clipboard-history",
  "commands",
  "dbus",
  "dictation",
  "files",
  "fill-logins",
  "notification-center",
  "plain-keys",
  "programs",
  "read-pages",
  "screen",
  "screen-keyboard",
  "signed-in-pages",
  "web-pages",
]);

export type { Permission };
