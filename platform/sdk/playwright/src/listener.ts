import { z } from "zod";
import type { Seat } from "./seat.ts";
import { isShellAddress } from "./shell-address.ts";

/** What stands between the desktop and Playwright. */
export type Listener = {
  /** Takes a line the desktop printed. */
  readonly hear: (line: string) => void;
  /** Takes a message Playwright is about to send. */
  readonly sent: (message: object) => void;
};

export type Listening = {
  readonly seat: Seat;
  /** Drive the windows the script didn't open too. */
  readonly everyWindow: boolean;
  /** Sends the desktop a message of the listener's own. */
  readonly say: (message: object) => void;
  /** Hands Playwright a message. */
  readonly tell: (message: object) => void;
};

/**
 * Hands `tell` the desktop's messages as Playwright, made for a browser of its
 * own, needs them:
 *
 * - The browser's windows are guests of the shell's page, which Chrome calls
 *   `webview`, or `other` before they load. Playwright takes only `page`.
 * - Playwright's test runner writes what its pages show to disk when a test
 *   fails. So it never hears of a window the script didn't open, unless it
 *   asked for `everyWindow`.
 * - A window opens on a workspace the user isn't on, and until a keyboard is
 *   in it the shell gives its page no size, so nothing in it could be clicked.
 *   The script's own goes there before Playwright hears it opened.
 * - `page.bringToFront()` puts the script's keyboard in the window, never the
 *   user's.
 * - Playwright dismisses a dialog no listener takes. It hears only of those in
 *   windows the script opened: the rest are the user's to answer.
 */
