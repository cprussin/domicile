import type { Notification } from "@domicile-desktop/sdk/notification";

/**
 * `next`, with each notification that is as it was in `previous` the same
 * object. The compositor sends the full list each time, so without this one
 * arriving would draw every card again.
 */
export const unchanged = (
  previous: readonly Notification[],
  next: readonly Notification[],
): readonly Notification[] => {
  const before = new Map(previous.map((was) => [was.id, was]));
  return next.map((notification) => {
    const was = before.get(notification.id);
    return was !== undefined && same(was, notification) ? was : notification;
  });
};

const same = (
  { actions, ...one }: Notification,
  { actions: otherActions, ...other }: Notification,
): boolean =>
  FIELDS.every((field) => one[field] === other[field]) &&
  actions.length === otherActions.length &&
  actions.every(
    ({ key, label }, index) =>
      key === otherActions[index]?.key && label === otherActions[index].label,
  );

/** Every field but the actions. A field missing here fails to compile. */
const FIELDS = Object.keys({
  appName: true,
  body: true,
  browserWindow: true,
  clickable: true,
  icon: true,
  id: true,
  summary: true,
  time: true,
  timeoutMs: true,
  urgency: true,
} satisfies Record<Exclude<keyof Notification, "actions">, true>) as Exclude<
  keyof Notification,
  "actions"
>[];
