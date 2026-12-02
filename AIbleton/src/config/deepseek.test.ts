import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseHarnessConfig } from './deepseek.js';

test('reads only the account credential and selected Harness model', () => {
  const profile = '- id: agent\n  config:\n    provider: deepseek-account\n    model: deepseek-flash\n';
  const credentials = 'version: 1\nrecords:\n  other:\n    payload:\n      token: wrong\n  deepseek-account-platform/default:\n    kind: account\n    payload:\n      token: account-token\n      issuer: official\n';
  assert.deepEqual(parseHarnessConfig(profile, credentials), { model: 'deepseek-flash', authToken: 'account-token' });
  assert.equal(parseHarnessConfig(profile, credentials.replace('deepseek-account-platform/default', 'other-entry')), null);
  assert.equal(parseHarnessConfig(profile.replace('deepseek-account', 'other'), credentials), null);
});

test('reads the official API key only for the official model route', () => {
  const profile = '- config:\n    provider: deepseek-official\n    model: deepseek-flash\n';
  assert.deepEqual(parseHarnessConfig(profile, 'refs:\n  DEEPSEEK_API_KEY: example-key\n'), { model: 'deepseek-flash', apiKey: 'example-key' });
  assert.equal(parseHarnessConfig(profile, 'records: {}\n'), null);
});
