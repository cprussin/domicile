import type { ComponentProps } from "react";
import { useState } from "react";

import { ArrangeView } from "./ArrangeView";
import { ChooseScanner } from "./ChooseScanner";
import { DOCUMENT } from "./settings";
import { findShown, useKeptFocus } from "./useKeptFocus";

type Props = Omit<
  ComponentProps<typeof ArrangeView>,
  | "failure"
  | "onBack"
  | "onDismiss"
  | "onScanMore"
  | "onSettings"
  | "scanning"
  | "settings"
> &
  Pick<ComponentProps<typeof ChooseScanner>, "onLook" | "onOpen" | "scanners">;

/** No scanner open: the ones to choose from, or the pages there are. */
export const WithoutScanner = ({
  onLook,
  onNewScan,
  onOpen,
  scanners,
  ...arranged
}: Props) => {
  const [settings, setSettings] = useState(DOCUMENT);
  const [arranging, setArranging] = useState(false);
  useKeptFocus([arranging], findShown);
  const goBack = () => {
    setArranging(false);
  };
  return arranging ? (
    <ArrangeView
      {...arranged}
      failure={undefined}
      onBack={goBack}
      onDismiss={() => undefined}
      onNewScan={() => {
        goBack();
        onNewScan();
      }}
      onScanMore={undefined}
      onSettings={(changed) => {
        setSettings({ ...settings, ...changed });
      }}
      scanning={false}
      settings={settings}
    />
  ) : (
    <ChooseScanner
      arrange={arranged.arrange}
      onArrange={() => {
        setArranging(true);
      }}
      onLook={onLook}
      onOpen={onOpen}
      scanners={scanners}
    />
  );
};
