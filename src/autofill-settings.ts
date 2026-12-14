import { readFile } from 'node:fs/promises';

export interface AutofillSettings {
  /** Kept as a stable report field; profile matching is deterministic only. */
  mode: 'deterministic';
  /** Deprecated fields are accepted when loading older private config files. */
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxCalls: number;
}
export const defaultAutofillSettings: AutofillSettings = {
  mode: 'deterministic', baseUrl: '', model: '', timeoutMs: 15000, maxCalls: 0
};

export function validateAutofillSettings(input: unknown): AutofillSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Autofill settings must be an object.');
  const value = input as Record<string, unknown>;
  if (value.mode !== undefined && !['deterministic', 'llm'].includes(String(value.mode))) {
    throw new Error('Only deterministic profile and approved-answer matching is supported.');
  }
  return { ...defaultAutofillSettings };
}

export async function loadAutofillSettings(args = new Set<string>()): Promise<AutofillSettings> {
  try { JSON.parse(await readFile('config/autofill.json', 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Could not read config/autofill.json.'); }
  for (const arg of args) {
    if (arg === '--autofill=llm' || arg.startsWith('--lmstudio-')) {
      throw new Error('LM Studio matching was removed. Use explicit profile/Answer Bank mappings; unknown questions stay manual.');
    }
    if (arg.startsWith('--autofill=') && arg !== '--autofill=deterministic') throw new Error('Only deterministic profile and approved-answer matching is supported.');
  }
  return { ...defaultAutofillSettings };
}