export const listener = ({
  everyWindow,
  say,
  seat,
  tell,
}: Listening): Listener => {
  /** Targets the script opened, or that those opened. */
  const ours = new Set<string>();
  /** The target of each session Playwright knows. */
  const targets = new Map<string, string>();
  /** The `Target.createTarget`s not answered yet. */
  const opening = new Set<number>();
  /** The `Page.bringToFront`s not answered yet. */
  const bringing = new Set<number>();
  /**
   * Sessions attached meanwhile, with what they said. A window is attached
   * before the answer that says it's the script's.
   */
  const held = new Map<string, Held>();
  /** Sessions being let go of. */
  const refused = new Set<string>();
  let lastId = OWN_IDS;

  const ask = (method: string, params: object, sessionId?: string) => {
    lastId += 1;
    say({ id: lastId, method, params, sessionId });
  };

  const attach = (attached: Attached) => {
    const { sessionId, targetInfo } = attached.params;
    const { openerId, targetId, type } = targetInfo;
    // What opened it, or the page a frame of another site is in.
    const from = openerId ?? targets.get(attached.sessionId ?? "") ?? "";
    if (ours.has(from)) {
      ours.add(targetId);
    }
    targets.set(sessionId, targetId);
    tell({
      ...attached,
      params: {
        ...attached.params,
        targetInfo: {
          ...targetInfo,
          type: ["other", "webview"].includes(type) ? "page" : type,
        },
      },
    });
  };

  const isShown = ({ params: { targetInfo } }: Attached): boolean =>
    everyWindow ||
    ours.has(targetInfo.targetId) ||
    ours.has(targetInfo.openerId ?? "") ||
    // Attached only when the script asked for it.
    isShellAddress(targetInfo.url);

  const refuse = (sessionId: string) => {
    refused.add(sessionId);
    // A new page waits for whoever attached to it.
    ask("Runtime.runIfWaitingForDebugger", {}, sessionId);
    ask("Target.detachFromTarget", { sessionId });
  };

  /** Tells Playwright of the held windows that are its own. */
  const settle = () => {
    for (const [sessionId, { attached, said }] of held) {
      if (isShown(attached)) {
        held.delete(sessionId);
        attach(attached);
        for (const message of said) {
          tell(message);
        }
      } else if (opening.size === 0) {
        held.delete(sessionId);
        refuse(sessionId);
      }
    }
  };

  const focus = (window: string) =>
    seat.turn(() =>
      seat.domicile.run([
        "focus-window",
        "--agent",
        String(seat.session),
        window,
      ]),
    );

  const open = async ({ id, result }: z.infer<typeof openedSchema>) => {
    try {
      await focus(result.window);
      tell({ id, result });
    } catch (error) {
      // Playwright never learns of it, so nobody else would close it.
      ask("Target.closeTarget", { targetId: result.targetId });
      tell({ error: { message: String(error) }, id });
    }
  };

  /** `Page.bringToFront`: the desktop names the window, and focuses nothing. */
  const bring = async (message: z.infer<typeof namedSchema>) => {
    const { id, result, sessionId } = message;
    try {
      await focus(result.window);
      tell({ id, result: {}, sessionId });
    } catch (error) {
      tell({ error: { message: String(error) }, id, sessionId });
    }
  };

  const answered = (message: z.infer<typeof answerSchema>) => {
    opening.delete(message.id);
    const opened = openedSchema.safeParse(message);
    if (opened.success) {
      ours.add(opened.data.result.targetId);
      settle();
      void open(opened.data);
    } else {
      settle();
      tell(message);
    }
  };

  return {
    hear: (line) => {
      const message = messageSchema.parse(JSON.parse(line));
      const { id, sessionId } = message;
      const answer = answerSchema.safeParse(message);
      const attached = attachedSchema.safeParse(message);
      const detached = detachedSchema.safeParse(message);
      const waiting = sessionId === undefined ? undefined : held.get(sessionId);
      if (id !== undefined && id > OWN_IDS) {
        // An answer to the listener itself.
      } else if (sessionId !== undefined && refused.has(sessionId)) {
        // From a window Playwright doesn't know.
      } else if (waiting !== undefined) {
        waiting.said.push(message);
      } else if (
        detached.success &&
        refused.delete(detached.data.params.sessionId)
      ) {
        // The end of one.
      } else if (answer.success && opening.has(answer.data.id)) {
        answered(answer.data);
      } else if (answer.success && bringing.delete(answer.data.id)) {
        const named = namedSchema.safeParse(message);
        if (named.success) {
          void bring(named.data);
        } else {
          tell(message);
        }
      } else if (!attached.success) {
        if (
          message.method !== "Page.javascriptDialogOpening" ||
          ours.has(targets.get(sessionId ?? "") ?? "")
        ) {
          tell(message);
        }
      } else if (sessionId !== undefined || isShown(attached.data)) {
        // A frame or worker of a page Playwright knows, or a window of its own.
        attach(attached.data);
      } else if (opening.size > 0) {
        held.set(attached.data.params.sessionId, {
          attached: attached.data,
          said: [],
        });
      } else {
        refuse(attached.data.params.sessionId);
      }
    },
    sent: (message) => {
      const call = callSchema.safeParse(message);
      if (call.success) {
        const { id, method } = call.data;
        (method === "Target.createTarget" ? opening : bringing).add(id);
      }
    },
  };
};

/** The listener numbers its messages from here, far past Playwright's. */
const OWN_IDS = 1_500_000_000;

const messageSchema = z.looseObject({
  id: z.number().optional(),
  method: z.string().optional(),
  sessionId: z.string().optional(),
});

type Message = z.infer<typeof messageSchema>;

const attachedSchema = z.looseObject({
  method: z.literal("Target.attachedToTarget"),
  params: z.looseObject({
    sessionId: z.string(),
    targetInfo: z.looseObject({
      openerId: z.string().optional(),
      targetId: z.string(),
      type: z.string(),
      url: z.string(),
    }),
  }),
  sessionId: z.string().optional(),
});

type Attached = z.infer<typeof attachedSchema>;

type Held = {
  readonly attached: Attached;
  readonly said: Message[];
};

const detachedSchema = z.looseObject({
  method: z.literal("Target.detachedFromTarget"),
  params: z.looseObject({ sessionId: z.string() }),
});

/** What the desktop answers with a window. */
const callSchema = z.looseObject({
  id: z.number(),
  method: z.enum(["Page.bringToFront", "Target.createTarget"]),
});

const answerSchema = z.looseObject({ id: z.number() });

/** The desktop's answer to `Target.createTarget`, which names the window. */
const openedSchema = z.looseObject({
  id: z.number(),
  result: z.looseObject({ targetId: z.string(), window: z.string() }),
});

const namedSchema = z.looseObject({
  id: z.number(),
  result: z.looseObject({ window: z.string() }),
  sessionId: z.string().optional(),
});
