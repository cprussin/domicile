import { createRoot } from "react-dom/client";

import type { Send } from "./browser";
import { ready } from "./browser";
import type { Ask } from "./mount-page";
import { TrialCard } from "./TrialCard";
import { trialSchema } from "./trial-schema";

/** The card's two ways to the browser. */
export type TrialBrowser = {
  /** Has the browser call `ask` for each trial, and each change to it. */
  listen: (ask: Ask) => void;
  send: Send;
};

/**
 * Mounts the card over a shell the user is trying in `root` and says it is
 * ready. The browser then asks about the trial, once for each.
 */
export const mountTrial = (
  root: HTMLElement,
  { listen, send }: TrialBrowser,
): void => {
  const react = createRoot(root);
  listen((asked) => {
    react.render(
      <TrialCard
        onDrawn={(width, height) => {
          send("drew", [width, height]);
        }}
        onPick={(...pick) => {
          send("answer", pick);
        }}
        onTyped={() => {
          send("typed");
        }}
        trial={trialSchema.parse(asked)}
      />,
    );
  });
  ready(send);
};
