// The agent on the homepage's desk: a script that works in a window of its own
// while the visitor looks around, by Domicile's own account of an agent's
// seat. Manganese draws its pointer, its window's ring and its buttons, as it
// does for a real one.

import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import type { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { Capturing } from "@domicile-desktop/sdk/portal";

/** The page it works in. */
export const AGENT_PAGE = "/desk/app/shopping";
export const AGENT_PAGE_TITLE = "Shopping list";

const SESSION = 1;
const NAME = "Claude";

const LIST = ["Bananas", "Flour", "Butter", "Brown sugar", "Chocolate chips"];
const GOT = ["Bananas", "Butter"];

type Point = { readonly x: number; readonly y: number };

type Options = {
  /** The frame its page is in, once it has one. */
  frame: () => HTMLIFrameElement | undefined;
  /** Less motion: it jumps and pastes, and goes through its list just once. */
  still?: boolean;
  /** Resolves after `ms`; injectable for tests. */
  wait?: (ms: number) => Promise<void>;
};

/**
 * Lets the agent in while `show(true)`, and out again with `show(false)`. It
 * stops for good at the visitor's Stop until its workspace is shown again, and
 * waits while they have its window.
 */
export const agentDemo = (
  fake: FakeDesktop,
  {
    frame,
    still = false,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }: Options,
): { show: (shown: boolean) => void } => {
  /** This run, which a newer one or none replaces. */
  let run: symbol | undefined;
  let pointer: Point | undefined;
  let taken = false;
  let actions: readonly { atMs: number; said: string }[] = [];
  const windowId = () =>
    fake.domicile.browser.windows?.find(({ url }) => url.endsWith(AGENT_PAGE))
      ?.id;

  const tellSeat = () => {
    const id = windowId();
    const seat: Seat | undefined =
      run === undefined || id === undefined
        ? undefined
        : {
            asking: undefined,
            focused: taken ? undefined : id,
            holds: taken ? [] : [id],
            id: `agent-${SESSION.toString()}`,
            name: NAME,
            pointer,
            taken: taken ? [id] : [],
          };
    fake.set({ seats: { list: seat === undefined ? [] : [seat] } });
  };
  const tellSession = () => {
    const id = windowId();
    fake.set({
      portals: {
        capturing:
          run === undefined || id === undefined
            ? []
            : [
                Capturing.Agent(
                  { appId: "", id: SESSION },
                  {
                    actions,
                    agent: NAME,
                    reach: {
                      kind: "windows",
                      windows: [
                        {
                          app: undefined,
                          browser: true,
                          id,
                          title: AGENT_PAGE_TITLE,
                        },
                      ],
                    },
                  },
                ),
              ],
      },
    });
  };
  const did = (said: string) => {
    actions = [{ atMs: Date.now(), said }, ...actions].slice(0, 3);
    tellSession();
  };
  const take = () => {
    if (run !== undefined && !taken) {
      taken = true;
      tellSeat();
    }
  };
  const stop = () => {
    run = undefined;
    taken = false;
    tellSeat();
    tellSession();
  };
  fake.answer("seats.takeOver", take);
  fake.answer("seats.giveBack", () => {
    taken = false;
    tellSeat();
  });
  fake.answer("portals.stopCapturing", stop);

  /** What of its page `name` is, as the page marks it. */
  const part = (name: string): HTMLElement | undefined =>
    frame()?.contentDocument?.querySelector<HTMLElement>(
      `[data-agent-uses="${name}"]`,
    ) ?? undefined;
  /** The middle of `element`, on the desk. */
  const middleOf = (element: Element): Point | undefined => {
    const around = frame()?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return around === undefined
      ? undefined
      : {
          x: around.x + box.x + box.width / 2,
          y: around.y + box.y + box.height / 2,
        };
  };

  const work = async () => {
    const mine = Symbol("run");
    run = mine;
    /** Waits `ms`, then until the window is the agent's; whether it goes on. */
    const on = async (ms: number): Promise<boolean> => {
      await wait(ms);
      while (run === mine && taken) {
        await wait(200);
      }
      return run === mine;
    };
    const click = async (name: string): Promise<boolean> => {
      const target = part(name);
      const to = target === undefined ? undefined : middleOf(target);
      if (target === undefined || to === undefined) {
        return false;
      }
      const from = pointer;
      const steps = from === undefined || still ? 1 : GLIDE_STEPS;
      for (let step = 1; step <= steps; step += 1) {
        pointer = from === undefined ? to : between(from, to, step / steps);
        tellSeat();
        if (!(await on(steps === 1 ? 300 : GLIDE_MS / steps))) {
          return false;
        }
      }
      target.click();
      return on(250);
    };
    const type = async (text: string): Promise<boolean> => {
      const field =
        frame()?.contentDocument?.querySelector<HTMLInputElement>(
          'input[data-agent-uses="name"]',
        ) ?? undefined;
      if (field === undefined || !(await click("name"))) {
        return false;
      }
      // Never focused: the visitor's keyboard stays where it is.
      field.toggleAttribute("data-agent-typing", true);
      let going = true;
      const shown = still ? [text] : prefixes(text);
      for (const so of shown) {
        if (going) {
          field.value = so;
          going = await on(90);
        }
      }
      field.toggleAttribute("data-agent-typing", false);
      return going;
    };
    const shop = async (): Promise<boolean> => {
      if (part("clear")?.matches(":enabled") === true) {
        if (!(await click("clear"))) {
          return false;
        }
        did("Cleared the list");
      }
      for (const item of LIST) {
        if (!(await type(item)) || !(await click("add"))) {
          return false;
        }
        did(`Added ${item}`);
      }
      for (const item of GOT) {
        if (!(await click(`got:${item}`))) {
          return false;
        }
        did(`Ticked ${item}`);
      }
      return on(4000);
    };

    const listening = new AbortController();
    tellSession();
    // Once its window has slid in.
    let going = await on(900);
    if (going) {
      // The visitor's press or key in its window takes it, as on a real desk.
      // The agent's own clicks aren't trusted events.
      const page = frame()?.contentDocument;
      for (const kind of ["pointerdown", "keydown"]) {
        page?.addEventListener(
          kind,
          (event) => {
            if (event.isTrusted) {
              take();
            }
          },
          { signal: listening.signal },
        );
      }
    }
    while (going) {
      going = await shop();
      if (going && still) {
        // Once through, and it rests where it ended.
        return;
      }
    }
    listening.abort();
    if (run === mine) {
      // The visitor closed its window.
      stop();
    }
  };

  return {
    show: (shown) => {
      if (!shown) {
        stop();
      } else if (run === undefined) {
        void work();
      }
    },
  };
};

const GLIDE_MS = 500;
const GLIDE_STEPS = 20;

/** From `from` to `to`, `part` of the way in time, easing in and out. */
const between = (from: Point, to: Point, part: number): Point => {
  const eased = part * part * (3 - 2 * part);
  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased,
  };
};

/** `text` as it's typed: its first letter, its first two, and so on. */
const prefixes = (text: string): readonly string[] =>
  Array.from(text, (_, index) => text.slice(0, index + 1));
