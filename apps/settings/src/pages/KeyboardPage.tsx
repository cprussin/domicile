import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/ssr/ArrowUp";
import { KeyboardIcon } from "@phosphor-icons/react/dist/ssr/Keyboard";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import type { ReactNode } from "react";
import { useId } from "react";
import { z } from "zod";

import { css, cva } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import { AddRow } from "../AddRow";
import type { ConfigDocument, ConfigPath } from "../config-document";
import { valueAt } from "../config-document";
import type { ConfigEditor, OptionsPageProps } from "../config-editor";
import type { Keymap, Settings } from "../config-schema";
import type { Xkb } from "../keyboard";
import {
  defaultOf,
  keyboardChange,
  onLayout,
  typesOnSystem,
  writtenKeymap,
} from "../keyboard";
import { ListSetting } from "../ListSetting";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import { TextSetting } from "../TextSetting";

/** xkb's fields other than the options. */
const FIELDS = [
  {
    hint: "Such as us, de or us,ru.",
    key: "xkb_layout",
    title: "Layout",
  },
  {
    hint: "Such as dvp or colemak. Empty uses the layout's usual one.",
    key: "xkb_variant",
    title: "Variant",
  },
  {
    hint: "The kind of keyboard, such as pc105. Empty suits most.",
    key: "xkb_model",
    title: "Model",
  },
  {
    hint: "The set of layouts to choose from. Empty suits most.",
    key: "xkb_rules",
    title: "Rules",
  },
] as const;

type Props = OptionsPageProps & {
  /** Shown under the settings. */
  children?: ReactNode;
};

/**
 * `input.keyboard`: the xkb layout, or the keymaps the desktop switches
 * between.
 */
export const KeyboardPage = ({
  children,
  editor,
  shellOptions,
  title,
}: Props) => {
  const { document, readOnly, report, set, settings, systemKeyboard } = editor;
  const { keyboard } = settings.input;
  const { keymaps } = keyboard;
  const disabled = readOnly !== undefined;
  const onSystem = typesOnSystem(document, systemKeyboard);
  const change = (changed: Partial<Xkb>) => {
    const { path, value } = keyboardChange(
      document,
      { ...keyboard, ...changed },
      systemKeyboard,
    );
    set(path, value);
  };
  return (
    <Page readOnly={readOnly} title={title}>
      {keymaps.length === 0 ? (
        <>
          <RowGroup>
            <XkbRows
              editor={editor}
              labelOf={(field) => field}
              layoutHint={
                onSystem
                  ? "The layout this computer was set up with."
                  : undefined
              }
              onChange={(field, value) => {
                change(
                  field === "xkb_layout"
                    ? onLayout(keyboard, value)
                    : { [field]: value },
                );
              }}
              path={["input", "keyboard"]}
              xkb={keyboard}
            />
          </RowGroup>
          <RowGroup title="Options">
            <OptionList
              addLabel="Add an option"
              editor={editor}
              onChange={(xkb_options) => {
                change({ xkb_options });
              }}
              xkb={keyboard}
            />
          </RowGroup>
        </>
      ) : (
        keymaps.map((keymap, index) => (
          <KeymapCard
            editor={editor}
            index={index}
            key={index}
            keymap={keymap}
          />
        ))
      )}
      {!disabled && (
        <RowGroup title="New keymap">
          <p className={hintStyles}>
            Switch between keymaps from the bar, or with the{" "}
            <code className={codeStyles}>keymap</code> command. The desktop
            starts on the first.
          </p>
          <AddRow
            button="Add keymap"
            label="New keymap name"
            onAdd={(name) => {
              const why = refusedName(name, keymapNames(settings));
              if (why !== undefined) {
                report("Not a keymap name")(why);
              } else if (keymaps.length === 0) {
                // The keyboard becomes the first keymap, so it stays the one
                // the desktop starts on.
                set(["input", "keyboard"], {
                  ...repeatIn(document),
                  keymaps: [
                    {
                      name: keymapNames(settings)[0],
                      ...writtenKeymap(keyboard),
                    },
                    { name },
                  ],
                });
              } else {
                set(["input", "keyboard", "keymaps", keymaps.length], { name });
              }
            }}
            placeholder="us"
          />
        </RowGroup>
      )}
      {shellOptions}
      {children}
    </Page>
  );
};

