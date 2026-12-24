#!/usr/bin/env node
// Asks the user one message box and prints the answer as JSON: how
// `askMessageBoxSync` blocks the host until the user answers. It is a second
// connection of the app's to the engine, as the host's own waits meanwhile.
// It reads the box from stdin: desktop.ts's `messageBoxInput`.

// First: before any module makes a schema.
import "./zod-without-eval.ts";

import { text } from "node:stream/consumers";

import type { MessageBoxAsk } from "./desktop.ts";
import { createMessageBoxes } from "./electron/message-boxes.ts";
import { connectEngine } from "./engine.ts";

const ask = async () => {
  const { app, hello, host, options, socket } = JSON.parse(
    await text(process.stdin),
  ) as MessageBoxAsk;
  // The host's end leaves nobody to answer, and the box would stay up.
  const endWithHost = () => {
    if (process.ppid !== host) {
      process.exit(1);
    }
  };
  endWithHost();
  setInterval(endWithHost, 500);
  const engine = (await connectEngine(socket, hello)).match({
    Err: (why) => {
      throw new Error(why);
    },
    Ok: (value) => value,
  });
  const lost = new Promise<never>((_resolve, reject) => {
    for (const event of ["lost", "refused"] as const) {
      engine.events.on(event, (why) => {
        reject(new Error(`the engine ${event} the message box: ${why}`));
      });
    }
    engine.events.on("window", (event) => {
      if (event.type === "window_refused") {
        reject(new Error(`the engine refused the message box: ${event.why}`));
      }
    });
  });
  const boxes = createMessageBoxes(engine.send);
  engine.events.on("window", (event) => {
    if (event.type === "message_box_answered") {
      boxes.hear(event);
    } else if (event.type === "close_asked") {
      boxes.closeAsked(event.window);
    }
  });
  return await Promise.race([boxes.askAlone(1, app, options), lost]);
};

// Not awaited at the top level, which the sandbox's compartments can't run.
ask().then(
  (answer) => {
    // The socket would keep this process up, and the box's window with it.
    process.stdout.write(JSON.stringify(answer), () => process.exit(0));
  },
  (error: unknown) => {
    // biome-ignore lint/suspicious/noConsole: the process's last words, as Node's own for an uncaught error
    console.error(error);
    process.exit(1);
  },
);
