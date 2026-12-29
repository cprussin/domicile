// The card over a shell the user is trying, which the engine serves as
// `chrome://domicile-own-screen/trial.html`. Dark in both themes, as the
// question's page is.

import "./zod-without-eval";

import { engine } from "./engine";
import { mountTrial } from "./mount-trial";
import { startPage } from "./start-page";

startPage(() => {
  mountTrial(document.body, engine.trial);
});
