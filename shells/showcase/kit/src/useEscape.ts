import { useEffect, useEffectEvent } from "react";

/** Calls `onEscape` when Escape reaches the shell, while mounted. */
export const useEscape = (onEscape: () => void): void => {
  const escaped = useEffectEvent(onEscape);
  useEffect(() => {
    const pressed = ({ key }: KeyboardEvent) => {
      if (key === "Escape") {
        escaped();
      }
    };
    document.addEventListener("keydown", pressed);
    return () => {
      document.removeEventListener("keydown", pressed);
    };
  }, []);
};
