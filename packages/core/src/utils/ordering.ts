import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';

/**
 * Computes a collision-free fractional index between two neighbor keys.
 * Pass null for `before` to insert at the start, or null for `after` to append at the end.
 */
export function computePositionBetween(
  before: string | null | undefined,
  after: string | null | undefined
): string {
  return generateKeyBetween(before ?? null, after ?? null);
}

/**
 * Generates N monotonically increasing fractional keys (useful when seeding default states).
 */
export function generateInitialPositions(count: number): string[] {
  return generateNKeysBetween(null, null, count);
}

/**
 * Sorts items ascending by their fractional `position` string using standard ASCII/codepoint order.
 */
export function comparePositions(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
