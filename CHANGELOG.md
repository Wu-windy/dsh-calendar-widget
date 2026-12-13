# Changelog

## 1.0.0 — 2026-12-13

First public release.

- Resident calendar entry in the Session header's right-aligned utilities
  (`conversation.session.header.utilities`), next to the Schedule and subagent
  controls.
- Trigger summarizes today's or the nearest important event in the next seven
  days, with its time and a count badge.
- Seven-day popover: grouped agenda, quick add (title, date, optional time,
  important), complete/uncomplete, delete.
- One JSON document in browser `localStorage`
  (`dsh-calendar-widget:items:v1`), validated on read, merged on write across
  tabs, with a corrupt-data backup and a visible save-failure indicator.
- Keyboard and focus handling for the popover, light/dark theme tokens,
  Chinese/English copy.
- No network requests, no session-log writes, no tools or prompt sections, no
  telemetry.
