/**
 * Colors and icons for the non-interactive mode, used only when a person is
 * watching. Pipes, coding agents and --json get the plain text of formatReport.
 */

const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], cyan: [36, 39] };
const MAX_WIDTH = 100;

const KINDS = {
  skills: { icon: '📦', noun: 'skill' },
  agents: { icon: '🤖', noun: 'agent' }
};

const ACTIONS = {
  installed: { icon: '✅', color: 'green' },
  updated: { icon: '✅', color: 'green' },
  unchanged: { icon: '✅', color: 'dim' },
  'would-install': { icon: '🔍', color: 'yellow' },
  'would-update': { icon: '🔍', color: 'yellow' }
};

/**
 * Style for a stream, or null when it should get plain text.
 * hasColors() honors NO_COLOR, FORCE_COLOR and TERM=dumb: without colors the icons stay.
 * @param {import('tty').WriteStream} stream
 */
export function terminalStyle(stream) {
  return stream.isTTY ? createStyle({ color: stream.hasColors(), columns: stream.columns }) : null;
}

export function createStyle({ color = true, columns = 80 } = {}) {
  const style = { width: Math.min(columns || 80, MAX_WIDTH) };
  for (const [name, [open, close]] of Object.entries(CODES)) {
    style[name] = text => (color ? `\x1b[${open}m${text}\x1b[${close}m` : text);
  }
  return style;
}

function count(items, noun) {
  return `${items.length} ${noun}${items.length === 1 ? '' : 's'}`;
}

/**
 * Lay names out in indented lines that break between names, never inside one
 */
function nameLines(names, style, color, indent) {
  const lines = [];
  let line = '';
  names.forEach((name, index) => {
    const item = index < names.length - 1 ? `${name},` : name;
    if (line && indent.length + line.length + 1 + item.length > style.width) {
      lines.push(line);
      line = item;
    } else {
      line = line ? `${line} ${item}` : item;
    }
  });
  if (line) lines.push(line);
  return lines.map(text => indent + style[color](text));
}

function section(title, names, style, color) {
  return names.length > 0 ? [`   ${title}`, ...nameLines(names, style, color, '      ')] : [];
}

/**
 * Print each target's path once, with its progress steps under it
 * @returns {(path: string, message: string) => void}
 */
export function createProgressPrinter(style, write) {
  let currentPath = null;
  return (path, message) => {
    if (path !== currentPath) {
      write(`\n📁 ${style.bold(path)}`);
      currentPath = path;
    }
    write(message === 'Done!' ? `   ${style.green('✔')} Done!` : `   ${style.cyan('›')} ${style.dim(message)}`);
  };
}

function formatResult(result, style) {
  const { icon, noun } = KINDS[result.kind];
  const action = ACTIONS[result.action];
  return [
    '',
    `${action.icon} ${style.bold(result.path)} ${style[action.color](result.action)}`,
    ...section(`➕ ${style.green(`Added (${result.added.length})`)}`, result.added, style, 'green'),
    ...section(`➖ ${style.red(`Removed (${result.removed.length})`)}`, result.removed, style, 'red'),
    ...section(`❔ ${style.yellow(`Not installed, skipped (${result.notInstalled.length})`)}`, result.notInstalled, style, 'yellow'),
    ...section(`${icon} ${count(result.installed, noun)} installed`, result.installed, style, 'dim'),
    ...(result.gitignoreUpdated ? ['   🙈 Added to .gitignore'] : [])
  ];
}

function formatTarget(target, kind, style) {
  const label = style.dim(`${target.harness} | ${target.scope}`);
  if (target.error) {
    return [`❌ ${style.bold(target.path)} ${label}`, `   ${style.red(`unreadable: ${target.error}`)}`];
  }
  if (!target.exists) {
    return [`⚪ ${style.dim(target.path)} ${label} ${style.dim('not installed')}`];
  }
  const { icon, noun } = KINDS[kind];
  return [
    `✅ ${style.bold(target.path)} ${label}`,
    ...section(`${icon} ${count(target.installed, noun)} installed`, target.installed, style, 'dim'),
    ...section(`🔄 ${style.yellow(`Updates available (${target.updates.length})`)}`, target.updates, style, 'yellow'),
    ...section(`📝 ${style.red(`Local changes (${target.dirty.length})`)}`, target.dirty, style, 'red')
  ];
}

/**
 * Terminal rendering of a report. Shows what formatReport shows.
 */
export function formatTerminalReport(report, style) {
  if (report.available) {
    const lines = [];
    for (const [kind, { icon, noun }] of Object.entries(KINDS)) {
      const names = report.available[kind];
      lines.push('', `${icon} ${style.bold(`Available ${noun}s (${names.length})`)}`);
      lines.push(...nameLines(names.length > 0 ? names : ['none'], style, 'dim', '   '));
    }
    for (const [kind, { noun }] of Object.entries(KINDS)) {
      lines.push('', style.bold(style.cyan(`${noun === 'skill' ? 'Skill' : 'Agent'} targets`)));
      lines.push(...report.targets[kind].flatMap(target => formatTarget(target, kind, style)));
    }
    return [...lines, ''].join('\n');
  }

  const lines = report.results.flatMap(result => formatResult(result, style));
  if (report.dryRun) {
    lines.push('', `🔍 ${style.yellow('Dry run: nothing was changed.')}`);
  }
  return [...lines, ''].join('\n');
}
