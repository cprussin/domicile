import { NoticeBody } from "@domicile-desktop/showcase-kit/NoticeBody";
import type { ComponentProps } from "react";

/** A notification on a trail bulletin. */
export const NoticeCard = ({
  done,
  notice,
}: ComponentProps<typeof NoticeBody>) => (
  <article className="notice">
    <small>{notice.appName === "" ? "Message" : notice.appName}</small>
    <NoticeBody done={done} notice={notice} />
  </article>
);
