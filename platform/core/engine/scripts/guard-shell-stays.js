// The shell guard-shell-stays.sh drives. It tries to leave domicile://shell each
// way a page can, to `?site=`, then shows that site in a <webview>:
//
//   GUARD tried location form link
//
// Domicile calls `HostShell` once the module loads.

/** How long each try gets, since a canceled navigation reports nothing. */
const TRY_MS = 1000;

export const HostShell = async (root) => {
  const site = new URLSearchParams(location.search).get("site");
  if (site === null) {
    throw new Error("guard-shell-stays: ?site= is required");
  } else {
    // One at a time: a navigation ends the one before it.
    for (const leave of [byLocation, byForm, byLink]) {
      leave(root, site);
      await new Promise((resolve) => setTimeout(resolve, TRY_MS));
    }
    console.log("GUARD tried location form link");
    showSite(root, site);
  }
};

const byLocation = (_root, site) => {
  location.href = `${site}/by-location`;
};

const byForm = (root, site) => {
  const form = document.createElement("form");
  form.action = `${site}/by-form`;
  form.method = "post";
  root.append(form);
  form.submit();
};

const byLink = (root, site) => {
  const link = document.createElement("a");
  link.href = `${site}/by-link`;
  root.append(link);
  link.click();
};

const showSite = (root, site) => {
  const view = document.createElement("webview");
  // Set `src` after attaching: it requests the guest, which needs a frame.
  root.append(view);
  view.setAttribute("src", `${site}/in-a-webview`);
};
