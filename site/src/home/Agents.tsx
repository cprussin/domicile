import { css } from "../../styled-system/css";
import { CodeBlock } from "../code/CodeBlock";
import { Media } from "../media/Media";
import { Chapter } from "./Chapter";
import { Points } from "./Points";

const CONNECT = "claude mcp add --scope user domicile -- domicile mcp";

const POINTS: readonly { title: string; body: string }[] = [
  {
    body: "Each agent has its own pointer, keyboard and clipboard, and usually a workspace you aren't on. Yours never move.",
    title: "It works beside you",
  },
  {
    body: "Websites and apps reach an agent as text and buttons it can name, so it isn't guessing at pixels in a screenshot.",
    title: "It reads, not squints",
  },
  {
    body: "Share every window or only the ones you pick. Click into a window to take it back, or stop the agent from the bar.",
    title: "You're in charge",
  },
  {
    body: "Several agents work at once, in windows of their own, without interrupting each other or you.",
    title: "Bring a few",
  },
];

/** AI agents that use the desktop while its owner does. */
export const Agents = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="agents"
    lede="Let Claude, Codex or ChatGPT use your real apps and signed-in websites while you keep working. Everyone gets their own pointer."
    title="Agents are good at web pages. Your desktop is one."
  >
    <Media
      alt="Claude opening a page in its own window and searching there with its own pointer while you type in yours"
      name="release-agents"
    />
    <Points points={POINTS} />
    <div className={connectStyles}>
      <p className={mutedStyles}>Add your desktop to Claude Code:</p>
      <CodeBlock code={CONNECT} copy language="bash" />
      <p>
        <a href="/docs/manganese/agents">Set up Claude, Codex or ChatGPT</a>
      </p>
    </div>
  </Chapter>
);

const mutedStyles = css({ color: "muted" });
const connectStyles = css({ display: "grid", gap: 3, minInlineSize: 0 });
