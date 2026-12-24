import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Select } from "@domicile-desktop/sdk-component-library/Select";
import { useState } from "react";

import { vstack } from "../../styled-system/patterns";
import type { ConfigEditor } from "../config-editor";
import type { Xkb } from "../keyboard";
import { keyboardChange } from "../keyboard";
import { ChoiceCards } from "./ChoiceCards";
import type { Layout } from "./layouts";
import { LAYOUTS, layoutId, layoutOf } from "./layouts";

/** How many layouts are cards; the rest are in a list. */
const CARDS = 4;

type Props = { editor: ConfigEditor };

/** Which layout to type on, and somewhere to try it. */
export const KeyboardStep = ({ editor }: Props) => {
  const { document, set, settings, systemKeyboard } = editor;
  const { keyboard } = settings.input;
  const typing: Xkb = keyboard.keymaps[0] ?? keyboard;
  const own =
    systemKeyboard === undefined
      ? undefined
      : layoutOf({ ...systemKeyboard, xkb_rules: "" });
  // The cards stay put as one is picked: the layout setup started on leads.
  const [cards] = useState(() =>
    distinct([
      layoutOf(typing),
      ...(own === undefined ? [] : [own]),
      ...LAYOUTS,
    ]).slice(0, CARDS),
  );
  const picked = layoutId(typing);
  const pick = (id: string | null) => {
    const layout = [...cards, ...LAYOUTS].find((each) => layoutId(each) === id);
    if (layout !== undefined) {
      const { path, value } = keyboardChange(
        document,
        {
          ...typing,
          xkb_layout: layout.xkb_layout,
          xkb_variant: layout.xkb_variant,
        },
        systemKeyboard,
      );
      set(path, value);
    }
  };
  return (
    <div className={stepStyles}>
      <ChoiceCards
        choices={cards.map((layout) => ({
          label: layout.name,
          note:
            own !== undefined && layoutId(layout) === layoutId(own)
              ? "This computer uses it"
              : undefined,
          value: layoutId(layout),
        }))}
        label="Keyboard layout"
        onChange={pick}
        value={picked}
      />
      <Select
        aria-label="Another layout"
        onValueChange={pick}
        options={distinct([layoutOf(typing), ...LAYOUTS]).map((layout) => ({
          label: layout.name,
          value: layoutId(layout),
        }))}
        value={picked}
        width={72}
      />
      <Field label="Try the keys your password uses">
        <Input placeholder="Type here" size="lg" />
      </Field>
    </div>
  );
};

/** `layouts`, each once, where it first is. */
const distinct = (layouts: readonly Layout[]): Layout[] => [
  ...new Map(layouts.map((layout) => [layoutId(layout), layout])).values(),
];

const stepStyles = vstack({ alignItems: "stretch", gap: 5 });
