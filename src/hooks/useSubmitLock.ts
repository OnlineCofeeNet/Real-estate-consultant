import { useCallback, useRef, useState } from 'react';

/**
 * Re-entrancy lock hook for sensitive buttons (order/contract submit, payment, POS, delete, send).
 * Uses a synchronous ref guard so rapid multi-clicks within the same render frame are blocked immediately,
 * paired with reactive state so buttons visually disable and show loading indicators.
 */
export function useSubmitLock() {
  const activeKeysRef = useRef<Set<string>>(new Set());
  const [lockedKeys, setLockedKeys] = useState<Record<string, boolean>>({});

  const isLocked = useCallback(
    (key = 'default'): boolean => Boolean(lockedKeys[key]),
    [lockedKeys]
  );

  const runWithLock = useCallback(
    async <T>(keyOrFn: string | (() => Promise<T>), maybeFn?: () => Promise<T>): Promise<T | undefined> => {
      const key = typeof keyOrFn === 'string' ? keyOrFn : 'default';
      const fn = typeof keyOrFn === 'function' ? keyOrFn : maybeFn;
      if (!fn) return undefined;

      // Synchronous check prevents 2nd/3rd/5th click before React state re-renders
      if (activeKeysRef.current.has(key)) {
        return undefined;
      }

      activeKeysRef.current.add(key);
      setLockedKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

      try {
        return await fn();
      } finally {
        activeKeysRef.current.delete(key);
        setLockedKeys((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    []
  );

  const anyLocked = Object.keys(lockedKeys).length > 0;

  return { isLocked, runWithLock, anyLocked };
}
