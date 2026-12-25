import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { BarMenuButtons } from "@domicile-desktop/showcase-kit/bar-menus";
import { useClock } from "@domicile-desktop/showcase-kit/clock";
import type { Readouts } from "@domicile-desktop/showcase-kit/readouts";

/** How tall the band is. */
export const BAND = 56;

type Props = {
  screen: Box;
  /** The name of the place in view, or of its square. */
  title: string;
  square: string;
  here: number;
  everywhere: number;
  readouts: Readouts;
  messages: number;
  twentyFourHours: boolean;
  onFind: () => void;
  onMessages: () => void;
  onWhole: () => void;
  whole: boolean;
};

/** The black band across the top of a map: where this is, and the time. */
export const Band = ({
  everywhere,
  here,
  messages,
  onFind,
  onMessages,
  onWhole,
  readouts,
  screen,
  square,
  title,
  twentyFourHours,
  whole,
}: Props) => {
  const now = useClock();
  const { battery, network, sound } = readouts;
  const facts = [
    network?.name,
    sound === undefined
      ? undefined
      : `Sound ${sound.muted ? "off" : `${sound.percent}%`}`,
    battery === undefined
      ? undefined
      : `${battery.charging ? "Charging" : "Battery"} ${battery.percent}%`,
  ].filter((fact) => fact !== undefined);
  return (
    <header
      className="band"
      style={{
        height: BAND,
        left: screen.x,
        top: screen.y,
        width: screen.width,
      }}
    >
      <h1>{title}</h1>
      <p>
        {title === square ? undefined : (
          <>
            {square}
            <br />
          </>
        )}
        {countOf(here, everywhere)}
      </p>
      <nav>
        <button onClick={onFind} type="button">
          Find
        </button>
        <button onClick={onWhole} type="button">
          {whole ? "Go back" : "Whole map"}
        </button>
        <BarMenuButtons by={BAND} />
        {messages === 0 ? undefined : (
          <button onClick={onMessages} type="button">
            {messages === 1 ? "1 message" : `${messages} messages`}
          </button>
        )}
      </nav>
      {facts.map((fact) => (
        <span key={fact}>{fact}</span>
      ))}
      <time dateTime={now.toISOString()}>
        {now.toLocaleTimeString("en-US", {
          hour: "numeric",
          hourCycle: twentyFourHours ? "h23" : "h12",
          minute: "2-digit",
        })}
      </time>
    </header>
  );
};

const countOf = (here: number, everywhere: number): string => {
  if (everywhere === 0) {
    return "No windows yet";
  } else {
    const windows = here === 1 ? "1 window" : `${here} windows`;
    return `${windows} here, ${everywhere} on the map`;
  }
};
