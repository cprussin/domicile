// The dialogs applications ask for through xdg-desktop-portal, from the
// library, in the shell's colors: see `themeDialogs`.

import { PortalDialogs } from "@domicile-desktop/manganese-portal-dialogs";
import { DisplayProvider } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useMemo } from "react";

import { useDesk } from "./desk";

type Props = {
  /** The screen the user is on. */
  screen: string | undefined;
  /** The shell's chords, a constant. See `ownedChords`. */
  chords: readonly string[];
};

export const ShellDialogs = ({ chords, screen }: Props) => {
  const domicile = useDomicile();
  const { borrowKeyboard } = useDesk();
  const source = useMemo(() => {
    const { displays } = domicile;
    const list = () =>
      displays.list?.map(({ height, name, scale, width, x, y }) => ({
        name,
        position: [x, y] as const,
        scale,
        size: [width, height] as const,
      }));
    return {
      displays: list(),
      onDisplays: (
        heard: (now: NonNullable<ReturnType<typeof list>>) => void,
      ) =>
        displays.on("change", () => {
          heard(list() ?? []);
        }),
    };
  }, [domicile]);
  return (
    <DisplayProvider source={source}>
      <PortalDialogs
        domicile={domicile}
        holdKeyboard={borrowKeyboard}
        screen={screen}
        shellChords={chords}
      />
    </DisplayProvider>
  );
};
