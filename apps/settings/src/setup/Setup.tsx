// Setup: a few questions, one to a screen, that walk a new person through the
// desktop. See docs/SETTINGS.md#setup.

import { logger } from "@domicile-desktop/sdk/logger";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import { css } from "../../styled-system/css";
import { flex, hstack, vstack } from "../../styled-system/patterns";
import { valueAt } from "../config-document";
import type { ConfigEditor } from "../config-editor";
import { isSharing } from "../electron-apps";
import { fillScreen, fillsScreen } from "../fullscreen";
import type {
  HistorySource,
  InstalledElectronApp,
  SettingsHost,
} from "../host";
import { HistoryStep } from "./HistoryStep";
import { House } from "./House";
import { KeyboardStep } from "./KeyboardStep";
import type { LockAfter } from "./LockStep";
import { LockStep } from "./LockStep";
import { LookStep } from "./LookStep";

const log = logger("setup");

/** What setup suggests to someone who has not chosen when to lock. */
const SUGGESTED_LOCK_SECONDS = 15 * 60;

type Props = {
  /** `undefined` for a config that cannot be read. */
  editor: ConfigEditor | undefined;
  /** Whether the desktop opened it, for someone new, not Settings. */
  firstLogin: boolean;
  host: SettingsHost;
  /** Setup is over, finished or skipped. */
  onLeave: () => void;
};

/** One of setup's questions. */
enum Step {
  Keyboard,
  Look,
  History,
  Lock,
}

const ASKING: Readonly<Record<Step, { title: string; about: string }>> = {
  [Step.Keyboard]: {
    about: "Pick the one that matches the letters on your keys.",
    title: "Is this your keyboard?",
  },
  [Step.Look]: {
    about: "Everything changes as you click, apps included.",
    title: "Pick a look",
  },
  [Step.History]: {
    about: "So the sites you know turn up when you start typing.",
    title: "Bring your history",
  },
  [Step.Lock]: {
    about:
      "The screen turns off and locks once nobody has touched it for a while.",
    title: "When should it lock?",
  },
};

/** The welcome, then each question, then the tour on a shell that has one. */
export const Setup = ({ editor, firstLogin, host, onLeave }: Props) => {
  const { apps, sources, tour } = useOffers(host);
  // 0 is the welcome.
  const [at, setAt] = useState(0);
  const heading = useHeadingFocus(at);
  useScreen(host, firstLogin);
  const [lock, setLock] = useState<LockAfter | undefined>(undefined);
  const imports = useRef(new Set<Promise<number>>());
  const [leaving, setLeaving] = useState(false);

  // A config changes for good only where Settings writes it. Any other
  // someone wrote by hand, so it sets the desktop up already.
  const writes = editor !== undefined && !editor.temporary;
  const steps = writes ? stepsFor(editor, sources) : [];
  const step = steps[at - 1];
  const sharing =
    editor === undefined
      ? []
      : apps
          .filter((app) => isSharing(app, editor.settings.electron))
          .map(({ name }) => name);

  const finish = (after: () => Promise<void>) => {
    host
      .finishSetup()
      .catch((error: unknown) => {
        log.error("setup opens again at the next login", error);
      })
      .then(after)
      .catch((error: unknown) => {
        log.error("the shell did not start its tour", error);
      })
      .finally(onLeave);
  };
  const leave = (after: () => Promise<void> = nothing) => {
    setLeaving(true);
    // The window closes after a first login, which would end an import.
    Promise.all(firstLogin ? imports.current : []).then(
      () => {
        finish(after);
      },
      () => {
        // The import has reported why, so setup stays to show it.
        setLeaving(false);
      },
    );
  };
  const addImport = (importing: Promise<number>) => {
    const { current } = imports;
    const remove = () => {
      current.delete(importing);
    };
    current.add(importing);
    importing.then(remove, remove);
  };
  const takeTour = () => {
    leave(host.startTour);
  };
  const skip = () => {
    leave();
  };

  if (step === undefined || editor === undefined) {
    return (
      <Backdrop>
        <main className={welcomeStyles}>
          <House />
          <h1 className={welcomeTitleStyles} ref={heading} tabIndex={-1}>
            Welcome home
          </h1>
          <p className={aboutStyles}>{welcome(steps.length, writes, tour)}</p>
          {sharing.length > 0 && (
            <p className={noteStyles}>{signInAgain(sharing)}</p>
          )}
          <div className={buttonsStyles}>
            {steps.length > 0 ? (
              <Button
                disabled={leaving}
                onClick={() => {
                  // A shell with no command for it still does it for a click.
                  if (!fillsScreen()) {
                    fillScreen();
                  }
                  setAt(1);
                }}
                size="lg"
                variant="accent"
              >
                Set it up
              </Button>
            ) : (
              tour && (
                <Button
                  disabled={leaving}
                  onClick={takeTour}
                  size="lg"
                  variant="accent"
                >
                  Show me around
                </Button>
              )
            )}
            <Button
              loading={leaving}
              onClick={skip}
              size="lg"
              variant="outline"
            >
              Skip to my desktop
            </Button>
          </div>
        </main>
      </Backdrop>
    );
  } else {
    const written = lockAfter(editor);
    const suggested =
      firstLogin && written === "never" ? SUGGESTED_LOCK_SECONDS : written;
    const picked = lock ?? suggested;
    const next = () => {
      if (step === Step.Lock && picked !== written) {
        editor.set(["idle"], lockingAfter(editor, picked));
      }
      if (at < steps.length) {
        setAt(at + 1);
      } else if (tour) {
        takeTour();
      } else {
        skip();
      }
    };
    return (
      <Backdrop>
        <main className={questionStyles}>
          <h1 className={titleStyles} ref={heading} tabIndex={-1}>
            {ASKING[step].title}
          </h1>
          <p className={aboutStyles}>{ASKING[step].about}</p>
          <div className={answersStyles}>
            {step === Step.Keyboard && <KeyboardStep editor={editor} />}
            {step === Step.Look && <LookStep editor={editor} />}
            {step === Step.History && (
              <HistoryStep
                host={host}
                onImport={addImport}
                report={editor.report}
                sources={sources}
              />
            )}
            {step === Step.Lock && (
              <LockStep onChange={setLock} value={picked} />
            )}
          </div>
        </main>
        <footer className={footerStyles}>
          <span className={countStyles}>
            {at} of {steps.length}
          </span>
          <Button disabled={leaving} onClick={skip} size="lg" variant="ghost">
            Skip the rest
          </Button>
          <Button
            disabled={leaving}
            onClick={() => {
              setAt(at - 1);
            }}
            size="lg"
            variant="outline"
          >
            Back
          </Button>
          <Button loading={leaving} onClick={next} size="lg" variant="accent">
            {at === steps.length && !tour ? "Finish" : "Next"}
          </Button>
        </footer>
      </Backdrop>
    );
  }
};

