import { describe, expect, it } from "bun:test";
import type { Option, Result } from "@cprussin/option-result";
import { Err, None, Ok, Some } from "@cprussin/option-result";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { FakeDomicileHost } from "./fake-host";
import { followIconTheme } from "./followed-icon-theme";
import type { watchIconTheme } from "./icon-theme";
import type { SystemError } from "./system";
import { SystemErrorKind } from "./system";

type Report = (theme: Result<Option<string>, SystemError>) => void;

/** A watch the test reports through, and how often it was started. */
const watching = () => {
  const reports = Promise.withResolvers<Report>();
  const state = { started: 0 };
  const listeners: Report[] = [];
  const watch: typeof watchIconTheme = (_system, listener) => {
    state.started += 1;
    listeners.push(listener);
    reports.resolve(listener);
    return () => undefined;
  };
  return { listeners, report: reports.promise, state, watch };
};

describe("followIconTheme", () => {
  it("answers with the theme as last reported, from one watch", async () => {
    const { report, state, watch } = watching();
    const theme = followIconTheme(new FakeDomicileHost().domicile, watch);
    const first = theme();

    (await report)(Ok(Some("Papirus")));
    expect(await first).toBe("Papirus");
    (await report)(Ok(None()));
    expect(await theme()).toBeUndefined();
    (await report)(Ok(Some("Adwaita")));
    expect(await theme()).toBe("Adwaita");
    expect(state.started).toBe(1);
  });

  it("logs a theme it cannot read, and answers hicolor", async () => {
    const logged = Promise.withResolvers<unknown[]>();
    spyOnConsoleError().mockImplementationOnce((...args) => {
      logged.resolve(args);
    });
    const { report, watch } = watching();
    const theme = followIconTheme(new FakeDomicileHost().domicile, watch);
    const refused = { kind: SystemErrorKind.Dbus, message: "no portal" };

    (await report)(Err(refused));

    expect(await theme()).toBeUndefined();
    expect(await logged.promise).toStrictEqual([
      "[sdk]",
      "Could not read the icon theme; drawing hicolor icons",
      JSON.stringify(refused),
    ]);
  });

  it("answers a theme refused while locked once the desktop unlocks", async () => {
    const fake = new FakeDomicileHost();
    fake.set({ locked: true });
    const { listeners, watch } = watching();
    const theme = followIconTheme(fake.domicile, watch);
    const asked = theme();
    listeners[0]?.(
      Err({ kind: SystemErrorKind.Locked, message: "the desktop is locked" }),
    );

    fake.set({ locked: false });
    listeners[1]?.(Ok(Some("Papirus")));

    expect(await asked).toBe("Papirus");
    expect(await theme()).toBe("Papirus");
  });
});
