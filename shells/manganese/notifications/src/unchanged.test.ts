import { describe, expect, it } from "bun:test";

import { notification } from "./notification.fixture";
import { unchanged } from "./unchanged";

const REPLY = { key: "reply", label: "Reply" };

describe(unchanged, () => {
  it("keeps the object of each notification sent again as it was", () => {
    const first = notification({ actions: [REPLY], id: 1 });

    const next = unchanged(
      [first],
      [
        notification({ actions: [{ ...REPLY }], id: 1 }),
        notification({ id: 2 }),
      ],
    );

    expect(next).toHaveLength(2);
    expect(next[0]).toBe(first);
  });

  it.each([
    ["body", { actions: [REPLY], body: "Changed" }],
    ["action", { actions: [{ ...REPLY, label: "Answer" }] }],
    ["number of actions", { actions: [] }],
  ])("takes one whose %s changed", (_, fields) => {
    const changed = notification(fields);

    const next = unchanged([notification({ actions: [REPLY] })], [changed]);

    expect(next[0]).toBe(changed);
  });
});
