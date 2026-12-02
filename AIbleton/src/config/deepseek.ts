import { parse } from 'yaml';
import { readHomeFile } from '../paths.js';
import * as os from 'node:os';
import * as path from 'node:path';

export function parseHarnessConfig(profile: string, credentials: string): { model: string; authToken?: string; apiKey?: string } | null {
  try {
    const entries = parse(profile) as Array<{ config?: { provider?: string; model?: string } }>;
    const selected = Array.isArray(entries) ? entries.find(e => ['deepseek-account', 'deepseek-official'].includes(e?.config?.provider ?? '') && typeof e?.config?.model === 'string') : undefined;
    const store = parse(credentials) as { refs?: Record<string, unknown>; records?: Record<string, { payload?: { token?: unknown } }> };
    const token = store?.records?.['deepseek-account-platform/default']?.payload?.token;
    const model = selected?.config?.model?.trim();
    if (selected?.config?.provider === 'deepseek-official') {
      const key = store?.refs?.DEEPSEEK_API_KEY;
      return model && typeof key === 'string' && key.trim() ? { model, apiKey: key.trim() } : null;
    }
    return model && typeof token === 'string' && token.trim() ? { model, authToken: token.trim() } : null;
  } catch { return null; }
}

export function loadHarnessConfig() {
  const root = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const profile = readHomeFile(path.join(root, 'profiles', 'desktop', 'cordis.patch.yml'));
  const credentials = readHomeFile(path.join(root, '.credentials.yaml'));
  return profile && credentials ? parseHarnessConfig(profile, credentials) : null;
}
