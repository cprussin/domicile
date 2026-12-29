import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";

import { css } from "../styled-system/css";
import { KEY_GROUPS } from "./vim-keys";
import { LINES } from "./vim-line";

/** Keys any file manager has, and those that take a letter. */
const MORE_GROUPS: readonly {
  title: string;
  rows: readonly { keys: readonly string[]; says: string }[];
}[] = [
  {
    rows: [
      { keys: ["5j"], says: "A number first does it that many times" },
      { keys: ["yy"], says: "Copy" },
      { keys: ["dd"], says: "Cut" },
      { keys: ["3dd", "d2j"], says: "Cut 3 files" },
      { keys: ["yG"], says: "Copy from here to the last file" },
    ],
    title: "Cut and copy",
  },
  {
    rows: [
      { keys: ["fa", "Fa"], says: "Next or previous file starting with a" },
      { keys: ["ma"], says: "Mark this folder and file a" },
      { keys: ["'a"], says: "Go to the mark a" },
    ],
    title: "Letters and marks",
  },
  {
    rows: [
      { keys: ["Enter"], says: "Open" },
      { keys: ["Space"], says: "Look at it large" },
      { keys: ["Backspace"], says: "Out to the folder it is in" },
      { keys: ["Shift Delete"], says: "Delete forever" },
      { keys: ["Ctrl F"], says: "Search everywhere" },
      { keys: ["Ctrl A"], says: "Pick all" },
      { keys: ["Ctrl Shift N"], says: "New folder" },
    ],
    title: "Other keys",
  },
];

type Props = { onClose: () => void; open: boolean };

/** Every key and command. */
export const KeysDialog = ({ onClose, open }: Props) => (
  <ModalDialog
    onOpenChange={(next) => {
      if (!next) {
        onClose();
      }
    }}
    open={open}
    size="xl"
    title="Keys"
  >
    <div className={groupsStyles}>
      {[...KEY_GROUPS, ...MORE_GROUPS].map(({ rows, title }) => (
        <Group
          key={title}
          rows={rows.map(({ keys, says }) => ({
            keys: keys.map((run) => run.replace(/^\^(?=.)/u, "Ctrl ")),
            says,
          }))}
          title={title}
        />
      ))}
      <Group
        rows={LINES.map(({ names, says }) => ({
          keys: names.slice(0, 2).map((name) => `:${name}`),
          says,
        }))}
        title="Commands"
      />
    </div>
  </ModalDialog>
);

type GroupProps = {
  rows: readonly { keys: readonly string[]; says: string }[];
  title: string;
};

const Group = ({ rows, title }: GroupProps) => (
  <section className={groupStyles}>
    <h3 className={titleStyles}>{title}</h3>
    <dl className={rowsStyles}>
      {rows.map(({ keys, says }) => (
        <div className={rowStyles} key={keys.join(" ")}>
          <dt className={keysStyles}>
            {keys.map((run) => (
              <Kbd key={run}>{run}</Kbd>
            ))}
          </dt>
          <dd className={saysStyles}>{says}</dd>
        </div>
      ))}
    </dl>
  </section>
);

const groupsStyles = css({
  columnGap: 8,
  columnWidth: "{spacing.72}",
  fontSize: "ui",
});

const groupStyles = css({ breakInside: "avoid", paddingBlockEnd: 5 });

const titleStyles = css({
  fontSize: "ui",
  fontWeight: "medium",
  margin: 0,
  paddingBlockEnd: 2,
});

const rowsStyles = css({ display: "grid", gap: 1.5, margin: 0 });

const rowStyles = css({
  alignItems: "baseline",
  columnGap: 3,
  display: "grid",
  gridTemplateColumns: "{spacing.28} minmax(0, 1fr)",
});

const keysStyles = css({ display: "flex", flexWrap: "wrap", gap: 1 });

const saysStyles = css({ color: "muted", margin: 0 });
