/**
 * Model checks for the browser half.
 *
 * The compiled Client bundle requires `react` / `react-dom` at module load, so
 * the test copies the bundle into a scratch directory with minimal stubs on the
 * resolution path; only the exported plain functions and the store are under
 * test. Run with `node test/model.test.mjs` after compiling the Client half.
 */

import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('..', import.meta.url)
const scratch = new URL('test/.runtime/', root)
rmSync(scratch, { recursive: true, force: true })
mkdirSync(new URL('node_modules/react/', scratch), { recursive: true })
mkdirSync(new URL('node_modules/react-dom/', scratch), { recursive: true })
writeFileSync(new URL('node_modules/react/package.json', scratch), '{"name":"react","version":"0.0.0","main":"index.js"}')
writeFileSync(
  new URL('node_modules/react/index.js', scratch),
  'module.exports={createElement:()=>({}),Fragment:{},useState(){},useEffect(){},useRef(){},useMemo(){},useId(){return ":r1:"},useSyncExternalStore(){}}',
)
writeFileSync(new URL('node_modules/react-dom/package.json', scratch), '{"name":"react-dom","version":"0.0.0","main":"index.js"}')
writeFileSync(new URL('node_modules/react-dom/index.js', scratch), 'module.exports={createPortal:()=>null}')
copyFileSync(new URL('build/client/client.js', root), new URL('client.cjs', scratch))

const require = createRequire(new URL('client.cjs', scratch))
const model = require('./client.cjs')

const {
  STORAGE_KEY,
  WINDOW_DAYS,
  MAX_ITEMS,
  addDays,
  activeCount,
  compareItems,
  createCalendarStore,
  decodeDocument,
  isDateKey,
  isTimeKey,
  parseItems,
  primaryItem,
  toDateKey,
  windowItems,
} = model

let checks = 0
function check(name, fn) {
  try {
    fn()
    checks += 1
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

function memoryStorage(initial) {
  const map = new Map(Object.entries(initial ?? {}))
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, value)
    },
    removeItem(key) {
      map.delete(key)
    },
    dump() {
      return map
    },
  }
}

function item(overrides) {
  return {
    id: overrides.id ?? 'id',
    title: overrides.title ?? 'Event',
    date: overrides.date ?? '2026-12-13',
    time: overrides.time,
    important: overrides.important ?? false,
    done: overrides.done ?? false,
  }
}

check('window is seven days', () => {
  assert.equal(WINDOW_DAYS, 7)
  assert.equal(MAX_ITEMS, 500)
  assert.equal(STORAGE_KEY, 'dsh-calendar-widget:items:v1')
})

