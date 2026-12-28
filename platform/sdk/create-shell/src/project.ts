// The project a new shell starts as. docs/SHELL-PACKAGING.md explains it.

/** Each file of the project named `name`, by its path there, with its text. */
export const projectFiles = (
  name: string,
  react: boolean,
): Readonly<Record<string, string>> => {
  const entry = react ? "src/index.tsx" : "src/index.ts";
  return {
    ".gitignore": "dist\nnode_modules\n",
    [entry]: react ? REACT_SHELL : PLAIN_SHELL,
    "package.json": react ? reactManifest(name) : plainManifest(name),
    "src/options.ts": OPTIONS,
    "src/style.css": STYLE,
    "tsconfig.json": TSCONFIG,
    "vite.config.ts": viteConfig(entry),
  };
};

const reactManifest = (name: string): string => `{
  "name": "${name}",
  "version": "1.0.0",
  "type": "module",
  "domicile": { "shell": "dist/shell.js" },
  "files": ["dist"],
  "scripts": { "build": "vite build", "check": "tsc" },
  "devDependencies": {
    "@domicile-desktop/sdk": "latest",
    "@domicile-desktop/sdk-react": "latest",
    "@domicile-desktop/sdk-vite": "latest",
    "@types/node": "^24",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "react": "^19",
    "react-dom": "^19",
    "typescript": "^7",
    "vite": "^8.2.2"
  }
}
`;

const plainManifest = (name: string): string => `{
  "name": "${name}",
  "version": "1.0.0",
  "type": "module",
  "domicile": { "shell": "dist/shell.js" },
  "files": ["dist"],
  "scripts": { "build": "vite build", "check": "tsc" },
  "devDependencies": {
    "@domicile-desktop/sdk": "latest",
    "@domicile-desktop/sdk-vite": "latest",
    "@types/node": "^24",
    "typescript": "^7",
    "vite": "^8.2.2"
  }
}
`;

const viteConfig = (
  entry: string,
): string => `import { shellBuild } from "@domicile-desktop/sdk-vite";
import { defineConfig } from "vite";
import { options } from "./src/options.ts";

const shell = shellBuild({
  entry: "${entry}",
  options,
});

export default defineConfig({
  base: "./",
  build: { ...shell.build, outDir: "dist" },
  plugins: shell.plugins,
});
`;

const REACT_SHELL = `/// <reference types="@domicile-desktop/sdk-react/elements" />
/// <reference types="vite/client" />
import "./style.css";

import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { mount } from "@domicile-desktop/sdk-react/mount";
import { useShellOptions } from "@domicile-desktop/sdk-react/use-shell-options";
import { useWindows } from "@domicile-desktop/sdk-react/windows";
import { options } from "./options";

export { options } from "./options";

/** Every window side by side. */
const Desktop = () => (
  <main style={{ gap: useShellOptions(useDomicile(), options).gaps }}>
    {useWindows()
      .filter((window) => window.parent === undefined)
      .map((window) => (
        <app app-id={window.appId} key={window.appId} />
      ))}
  </main>
);

export const Shell = mount(Desktop);
`;

const PLAIN_SHELL = `/// <reference types="vite/client" />
import "./style.css";

import { watchShellOptions } from "@domicile-desktop/sdk/options";
import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import { options } from "./options";

export { options } from "./options";

/** Every window side by side. */
export const Shell: ShellModule = (root, domicile) => {
  const main = document.createElement("main");
  root.append(main);
  const shown = new Map<string, HTMLElement>();
  const show = () => {
    const windows = domicile.windows.list.filter(
      (window) => window.parent === undefined,
    );
    for (const [appId, app] of shown) {
      if (!windows.some((window) => window.appId === appId)) {
        app.remove();
        shown.delete(appId);
      }
    }
    // A window keeps its element: a new one would drop a drag in it.
    for (const { appId } of windows) {
      if (!shown.has(appId)) {
        const app = document.createElement("app");
        app.setAttribute("app-id", appId);
        main.append(app);
        shown.set(appId, app);
      }
    }
  };
  show();
  domicile.windows.on("change", show);
  watchShellOptions(domicile, options, ({ gaps }) => {
    main.style.gap = \`\${gaps}px\`;
  });
};
`;

const OPTIONS = `import { defineOptions, option } from "@domicile-desktop/sdk/options";

/** What the user can change in Settings. */
export const options = defineOptions({
  gaps: option.number("Gap between windows", 8, { max: 64, min: 0 }),
});
`;

const STYLE = `main {
  display: flex;
  height: 100vh;
  padding: 8px;
  box-sizing: border-box;
}

app {
  flex: 1;
  border-radius: 8px;
}
`;

const TSCONFIG = `{
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "jsx": "react-jsx",
    "lib": ["esnext", "dom", "dom.iterable"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "noEmit": true,
    "strict": true,
    "target": "esnext",
    "types": ["node"]
  },
  "include": ["src", "vite.config.ts"]
}
`;
