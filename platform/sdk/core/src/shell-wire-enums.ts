// Generated from `platform/core/protocol/wire/protocol.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/core/protocol`, write its schema afresh (see `tests/schema.rs`
// there) and run `bun run generate` in `platform/sdk/core`.
//
// The wire's closed sets of names that only shells read, so a shell
// parses what the compositor tells it. The engine has no copy of these.

import { z } from "zod";

/**
 * Something a shell may do beyond drawing the desktop, as its package lists
 * it in `domicile.permissions`. See `docs/SHELL-PERMISSIONS.md`.
 */
export const permissionSchema = z.enum([
  "battery",
  "brightness",
  "sound",
  "bluetooth",
  "network",
  "commands",
  "apps",
  "casting",
  "keep-awake",
  "notify",
  "web-pages",
  "menus",
  "icon-theme",
  "media",
  "hardware",
  "displays",
  "links",
  "search-files",
  "clipboard-history",
  "notification-center",
  "app-requests",
  "agents",
  "assistant",
  "screen",
  "screen-keyboard",
  "dictation",
  "fill-logins",
  "browser",
  "read-pages",
  "signed-in-pages",
  "extensions",
  "downloads",
  "plain-keys",
  "files",
  "programs",
  "dbus",
]);

/** What a client asked the pointer to do over its window. */
export const pointerConstraintSchema = z.enum(["lock", "confine"]);
