import readline from 'node:readline';
import { stdin as defaultInput, stdout as defaultOutput } from 'node:process';
import { style } from './tui.js';

/**
 * Zero-dependency Swiss-styled interactive multi-select prompt.
 * - Real TTY: ↑/↓ arrows, Space to toggle, 'a' toggle all, Enter to confirm.
 * - Non-raw / piped test stream: numbered list accepting comma-separated indices, "all", or Enter for defaults.
 */
export async function multiSelect({
  title,
  options = [],
  input = defaultInput,
  output = defaultOutput,
  rl = null,
} = {}) {
  const items = options.map((o) => ({
    value: o.value,
    label: o.label,
    hint: o.hint || '',
    checked: Boolean(o.checked),
  }));
  if (!items.length) return [];

  const canRaw = Boolean(input.isTTY && output.isTTY && typeof input.setRawMode === 'function' && !rl);
  if (!canRaw) {
    output.write(`\n  ${style.bold(title)}\n`);
    items.forEach((it, i) => {
      const box = it.checked ? style.pineBold('[x]') : style.dim('[ ]');
      const hint = it.hint ? ` ${style.dim('— ' + it.hint)}` : '';
      output.write(`  ${style.bold(String(i + 1))}. ${box} ${it.label}${hint}\n`);
    });
    const promptText = `  Toggle numbers (e.g. 1,3), "all", "none", or [Enter] to confirm defaults: `;
    const answer = rl
      ? await rl.question(promptText).catch(() => '')
      : await new Promise((resolve) => {
          const r = readline.createInterface({ input, output });
          r.question(promptText, (ans) => { r.close(); resolve(ans); });
        });
    const trimmed = String(answer || '').trim().toLowerCase();
    if (trimmed === 'all') return items.map((it) => it.value);
    if (trimmed === 'none') return [];
    if (trimmed) {
      for (const tok of trimmed.split(/[,\s]+/).filter(Boolean)) {
        const idx = Number.parseInt(tok, 10) - 1;
        if (idx >= 0 && idx < items.length) items[idx].checked = !items[idx].checked;
      }
    }
    return items.filter((it) => it.checked).map((it) => it.value);
  }

  return new Promise((resolve) => {
    let cursor = 0;
    let renderedLines = 0;

    const render = () => {
      if (renderedLines > 0) output.write(`\x1b[${renderedLines}A\x1b[0J`);
      const lines = [
        `  ${style.bold(title)} ${style.dim('(↑/↓ move · Space toggle · a all · Enter confirm)')}`,
        ...items.map((it, i) => {
          const ptr = i === cursor ? style.crimsonBold('▸') : ' ';
          const box = it.checked ? style.pineBold('[x]') : style.dim('[ ]');
          const lbl = i === cursor ? style.bold(it.label) : it.label;
          const hint = it.hint ? ` ${style.dim('— ' + it.hint)}` : '';
          return `  ${ptr} ${box} ${lbl}${hint}`;
        }),
      ];
      output.write(`${lines.join('\n')}\n`);
      renderedLines = lines.length;
    };

    readline.emitKeypressEvents(input);
    const prevRaw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    render();

    const cleanup = () => {
      input.off('keypress', onKey);
      if (typeof input.setRawMode === 'function') input.setRawMode(Boolean(prevRaw));
      input.pause();
    };

    const onKey = (_str, key = {}) => {
      if (key.ctrl && key.name === 'c') {
        cleanup();
        output.write('\n');
        process.exit(130);
      } else if (key.name === 'up' || key.name === 'k') {
        cursor = (cursor - 1 + items.length) % items.length;
        render();
      } else if (key.name === 'down' || key.name === 'j') {
        cursor = (cursor + 1) % items.length;
        render();
      } else if (key.name === 'space') {
        items[cursor].checked = !items[cursor].checked;
        render();
      } else if (key.name === 'a') {
        const allOn = items.every((it) => it.checked);
        items.forEach((it) => { it.checked = !allOn; });
        render();
      } else if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        output.write('\n');
        resolve(items.filter((it) => it.checked).map((it) => it.value));
      }
    };

    input.on('keypress', onKey);
  });
}

/**
 * Zero-dependency single-select prompt (choose how to handle removals).
 */
export async function singleSelect({
  title,
  options = [],
  defaultIndex = 0,
  input = defaultInput,
  output = defaultOutput,
  rl = null,
} = {}) {
  if (!options.length) return '';
  output.write(`\n  ${style.bold(title)}\n`);
  options.forEach((o, i) => {
    const marker = i === defaultIndex ? style.pineBold('●') : style.dim('○');
    const hint = o.hint ? ` ${style.dim('— ' + o.hint)}` : '';
    output.write(`  ${style.bold(String(i + 1))}. ${marker} ${o.label}${hint}\n`);
  });
  const promptText = `  Choose [1-${options.length}] (default ${defaultIndex + 1}): `;
  const answer = rl
    ? await rl.question(promptText).catch(() => '')
    : await new Promise((resolve) => {
        const r = readline.createInterface({ input, output });
        r.question(promptText, (ans) => { r.close(); resolve(ans); });
      });
  const idx = Number.parseInt(String(answer || '').trim(), 10) - 1;
  return (idx >= 0 && idx < options.length ? options[idx] : options[defaultIndex]).value;
}
