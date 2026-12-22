import type { ExtensionCommand } from "./host";

/** What a command does. An extension's action has no description of its own. */
export const extensionCommandTitle = ({
  description,
  name,
}: Pick<ExtensionCommand, "description" | "name">): string => {
  if (description !== "") {
    return description;
  } else if (name.startsWith("_execute_")) {
    return "Activate the extension";
  } else {
    return name;
  }
};
