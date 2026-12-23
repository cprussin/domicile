import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ShellPermissionIcon } from "@domicile-desktop/sdk-component-library/ShellPermissionIcon";
import {
  allowsNearlyEverything,
  SHELL_PERMISSION_WORDS,
} from "@domicile-desktop/sdk-component-library/shell-permission-words";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import type { Answer } from "./browser";
import type { Question } from "./question";
import { Sheet } from "./Sheet";
import { ShellOrigin } from "./ShellOrigin";

type Props = {
  answered: boolean;
  onAnswer: (answer: Answer) => void;
  question: Question;
};

/** Asks about the one permission a running shell reached for. */
export const OneMore = ({
  answered,
  onAnswer,
  question: { name, permissions, shell },
}: Props) => {
  const [asked, ...more] = permissions;
  if (asked === undefined || more.length > 0) {
    throw new Error(
      `A running shell asks for one permission at a time, not ${permissions.length.toString()}`,
    );
  }
  const { permission, reason } = asked;
  const { alone, does, means } = SHELL_PERMISSION_WORDS[permission];
  return (
    <Sheet
      actions={
        <div className={answersStyles}>
          <Button
            disabled={answered}
            onClick={() => {
              onAnswer({ kind: "declined" });
            }}
            size="lg"
            variant="primary"
          >
            Don't allow
          </Button>
          <Button
            disabled={answered}
            onClick={() => {
              onAnswer({ allowed: [permission], kind: "agreed" });
            }}
            size="lg"
            variant="primary"
          >
            Allow
          </Button>
        </div>
      }
      note={`${name} can ask this only once. After that, it's a switch in Settings.`}
      width="narrow"
    >
      <span
        className={iconStyles}
        data-warning={allowsNearlyEverything(permission) ? "" : undefined}
      >
        <ShellPermissionIcon permission={permission} size={32} />
      </span>
      <h1 className={headingStyles}>
        Let {name} {uncapitalized(does)}?
      </h1>
      <ShellOrigin shell={shell} />
      <p className={meansStyles}>{alone ?? means}</p>
      {reason !== undefined && (
        <p className={saysStyles}>
          {name} says: “{reason}”
        </p>
      )}
    </Sheet>
  );
};

const uncapitalized = (sentence: string): string =>
  sentence.charAt(0).toLowerCase() + sentence.slice(1);

const answersStyles = grid({ columns: 2, flex: 1, gap: 3 });

const iconStyles = css({
  "&[data-warning]": { color: "warning" },
  color: "accent",
  display: "flex",
});

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 3,
  marginBlockStart: 3.5,
  overflowWrap: "anywhere",
});

const meansStyles = css({ fontSize: "md", marginBlockStart: 2.5 });

// The shell writes this, so it can be any length.
const saysStyles = css({
  color: "muted",
  fontSize: "sm",
  lineClamp: 4,
  marginBlockStart: 2.5,
  overflowWrap: "anywhere",
});
