import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";

import { DeskProvider, useDeskState } from "./desk";
import { useShellCommands } from "./shell-commands";

const KEYS = {
  keybindings: {
    "Meta+f": KeyAction.SendShell(["find"]),
    XF86AudioMute: KeyAction.SendShell(["volume", "mute"]),
  },
};

const Keys = ({ run }: { run: (command: { asked: string }) => void }) => {
  useShellCommands({
    help: [],
    keys: KEYS,
    parse: (words) => Ok({ asked: words.join(" ") }),
    run,
  });
  return undefined;
};

const Shell = ({ run }: { run: (command: { asked: string }) => void }) => (
  <DeskProvider value={useDeskState()}>
    <Keys run={run} />
  </DeskProvider>
);

/** What the shell ran for each chord, with the desktop locked or not. */
const ran = (locked: boolean): string[] => {
  const fake = new FakeDesktop();
  const asked: string[] = [];
  render(
    <FakeDomicile fake={fake}>
      <Shell
        run={(command) => {
          asked.push(command.asked);
        }}
      />
    </FakeDomicile>,
  );
  act(() => {
    fake.set({ session: { locked } });
    fake.press("Meta+f");
    fake.press("XF86AudioMute");
  });
  return asked;
};

describe("useShellCommands", () => {
  it("runs what the keys ask", () => {
    expect(ran(false)).toEqual(["find", "volume mute"]);
  });

  it("runs only the volume keys while locked", () => {
    expect(ran(true)).toEqual(["volume mute"]);
  });
});
