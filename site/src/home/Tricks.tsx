import { css } from "../../styled-system/css";
import { Media } from "../media/Media";
import { Chapter } from "./Chapter";

const TRICKS: readonly {
  title: string;
  body: string;
  media: string;
  alt: string;
}[] = [
  {
    alt: "Windows closing in smoke, cloth and a swarm, and workspaces on a cube, all drawn by shader effects",
    body: "Windows are elements, so a shell can put shaders on any of them. Even a game, at full speed.",
    media: "release-effects",
    title: "Shaders on any window",
  },
  {
    alt: "A game, a video, a terminal and Wikipedia in a grid, restyled by one CSS rule after another",
    body: "Restyle the whole desktop with CSS, websites and native apps alike.",
    media: "possible-css",
    title: "CSS on everything",
  },
  {
    alt: "Claude opening a page in its own window and searching there with its own pointer while you type in yours",
    body: "An agent gets a pointer and keyboard of its own and reads windows as text. It works beside you, not instead of you.",
    media: "release-agents",
    title: "Room for an agent",
  },
  {
    alt: "A browser extension's popup listing the websites on three workspaces, then switching to one",
    body: "Browser extensions run on the desktop itself, so your password manager fills in logins in native apps too.",
    media: "possible-extensions",
    title: "Extensions see the whole desktop",
  },
];

/** What a compositor made of a browser engine can do that the others can't. */
export const Tricks = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="tricks"
    lede="A compositor that's also a browser engine gets to do things the others can't, without a plugin in sight."
    title="Things a compositor can't usually do."
  >
    <ul className={gridStyles}>
      {TRICKS.map(({ alt, body, media, title }) => (
        <li className={cardStyles} key={title}>
          <Media alt={alt} name={media} />
          <h3 className={cardTitleStyles}>{title}</h3>
          <p className={cardBodyStyles}>{body}</p>
        </li>
      ))}
    </ul>
  </Chapter>
);

const gridStyles = css({
  display: "grid",
  gap: 4,
  gridTemplateColumns: { md: "1fr 1fr" },
  listStyle: "none",
  padding: 0,
});
const cardStyles = css({
  alignContent: "start",
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "grid",
  gap: 2,
  padding: 4,
});
const cardTitleStyles = css({ fontSize: "xl", fontWeight: "semibold" });
const cardBodyStyles = css({ color: "muted" });
