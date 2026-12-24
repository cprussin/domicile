import type { StageScreen } from "@domicile-desktop/manganese-window-management/screens/stage-screens";
import type { Windows } from "@domicile-desktop/manganese-window-management/useWindows";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import { useCallback, useMemo, useState } from "react";

import type { Sight, Tour } from "./tour";
import {
  followed,
  launcherKeys,
  lessonsFor,
  next as nextLesson,
  startedOn,
} from "./tour";

/** The tour, and where someone is on it while it is up. */
export const useTour = (
  windows: Windows,
  screens: readonly StageScreen[],
  keybindings: ShellKeybindings,
) => {
  const lessons = useMemo(() => lessonsFor(keybindings), [keybindings]);
  const launcher = useMemo(() => launcherKeys(keybindings), [keybindings]);
  const [tour, setTour] = useState<Tour | undefined>();
  // A tour asked for starts on the desk as the next render has it.
  const [asked, setAsked] = useState(false);

  const sight = sightOf(windows, screens);
  if (asked) {
    setAsked(false);
    setTour(startedOn(sight));
  } else if (tour !== undefined) {
    const now = followed(tour, lessons, sight);
    if (now !== tour) {
      setTour(now);
    }
  }

  return {
    /** The lesson it is on, or `undefined` while there is no tour. */
    at: tour?.lesson,
    end: useCallback(() => {
      setTour(undefined);
    }, []),
    launcher,
    lessons,
    next: () => {
      setTour((on) => (on === undefined ? undefined : nextLesson(on, sight)));
    },
    start: useCallback(() => {
      setAsked(true);
    }, []),
  };
};

const sightOf = (windows: Windows, screens: readonly StageScreen[]): Sight => {
  const focused = screens.find(
    ({ geometry: { name } }) => name === windows.focused,
  );
  return {
    active: windows.activeId,
    overviewOpen: windows.overviewOpen,
    pressed: windows.pressed,
    sideBySide:
      focused?.screenful.placements.filter(
        ({ surface }) => surface !== undefined,
      ).length ?? 0,
    windows: windows.windows.map(({ id }) => id),
    workspace: focused?.current,
  };
};
