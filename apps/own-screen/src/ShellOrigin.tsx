import { css } from "../styled-system/css";

/**
 * Where the shell comes from. Its name is whatever its author wrote; this is
 * what the user told Domicile to run.
 */
export const ShellOrigin = ({ shell }: { shell: string }) => (
  <p className={originStyles}>From {shell}</p>
);

const originStyles = css({
  color: "muted",
  fontSize: "sm",
  lineClamp: 2,
  marginBlockStart: 1,
  overflowWrap: "anywhere",
});
