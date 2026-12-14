import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  formatEmailDateInStoreTimezone,
  formatEmailDateRange,
  resolveStoreTimezone,
} from './date-time'

test('formats email dates in the explicit store timezone', () => {
  const selectedParisTime = new Date('2026-06-18T08:00:00.000Z')

  assert.equal(
    formatEmailDateInStoreTimezone(
      selectedParisTime,
      'fr',
      'HH:mm',
      'Europe/Paris',
    ),
    '10:00',
  )
})

test('falls back to the store country timezone before UTC', () => {
  assert.equal(resolveStoreTimezone(null, 'FR'), 'Europe/Paris')
  assert.equal(resolveStoreTimezone(null, null), 'UTC')
})

test('writes the rental days as one range in the store timezone', () => {
  // 23:30 UTC on 5 August is already the 6th in Paris.
  const start = new Date('2026-08-05T23:30:00.000Z')
  const end = new Date('2026-08-09T16:00:00.000Z')

  assert.equal(formatEmailDateRange(start, end, 'fr', 'Europe/Paris'), '6–9 août 2026')
  // Intl sets thin spaces around the dash.
  assert.match(formatEmailDateRange(start, end, 'en', 'Europe/Paris'), /^6\s–\s9 August 2026$/)
})
