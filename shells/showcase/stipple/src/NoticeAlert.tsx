import type { Notification } from "@domicile-desktop/sdk/notification";
import { NoticeBody } from "@domicile-desktop/showcase-kit/NoticeBody";
import type { ComponentProps } from "react";

import { AlertBox } from "./AlertBox";
import { Sprite } from "./Sprite";
import { BELL } from "./sprites";

/** A notification in a dialog's border. */
export const NoticeAlert = ({
  done,
  notice,
}: ComponentProps<typeof NoticeBody>) => (
  <AlertBox picture={<Picture notice={notice} />}>
    <NoticeBody done={done} notice={notice} />
    {notice.appName === "" ? undefined : <small>{notice.appName}</small>}
  </AlertBox>
);

const Picture = ({ notice: { icon } }: { notice: Notification }) =>
  icon === undefined ? (
    <Sprite rows={BELL} scale={4} />
  ) : (
    <img alt="" className="alert-icon" src={icon} />
  );
