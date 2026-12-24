"use client";

import { useEffect, useRef } from "react";

import { css } from "../../styled-system/css";
import { standInForWindows } from "./stand-ins";

type Props = {
  /** Each chapter's page, in order: one workspace each. */
  chapters: readonly { slug: string; title: string }[];
  /** Back to the plain page, for good. */
  onLeave: () => void;
  /** Back to the plain page, this once: the desk didn't boot. */
  onFail: () => void;
  /** The desk is up, with every window's page loaded. */
  onReady: () => void;
};

const TERMINAL = "/desk/app/terminal";

/**
 * Manganese, for real, on a pretend computer: each chapter's page in a
 * browser window on a workspace of its own.
 */
export const Desk = ({ chapters, onLeave, onFail, onReady }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mountedIn = root.current;
    if (mountedIn === null) {
      throw new Error("desk: nothing to mount manganese in");
    } else {
      return boot(mountedIn, chapters, { onFail, onLeave, onReady });
    }
  }, [chapters, onLeave, onFail, onReady]);
  return <div className={deskStyles} ref={root} />;
};

/**
 * Runs manganese in `mountedIn`, then opens the chapters; returns how to stop
 * driving it. Manganese itself stays until the page reloads.
 */
const boot = (
  mountedIn: HTMLElement,
  chapters: Props["chapters"],
  { onFail, onLeave, onReady }: Pick<Props, "onFail" | "onLeave" | "onReady">,
): (() => void) => {
  let pageOf = (_window: string): string | undefined => undefined;
  const { framesLoaded, stop } = standInForWindows(mountedIn, {
    apps: { foot: TERMINAL },
    pageOf: (window) => pageOf(window),
  });
  let stopped = false;
  let resize: (() => void) | undefined;
  Promise.all([
    import("@domicile-desktop/manganese"),
    import("@domicile-desktop/sdk/fake-desktop"),
  ])
    .then(async ([{ DEFAULT_BAR, runManganese }, { FakeDesktop }]) => {
      // Strict mode's first run stops before the imports land.
      if (!stopped) {
        const fake = new FakeDesktop();
        pageOf = (window) =>
          fake.domicile.browser.windows?.find(({ id }) => id === window)?.url;
        fake.set({ displays: { list: [display()] } });
        runManganese({
          bar: {
            ...DEFAULT_BAR,
            right: [
              <SiteLinks key="site" onLeave={onLeave} />,
              ...DEFAULT_BAR.right,
            ],
          },
        })(mountedIn, fake.domicile);
        resize = () => {
          fake.set({ displays: { list: [display()] } });
        };
        window.addEventListener("resize", resize);
        await openChapters(fake, chapters);
        await Promise.race([
          framesLoaded().then(() => settled(mountedIn)),
          // A page that never loads, or a motion that never ends, mustn't
          // keep the desk behind the splash.
          new Promise((resolve) => setTimeout(resolve, READY_AT_MOST)),
        ]);
        if (!stopped) {
          onReady();
        }
      }
    })
    .catch((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: the plain page stands in, so say why
      console.error("desk: manganese didn't boot", error);
      onFail();
    });
  return () => {
    stopped = true;
    if (resize !== undefined) {
      window.removeEventListener("resize", resize);
    }
    stop();
  };
};

/** The longest the desk waits for its pages and motions, in milliseconds. */
const READY_AT_MOST = 8000;

type Fake = InstanceType<
  typeof import("@domicile-desktop/sdk/fake-desktop").FakeDesktop
>;

/**
 * Each chapter in a browser window on a workspace of its own, the first beside
 * a terminal; then back to the first.
 */
const openChapters = async (
  fake: Fake,
  chapters: Props["chapters"],
): Promise<void> => {
  const later = () => new Promise((resolve) => setTimeout(resolve, 50));
  for (const [index, { slug, title }] of chapters.entries()) {
    fake.press(`Meta+${(index + 1).toString()}`);
    await later();
    if (index === 0) {
      fake.appear("foot", { title: "foot" });
      await later();
    }
    fake.openBrowser(`${window.location.origin}/desk/${slug}`, { title });
    await later();
    if (index === 0) {
      // Side by side, so the desk opens on two windows.
      fake.press("Meta+e");
      await later();
    }
  }
  fake.press("Meta+1");
};

/**
 * Once every motion in `element` that ends has ended or been cut short:
 * windows sliding in.
 */
const settled = async (element: HTMLElement): Promise<void> => {
  await Promise.allSettled(
    element
      .getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation.effect?.getComputedTiming().endTime !==
          Number.POSITIVE_INFINITY,
      )
      .map((animation) => animation.finished),
  );
};

const display = () => ({
  adaptiveSync: "unsupported" as const,
  hdr: "unsupported" as const,
  height: window.innerHeight,
  modeHeight: window.innerHeight,
  modeWidth: window.innerWidth,
  name: "domicile-desktop.com",
  peakLuminance: 0,
  refreshMhz: 60_000,
  scale: 1,
  sdrWhite: 0,
  transform: "normal" as const,
  width: window.innerWidth,
  x: 0,
  y: 0,
});

/** The site's own links, in the bar. */
const SiteLinks = ({ onLeave }: { onLeave: () => void }) => (
  <span className={linksStyles}>
    <a href="/docs">Docs</a>
    <a href="https://github.com/cprussin/domicile">GitHub</a>
    <button onClick={onLeave} type="button">
      Leave the desktop
    </button>
  </span>
);

const deskStyles = css({
  backgroundColor: "background",
  inset: 0,
  position: "fixed",
  zIndex: 50,
});
const linksStyles = css({
  "& a, & button": {
    _hover: { textDecoration: "underline" },
    cursor: "pointer",
  },
  alignItems: "center",
  display: "flex",
  fontSize: "sm",
  gap: 4,
  paddingInline: 2,
});
