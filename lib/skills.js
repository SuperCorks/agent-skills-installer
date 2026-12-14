/**
 * Fetch and parse available skills from the GitHub repository
 */

import { parseDocument } from 'yaml';
import { getGitHubHeaders } from './github-auth.js';

const REPO_OWNER = 'supercorks';
const REPO_NAME = 'agent-skills';
const GITHUB_API = 'https://api.github.com';

// Folders to exclude from skill detection (not actual skills)
const EXCLUDED_FOLDERS = ['.github', '.claude', 'node_modules'];

function humanizeSkillName(folder) {
  return folder
    .split(/[-_]/g)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function isCandidateFolder(name) {
  return !EXCLUDED_FOLDERS.includes(name) && !name.startsWith('.');
}

/**
 * Fetch the list of skill directories from the repository
 * Skills are at the repo root level; only a folder with a SKILL.md directly inside it is a skill,
 * so support folders such as docs/ are never offered or installed.
 * @returns {Promise<Array<{name: string, description: string, folder: string}>>}
 */
export async function fetchAvailableSkills() {
  const treeUrl = `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/git/trees/HEAD?recursive=1`;

  const response = await fetch(treeUrl, {
    headers: getGitHubHeaders()
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch skills list: ${response.status} ${response.statusText}`);
  }

  const { tree, truncated } = await response.json();

  if (!Array.isArray(tree)) {
    throw new Error('Failed to fetch skills list: unexpected response from GitHub');
  }

  if (truncated) {
    throw new Error('Failed to fetch skills list: the repository tree is too large for one GitHub API response');
  }

  const skillFolders = tree
    .filter(entry => entry.type === 'blob' && /^[^/]+\/SKILL\.md$/.test(entry.path))
    .map(entry => entry.path.split('/')[0])
    .filter(isCandidateFolder)
    .sort((a, b) => a.localeCompare(b));

  // Keep listing lightweight: metadata is loaded lazily on expand in the UI
  return skillFolders.map(folder => ({
    folder,
    name: humanizeSkillName(folder),
    description: 'Press right arrow to load description'
  }));
}

/**
 * Fetch and parse SKILL.md frontmatter for a specific skill
 * @param {string} skillFolder - The skill folder name
 * @returns {Promise<{name: string, description: string}>}
 */
export async function fetchSkillMetadata(skillFolder) {
  const skillMdUrl = `${GITHUB_API}/repos/${REPO_OWNER}/${REPO_NAME}/contents/${skillFolder}/SKILL.md`;
  
  try {
    const response = await fetch(skillMdUrl, {
      headers: getGitHubHeaders()
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch skill metadata: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const content = Buffer.from(data.content, 'base64').toString('utf-8');
    
    return parseSkillFrontmatter(content);
  } catch (error) {
    throw error;
  }
}

/**
 * Parse the SKILL.md frontmatter to extract name and description
 * Supports both ```skill code fence and standard --- frontmatter
 * @param {string} content - The SKILL.md file content
 * @returns {{name: string, description: string}}
 */
function parseSkillFrontmatter(content) {
  // Only inspect the leading header. A fenced example in the body is not metadata.
  const header = content.match(/^\uFEFF?(?:```skill[ \t]*\r?\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!header) return { name: '', description: '' };

  const doc = parseDocument(header[1], { logLevel: 'silent' });
  if (doc.errors.length) return { name: '', description: '' };
  const text = key => {
    const value = doc.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  return { name: text('name'), description: text('description') };
}

/**
 * Get the repository clone URL
 * @returns {string}
 */
export function getRepoUrl() {
  return `https://github.com/${REPO_OWNER}/${REPO_NAME}.git`;
}

export { REPO_OWNER, REPO_NAME };
