import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { usePictureUrl } from "@domicile-desktop/sdk-component-library/usePictureUrl";
import type { KeyboardEvent, PointerEvent } from "react";
import { useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex, grid } from "../styled-system/patterns";
import type { Point } from "./boxes";
import type { Corners } from "./card-grid";
import { CARD, measuredPart, PATCHES, patchBox } from "./card-grid";
import { FailureNotice } from "./FailureNotice";
import type { PageFiles } from "./page-files";
import { Segments } from "./Segments";
import type { CardMeasured, PageFile } from "./scanner-service";
import type { Failure } from "./trouble";
import type { CardStep, ColorCardState } from "./useColorCard";
import { CardStepKind } from "./useColorCard";

type Props = {
  card: ColorCardState;
  failure: Failure | undefined;
  files: PageFiles;
  open: boolean;
  /** What the profile is called unless the user says. */
  suggestedName: string;
  onClose: () => void;
  onDismiss: () => void;
};

/** Scans a color card, lines it up and makes the scanner's profile from it. */
export const ColorCard = ({
  card,
  failure,
  files,
  onClose,
  onDismiss,
  open,
  suggestedName,
}: Props) => {
  const [typed, setTyped] = useState<string>();
  const name = typed ?? suggestedName;
  return (
    <ModalDialog
      footer={<Footer card={card} name={name} />}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
      open={open}
      size={card.step.kind === CardStepKind.Lay ? "md" : "xl"}
      title={TITLES[card.step.kind]}
    >
      <div className={bodyStyles}>
        {failure !== undefined && (
          <FailureNotice failure={failure} onDismiss={onDismiss} />
        )}
        <StepView card={card} files={files} name={name} onName={setTyped} />
      </div>
    </ModalDialog>
  );
};

const TITLES: Record<CardStepKind, string> = {
  [CardStepKind.Lay]: "Match with a color card",
  [CardStepKind.LineUp]: "Line up the card",
  [CardStepKind.Check]: "Check the colors",
};

type FooterProps = { card: ColorCardState; name: string };

const Footer = ({ card, name }: FooterProps) => {
  const { back, busy, data, makeProfile, measure, scan, step } = card;
  switch (step.kind) {
    case CardStepKind.Lay: {
      return (
        <>
          <ModalDialog.CloseButton variant="ghost">
            Cancel
          </ModalDialog.CloseButton>
          <Button
            disabled={busy || data === undefined}
            onClick={scan}
            variant="accent"
          >
            {busy ? "Scanning…" : "Scan card"}
          </Button>
        </>
      );
    }
    case CardStepKind.LineUp: {
      return (
        <>
          <Button disabled={busy} onClick={back} variant="ghost">
            Scan again
          </Button>
          <Button disabled={busy} onClick={measure} variant="accent">
            {busy ? "Measuring…" : "Measure"}
          </Button>
        </>
      );
    }
    case CardStepKind.Check: {
      return (
        <>
          <Button disabled={busy} onClick={back} variant="ghost">
            Back
          </Button>
          <Button
            disabled={busy || name.trim() === ""}
            onClick={() => {
              makeProfile(name.trim());
            }}
            variant="accent"
          >
            Save and use
          </Button>
        </>
      );
    }
  }
};

type StepProps = FooterProps & {
  files: PageFiles;
  onName: (name: string) => void;
};

const StepView = ({ card, files, name, onName }: StepProps) => {
  const { step } = card;
  switch (step.kind) {
    case CardStepKind.Lay: {
      return <Lay card={card} />;
    }
    case CardStepKind.LineUp: {
      return (
        <LineUp
          files={files}
          key={step.card.raw}
          onCorners={card.setCorners}
          step={step}
        />
      );
    }
    case CardStepKind.Check: {
      return <Check measured={step.measured} name={name} onName={onName} />;
    }
  }
};

const Lay = ({ card: { chooseData, data } }: { card: ColorCardState }) => (
  <>
    <p className={wordsStyles}>
      Lay an IT8 card face down on the glass. Its colors are known, so Scanner
      can learn what yours gets wrong and put later scans right.
    </p>
    <Field
      hint="A text file from the card's maker. Its number is printed on the card."
      label="The card's data file"
    >
      <div className={fileStyles}>
        <Button onClick={chooseData} size="sm" variant="outline">
          {data === undefined ? "Choose a file…" : "Change…"}
        </Button>
        {data !== undefined && (
          <span className={wordsStyles}>
            {data.slice(data.lastIndexOf("/") + 1)}
          </span>
        )}
      </div>
    </Field>
  </>
);

