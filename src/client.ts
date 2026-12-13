/**
 * dsh-calendar-widget — browser half.
 *
 * A resident calendar in the Session header's right-aligned utilities
 * (`conversation.session.header.utilities`, DSH 0.2.2-rc.5), directly left of
 * the header's overflow menu and beside the subagent/Schedule utilities. The
 * trigger summarizes today's or the nearest important event in the next seven
 * days; the popover lists those days, adds events, toggles completion, and
 * deletes them.
 *
 * State is one JSON document in `localStorage` (key `STORAGE_KEY`). That is the
 * persistence surface available to an installed Client bundle: `ctx.remote`
 * only carries generated namespaces of shipped assemblies, and `host.call` is
 * exclusive to dynamic Cordis packages. The document is validated on every
 * load; unreadable or partly invalid data is reported instead of silently
 * replaced, and its raw text is backed up before the first rewrite. A `storage`
 * window listener keeps several tabs of the same origin in sync, and every
 * write re-reads the stored document first so one tab does not drop another
 * tab's records. A rejected write (quota, private mode) is surfaced on the
 * trigger and in the popover instead of being lost silently.
 */

import * as React from 'react'
import { createPortal } from 'react-dom'

const {
  createElement: h,
  Fragment,
  useState,
  useEffect,
  useRef,
  useMemo,
  useId,
  useSyncExternalStore,
} = React

/** Locale namespace owned by this plugin. */
const NS = 'calendar-widget'

/** Browser-storage key of the calendar document. */
export const STORAGE_KEY = 'dsh-calendar-widget:items:v1'

/** How many days the widget covers, today included. */
export const WINDOW_DAYS = 7

/** Upper bound on stored events, so one origin cannot grow unbounded. */
export const MAX_ITEMS = 500

/** Popover geometry. */
const PANEL_WIDTH = 360
const PANEL_MAX_HEIGHT = 460
const PANEL_MARGIN = 16

/* ------------------------------------------------------------------------- */
/* Model                                                                      */
/* ------------------------------------------------------------------------- */

/** One calendar event, exactly as stored. */
export interface CalendarItem {
  readonly id: string
  readonly title: string
  /** Local calendar day, `YYYY-MM-DD`. */
  readonly date: string
  /** Local wall-clock time, `HH:mm`, when the event is timed. */
  readonly time?: string
  readonly important: boolean
  readonly done: boolean
}

/** The value the widget renders from; identity changes only on commit. */
export interface CalendarSnapshot {
  readonly items: readonly CalendarItem[]
  /** True while a write is failing (quota, private mode, no storage). */
  readonly saveError: boolean
  /** True when the stored document could not be read completely. */
  readonly corrupted: boolean
}

/** The minimal browser-storage surface the store needs (also faked in tests). */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** The store the badge and the popover share. */
export interface CalendarStore {
  readonly key: string
  subscribe(listener: () => void): () => void
  getSnapshot(): CalendarSnapshot
  reload(): void
  add(input: { title: string; date: string; time?: string; important: boolean }): CalendarItem | undefined
  toggle(id: string, done?: boolean): void
  remove(id: string): boolean
}

/** One decoded storage document. */
export interface DecodedDocument {
  readonly items: CalendarItem[]
  /** Some or all stored text could not be read as events. */
  readonly corrupted: boolean
  /** Raw stored text, kept for a backup before the first rewrite. */
  readonly raw: string | null
  /** The storage read itself threw. */
  readonly failed: boolean
}

/** Translate function bound to this plugin's locale namespace. */
export type Translate = (key: string, params?: Record<string, string | number>) => string

