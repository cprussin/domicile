// What to say in place of a page that shows nothing.

import type { PageProblem } from "@domicile-desktop/manganese-browser/usePageProblem";

import { siteNamed } from "./site-named";

export type ProblemWords = { title: string; message: string };

export const problemWords = (problem: PageProblem): ProblemWords => {
  switch (problem.kind) {
    case "gone": {
      return problem.reason === "oom"
        ? {
            message: "It used more memory than this computer could give it.",
            title: "This page ran out of memory",
          }
        : {
            message: "Something went wrong while showing it.",
            title: "This page crashed",
          };
    }
    case "http": {
      return {
        message: "The site answered with an error and nothing to show.",
        title: `${siteNamed(problem.url)} isn't working`,
      };
    }
    case "certificate": {
      return {
        message: `Someone could be pretending to be ${siteNamed(problem.url)}, and could see what you send it.`,
        title: "Your connection isn't private",
      };
    }
    case "warning": {
      return {
        message:
          "The browser stopped it before it loaded. It may try to trick you or harm your computer.",
        title: `${siteNamed(problem.url)} may be dangerous`,
      };
    }
    case "network": {
      return problem.error === "ERR_INTERNET_DISCONNECTED"
        ? {
            message: "Connect to the internet and try again.",
            title: "You're offline",
          }
        : {
            message: "Check the address, or try again in a moment.",
            title: `Can't reach ${siteNamed(problem.url)}`,
          };
    }
  }
};
