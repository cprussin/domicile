// The desktop the "Make your own desktop" preview runs a shell on.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import type { StandIn } from "./stand-ins";
import { launchedStandIn, STAND_INS } from "./stand-ins";

/**
 * A test desktop with the stand-in windows. Focusing a window moves the
 * focus, as the engine does, so the shell's focus UI works. Launching a
 * command opens a stand-in for it, so the shell's launcher works too.
 */
export const previewDesktop = (): {
  domicile: Domicile;
  /** Every window's stand-in, those launched included. */
  standIns: () => readonly StandIn[];
} => {
  const fake = new FakeDesktop();
  const standIns: StandIn[] = [...STAND_INS];
  for (const { appId, title } of STAND_INS) {
    fake.appear(appId, { title });
  }
  fake.set({ windows: { focused: STAND_INS[0].appId } });
  fake.answer("windows.focus", (id) => {
    fake.set({ windows: { focused: id } });
  });
  fake.answer("processes.launch", ([command, ...rest]) => {
    if (command === undefined) {
      throw new Error("launch needs a command");
    }
    const launched = launchedStandIn(
      `launched-${String(standIns.length - STAND_INS.length + 1)}`,
      [command, ...rest],
    );
    standIns.push(launched);
    fake.appear(launched.appId, { title: launched.title });
  });
  return { domicile: fake.domicile, standIns: () => standIns };
};
