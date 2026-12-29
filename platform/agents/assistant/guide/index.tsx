import "./style.css";

import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { mount } from "@domicile-desktop/sdk-react/mount";
import { useWatch } from "@domicile-desktop/sdk-react/use-watch";
import {
  useFocusedWindow,
  useWindows,
} from "@domicile-desktop/sdk-react/windows";
import { useEffect, useState } from "react";

const Desktop = () => (
  <main>
    <Windows />
    <Bar />
  </main>
);

/** Every app's window and every website's, side by side. */
const Windows = () => {
  const { browser } = useDomicile();
  const focused = useFocusedWindow();
  // Menus and tooltips have a parent, and are drawn at their place in it.
  const apps = useWindows().filter((window) => window.parent === undefined);
  const sites = useWatch(browser, "change", () => browser.windows) ?? [];
  return (
    <section>
      {apps.map(({ appId, title }) => (
        <article className={appId === focused ? "focused" : ""} key={appId}>
          <header>{title}</header>
          <app app-id={appId} />
        </article>
      ))}
      {sites.map(({ id, title }) => (
        <article key={id}>
          <header>
            {title}
            <button onClick={() => browser.close(id)} type="button">
              Close
            </button>
          </header>
          <webview window={id} />
        </article>
      ))}
    </section>
  );
};

/** The apps to open, and the time. */
const Bar = () => {
  const { apps } = useDomicile();
  const [installed, setInstalled] = useState<{ id: string; name: string }[]>(
    [],
  );
  useEffect(() => {
    // Every call resolves a Result, and none throws.
    void apps.installed().then((found) => {
      setInstalled(found.unwrapOr([]));
    });
  }, [apps]);
  return (
    <nav>
      {installed.slice(0, 8).map(({ id, name }) => (
        <button
          key={id}
          onClick={() => void apps.open(id, "bar")}
          type="button"
        >
          {name}
        </button>
      ))}
      <Clock />
    </nav>
  );
};

const Clock = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const ticking = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => {
      clearInterval(ticking);
    };
  }, []);
  return (
    <time>
      {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
    </time>
  );
};

export const Shell = mount(Desktop);
