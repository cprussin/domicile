import type { SelectOption } from "@domicile-desktop/sdk-component-library/Select";
import { Select } from "@domicile-desktop/sdk-component-library/Select";

import type { InstalledTheme } from "./host";

type Props = {
  disabled: boolean;
  label: string;
  /** Takes the chosen theme's name, or `undefined` for none. */
  onChange: (name: string | undefined) => void;
  /** Whether it can be left unset, listed as Default. */
  optional: boolean;
  themes: readonly InstalledTheme[];
  /** The theme set, which is listed even when it isn't installed. */
  value: string | undefined;
};

/** Picks an installed icon or cursor theme. */
export const ThemeSelect = ({
  disabled,
  label,
  onChange,
  optional,
  themes,
  value,
}: Props) => {
  const missing =
    value !== undefined && themes.every(({ name }) => name !== value);
  const options: SelectOption<string>[] = [
    ...(optional ? [{ label: "Default", value: "" }] : []),
    ...(missing ? [{ label: value, value }] : []),
    ...themes.map(({ name, title }) => ({ label: title, value: name })),
  ];
  return (
    <Select
      aria-label={label}
      disabled={disabled}
      onValueChange={(name) => {
        // Base UI passes null when the list drops a theme that isn't
        // installed, which nobody chose.
        if (name !== null) {
          onChange(name === "" ? undefined : name);
        }
      }}
      options={options}
      size="sm"
      value={value ?? ""}
      width={56}
    />
  );
};
