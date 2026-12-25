import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { BarMenuButtons } from "@domicile-desktop/showcase-kit/bar-menus";
import { useClock } from "@domicile-desktop/showcase-kit/clock";
import type { Readouts } from "@domicile-desktop/showcase-kit/readouts";

import type { Machine } from "./useMachine";

export type SessionName = { session: number; name: string; urgent: boolean };

type Props = {
  box: Box;
  sessions: readonly SessionName[];
  shown: number;
  /** What to say after the sessions, such as how the next window splits. */
  flags: readonly string[];
  readouts: Readouts;
  machine: Machine | undefined;
  messages: number;
  twentyFourHours: boolean;
  onSession: (session: number) => void;
  onMessages: () => void;
};

export const StatusLine = ({
  box,
  flags,
  machine,
  messages,
  onMessages,
  onSession,
  readouts,
  sessions,
  shown,
  twentyFourHours,
}: Props) => {
  const { battery, network, sound } = readouts;
  const now = useClock();
  const facts = [
    ...(machine === undefined
      ? []
      : [`cpu ${machine.cpu}%`, `mem ${machine.memory}%`]),
    ...(sound === undefined
      ? []
      : [sound.muted ? "vol off" : `vol ${sound.percent}`]),
    ...(network === undefined ? [] : [`net ${network.name.toLowerCase()}`]),
    ...(battery === undefined
      ? []
      : [`bat ${battery.percent}%${battery.charging ? "+" : ""}`]),
  ];
  return (
    <nav
      aria-label="Status"
      className="status"
      style={{ height: box.height, left: box.x, top: box.y, width: box.width }}
    >
      <span className="name"> nightjar </span>
      {sessions.map(({ name, session, urgent }) => (
        <button
          aria-current={session === shown}
          data-urgent={urgent}
          key={session}
          onClick={() => {
            onSession(session);
          }}
          type="button"
        >
          {`${session} ${name}${session === shown ? "*" : ""}`.replace(
            " *",
            "*",
          )}
        </button>
      ))}
      {flags.map((flag) => (
        <span key={flag}>[{flag}]</span>
      ))}
      <span className="gap" />
      {messages === 0 ? undefined : (
        <button onClick={onMessages} type="button">
          {`msg ${messages}`}
        </button>
      )}
      {facts.map((fact) => (
        <span key={fact}>{fact}</span>
      ))}
      <BarMenuButtons above by={box.height} />
      <time className="name" dateTime={now.toISOString()}>
        {now
          .toLocaleString("en-US", {
            hour: "2-digit",
            hourCycle: twentyFourHours ? "h23" : "h12",
            minute: "2-digit",
            weekday: "short",
          })
          .toLowerCase()}
      </time>
    </nav>
  );
};
