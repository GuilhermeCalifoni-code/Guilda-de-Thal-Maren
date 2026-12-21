export function validRole(role: unknown): boolean;
export function normalizeEmail(value: unknown): string;
export function passwordProblem(password: string, confirm: string): string;
export function loginError(code?: string): string;
export function createSessionStorage(
  local?: Storage,
  tab?: Storage,
): {
  choose(remember: boolean): void;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
};
