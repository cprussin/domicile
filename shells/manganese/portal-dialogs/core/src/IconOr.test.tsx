import { describe, expect, it } from "bun:test";
import { fireEvent, render } from "@testing-library/react";

import { IconOr } from "./IconOr";
import { PageIcon } from "./PageIcon";
import { WindowIcon } from "./WindowIcon";

/** The picture `container` shows, or `null` when it shows the plain icon. */
const pictureIn = (container: HTMLElement) => container.querySelector("img");

/** Says the picture `container` shows can't be loaded. */
const fail = (container: HTMLElement) => {
  const picture = pictureIn(container);
  if (picture === null) {
    throw new Error("test: no picture to fail");
  } else {
    fireEvent.error(picture);
  }
};

const GONE = "https://domicile-desktop.com/gone.png";

describe(IconOr, () => {
  it("shows the fallback once the picture fails, and the next picture", () => {
    const { container, rerender } = render(
      <IconOr fallback="plain" icon={GONE} />,
    );
    expect(pictureIn(container)?.getAttribute("src")).toBe(GONE);

    fail(container);
    expect(container.textContent).toBe("plain");
    expect(pictureIn(container)).toBeNull();

    rerender(<IconOr fallback="plain" icon="data:image/png;base64," />);
    expect(pictureIn(container)).not.toBeNull();
  });

  it.each([
    ["a browser window", <PageIcon icon={GONE} key="page" />],
    [
      "an application's window",
      <WindowIcon app={{ icon: GONE, name: "Editor" }} key="app" />,
    ],
  ])("gives %s its plain icon", (_, icon) => {
    const { container } = render(icon);

    fail(container);

    expect(pictureIn(container)).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
