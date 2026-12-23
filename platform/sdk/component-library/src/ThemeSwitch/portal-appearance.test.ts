import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { logger } from "@domicile-desktop/sdk/logger";
import type {
  DbusBody,
  DbusSignal,
  Listening,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { Listened, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { waitFor } from "@testing-library/react";

import { followPortalAppearance } from "./portal-appearance";

const NAMESPACE = "org.freedesktop.appearance";

/** `ReadAll`'s answer with every key set. */
const LOUD: Result<DbusBody, SystemError> = Ok({
  body: [
    {
      [NAMESPACE]: {
        "accent-color": {
          signature: "(ddd)",
          value: [0x35 / 255, 0x84 / 255, 0xe4 / 255],
        },
        contrast: { signature: "u", value: 1 },
        "reduced-motion": { signature: "u", value: 1 },
      },
    },
  ],
  signature: "a{sa{sv}}",
});

/** The signals for a reload that unsets every key. */
const UNSET: readonly DbusSignal[] = [
  ["accent-color", { signature: "(ddd)", value: [-1, -1, -1] }],
  ["contrast", { signature: "u", value: 0 }],
  ["reduced-motion", { signature: "u", value: 0 }],
].map((change) => ({
  body: [NAMESPACE, ...change],
  interface: "org.freedesktop.impl.portal.Settings",
  member: "SettingChanged",
  path: "/org/freedesktop/portal/desktop",
  sender: ":1.7",
  signature: "ssv",
}));

/** A portal that answers `ReadAll` with `answer`, and sends signals. */
const portal = (answer: Result<DbusBody, SystemError>) => {
  const signals =
    Promise.withResolvers<
      ReadableStreamDefaultController<Listened<DbusSignal>>
    >();
  const items = new ReadableStream<Listened<DbusSignal>>({
    start: (controller) => {
      signals.resolve(controller);
    },
  });
  return {
    domicile: {
      dbus: {
        call: () => Promise.resolve(answer),
        match: () =>
          Promise.resolve(
            Ok<Listening<Listened<DbusSignal>>, SystemError>({
              ended: new Promise(() => {
                /* never ends on its own */
              }),
              items,
              stop: () => undefined,
            }),
          ),
      },
    },
    send: async (sent: readonly DbusSignal[]) => {
      const controller = await signals.promise;
      for (const signal of sent) {
        controller.enqueue(Listened.Heard(signal));
      }
    },
  };
};

describe("followPortalAppearance", () => {
  it("has applied the desktop's appearance once it resolves", async () => {
    const root = document.createElement("html");

    await followPortalAppearance(portal(LOUD).domicile, root);

    expect(root.getAttribute("style")).toContain("#3584e4");
    expect(root.getAttribute("data-contrast")).toBe("high");
    expect(root.hasAttribute("data-reduced-motion")).toBe(true);
  });

  it("applies a change to it", async () => {
    const root = document.createElement("html");
    const { domicile, send } = portal(LOUD);
    await followPortalAppearance(domicile, root);

    await send(UNSET);
    await waitFor(() => {
      expect(root.hasAttribute("data-reduced-motion")).toBe(false);
    });

    expect(root.getAttribute("style") ?? "").not.toContain("#3584e4");
    expect(root.hasAttribute("data-contrast")).toBe(false);
  });

  it("logs a read that fails, and still resolves, so the app opens in the stock look", async () => {
    const root = document.createElement("html");
    const errors: unknown[][] = [];
    const failure = { kind: SystemErrorKind.Dbus, message: "no portal" };

    await followPortalAppearance(
      portal(Err(failure)).domicile,
      root,
      logger("portals", {
        debug: () => undefined,
        error: (...said: unknown[]) => {
          errors.push(said);
        },
        info: () => undefined,
        warn: () => undefined,
      }),
    );

    expect(root.hasAttributes()).toBe(false);
    expect(JSON.stringify(errors)).toContain("no portal");
  });
});
