import { PagePromptDetails } from "@domicile-desktop/sdk-component-library/PagePromptDetails";
import { pagePromptWords } from "@domicile-desktop/sdk-component-library/page-prompt-words";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { SitePromptAnswer } from "./browser";
import { Sheet } from "./Sheet";
import { siteKind, siteName } from "./site-name";
import type { SitePrompt } from "./site-request";

type Props = {
  answered: boolean;
  onAnswer: (answer: SitePromptAnswer) => void;
  origin: string;
  prompt: SitePrompt;
};

/** Asks what the browser needs to know for a website or an extension. */
export const PromptAsks = ({ answered, onAnswer, origin, prompt }: Props) => {
  const titleId = useId();
  const [choice, setChoice] = useState(0);
  const [text, setText] = useState("");
  const { message, no, title, yes } = pagePromptWords({
    ...prompt,
    site: siteName(origin),
  });
  const accept = () => {
    onAnswer({ choice, kind: "allow", text });
  };
  return (
    // Enter in the PIN's field says yes.
    <form
      aria-labelledby={titleId}
      className={formStyles}
      onSubmit={(event) => {
        event.preventDefault();
        if (!answered) {
          accept();
        }
      }}
    >
      <Sheet
        actions={
          <Answers
            answered={answered}
            no={no}
            onNo={() => {
              onAnswer({ kind: "deny" });
            }}
            onYes={accept}
            yes={yes}
          />
        }
        width="narrow"
      >
        <h1 className={headingStyles} id={titleId}>
          {title}
        </h1>
        <p className={messageStyles}>{message}</p>
        <div className={detailsStyles}>
          <PagePromptDetails
            choice={choice}
            details={prompt.details}
            kind={prompt.kind}
            onChoiceChange={setChoice}
            onTextChange={setText}
            ref={takeKeyboard}
            text={text}
          />
        </div>
      </Sheet>
    </form>
  );
};

/** Why Domicile asks, after "Domicile is asking". */
export const whyPrompt = (origin: string, { kind }: SitePrompt): string =>
  `because ${
    kind.startsWith("extension-") ? "an extension" : siteKind(origin)
  } needs your OK`;

const takeKeyboard = (field: HTMLElement | null) => {
  field?.focus();
};

const formStyles = css({
  display: "flex",
  inlineSize: "full",
  justifyContent: "center",
  maxBlockSize: "full",
  minBlockSize: 0,
});

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 3,
  overflowWrap: "anywhere",
});

const messageStyles = css({
  fontSize: "md",
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});

const detailsStyles = css({
  "&:empty": { display: "none" },
  marginBlockStart: 4,
  overflowWrap: "anywhere",
});
