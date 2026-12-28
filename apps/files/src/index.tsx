// The app module Domicile runs: follows the desktop's theme, and its accent,
// contrast and motion, and mounts the app over the files service it spawns.

import type { AppMain } from "@domicile-desktop/sdk/app";
import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { desktopFolders } from "@domicile-desktop/sdk-component-library/folders";
import { mediaThemeSource } from "@domicile-desktop/sdk-component-library/media-theme-source";
import { followPortalAppearance } from "@domicile-desktop/sdk-component-library/portal-appearance";
import { followPortalTheme } from "@domicile-desktop/sdk-component-library/portal-theme";
import { ThemeProvider } from "@domicile-desktop/sdk-component-library/ThemeProvider";
import { applyTheme } from "@domicile-desktop/sdk-component-library/theme-core";
import { mount } from "@domicile-desktop/sdk-react/mount";

import icon from "../icons/files.svg";
import { token } from "../styled-system/tokens";
import { App } from "./App";
import { clipIn } from "./clip";
import { domicileDesk } from "./desk";
import { drawThumbnail } from "./draw-thumbnail";
import { systemDrives } from "./drives";
import { spawnedFilesService } from "./files-service";
import { marksIn } from "./marks";
import { pinsIn } from "./pins";
import { startAt } from "./start";
import { storeIn } from "./store";
import { thumbnailsFrom } from "./thumbnails";

import "@domicile-desktop/sdk-component-library/fonts/inter.css";
import "./global.css";

export const main: AppMain = async (root, domicile) => {
  const themes = mediaThemeSource();
  // The window draws nothing until this resolves, so it never flashes another
  // look.
  applyTheme(themes.theme ?? "dark");
  document.title = "Files";
  // The launcher's icon, which the shell draws for the window.
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = icon;
  document.head.append(link);
  const service = spawnedFilesService(() =>
    domicile.processes.spawn(["domicile-files"], { stdin: true }),
  );
  const drives = systemDrives(domicile.dbus);
  const folders = desktopFolders(domicile.files);
  const previews = {
    files: domicile.files,
    thumbnails: thumbnailsFrom({
      draw: drawThumbnail,
      files: domicile.files,
      service,
    }),
  };
  const [home, start] = await Promise.all([
    homeOf(domicile.files),
    startAt(domicile.files, location.hash),
    followPortalAppearance(domicile),
    followPortalTheme(domicile, { token }),
  ]);
  mount(() => (
    <ThemeProvider source={themes}>
      <App
        clip={clipIn(localStorage)}
        desk={domicileDesk(domicile)}
        drives={drives}
        folders={folders}
        home={home}
        marks={marksIn(localStorage)}
        pins={pinsIn(localStorage)}
        previews={previews}
        service={service}
        start={start}
        store={storeIn(localStorage)}
      />
    </ThemeProvider>
  ))(root, domicile);
};

/** The user's home, which a relative path starts at. */
const homeOf = async (files: Pick<AppDomicile["files"], "stat">) =>
  (await files.stat(".")).match({
    Err: ({ message }) => {
      throw new Error(`cannot find the home: ${message}`);
    },
    Ok: ({ realPath }) => {
      if (realPath === undefined) {
        throw new Error("the desktop did not say where the home is");
      } else {
        return realPath;
      }
    },
  });
