import { DevicesIcon } from "@phosphor-icons/react/dist/ssr/Devices";
import { PlugsConnectedIcon } from "@phosphor-icons/react/dist/ssr/PlugsConnected";

import { ChoiceList, RadioRow } from "../ChoiceRow/ChoiceRow";
import { EmptyState } from "../EmptyState/EmptyState";
import { Loading } from "../Loading/Loading";
import "../stylesheet";

type Device = { id: number; name: string };

type Props = {
  /** The devices on offer, or `undefined` until they are listed. */
  devices: readonly Device[] | undefined;
  onValueChange: (id: number) => void;
  /** The id of the device picked. */
  value: number | undefined;
};

/**
 * The devices a website may be given, one of which is picked. They come and go
 * as they are plugged in and out.
 */
export const DevicePicker = ({ devices, onValueChange, value }: Props) => {
  if (devices === undefined) {
    return <Loading icon={DevicesIcon}>Looking for devices…</Loading>;
  } else if (devices.length === 0) {
    return (
      <EmptyState
        hint="Plug in or turn on the device, and it shows up here."
        icon={DevicesIcon}
        title="No devices found"
      />
    );
  } else {
    return (
      <ChoiceList<number | null>
        aria-label="Devices"
        onValueChange={(id) => {
          if (id !== null) {
            onValueChange(id);
          }
        }}
        // Base UI's word for nothing picked.
        value={value ?? null}
      >
        {devices.map(({ id, name }) => (
          <RadioRow
            icon={<PlugsConnectedIcon weight="duotone" />}
            key={id}
            name={name}
            value={id}
          />
        ))}
      </ChoiceList>
    );
  }
};
