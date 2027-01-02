import { expect, test } from "bun:test";
import type { ReactNode } from "react";
import { Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { siteBar } from "./site-bar";

const Item = ({ name }: { name: string }) => <i>{name}</i>;
const MANGANESE = {
  center: [<Item key="clock" name="clock" />],
  left: [
    <Fragment key="launcher">
      <Item name="launcher" />
      <Item name="tray" />
    </Fragment>,
    <Item key="workspaces" name="workspaces" />,
  ],
  right: [
    <Item key="agents" name="agents" />,
    <Item key="settings" name="settings" />,
    <Item key="notifications" name="notifications" />,
  ],
};
const shown = (items: readonly ReactNode[]) =>
  renderToStaticMarkup(<>{items}</>);

test("keeps the launcher and workspaces but not the tray, then the way to try it", () => {
  const bar = siteBar(
    MANGANESE,
    <Item key="site" name="site" />,
    <Item key="try" name="try" />,
  );

  expect(shown(bar.left)).toBe("<i>launcher</i><i>workspaces</i><i>try</i>");
  expect(shown(bar.center)).toBe("<i>clock</i>");
});

test("puts the site's links after the agent on the right, and drops notifications", () => {
  const bar = siteBar(
    MANGANESE,
    <Item key="site" name="site" />,
    <Item key="try" name="try" />,
  );

  expect(shown(bar.right)).toBe("<i>agents</i><i>site</i><i>settings</i>");
});

test("fails once Manganese's bar no longer has what it leaves out", () => {
  expect(() =>
    siteBar({ ...MANGANESE, right: [] }, undefined, undefined),
  ).toThrow("site bar: Manganese's bar has changed");
});
