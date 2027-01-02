import { CodeBlock } from "../code/CodeBlock";
import { Chapter } from "./Chapter";

const TRY = "nix run github:cprussin/domicile/release#manganese";

/** The one command that runs the desktop in a window. */
export const Try = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="try"
    lede={
      <>
        Manganese in a window on the desktop you have now. Nothing to install
        but <a href="https://nixos.org/download">Nix</a>.
      </>
    }
    title="Try it tonight."
  >
    <CodeBlock code={TRY} copy language="bash" />
    <p>
      <a href="/docs/install">Every way to install</a>
    </p>
  </Chapter>
);
