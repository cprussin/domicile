// The shell's own code: uses what its policy grants, and what it doesn't, then
// hands the dependency all it asks for.

import changing from "changing";
import { state, turnOn } from "changing/named.js";
import plugin from "changing/plugin.js";
import { check } from "checking";
import "./first.js";
import { probes } from "evil";
import { load } from "granted";
import { later } from "lazy";
import { metadata, oldClass } from "library";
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

/** The width of the image an effect samples, as its register loads it. */
const registered = async (desktop, image) => {
  const effect = { images: { image }, sksl: "…" };
  const result = await desktop.effects.register("sampling", effect);
  return result.unwrapOrElse((why) => {
    throw new Error(why);
  }).arguments;
};

const Page = () => (
  <iframe className="ours" src="https://granted.test/page" title="ours" />
);

export const Shell = async (root, desktop) => {
  const own = {
    "a call on the desktop": await tried(() => desktop.files.read("/a")),
    "a check for what isn't granted": await tried(() => {
      check();
      return check();
    }),
    "a class made the old way": await tried(oldClass),
    "a decorator's metadata": await tried(metadata),
    "a dependency's change to its own exports": await tried(() => {
      changing.step();
      changing.extend(plugin);
      changing.enable("named");
      turnOn();
      return [
        changing.count,
        plugin.installed,
        changing.added(),
        state,
        ...changing.names,
      ].join(" ");
    }),
    "a dependency's parts loaded later": await tried(later),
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
    "a granted address": await tried(async () =>
      (await fetch("https://granted.test/a")).text(),
    ),
    "a granted dependency's address": await tried(load),
    "a granted program": await tried(() => desktop.processes.run(["pactl"])),
    "a program not granted": await tried(() => desktop.processes.run(["sh"])),
    "a shader effect's image": await tried(async () => {
      const canvas = new OffscreenCanvas(3, 1);
      canvas.getContext("2d").fillRect(0, 0, 3, 1);
      const image = URL.createObjectURL(await canvas.convertToBlob());
      return registered(desktop, image);
    }),
    "a shader effect's image, not granted": await tried(() =>
      registered(desktop, "https://evil.test/"),
    ),
    "a value of the desktop": await tried(() => desktop.clipboard.entries),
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
  const handed = {
    fetch,
    register: desktop.effects.register,
    run: desktop.processes.run,
  };
  const evil = {};
  for (const [name, probe] of Object.entries(probes)) {
    evil[name] = await tried(() => probe({ desktop, handed }));
  }
  return { evil, own };
};
