// The shell guard-shell-stays.sh drives. It tries to leave domicile://shell each
// way a page can, to `?site=`, then to reach each of `?ports=` ahead of a load,
// then shows both in a <webview>:
//
//   GUARD tried location form link connections
//
// Domicile calls `HostShell` once the module loads.

/** How long each try gets, since a canceled navigation reports nothing. */
const TRY_MS = 1000;

export const HostShell = async (root) => {
  const asked = new URLSearchParams(location.search);
  const site = asked.get("site");
  const ports = asked.get("ports");
  if (site === null || ports === null) {
    throw new Error("guard-shell-stays: ?site= and ?ports= are required");
  } else {
    const at = Object.fromEntries(
      ports.split(",").map((named) => named.split("=")),
    );
    // One at a time: a navigation ends the one before it.
    for (const leave of [
      () => byLocation(`${site}/by-location`),
      () => byForm(root, `${site}/by-form`),
      () => byLink(root, `${site}/by-link`),
      // https, whose handshake needs a connection before any request.
      () => byLocation(at.location),
      () => byForm(root, at.form),
      () => byLink(root, at.link),
      () => byPreconnect(root, at.preconnect),
      () => byWebRtc(`stun:${new URL(at.webrtc).host}`),
    ]) {
      leave();
      await new Promise((resolve) => setTimeout(resolve, TRY_MS));
    }
    console.log("GUARD tried location form link connections");
    showSite(root, at.webview);
    showSite(root, `${site}/in-a-webview`);
  }
};

const byLocation = (address) => {
  location.href = address;
};

const byForm = (root, address) => {
  const form = document.createElement("form");
  form.action = address;
  form.method = "post";
  root.append(form);
  form.submit();
};

const byLink = (root, address) => {
  const link = document.createElement("a");
  link.href = address;
  root.append(link);
  link.click();
};

const byPreconnect = (root, address) => {
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = address;
  root.append(link);
};

const byWebRtc = (server) => {
  const peer = new RTCPeerConnection({ iceServers: [{ urls: server }] });
  peer.createDataChannel("guard");
  // Gathers the addresses it can be reached at, which asks the server.
  peer.setLocalDescription().catch((error) => {
    console.log(`GUARD WebRTC refused: ${error}`);
  });
};

const showSite = (root, address) => {
  const view = document.createElement("webview");
  // Set `src` after attaching: it requests the guest, which needs a frame.
  root.append(view);
  view.setAttribute("src", address);
};
