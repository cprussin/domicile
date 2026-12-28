// Electron's message boxes (`dialog.showMessageBox`), drawn by the shell over
// the window that asks: a `show_message_box` the engine answers with a
// `message_box_answered`. See "Desktop pieces" in
// docs/architecture/ELECTRON-APPS.md.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest, MessageBoxType } from "../engine-wire-types.ts";

/** The most buttons the engine takes on one box. */
export const MOST_BUTTONS = 16;

export type { MessageBoxType };

/** Electron's `MessageBoxOptions`, the parts a box over a window shows. */
export type MessageBoxOptions = {
  message: string;
  type?: MessageBoxType | undefined;
  buttons?: string[] | undefined;
  defaultId?: number | undefined;
  title?: string | undefined;
  detail?: string | undefined;
  checkboxLabel?: string | undefined;
  checkboxChecked?: boolean | undefined;
  cancelId?: number | undefined;
  /**
   * Whether a `&` in a button's label marks the key that presses it. A `_`
   * does otherwise.
   */
  normalizeAccessKeys?: boolean | undefined;
  /** Closes the box as it aborts, which cancels it. */
  signal?: AbortSignal | undefined;
  /** Electron's `noLink`, `icon`, `textWidth`: not shown. */
  [unshown: string]: unknown;
};

/** Electron's `MessageBoxReturnValue`. */
export type MessageBoxReturnValue = {
  response: number;
  checkboxChecked: boolean;
};

/** A box as the engine takes it. */
export type ShowMessageBoxMessage = Extract<
  ElectronRequest,
  { type: "show_message_box" }
>;

/** What a box asks of the engine: itself, and a window for one with none. */
export type MessageBoxRequest = Extract<
  ElectronRequest,
  {
    type:
      | "show_message_box"
      | "close_message_box"
      | "open_window"
      | "destroy_window";
  }
>;

/** The engine's answer to a box. */
export type MessageBoxAnswered = Extract<
  z.infer<typeof electronEventSchema>,
  { type: "message_box_answered" }
>;

const inRange = (index: number | undefined, count: number) =>
  index !== undefined && Number.isInteger(index) && index >= 0 && index < count;

/**
 * Electron's cancel button when the app names none: the first labeled
 * "Cancel" or "No", else the first.
 */
const cancelOf = (buttons: readonly string[]) => {
  const found = buttons.findIndex((label) =>
    ["cancel", "no"].includes(label.replaceAll("&", "").trim().toLowerCase()),
  );
  return found === -1 ? 0 : found;
};

/**
 * `label` without the mark of its access key, which the shell doesn't show.
 * The mark is `&` for `normalizeAccessKeys`, else GTK's `_`. A doubled mark is
 * the character itself.
 */
const withoutAccessKey = (label: string, normalizeAccessKeys: boolean) =>
  label.replaceAll(normalizeAccessKeys ? /&(.?)/g : /_(.)/g, "$1");

/**
 * `options` as the engine's box over `window`, numbered `box`. As Electron,
 * no buttons is one OK, which Enter presses, and a default or cancel past the
 * buttons is ignored. More buttons than the engine takes throws.
 */
export const boxFor = (
  window: number,
  box: number,
  options: MessageBoxOptions,
): ShowMessageBoxMessage => {
  const named = options.buttons ?? [];
  if (named.length > MOST_BUTTONS) {
    throw new RangeError(
      `dialog.showMessageBox takes at most ${MOST_BUTTONS.toString()} buttons on Domicile, and was given ${named.length.toString()}`,
    );
  }
  const buttons = named.length === 0 ? ["OK"] : named;
  const defaultId = named.length === 0 ? 0 : options.defaultId;
  return {
    box,
    box_type: options.type ?? "none",
    buttons: buttons.map((label) =>
      withoutAccessKey(label, options.normalizeAccessKeys ?? false),
    ),
    cancel_id: inRange(options.cancelId, buttons.length)
      ? (options.cancelId as number)
      : cancelOf(buttons),
    checkbox_checked: options.checkboxChecked ?? false,
    checkbox_label: options.checkboxLabel ?? "",
    default_id: inRange(defaultId, buttons.length) ? (defaultId as number) : -1,
    detail: options.detail ?? "",
    message: String(options.message),
    title: options.title ?? "",
    type: "show_message_box",
    window,
  };
};

