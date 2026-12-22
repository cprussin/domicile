import type { Result } from "@cprussin/option-result";

import { css } from "../../styled-system/css";
import type { ConfigPageProps } from "../config-editor";
import { Notice } from "../Notice";
import { Page } from "../Page";
import { PageId } from "../pages";
import { ShellOptionGroups } from "../ShellOptionGroups";
import type { OptionGroup } from "../shell-options";
import { groupsOn } from "../shell-options";

type Props = ConfigPageProps & {
  /**
   * The options the shell declares or why they can't be read, or `undefined`
   * if it declares none.
   */
  declared: Result<OptionGroup[], string> | undefined;
  /** Goes back to the page that opened this one. */
  onBack: () => void;
};

/** The shell's options that name no page of their own. */
export const ShellPage = ({ declared, editor, onBack, title }: Props) => (
  <Page onBack={onBack} readOnly={editor.readOnly} title={title}>
    {declared === undefined ? (
      <p className={hintStyles}>This desktop has no options of its own.</p>
    ) : (
      declared.match({
        Err: (why) => (
          <Notice tone="danger">
            Couldn't read this desktop's options: {why}
          </Notice>
        ),
        Ok: (groups) => {
          const own = groupsOn(groups, PageId.Shell);
          return own.length === 0 ? (
            <p className={hintStyles}>
              This desktop's options are on the pages they go with, such as
              Appearance.
            </p>
          ) : (
            <ShellOptionGroups editor={editor} groups={own} />
          );
        },
      })
    )}
  </Page>
);

const hintStyles = css({ color: "muted", fontSize: "sm", margin: 0 });
