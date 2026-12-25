import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Publisher } from "./question";

/** The project a shell's package was built from, or that nobody can tell. */
export const PublishedBy = ({ publisher: { repository } }: Props) =>
  repository === undefined ? (
    <p className={unknownStyles}>
      <WarningIcon aria-hidden className={iconStyles} size={18} />
      Nobody can tell who published this. Use it only if you trust where you
      heard of it.
    </p>
  ) : (
    <p className={knownStyles}>Published by {repository}</p>
  );

type Props = { publisher: Publisher };

const knownStyles = css({
  color: "muted",
  fontSize: "sm",
  lineClamp: 2,
  overflowWrap: "anywhere",
});

const unknownStyles = flex({
  color: "warning",
  fontSize: "sm",
  gap: 2,
  marginBlockStart: 2.5,
});

const iconStyles = css({ flexShrink: 0, marginBlockStart: 0.5 });
