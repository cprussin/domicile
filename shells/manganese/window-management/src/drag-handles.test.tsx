import { describe, expect, it } from "bun:test";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { loadEmittedStylesheet } from "@domicile-desktop/test-support/emitted-stylesheet";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { Direction } from "./direction";
import { FloatBorder } from "./floating/FloatBorder";
import { FloatGrab } from "./floating/FloatGrab";
import { StripEnd } from "./StripEnd";
import { TitleBar } from "./TitleBar";
import { TileBorder } from "./tiled/TileBorder";
import { TileGrab } from "./tiled/TileGrab";
import { LayoutNode } from "./tree/node";
import { GrabCursor } from "./useGrabCursor";

loadEmittedStylesheet(
  document,
  new URL("../styled-system/styles.css", import.meta.url),
);

const RECT = { height: 400, width: 600, x: 0, y: 0 };

const FLOAT = {
  ...RECT,
  bare: false,
  depth: 1,
  root: LayoutNode.Window("a"),
  scratchpad: false,
};

const TARGETS = { floats: [], screens: [], tabs: [], windows: [] };

const nothing = () => undefined;

// A finger's drag is canceled as a scroll on anything else.
describe("what a finger drags", () => {
  const cases: Record<string, ReactElement> = {
    "a floating window's border": (
      <FloatBorder
        cursor={GrabCursor.Grabbing}
        depth={1}
        float={FLOAT}
        grip={{ horizontal: Direction.Left, vertical: undefined }}
        onDrop={nothing}
        onGrab={nothing}
        onResize={nothing}
        rect={RECT}
        window="a"
      />
    ),
    "a floating window's sheet": (
      <FloatGrab
        depth={1}
        float={FLOAT}
        onDrop={nothing}
        onGrab={nothing}
        onHover={nothing}
        onMove={nothing}
        onPull={nothing}
        onResize={nothing}
        resizes={false}
        window="a"
      />
    ),
    "a strip's empty end": (
      <StripEnd
        float={undefined}
        fullscreen={false}
        group={{
          moves: { id: "a", up: 1 },
          node: { id: "a", up: 1 },
          wells: 0,
          windows: ["a", "b"],
        }}
        onAim={nothing}
        onDrop={nothing}
        onDropOn={nothing}
        onGrab={nothing}
        onMove={nothing}
        onPull={nothing}
        rect={RECT}
        targets={TARGETS}
      />
    ),
    "a tiled window's border": (
      <TileBorder
        edge={Direction.Right}
        id="a"
        onDrop={nothing}
        onGrab={nothing}
        onStretch={nothing}
        rect={RECT}
      />
    ),
    "a tiled window's sheet": (
      <TileGrab
        frame={RECT}
        id="a"
        onAim={nothing}
        onDrop={nothing}
        onDropOn={nothing}
        onGrab={nothing}
        onHover={nothing}
        onPull={nothing}
        onStretch={nothing}
        resizes={false}
        targets={TARGETS}
      />
    ),
    "a title bar": (
      <TitleBar
        depth={0}
        dragging={false}
        floating={false}
        focus="resting"
        frame={RECT}
        fullscreen={false}
        motion="resting"
        onClose={nothing}
        onFloat={nothing}
        onFullscreen={nothing}
        onMotionEnded={nothing}
        rect={RECT}
        title="kitty"
        window="a"
      />
    ),
  };

  for (const [name, handle] of Object.entries(cases)) {
    it(`is ${name}`, () => {
      const { container } = render(<FakeDomicile>{handle}</FakeDomicile>);

      expect(container.firstElementChild).toHaveStyle({ touchAction: "none" });
    });
  }
});
