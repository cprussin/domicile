import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";

import { useEffect, useRef } from "react";

import { css } from "../styled-system/css";
import type { Question } from "./question";
import { ClashAnswer, QuestionKind } from "./question";
import { subjectOf } from "./words";

/** How long after an answer a press can still be meant for that question. */
const SETTLES_AFTER_MS = 500;

/**
 * Asks `question`, and the next in its place. Closing it is the answer that
 * changes nothing.
 */
export const QuestionDialog = ({ question }: { question: Question }) => {
  const settling = useRef(false);
  const once =
    <Answer,>(answer: (answer: Answer) => void) =>
    (given: Answer) => {
      // The second press of two would answer a question the user has not read.
      if (!settling.current) {
        settling.current = true;
        setTimeout(() => {
          settling.current = false;
        }, SETTLES_AFTER_MS);
        answer(given);
      }
    };
  useEffect(() => {
    document.addEventListener("keydown", ignoreHeldEnter, true);
    return () => {
      document.removeEventListener("keydown", ignoreHeldEnter, true);
    };
  }, []);
  switch (question.kind) {
    case QuestionKind.Clash: {
      return <ClashDialog {...question} answer={once(question.answer)} />;
    }
    case QuestionKind.Delete: {
      return <DeleteDialog {...question} answer={once(question.answer)} />;
    }
  }
};

/** Keeps Enter held down from pressing a button again and again. */
const ignoreHeldEnter = (event: KeyboardEvent) => {
  if (event.key === "Enter" && event.repeat) {
    event.preventDefault();
  }
};

type Asking<Kind extends QuestionKind> = Extract<Question, { kind: Kind }>;

const ClashDialog = ({ answer, folder, names }: Asking<QuestionKind.Clash>) => (
  <ModalDialog
    footer={
      <>
        <Button
          onClick={() => {
            answer(ClashAnswer.Skip);
          }}
          variant="ghost"
        >
          Skip
        </Button>
        <Button
          onClick={() => {
            answer(ClashAnswer.Replace);
          }}
          variant="outline"
        >
          Replace
        </Button>
        <Button
          onClick={() => {
            answer(ClashAnswer.KeepBoth);
          }}
        >
          Keep both
        </Button>
      </>
    }
    onOpenChange={(open) => {
      if (!open) {
        answer(ClashAnswer.Skip);
      }
    }}
    open
    title={
      names.length === 1
        ? `${folder} already has ${subjectOf(names)}`
        : `${folder} already has files with ${names.length} of these names`
    }
  >
    <p className={wordsStyles}>
      Replace puts what is there in the trash. Keep both adds a number to the
      new name.
    </p>
  </ModalDialog>
);

const DeleteDialog = ({
  answer,
  names,
  noTrash,
}: Asking<QuestionKind.Delete>) => (
  <ModalDialog
    footer={
      <>
        <Button
          onClick={() => {
            answer(false);
          }}
          variant="ghost"
        >
          Cancel
        </Button>
        <Button
          onClick={() => {
            answer(true);
          }}
          variant="danger"
        >
          Delete forever
        </Button>
      </>
    }
    onOpenChange={(open) => {
      if (!open) {
        answer(false);
      }
    }}
    open
    title={`Delete ${subjectOf(names)} forever?`}
  >
    <p className={wordsStyles}>
      {noTrash && "The drive has no trash. "}You can't undo this.
    </p>
  </ModalDialog>
);

const wordsStyles = css({ color: "muted", fontSize: "sm", margin: 0 });
