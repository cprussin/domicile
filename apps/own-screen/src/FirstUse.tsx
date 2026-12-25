import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ShellPermissionRow } from "@domicile-desktop/sdk-component-library/ShellPermissionRow";
import { shellPermissionName } from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Answer } from "./browser";
import { EverydayList } from "./EverydayList";
import { PublishedBy } from "./PublishedBy";
import type { Question } from "./question";
import { Sheet } from "./Sheet";
import { ShellOrigin } from "./ShellOrigin";

type Props = {
  answered: boolean;
  onAnswer: (answer: Answer) => void;
  question: Question;
};

/**
 * Asks whether a shell that has not run before may be the desktop, and which of
 * the permissions it lists it may have. Each starts off. The everyday ones it
 * lists come with running it, so those are only told of.
 */
export const FirstUse = ({
  answered,
  onAnswer,
  question: { everyday, id, name, permissions, publisher, shell, starting },
}: Props) => {
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set());
  return (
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
            {starting ? "Use Domicile's desktop" : "Keep my desktop"}
          </Button>
          <div className={agreeStyles}>
            <Button
              disabled={answered}
              onClick={() => {
                onAnswer({ allowed: [...allowed], kind: "agreed" });
              }}
              size="lg"
              variant="accent"
            >
              {allowed.size === 0
                ? `Use ${name}`
                : `Allow ${allowed.size.toString()} and use ${name}`}
            </Button>
          </div>
        </>
      }
      note={
        permissions.length === 0
          ? undefined
          : "You can leave the switches off, and change them any time in Settings."
      }
      width="wide"
    >
      <h1 className={headingStyles}>Use {name} as your desktop?</h1>
      <ShellOrigin shell={shell} />
      {publisher !== undefined && <PublishedBy publisher={publisher} />}
      <div className={everydayStyles}>
        <span className={iconStyles}>
          <AppWindowIcon aria-hidden size={22} />
        </span>
        <p>
          It will show your windows, open your apps, and control sound, Wi-Fi,
          Bluetooth and brightness, like any desktop.
        </p>
      </div>
      {permissions.length > 0 && (
        <>
          <h2 className={alsoStyles}>It would also like to</h2>
          <div>
            {permissions.map(({ permission, reason, site }) => {
              const wanted = shellPermissionName({ permission, site });
              return (
                <ShellPermissionRow
                  checked={allowed.has(wanted)}
                  disabled={answered}
                  key={wanted}
                  onCheckedChange={(checked) => {
                    setAllowed(flipped(allowed, wanted, checked));
                  }}
                  permission={permission}
                  says={
                    reason === undefined ? undefined : { reason, shell: name }
                  }
                  site={site}
                />
              );
            })}
          </div>
        </>
      )}
      {everyday.length > 0 && <EverydayList key={id} permissions={everyday} />}
    </Sheet>
  );
};

const flipped = (
  allowed: ReadonlySet<string>,
  wanted: string,
  checked: boolean,
): ReadonlySet<string> => {
  const next = new Set(allowed);
  if (checked) {
    next.add(wanted);
  } else {
    next.delete(wanted);
  }
  return next;
};

const agreeStyles = css({
  "& > *": { inlineSize: "full" },
  flex: 1,
  minInlineSize: 0,
});

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 2,
  overflowWrap: "anywhere",
});

const everydayStyles = flex({ gap: 3.5, marginBlock: 3.5 });

const iconStyles = css({
  color: "muted",
  display: "flex",
  paddingBlockStart: 0.5,
});

const alsoStyles = css({
  fontSize: "md",
  fontWeight: "semibold",
  marginBlockStart: 1,
});
