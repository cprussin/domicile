import { WEBVIEW_PROMPT_KINDS } from "@domicile-desktop/sdk/webview-element";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { useState } from "react";

import { PagePromptDetails as PagePromptDetailsComponent } from "./PagePromptDetails";

/** Details whose list picks and whose field types. */
const Demo = ({
  details,
  kind,
}: Pick<
  ComponentProps<typeof PagePromptDetailsComponent>,
  "details" | "kind"
>) => {
  const [choice, setChoice] = useState(0);
  const [text, setText] = useState("");
  return (
    <PagePromptDetailsComponent
      choice={choice}
      details={details}
      kind={kind}
      onChoiceChange={setChoice}
      onTextChange={setText}
      text={text}
    />
  );
};

const meta = {
  argTypes: {
    details: { control: "object", table: { category: "Contents" } },
    kind: {
      control: "select",
      options: WEBVIEW_PROMPT_KINDS,
      table: { category: "Contents" },
    },
  },
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "What a dialog shows between its words and its answers when it asks a question for the browser. `page-prompt-words` has the words.",
      },
    },
  },
  tags: ["autodocs"],
  title: "Forms & Inputs/PagePromptDetails",
} satisfies Meta<typeof Demo>;
export default meta;

export const PagePromptDetails: StoryObj<typeof Demo> = {
  args: {
    details: ["Ada Lovelace\nExample CA", "Ada (work)\nWork CA"],
    kind: "client-certificate",
  },
};
