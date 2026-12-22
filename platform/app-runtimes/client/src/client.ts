// A client of `domicile-app-host`, over `./framed-client`. The protocol is
// `domicile_app_host`'s, whose schema the messages here are generated from
// (`./wire-schemas`, `./wire-types`).

import type { z } from "zod";

import type { Answered, FramedClient, Spawn } from "./framed-client";
import { framedClient } from "./framed-client";
import { appEventSchema, appReplySchema } from "./wire-schemas";
import type { AppRequest } from "./wire-types";

export type { AppRequest } from "./wire-types";

/**
 * Starts the host: an app passes
 * `() => domicile.processes.spawn(["domicile-app-host"], { stdin: true })`,
 * so the program it starts is written where its package's policy is checked,
 * and this client can start nothing else.
 */
export type StartHost = Spawn;

/** A reply the host gives to one request, without its `id`. */
export type AppReply = z.output<typeof appReplySchema>;

/** A reply but `refused`, which `ask` rejects with. */
export type Answer = Answered<AppReply>;

/** A message the host sends unasked. */
export type AppEvent = z.output<typeof appEventSchema>;

/** The host, as an app asks it things. */
export type AppHost = Pick<FramedClient<AppRequest, AppReply>, "ask" | "start">;

/** What `spawnedAppHost` needs. */
export type Options = {
  spawn: StartHost;
  /**
   * Hears each event: a message without an `id`. Without it an event is a
   * bad message.
   */
  onEvent?: ((event: AppEvent) => void) | undefined;
};

/** The host as a process the app spawns. */
export const spawnedAppHost = ({ onEvent, spawn }: Options): AppHost =>
  framedClient<AppRequest, AppReply, AppEvent>({
    name: "The app host",
    onEvent,
    parseEvent: (message) => appEventSchema.parse(message),
    parseReply: (message) => appReplySchema.parse(message),
    spawn,
  });
