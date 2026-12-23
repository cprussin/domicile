import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";

import { css } from "../styled-system/css";
import type { Question } from "./question";
import { ClashAnswer, QuestionKind } from "./question";
import { subjectOf } from "./words";

/** Asks `question`. Closing it is the answer that changes nothing. */
export const QuestionDialog = ({ question }: { question: Question }) => {
  switch (question.kind) {
    case QuestionKind.Clash: {
      return <ClashDialog {...question} />;
    }
    case QuestionKind.Delete: {
      return <DeleteDialog {...question} />;
    }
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
