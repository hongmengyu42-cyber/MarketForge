import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');

/**
 * Add each file path (relative to frontend/src/) as it is migrated to semantic tokens in Phase 4.
 * Once listed here, raw `bg-white`, `bg-gray-*`, and `text-gray-*` classes fail CI.
 */
const MIGRATED_TOKEN_FILES: string[] = [];

const INVALID_TAILWIND_V3_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'shadow-xs', regex: /(?<![a-zA-Z0-9_-])shadow-xs(?![a-zA-Z0-9_-])/g },
  { name: 'shadow-2xs', regex: /(?<![a-zA-Z0-9_-])shadow-2xs(?![a-zA-Z0-9_-])/g },
  { name: 'scale-102', regex: /(?<![a-zA-Z0-9_-])scale-102(?![a-zA-Z0-9_-])/g },
  { name: 'border-3', regex: /(?<![a-zA-Z0-9_-])border-3(?![a-zA-Z0-9_-])/g },
  { name: 'backdrop-blur-xs', regex: /(?<![a-zA-Z0-9_-])backdrop-blur-xs(?![a-zA-Z0-9_-])/g },
  { name: 'bg-linear-to-r', regex: /(?<![a-zA-Z0-9_-])bg-linear-to-r(?![a-zA-Z0-9_-])/g },
  { name: 'bg-linear-to-br', regex: /(?<![a-zA-Z0-9_-])bg-linear-to-br(?![a-zA-Z0-9_-])/g },
];

const RAW_COLOR_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'bg-white', regex: /(?<![a-zA-Z0-9_-])bg-white(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
  { name: 'bg-gray-*', regex: /(?<![a-zA-Z0-9_-])bg-gray-\d+(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
  { name: 'text-gray-*', regex: /(?<![a-zA-Z0-9_-])text-gray-\d+(?:\/\d+)?(?![a-zA-Z0-9_-])/g },
];

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'test' || entry.name === 'node_modules') continue;
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Design tokens & Tailwind v3 guard', () => {
  it('contains no invalid Tailwind v3 / v4-only utility classes across frontend/src', () => {
    const files = walkSourceFiles(SRC_DIR);
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(SRC_DIR, file);
      for (const { name, regex } of INVALID_TAILWIND_V3_PATTERNS) {
        regex.lastIndex = 0;
        if (regex.test(content)) {
          violations.push(`${rel}: contains invalid class "${name}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('contains no raw bg-white / bg-gray-* / text-gray-* classes in migrated token files', () => {
    const violations: string[] = [];

    for (const rel of MIGRATED_TOKEN_FILES) {
      const full = path.join(SRC_DIR, rel);
      const content = fs.readFileSync(full, 'utf8');
      for (const { name, regex } of RAW_COLOR_PATTERNS) {
        regex.lastIndex = 0;
        if (regex.test(content)) {
          violations.push(`${rel}: contains raw "${name}" (use semantic tokens instead)`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
