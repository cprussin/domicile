import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { useState } from "react";

import { DevicePicker as DevicePickerComponent } from "./DevicePicker";

/** A list that picks. */
const Demo = ({
  devices,
}: Pick<ComponentProps<typeof DevicePickerComponent>, "devices">) => {
  const [value, setValue] = useState<number | undefined>(undefined);
  return (
    <DevicePickerComponent
      devices={devices}
      onValueChange={setValue}
      value={value}
    />
  );
};

const meta = {
  argTypes: {
    devices: { control: "object", table: { category: "Contents" } },
  },
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "The devices a website may be given, such as a hardware wallet. Says so while it looks, and when it finds none.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Forms & Inputs/DevicePicker",
} satisfies Meta<typeof Demo>;
export default meta;

export const DevicePicker: StoryObj<typeof Demo> = {
  args: {
    devices: [
      { id: 1, name: "Nano X" },
      { id: 2, name: "USB Serial" },
    ],
  },
};
