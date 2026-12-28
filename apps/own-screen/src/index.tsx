// The page the engine serves as `chrome://domicile-own-screen/`. Its colors are
// always the dark ones: the screen's backdrop is charcoal in both themes.

import "./zod-without-eval";

import { engine } from "./engine";
import { mountPage } from "./mount-page";
import { startPage } from "./start-page";

startPage(() => {
  mountPage(document.body, engine.question);
});
