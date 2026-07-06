/**
 * Project-wide constants.
 * Single source of truth for values shared across tools and services.
 *
 * DEFAULT_LEAGUE can be overridden at startup via `--league "League Name"` CLI argument.
 * When not provided, falls back to the hardcoded current challenge league.
 */

import { z } from 'zod';
import { readCliArg } from './cli.js';

/** Hardcoded fallback league. Update each league rotation. */
const FALLBACK_LEAGUE = 'Runes of Aldur';

/** Default league for all tools. Overridable via `--league` CLI argument. */
export const DEFAULT_LEAGUE = readCliArg('--league') ?? FALLBACK_LEAGUE;

/** Shared Zod schema for the league parameter used by all tools. */
export const LeagueSchema = z
  .string()
  .default(DEFAULT_LEAGUE)
  .describe(
    `PoE2 league name. Current default: "${DEFAULT_LEAGUE}". ` +
      `Challenge leagues: "Runes of Aldur", "Dawn of the Hunt", "Fate of the Vaal", "Rise of the Abyssal". ` +
      `Permanent leagues: "Standard", "Hardcore". ` +
      `Hardcore variants: "HC Runes of Aldur", "HC Dawn of the Hunt".`,
  );
