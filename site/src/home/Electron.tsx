import { css } from "../../styled-system/css";
import { memoryClaim } from "../benchmarks/claims";
import { MeasureBars } from "../benchmarks/MeasureBars";
import type { ChapterProps } from "./Chapter";
import { Callout, Chapter } from "./Chapter";

/** Electron apps on the desktop's own engine. */
export const Electron = ({ night, heading }: ChapterProps) => {
  const claim = memoryClaim(night.measures.busyMemory);
  return (
    <Chapter
      heading={heading}
      id="electron"
      lede="Slack, VS Code, Discord: each one ships its own copy of Chromium, and each copy wants its own slice of your RAM. List an app in your config and it runs on the desktop's engine instead. One Chromium, however many apps."
      title="Electron, without a browser per app."
    >
      <div className={countStyles}>
        <Count
          label="Copies of Chromium with Slack, VS Code and a browser open, elsewhere"
          value="3"
        />
        <Count label="On Domicile" own value="1" />
      </div>
      {claim === undefined ? undefined : (
        <Callout preliminary={night.preliminary}>{claim}</Callout>
      )}
      <MeasureBars
        measure={night.measures.busyMemory}
        preliminary={night.preliminary}
      />
    </Chapter>
  );
};

const Count = ({
  label,
  value,
  own = false,
}: {
  label: string;
  value: string;
  own?: boolean;
}) => (
  <p className={countItemStyles} data-own={own}>
    <span className={countValueStyles}>{value}</span>
    <span className={countLabelStyles}>{label}</span>
  </p>
);

const countStyles = css({
  display: "grid",
  gap: 4,
  gridTemplateColumns: { md: "1fr 1fr" },
});
const countItemStyles = css({
  "&[data-own=true]": { borderColor: "accent", color: "accent" },
  alignItems: "center",
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "flex",
  gap: 5,
  padding: 5,
});
const countValueStyles = css({
  fontFamily: "display",
  fontSize: "6xl",
  fontWeight: "bold",
  lineHeight: "none",
});
const countLabelStyles = css({ color: "muted" });
