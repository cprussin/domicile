// Where the stage lays out a browser window that no screen shows but whose
// page must draw: one a capture is taking, or one an agent may drive.

import { besideShownOf } from "./overview/overview";
import type { Seen } from "./overview/sight";
import { tilesOf } from "./overview/tiles";
import type { Placement } from "./placement";
import { placementsOf, UNSEEN } from "./placement";
import type { StageScreen } from "./screens/stage-screens";
import type { WindowState } from "./window-state";
import { workspaceNamed, workspacesOn } from "./window-state";
import { windowsOn } from "./workspace";

/**
 * A captured window, or one an agent may drive, on a hidden workspace, laid
 * out where nobody sees it.
 */
export type Unseen = { placement: Placement; screen: string; seen: Seen };

/**
 * Where each of the `drawing` windows that a hidden workspace holds is laid
 * out, by id: as it would be on its workspace's screen, under the wallpaper.
 *
 * A page with no layout box draws nothing, so a screenshot or screen cast of
 * a window on another workspace would wait for a frame that never comes, and
 * an agent's click at an element of a page never laid out misses it. A
 * background tab is laid out under the tab in front of it (see `contentsOf`);
 * a hidden workspace has nothing in front, so these windows go under the
 * wallpaper. A hidden tab among them is drawn at its tab's place.
 *
 * Each is held in place from where the overview brings its workspace in from
 * (see `Seen.inPlace`), so it arrives with the windows that nothing drew. The
 * pointer never reaches it: the wallpaper over it lets the pointer through.
 */
export const unseenOf = (
  state: Pick<WindowState, "homes" | "workspaces">,
  screens: readonly StageScreen[],
  drawing: ReadonlySet<string>,
): ReadonlyMap<string, Unseen> =>
  new Map(
    drawing.size === 0
      ? []
      : screens.flatMap((screen) => {
          const { current, geometry } = screen;
          const names = workspacesOn(state, geometry.name);
          const tiles = tilesOf(geometry.workspace, geometry.screen, names);
          return names
            .filter((name) => name !== current)
            .map((name) => ({ name, workspace: workspaceNamed(state, name) }))
            .filter(({ workspace }) =>
              windowsOn(workspace).some((id) => drawing.has(id)),
            )
            .flatMap(({ name, workspace }) => {
              const seen: Seen = {
                arriving: undefined,
                fading: false,
                inPlace: true,
                shut: true,
                view: besideShownOf({ screen, tiles }, name),
              };
              return placementsOf(workspace, geometry, 0)
                .placements.filter(({ id }) => drawing.has(id))
                .map(
                  (placement) =>
                    [
                      placement.id,
                      {
                        placement: {
                          ...placement,
                          behind: undefined,
                          depth: UNSEEN,
                          surface: placement.surface ?? placement.behind,
                        },
                        screen: geometry.name,
                        seen,
                      },
                    ] as const,
                );
            });
        }),
  );

/**
 * Whether nobody sees a window's page where it is drawn: a tab behind
 * another, a hidden workspace's window laid out `unseen`, or any window in
 * the overview's tiles. The engine draws none of such a page's popups, such
 * as an agent's `<select>` list, which would show over the whole desk.
 */
export const pageUnseen = (
  placement: Pick<Placement, "behind"> | undefined,
  seen: Seen | undefined,
): boolean => placement?.behind !== undefined || seen !== undefined;