type KeymapCardProps = {
  editor: ConfigEditor;
  index: number;
  keymap: Keymap;
};

/**
 * A keymap: its name, its xkb fields, and buttons to move or remove it. The
 * first is marked as the one the desktop starts on.
 */
const KeymapCard = ({ editor, index, keymap }: KeymapCardProps) => {
  const { document, readOnly, report, set, settings, systemKeyboard } = editor;
  const disabled = readOnly !== undefined;
  const path = ["input", "keyboard", "keymaps", index] as const;
  const written = writtenKeymaps(document);
  const first = index === 0;
  const headingId = useId();
  return (
    <RowGroup aria-labelledby={headingId}>
      <div className={headerStyles}>
        <KeyboardIcon
          aria-hidden
          className={keyboardStyles({ first })}
          size={20}
          weight="duotone"
        />
        <h2 className={nameStyles} id={headingId}>
          {keymap.name}
        </h2>
        {first && <span className={startsStyles}>Starts here</span>}
        {!disabled && !first && (
          <Button
            beforeIcon={<ArrowUpIcon size={14} />}
            onClick={() => {
              set(["input", "keyboard", "keymaps"], movedUp(written, index));
            }}
            size="sm"
            variant="ghost"
          >
            {`Move ${keymap.name} up`}
          </Button>
        )}
        {!disabled && (
          <Button
            beforeIcon={<TrashIcon size={14} />}
            onClick={() => {
              const [only, ...more] = settings.input.keyboard.keymaps.toSpliced(
                index,
                1,
              );
              if (only !== undefined && more.length === 0) {
                // One keymap is the plain keyboard: nothing to switch to.
                const change = keyboardChange(document, only, systemKeyboard);
                set(change.path, change.value);
              } else {
                set(
                  ["input", "keyboard", "keymaps"],
                  written.toSpliced(index, 1),
                );
              }
            }}
            size="sm"
            variant="ghost"
          >
            {`Remove ${keymap.name}`}
          </Button>
        )}
      </div>
      <SettingRow
        hint={
          <>
            What the <code className={codeStyles}>keymap</code> command calls
            it.
          </>
        }
        title="Name"
      >
        <TextSetting
          disabled={disabled}
          label={`${keymap.name} name`}
          onCommit={(text) => {
            const name = text.trim();
            const why = refusedName(
              name,
              keymapNames(settings).filter((_, at) => at !== index),
            );
            if (why === undefined) {
              set([...path, "name"], name);
              return true;
            } else {
              report("Not a keymap name")(why);
              return false;
            }
          }}
          value={keymap.name}
        />
      </SettingRow>
      <XkbRows
        editor={editor}
        labelOf={(field) => `${keymap.name} ${field.toLowerCase()}`}
        onChange={(field, value) => {
          if (field === "xkb_layout") {
            set(path, {
              name: keymap.name,
              ...writtenKeymap(onLayout(keymap, value)),
            });
          } else {
            set(
              [...path, field],
              value === defaultOf(field) ? undefined : value,
            );
          }
        }}
        path={path}
        xkb={keymap}
      />
      <SettingRow title="Options">
        <OptionList
          addLabel={`Add an option to ${keymap.name}`}
          editor={editor}
          onChange={(options) => {
            set(
              [...path, "xkb_options"],
              options.length === 0 ? undefined : options,
            );
          }}
          xkb={keymap}
        />
      </SettingRow>
    </RowGroup>
  );
};

type XkbProps = {
  editor: ConfigEditor;
  xkb: Xkb;
};

/** An xkb field the page has a row for. */
type XkbField = (typeof FIELDS)[number]["key"];

