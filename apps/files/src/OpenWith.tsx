import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { useEffect, useState } from "react";

import { hstack } from "../styled-system/patterns";
import type { Entry } from "./entry";
import { EntryKind } from "./entry";
import type { FileAct } from "./file-act";
import type { FilesService, Opener, Openers } from "./files-service";

type Props = {
  entry: Entry;
  onOpen: FileAct["onOpen"];
  service: Pick<FilesService, "openers">;
};

/** Opens a folder here, or a file in its usual app or another. */
export const OpenWith = ({ entry, onOpen, service }: Props) =>
  entry.kind === EntryKind.Folder ? (
    <Button
      onClick={() => {
        onOpen(entry);
      }}
      size="sm"
    >
      Open folder
    </Button>
  ) : (
    <OpenFile entry={entry} onOpen={onOpen} service={service} />
  );

const OpenFile = ({ entry, onOpen, service }: Props) => {
  const { apps, known } = useOpeners(service, entry.path);
  const [first, ...others] = apps;
  const open = ({ id }: Opener) => {
    onOpen(entry, id);
  };
  if (first === undefined) {
    return undefined;
  } else if (known) {
    return (
      <span className={openStyles}>
        <Button
          onClick={() => {
            open(first);
          }}
          size="sm"
        >
          {`Open in ${first.name}`}
        </Button>
        {others.length > 0 && (
          <Apps
            apps={others}
            onPick={open}
            trigger={
              <Button label="Other apps" size="sm" variant="outline">
                <CaretDownIcon size={12} />
              </Button>
            }
          />
        )}
      </span>
    );
  } else {
    return (
      <Apps
        apps={apps}
        onPick={open}
        trigger={
          <Button
            afterIcon={<CaretDownIcon size={12} />}
            size="sm"
            variant="outline"
          >
            Open with
          </Button>
        }
      />
    );
  }
};

type AppsProps = {
  apps: readonly Opener[];
  onPick: (app: Opener) => void;
  trigger: React.ReactElement;
};

const Apps = ({ apps, onPick, trigger }: AppsProps) => (
  <Menu trigger={trigger}>
    {apps.map((app) => (
      <Menu.Item
        key={app.id}
        onClick={() => {
          onPick(app);
        }}
      >
        {app.name}
      </Menu.Item>
    ))}
  </Menu>
);

const NO_OPENERS: Openers = { apps: [], known: false };

/** The apps that open the file at `path`: none until the service tells. */
const useOpeners = (service: Props["service"], path: string): Openers => {
  const [openers, setOpeners] = useState(NO_OPENERS);
  useEffect(() => {
    let current = true;
    service.openers(path).then(
      (found) => {
        if (current) {
          setOpeners(found);
        }
      },
      (error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: a double click still opens it; say why
        console.error(`cannot tell what opens ${path}`, error);
      },
    );
    return () => {
      current = false;
    };
  }, [path, service]);
  return openers;
};

// A long name puts what follows it on the next line.
const openStyles = hstack({ flexWrap: "wrap", gap: 1.5, minInlineSize: 0 });
