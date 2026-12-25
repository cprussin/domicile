import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { useState } from "react";

import { ShellPermissionRow as ShellPermissionRowComponent } from "./ShellPermissionRow";
import { SHELL_PERMISSION_WORDS } from "./shell-permission-words";

/** A row whose switch flips. */
const Demo = (props: ComponentProps<typeof ShellPermissionRowComponent>) => {
  const [checked, setChecked] = useState(props.checked);
  return (
    <ShellPermissionRowComponent
      {...props}
      checked={checked}
      onCheckedChange={setChecked}
    />
  );
};

const meta = {
  argTypes: {
    checked: { control: "boolean", table: { category: "State" } },
    disabled: { control: "boolean", table: { category: "State" } },
    onCheckedChange: { control: false, table: { category: "Events" } },
    permission: {
      control: "select",
      options: Object.keys(SHELL_PERMISSION_WORDS),
      table: { category: "Contents" },
    },
    says: { control: "object", table: { category: "Contents" } },
    site: { control: "text", table: { category: "Contents" } },
  },
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "A permission a shell may have, in plain words, with the switch that allows it.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Forms & Inputs/ShellPermissionRow",
} satisfies Meta<typeof Demo>;
export default meta;

const SAYS = { reason: "For the Record button", shell: "Harbor" };

export const ShellPermissionRow: StoryObj<typeof Demo> = {
  args: {
    checked: false,
    disabled: false,
    onCheckedChange: () => undefined,
    permission: "screen",
    says: SAYS,
  },
};

export const NearlyEverything: StoryObj<typeof Demo> = {
  args: { ...ShellPermissionRow.args, permission: "programs", says: undefined },
};

export const OnOneWebsite: StoryObj<typeof Demo> = {
  args: {
    ...ShellPermissionRow.args,
    permission: "signed-in-pages",
    says: { reason: "For the unread count", shell: "Harbor" },
    site: "https://mail.google.com",
  },
};

export const Disabled: StoryObj<typeof Demo> = {
  args: { ...ShellPermissionRow.args, disabled: true },
};
