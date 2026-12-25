// The permissions a shell may list, and which of them Domicile asks about.

import type { Permission } from "@domicile-desktop/sdk/permission";
import {
  SHELL_PERMISSION_WORDS,
  shellPermissionNamed,
} from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { z } from "zod";

export const permissionSchema = z.enum(
  Object.keys(SHELL_PERMISSION_WORDS) as [Permission, ...Permission[]],
);

/**
 * One a shell asks for, with its website after it where it is for one:
 * "signed-in-pages https://mail.google.com".
 */
export const wantedSchema = z
  .string()
  .refine((name) => shellPermissionNamed(name) !== undefined, {
    error: "no such permission",
  });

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
  "screen",
  "screen-keyboard",
  "signed-in-pages",
  "web-pages",
]);

export type { Permission };
