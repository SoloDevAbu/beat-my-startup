import type { AiCallRecord } from '@bms/shared';
import type { AiLedger, ReservedCall } from './boss/generate.ts';
import type { SiteFacts } from './site/facts.ts';

export const sampleFacts: SiteFacts = {
  key: 'taskly.example',
  productName: 'Taskly',
  title: 'Taskly | To-do lists for busy teams',
  description: 'Plan projects and never miss a deadline.',
  headings: ['Get things done'],
  text: 'Get things done. Taskly keeps every task in one place.',
  palette: { primary: '#e4572e', secondary: '#29335c', accent: '#f3a712' },
  read: true,
};

/** Keeps spending in memory, with the same rules as the real one. */
export class MemoryLedger implements AiLedger {
  readonly reserved: ReservedCall[] = [];
  readonly settled: AiCallRecord[] = [];
  readonly #costs: number[] = [];
  readonly #limit: number;

  constructor(limitMicros: number) {
    this.#limit = limitMicros;
  }

  get spent() {
    return this.#costs.reduce((sum, cost) => sum + cost, 0);
  }

  async reserve(call: ReservedCall) {
    if (this.spent + call.maxCostMicros > this.#limit) return null;
    this.reserved.push(call);
    return String(this.#costs.push(call.maxCostMicros) - 1);
  }

  async settle(id: string, record: AiCallRecord) {
    this.settled.push(record);
    this.#costs[Number(id)] = record.costMicros;
  }
}
