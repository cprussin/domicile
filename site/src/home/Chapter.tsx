import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import type { Night } from "../benchmarks/night";

/** What a chapter that shows numbers takes. */
export type ChapterProps = {
  night: Night;
  /** `h1` when the chapter is a whole page, in a desk window. */
  heading?: "h1" | "h2" | undefined;
};

type Props = {
  id: string;
  /** The chapter's heading: a page's `h1` when it fills a desk window. */
  title: ReactNode;
  heading?: "h1" | "h2" | undefined;
  lede: ReactNode;
  children?: ReactNode;
};

/** One chapter of the homepage, also a whole page in a desk window. */
export const Chapter = ({
  id,
  title,
  heading: Heading = "h2",
  lede,
  children,
}: Props) => (
  <section aria-labelledby={`${id}-title`} className={chapterStyles} id={id}>
    <Heading className={titleStyles} id={`${id}-title`}>
      {title}
    </Heading>
    <p className={ledeStyles}>{lede}</p>
    {children}
  </section>
);

const chapterStyles = css({
  // Links in the copy, not buttons that go somewhere.
  "& :is(p, caption) a": { color: "accent", textDecoration: "underline" },
  display: "grid",
  gap: 8,
  marginInline: "auto",
  maxInlineSize: "5xl",
  paddingBlock: { base: 14, md: 20 },
  paddingInline: 6,
  scrollMarginBlockStart: 6,
});

const titleStyles = css({
  fontFamily: "display",
  fontSize: { base: "4xl", md: "6xl" },
  fontWeight: "bold",
  letterSpacing: "tight",
  lineHeight: "none",
  textWrap: "balance",
});

const ledeStyles = css({
  color: "muted",
  fontSize: { base: "lg", md: "xl" },
  maxInlineSize: "3xl",
  textWrap: "pretty",
});

/** A short, bold claim, set apart from the copy around it. */
export const Callout = ({
  children,
  preliminary,
}: {
  children: ReactNode;
  /** Whether the numbers behind it are preliminary, and say so. */
  preliminary: boolean;
}) => (
  <p className={calloutStyles}>
    {preliminary ? (
      <span className={preliminaryStyles}>Preliminary </span>
    ) : undefined}
    {children}
  </p>
);

const preliminaryStyles = css({
  color: "muted",
  fontSize: "sm",
  fontWeight: "normal",
  marginInlineEnd: 2,
  textTransform: "uppercase",
});

const calloutStyles = css({
  borderColor: "accent",
  borderInlineStartWidth: "4px",
  fontSize: { base: "xl", md: "2xl" },
  fontWeight: "semibold",
  paddingInlineStart: 5,
});
