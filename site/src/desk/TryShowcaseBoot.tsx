"use client";

import dynamic from "next/dynamic";

import type { Showcase } from "./showcase-names";

// Only in the browser: a shell takes over the page it's on.
const TryShowcase = dynamic(
  () => import("./TryShowcase").then(({ TryShowcase }) => TryShowcase),
  { ssr: false },
);

/** `showcase`, started once the page is in the browser. */
export const TryShowcaseBoot = ({ showcase }: { showcase: Showcase }) => (
  <TryShowcase showcase={showcase} />
);
