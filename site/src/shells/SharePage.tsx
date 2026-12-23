import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import { CodeBlock } from "../code/CodeBlock";
import { repoFile } from "../page/repo";
import { ShellsLayout } from "./ShellsLayout";

/** domicile-desktop.com/shells/share: how a shell gets into the gallery. */
export const SharePage = () => (
  <ShellsLayout
    lede="It's free, and it takes one pull request."
    title="Share your shell"
  >
    <ol className={stepsStyles}>
      <Step
        about="Publish from GitHub Actions with provenance, so people can see which code it was built from."
        example={
          <CodeBlock code="npm publish --provenance" copy language="bash" />
        }
        title="Publish it on npm"
      />
      <Step
        about={
          <>
            Say what it's like in one line, what it may ask for and where its
            code is, in{" "}
            <a
              className={linkStyles}
              href={repoFile("shells/gallery/README.md")}
            >
              shells.json
            </a>
            .
          </>
        }
        example={<CodeBlock code={LISTING} language="json" />}
        title="Add it to the gallery"
      />
      <Step
        about="Every shell gets the same three windows, so people compare desktops and not screenshots."
        title="We take the pictures"
      />
      <Step
        about="If we find a shell doing harm, we take it down and tell everyone who uses it why."
        example={
          <dl className={panelStyles}>
            {READING.map(([what, who]) => (
              <div className={rowStyles} key={what}>
                <dt>{what}</dt>
                <dd className={whoStyles}>{who}</dd>
              </div>
            ))}
          </dl>
        }
        title="We check it"
      />
    </ol>
  </ShellsLayout>
);

const LISTING = `{
  "about": "A dock on the left and a calm view.",
  "layouts": ["floating"],
  "name": "Harbor",
  "package": "harbor-shell",
  "permissions": ["apps", "sound"],
  "read": "2.4.0",
  "repository": "https://github.com/harbor-desktop/harbor-shell"
}`;

const READING = [
  ["The first version", "A person reads it"],
  ["An update that asks for more", "A person reads it"],
  ["Any other update", "Listed once checks pass"],
] as const;

type StepProps = { about: ReactNode; example?: ReactNode; title: string };

const Step = ({ about, example, title }: StepProps) => (
  <li className={stepStyles}>
    <div>
      <h2 className={titleStyles}>{title}</h2>
      <p className={aboutStyles}>{about}</p>
    </div>
    {example}
  </li>
);

const stepsStyles = css({ marginBlockStart: 10 });

const stepStyles = css({
  borderBlockStart: "1px solid {colors.border}",
  columnGap: 10,
  display: "grid",
  gridTemplateColumns: { md: "minmax(0, 3fr) minmax(0, 4fr)" },
  paddingBlock: 8,
  rowGap: 4,
});

const titleStyles = css({
  fontFamily: "display",
  fontSize: "2xl",
  fontWeight: "bold",
  letterSpacing: "tight",
});

const aboutStyles = css({
  color: "muted",
  fontSize: "lg",
  marginBlockStart: 2,
});

const linkStyles = css({
  _hover: { textDecoration: "underline" },
  color: "accent",
});

const panelStyles = css({
  alignSelf: "start",
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "xl",
  paddingBlock: 1,
  paddingInline: 4.5,
});

const rowStyles = css({
  "& + &": { borderBlockStart: "1px solid {colors.border}" },
  display: "flex",
  gap: 4,
  justifyContent: "space-between",
  paddingBlock: 3,
});

const whoStyles = css({ color: "accent", textAlign: "end" });
