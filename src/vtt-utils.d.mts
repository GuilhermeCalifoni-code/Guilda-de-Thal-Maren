export type Point = { x: number; y: number };
export type Roll = {
  id: string;
  name: string;
  sides: number;
  result: number;
  at: string;
  count?: number;
  modifier?: number;
  roll_mode?: string;
  dice?: number[];
};
export const conditionsList: { id: string; label: string }[];
export function distanceMeters(a: Point, b: Point): number;
export function validDiceConfig(config: {
  sides: number;
  count: number;
  modifier: number;
  roll_mode: string;
}): boolean;
export function formatRoll(r: Roll): string;
export function pollDelay(
  pace: { open: boolean; failed: boolean; changedAt: number },
  now: number,
): number;
