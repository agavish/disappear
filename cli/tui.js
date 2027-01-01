/**
 * Swiss-Editorial Terminal UI (TUI) for Disappear CLI.
 * Automatically disables ANSI color & decorative art when NO_COLOR, TERM=dumb, or non-TTY.
 */

export function supportsColor() {
  if (process.env.NO_COLOR !== undefined) return false;
  if (process.env.TERM === 'dumb') return false;
  return Boolean(process.stdout.isTTY);
}

const c = (code, text) => (supportsColor() ? `\x1b[${code}m${text}\x1b[0m` : String(text));

export const style = {
  bold: (t) => c('1', t),
  dim: (t) => c('2', t),
  ink: (t) => c('1;37', t),
  pine: (t) => c('32', t),
  pineBold: (t) => c('1;32', t),
  crimson: (t) => c('31', t),
  crimsonBold: (t) => c('1;31', t),
  ochre: (t) => c('33', t),
  ochreBold: (t) => c('1;33', t),
  muted: (t) => c('90', t),
};

export function badge(level, label) {
  const txt = ` ${String(label || level).toUpperCase()} `;
  if (!supportsColor()) return `[${String(label || level).toUpperCase()}]`;
  const lvl = String(level || '').toLowerCase();
  if (lvl === 'pass' || lvl === 'low' || lvl === 'safe' || lvl === 'ready') return `\x1b[42;30;1m${txt}\x1b[0m`;
  if (lvl === 'fail' || lvl === 'high' || lvl === 'critical' || lvl === 'irreversible') return `\x1b[41;37;1m${txt}\x1b[0m`;
  if (lvl === 'warn' || lvl === 'medium') return `\x1b[43;30;1m${txt}\x1b[0m`;
  return `\x1b[100;37;1m${txt}\x1b[0m`;
}

/**
 * Renders the iconic Disappear Invisibility Cloak mark in crisp Swiss terminal geometry.
 */
export function renderCloakBanner({ subtitle = 'PRIVACY TOOL FOR AI AGENTS · OPERATED BY HUMANS' } = {}) {
  const dot = style.crimsonBold('●');
  const bar1 = style.pineBold('━━━━━━━━━━━');
  const bar2 = style.pine('━━━━━━━');
  const bar3 = style.dim('━━━');
  const rule = style.muted('───────────────────────────────────────────────────────────────');

  return [
    '',
    `  ${style.muted('┌')} ${style.bold('DISAPPEAR')} ${style.muted('·')} ${style.dim('v2.0 · AGENT PRIVACY CLI')}                  ${style.muted('+')}`,
    `  ${rule}`,
    `       ${style.bold('▄▄▄▄▄')}     ${dot}       ${style.bold('Privacy cloak for AI agents')}`,
    `     ${style.bold('▄█▀   ▀█▄')}           ${style.dim('operating on behalf of humans.')}`,
    `     ${style.bold('██     ██')}`,
    `    ${style.bold('▄█▀     ▀█▄')}          ${style.muted(subtitle)}`,
    `   ${style.bold('▄██   ▄   ██▄')}         ${style.pine('● 100% Local')}  ${style.muted('·')}  ${style.dim('0 Dependencies')}  ${style.muted('·')}  ${style.dim('Human-Gated')}`,
    `  ${style.bold('████  ███  ████')}`,
    `     ${bar1}`,
    `       ${bar2}`,
    `         ${bar3}`,
    `  ${rule}`,
    '',
  ].join('\n');
}

export function renderCard(title, lines = []) {
  const rule = style.muted('───────────────────────────────────────────────────────────────');
  const out = [`  ${style.bold(title)}`, `  ${rule}`];
  for (const l of lines) out.push(`  ${l}`);
  out.push('');
  return out.join('\n');
}

export function renderRiskBar(pct) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round(clamped / 5);
  const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
  const colored = clamped >= 80 ? style.pineBold(bar) : clamped >= 50 ? style.ochreBold(bar) : style.crimsonBold(bar);
  return `${colored} ${style.bold(`${clamped}%`)}`;
}
