// A bar that stands says so: the place is off, or the network is, and it is being tried again.
import { useEffect, useState } from "preact/hooks";

/** So long nothing may move before that is said. */
export const STILL_MS = 20_000;
/** Whether `n` has stood for that long. Undefined: nothing is on its way. */
export function useStill(n: number | undefined): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(false);
    if (n === undefined) return;
    const after = setTimeout(() => setStill(true), STILL_MS);
    return () => clearTimeout(after);
  }, [n]);
  return still && n !== undefined;
}
