// The banner on a window the user took from an agent.

import { AgentSeats } from "@domicile-desktop/manganese-window-management/AgentSeats";

import type { WindowBanner } from "../banners";

type Props = { banner: WindowBanner };

export const WindowBannerScene = ({ banner: { agent, width } }: Props) => (
  <AgentSeats
    onAnswer={nothing}
    onGiveBack={nothing}
    onStop={nothing}
    screens={{}}
    seats={[
      {
        asking: undefined,
        focused: undefined,
        holds: [],
        id: "agent-1",
        name: agent,
        pointer: undefined,
        taken: ["report"],
      },
    ]}
    windows={[
      {
        appId: "report",
        depth: 0,
        frame: { height: 300, width, x: 0, y: 0 },
        id: "app:report",
      },
    ]}
  />
);

const nothing = () => undefined;
