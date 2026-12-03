import type { Seat } from "@domicile-desktop/sdk/desktop/seats";

import { heldByAnAgent } from "./held-by-an-agent";
import { browserIdOf } from "./window";
import type { WindowState } from "./window-state";
import { windowsOn } from "./workspace";

/**
 * The names of the workspaces with a window an agent's seat holds: where an
 * agent is working, seen or not, in the order the state keeps them.
 */
export const workspacesAgentsAreOn = (
  state: Pick<WindowState, "workspaces">,
  seats: readonly Seat[] | undefined,
): readonly string[] =>
  state.workspaces
    .filter((workspace) =>
      windowsOn(workspace).some((id) => heldByAnAgent(seats, id)),
    )
    .map(({ name }) => name);

/**
 * The ids of the browser windows on a workspace where an agent is working
 * (see {@link workspacesAgentsAreOn}), in the order the state keeps them: the
 * pages an agent may drive there, the one its keyboard is in and the others
 * it opened beside it.
 */
export const agentsBrowserWindows = (
  state: Pick<WindowState, "workspaces">,
  seats: readonly Seat[] | undefined,
): readonly string[] =>
  state.workspaces
    .filter((workspace) =>
      windowsOn(workspace).some((id) => heldByAnAgent(seats, id)),
    )
    .flatMap((workspace) =>
      windowsOn(workspace).filter((id) => browserIdOf(id) !== undefined),
    );