/** The xkb fields other than the options, one row each. */
const XkbRows = ({
  editor,
  labelOf,
  layoutHint,
  onChange,
  path,
  xkb,
}: XkbProps & {
  /** Names a field's control, from the field's title. */
  labelOf: (field: string) => string;
  /** Said of the layout in place of its examples. */
  layoutHint?: string | undefined;
  onChange: (field: XkbField, value: string) => void;
  /** Where the fields are in the config. */
  path: ConfigPath;
}) => {
  const { readOnly, report } = editor;
  return FIELDS.map((field) => (
    <SettingRow
      hint={
        field.key === "xkb_layout" ? (layoutHint ?? field.hint) : field.hint
      }
      key={field.key}
      path={[...path, field.key]}
      title={field.title}
    >
      <TextSetting
        disabled={readOnly !== undefined}
        label={labelOf(field.title)}
        onCommit={(text) => {
          const value = text.trim();
          if (field.key === "xkb_layout" && value === "") {
            report("A layout is needed")("xkb has no layout to fall back on");
            return false;
          } else {
            onChange(field.key, value);
            return true;
          }
        }}
        placeholder={defaultOf(field.key)}
        value={xkb[field.key]}
      />
    </SettingRow>
  ));
};

/** The xkb options, such as `caps:escape`. */
const OptionList = ({
  addLabel,
  editor,
  onChange,
  xkb,
}: XkbProps & {
  addLabel: string;
  onChange: (options: string[]) => void;
}) => (
  <ListSetting
    addButton="Add option"
    addLabel={addLabel}
    disabled={editor.readOnly !== undefined}
    items={xkb.xkb_options}
    onChange={onChange}
    placeholder="caps:escape"
  />
);

/**
 * The keymaps' names. A keyboard with no `keymaps` is one keymap, named for
 * its variant or else its layout, as the compositor names it.
 */
const keymapNames = ({ input: { keyboard } }: Settings): string[] =>
  keyboard.keymaps.length === 0
    ? [keyboard.xkb_variant === "" ? keyboard.xkb_layout : keyboard.xkb_variant]
    : keyboard.keymaps.map(({ name }) => name);

/** Why the compositor would refuse `name` beside `others`, if it would. */
const refusedName = (
  name: string,
  others: readonly string[],
): string | undefined => {
  if (name === "") {
    return "A keymap needs a name";
  } else if (name === "next") {
    return "next is the `keymap` command's, so a keymap cannot be named it";
  } else if (others.includes(name)) {
    return `A keymap is already named ${name}`;
  } else {
    return undefined;
  }
};

const objectSchema = z.record(z.string(), z.unknown());

/** How held keys repeat, where the file says, to keep beside new keymaps. */
const repeatIn = (document: ConfigDocument): { repeat?: unknown } => {
  const repeat = valueAt(document, ["input", "keyboard", "repeat"]);
  return repeat === undefined ? {} : { repeat };
};

/** The keymaps as the file has them, without defaults. */
const writtenKeymaps = (document: ConfigDocument): Record<string, unknown>[] =>
  z
    .array(objectSchema)
    .catch([])
    .parse(valueAt(document, ["input", "keyboard", "keymaps"]));

/** `items` with the one at `index` swapped with the one before it. */
const movedUp = <T,>(items: readonly T[], index: number): T[] => {
  const moved = items[index];
  return moved === undefined
    ? [...items]
    : items.toSpliced(index, 1).toSpliced(index - 1, 0, moved);
};

const hintStyles = css({ color: "muted", fontSize: "xs", margin: 0 });

const codeStyles = css({ fontFamily: "mono" });

const headerStyles = flex({ align: "center", gap: 2.5 });

const keyboardStyles = cva({
  base: { flexShrink: 0 },
  variants: {
    first: { false: { color: "muted" }, true: { color: "accent" } },
  },
});

const nameStyles = css({
  flex: 1,
  fontSize: "sm",
  fontWeight: "semibold",
  margin: 0,
  minInlineSize: 0,
  overflowWrap: "anywhere",
});

const startsStyles = css({ color: "accent", fontSize: "xs" });
