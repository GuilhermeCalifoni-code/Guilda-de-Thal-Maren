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
export const COLS: number;
export const ROWS: number;
export function samePoint(a: Point, b: Point): boolean;
export function stepPoint(p: Point, step: [number, number]): Point;
export function pathMeters(path: Point[]): number;
export function parseSpeed(text: string | null | undefined): number | null;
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
