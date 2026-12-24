import { ToggleGroup } from "@domicile-desktop/sdk-component-library/ToggleGroup";

import { css } from "../../styled-system/css";
import { hstack, vstack } from "../../styled-system/patterns";
import type { ConfigEditor } from "../config-editor";
import { ChoiceCards } from "./ChoiceCards";

/** The accents to pick from, the first the desktop's own. */
const ACCENTS = [
  { label: "Cyan", swatch: "#06b6d4", value: undefined },
  { label: "Blue", value: "#3b82f6" },
  { label: "Violet", value: "#8b5cf6" },
  { label: "Pink", value: "#ec4899" },
  { label: "Orange", value: "#f97316" },
  { label: "Green", value: "#22c55e" },
] as const;

type Props = { editor: ConfigEditor };

/** Dark or light, and the accent color. */
export const LookStep = ({
  editor: {
    set,
    settings: { theme },
  },
}: Props) => (
  <div className={stepStyles}>
    <ChoiceCards
      choices={[
        { label: "Dark", picture: <Desk mode="dark" />, value: "dark" },
        { label: "Light", picture: <Desk mode="light" />, value: "light" },
      ]}
      label="Theme"
      onChange={(mode) => {
        set(["theme", "mode"], mode === "dark" ? undefined : mode);
      }}
      value={theme.mode}
    />
    <div className={accentStyles}>
      <span className={accentLabelStyles}>Accent</span>
      <ToggleGroup
        label="Accent color"
        onValueChange={(name) => {
          // Pressing the picked one again leaves it picked.
          const accent = ACCENTS.find(({ label }) => label === name);
          if (accent !== undefined) {
            set(["theme", "accent_color"], accent.value);
          }
        }}
        options={ACCENTS.map((accent) => ({
          label: accent.label,
          swatch: accent.value ?? accent.swatch,
          value: accent.label,
        }))}
        value={
          ACCENTS.find(
            ({ value }) => value === theme.accent_color?.toLowerCase(),
          )?.label
        }
      />
    </div>
  </div>
);

/** A little desktop in `mode`: a bar over two windows. */
const Desk = ({ mode }: { mode: "dark" | "light" }) => (
  <span aria-hidden className={deskStyles} data-mode={mode}>
    <span className={barStyles} />
    <span className={windowStyles} />
    <span className={windowStyles} data-focused="" />
  </span>
);

const stepStyles = vstack({ alignItems: "stretch", gap: 7 });

const accentStyles = hstack({ gap: 5 });

const accentLabelStyles = css({ fontWeight: "semibold" });

// A picture of each theme, so its colors are that theme's whichever is on.
const deskStyles = css({
  "&[data-mode=dark]": {
    "--bar": "{colors.neutral.950}",
    "--ground": "{colors.violet.950}",
    "--window": "{colors.neutral.800}",
  },
  "&[data-mode=light]": {
    "--bar": "{colors.white}",
    "--ground": "{colors.sky.200}",
    "--window": "{colors.neutral.50}",
  },
  backgroundColor: "var(--ground)",
  blockSize: 36,
  borderRadius: "md",
  display: "grid",
  gap: 2.5,
  gridTemplateColumns: "1fr 1fr",
  gridTemplateRows: "{spacing.3} 1fr",
  marginBlockEnd: 1.5,
  overflow: "hidden",
  paddingBlockEnd: 2.5,
  paddingInline: 2.5,
});

const barStyles = css({
  backgroundColor: "var(--bar)",
  gridColumn: "1 / -1",
  marginInline: -2.5,
});

const windowStyles = css({
  "&[data-focused]": { borderColor: "accent" },
  backgroundColor: "var(--window)",
  border: "2px solid transparent",
  borderRadius: "md",
});