function makeId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  return `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** @returns the local calendar day of `date` as `YYYY-MM-DD`. */
export function toDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** @returns the parsed local midnight, or undefined for a malformed day. */
export function parseDateKey(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined
  return date
}

/** @returns whether `value` is a real calendar day in `YYYY-MM-DD`. */
export function isDateKey(value: string): boolean {
  return parseDateKey(value) !== undefined
}

/** @returns whether `value` is a 24-hour `HH:mm` time. */
export function isTimeKey(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

/** @returns `key` shifted by `days` local calendar days. */
export function addDays(key: string, days: number): string {
  const date = parseDateKey(key)
  if (!date) return key
  date.setDate(date.getDate() + days)
  return toDateKey(date)
}

/** Display order: day, important first, timed before all-day, then title. */
export function compareItems(left: CalendarItem, right: CalendarItem): number {
  if (left.date !== right.date) return left.date < right.date ? -1 : 1
  if (left.important !== right.important) return left.important ? -1 : 1
  const leftTime = left.time ?? '99:99'
  const rightTime = right.time ?? '99:99'
  if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1
  return left.title.localeCompare(right.title)
}

/** @returns whether `item` belongs to the inclusive `days`-day window. */
export function inWindow(item: CalendarItem, today: string, days = WINDOW_DAYS): boolean {
  return item.date >= today && item.date <= addDays(today, days - 1)
}

/** @returns every event in the window, completed ones included, in display order. */
export function windowItems(
  items: readonly CalendarItem[],
  today: string,
  days = WINDOW_DAYS,
): CalendarItem[] {
  return items.filter(item => inWindow(item, today, days)).slice().sort(compareItems)
}

/** @returns how many unfinished events the next `days` days hold. */
export function activeCount(
  items: readonly CalendarItem[],
  today: string,
  days = WINDOW_DAYS,
): number {
  return items.filter(item => !item.done && inWindow(item, today, days)).length
}

/**
 * The event the compact trigger summarizes: today's unfinished events first
 * (important first), then the nearest important unfinished event in the
 * window, then the nearest unfinished event. The result is always inside the
 * window, so the trigger never advertises an event the popover cannot show.
 */
export function primaryItem(
  items: readonly CalendarItem[],
  today: string,
  days = WINDOW_DAYS,
): CalendarItem | undefined {
  const active = items.filter(item => !item.done && inWindow(item, today, days))
  const todays = active.filter(item => item.date === today).sort(compareItems)
  if (todays.length) return todays[0]
  const important = active.filter(item => item.important).sort(compareItems)
  if (important.length) return important[0]
  return active.sort(compareItems)[0]
}

/** Normalize one unknown stored record, or drop it. */
function normalizeItem(value: unknown): CalendarItem | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title.trim() : ''
  const date = typeof record.date === 'string' ? record.date.trim() : ''
  if (!title || !isDateKey(date)) return undefined
  const time = typeof record.time === 'string' && isTimeKey(record.time) ? record.time : undefined
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : makeId()
  return {
    id,
    title: title.slice(0, 160),
    date,
    time,
    important: record.important === true,
    done: record.done === true,
  }
}

function normalizeList(list: readonly unknown[]): { items: CalendarItem[]; dropped: number } {
  const items: CalendarItem[] = []
  const seen = new Set<string>()
  let dropped = 0
  for (const candidate of list) {
    if (items.length >= MAX_ITEMS) break
    const item = normalizeItem(candidate)
    if (!item) {
      dropped += 1
      continue
    }
    if (seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  return { items: items.sort(compareItems), dropped }
}

/**
 * Decode one raw document without throwing. Accepts both the current
 * `{ version, items }` envelope and a bare array; invalid records are counted
 * so the UI can report incomplete data instead of showing an innocent empty
 * calendar.
 */
export function decodeDocument(raw: string | null): DecodedDocument {
  if (!raw) return { items: [], corrupted: false, raw, failed: false }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { items: [], corrupted: true, raw, failed: false }
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? (parsed as { items?: unknown }).items
      : undefined
  if (!Array.isArray(list)) return { items: [], corrupted: true, raw, failed: false }
  const { items, dropped } = normalizeList(list)
  return { items, corrupted: dropped > 0, raw, failed: false }
}

/** @returns only the decoded events; see {@link decodeDocument}. */
export function parseItems(raw: string | null): CalendarItem[] {
  return decodeDocument(raw).items
}

function readDocument(storage: KeyValueStorage | undefined, key: string): DecodedDocument {
  if (!storage) return { items: [], corrupted: false, raw: null, failed: false }
  try {
    return decodeDocument(storage.getItem(key))
  } catch {
    return { items: [], corrupted: false, raw: null, failed: true }
  }
}

/**
 * Create the calendar store over a browser-storage facade.
 *
 * Every mutation re-reads the stored document first, applies its change to that
 * authoritative set, and writes the result back, so one tab's write keeps the
 * records another tab added since this tab's last read.
 * @param storage - the origin's storage, or undefined when it is unavailable.
 * @param key - document key; defaults to {@link STORAGE_KEY}.
 * @returns the store the UI subscribes to.
 */
export function createCalendarStore(
  storage: KeyValueStorage | undefined,
  key: string = STORAGE_KEY,
): CalendarStore {
  const listeners = new Set<() => void>()
  const initial = readDocument(storage, key)
  let snapshot: CalendarSnapshot = {
    items: initial.items,
    saveError: initial.failed,
    corrupted: initial.corrupted,
  }

  const publish = (items: readonly CalendarItem[], saveError: boolean, corrupted: boolean): void => {
    snapshot = { items, saveError, corrupted }
    for (const listener of listeners) listener()
  }

  const persist = (items: readonly CalendarItem[]): boolean => {
    if (!storage) return false
    try {
      storage.setItem(key, JSON.stringify({ version: 1, items }))
      return true
    } catch {
      return false
    }
  }

  /**
   * Apply one change to the latest stored document and publish the result.
   * @param change - returns the next list, or null to leave everything as is.
   * @returns the published list, or null when the change was refused.
   */
  const commit = (change: (base: readonly CalendarItem[]) => CalendarItem[] | null): CalendarItem[] | null => {
    const latest = readDocument(storage, key)
    const base = latest.failed || latest.corrupted ? snapshot.items : latest.items
    const next = change(base)
    if (next === null) return null
    const sorted = next.slice().sort(compareItems)
    // Keep the unreadable text once before replacing it with a clean document.
    if (latest.corrupted && latest.raw && storage) {
      try {
        storage.setItem(`${key}:corrupt-backup`, latest.raw)
      } catch {
        // The banner still reports the unreadable document.
      }
    }
    const saved = persist(sorted)
    publish(sorted, !saved, saved ? false : latest.corrupted || snapshot.corrupted)
    return sorted
  }

  return {
    key,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot() {
      return snapshot
    },
    reload() {
      const document = readDocument(storage, key)
      if (document.failed) {
        publish(snapshot.items, true, snapshot.corrupted)
        return
      }
      // A failed write stays reported until a later write succeeds.
      publish(document.items, snapshot.saveError, document.corrupted)
    },
    add(input) {
      const title = input.title.trim()
      if (!title || !isDateKey(input.date)) return undefined
      const item: CalendarItem = {
        id: makeId(),
        title: title.slice(0, 160),
        date: input.date,
        time: input.time && isTimeKey(input.time) ? input.time : undefined,
        important: input.important === true,
        done: false,
      }
      const result = commit(base => (base.length >= MAX_ITEMS ? null : [...base, item]))
      return result ? item : undefined
    },
    toggle(id, done) {
      commit((base) => {
        let changed = false
        const next = base.map((item) => {
          if (item.id !== id) return item
          const nextDone = done === undefined ? !item.done : done
          if (nextDone === item.done) return item
          changed = true
          return { ...item, done: nextDone }
        })
        return changed ? next : null
      })
    },
    remove(id) {
      return commit((base) => {
        const next = base.filter(item => item.id !== id)
        return next.length === base.length ? null : next
      }) !== null
    },
  }
}

/* ------------------------------------------------------------------------- */
/* Locale                                                                     */
/* ------------------------------------------------------------------------- */

type Dictionary = Record<string, string>

const en: Dictionary = {
  'trigger.aria': 'Calendar: {title} ({when})',
  'trigger.empty': 'Calendar: no events in the next 7 days',
  'trigger.attention': 'storage needs attention',
  'empty.label': 'Calendar',
  'panel.title': 'Calendar',
  'panel.subtitle': 'Next 7 days',
  'panel.close': 'Close calendar',
  'panel.empty': 'No events in the next 7 days. Add one below.',
  'storage.error': 'Changes cannot be saved: browser storage is unavailable.',
  'storage.corrupted': 'Stored events could not be read completely. The raw text is kept before new changes replace it.',
  'day.today': 'Today',
  'day.tomorrow': 'Tomorrow',
  'day.monthDay': '{month}/{day}',
  'row.allDay': 'All day',
  'row.important': 'Important',
  'row.markDone': 'Mark {title} as done',
  'row.markUndone': 'Mark {title} as not done',
  'delete.aria': 'Delete {title}',
  'form.titlePlaceholder': 'Event title',
  'form.title': 'Event title',
  'form.date': 'Event date',
  'form.time': 'Event time (optional)',
  'form.important': 'Important',
  'form.submit': 'Add',
  'form.titleRequired': 'Enter a title for the event.',
  'form.dateRequired': 'Choose a valid date.',
  'form.dateWindow': 'Choose a date within the next 7 days.',
  'form.timeInvalid': 'Enter a time as HH:MM, or leave it empty.',
  'form.limit': 'The calendar is full (500 events). Delete one first.',
  'status.added': 'Added {title}.',
  'status.done': 'Completed {title}.',
  'status.reopened': 'Reopened {title}.',
  'status.deleted': 'Deleted {title}.',
}

const zh: Dictionary = {
  'trigger.aria': '日历：{title}（{when}）',
  'trigger.empty': '日历：未来 7 天没有事项',
  'trigger.attention': '本地存储需要检查',
  'empty.label': '日历',
  'panel.title': '日历事项',
  'panel.subtitle': '未来 7 天',
  'panel.close': '关闭日历',
  'panel.empty': '未来 7 天没有事项，可以在下方添加。',
  'storage.error': '无法保存：浏览器本地存储不可用。',
  'storage.corrupted': '存储的事项未能全部读取；新的修改覆盖前会先保留原始内容。',
  'day.today': '今天',
  'day.tomorrow': '明天',
  'day.monthDay': '{month} 月 {day} 日',
  'row.allDay': '全天',
  'row.important': '重要',
  'row.markDone': '把「{title}」标记为完成',
  'row.markUndone': '把「{title}」标记为未完成',
  'delete.aria': '删除「{title}」',
  'form.titlePlaceholder': '事项标题',
  'form.title': '事项标题',
  'form.date': '事项日期',
  'form.time': '时间（可选）',
  'form.important': '重要',
  'form.submit': '添加',
  'form.titleRequired': '请输入事项标题。',
  'form.dateRequired': '请选择有效日期。',
  'form.dateWindow': '请选择未来 7 天内的日期。',
  'form.timeInvalid': '时间格式为 HH:MM，也可以留空。',
  'form.limit': '日历已满（500 条），请先删除一条。',
  'status.added': '已添加「{title}」。',
  'status.done': '已完成「{title}」。',
  'status.reopened': '已重新打开「{title}」。',
  'status.deleted': '已删除「{title}」。',
}

/** All baseline locales are registered; untranslated ones fall back to English copy. */
const dictionaries = {
  en,
  zh,
  ja: en,
  es: en,
  fr: en,
  de: en,
  ru: en,
  pt: en,
}

/* ------------------------------------------------------------------------- */
/* Client context (surface used by this plugin)                               */
/* ------------------------------------------------------------------------- */

interface SlotRegistration {
  name: string
  id: string
  order?: number
}

/** The restricted Cordis context handed to an installed Client plugin. */
export interface ClientContext {
  effect(callback: () => (() => void) | void, label?: string): () => void
  slots: {
    inject(key: string, callback: () => (() => void) | void): () => void
    register(options: SlotRegistration, component: (props: Record<string, unknown>) => unknown): () => void
  }
  locale: {
    register(ns: string, dicts: Record<string, Dictionary>): () => void
    bind(ns: string): Translate
  }
}

/* ------------------------------------------------------------------------- */
/* Styles                                                                     */
/* ------------------------------------------------------------------------- */

const CSS = `
.dshcw-root, .dshcw-root *, .dshcw-pop, .dshcw-pop * { box-sizing: border-box; }
.dshcw-root { position: relative; display: inline-flex; align-items: center; }
.dshcw-trigger {
  display: inline-flex; align-items: center; gap: 6px;
  height: 28px; max-width: 240px; padding: 0 9px;
  border: 0; border-radius: 999px; background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 1; cursor: pointer;
}
.dshcw-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshcw-trigger[aria-expanded='true'] { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshcw-trigger:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.dshcw-glyph { flex: none; }
.dshcw-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshcw-label-empty { color: var(--dsw-alias-label-secondary); }
.dshcw-time { flex: none; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dshcw-alert {
  position: absolute; top: -1px; right: -1px;
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary);
}
.dshcw-badge {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px;
  background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary-inverted);
  font-size: 11px; font-weight: 600; line-height: 1;
}
.dshcw-pop {
  position: fixed; z-index: 120; box-sizing: border-box;
  display: flex; flex-direction: column;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-bg-overlay);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
}
.dshcw-pop:focus { outline: none; }
.dshcw-pophead { display: flex; align-items: center; gap: 8px; padding: 12px 8px 6px 14px; }
.dshcw-poptitle { font-size: 13px; font-weight: 600; }
.dshcw-popsub { flex: 1; min-width: 0; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dshcw-iconbtn {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 15px; line-height: 1; cursor: pointer;
}
.dshcw-iconbtn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshcw-iconbtn:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.dshcw-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 0 6px 6px; }
.dshcw-empty { margin: 10px 8px 16px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshcw-warn { margin: 0; padding: 8px 14px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-2); }
.dshcw-day { margin: 8px 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.02em; color: var(--dsw-alias-label-secondary); }
.dshcw-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
.dshcw-row { display: flex; align-items: flex-start; gap: 10px; padding: 6px 8px; border-radius: var(--dsw-radius-md, 12px); }
.dshcw-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshcw-check { flex: none; width: 15px; height: 15px; margin: 3px 0 0; accent-color: var(--dsw-alias-state-business-primary); cursor: pointer; }
.dshcw-rowbody { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dshcw-rowtitle { display: flex; align-items: baseline; gap: 5px; font-size: 13px; line-height: 17px; overflow-wrap: anywhere; }
.dshcw-dot { flex: none; color: var(--dsw-alias-state-warn-primary); font-size: 9px; line-height: 1; }
.dshcw-rowtext { min-width: 0; }
.dshcw-rowmeta {
  display: flex; align-items: center; gap: 6px;
  font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.dshcw-tag {
  padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-warn-primary); font-size: 11px; line-height: 16px;
}
.dshcw-done .dshcw-rowtext { text-decoration: line-through; color: var(--dsw-alias-label-secondary); }
.dshcw-done .dshcw-rowmeta { opacity: 0.7; }
.dshcw-delete { align-self: center; }
.dshcw-delete:hover { color: var(--dsw-alias-state-error-primary); }
.dshcw-form {
  flex: none; display: flex; flex-direction: column; gap: 8px;
  padding: 10px 12px 12px; border-top: 1px solid var(--dsw-alias-border-l1);
}
.dshcw-formline { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.dshcw-input {
  height: 30px; min-width: 0; padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md, 12px);
  background: transparent; color: inherit; font: inherit; font-size: 12px;
}
.dshcw-input:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.dshcw-input[type='date'] { flex: none; width: 120px; }
.dshcw-timeinput { flex: none; width: 88px; }
.dshcw-grow { flex: 1 1 100%; }
.dshcw-important { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dshcw-add {
  margin-left: auto; height: 30px; padding: 0 14px; border: 0; border-radius: 999px;
  background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary-inverted);
  font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.dshcw-add:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.dshcw-error { margin: 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-state-error-primary); }
.dshcw-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
@container (max-width: 560px) {
  .dshcw-label, .dshcw-time { display: none; }
  .dshcw-trigger { padding: 0 6px; }
}
`

/* ------------------------------------------------------------------------- */
/* View                                                                       */
/* ------------------------------------------------------------------------- */

interface PanelPosition {
  left: number
  top: number
  width: number
  maxHeight: number
}

interface BadgeProps {
  store: CalendarStore
  t: Translate
}

interface KeyLikeEvent {
  key: string
  shiftKey?: boolean
  preventDefault(): void
  stopPropagation(): void
}

interface SubmitLikeEvent {
  preventDefault(): void
}

interface InputLikeEvent {
  target: { value: string; checked: boolean }
}

interface FormError {
  field: 'title' | 'date' | 'time' | 'form'
  message: string
}

function dayLabel(date: string, today: string, t: Translate): string {
  if (date === today) return t('day.today')
  if (date === addDays(today, 1)) return t('day.tomorrow')
  const parsed = parseDateKey(date)
  return parsed ? t('day.monthDay', { month: parsed.getMonth() + 1, day: parsed.getDate() }) : date
}

/** @returns the compact "when" text of one event for the trigger. */
function triggerWhen(item: CalendarItem, today: string, t: Translate): string {
  const parts: string[] = []
  if (item.date !== today) parts.push(dayLabel(item.date, today, t))
  if (item.time) parts.push(item.time)
  else if (item.date === today) parts.push(t('row.allDay'))
  return parts.join(' ')
}

function placePanel(rect: DOMRect): PanelPosition {
  const width = Math.min(PANEL_WIDTH, Math.max(200, window.innerWidth - PANEL_MARGIN * 2))
  const left = Math.max(PANEL_MARGIN, Math.min(rect.right - width, window.innerWidth - width - PANEL_MARGIN))
  const below = window.innerHeight - rect.bottom - PANEL_MARGIN - 8
  const above = rect.top - PANEL_MARGIN - 8
  if (below >= 280 || below >= above) {
    return {
      left,
      top: rect.bottom + 8,
      width,
      maxHeight: Math.max(220, Math.min(PANEL_MAX_HEIGHT, below)),
    }
  }
  const maxHeight = Math.max(220, Math.min(PANEL_MAX_HEIGHT, above))
  return { left, top: Math.max(PANEL_MARGIN, rect.top - 8 - maxHeight), width, maxHeight }
}

function CalendarGlyph() {
  return h(
    'svg',
    {
      viewBox: '0 0 16 16',
      width: 16,
      height: 16,
      className: 'dshcw-glyph',
      'aria-hidden': true,
      focusable: 'false',
    },
    h('rect', {
      x: 2.25,
      y: 3.25,
      width: 11.5,
      height: 10.25,
      rx: 2.25,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
    }),
    h('path', {
      d: 'M2.25 6.5h11.5M5.5 2.25v2.5M10.5 2.25v2.5',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinecap: 'round',
    }),
    h('circle', { cx: 5.5, cy: 9.25, r: 0.85, fill: 'currentColor' }),
  )
}

/** Focusable descendants of the dialog, in tab order. */
function focusablesOf(panel: HTMLElement): HTMLElement[] {
  const found = panel.querySelectorAll<HTMLElement>('button, input, [href], [tabindex]:not([tabindex="-1"])')
  return Array.from(found).filter(element => !element.hasAttribute('disabled'))
}

function CalendarBadge({ store, t }: BadgeProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [now, setNow] = useState(() => new Date())
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PanelPosition | undefined>(undefined)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftDate, setDraftDate] = useState(() => toDateKey(new Date()))
  const [draftTime, setDraftTime] = useState('')
  const [draftImportant, setDraftImportant] = useState(false)
  const [formError, setFormError] = useState<FormError | undefined>(undefined)
  const [announcement, setAnnouncement] = useState('')
  const errorId = `dshcw-error-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const dateRef = useRef<HTMLInputElement | null>(null)
  const timeRef = useRef<HTMLInputElement | null>(null)

  // Refresh the calendar day when midnight passes, without re-rendering every
  // minute: a same-day tick returns the previous Date reference.
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(current => (toDateKey(current) === toDateKey(new Date()) ? current : new Date()))
    }, 30_000)
    return () => {
      clearInterval(timer)
    }
  }, [])

  const today = toDateKey(now)
  const maxDate = addDays(today, WINDOW_DAYS - 1)
  const items = snapshot.items
  const visible = useMemo(() => windowItems(items, today), [items, today])
  const count = useMemo(() => activeCount(items, today), [items, today])
  const primary = useMemo(() => primaryItem(items, today), [items, today])

  // A page left open across midnight must not keep offering yesterday.
  useEffect(() => {
    setDraftDate(current => (current < today ? today : current))
  }, [today])

  const groups = useMemo(() => {
    const byDay = new Map<string, CalendarItem[]>()
    for (const item of visible) {
      const bucket = byDay.get(item.date)
      if (bucket) bucket.push(item)
      else byDay.set(item.date, [item])
    }
    return Array.from(byDay.entries()).map(([date, entries]) => ({ date, items: entries }))
  }, [visible])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onResize = (): void => {
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  // Move focus into the dialog so Escape and Tab work; the list comes before
  // the form in DOM order, so the panel container is the natural entry point.
  useEffect(() => {
    if (!open) return
    panelRef.current?.focus()
  }, [open])

  const closePanel = (restoreFocus: boolean): void => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  const openPanel = (): void => {
    const trigger = triggerRef.current
    if (!trigger) return
    setPosition(placePanel(trigger.getBoundingClientRect()))
    setOpen(true)
  }

  const onTogglePanel = (): void => {
    if (open) closePanel(true)
    else openPanel()
  }

  const onPanelKeyDown = (event: KeyLikeEvent): void => {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closePanel(true)
      return
    }
    if (event.key !== 'Tab') return
    const panel = panelRef.current
    if (!panel) return
    const focusables = focusablesOf(panel)
    if (!focusables.length) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const failForm = (field: FormError['field'], message: string): void => {
    setFormError({ field, message })
  }

  const onSubmit = (event: SubmitLikeEvent): void => {
    event.preventDefault()
    const title = draftTitle.trim()
    if (!title) {
      failForm('title', t('form.titleRequired'))
      titleRef.current?.focus()
      return
    }
    if (!isDateKey(draftDate)) {
      failForm('date', t('form.dateRequired'))
      dateRef.current?.focus()
      return
    }
    if (draftDate < today || draftDate > maxDate) {
      failForm('date', t('form.dateWindow'))
      dateRef.current?.focus()
      return
    }
    if (draftTime && !isTimeKey(draftTime)) {
      failForm('time', t('form.timeInvalid'))
      timeRef.current?.focus()
      return
    }
    const added = store.add({
      title,
      date: draftDate,
      time: draftTime || undefined,
      important: draftImportant,
    })
    if (!added) {
      failForm('form', t('form.limit'))
      return
    }
    setDraftTitle('')
    setDraftTime('')
    setDraftImportant(false)
    setFormError(undefined)
    setAnnouncement(t('status.added', { title }))
    titleRef.current?.focus()
  }

  const attention = snapshot.saveError || snapshot.corrupted
  const when = primary ? triggerWhen(primary, today, t) : ''
  const baseLabel = primary
    ? t('trigger.aria', { title: primary.title, when })
    : t('trigger.empty')
  const triggerLabel = attention ? `${baseLabel} — ${t('trigger.attention')}` : baseLabel

  const renderRow = (item: CalendarItem) =>
    h(
      'li',
      { key: item.id, className: item.done ? 'dshcw-row dshcw-done' : 'dshcw-row' },
      h('input', {
        type: 'checkbox',
        className: 'dshcw-check',
        checked: item.done,
        'aria-label': t(item.done ? 'row.markUndone' : 'row.markDone', { title: item.title }),
        onChange: () => {
          const nextDone = !item.done
          store.toggle(item.id, nextDone)
          setAnnouncement(t(nextDone ? 'status.done' : 'status.reopened', { title: item.title }))
        },
      }),
      h(
        'div',
        { className: 'dshcw-rowbody' },
        h(
          'span',
          { className: 'dshcw-rowtitle' },
          item.important ? h('span', { className: 'dshcw-dot', 'aria-hidden': true }, '●') : null,
          h('span', { className: 'dshcw-rowtext' }, item.title),
        ),
        h(
          'span',
          { className: 'dshcw-rowmeta' },
          h('span', null, item.time ?? t('row.allDay')),
          item.important ? h('span', { className: 'dshcw-tag' }, t('row.important')) : null,
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dshcw-iconbtn dshcw-delete',
          'aria-label': t('delete.aria', { title: item.title }),
          title: t('delete.aria', { title: item.title }),
          onClick: () => {
            if (store.remove(item.id)) setAnnouncement(t('status.deleted', { title: item.title }))
            panelRef.current?.focus()
          },
        },
        '×',
      ),
    )

  const panel =
    open && position
      ? createPortal(
          h(
            'div',
            {
              ref: panelRef,
              className: 'dshcw-pop',
              role: 'dialog',
              tabIndex: -1,
              'aria-label': t('panel.title'),
              style: {
                left: `${position.left}px`,
                top: `${position.top}px`,
                width: `${position.width}px`,
                maxHeight: `${position.maxHeight}px`,
              },
              onKeyDown: onPanelKeyDown,
            },
            h(
              'div',
              { className: 'dshcw-pophead' },
              h('span', { className: 'dshcw-poptitle' }, t('panel.title')),
              h('span', { className: 'dshcw-popsub' }, t('panel.subtitle')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dshcw-iconbtn',
                  'aria-label': t('panel.close'),
                  title: t('panel.close'),
                  onClick: () => closePanel(true),
                },
                '×',
              ),
            ),
            snapshot.saveError
              ? h('p', { className: 'dshcw-warn', role: 'status' }, t('storage.error'))
              : null,
            snapshot.corrupted
              ? h('p', { className: 'dshcw-warn', role: 'status' }, t('storage.corrupted'))
              : null,
            h(
              'div',
              { className: 'dshcw-scroll' },
              groups.length === 0
                ? h('p', { className: 'dshcw-empty' }, t('panel.empty'))
                : groups.map(group =>
                    h(
                      'section',
                      { key: group.date, className: 'dshcw-group', 'aria-label': dayLabel(group.date, today, t) },
                      h('h3', { className: 'dshcw-day' }, dayLabel(group.date, today, t)),
                      h('ul', { className: 'dshcw-rows' }, group.items.map(renderRow)),
                    ),
                  ),
            ),
            h(
              'form',
              { className: 'dshcw-form', onSubmit, noValidate: true },
              h(
                'div',
                { className: 'dshcw-formline' },
                h('input', {
                  ref: titleRef,
                  className: 'dshcw-input dshcw-grow',
                  type: 'text',
                  value: draftTitle,
                  maxLength: 160,
                  placeholder: t('form.titlePlaceholder'),
                  'aria-label': t('form.title'),
                  'aria-invalid': formError?.field === 'title' ? true : undefined,
                  'aria-describedby': formError?.field === 'title' ? errorId : undefined,
                  onChange: (event: InputLikeEvent) => {
                    setDraftTitle(event.target.value)
                    setFormError(undefined)
                  },
                }),
              ),
              h(
                'div',
                { className: 'dshcw-formline' },
                h('input', {
                  ref: dateRef,
                  className: 'dshcw-input',
                  type: 'date',
                  value: draftDate,
                  min: today,
                  max: maxDate,
                  'aria-label': t('form.date'),
                  'aria-invalid': formError?.field === 'date' ? true : undefined,
                  'aria-describedby': formError?.field === 'date' ? errorId : undefined,
                  onChange: (event: InputLikeEvent) => {
                    setDraftDate(event.target.value)
                    setFormError(undefined)
                  },
                }),
                h('input', {
                  ref: timeRef,
                  className: 'dshcw-input dshcw-timeinput',
                  type: 'time',
                  value: draftTime,
                  'aria-label': t('form.time'),
                  'aria-invalid': formError?.field === 'time' ? true : undefined,
                  'aria-describedby': formError?.field === 'time' ? errorId : undefined,
                  onChange: (event: InputLikeEvent) => {
                    setDraftTime(event.target.value)
                    setFormError(undefined)
                  },
                }),
                h(
                  'label',
                  { className: 'dshcw-important' },
                  h('input', {
                    type: 'checkbox',
                    className: 'dshcw-check',
                    checked: draftImportant,
                    onChange: (event: InputLikeEvent) => {
                      setDraftImportant(event.target.checked)
                    },
                  }),
                  t('form.important'),
                ),
                h('button', { type: 'submit', className: 'dshcw-add' }, t('form.submit')),
              ),
              formError
                ? h('p', { id: errorId, className: 'dshcw-error', role: 'alert' }, formError.message)
                : null,
            ),
            h('p', { className: 'dshcw-sr', role: 'status', 'aria-live': 'polite' }, announcement),
          ),
          document.body,
        )
      : null

  return h(
    Fragment,
    null,
    h('style', { key: 'calendar-widget-styles' }, CSS),
    h(
      'div',
      { ref: rootRef, className: 'dshcw-root', onKeyDown: onPanelKeyDown },
      h(
        'button',
        {
          ref: triggerRef,
          type: 'button',
          className: 'dshcw-trigger',
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-label': triggerLabel,
          title: triggerLabel,
          onClick: onTogglePanel,
        },
        h(CalendarGlyph),
        h(
          'span',
          { className: primary ? 'dshcw-label' : 'dshcw-label dshcw-label-empty' },
          primary ? primary.title : t('empty.label'),
        ),
        primary && when ? h('span', { className: 'dshcw-time' }, when) : null,
        count > 1 ? h('span', { className: 'dshcw-badge', 'aria-hidden': true }, count > 9 ? '9+' : String(count)) : null,
      ),
      attention ? h('span', { className: 'dshcw-alert', 'aria-hidden': true }) : null,
      panel,
    ),
  )
}

