// One Node process per revision and server zone. Only observed starts leave this adapter.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mock } from 'node:test'

const side = process.argv[2]
if (!['base', 'head'].includes(side)) throw new Error('Unknown revision')
const root = resolve('.cache', side, 'packages')
const requests = JSON.parse(readFileSync(0, 'utf8'))
if (Intl.DateTimeFormat().resolvedOptions().timeZone !== process.env.TZ) {
  throw new Error('The selected process time zone is unavailable')
}
const { outputFiles } = await build({
  stdin: {
    contents: [
      'import dayjs from "@calcom/dayjs";',
      'import { buildDateRanges } from "./date-ranges.ts";',
      'import getSlots from "./slots.ts";',
      'export {dayjs, buildDateRanges, getSlots};',
    ].join('\n'),
    resolveDir: resolve(root, 'features/schedules/lib'), loader: 'ts'
  },
  alias: {
    '@calcom/dayjs': resolve(root, 'dayjs/index.ts'),
    '@calcom/lib/dayjs': resolve(root, 'lib/dayjs/index.ts'),
    '@calcom/lib/sentryWrapper': resolve('offline-reporting.ts')
  },
  write: false, bundle: true, platform: 'node', format: 'cjs'
})
const clock = hhmm => new Date('1970-01-01T' + hhmm + ':00Z')
const starts = {}
mock.timers.enable({apis:['Date'],now:Date.parse('2027-01-04T12:00:00Z')})
try {
  const { writeFileSync, unlinkSync } = await import('node:fs')
  const bundle = resolve('.cache', side + '-' + process.pid + '.cjs')
  writeFileSync(bundle, outputFiles[0].contents, {flag:'wx'})
  try {
    const {dayjs, buildDateRanges, getSlots} = createRequire(import.meta.url)(bundle)
    for (const {id, date, zone, opens, closes, slot_minutes, from, to} of requests) {
      if (new Date(date + 'T00:00:00Z').getUTCDay() !== 0) throw new Error('Expected a Sunday')
      const dateFrom = dayjs.utc(from)
      const {dateRanges} = buildDateRanges({
        dateFrom, dateTo: dayjs.utc(to), timeZone: zone, travelSchedules: [],
        availability: [{days:[0], startTime:clock(opens), endTime:clock(closes)}]
      })
      const slots = getSlots({
        inviteeDate:dateFrom.tz(zone), dateRanges, eventLength:slot_minutes,
        frequency:slot_minutes, minimumBookingNotice:0, showOptimizedSlots:false
      })
      starts[id] = slots.map(slot => slot.time.toISOString())
    }
  } finally {
    unlinkSync(bundle)
  }
} finally {
  mock.timers.reset()
}
console.log(JSON.stringify(starts))
