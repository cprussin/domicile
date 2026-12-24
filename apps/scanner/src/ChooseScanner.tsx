import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Loading } from "@domicile-desktop/sdk-component-library/Loading";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { ScanIcon } from "@phosphor-icons/react/dist/ssr/Scan";
import { useId, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { center, flex, stack } from "../styled-system/patterns";
import { scannerAt } from "./address";
import { deviceTitle, deviceWhere } from "./device";
import { ScannedStrip } from "./ScannedStrip";
import type { Device } from "./scanner-service";
import type { Failure } from "./trouble";
import type { Arrange } from "./useArrange";
import { useKeptFocus } from "./useKeptFocus";
import type { Scanners } from "./useScanners";
import { ScannersKind } from "./useScanners";

type Props = {
  arrange: Arrange;
  /** Leaves for the pages there are. */
  onArrange: () => void;
  scanners: Exclude<Scanners, { kind: ScannersKind.Open }>;
  onLook: () => void;
  onOpen: (device: Device) => void;
};

/** The scanners found, or how to get one found. */
export const ChooseScanner = ({
  arrange,
  onArrange,
  onLook,
  onOpen,
  scanners,
}: Props) => {
  switch (scanners.kind) {
    case ScannersKind.Looking: {
      return (
        <main className={roomStyles}>
          <Loading icon={ScanIcon}>Looking for scanners…</Loading>
        </main>
      );
    }
    case ScannersKind.Opening: {
      return (
        <main className={roomStyles}>
          <Loading>{`Opening ${deviceTitle(scanners.device)}…`}</Loading>
        </main>
      );
    }
    case ScannersKind.Choosing: {
      const { devices, failure } = scanners;
      const more = <MoreWays onLook={onLook} onOpen={onOpen} />;
      return (
        <main className={roomStyles}>
          {devices.length === 0 ? (
            <NoScanner failure={failure} />
          ) : (
            <>
              <h1 className={titleStyles} tabIndex={-1}>
                Choose a scanner
              </h1>
              <ul className={listStyles}>
                {devices.map((device) => (
                  <li key={device.name}>
                    <button
                      className={deviceStyles}
                      onClick={() => {
                        onOpen(device);
                      }}
                      type="button"
                    >
                      <ScanIcon size={32} />
                      <span className={textStyles}>
                        <span className={nameStyles}>
                          {deviceTitle(device)}
                        </span>
                        <span className={whereStyles}>
                          {deviceWhere(device)}
                        </span>
                      </span>
                      <CaretRightIcon size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {more}
          <div className={stripStyles}>
            <ScannedStrip arrange={arrange} onArrange={onArrange} />
          </div>
        </main>
      );
    }
  }
};

const NoScanner = ({ failure }: { failure: Failure | undefined }) =>
  failure === undefined ? (
    <EmptyState
      hint="Turn it on and connect it by USB or to this network."
      icon={ScanIcon}
      title="No scanner found"
    />
  ) : (
    <EmptyState
      detail={failure.detail}
      hint={failure.hint}
      title={failure.title}
      tone="warning"
    />
  );

/** Looks again, or takes a network scanner's address. */
const MoreWays = ({ onLook, onOpen }: Pick<Props, "onLook" | "onOpen">) => {
  const [address, setAddress] = useState<string>();
  const [bad, setBad] = useState(false);
  const badId = useId();
  const add = useRef<HTMLButtonElement>(null);
  useKeptFocus([address === undefined], () => add.current);
  return address === undefined ? (
    <div className={waysStyles}>
      <Button onClick={onLook} variant="outline">
        Look again
      </Button>
      <Button
        onClick={() => {
          setAddress("");
        }}
        ref={add}
        variant="ghost"
      >
        Add by address
      </Button>
    </div>
  ) : (
    <form
      className={waysStyles}
      onSubmit={(event) => {
        event.preventDefault();
        const device = scannerAt(address);
        if (device === undefined) {
          setBad(true);
        } else {
          onOpen(device);
        }
      }}
    >
      <Input
        aria-describedby={bad ? badId : undefined}
        aria-invalid={bad}
        aria-label="Scanner's address"
        autoFocus
        onChange={(event) => {
          setAddress(event.target.value);
          setBad(false);
        }}
        placeholder="192.168.1.20 or printer.local"
        value={address}
        width={64}
      />
      <Button type="submit" variant="accent">
        Connect
      </Button>
      <Button
        onClick={() => {
          setAddress(undefined);
        }}
        variant="ghost"
      >
        Cancel
      </Button>
      {bad && (
        <span className={badStyles} id={badId} role="alert">
          That isn't an address.
        </span>
      )}
    </form>
  );
};

const roomStyles = center({
  backgroundColor: "page",
  blockSize: "100%",
  color: "foreground",
  flexDirection: "column",
  gap: 5,
  overflowY: "auto",
  padding: 5,
});

const titleStyles = css({
  fontSize: "2xl",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
  outline: "none",
});

const listStyles = stack({
  gap: 2,
  inlineSize: "100%",
  listStyle: "none",
  margin: 0,
  maxInlineSize: 120,
  padding: 0,
});

const stripStyles = css({
  _empty: { display: "none" },
  inlineSize: "100%",
  maxInlineSize: 120,
});

const deviceStyles = flex({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  "& svg": { color: "muted", flexShrink: 0 },
  align: "center",
  backgroundColor: { _hover: "fillHover", base: "raised" },
  border: "1px solid {colors.divider}",
  borderRadius: "xl",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  gap: 4,
  inlineSize: "100%",
  padding: 4,
  textAlign: "start",
});

const textStyles = flex({
  direction: "column",
  flexGrow: 1,
  gap: 0.5,
  minInlineSize: 0,
});

const nameStyles = css({ fontSize: "sm", fontWeight: "semibold" });

const whereStyles = css({ color: "muted", fontSize: "ui" });

const waysStyles = flex({
  align: "center",
  gap: 2,
  justify: "center",
  wrap: "wrap",
});

const badStyles = css({
  color: "danger",
  flexBasis: "100%",
  fontSize: "ui",
  textAlign: "center",
});
