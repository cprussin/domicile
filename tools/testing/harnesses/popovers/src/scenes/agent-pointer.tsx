// An agent's pointer over a window that covers two monitors.

import { AgentSeats } from "@domicile-desktop/manganese-window-management/AgentSeats";

import type { AgentPointer } from "../agent-pointers";
import { MONITORS } from "../agent-pointers";

type Props = { pointer: AgentPointer };

export const AgentPointerScene = ({ pointer: { agent, at } }: Props) => (
  <AgentSeats
    onAnswer={nothing}
    onGiveBack={nothing}
    onStop={nothing}
    screens={MONITORS}
    seats={[
      {
        asking: undefined,
        focused: undefined,
        holds: ["report"],
        id: "agent-1",
        name: agent,
        pointer: at,
        taken: [],
      },
    ]}
    windows={[
      {
        appId: "report",
        depth: 0,
        frame: { height: 1160, width: 1564, x: 0, y: 0 },
        id: "app:report",
      },
    ]}
  />
);

const nothing = () => undefined;
