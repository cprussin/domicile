import { useEffect, useState } from "react";

/** Whose click opened a page's or an app's menu. */
export enum MenuOpener {
  /** An agent's: it must not take the user's keyboard. */
  Agent,
  /**
   * Either's, treated as an agent's. It becomes the user's once they are in
   * the window: their own click can open the menu before the shell hears that
   * the click brought them there.
   */
  Unsure,
  User,
}

/**
 * Whose click opened `menu`, judged by whether its window is `focused` and
 * `heldByAnAgent`, as the engine doesn't say. An agent's is dismissed once the
 * user takes its window.
 *
 * @param dismiss - Puts the menu away with nothing chosen. Keep it stable.
 */
export const useMenuOpener = (
  menu: object | undefined,
  { focused, heldByAnAgent }: { focused: boolean; heldByAnAgent: boolean },
  dismiss: (() => void) | undefined,
): MenuOpener => {
  const userIsIn = focused && !heldByAnAgent;
  const [opened, setOpened] = useState({ by: MenuOpener.Unsure, menu });
  if (opened.menu !== menu) {
    setOpened({ by: openerIn(focused, heldByAnAgent), menu });
  } else if (opened.by === MenuOpener.Unsure && userIsIn) {
    setOpened({ by: MenuOpener.User, menu });
  }

  const isLeftOver =
    menu !== undefined &&
    opened.menu === menu &&
    opened.by === MenuOpener.Agent &&
    userIsIn;
  useEffect(() => {
    if (isLeftOver) {
      dismiss?.();
    }
  }, [dismiss, isLeftOver]);

  return opened.by;
};

const openerIn = (focused: boolean, heldByAnAgent: boolean): MenuOpener => {
  if (focused === heldByAnAgent) {
    return MenuOpener.Unsure;
  } else {
    return focused ? MenuOpener.User : MenuOpener.Agent;
  }
};
