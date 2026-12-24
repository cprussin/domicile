import { css } from "../../styled-system/css";
import { Chapter } from "./Chapter";

const THINGS: readonly { title: string; body: string }[] = [
  {
    body: "The shell is a web page, so the desktop is built like one: components, CSS, hot reload. Manganese is React; yours can be anything.",
    title: "A desktop you write in React",
  },
  {
    body: "Browser extensions run on the desktop itself, so your password manager fills in logins in native apps too.",
    title: "Extensions see the whole desktop",
  },
  {
    body: "Windows are elements, so a shell can put CSS and shaders on any of them. Blur a window, tint it, bend it.",
    title: "Effects on any window",
  },
  {
    body: "Agents get a pointer and keyboard of their own and read windows as text, so they work beside you, not instead of you.",
    title: "Room for an agent",
  },
];

/** What no other compositor can do. */
export const Different = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="different"
    lede="A compositor that's also a browser engine gets to do things the others can't, without a plugin in sight."
    title="Not just another compositor."
  >
    <ul className={gridStyles}>
      {THINGS.map(({ body, title }) => (
        <li className={cardStyles} key={title}>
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
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "grid",
  gap: 2,
  padding: 6,
});
const cardTitleStyles = css({ fontSize: "xl", fontWeight: "semibold" });
const cardBodyStyles = css({ color: "muted" });