const nothing = () => Promise.resolve();

/** What the welcome says is coming. */
const welcome = (questions: number, writes: boolean, tour: boolean): string => {
  if (!writes) {
    return "Your config already sets this desktop up, so there's nothing to ask.";
  } else if (tour) {
    return `${questions} quick questions, then a one-minute tour. You can change every answer later.`;
  } else {
    return `${questions} quick questions. You can change every answer later.`;
  }
};

/** The most apps the welcome names. */
const MOST_NAMED = 3;

/** Why the apps called `names` ask for a sign-in someone already did. */
const signInAgain = (names: readonly string[]): string => {
  const named =
    names.length > MOST_NAMED
      ? [
          ...names.slice(0, MOST_NAMED - 1),
          `${names.length - MOST_NAMED + 1} more apps`,
        ]
      : names;
  return `${LIST.format(named)} will share the desktop's browser, so you'll need to sign in again the first time.`;
};

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** The questions with something to answer here. */
const stepsFor = (
  { settings }: ConfigEditor,
  sources: readonly HistorySource[],
): Step[] => [
  // Someone with keymaps to switch between has said what they type on.
  ...(settings.input.keyboard.keymaps.length === 0 ? [Step.Keyboard] : []),
  Step.Look,
  ...(sources.length > 0 ? [Step.History] : []),
  Step.Lock,
];

const lockAfter = ({ settings }: ConfigEditor): LockAfter =>
  settings.idle.lock_after_seconds ?? "never";

/** `idle` as the config has it, with the screens dark and locked `after`. */
const lockingAfter = (
  { document }: ConfigEditor,
  after: LockAfter,
): Record<string, unknown> => {
  const { blank_after_seconds, lock_after_seconds, ...rest } = Object(
    valueAt(document, ["idle"]) ?? {},
  );
  return after === "never"
    ? rest
    : { ...rest, blank_after_seconds: after, lock_after_seconds: after };
};

