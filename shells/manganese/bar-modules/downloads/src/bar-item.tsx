import { useBar } from "@domicile-desktop/manganese-bar/bar-context";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useWatch } from "@domicile-desktop/sdk-react/use-watch";
import { DownloadsItem, OpenResult } from "./DownloadsItem";

/**
 * The desk's downloads, from every browser and app window: shown while there
 * are any, with how far the ones in progress have come. The engine lists them.
 * Its panel opens by itself, on the screen with the keyboard, as one starts.
 */
export const Downloads = () => {
  const domicile = useDomicile();
  const { popsUp } = useBar();
  const downloads = useWatch(
    domicile.downloads,
    "change",
    () => domicile.downloads.list,
  );
  return (
    <DownloadsItem
      downloads={downloads}
      onCancel={domicile.downloads.cancel}
      onClear={domicile.downloads.clear}
      onOpen={async (path) =>
        (await domicile.apps.openFile(path)).match({
          Err: (error) => {
            if (error.kind === SystemErrorKind.NotFound) {
              return OpenResult.NoApp;
            } else {
              throw new Error(`Cannot open ${path}`, { cause: error });
            }
          },
          Ok: () => OpenResult.Opened,
        })
      }
      onRemove={domicile.downloads.remove}
      onRetry={domicile.downloads.retry}
      onShowInFolder={(path) => {
        domicile.apps
          .showInFolder(path)
          .then((shown) => {
            shown.match({
              Err: (error) => {
                throw new Error(error.message);
              },
              Ok: () => undefined,
            });
          })
          .catch((error: unknown) => {
            // biome-ignore lint/suspicious/noConsole: surfacing a failed launch
            console.error(`Could not show ${path} in its folder`, error);
          });
      }}
      popsUp={popsUp}
    />
  );
};
