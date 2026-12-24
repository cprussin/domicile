import type { DEFAULT_BAR } from "@domicile-desktop/manganese";
import type { ReactNode } from "react";
import { Children, isValidElement } from "react";

type BarLayout = typeof DEFAULT_BAR;

const keyed = (item: ReactNode, key: string): boolean =>
  isValidElement(item) && item.key === key;

/**
 * Manganese's bar for a visitor: `links` to the site first on the right, no
 * notifications, which a web page never gets, and no tray, whose overflow
 * button would open onto nothing. Fails if Manganese's bar no longer has them.
 */
export const siteBar = (bar: BarLayout, links: ReactNode): BarLayout => {
  const launcher = bar.left.find((item) => keyed(item, "launcher"));
  if (
    !isValidElement<{ children?: ReactNode }>(launcher) ||
    !bar.right.some((item) => keyed(item, "notifications"))
  ) {
    throw new Error("site bar: Manganese's bar has changed");
  } else {
    // The launcher shares its item with the tray, right after it.
    const [button] = Children.toArray(launcher.props.children);
    return {
      ...bar,
      left: bar.left.map((item) => (item === launcher ? button : item)),
      right: [
        links,
        ...bar.right.filter((item) => !keyed(item, "notifications")),
      ],
    };
  }
};
