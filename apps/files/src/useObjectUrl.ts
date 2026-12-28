import { useEffect, useState } from "react";

/** A URL for `file`, made once it is on the page and gone with it. */
export const useObjectUrl = (file: Blob): string | undefined => {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => {
      URL.revokeObjectURL(made);
    };
  }, [file]);
  return url;
};
