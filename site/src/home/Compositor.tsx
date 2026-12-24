import { css } from "../../styled-system/css";
import { Media } from "../media/Media";
import { Chapter } from "./Chapter";

type Props = {
  /** `window` when it fills a window of the desk on the homepage. */
  where: "page" | "window";
};

/** What Domicile is: the first chapter, and the page's `h1`. */
export const Compositor = ({ where }: Props) => (
  <Chapter
    heading="h1"
    id="compositor"
    lede={
      <>
        Domicile is a Wayland compositor and desktop platform made from
        Chromium. Not a browser on a desktop: the browser engine <em>is</em> the
        desktop. It draws your windows, your bar and every web page, once, in
        one place.
      </>
    }
    title="Chromium, turned into a compositor."
  >
    <ul className={pointsStyles}>
      <li>
        <strong>Native apps</strong> are elements: <code>{"<app app-id>"}</code>{" "}
        sits in the page beside the bar.
      </li>
      <li>
        <strong>Websites</strong> are elements too:{" "}
        <code>{"<webview src>"}</code>, no browser window around them.
      </li>
      <li>
        <strong>The shell</strong> is a web app. Restyle the whole desktop with
        CSS; rewrite it in React.
      </li>
    </ul>
    <Media
      alt="SuperTuxKart, a web page and Big Buck Bunny side by side in one shell"
      name="hero"
    />
    {where === "window" ? (
      <p className={asideStyles}>
        You&apos;re looking at it. That bar, these windows, the tabs:
        that&apos;s Manganese, Domicile&apos;s own shell, running for real in
        your browser. The only fake part is the computer.
      </p>
    ) : undefined}
  </Chapter>
);

const pointsStyles = css({
  "& code": { color: "accent", fontFamily: "code", fontSize: "0.9em" },
  display: "grid",
  fontSize: "lg",
  gap: 3,
  listStyle: "none",
  padding: 0,
});

const asideStyles = css({ color: "muted", fontStyle: "italic" });
