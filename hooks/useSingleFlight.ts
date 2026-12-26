import { useCallback, useRef, useState } from "react";

/**
 * Runs one async action at a time. The lock is a ref, so a second tap that
 * lands before the re-render (e.g. a double tap on Pay) is dropped.
 */
export const useSingleFlight = () => {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (action: () => Promise<void>): Promise<void> => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, run };
};
