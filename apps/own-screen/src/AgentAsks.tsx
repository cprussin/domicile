import {
  CheckboxRow,
  ChoiceList,
  RadioRow,
} from "@domicile-desktop/sdk-component-library/ChoiceRow";
import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { GlobeIcon } from "@phosphor-icons/react/dist/ssr/Globe";
import { MonitorIcon } from "@phosphor-icons/react/dist/ssr/Monitor";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { Answers } from "./Answers";
import type { AgentWindow, AppAnswer, AppRequest, OfKind } from "./app-request";
import { Reveal } from "./Reveal";
import { Sheet } from "./Sheet";

type Props = {
  answered: boolean;
  /** The names of the applications the windows belong to, by id. */
  apps: AppRequest["apps"];
  body: OfKind<"agent">["body"];
  onAnswer: (answer: AppAnswer) => void;
};

type Reach = "desk" | "windows";

/**
 * Asks what an agent may use: everything, which it starts on, or only the
 * windows the user picks. Asked to change what an agent has, it starts on that.
 */
export const AgentAsks = ({ answered, apps, body, onAnswer }: Props) => {
  const { agent, current, remembered, windows } = body;
  const [reach, setReach] = useState<Reach>(current?.type ?? "desk");
  const [checked, setChecked] = useState<readonly string[]>(() =>
    current?.type === "windows" ? current.windows.map(({ id }) => id) : [],
  );
  const warning = useId();
  const picked = windows.filter(({ id }) => checked.includes(id));
  return (
    <Sheet
      actions={
        <Answers
          answered={answered}
          no={current === undefined ? "Don't allow" : "Keep it as it is"}
          onNo={() => {
            onAnswer({ kind: "canceled" });
          }}
          onYes={
            reach === "windows" && picked.length === 0
              ? undefined
              : () => {
                  onAnswer(
                    reach === "desk"
                      ? {
                          kind: "agent",
                          reach: { type: "desk" },
                          remember: remembered,
                        }
                      : {
                          kind: "agent",
                          reach: { type: "windows", windows: picked },
                          remember: false,
                        },
                  );
                }
          }
          yes={yesTo(reach, picked.length)}
        />
      }
      note="You can stop it any time in Settings, under Agents."
      width="wide"
    >
      <h1 className={headingStyles}>
        {current === undefined
          ? `Let ${agent} use your desktop?`
          : `Change what ${agent} can use?`}
      </h1>
      <p className={meansStyles}>
        {agent} is an AI agent running on this computer.
      </p>
      <div className={choicesStyles}>
        <ChoiceList<Reach>
          aria-label="What it can use"
          onValueChange={setReach}
          value={reach}
        >
          <RadioRow
            aria-describedby={warning}
            detail="It could do anything you can."
            icon={<MonitorIcon aria-hidden />}
            name="Everything"
            value="desk"
          />
          <Reveal shown={reach === "desk"}>
            <div className={warningStyles} id={warning} role="note">
              <strong className={warningTitleStyles}>
                This hands {agent} your computer
              </strong>
              It could run programs, read and change your files, and act as you
              on sites you're signed in to.
            </div>
          </Reveal>
          <RadioRow
            detail="It sees and uses these and nothing else."
            icon={<AppWindowIcon aria-hidden />}
            name="Only windows you pick"
            value="windows"
          />
          <Reveal shown={reach === "windows"}>
            <div
              aria-label="Windows it can use"
              className={windowsStyles}
              role="group"
            >
              {windows.map((each) => (
                <CheckboxRow
                  checked={checked.includes(each.id)}
                  detail={kindOf(apps, each)}
                  icon={
                    each.kind === "browser" ? (
                      <GlobeIcon aria-hidden />
                    ) : (
                      <AppWindowIcon aria-hidden />
                    )
                  }
                  key={each.id}
                  name={each.title === "" ? "Untitled window" : each.title}
                  onCheckedChange={(on) => {
                    setChecked((ids) =>
                      on
                        ? [...ids, each.id]
                        : ids.filter((id) => id !== each.id),
                    );
                  }}
                />
              ))}
              <p className={noteStyles}>
                {windows.length === 0
                  ? "No windows are open."
                  : "It never sees private windows."}
              </p>
            </div>
          </Reveal>
        </ChoiceList>
      </div>
    </Sheet>
  );
};

const yesTo = (reach: Reach, picked: number): string => {
  if (reach === "desk") {
    return "Allow everything";
  } else if (picked === 0) {
    return "Allow";
  } else {
    return picked === 1
      ? "Allow 1 window"
      : `Allow ${picked.toString()} windows`;
  }
};

/** What a window is, under its title: a browser, or its application. */
const kindOf = (apps: AppRequest["apps"], { app, kind }: AgentWindow) => {
  if (kind === "browser") {
    return "Browser";
  } else {
    return app === undefined ? undefined : apps.get(app);
  }
};

const headingStyles = css({
  fontSize: "2xl",
  fontWeight: "bold",
  lineClamp: 3,
  overflowWrap: "anywhere",
});

const meansStyles = css({
  fontSize: "md",
  marginBlockStart: 2,
  overflowWrap: "anywhere",
});

const choicesStyles = css({ marginBlockStart: 4.5 });

const warningStyles = css({
  border: "1px solid {colors.warning}",
  borderRadius: "lg",
  fontSize: "sm",
  marginBlock: 1,
  overflowWrap: "anywhere",
  padding: 3.5,
});

const warningTitleStyles = css({
  color: "warning",
  display: "block",
  fontWeight: "semibold",
});

// Under "Only windows you pick", in line with its text.
const windowsStyles = css({
  display: "grid",
  gap: 1,
  paddingBlock: 1,
  paddingInlineStart: 8,
});

const noteStyles = css({
  color: "muted",
  fontSize: "xs",
  paddingInline: 2.5,
});
