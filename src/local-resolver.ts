import type { AutofillSettings } from './autofill-settings.js';
import type { Field } from './types.js';

export interface ResolutionEvent {
  field: string;
  status: 'matched' | 'ambiguous' | 'unanswerable' | 'blocked' | 'error' | 'budget';
  reason?: string;
}
export interface AutofillReport { mode: 'deterministic'; model?: never; calls: 0; events: ResolutionEvent[] }

/**
 * Compatibility shim for the form-filling pipeline. Unknown labels are not
 * sent to a local or remote model; only fieldAnswer and approved mappings may
 * resolve profile answers.
 */
export class LocalAnswerResolver {
  readonly report: AutofillReport = { mode: 'deterministic', calls: 0, events: [] };
  constructor(_settings: AutofillSettings, _profile: unknown, _bank: unknown) {}

  async resolve(field: Field): Promise<undefined> {
    this.report.events.push({ field: field.label, status: 'unanswerable', reason: 'No explicit approved mapping. Complete this answer manually.' });
    return undefined;
  }
}
