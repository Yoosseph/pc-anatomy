import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChristmas } from '../lib/season.ts';

void test('the Santa hat goes on in December and comes off after 6 January', () => {
  assert.ok(!isChristmas(new Date(2026, 10, 30)));
  assert.ok(isChristmas(new Date(2026, 11, 1)));
  assert.ok(isChristmas(new Date(2026, 11, 24)));
  assert.ok(isChristmas(new Date(2027, 0, 6)));
  assert.ok(!isChristmas(new Date(2027, 0, 7)));
});