/* ------------------------------------------------------------------------- */
/* Plugin                                                                     */
/* ------------------------------------------------------------------------- */

function resolveStorage(): KeyValueStorage | undefined {
  try {
    const storage = window.localStorage
    return storage ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Mount the browser half: the locale dictionaries, the shared store, the
 * cross-tab listener, and the header entry itself. Every registration is
 * owned by an effect, so disabling the plugin removes the entry, the listener,
 * and the styles with it.
 * @param ctx - the restricted Client context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(
    () => ctx.locale.register(NS, dictionaries),
    'calendar-widget: locale dictionaries',
  )
  const t = ctx.locale.bind(NS)
  const store = createCalendarStore(resolveStorage())

  ctx.effect(
    () => {
      const onStorage = (event: StorageEvent): void => {
        // `key === null` means another tab cleared the whole origin.
        if (event.key !== null && event.key !== store.key) return
        // Keep unsaved local changes instead of replacing them with storage.
        if (store.getSnapshot().saveError) return
        store.reload()
      }
      window.addEventListener('storage', onStorage)
      return () => {
        window.removeEventListener('storage', onStorage)
      }
    },
    'calendar-widget: cross-tab sync',
  )

  function HeaderEntry() {
    return h(CalendarBadge, { store, t })
  }

  ctx.effect(
    () =>
      ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: 'calendar-widget',
            // Directly right of the Schedule catalog (order -5) and still left
            // of the header's overflow menu (order 0), beside the subagent
            // utilities.
            order: -4,
          },
          HeaderEntry,
        ),
      ),
    'calendar-widget: session header entry',
  )
}

export default {
  name: 'dsh-calendar-widget',
  inject: ['slots', 'locale'],
  apply,
}
