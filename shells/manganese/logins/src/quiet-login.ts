import type { Extensions } from "@domicile-desktop/sdk/desktop/extensions";
import type {
  WebViewLogin,
  WebViewLoginRequest,
} from "@domicile-desktop/sdk/webview-element";

import { readyToAsk } from "./ask-view";
import type { PasswordManager } from "./password-manager";
import { until } from "./until";

/** How long the manager has to say how many logins match, in milliseconds. */
const COUNT_MS = 1000;

/** How long it then has to fill the one that does, in milliseconds. */
const FILL_MS = 2000;

/**
 * How often it is told to, in milliseconds. Bitwarden counts before its script
 * in the page can fill, and drops what it is told until then.
 */
const TELL_MS = 300;

/** The badge of a manager with one match. */
const ONE_MATCH = "1";

export type QuietAsk = {
  extensions: Pick<Extensions, "list" | "on" | "runCommand">;
  /** One that counts its matches. */
  manager: PasswordManager;
  request: WebViewLoginRequest;
  /** Calls it off. */
  signal: AbortSignal;
  /** The view it asks in, which has the keyboard. */
  view: HTMLWebViewElement;
};

/**
 * What `manager` fills `request` with when one login matches. `undefined` when
 * the choice is the user's: several match, none does, or it gave no answer in
 * time, as while locked.
 */
export const quietLogin = async (
  ask: QuietAsk,
): Promise<WebViewLogin | undefined> => {
  const answer = await within(COUNT_MS, answered(ask));
  if (answer === undefined) {
    return undefined;
  } else {
    const stop = answer.oneMatches ? tellToFill(ask) : () => undefined;
    return within(FILL_MS, answer.login).finally(stop);
  }
};

/** Tells the manager to fill, over and over until stopped or called off. */
const tellToFill = ({ extensions, manager, signal }: QuietAsk) => {
  const tell = () => {
    extensions.runCommand(manager.id, manager.command);
  };
  tell();
  const again = setInterval(tell, TELL_MS);
  const stop = () => {
    clearInterval(again);
  };
  signal.addEventListener("abort", stop, { once: true });
  return stop;
};

/** An ask the manager answered: `login` is on its way. */
type Answer = {
  login: Promise<WebViewLogin | undefined>;
  /** Whether the manager waits to be told to fill its one match. */
  oneMatches: boolean;
};

/** Shows the form and waits for the manager to fill it or count its matches. */
const answered = async ({
  extensions,
  manager,
  request,
  signal,
  view,
}: QuietAsk): Promise<Answer | undefined> => {
  const badge = () =>
    extensions.list?.find(({ id }) => id === manager.id)?.badgeText ?? "";
  const badged = (holds: () => boolean) =>
    until((changed) => extensions.on("change", changed), holds, signal);
  await readyToAsk(view, signal);
  // The count of the page before, until the manager sees this one.
  await badged(() => badge() === "");
  const login = view.askForLogin(request).then((given) => given ?? undefined);
  return Promise.race([
    login.then(() => ({ login, oneMatches: false })),
    badged(() => badge() !== "").then(() =>
      badge() === ONE_MATCH ? { login, oneMatches: true } : undefined,
    ),
  ]);
};

/** What `promise` resolves, or `undefined` after `milliseconds` without. */
const within = async <Value>(
  milliseconds: number,
  promise: Promise<Value>,
): Promise<Value | undefined> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      resolve(undefined);
    }, milliseconds);
  });
  const first = await Promise.race([promise, late]);
  clearTimeout(timer);
  return first;
};
