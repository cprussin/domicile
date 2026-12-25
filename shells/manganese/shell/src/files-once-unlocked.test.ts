import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type {
  Listened,
  SystemError,
  Watch,
} from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { filesOnceUnlocked } from "./files-once-unlocked";

const SKY = new TextEncoder().encode("sky");
const LOCKED = { kind: SystemErrorKind.Locked, message: "locked" };

/** Reads that answer `answers` in turn, on a desktop that locks. */
const answering = (...answers: Result<Uint8Array, SystemError>[]) => {
  const fake = new FakeDesktop();
  const asked: string[] = [];
  const read: Files["read"] = (path) => {
    asked.push(path);
    const answer = answers.shift();
    return answer === undefined
      ? Promise.reject(new Error("read too often"))
      : Promise.resolve(answer);
  };
  const { files, session } = fake.domicile;
  return {
    asked,
    files: filesOnceUnlocked({ files: { ...files, read }, session }),
    lock: (locked: boolean) => {
      fake.set({ session: { locked } });
    },
  };
};

/** Lets every settled promise be heard. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe(filesOnceUnlocked, () => {
  it("reads a file the lock refused again once the desktop unlocks", async () => {
    const { asked, files, lock } = answering(Err(LOCKED), Ok(SKY));

    const read = files.read("/sky.jpg");
    await settle();
    lock(true);
    await settle();
    expect(asked).toStrictEqual(["/sky.jpg"]);
    lock(false);

    expect(await read).toStrictEqual(Ok(SKY));
    expect(asked).toStrictEqual(["/sky.jpg", "/sky.jpg"]);
  });

  it("keeps waiting when the desktop locked again first", async () => {
    const { files, lock } = answering(Err(LOCKED), Err(LOCKED), Ok(SKY));

    const read = files.read("/sky.jpg");
    await settle();
    lock(false);
    await settle();
    lock(true);
    lock(false);

    expect(await read).toStrictEqual(Ok(SKY));
  });

  it("watches a folder the lock refused once the desktop unlocks", async () => {
    const fake = new FakeDesktop();
    const changes = fakeListening<Listened<string>>();
    const { files, session } = fake.domicile;
    const answers = [() => Err<Watch, SystemError>(LOCKED), changes.answer];
    const watch: Files["watch"] = () => {
      const answer = answers.shift();
      return answer === undefined
        ? Promise.reject(new Error("watched too often"))
        : Promise.resolve(answer());
    };

    const watched = filesOnceUnlocked({
      files: { ...files, watch },
      session,
    }).watch("Walls");
    await settle();
    fake.set({ session: { locked: true } });
    fake.set({ session: { locked: false } });

    expect(
      (await watched).match({ Err: () => "refused", Ok: () => "watching" }),
    ).toBe("watching");
  });

  it("answers any other failure right away", async () => {
    const gone: Result<Uint8Array, SystemError> = Err({
      kind: SystemErrorKind.NotFound,
      message: "gone",
    });
    const { files } = answering(gone);

    expect(await files.read("/sky.jpg")).toStrictEqual(gone);
  });
});
