import type { Meta, StoryObj } from "@storybook/react-vite";

import { BANNERS } from "./banners";
import { WindowBannerScene } from "./scenes/window-banner";

type Args = { banner: string };

const meta = {
  args: { banner: "give-back-900" },
  argTypes: {
    banner: {
      control: "select",
      description: "The agent and the window's width",
      options: BANNERS.map(({ id }) => id),
      table: { category: "Window" },
    },
  },
  parameters: {
    docs: {
      description: {
        component: "The banner on a window the user took from an agent.",
      },
    },
  },
  title: "Window banner",
} satisfies Meta<Args>;
export default meta;

/** The harness draws each one in `banners.ts`. */
export const Taken: StoryObj<Args> = {
  render: ({ banner }) => <WindowBannerScene banner={bannerWithId(banner)} />,
};

const bannerWithId = (id: string) => {
  const banner = BANNERS.find((found) => found.id === id);
  if (banner === undefined) {
    throw new Error(`test-harness-popovers: no banner ${id}`);
  } else {
    return banner;
  }
};
