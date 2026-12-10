import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Appearance } from "@domicile-desktop/sdk/desktop/appearance";
import { logger } from "@domicile-desktop/sdk/logger";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { followPortalAppearance } from "./portal-appearance";

const PLAIN = {
  accentColor: undefined,
  highContrast: false,
  reducedMotion: false,
};

const LOUD = {
  accentColor: "#3584e4",
  highContrast: true,
  reducedMotion: true,
};

/** A desktop that never answers: the stand-in watch reports instead. */
const DESKTOP = {
  dbus: {
    call: () => new Promise<never>(() => undefined),
    match: () => new Promise<never>(() => undefined),
  },
};

/** A watch whose reports the test sends, and a log the test reads. */
const watched = () => {
  const listeners: ((
    appearance: Result<Appearance, SystemError>,
  ) => void)[] = [];
  const errors: unknown[][] = [];
  const root = document.createElement("html");
  followPortalAppearance(
    DESKTOP,
    root,
    (_domicile, listener) => {
      listeners.push(listener);
      return () => undefined;
    },
    logger("appearance", {
      debug: () => undefined,
      error: (...said: unknown[]) => {
        errors.push(said);
      },
      info: () => undefined,
      warn: () => undefined,
    }),
  );
  return {
    errors,
    report: (appearance: Result<Appearance, SystemError>) => {
      for (const listener of listeners) {
        listener(appearance);
      }
    },
    root,
  };
};

describe("followPortalAppearance", () => {
  it("applies each appearance the portal gives", () => {
    const { report, root } = watched();

    report(Ok(LOUD));
    expect(root.getAttribute("data-contrast")).toBe("high");
    expect(root.hasAttribute("data-reduced-motion")).toBe(true);
    expect(root.getAttribute("style")).toContain("#3584e4");

    report(Ok(PLAIN));
    expect(root.hasAttribute("data-contrast")).toBe(false);
    expect(root.hasAttribute("data-reduced-motion")).toBe(false);
    expect(root.getAttribute("style") ?? "").not.toContain("#3584e4");
  });

  it("logs a read that fails and keeps the page's look", () => {
    const { errors, report, root } = watched();
    const failure = { kind: SystemErrorKind.Dbus, message: "no portal" };

    report(Ok(LOUD));
    report(Err(failure));

    expect(root.getAttribute("data-contrast")).toBe("high");
    expect(root.getAttribute("style")).toContain("#3584e4");
    expect(errors).toHaveLength(1);
  });
});