check('local date key round-trips', () => {
  assert.equal(toDateKey(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(toDateKey(new Date(2026, 11, 13)), '2026-12-13')
})

check('date validation rejects impossible days and formats', () => {
  assert.equal(isDateKey('2024-02-29'), true)
  assert.equal(isDateKey('2026-02-29'), false)
  assert.equal(isDateKey('2026-13-01'), false)
  assert.equal(isDateKey('2026-1-1'), false)
  assert.equal(isDateKey(''), false)
  assert.equal(isTimeKey('09:05'), true)
  assert.equal(isTimeKey('24:00'), false)
  assert.equal(isTimeKey('9:05'), false)
})

check('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  assert.equal(addDays('2026-12-13', 6), '2026-12-19')
})

check('parseItems drops malformed records and keeps the envelope and bare arrays', () => {
  const raw = JSON.stringify({
    version: 1,
    items: [
      { id: 'a', title: '  Review PR  ', date: '2026-12-13', time: '09:30', important: true, done: false },
      { id: 'b', title: 'No date', date: 'nope' },
      { id: 'c', title: '', date: '2026-12-14' },
      { id: 'a', title: 'Duplicate', date: '2026-12-15' },
      { id: 'd', title: 'All day', date: '2026-12-14' },
      { id: 'e', title: 'Bad time', date: '2026-12-14', time: '9:00' },
    ],
  })
  const items = parseItems(raw)
  assert.deepEqual(items.map(entry => entry.id), ['a', 'd', 'e'])
  assert.equal(items[0].title, 'Review PR')
  assert.equal(items[2].time, undefined)
  assert.deepEqual(parseItems('[{"title":"Bare","date":"2026-12-13"}]').map(entry => entry.title), ['Bare'])
  assert.deepEqual(parseItems('not json'), [])
  assert.deepEqual(parseItems(null), [])
})

check('decodeDocument reports unreadable and partly invalid documents', () => {
  assert.deepEqual(decodeDocument(null), { items: [], corrupted: false, raw: null, failed: false })
  assert.equal(decodeDocument('not json').corrupted, true)
  assert.equal(decodeDocument('{}').corrupted, true)
  assert.equal(decodeDocument('{"items":42}').corrupted, true)
  const partial = decodeDocument(JSON.stringify({
    version: 1,
    items: [{ id: 'ok', title: 'Ok', date: '2026-12-13' }, null, { title: '', date: '2026-12-14' }],
  }))
  assert.equal(partial.corrupted, true)
  assert.deepEqual(partial.items.map(entry => entry.id), ['ok'])
  assert.equal(decodeDocument('{"items":[]}').corrupted, false)
})

check('ordering is day, important, timed, title', () => {
  const items = [
    item({ id: '1', title: 'Late', date: '2026-12-13', time: '18:00' }),
    item({ id: '2', title: 'Important late', date: '2026-12-13', time: '20:00', important: true }),
    item({ id: '3', title: 'All day', date: '2026-12-13' }),
    item({ id: '4', title: 'Tomorrow', date: '2026-12-14' }),
  ]
  assert.deepEqual(items.slice().sort(compareItems).map(entry => entry.id), ['2', '1', '3', '4'])
})

check('window items and active count are inclusive and skip completed', () => {
  const today = '2026-12-13'
  const items = [
    item({ id: 'today', date: today }),
    item({ id: 'last-day', date: '2026-12-19' }),
    item({ id: 'too-far', date: '2026-12-20' }),
    item({ id: 'past', date: '2026-12-12' }),
    item({ id: 'done', date: '2026-12-14', done: true }),
  ]
  assert.deepEqual(windowItems(items, today).map(entry => entry.id), ['today', 'done', 'last-day'])
  assert.equal(activeCount(items, today), 2)
})

check('primary item prefers today, then the nearest important event in the window', () => {
  const today = '2026-12-13'
  const items = [
    item({ id: 'done', date: today, important: true, done: true }),
    item({ id: 'timed', date: today, time: '09:00' }),
    item({ id: 'important', date: today, time: '11:00', important: true }),
    item({ id: 'past', date: '2026-12-12', important: true }),
    item({ id: 'far', date: '2026-12-20', important: true }),
  ]
  assert.equal(primaryItem(items, today)?.id, 'important')
  // A later important event outranks the nearest plain one only when today is empty.
  const later = [
    item({ id: 'plain', date: '2026-12-14' }),
    item({ id: 'featured', date: '2026-12-16', important: true }),
  ]
  assert.equal(primaryItem(later, today)?.id, 'featured')
  // Nothing inside the window means nothing to advertise.
  assert.equal(primaryItem([item({ id: 'x', date: '2026-12-20', important: true })], today), undefined)
  assert.equal(primaryItem([], today), undefined)
})

check('store persists, reloads, toggles, and removes', () => {
  const storage = memoryStorage()
  const store = createCalendarStore(storage)
  assert.deepEqual(store.getSnapshot(), { items: [], saveError: false, corrupted: false })

  const added = store.add({ title: '  Ship plugin ', date: '2026-12-13', time: '10:15', important: true })
  assert.ok(added)
  assert.equal(added.title, 'Ship plugin')
  assert.equal(store.getSnapshot().items.length, 1)

  const saved = JSON.parse([...storage.dump().values()][0])
  assert.equal(saved.version, 1)
  assert.equal(saved.items[0].title, 'Ship plugin')
  assert.equal(saved.items[0].done, false)

  const reopened = createCalendarStore(storage)
  assert.deepEqual(reopened.getSnapshot().items.map(entry => entry.id), [added.id])

  store.toggle(added.id)
  assert.equal(store.getSnapshot().items[0].done, true)
  store.toggle(added.id, true)
  assert.equal(store.getSnapshot().items[0].done, true)
  store.toggle(added.id, false)
  assert.equal(store.getSnapshot().items[0].done, false)

  assert.equal(store.remove('missing'), false)
  assert.equal(store.remove(added.id), true)
  assert.equal(store.getSnapshot().items.length, 0)
  assert.equal(createCalendarStore(storage).getSnapshot().items.length, 0)
})

check('store keeps records another tab wrote', () => {
  const storage = memoryStorage()
  const first = createCalendarStore(storage)
  const second = createCalendarStore(storage)
  const fromSecond = second.add({ title: 'From second', date: '2026-12-13', important: false })
  assert.ok(fromSecond)
  // First still has its old empty snapshot, but its write must re-read storage.
  const fromFirst = first.add({ title: 'From first', date: '2026-12-14', important: false })
  assert.ok(fromFirst)
  const titles = createCalendarStore(storage).getSnapshot().items.map(entry => entry.title)
  assert.deepEqual(titles, ['From second', 'From first'])

  first.toggle(fromSecond.id, true)
  const toggled = createCalendarStore(storage).getSnapshot().items.find(entry => entry.id === fromSecond.id)
  assert.equal(toggled.done, true)
})

check('store reports and backs up unreadable data before rewriting', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{"broken":' })
  const store = createCalendarStore(storage)
  assert.equal(store.getSnapshot().corrupted, true)
  assert.equal(store.getSnapshot().saveError, false)
  assert.equal(store.getSnapshot().items.length, 0)

  assert.ok(store.add({ title: 'Recovered', date: '2026-12-13', important: false }))
  assert.equal(store.getSnapshot().corrupted, false)
  assert.equal(storage.getItem(`${STORAGE_KEY}:corrupt-backup`), '{"broken":')
  assert.deepEqual(store.getSnapshot().items.map(entry => entry.title), ['Recovered'])
})

check('store rejects invalid input and reports a failed write', () => {
  const storage = memoryStorage()
  const store = createCalendarStore(storage)
  assert.equal(store.add({ title: '   ', date: '2026-12-13', important: false }), undefined)
  assert.equal(store.add({ title: 'Bad date', date: '2026-02-30', important: false }), undefined)

  const readOnly = {
    getItem: () => null,
    setItem() {
      throw new Error('quota')
    },
    removeItem() {},
  }
  const failing = createCalendarStore(readOnly)
  assert.ok(failing.add({ title: 'Unsaved', date: '2026-12-13', important: false }))
  assert.equal(failing.getSnapshot().items.length, 1)
  assert.equal(failing.getSnapshot().saveError, true)

  const memoryOnly = createCalendarStore(undefined)
  assert.ok(memoryOnly.add({ title: 'Memory', date: '2026-12-13', important: false }))
  assert.equal(memoryOnly.getSnapshot().saveError, true)
})

check('store enforces the event cap', () => {
  const store = createCalendarStore(memoryStorage())
  for (let index = 0; index < MAX_ITEMS; index += 1) {
    assert.ok(store.add({ title: `Event ${index}`, date: '2026-12-13', important: false }))
  }
  assert.equal(store.add({ title: 'Overflow', date: '2026-12-13', important: false }), undefined)
  assert.equal(store.getSnapshot().items.length, MAX_ITEMS)
})

check('store notifies subscribers and reload picks up another tab', () => {
  const storage = memoryStorage()
  const store = createCalendarStore(storage)
  let calls = 0
  const unsubscribe = store.subscribe(() => {
    calls += 1
  })
  store.add({ title: 'A', date: '2026-12-13', important: false })
  assert.equal(calls, 1)
  const other = createCalendarStore(storage)
  other.add({ title: 'B', date: '2026-12-14', important: false })
  store.reload()
  assert.equal(store.getSnapshot().items.length, 2)
  assert.equal(calls, 2)
  unsubscribe()
  store.add({ title: 'C', date: '2026-12-15', important: false })
  assert.equal(calls, 2)
})

console.log(`model checks passed (${checks})`)
