import type { InstalledApp } from "@domicile-desktop/sdk/system";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import type { MenuItem } from "@domicile-desktop/showcase-kit/page-commands";

import { Command } from "./command";
import type { Look } from "./look";
import { PATTERNS, SHADE_NAMES, SHADES } from "./look";
import type { Menu } from "./MenuBar";

type Desktop = {
  apps: readonly InstalledApp[];
  windows: readonly OpenWindow[];
  active: OpenWindow | undefined;
  look: Look;
  run: (command: Command, window?: OpenWindow | undefined) => void;
  openApp: (app: InstalledApp) => void;
  openHome: () => void;
  activate: (id: string) => void;
  setLook: (change: Partial<Look>) => void;
  showAbout: () => void;
};

/** What the menu bar's menus hold now. */
export const menusOf = ({
  activate,
  active,
  apps,
  look,
  openApp,
  openHome,
  run,
  setLook,
  showAbout,
  windows,
}: Desktop): readonly Menu[] => {
  const command = (label: string, asked: Command, keys?: string): MenuItem => ({
    keys,
    label,
    run: () => {
      run(asked);
    },
  });
  const onWindow = (label: string, asked: Command, keys: string): MenuItem => ({
    ...command(label, asked, keys),
    disabled: active === undefined,
  });
  return [
    {
      groups: [
        [{ label: "About this desktop", run: showAbout }],
        [command("Lock", Command.Lock(), "Super L")],
      ],
      name: "Desktop",
    },
    {
      groups: [
        [
          command("Find...", Command.Find(), "Super D"),
          command("Terminal", Command.Terminal(), "Super Enter"),
          { label: "Home folder", run: openHome },
        ],
        apps.map((app) => ({
          label: app.name,
          run: () => {
            openApp(app);
          },
        })),
      ].filter((group) => group.length > 0),
      name: "Apps",
    },
    {
      groups: [[command("New page", Command.Web(undefined), "Super B")]],
      name: "Web",
    },
    {
      groups: [
        SHADES.map((shades) => ({
          checked: look.shades === shades,
          label: SHADE_NAMES[shades],
          run: () => {
            setLook({ shades });
          },
        })),
        [
          {
            checked: look.zoomBoxes,
            label: "Zoom boxes",
            run: () => {
              setLook({ zoomBoxes: !look.zoomBoxes });
            },
          },
          {
            checked: look.outlines,
            label: "Drag outlines only",
            run: () => {
              setLook({ outlines: !look.outlines });
            },
          },
        ],
        PATTERNS.map((pattern) => ({
          checked: look.pattern === pattern,
          label: pattern,
          run: () => {
            setLook({ pattern });
          },
        })),
      ],
      name: "View",
    },
    {
      groups: [
        [
          onWindow("Fill the screen", Command.Zoom(), "Super M"),
          onWindow("Roll up", Command.Shade(), "Super S"),
          onWindow("Full screen", Command.Fullscreen(), "Super F"),
          onWindow("Close", Command.Close(), "Super W"),
        ],
        windows.map((window) => ({
          checked: window.id === active?.id,
          isPrivate: window.isPrivate,
          label: window.title,
          run: () => {
            activate(window.id);
          },
        })),
      ].filter((group) => group.length > 0),
      name: "Windows",
    },
  ];
};
