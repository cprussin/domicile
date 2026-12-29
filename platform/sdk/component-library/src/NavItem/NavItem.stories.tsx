import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { NavItem as NavItemComponent } from "./NavItem";

const meta = {
  args: {
    children: "Home",
    current: true,
    icon: <HouseIcon size={16} />,
  },
  argTypes: {
    children: { control: "text", table: { category: "Contents" } },
    current: { control: "boolean", table: { category: "State" } },
    icon: { table: { disable: true } },
  },
  component: NavItemComponent,
  parameters: {
    docs: {
      description: {
        component:
          "A place to go in an app's sidebar, marked while the window shows it.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Navigation/NavItem",
} satisfies Meta<typeof NavItemComponent>;
export default meta;

export const NavItem: StoryObj<typeof NavItemComponent> = {};