/** The answer to a box that never shows, as its signal aborted before. */
const canceled = (options: MessageBoxOptions): MessageBoxReturnValue => {
  const { cancel_id, checkbox_checked } = boxFor(1, 1, options);
  return { checkboxChecked: checkbox_checked, response: cancel_id };
};

/** Asks boxes of the engine and hears their answers. */
export const createMessageBoxes = (
  send: (message: MessageBoxRequest) => void,
) => {
  const waiting = new Map<number, (answer: MessageBoxReturnValue) => void>();
  /** The windows opened to show a box, which the app doesn't know of. */
  const own = new Set<number>();
  let next = 1;
  /** Shows `options` over `window`; resolves with the user's answer. */
  const show = (window: number, options: MessageBoxOptions) =>
    new Promise<MessageBoxReturnValue>((resolve) => {
      const box = next++;
      const message = boxFor(window, box, options);
      const { signal } = options;
      // The engine answers a box it closes, unless the user's answer is
      // already on its way.
      const close = () => {
        send({ box, type: "close_message_box", window });
      };
      signal?.addEventListener("abort", close);
      waiting.set(box, (answer) => {
        signal?.removeEventListener("abort", close);
        resolve(answer);
      });
      send(message);
    });
  /** Closes `window` if it is still up and was opened to show a box. */
  const putAway = (window: number) => {
    if (own.delete(window)) {
      send({ type: "destroy_window", window });
    }
  };
  /**
   * Shows `options` in an empty window of its own, numbered `window` and
   * titled `app`, for an app with no window to show it over: the engine shows
   * a box only over a page. Resolves with the user's answer.
   */
  const showAlone = async (
    window: number,
    app: string,
    options: MessageBoxOptions,
  ) => {
    own.add(window);
    send({ title: app, type: "open_window", url: "about:blank", window });
    try {
      return await show(window, options);
    } finally {
      putAway(window);
    }
  };
  return {
    /**
     * Shows `options` over `window`. Resolves with the user's answer, or as
     * canceled once its signal aborts.
     */
    ask: async (window: number, options: MessageBoxOptions) =>
      options.signal?.aborted === true
        ? canceled(options)
        : await show(window, options),
    /** Shows `options` in a window of its own, resolving as `ask`. */
    askAlone: async (
      window: number,
      app: string,
      options: MessageBoxOptions,
    ) =>
      options.signal?.aborted === true
        ? canceled(options)
        : await showAlone(window, app, options),
    /**
     * The user asked to close `window`. One opened for a box goes, and the
     * engine then answers the box with its cancel.
     */
    closeAsked: putAway,
    /** The engine answered a box. */
    hear: (answered: MessageBoxAnswered) => {
      const resolve = waiting.get(answered.box);
      if (resolve === undefined) {
        throw new Error(
          `the engine answered message box ${answered.box.toString()}, which nothing asked`,
        );
      }
      waiting.delete(answered.box);
      resolve({
        checkboxChecked: answered.checkbox_checked,
        response: answered.response,
      });
    },
  };
};

/**
 * The window a message box goes over: the one the app named, else its most
 * recent one, of the windows with a page that show. None when there is none:
 * the engine shows a box only over a window's page, and the shell draws none
 * for a window the app hid.
 */
export const boxWindow = (
  named: unknown,
  windows: {
    getAllWindows: () => {
      id: number;
      isOpen: () => boolean;
      isShowing: () => boolean;
    }[];
  },
): number | undefined => {
  const shown = windows
    .getAllWindows()
    .filter((window) => window.isShowing() && window.isOpen());
  if (named !== undefined && named !== null) {
    const { id } = named as { id: unknown };
    if (typeof id !== "number") {
      throw new TypeError(
        "dialog.showMessageBox takes a BrowserWindow, then its options",
      );
    }
    if (shown.some((window) => window.id === id)) {
      return id;
    }
  }
  return shown.at(-1)?.id;
};
