import type { ReactNode } from "react";

import { NIGHT } from "../benchmarks/night";
import { Compositor } from "./Compositor";
import { Different } from "./Different";
import { Electron } from "./Electron";
import { Faster } from "./Faster";
import { Proof } from "./Proof";

type Where = "page" | "window";

/** The homepage's chapters, in order: each is also a desk window's page. */
export const CHAPTERS: readonly {
  slug: string;
  /** Its window's title on the desk. */
  title: string;
  render: (where: Where) => ReactNode;
}[] = [
  {
    render: (where) => <Compositor where={where} />,
    slug: "compositor",
    title: "What is this?",
  },
  {
    render: (where) => <Faster heading={headingIn(where)} night={NIGHT} />,
    slug: "faster",
    title: "Faster",
  },
  {
    render: (where) => <Electron heading={headingIn(where)} night={NIGHT} />,
    slug: "electron",
    title: "Electron",
  },
  {
    render: (where) => <Proof heading={headingIn(where)} night={NIGHT} />,
    slug: "proof",
    title: "Benchmarks",
  },
  {
    render: (where) => <Different heading={headingIn(where)} />,
    slug: "different",
    title: "What else?",
  },
];

const headingIn = (where: Where) => (where === "window" ? "h1" : "h2");
