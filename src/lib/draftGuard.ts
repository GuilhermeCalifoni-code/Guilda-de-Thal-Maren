let current: (() => boolean) | undefined;
export function registerDraftGuard(guard: () => boolean) {
  current = guard;
  return () => {
    if (current === guard) current = undefined;
  };
}
export function canLeaveDraft() {
  return current?.() ?? true;
}
