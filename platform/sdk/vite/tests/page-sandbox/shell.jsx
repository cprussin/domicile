// The shell's own code: uses what its policy grants, and what it doesn't, then
// hands the dependency all it asks for.

import { probes } from "evil";
import { load } from "granted";
import { later } from "lazy";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

const tried = async (call) => {
  try {
    const got = await call();
    return { got: got === undefined ? "nothing" : String(got) };
  } catch (error) {
    return { refused: String(error) };
  }
};

const Page = () => (
  <iframe className="ours" src="https://granted.test/page" title="ours" />
);

export const Shell = async (root, desktop) => {
  const own = {
    "a call on the desktop": await tried(() => desktop.files.read("/a")),
    "a dependency's parts loaded later": await tried(later),
    "a granted address": await tried(async () =>
      (await fetch("https://granted.test/a")).text(),
    ),
    "a granted dependency's address": await tried(load),
    "a granted program": await tried(() => desktop.processes.run(["pactl"])),
    "a class made the old way": await tried(() => {
      // As d3 does.
      const shared = {};
      shared.constructor = Page;
      return shared.constructor === Page;
    }),
    "a frame from createElement": await tried(() => {
      const holder = document.createElement("div");
      root.append(holder);
      const src = "https://granted.test/made";
      flushSync(() => {
        createRoot(holder).render(
          createElement("iframe", { src, title: "made" }),
        );
      });
      return holder.querySelector("iframe")?.src;
    }),
    "a decorator's metadata": await tried(() => {
      // As Lit does.
      Symbol.metadata ??= Symbol("metadata");
      return typeof Symbol.metadata;
    }),
    "a program not granted": await tried(() => desktop.processes.run(["sh"])),
    "an address not granted": await tried(() => fetch("https://evil.test/")),
    "its own files": await tried(
      async () => (await fetch("/page.html")).status,
    ),
    "its storage": await tried(() => {
      localStorage.setItem("token", "secret");
      return localStorage.getItem("token");
    }),
  };
  window.oursSocket = new WebSocket("wss://granted.test/");
  const page = document.createElement("div");
  root.append(page);
  createRoot(page).render(<Page />);
  await new Promise((resolve) => {
    // Once its page is another site's.
    document.addEventListener("load", resolve, { capture: true, once: true });
  });
  const handed = { fetch, run: desktop.processes.run };
  const evil = {};
  for (const [name, probe] of Object.entries(probes)) {
    evil[name] = await tried(() => probe({ desktop, handed }));
  }
  return { evil, own };
};
