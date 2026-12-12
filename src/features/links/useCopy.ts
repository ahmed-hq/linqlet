import { useEffect, useRef, useState } from 'react';

const COPIED_MS = 2000;

/** Copies text; `copied` reads true for a moment after it works. Resolves false when it doesn't. */
export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(text: string, key = text): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopied(null);
      return false;
    }
    clearTimeout(timer.current);
    setCopied(key);
    timer.current = setTimeout(() => setCopied(null), COPIED_MS);
    return true;
  }

  return { copied: copied !== null, copiedKey: copied, copy };
}
