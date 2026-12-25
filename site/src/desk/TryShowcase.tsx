"use client";

import { Ok, Some } from "@cprussin/option-result";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { useEffect, useRef, useState } from "react";

import { css } from "../../styled-system/css";
import { fakeScreen } from "./fake-screen";
import { loadShowcase } from "./showcase";
import type { Showcase } from "./showcase-names";
import { standInForWindows, TERMINAL } from "./stand-ins";

/** The pages it opens, as a visitor's windows. */
const PAGES = [
  { path: "/docs/shells/quickstart", title: "Write a desktop of your own" },
  { path: "/docs/how-it-works", title: "How Domicile works" },
];
/** Long enough for a shell to take a window for a new one, not one it found. */
const SETTLES = 1200;

/** `showcase`, running on a pretend desktop, with a few windows open. */
export const TryShowcase = ({ showcase }: { showcase: Showcase }) => {
  const root = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const mountedIn = root.current;
    if (mountedIn === null) {
      throw new Error("try: nothing to mount the desktop in");
    } else {
      const fake = new FakeDesktop();
      // A pretend computer has no apps, and whatever runs on it runs in a
      // terminal: a shell's command line answers with a window, a new one
      // each time.
      const apps: Record<string, string> = { foot: TERMINAL };
      let launched = 0;
      fake.answer("apps.installed", () => Ok([]));
      fake.answer("apps.terminal", () => Ok(Some(["foot"])));
      fake.answer("processes.launch", (argv) => {
        launched += 1;
        const appId = `foot-${launched.toString()}`;
        apps[appId] = TERMINAL;
        fake.appear(appId, { title: argv.join(" ") });
      });
      const { stop } = standInForWindows(mountedIn, {
        apps,
        pageOf: (window) =>
          fake.domicile.browser.windows?.find(({ id }) => id === window)?.url,
      });
      const resize = () => {
        fake.set({ displays: { list: [fakeScreen()] } });
      };
      resize();
      window.addEventListener("resize", resize);
      let stopped = false;
      const later = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));
      loadShowcase(showcase)
        .then(async (shell) => {
          // Strict mode's first run stops before the shell lands.
          if (!stopped) {
            shell(mountedIn, fake.domicile);
            await later(SETTLES);
            for (const { path, title } of PAGES) {
              if (!stopped) {
                fake.openBrowser(`${window.location.origin}${path}`, { title });
                await later(150);
              }
            }
            if (!stopped) {
              fake.appear("foot", { title: "foot" });
            }
          }
        })
        .catch((error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: the visitor sees the frame say so
          console.error(`try: ${showcase} didn't start`, error);
          setFailed(true);
        });
      return () => {
        stopped = true;
        stop();
        window.removeEventListener("resize", resize);
      };
    }
  }, [showcase]);
  return (
    <>
      <div className={rootStyles} ref={root} />
      {failed ? (
        <p className={failedStyles} role="alert">
          This desktop didn't start. Reload to try again.
        </p>
      ) : undefined}
    </>
  );
};

const rootStyles = css({ inset: 0, position: "fixed" });
const failedStyles = css({
  blockSize: "fit-content",
  inset: 0,
  margin: "auto",
  position: "fixed",
  textAlign: "center",
});
