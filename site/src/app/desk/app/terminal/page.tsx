import type { Metadata } from "next";

import { css } from "../../../../../styled-system/css";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: "foot",
};

const LINES: readonly (readonly [command: string, output: string])[] = [
  ["whoami", "you, on a desktop made of web pages"],
  ["uptime", "up since you opened this tab"],
  [
    "cat /etc/os-release",
    "cat: /etc/os-release: it's a website, there's no /etc",
  ],
  [
    "# on the real thing this is a native Wayland app.",
    "# here it's an iframe. the window around it is real, though.",
  ],
];

/** The desk's terminal: a page standing in for a native app. */
const Terminal = () => (
  <main className={terminalStyles}>
    {LINES.map(([command, output]) => (
      <p key={command}>
        <span className={promptStyles}>~ $ </span>
        {command}
        <br />
        <span className={outputStyles}>{output}</span>
      </p>
    ))}
    <p>
      <span className={promptStyles}>~ $ </span>
      <span className={cursorStyles}>█</span>
    </p>
  </main>
);

const terminalStyles = css({
  alignContent: "start",
  backgroundColor: "syntax.ground",
  color: "syntax.plain",
  display: "grid",
  fontFamily: "code",
  fontSize: "sm",
  gap: 3,
  minBlockSize: "100dvh",
  padding: 4,
});
const promptStyles = css({ color: "syntax.string" });
const outputStyles = css({ color: "syntax.comment" });
const cursorStyles = css({
  _motionSafe: { animation: "pulse 1s steps(1) infinite" },
});

export default Terminal;