type LineUpProps = {
  files: PageFiles;
  onCorners: (corners: Corners) => void;
  step: Extract<CardStep, { kind: CardStepKind.LineUp }>;
};

/** The scan, cut to the card, with its corners to drag. */
const LineUp = ({ files, onCorners, step: { card } }: LineUpProps) => {
  const { corners, found, shown } = card;
  const url = usePictureUrl(files, shown.path);
  const room = useRef<HTMLDivElement>(null);
  // Held while the corners move, so the picture does not.
  const [view] = useState(() => viewOf(shown, corners, found));
  const [dragged, setDragged] = useState<number>();

  const move = (index: number, to: Point) => {
    const inside = (value: number) => Math.min(1, Math.max(0, value));
    const put = (corner: Point, at: number) =>
      at === index ? { x: inside(to.x), y: inside(to.y) } : corner;
    const [a, b, c, d] = corners;
    onCorners([put(a, 0), put(b, 1), put(c, 2), put(d, 3)]);
  };
  const follow = (event: PointerEvent) => {
    const bounds = room.current?.getBoundingClientRect();
    if (dragged !== undefined && bounds !== undefined) {
      const across = (event.clientX - bounds.left) / bounds.width;
      const down = (event.clientY - bounds.top) / bounds.height;
      move(dragged, {
        x: (view.x + across * view.width) / shown.width,
        y: (view.y + down * view.height) / shown.height,
      });
    }
  };
  const onKey = (event: KeyboardEvent, index: number) => {
    const by = ARROWS[event.key];
    const corner = corners[index];
    if (by !== undefined && corner !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      move(index, {
        x: corner.x + (by.x * step) / shown.width,
        y: corner.y + (by.y * step) / shown.height,
      });
    }
  };
  const pixels = ({ x, y }: Point) =>
    `${String(x * shown.width)},${String(y * shown.height)}`;

  return (
    <>
      <p className={wordsStyles}>
        {found
          ? "Each small box should sit inside one color. If any do not, drag the corners."
          : "The card wasn't found. Drag the corners onto its own, starting with the one by its first color, A1."}
      </p>
      <div
        className={roomStyles}
        data-testid="card"
        onPointerCancel={() => {
          setDragged(undefined);
        }}
        onPointerMove={follow}
        onPointerUp={() => {
          setDragged(undefined);
        }}
        ref={room}
        style={{
          aspectRatio: `${String(view.width)} / ${String(view.height)}`,
          inlineSize: `min(100%, 56vh * ${String(view.width / view.height)})`,
        }}
      >
        <svg
          aria-label="The scanned card"
          className={pictureStyles}
          role="img"
          viewBox={[view.x, view.y, view.width, view.height].join(" ")}
        >
          {url !== undefined && (
            <image height={shown.height} href={url} width={shown.width} />
          )}
          {PATCHES.map((patch) => (
            <polygon
              className={partStyles}
              key={`${String(patch.row)} ${String(patch.column)}`}
              points={measuredPart(corners, patch).map(pixels).join(" ")}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polygon
            className={frameStyles}
            points={corners.map(pixels).join(" ")}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {corners.map((corner, index) => (
          <button
            aria-label={CORNER_NAMES[index]}
            className={cornerStyles}
            key={CORNER_NAMES[index]}
            onKeyDown={(event) => {
              onKey(event, index);
            }}
            onPointerDown={(event) => {
              room.current?.setPointerCapture(event.pointerId);
              setDragged(index);
            }}
            style={{
              insetBlockStart: `${String(((corner.y * shown.height - view.y) / view.height) * 100)}%`,
              insetInlineStart: `${String(((corner.x * shown.width - view.x) / view.width) * 100)}%`,
            }}
            type="button"
          />
        ))}
      </div>
    </>
  );
};

/** The part of the scan to show, in its pixels: the card, with some round it. */
const viewOf = (shown: PageFile, corners: Corners, found: boolean) => {
  if (found) {
    const xs = corners.map(({ x }) => x * shown.width);
    const ys = corners.map(({ y }) => y * shown.height);
    const round = (Math.max(...xs) - Math.min(...xs)) * 0.06;
    const x = Math.max(0, Math.min(...xs) - round);
    const y = Math.max(0, Math.min(...ys) - round);
    return {
      height: Math.min(shown.height, Math.max(...ys) + round) - y,
      width: Math.min(shown.width, Math.max(...xs) + round) - x,
      x,
      y,
    };
  } else {
    return { height: shown.height, width: shown.width, x: 0, y: 0 };
  }
};

const CORNER_NAMES = [
  "Corner by A1",
  "Corner at the end of the first row",
  "Corner by the darkest gray",
  "Corner by the lightest gray",
] as const;

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
};

type CheckProps = {
  measured: CardMeasured;
  name: string;
  onName: (name: string) => void;
};

/** Each color beside its scan, and how far apart they are. */
const Check = ({ measured, name, onName }: CheckProps) => {
  const [when, setWhen] = useState<"after" | "before">("after");
  const { largest, usual } = measured[when];
  return (
    <div className={checkStyles}>
      <div className={columnStyles}>
        <svg
          aria-label="Each color of the card beside its scan"
          className={pictureStyles}
          role="img"
          viewBox={`0 0 ${String(CARD.width)} ${String(CARD.height)}`}
        >
          {measured.colors.map((color) => {
            const box = patchBox(color);
            return (
              <g key={`${String(color.row)} ${String(color.column)}`}>
                <rect {...box} fill={color[when]} />
                <path
                  d={`M${String(box.x)} ${String(box.y)}h${String(box.width)}l${String(-box.width)} ${String(box.height)}Z`}
                  fill={color.known}
                />
              </g>
            );
          })}
        </svg>
        <p className={wordsStyles}>
          Upper left: the card. Lower right: your scan.
        </p>
      </div>
      <div className={columnStyles}>
        <Segments
          choices={[
            { id: "before", label: "Before" },
            { id: "after", label: "After" },
          ]}
          label="Show"
          onChange={(id) => {
            setWhen(id === "before" ? "before" : "after");
          }}
          value={when}
        />
        <dl className={numbersStyles}>
          <Measure label="Usual difference" value={usual} />
          <Measure label="Largest" value={largest} />
        </dl>
        <p className={wordsStyles}>Under 2 is hard to see.</p>
        <Field label="Profile name">
          <Input onValueChange={onName} value={name} />
        </Field>
      </div>
    </div>
  );
};

const Measure = ({ label, value }: { label: string; value: number }) => (
  <div>
    <dt className={wordsStyles}>{label}</dt>
    <dd className={numberStyles}>{value.toFixed(1)}</dd>
  </div>
);

const NARROW = "@media (max-width: 44rem)";

const bodyStyles = grid({ gap: 5 });

const wordsStyles = css({
  color: "muted",
  fontSize: "sm",
  lineHeight: "relaxed",
  margin: 0,
});

const fileStyles = flex({ align: "center", gap: 3 });

const roomStyles = css({
  justifySelf: "center",
  position: "relative",
  touchAction: "none",
  userSelect: "none",
});

const pictureStyles = css({
  backgroundColor: "fillSubtle",
  blockSize: "auto",
  borderRadius: "md",
  display: "block",
  inlineSize: "100%",
});

// Seen on any color, as it takes the opposite one.
const partStyles = css({
  fill: "none",
  mixBlendMode: "difference",
  stroke: "white",
  strokeWidth: "1px",
});

const frameStyles = css({
  fill: "none",
  stroke: "accent",
  strokeWidth: "2px",
});

const cornerStyles = css({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 0.5,
  },
  backgroundColor: "white",
  blockSize: 4,
  border: "{spacing.0.5} solid {colors.accent}",
  borderRadius: "full",
  cursor: "grab",
  inlineSize: 4,
  outline: "none",
  padding: 0,
  position: "absolute",
  translate: "-50% -50%",
});

const checkStyles = grid({
  [NARROW]: { gridTemplateColumns: "minmax(0, 1fr)" },
  gap: 6,
  gridTemplateColumns: "minmax(0, 5fr) minmax(0, 3fr)",
});

const columnStyles = grid({ alignContent: "start", gap: 4 });

const numbersStyles = grid({ columns: 2, gap: 4, margin: 0 });

const numberStyles = css({
  fontSize: "2xl",
  fontVariantNumeric: "tabular-nums",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
});
