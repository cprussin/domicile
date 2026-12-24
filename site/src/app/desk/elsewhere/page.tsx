import type { Metadata } from "next";

import { css } from "../../../../styled-system/css";
import { elsewhere } from "../../../desk/elsewhere";
import { Accent } from "../../../page/Accent";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: "Not in here",
};

/**
 * What a desk window shows when it's sent to another site: sites don't let
 * other sites frame them, so it says so and offers a tab of its own.
 */
const Elsewhere = async ({
  searchParams,
}: {
  searchParams: Promise<{ url?: string | string[] }>;
}) => {
  const { url } = await searchParams;
  const site = elsewhere(typeof url === "string" ? url : undefined);
  return (
    <Accent product="domicile">
      <main className={pageStyles}>
        <h1 className={titleStyles}>
          {site === undefined
            ? "That won't open in here."
            : `${site.host} won't open in here.`}
        </h1>
        <p className={bodyStyles}>
          This desktop lives inside your browser, and websites don&apos;t let
          other websites put them in a frame. On a real Domicile desktop this
          window is a whole browser.
        </p>
        {site === undefined ? undefined : (
          <a
            className={linkStyles}
            href={site.href}
            rel="noopener noreferrer"
            target="_blank"
          >
            Open {site.host} in a new tab
          </a>
        )}
      </main>
    </Accent>
  );
};

const pageStyles = css({
  display: "grid",
  gap: 5,
  justifyItems: "start",
  marginInline: "auto",
  maxInlineSize: "3xl",
  paddingBlock: 20,
  paddingInline: 6,
});
const titleStyles = css({
  fontFamily: "display",
  fontSize: "4xl",
  fontWeight: "bold",
  lineHeight: "tight",
});
const bodyStyles = css({ color: "muted", fontSize: "lg" });
const linkStyles = css({
  backgroundColor: "accent",
  borderRadius: "full",
  color: "background",
  fontWeight: "semibold",
  paddingBlock: 3,
  paddingInline: 5,
});

export default Elsewhere;
