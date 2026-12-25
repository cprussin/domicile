import { ShellPermissionIcon } from "@domicile-desktop/sdk-component-library/ShellPermissionIcon";
import {
  allowsNearlyEverything,
  shellPermissionName,
  shellPermissionWords,
} from "@domicile-desktop/sdk-component-library/shell-permission-words";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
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
  const { permission, reason, site } = asked;
  const { alone, does, means } = shellPermissionWords({ permission, site });
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no="Don't allow"
          onNo={() => {
            onAnswer({ kind: "declined" });
          }}
          onYes={() => {
            onAnswer({
              allowed: [shellPermissionName({ permission, site })],
              kind: "agreed",
            });
          }}
          yes="Allow"
        />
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

const iconStyles = css({
  "&[data-warning]": { color: "warning" },
  color: "accent",
  display: "flex",
});

// Never cut: a website's name can be any length, and cut it could read as
// another's. The shell's own is short already.
const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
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
