// The agents panel with 12 Claude Code sessions in control, each holding a
// window whose title is too long for its row.

import { Agents } from "@domicile-desktop/manganese-bar-module-agents";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { Capturing } from "@domicile-desktop/sdk/portal";
import { DomicileProvider } from "@domicile-desktop/sdk-react/domicile-provider";

import { Bar } from "../Bar";

/** A window title too long for a row, so it must not squeeze the row's button. */
const LONG_TITLE = "Sample File Upload Form on a page with a long title";

const SESSIONS = Array.from({ length: 12 }, (_, index) =>
  Capturing.Agent(
    { appId: "", id: index + 1 },
    {
      actions: [
        { atMs: Date.now(), said: "Clicked Submit" },
        { atMs: Date.now(), said: "Read Pull requests" },
      ],
      agent: "Claude Code",
      reach: {
        kind: "windows",
        windows: [
          {
            app: undefined,
            browser: true,
            id: `w${(index + 1).toString()}`,
            title: LONG_TITLE,
          },
        ],
      },
    },
  ),
);

/** `SESSIONS` in control, each one's seat typing in a window of its own. */
const DESKTOP = new FakeDesktop();
for (const { id } of SESSIONS) {
  DESKTOP.appear(`w${id.toString()}`, { title: LONG_TITLE });
}
DESKTOP.set({
  portals: { capturing: SESSIONS, requests: [] },
  seats: {
    list: SESSIONS.map(({ id }) => ({
      asking: undefined,
      focused: `w${id.toString()}`,
      holds: [`w${id.toString()}`],
      id: `agent-${id.toString()}`,
      name: "Claude Code",
      pointer: undefined,
      taken: [],
    })),
  },
});

export const AgentsScene = () => (
  <DomicileProvider domicile={DESKTOP.domicile}>
    <Bar>
      <Agents />
    </Bar>
  </DomicileProvider>
);
