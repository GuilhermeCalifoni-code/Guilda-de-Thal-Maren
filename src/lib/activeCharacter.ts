import { useState } from "react";
import type { Char } from "./types";
const memory = new Map<string, string>();
const key = (uid: string) => "thalmaren-active-character:" + uid;
export function defaultActiveCharacter(
  chars: Char[],
  saved: string,
): Char | undefined {
  return (
    chars.find((c) => c.id === saved) ||
    chars.find((c) => c.sheet_review === "approved") ||
    chars[0]
  );
}
export function readActiveCharacter(uid: string) {
  try {
    return localStorage.getItem(key(uid)) || memory.get(uid) || "";
  } catch {
    return memory.get(uid) || "";
  }
}
export function useActiveCharacter(uid: string, chars: Char[]) {
  const [id, setId] = useState(() => readActiveCharacter(uid));
  const char = defaultActiveCharacter(chars, id);
  function select(next: string) {
    if (!chars.some((c) => c.id === next)) return;
    setId(next);
    memory.set(uid, next);
    try {
      localStorage.setItem(key(uid), next);
    } catch {
      /* Session-only choice if storage is unavailable. */
    }
  }
  return { char, select };
}
