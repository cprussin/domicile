import { describe, expect, it } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";

import {
  agentsBrowserWindows,
  workspacesAgentsAreOn,
} from "./agent-workspaces";
import { browserWindowId } from "./window";
import type { WindowState } from "./window-state";
import { NO_WINDOWS, reduceWindows, WindowAction } from "./window-state";

const reduce = (
  state: WindowState,
  ...actions: readonly WindowAction[]
): WindowState => actions.reduce(reduceWindows, state);

const seat = (holds: readonly string[]): Seat => ({
  asking: undefined,
  focused: undefined,
  holds,
  id: "agent-3",
  name: "Claude Code",
  pointer: undefined,
  taken: [],
});

/** kitty on workspace 1, foot on workspace 3. */
const onOneAndThree = (): WindowState =>
  reduce(
    NO_WINDOWS,
    WindowAction.AppAppeared("kitty", "kitty"),
    WindowAction.WorkspaceSelected("3"),
    WindowAction.AppAppeared("foot", "foot"),
  );

describe("workspacesAgentsAreOn", () => {
  it("names each workspace with a window an agent holds", () => {
    expect(
      workspacesAgentsAreOn(onOneAndThree(), [seat(["foot"])]),
    ).toStrictEqual(["3"]);
  });

  it("names none before the compositor lists the seats", () => {
    expect(workspacesAgentsAreOn(onOneAndThree(), undefined)).toStrictEqual([]);
  });
});

/** Browser window `id` as the engine lists it. */
const browserListing = (id: string) => ({
  agent: undefined,
  appId: "",
  height: 0,
  id,
  ignoresPointer: false,
  isApp: false,
  isCaptured: false,
  isDiscarded: false,
  isHidden: false,
  isPrivate: false,
  menu: undefined,
  menuBarAutoHide: false,
  menuBarVisible: true,
  messageBox: undefined,
  opener: undefined,
  parent: undefined,
  partition: "",
  popupMenu: undefined,
  popupWindow: undefined,
  profile: "default",
  shape: undefined,
  title: "",
  toplevelId: undefined,
  urgent: false,
  url: "https://example.com/",
  wantsFullscreen: false,
  wantsMaximized: false,
  wantsMinimized: false,
  width: 0,
  x: 0,
  y: 0,
});

describe("agentsBrowserWindows", () => {
  /** On workspace 9: kitty, and browser windows 1 and 2; on 3: browser 3. */
  const agentsWorkspace = (): WindowState =>
    reduce(
      NO_WINDOWS,
      WindowAction.WorkspaceSelected("9"),
      WindowAction.AppAppeared("kitty", "kitty"),
      WindowAction.BrowserWindowsListed([
        browserListing("1"),
        browserListing("2"),
      ]),
      WindowAction.WorkspaceSelected("3"),
      WindowAction.BrowserWindowsListed([
        browserListing("1"),
        browserListing("2"),
        browserListing("3"),
      ]),
    );

  it("lists every browser window on a workspace where an agent holds one", () => {
    expect(
      agentsBrowserWindows(agentsWorkspace(), [seat(["2"])]),
    ).toStrictEqual([browserWindowId("1"), browserWindowId("2")]);
  });

  it("leaves out native windows, though an agent holds one", () => {
    expect(
      agentsBrowserWindows(agentsWorkspace(), [seat(["kitty"])]),
    ).toStrictEqual([browserWindowId("1"), browserWindowId("2")]);
  });

  it("lists none before the compositor lists the seats", () => {
    expect(agentsBrowserWindows(agentsWorkspace(), undefined)).toStrictEqual(
      [],
    );
  });
});
