import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import { DomicilePage } from "../page/DomicilePage";

type Props = {
  children: ReactNode;
  /** What the title says, in a line or two under it. */
  lede?: string | undefined;
  title: string;
};

/** A gallery page under the site's header: its title, then its content. */
export const ShellsLayout = ({ children, lede, title }: Props) => (
  <DomicilePage>
    <main className={mainStyles}>
      <h1 className={titleStyles}>{title}</h1>
      {lede === undefined ? undefined : <p className={ledeStyles}>{lede}</p>}
      {children}
    </main>
  </DomicilePage>
);

const mainStyles = css({
  marginInline: "auto",
  maxInlineSize: "6xl",
  paddingBlockEnd: 24,
  paddingBlockStart: 12,
  paddingInline: 6,
});

const titleStyles = css({
  fontFamily: "display",
  fontSize: { base: "4xl", md: "6xl" },
  fontWeight: "bold",
  letterSpacing: "tight",
  lineHeight: "none",
  maxInlineSize: "3xl",
  textWrap: "balance",
});

const ledeStyles = css({
  color: "muted",
  fontSize: "lg",
  marginBlockStart: 4,
  maxInlineSize: "2xl",
});
