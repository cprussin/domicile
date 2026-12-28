// What `check:npm` prints: the version each shell shows, and what is held.

import type { GalleryIndex } from "./gallery-index";

export type Report = {
  lines: string[];
  /** Whether every shell has a version to show, or is taken down. */
  passes: boolean;
};

export const report = ({ held, shells, takenDown }: GalleryIndex): Report => ({
  lines: [
    ...shells.map((shell) => `${title(shell)} shows ${shell.version}`),
    ...held.map(
      (shell) => `${title(shell)} ${shell.version} is held: it ${shell.why}`,
    ),
    ...takenDown.map((shell) => `${title(shell)} is taken down: ${shell.why}`),
  ],
  passes: held.every((one) =>
    shells.some((shell) => shell.package === one.package),
  ),
});

const title = (shell: { name: string; package: string }): string =>
  `${shell.name} (${shell.package})`;
