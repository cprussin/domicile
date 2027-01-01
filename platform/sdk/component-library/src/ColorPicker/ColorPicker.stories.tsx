import type { Meta, StoryObj } from "@storybook/react-vite";

import { ColorPicker as ColorPickerComponent } from "./ColorPicker";

const meta = {
  args: {
    onCancel: () => undefined,
    onPick: () => undefined,
    options: [
      { label: "Blue", value: "#1971c2" },
      { label: "Green", value: "#40c057" },
    ],
    value: "#ef4444",
  },
  component: ColorPickerComponent,
} satisfies Meta<typeof ColorPickerComponent>;

export default meta;

export const ColorPicker: StoryObj<typeof meta> = {};
