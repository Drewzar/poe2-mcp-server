/**
 * CLI argument helpers.
 */

/**
 * Read a named CLI argument value from process.argv (e.g., `--league "Name"`).
 * @param flag - CLI flag name (e.g., '--league')
 * @returns The argument value, or undefined if not provided
 */
export function readCliArg(flag: string): string | undefined {
  const args = process.argv.slice(2);
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
}
