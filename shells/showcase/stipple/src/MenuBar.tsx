import { useClock } from "@domicile-desktop/showcase-kit/clock";
import type { MenuItem } from "@domicile-desktop/showcase-kit/page-commands";
import { useReadouts } from "@domicile-desktop/showcase-kit/readouts";
import { ShownMenuList } from "@domicile-desktop/showcase-kit/ShownMenuList";
import { useRef } from "react";

import { BAR } from "./frames";
import { Sprite } from "./Sprite";
import { batterySprite, LOGO } from "./sprites";

export type Menu = {
  name: string;
  /** Whether the page added it, to be seen at a glance. */
  added?: boolean | undefined;
  groups: readonly (readonly MenuItem[])[];
};

type Props = {
  /** The first is the desk's own, under its sign. */
  menus: readonly Menu[];
  /** The {@link Menu.name} of the one that is down. */
  open: string | undefined;
  onOpen: (name: string | undefined) => void;
  twentyFourHours: boolean;
};

export const MenuBar = ({ menus, onOpen, open, twentyFourHours }: Props) => {
  const bar = useRef<HTMLElement>(null);
  const down = menus.find(({ name }) => name === open);
  return (
    <>
      <nav aria-label="Menus" className="bar" ref={bar}>
        {menus.map(({ added, name }, index) => (
          <button
            aria-expanded={name === open}
            aria-label={name}
            data-added={added}
            data-title={name}
            key={name}
            onClick={(event) => {
              // A press opens it below; this is Enter or Space.
              if (event.detail === 0) {
                onOpen(name);
              }
            }}
            onPointerDown={(event) => {
              // Keeps the keyboard in an open menu, which closes on losing it.
              event.preventDefault();
              onOpen(name === open ? undefined : name);
            }}
            onPointerEnter={() => {
              if (open !== undefined) {
                onOpen(name);
              }
            }}
            type="button"
          >
            {index === 0 ? <Sprite rows={LOGO} /> : name}
          </button>
        ))}
        <Readouts twentyFourHours={twentyFourHours} />
      </nav>
      {down === undefined ? undefined : (
        <ShownMenuList
          key={down.name}
          menu={{
            at: {
              x:
                bar.current?.querySelector<HTMLElement>(
                  `[data-title="${down.name}"]`,
                )?.offsetLeft ?? 0,
              y: BAR,
            },
            close: () => {
              onOpen(undefined);
            },
            groups: down.groups,
          }}
        />
      )}
    </>
  );
};

const Readouts = ({ twentyFourHours }: { twentyFourHours: boolean }) => {
  const { battery, network, sound } = useReadouts();
  const now = useClock();
  return (
    <div className="readouts">
      {sound === undefined ? undefined : (
        <span>{sound.muted ? "Muted" : `Sound ${sound.percent}`}</span>
      )}
      {network === undefined ? undefined : <span>{network.name}</span>}
      {battery === undefined ? undefined : (
        <span
          title={`${battery.percent}%${battery.charging ? ", charging" : ""}`}
        >
          <Sprite rows={batterySprite(battery.percent)} />
        </span>
      )}
      <time dateTime={now.toISOString()}>
        {now.toLocaleString("en-US", {
          hour: "numeric",
          hour12: !twentyFourHours,
          minute: "2-digit",
          weekday: "short",
        })}
      </time>
    </div>
  );
};
