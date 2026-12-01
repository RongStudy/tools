import { t } from '../i18n'
export type TimestampUnit = 'seconds' | 'milliseconds'

export const DEFAULT_TIME_ZONE = 'Asia/Shanghai'

export const TIME_ZONE_OPTIONS = [
  'Asia/Shanghai',
  'UTC',
  'Asia/Tokyo',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
] as const

export function getCurrentTimestamp(unit: TimestampUnit, now = Date.now()): string {
  return unit === 'seconds'
    ? Math.floor(now / 1000).toString()
    : now.toString()
}

export function timestampToDateTime(
  value: string,
  unit: TimestampUnit,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  const normalizedValue = value.trim()
  if (!normalizedValue) {
    throw new Error(t("请输入时间戳"))
  }

  const timestamp = Number(normalizedValue)
  if (!Number.isFinite(timestamp)) {
    throw new Error(t("时间戳格式不正确"))
  }

  const milliseconds = unit === 'seconds' ? timestamp * 1000 : timestamp
  const date = new Date(milliseconds)
  if (Number.isNaN(date.getTime())) {
    throw new Error(t("时间戳超出可转换范围"))
  }

  return formatDateInTimeZone(date, timeZone)
}

export function dateTimeToTimestamp(
  value: string,
  timeZone = DEFAULT_TIME_ZONE,
  unit: TimestampUnit,
): string {
  const parsed = parseDateTimeParts(value)
  const utcMilliseconds = getUtcMillisecondsForTimeZone(parsed, timeZone)

  return unit === 'seconds'
    ? Math.floor(utcMilliseconds / 1000).toString()
    : utcMilliseconds.toString()
}

export function formatDateInTimeZone(date: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const parts = getTimeZoneFormatter(timeZone).formatToParts(date)
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const year = getCalendarYear(fields)
  const yearText = `${year < 0 ? '-' : ''}${String(Math.abs(year)).padStart(4, '0')}`
  return `${yearText}-${fields.month}-${fields.day} ${fields.hour}:${fields.minute}:${fields.second}`
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function getTimeZoneFormatter(timeZone: string): Intl.DateTimeFormat {
  const existing = formatters.get(timeZone)
  if (existing) return existing

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    era: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  formatters.set(timeZone, formatter)
  return formatter
}

type DateTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function parseDateTimeParts(value: string): DateTimeParts {
  const normalizedValue = value.trim()
  const match = normalizedValue.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
  )

  if (!match) {
    throw new Error(t("日期时间格式应为 YYYY-MM-DD HH:mm:ss"))
  }

  const [, year, month, day, hour = '00', minute = '00', second = '00'] = match
  const parsed = {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
    second: Number(second),
  }

  const utcDate = new Date(asUtcMilliseconds(parsed))

  if (
    utcDate.getUTCFullYear() !== parsed.year ||
    utcDate.getUTCMonth() !== parsed.month - 1 ||
    utcDate.getUTCDate() !== parsed.day ||
    utcDate.getUTCHours() !== parsed.hour ||
    utcDate.getUTCMinutes() !== parsed.minute ||
    utcDate.getUTCSeconds() !== parsed.second
  ) {
    throw new Error(t("日期时间不是有效值"))
  }

  return parsed
}

function asUtcMilliseconds({ year, month, day, hour, minute, second }: DateTimeParts): number {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, 0)
  return date.getTime()
}

function getUtcMillisecondsForTimeZone(parts: DateTimeParts, timeZone: string): number {
  const wallTime = asUtcMilliseconds(parts)
  const formatter = getTimeZoneFormatter(timeZone)
  const day = 24 * 60 * 60 * 1000
  // Sample offsets on both sides of a possible clock change, then verify each candidate.
  const offsets = new Set([-day, 0, day].map((delta) => {
    const sample = wallTime + delta
    return asLocalMilliseconds(sample, formatter) - sample
  }))
  const candidates = [...offsets].map((offset) => wallTime - offset)
    .filter((timestamp) => asLocalMilliseconds(timestamp, formatter) === wallTime)

  if (!candidates.length) throw new Error(t("该时区不存在此本地时间，请检查时钟调整前后的时间"))
  if (candidates.length > 1) throw new Error(t("该本地时间在此时区出现两次，请改用 UTC 输入"))
  return candidates[0]
}

function asLocalMilliseconds(timestamp: number, formatter: Intl.DateTimeFormat): number {
  const fields = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]))
  return asUtcMilliseconds({
    year: getCalendarYear(fields),
    month: Number(fields.month),
    day: Number(fields.day),
    hour: Number(fields.hour),
    minute: Number(fields.minute),
    second: Number(fields.second),
  })
}

function getCalendarYear(fields: Record<string, string>): number {
  const year = Number(fields.year)
  return fields.era === 'BC' ? 1 - year : year
}
