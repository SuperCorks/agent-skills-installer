/**
 * Tests for the colored output of the non-interactive mode
 */

import { describe, it, expect } from 'vitest';
import { createProgressPrinter, createStyle, formatTerminalReport, terminalStyle } from '../../lib/terminal-output.js';

const plain = createStyle({ color: false, columns: 40 });
const change = {
  kind: 'skills',
  path: '~/.claude/skills',
  action: 'updated',
  added: ['docs'],
  removed: ['kernel'],
  notInstalled: ['nope'],
  installed: ['docs', 'feature-dev', 'frontend-design', 'react-best-practices']
};

describe('Terminal output', () => {
  describe('User Story: Keep pipes and agents on plain text', () => {
    it('should have no style for a stream that is not a terminal', () => {
      expect(terminalStyle({ isTTY: undefined })).toBeNull();
    });

    it('should keep the icons but drop the color when the terminal has none', () => {
      const style = terminalStyle({ isTTY: true, hasColors: () => false, columns: 80 });
      const text = formatTerminalReport({ dryRun: false, results: [change] }, style);

      expect(text).toContain('✅ ~/.claude/skills updated');
      expect(text).not.toContain('\x1b[');
    });
  });

  describe('User Story: See what changed at a glance', () => {
    it('should color what was added and removed', () => {
      const text = formatTerminalReport({ dryRun: false, results: [change] }, createStyle());

      expect(text).toContain('\x1b[32mdocs\x1b[39m');
      expect(text).toContain('\x1b[31mkernel\x1b[39m');
    });

    it('should show everything the plain report shows', () => {
      const result = { ...change, action: 'would-update', gitignoreUpdated: true };
      const text = formatTerminalReport({ dryRun: true, results: [result] }, plain);

      for (const part of ['would-update', 'Added (1)', 'Removed (1)', 'skipped (1)', 'nope', '4 skills installed', '.gitignore', 'Dry run: nothing was changed.']) {
        expect(text).toContain(part);
      }
    });

    it('should break long lists between names and fit the terminal', () => {
      const lines = formatTerminalReport({ dryRun: false, results: [change] }, plain).split('\n');

      expect(lines.every(line => line.length <= 40)).toBe(true);
      expect(lines).toContain('      docs, feature-dev,');
      expect(lines).toContain('      frontend-design,');
      expect(lines).toContain('      react-best-practices');
    });

    it('should show the state of each target in a list report', () => {
      const target = { path: '~/.claude/skills/', harness: 'claude', scope: 'global', exists: true, installed: ['docs'], updates: ['docs'], dirty: ['docs'] };
      const text = formatTerminalReport({
        available: { skills: ['docs'], agents: [] },
        targets: {
          skills: [target, { ...target, path: 'broken/', error: 'bad origin' }],
          agents: [{ ...target, path: '.claude/agents/', exists: false }]
        }
      }, plain);

      for (const part of ['Available skills (1)', 'Available agents (0)', 'none', '1 skill installed', 'Updates available (1)', 'Local changes (1)', 'unreadable: bad origin', '⚪ .claude/agents/ claude | global not installed']) {
        expect(text).toContain(part);
      }
    });
  });

  it('should print each path once above its progress steps', () => {
    const lines = [];
    const progress = createProgressPrinter(plain, line => lines.push(line));
    progress('a', 'Fetching latest changes...');
    progress('a', 'Done!');
    progress('b', 'Done!');

    expect(lines).toEqual(['\n📁 a', '   › Fetching latest changes...', '   ✔ Done!', '\n📁 b', '   ✔ Done!']);
  });
});
