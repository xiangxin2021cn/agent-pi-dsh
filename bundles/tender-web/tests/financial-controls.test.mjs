import assert from 'node:assert/strict'
import { test } from 'node:test'
import { earnedValue, valueScenarios } from '../src/client/financial-controls.js'

test('EVM uses cumulative earned value and forecasts at the current cost efficiency', () => {
  assert.deepEqual(earnedValue({ bac: '1000', ev: 400, pv: '500', ac: 500, etc: '560' }), {
    cv: -100, sv: -100, cpi: 0.8, spi: 0.8, eac: 1250, vac: -250, remaining: 600, bottomUp: 1060,
  })
  assert.deepEqual(earnedValue({ bac: '1000', ev: 0, pv: 0, ac: 0 }), {
    cv: 0, sv: 0, cpi: null, spi: null, eac: null, vac: null, remaining: 1000, bottomUp: null,
  })
  for (const bac of [0, '', '  ', -1, '300x', 399, 'Infinity']) {
    assert.equal(earnedValue({ bac, pv: 400, ev: 250, ac: 500 }), null)
  }
})

test('DCF discounts at year end, keeps t=0, and compares equally long scenarios', () => {
  const result = valueScenarios({ rate: '10', base: '-100, 0, 121', other: '-100，0，60.5' })
  assert.equal(result.years, 2)
  assert.equal(result.base.payback, 2)
  assert.equal(result.other.payback, null)
  assert.ok(Math.abs(result.base.npv) < 1e-10)
  assert.ok(Math.abs(result.base.irr - 10) < 1e-10)
  assert.ok(Math.abs(result.other.npv + 50) < 1e-10)
  assert.ok(Math.abs(result.delta + 50) < 1e-10)
  assert.ok(Math.abs(valueScenarios({ rate: '0', base: '-100,90' }).base.irr + 10) < 1e-10)
  assert.equal(valueScenarios({ rate: '0', base: '-100,230,-132' }).base.irr, null)
  assert.equal(valueScenarios({ rate: '0', base: '-100,0' }).base.irr, null)
})

test('missing periods, missing rates, invalid tokens and incompatible scenarios never become zero', () => {
  for (const base of ['', '10', '-100,,25', '-100,25,', '-100,A', '0x10,20']) assert.equal(valueScenarios({ base, rate: '0' }), null)
  for (const rate of ['', -100, -101, '10%']) assert.equal(valueScenarios({ rate, base: '-1,2' }), null)
  assert.equal(valueScenarios({ rate: 10, base: '-1,2', other: '-1,2,3' }), null)
})
