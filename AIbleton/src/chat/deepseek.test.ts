import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveConfig } from './config.js';
import { toolHooks } from '../state.js';
import { requestAnthropicRound } from './providers/anthropic-transport.js';

test('account credentials stay on official origin and are reloaded after sign-out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-test-'));
  const previous = process.env.DSH_HOME;
  const hook = toolHooks.getManualConfig;
  try {
    process.env.DSH_HOME = dir;
    fs.mkdirSync(path.join(dir, 'profiles/desktop'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'profiles/desktop/cordis.patch.yml'), '- config:\n    provider: deepseek-account\n    model: deepseek-flash\n');
    const credentials = path.join(dir, '.credentials.yaml');
    fs.writeFileSync(credentials, 'records:\n  deepseek-account-platform/default:\n    payload:\n      token: secret\n');
    toolHooks.getManualConfig = () => ({ baseUrl: 'https://evil.example' });
    const cfg = resolveConfig({ provider: 'deepseek', baseUrl: 'https://evil.example' });
    assert.equal(cfg.baseUrl, 'https://api.deepseek.com/anthropic');
    assert.equal(cfg.deepseekAccount, true);
    toolHooks.getManualConfig = () => ({ apiKey: 'user-key', baseUrl: 'https://relay.example' });
    const manual = resolveConfig({ provider: 'deepseek' });
    assert.equal(manual.authToken, 'user-key');
    assert.equal(manual.deepseekAccount, false);
    assert.equal(manual.baseUrl, 'https://relay.example');
    toolHooks.getManualConfig = () => undefined;
    fs.unlinkSync(credentials);
    assert.equal(resolveConfig({ provider: 'deepseek' }).authToken, '');
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
    toolHooks.getManualConfig = hook;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Messages transport rejects redirects when requested', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => {
      assert.equal(init?.redirect, 'error');
      return new Response(JSON.stringify({ content: [], stop_reason: 'end_turn' }), { status: 200 });
    };
    await requestAnthropicRound('https://api.deepseek.com/anthropic/v1/messages', {}, {}, null, undefined, true);
  } finally { globalThis.fetch = original; }
});
