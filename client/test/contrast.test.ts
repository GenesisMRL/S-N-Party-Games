import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `Missing ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, name, value]) => [name, value]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const day = block(':root');
const night = { ...day, ...block(":root[data-theme='night']") };
const phoneDay = { ...day, ...block(':root:has(.mobile-controller)') };
const phoneNight = { ...night, ...block(":root[data-theme='night']:has(.mobile-controller)") };

for (const [name, palette] of Object.entries({ day, night, phoneDay, phoneNight })) {
  test(`${name} palette meets WCAG AA contrast for text, muted text, accents and primary buttons`, () => {
    for (const surface of ['--panel', '--panel-raised']) {
      assert.ok(contrast(palette['--text'], palette[surface]) >= 4.5, `${name} text on ${surface}`);
      assert.ok(contrast(palette['--muted'], palette[surface]) >= 4.5, `${name} muted on ${surface}`);
      assert.ok(contrast(palette['--accent'], palette[surface]) >= 3, `${name} accent on ${surface}`);
    }
    for (const fill of ['--action', '--action-end']) {
      assert.ok(contrast('#ffffff', palette[fill]) >= 4.5, `${name} primary button text on ${fill}`);
    }
  });
}
