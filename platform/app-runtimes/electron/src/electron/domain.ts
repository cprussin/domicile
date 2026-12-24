// Node's `domain`, as the app's `require("domain")` gets it. Node's own
// patches every promise, which the sandbox the host shares its process with
// refuses. Loggers that only look for a domain around them (roarr, in
// global-agent) find none; an app that makes one is told why it can't.

const noDomains = () => {
  throw new Error(
    "Domicile runs an Electron app's main without Node's domains: its sandbox keeps the domain module from loading",
  );
};

/** What stands for Node's `domain` module. */
export const NO_DOMAINS = {
  active: null,
  create: noDomains,
  createDomain: noDomains,
  Domain: class Domain {
    constructor() {
      noDomains();
    }
  },
};
