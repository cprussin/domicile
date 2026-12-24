import { css } from "../../styled-system/css";
import { ChoiceCards } from "./ChoiceCards";

/** When the desktop locks: after so many seconds, or never. */
export type LockAfter = number | "never";

const MINUTES = [5, 15, 30] as const;

const CHOICES = [
  ...MINUTES.map((minutes) => ({
    label: `After ${minutes} minutes`,
    value: (minutes * 60) as LockAfter,
  })),
  { label: "Never", value: "never" as LockAfter },
];

type Props = {
  value: LockAfter;
  onChange: (after: LockAfter) => void;
};

/** How long nobody touches the desktop before it locks. */
export const LockStep = ({ onChange, value }: Props) => (
  <>
    <ChoiceCards
      choices={CHOICES}
      label="Lock"
      onChange={onChange}
      value={value}
    />
    <p className={noteStyles}>
      It also locks when the computer sleeps. The password you log in with
      unlocks it.
    </p>
  </>
);

const noteStyles = css({ color: "muted", marginBlockStart: 4 });
