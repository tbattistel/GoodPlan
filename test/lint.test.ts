import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

describe('Svelte runes-only lint rule', () => {
  it('reports legacy `export let` syntax as an error', async () => {
    const eslint = new ESLint({ cwd: root, ignore: false });
    const [result] = await eslint.lintFiles([path.join(root, 'test/fixtures/lint/Legacy.svelte')]);
    const messages = result!.messages.filter((m) => m.severity === 2).map((m) => m.message);
    expect(messages.join('\n')).toMatch(/runes mode/i);
  });
});
