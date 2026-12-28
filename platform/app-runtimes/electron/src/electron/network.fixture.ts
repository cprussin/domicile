// The network a test's Electron modules reach: the test runner's own, as the
// app hands over its realm's.

import type { AppNetwork } from "./network.ts";
import { createSessionNetwork } from "./network.ts";

export const APP_NETWORK: AppNetwork = {
  connect: (url, options) =>
    // Node's and Bun's take the handshake's headers, as browsers' can't.
    new WebSocket(url, options as unknown as string[]),
  fetch: async (input, init) => await fetch(input, init),
  reaches: () => Promise.resolve(true),
  through: () => APP_NETWORK,
};

/** The network of a session that goes by no proxy. */
export const NETWORK = createSessionNetwork(APP_NETWORK, () =>
  Promise.resolve("DIRECT"),
);
