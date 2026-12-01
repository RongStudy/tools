import { describe, expect, it } from 'vitest'
import { dateTimeToTimestamp, timestampToDateTime } from './timeConverter'

describe('time-zone conversion', () => {
  it('rejects a local time skipped by the spring clock change', () => {
    expect(() => dateTimeToTimestamp('2026-03-08 02:30:00', 'America/New_York', 'seconds')).toThrow('不存在此本地时间')
  })

  it('asks for UTC when a local time is repeated during the fall clock change', () => {
    expect(() => dateTimeToTimestamp('2026-11-01 01:30:00', 'America/New_York', 'seconds')).toThrow('改用 UTC')
  })

  it.each(['2026-03-08 00:00:00', '2026-03-08 03:30:00', '2026-11-01 02:30:00'])(
    'round-trips the unambiguous local time %s', (value) => {
      const timestamp = dateTimeToTimestamp(value, 'America/New_York', 'milliseconds')
      expect(timestampToDateTime(timestamp, 'milliseconds', 'America/New_York')).toBe(value)
    },
  )

  it('converts four-digit early years without applying JavaScript’s 1900 offset', () => {
    const value = '0099-01-01 00:00:00'
    const timestamp = dateTimeToTimestamp(value, 'UTC', 'seconds')
    expect(timestampToDateTime(timestamp, 'seconds', 'UTC')).toBe(value)
  })
})
