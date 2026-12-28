import { Switch } from "@domicile-desktop/sdk-component-library/Switch";
import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { useState } from "react";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { SitePromptAnswer } from "./browser";
import { Sheet } from "./Sheet";
import { siteKind, siteName } from "./site-name";
import type { SiteLink } from "./site-request";

type Props = {
  answered: boolean;
  link: SiteLink;
  onAnswer: (answer: SitePromptAnswer) => void;
  origin: string;
};

/** Asks whether a website may open a link in an application. */
export const LinkAsks = ({
  answered,
  link: { mayRemember, url },
  onAnswer,
  origin,
}: Props) => {
  const [remember, setRemember] = useState(false);
  const site = siteName(origin);
  const kind = kindOf(url);
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no="Don't open"
          onNo={() => {
            onAnswer({ kind: "deny" });
          }}
          onYes={() => {
            onAnswer({ choice: remember ? 1 : 0, kind: "allow", text: "" });
          }}
          yes="Open"
        />
      }
      width="narrow"
    >
      <span className={iconStyles}>
        <AppWindowIcon aria-hidden size={32} />
      </span>
      <h1 className={headingStyles}>Let {site} open an app?</h1>
      <p className={meansStyles}>
        It hands this link to the app you use for {kind} links:
      </p>
      <p className={linkStyles}>{url}</p>
      {mayRemember && (
        <div className={rememberStyles}>
          <Switch
            checked={remember}
            disabled={answered}
            label={`Always let ${site} open ${kind} links`}
            onCheckedChange={setRemember}
          />
        </div>
      )}
    </Sheet>
  );
};

/** Why Domicile asks, after "Domicile is asking". */
export const whyLink = (origin: string): string =>
  `because ${siteKind(origin)} wants to open an app`;

/** What people call the link by: `zoommtg`. */
const kindOf = (url: string): string => new URL(url).protocol.slice(0, -1);

const iconStyles = css({
  color: "accent",
  display: "flex",
  marginBlockEnd: 3.5,
});

// Never cut: a long address would hide what the site wants.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  overflowWrap: "anywhere",
});

const meansStyles = css({ fontSize: "md", marginBlockStart: 2.5 });

const linkStyles = css({
  color: "muted",
  fontFamily: "mono",
  fontSize: "sm",
  marginBlockStart: 2.5,
  maxBlockSize: 24,
  overflowWrap: "anywhere",
  overflowY: "auto",
});

const rememberStyles = css({
  marginBlockStart: 4.5,
  overflowWrap: "anywhere",
});
