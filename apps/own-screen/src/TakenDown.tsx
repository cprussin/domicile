import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";

import { css } from "../styled-system/css";
import type { Answer } from "./browser";
import { Sheet } from "./Sheet";
import { ShellOrigin } from "./ShellOrigin";

type Props = {
  answered: boolean;
  name: string;
  onAnswer: (answer: Answer) => void;
  shell: string;
  why: string;
};

/**
 * Says the shell on the desktop was taken out of the gallery, and offers
 * Domicile's own. It switches nothing unasked.
 */
export const TakenDown = ({ answered, name, onAnswer, shell, why }: Props) => (
  <Sheet
    actions={
      <>
        <Button
          disabled={answered}
          onClick={() => {
            onAnswer({ kind: "declined" });
          }}
          size="lg"
          variant="primary"
        >
          Keep using it
        </Button>
        <div className={switchStyles}>
          <Button
            disabled={answered}
            onClick={() => {
              onAnswer({ allowed: [], kind: "agreed" });
            }}
            size="lg"
            variant="accent"
          >
            Switch to Manganese
          </Button>
        </div>
      </>
    }
    note="Your windows stay open. If you keep it, Domicile asks again the next time you log in."
    width="narrow"
  >
    <span className={iconStyles}>
      <WarningIcon aria-hidden size={32} />
    </span>
    <h1 className={headingStyles}>Stop using {name}?</h1>
    <ShellOrigin shell={shell} />
    <p className={saysStyles}>Domicile took this shell out of the gallery.</p>
    <p className={saysStyles}>{why}</p>
  </Sheet>
);

const switchStyles = css({
  "& > *": { inlineSize: "full" },
  flex: 1,
  minInlineSize: 0,
});

const iconStyles = css({ color: "warning", display: "flex" });

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 2,
  marginBlockStart: 3.5,
  overflowWrap: "anywhere",
});

const saysStyles = css({
  fontSize: "md",
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});
