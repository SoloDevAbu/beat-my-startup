import { PLAN_IDS } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { gameFeatures, PLANS } from './index.ts';

describe('plans', () => {
  it('matches the agreed prices', () => {
    expect(PLAN_IDS.map((id) => PLANS[id].priceCents)).toEqual([0, 1_900, 1_900, null]);
  });

  it('gives free games no paid features', () => {
    expect(gameFeatures(['free']).size).toBe(0);
  });

  it('adds a Launch purchase to a free account, without embed', () => {
    const features = gameFeatures(['free', 'launch']);
    expect(features.has('prize-code')).toBe(true);
    expect(features.has('csv-export')).toBe(true);
    expect(features.has('embed')).toBe(false);
  });

  it('includes every Launch feature in Pro', () => {
    const pro = gameFeatures(['pro']);
    for (const feature of PLANS.launch.features) expect(pro.has(feature)).toBe(true);
    expect(pro.has('embed')).toBe(true);
  });
});
