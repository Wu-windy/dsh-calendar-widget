# PR to awesome-dsh-plugin

**Title**

```text
add Wu-windy/dsh-calendar-widget (ui)
```

**Body**

```markdown
Adds one entry for a resident calendar widget in the DSH session header.

- Repository: https://github.com/Wu-windy/dsh-calendar-widget (public, `dsh-plugin` topic)
- Category: `ui`
- Verified on DSH 0.2.2-rc.5: `install_bundle` → `application: applied`; the
  `conversation.session.header.utilities` slot lists `calendar-widget` at order
  `-4` with `active: true`.
- Client-only: one slot registration and one `localStorage` JSON document; no
  network requests, no session-log writes, no tools or prompt sections.
- No npm package is required; the repository contains prebuilt `index.js` and
  `client.js`, so GitHub installation needs no build step.

This PR adds only `data/plugins/Wu-windy__dsh-calendar-widget.yml`.
```

**Checklist**

- [ ] Repo is public and has the `dsh-plugin` topic.
- [ ] `url` / `name` in the YAML match `owner/repo` exactly.
- [ ] Only one file added under `data/plugins/`; README untouched.
- [ ] `description.en` is one line ending with a period.
