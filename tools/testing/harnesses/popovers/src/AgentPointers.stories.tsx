import type { Meta, StoryObj } from "@storybook/react-vite";

import { AGENT_POINTERS } from "./agent-pointers";
import { AgentPointerScene } from "./scenes/agent-pointer";

type Args = { pointer: string };

const meta = {
  args: { pointer: "pointer-before-next-monitor" },
  argTypes: {
    pointer: {
      control: "select",
      description: "The agent and where it points",
      options: AGENT_POINTERS.map(({ id }) => id),
      table: { category: "Agent" },
    },
  },
  parameters: {
    docs: {
      description: {
        component: "An agent's pointer on a desk of two monitors.",
      },
    },
  },
  title: "Agent pointer",
} satisfies Meta<Args>;
export default meta;

/** The harness draws each one in `agent-pointers.ts`. */
export const Pointing: StoryObj<Args> = {
  render: ({ pointer }) => (
    <AgentPointerScene pointer={pointerWithId(pointer)} />
  ),
};

const pointerWithId = (id: string) => {
  const pointer = AGENT_POINTERS.find((found) => found.id === id);
  if (pointer === undefined) {
    throw new Error(`test-harness-popovers: no agent pointer ${id}`);
  } else {
    return pointer;
  }
};
