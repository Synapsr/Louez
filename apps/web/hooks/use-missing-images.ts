import { useCallback, useState } from "react";

const NONE: ReadonlySet<string> = new Set();

/**
 * Photos a record still names but that no longer load, usually because the
 * file left the storage. Screens that count or list photos leave them out, so
 * the dashboard and the store agree on what customers really see.
 */
export const useMissingImages = () => {
  const [missingImages, setMissingImages] = useState(NONE);

  const markMissing = useCallback((src: string) => {
    setMissingImages((current) => (current.has(src) ? current : new Set(current).add(src)));
  }, []);

  return { missingImages, markMissing };
};
