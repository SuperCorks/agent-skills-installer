/**
 * Integration tests for lib/skills.js
 * Tests skill detection from GitHub API
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock fetch globally before importing the module
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Now import the module under test
const { fetchAvailableSkills, fetchSkillMetadata, getRepoUrl, REPO_OWNER, REPO_NAME } = await import('../../lib/skills.js');

describe('Skills Module', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  describe('User Story: Fetch available skills from repository', () => {
    const treeResponse = (entries, truncated = false) => ({
      ok: true,
      json: async () => ({ tree: entries, truncated })
    });
    const dir = path => ({ path, type: 'tree' });
    const file = path => ({ path, type: 'blob' });

    it('should fetch the repository tree from GitHub with one request', async () => {
      mockFetch.mockResolvedValueOnce(treeResponse([
        dir('gtm-manager'),
        file('gtm-manager/SKILL.md'),
        dir('address-pr-comments'),
        file('address-pr-comments/SKILL.md'),
        file('README.md')
      ]));

      const skills = await fetchAvailableSkills();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toBe(
        `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/git/trees/HEAD?recursive=1`
      );
      expect(skills).toEqual([
        { folder: 'address-pr-comments', name: 'Address Pr Comments', description: 'Press right arrow to load description' },
        { folder: 'gtm-manager', name: 'Gtm Manager', description: 'Press right arrow to load description' }
      ]);
    });

    it('should skip top-level folders without a SKILL.md, such as docs/', async () => {
      mockFetch.mockResolvedValueOnce(treeResponse([
        dir('docs'),
        dir('docs/plans'),
        file('docs/plans/SKILL.md'),
        file('docs/README.md'),
        dir('my-skill'),
        file('my-skill/SKILL.md'),
        file('my-skill/references/notes.md')
      ]));

      const skills = await fetchAvailableSkills();

      expect(skills.map(skill => skill.folder)).toEqual(['my-skill']);
    });

    it('should filter out excluded and hidden folders even when they hold a SKILL.md', async () => {
      mockFetch.mockResolvedValueOnce(treeResponse([
        file('.github/SKILL.md'),
        file('.claude/SKILL.md'),
        file('node_modules/SKILL.md'),
        file('.hidden/SKILL.md'),
        file('valid-skill/SKILL.md')
      ]));

      const skills = await fetchAvailableSkills();

      expect(skills.map(skill => skill.folder)).toEqual(['valid-skill']);
    });

    it('should ignore a root SKILL.md and a SKILL.md directory', async () => {
      mockFetch.mockResolvedValueOnce(treeResponse([
        file('SKILL.md'),
        dir('odd/SKILL.md'),
        file('real-skill/SKILL.md')
      ]));

      const skills = await fetchAvailableSkills();

      expect(skills.map(skill => skill.folder)).toEqual(['real-skill']);
    });

    it('should fail instead of returning a partial list when GitHub truncates the tree', async () => {
      mockFetch.mockResolvedValueOnce(treeResponse([file('a-skill/SKILL.md')], true));

      await expect(fetchAvailableSkills()).rejects.toThrow('too large');
    });

    it('should fail on an unexpected response shape', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });

      await expect(fetchAvailableSkills()).rejects.toThrow('unexpected response');
    });
  });

  describe('User Story: Parse SKILL.md frontmatter lazily', () => {
    it.each([
      ["Read a user's messages with \"search\".", "Read a user's messages with \"search\"."],
      ['"Review feedback: check the reviewer\'s notes."', "Review feedback: check the reviewer's notes."],
      ["'Use the team''s account.'", "Use the team's account."],
      ['>-\n  One line\n  continued.', 'One line continued.'],
      ['|\n  First line.\n  Next line.', 'First line.\nNext line.'],
      ['[unexpected, list]', ''],
    ])('reads YAML descriptions without truncating %s', async (value, expected) => {
      const header = `---\nname: example\ndescription: ${value}\n---\n`.replaceAll('\n', '\r\n');
      const body = '\n```skill\n---\nname: ignored\ndescription: sample\n---\n```';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: Buffer.from(header + body).toString('base64') })
      });
      expect(await fetchSkillMetadata('example')).toEqual({ name: 'example', description: expected });
    });

    it('returns empty metadata for invalid YAML', async () => {
      const source = '---\nname: example\ndescription: Review feedback: check notes.\n---';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: Buffer.from(source).toString('base64') })
      });
      expect(await fetchSkillMetadata('example')).toEqual({ name: '', description: '' });
    });

    it('should parse standard --- frontmatter', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: Buffer.from(`---
name: Test Skill
description: This is a test skill
---
# Test Skill

Some content here.`).toString('base64')
        })
      });

      const metadata = await fetchSkillMetadata('test-skill');
      expect(metadata.name).toBe('Test Skill');
      expect(metadata.description).toBe('This is a test skill');
    });

    it('should parse ```skill fenced frontmatter', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: Buffer.from(`\`\`\`skill
---
name: Fenced Skill
description: Uses fenced frontmatter
---
\`\`\`

# Fenced Skill`).toString('base64')
        })
      });

      const metadata = await fetchSkillMetadata('fenced-skill');
      expect(metadata.name).toBe('Fenced Skill');
      expect(metadata.description).toBe('Uses fenced frontmatter');
    });

    it('should fallback to folder name when no name in frontmatter', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: Buffer.from(`---
description: Has description but no name
---`).toString('base64')
        })
      });

      const metadata = await fetchSkillMetadata('unnamed-skill');
      expect(metadata.name).toBe('');
      expect(metadata.description).toBe('Has description but no name');
    });
  });

  describe('User Story: Handle GitHub API errors', () => {
    it('should throw error when API returns non-OK response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: 'Forbidden'
      });

      await expect(fetchAvailableSkills()).rejects.toThrow('Failed to fetch skills list');
    });

    it('should throw error on network failure', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      await expect(fetchAvailableSkills()).rejects.toThrow();
    });

    it('should throw meaningful error on rate limit', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: 'rate limit exceeded'
      });

      await expect(fetchAvailableSkills()).rejects.toThrow('403');
    });
  });

  describe('Repository Configuration', () => {
    it('should return correct repository URL', () => {
      const url = getRepoUrl();
      expect(url).toBe(`https://github.com/${REPO_OWNER}/${REPO_NAME}.git`);
    });

    it('should have correct repo owner', () => {
      expect(REPO_OWNER).toBe('supercorks');
    });

    it('should have correct repo name', () => {
      expect(REPO_NAME).toBe('agent-skills');
    });
  });
});
