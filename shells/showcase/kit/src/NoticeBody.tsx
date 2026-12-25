import type { Notification } from "@domicile-desktop/sdk/notification";
import {
  DEFAULT_NOTIFICATION_ACTION,
  INLINE_REPLY_NOTIFICATION_ACTION,
} from "@domicile-desktop/sdk/notification";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";

type Props = {
  notice: Notification;
  /** Its `[data-quiet]` button, and what it does. */
  done: { label: string; run: () => void };
};

/** A notification's words, its reply field and its buttons. */
export const NoticeBody = ({ done, notice }: Props) => {
  const { notifications } = useDomicile();
  const { actions, body, clickable, id, summary } = notice;
  return (
    <>
      <h2>{summary}</h2>
      {body === "" ? undefined : <p>{body}</p>}
      {actions
        .filter(({ key }) => key === INLINE_REPLY_NOTIFICATION_ACTION)
        .map(({ key, label }) => (
          <form
            key={key}
            onSubmit={(event) => {
              event.preventDefault();
              const reply = new FormData(event.currentTarget).get("reply");
              if (typeof reply === "string" && reply !== "") {
                notifications.reply(id, reply);
              }
            }}
          >
            <input aria-label={label} name="reply" placeholder={label} />
          </form>
        ))}
      <footer>
        <button data-quiet="" onClick={done.run} type="button">
          {done.label}
        </button>
        {clickable ? (
          <button
            onClick={() => {
              notifications.invoke(id, DEFAULT_NOTIFICATION_ACTION);
            }}
            type="button"
          >
            Show
          </button>
        ) : undefined}
        {actions
          .filter(
            ({ key }) =>
              key !== INLINE_REPLY_NOTIFICATION_ACTION &&
              key !== DEFAULT_NOTIFICATION_ACTION,
          )
          .map(({ key, label }) => (
            <button
              key={key}
              onClick={() => {
                notifications.invoke(id, key);
              }}
              type="button"
            >
              {label}
            </button>
          ))}
      </footer>
    </>
  );
};
