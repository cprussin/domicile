import { eachOf } from "@domicile-desktop/sdk/streams";

/** Calls `onLine` with each line of UTF-8 `bytes` carries, until it closes. */
export const linesOf = async (
  bytes: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> => {
  const decoder = new TextDecoder();
  const read = { rest: "" };
  await eachOf(bytes, (chunk) => {
    const lines = (read.rest + decoder.decode(chunk, { stream: true })).split(
      "\n",
    );
    read.rest = lines.pop() ?? "";
    for (const line of lines) {
      onLine(line);
    }
  });
  if (read.rest !== "") {
    onLine(read.rest);
  }
};
