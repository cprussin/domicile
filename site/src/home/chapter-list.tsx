import type { ReactNode } from "react";

import { NIGHT } from "../benchmarks/night";
import { Agents } from "./Agents";
import { Build } from "./Build";
import { Compositor } from "./Compositor";
import { Lighter } from "./Lighter";
import { Privacy } from "./Privacy";
import { Tricks } from "./Tricks";
import { Try } from "./Try";

type Where = "page" | "window";

/** The homepage's chapters, in order: each is also a desk window's page. */
export const CHAPTERS: readonly {
  slug: string;
  /** Its window's title on the desk, and its name on the tour. */
  title: string;
  render: (where: Where) => ReactNode;
}[] = [
  {
    render: (where) => <Compositor where={where} />,
    slug: "compositor",
    title: "What is this?",
  },
  {
    render: (where) => <Lighter heading={headingIn(where)} night={NIGHT} />,
    slug: "lighter",
    title: "Lighter",
  },
  {
    render: (where) => <Agents heading={headingIn(where)} />,
    slug: "agents",
    title: "Agents",
  },
  {
    render: (where) => <Privacy heading={headingIn(where)} />,
    slug: "privacy",
    title: "Privacy",
  },
  {
    render: (where) => <Build heading={headingIn(where)} />,
    slug: "build",
    title: "Build your own",
  },
  {
    render: (where) => <Tricks heading={headingIn(where)} />,
    slug: "tricks",
    title: "Tricks",
  },
  {
    render: (where) => <Try heading={headingIn(where)} night={NIGHT} />,
    slug: "try",
    title: "Try it",
  },
];

const headingIn = (where: Where) => (where === "window" ? "h1" : "h2");
