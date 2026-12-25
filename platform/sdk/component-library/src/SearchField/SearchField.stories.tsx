import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { useState } from "react";

import { SearchField as SearchFieldComponent } from "./SearchField";

const meta = {
  args: {
    hotkey: true,
    label: "Search history",
    onSearch: () => undefined,
    placeholder: undefined,
    search: "",
  },
  argTypes: {
    hotkey: { control: "boolean", table: { category: "Behavior" } },
    label: { control: "text", table: { category: "Contents" } },
    onSearch: { control: false, table: { category: "Behavior" } },
    placeholder: { control: "text", table: { category: "Contents" } },
    search: { control: "text", table: { category: "Contents" } },
  },
  component: SearchFieldComponent,
  parameters: {
    docs: {
      description: {
        component:
          "Searches the page or list it heads, and takes focus on `/` and Ctrl+F when it is the window's own search.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Forms & Inputs/SearchField",
} satisfies Meta<typeof SearchFieldComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

const Searched = (args: ComponentProps<typeof SearchFieldComponent>) => {
  const [search, setSearch] = useState(args.search);
  return (
    <SearchFieldComponent {...args} onSearch={setSearch} search={search} />
  );
};

export const SearchField: Story = {
  render: (args) => <Searched {...args} key={args.search} />,
};

export const InAPage: Story = {
  args: { hotkey: false, label: "Search sites" },
  render: (args) => <Searched {...args} key={args.search} />,
};
