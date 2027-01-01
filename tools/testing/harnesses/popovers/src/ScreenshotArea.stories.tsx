import type { Meta, StoryObj } from "@storybook/react-vite";

import { ScreenshotAreaScene } from "./scenes/screenshot-area";

type Args = { height: number; width: number };

const meta = {
  args: { height: 1440, width: 3584 },
  argTypes: {
    height: {
      control: { type: "number" },
      description: "The desk's height in pixels",
      table: { category: "Desk" },
    },
    width: {
      control: { type: "number" },
      description: "The desk's width in pixels",
      table: { category: "Desk" },
    },
  },
  parameters: {
    docs: {
      description: {
        component: "The screenshot dialog, to select an area on screen from.",
      },
    },
  },
  title: "Screenshot area",
} satisfies Meta<Args>;
export default meta;

/** The harness selects areas of it on screen. */
export const Selecting: StoryObj<Args> = {
  render: ({ height, width }) => (
    <ScreenshotAreaScene height={height} width={width} />
  ),
};