/** What this computer and its shell offer, looked for once. */
const useOffers = (
  host: SettingsHost,
): {
  apps: readonly InstalledElectronApp[];
  sources: readonly HistorySource[];
  tour: boolean;
} => {
  const [apps, setApps] = useState<readonly InstalledElectronApp[]>([]);
  const [sources, setSources] = useState<readonly HistorySource[]>([]);
  const [tour, setTour] = useState(false);
  useEffect(() => {
    let current = true;
    host.importSources().then(
      (found) => {
        if (current) {
          setSources(found);
        }
      },
      (error: unknown) => {
        log.warn("could not look for other browsers' history", error);
      },
    );
    host.electronApps().then(
      (found) => {
        if (current) {
          setApps(found);
        }
      },
      (error: unknown) => {
        log.warn("could not look for Electron apps", error);
      },
    );
    host.tourOffered().then(
      (offered) => {
        if (current) {
          setTour(offered);
        }
      },
      (error: unknown) => {
        log.warn("could not ask the shell for its tour", error);
      },
    );
    return () => {
      current = false;
    };
  }, [host]);
  return { apps, sources, tour };
};

/**
 * Has the shell fill the screen with setup as the desktop opens it. A page
 * can't ask for that itself until someone clicks.
 */
const useScreen = (host: SettingsHost, firstLogin: boolean) => {
  const asked = useRef(false);
  useEffect(() => {
    // The shell does it to the focused window, so only while that is setup.
    if (firstLogin && !asked.current && document.hasFocus() && !fillsScreen()) {
      asked.current = true;
      host.fillScreen().catch((error: unknown) => {
        log.warn("setup runs in its window", error);
      });
    }
  }, [host, firstLogin]);
};

/** Moves the keyboard to each screen's heading as it arrives. */
const useHeadingFocus = (at: number) => {
  const heading = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each screen's heading takes the focus as it arrives
  useEffect(() => {
    heading.current?.focus();
  }, [at]);
  return heading;
};

/** A soft glow in the accent color, behind every screen. */
const Backdrop = ({ children }: { children: ReactNode }) => (
  <div className={backdropStyles}>
    <span aria-hidden className={glowStyles} />
    <span aria-hidden className={glowStyles} data-low="" />
    {children}
  </div>
);

const backdropStyles = flex({
  backgroundColor: "page",
  blockSize: "100%",
  color: "foreground",
  direction: "column",
  isolation: "isolate",
  overflow: "hidden",
  position: "relative",
});

const glowStyles = css({
  "&[data-low]": {
    backgroundImage:
      "radial-gradient(circle, color-mix(in oklab, {colors.private} 30%, transparent), transparent 65%)",
    insetBlockEnd: "-45%",
    insetBlockStart: "auto",
    insetInlineEnd: "-25%",
    insetInlineStart: "auto",
  },
  aspectRatio: "1",
  backgroundImage:
    "radial-gradient(circle, color-mix(in oklab, {colors.accent} 35%, transparent), transparent 65%)",
  inlineSize: "75%",
  insetBlockStart: "-50%",
  insetInlineStart: "-20%",
  pointerEvents: "none",
  position: "absolute",
  zIndex: -1,
});

const welcomeStyles = vstack({
  gap: 4,
  justify: "center",
  minBlockSize: "100%",
  padding: 8,
  textAlign: "center",
});

const buttonsStyles = hstack({ gap: 3, marginBlockStart: 5 });

const headingRaw = css.raw({
  fontWeight: "bold",
  letterSpacing: "tight",
  lineHeight: "tight",
  margin: 0,
  outlineStyle: "none",
});

const welcomeTitleStyles = css(headingRaw, { fontSize: "5xl" });

const titleStyles = css(headingRaw, { fontSize: "4xl" });

const aboutStyles = css({
  color: "muted",
  fontSize: "lg",
  margin: 0,
  maxInlineSize: 140,
});

const noteStyles = css({
  color: "muted",
  fontSize: "sm",
  margin: 0,
  maxInlineSize: 140,
});

const questionStyles = flex({
  alignSelf: "center",
  direction: "column",
  flexGrow: 1,
  gap: 3,
  inlineSize: "min(100%, {spacing.200})",
  // `safe` keeps the title in reach where a short window scrolls.
  justify: "safe center",
  minBlockSize: 0,
  overflowY: "auto",
  padding: 6,
});

const answersStyles = css({ marginBlockStart: 5 });

const footerStyles = hstack({
  alignSelf: "center",
  gap: 2,
  inlineSize: "min(100%, {spacing.200})",
  paddingBlockEnd: 10,
  paddingInline: 6,
});

const countStyles = css({
  color: "muted",
  flexGrow: 1,
  fontVariantNumeric: "tabular-nums",
});
