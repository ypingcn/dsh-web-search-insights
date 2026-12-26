import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import React from 'react'
import './dom-setup.mjs'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'

let captured
window.__ModuleLoader__ = {
  load(definition) {
    captured = definition
  },
}

class SettingsFormModel {
  constructor(scope, specs) {
    this.scope = scope
    this.specs = new Map(specs.map((spec) => [spec.field, spec]))
  }

  bind(read) {
    const value = read()
    const listeners = new Set()
    return {
      getSnapshot: () => value,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  }

  shell() {
    return { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }
  }

  field(field) {
    const value = this.scope.getSnapshot().value?.[field]
    return { text: this.specs.get(field).format(value), overridden: false, invalid: false }
  }

  actions() {
    return { edit() {}, resetField() {}, save() {}, discard() {} }
  }

  dispose() {}
}

const primitives = {
  SettingsFormModel,
  SettingsForm({ children }) {
    return React.createElement('form', null, children)
  },
  SettingsValueField({ id, text }) {
    return React.createElement('input', { id, value: text, readOnly: true })
  },
  Switch({ id, checked, onChange }) {
    return React.createElement('input', {
      id,
      type: 'checkbox',
      checked,
      onChange: (event) => onChange(event.target.checked),
    })
  },
  Tooltip({ children }) {
    return React.createElement(React.Fragment, null, children)
  },
  settingsTextField(field) {
    return {
      field,
      format: (value) => (typeof value === 'string' ? value : ''),
      parse: (text) => ({ kind: 'set', value: text.trim() }),
    }
  },
}

await import('../lib/client.js?behavior')
assert.ok(captured, 'bundle must register through the module loader')
const client = captured.factory((name) => {
  if (name === 'react') return React
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw new Error(`unexpected client require: ${name}`)
})

const registrations = []
const dictionaries = {}
const configScope = {
  getSnapshot: () => ({
    status: 'ready',
    writable: true,
    base: {},
    user: undefined,
    value: {
      enabled: true,
      recordErrors: true,
      quickSearchView: true,
      statsPanel: true,
      fetchEntry: true,
    },
  }),
  subscribe() {
    return () => {}
  },
}
const configForms = {
  get: () => configScope,
  whileServed(_namespaces, register) {
    return register(new Set(['web-search-insights']))
  },
}
const ctx = {
  effect(fn) {
    return fn()
  },
  inject(_services, factory) {
    return factory({ configForms, effect: (fn) => fn() })
  },
  locale: {
    register(namespace, messages) {
      dictionaries[namespace] = messages
      return () => {}
    },
    bind(namespace) {
      return (key, params = {}) =>
        (dictionaries[namespace]?.zh?.[key] ?? key).replace(
          /\{(\w+)\}/g,
          (_match, name) => String(params[name] ?? ''),
        )
    },
  },
  slots: {
    inject(_name, factory) {
      return factory()
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  sidebarRightTabs: {
    register() {
      return () => {}
    },
  },
  sidebarRight: {
    openTab() {},
  },
}
client.apply(ctx)
const t = ctx.locale.bind('dsh-web-search-insights')
const configSlot = registrations.find((entry) => entry.options.name === 'plugins.bundle.config')
const statsSlot = registrations.find(
  (entry) => entry.options.name === 'main' && entry.options.key === 'dsh-web-search-stats',
)
const quickSlot = registrations.find(
  (entry) => entry.options.name === 'conversation.view' && entry.options.id === 'quick-search',
)

function configElement() {
  return React.createElement(configSlot.component, { ...configSlot.options.inject(), view: 'page', t })
}

async function mount(element) {
  let view
  await act(async () => {
    const container = document.createElement('div')
    document.body.append(container)
    view = render(element, { container, baseElement: container })
  })
  return view
}

// Scope row controls to the log list, rather than other disclosure buttons.
function logRows(view) {
  return view.getAllByRole('button').filter((button) =>
    button.hasAttribute('aria-controls') && button.closest('li'),
  )
}

function logDetail(view) {
  const expanded = logRows(view).find((button) => button.getAttribute('aria-expanded') === 'true')
  return document.getElementById(expanded.getAttribute('aria-controls'))
}

function response(payload) {
  return { ok: true, json: async () => payload }
}

function logResponse(records, total = records.length) {
  return response({ ok: true, value: { records, total } })
}

function deferred() {
  let resolve
  const promise = new Promise((next) => {
    resolve = next
  })
  return { promise, resolve }
}

const originalFetch = globalThis.fetch

afterEach(() => {
  cleanup()
  globalThis.fetch = originalFetch
  try {
    localStorage.clear()
  } catch {
    /* jsdom always exposes storage; keep the hook resilient */
  }
  try {
    window.history.replaceState(null, '', '/')
  } catch {
    /* keep the hook resilient when history is unavailable */
  }
})

test('quick search keeps results attributed through edits, loading, failure and cancellation', async () => {
  const requests = []
  globalThis.fetch = (_url, options) => {
    const pending = deferred()
    requests.push({ options, ...pending })
    return pending.promise
  }
  const view = await mount(React.createElement(quickSlot.component, { t, sessionId: 'quick-attribution' }))
  const editQuery = async (value) => act(async () => {
    fireEvent.change(view.getByRole('searchbox', { name: t('quick.inputLabel') }), { target: { value } })
  })
  const submit = async () => act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('quick.search'), exact: true }))
  })
  const hasText = (text) => view.queryAllByText(text, { selector: 'p', exact: true }).length > 0
  const assertOldResults = () => {
    assert.equal(hasText(t('quick.resultQuery', { query: 'alpha' })), true, 'the retained results name their own query')
    assert.equal(view.queryAllByRole('link').some((node) => node.getAttribute('href') === 'https://alpha.test/'), true)
  }

  await editQuery('alpha')
  await submit()
  await act(async () => {
    requests[0].resolve(response({ ok: true, value: { sources: [{ title: 'Alpha', url: 'https://alpha.test/' }] } }))
  })
  assertOldResults()
  await editQuery('beta')
  assertOldResults()
  await submit()
  assertOldResults()
  assert.ok(view.container.textContent.includes(t('quick.searchingQuery', { query: 'beta' })))
  await editQuery('gamma')
  assertOldResults()
  assert.ok(view.container.textContent.includes(t('quick.searchingQuery', { query: 'beta' })), 'loading names the submitted query, not the draft')
  await act(async () => {
    requests[1].resolve(response({ ok: false, error: { message: 'beta failed' } }))
  })
  assertOldResults()
  assert.equal(view.getByRole('searchbox', { name: t('quick.inputLabel') }).value, 'gamma', 'failure cannot overwrite the newer draft')
  assert.equal(hasText(t('quick.searchError', { query: 'beta', message: 'beta failed' })), true)

  await submit()
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('quick.cancel') }))
  })
  assert.equal(requests[2].options.signal.aborted, true)
  assertOldResults()
  await act(async () => {
    requests[2].resolve(response({ ok: true, value: { sources: [{ title: 'Late', url: 'https://late.test/' }] } }))
  })
  assertOldResults()
})

test('quick search preserves a newer draft when results arrive and labels empty results', async () => {
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  const view = await mount(React.createElement(quickSlot.component, { t, sessionId: 'quick-empty-attribution' }))
  const head = view.getByRole('heading', { name: t('quick.title') }).parentElement.parentElement
  assert.ok(within(head).getByText(t('quick.scopeNote'), { selector: 'p' }), 'the non-recording note is always visible below the title')
  await act(async () => {
    fireEvent.change(view.getByRole('searchbox', { name: t('quick.inputLabel') }), { target: { value: 'empty query' } })
  })
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('quick.search'), exact: true }))
  })
  await act(async () => {
    fireEvent.change(view.getByRole('searchbox', { name: t('quick.inputLabel') }), { target: { value: 'new draft' } })
  })
  await act(async () => {
    pending.resolve(response({ ok: true, value: { sources: [] } }))
  })
  assert.equal(view.getByRole('searchbox', { name: t('quick.inputLabel') }).value, 'new draft')
  assert.ok(view.getByText(t('quick.resultQuery', { query: 'empty query' }), { selector: 'p', exact: true }))
  assert.ok(view.getByText(t('quick.noResults'), { selector: 'p', exact: true }))
})

test('a stale log response cannot replace a newer filtered page', async () => {
  const requests = []
  globalThis.fetch = (_url, options) => {
    const pending = deferred()
    requests.push({ options, ...pending })
    return pending.promise
  }
  const view = await mount(configElement())

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })
  assert.equal(requests.length, 1)
  await act(async () => {
    fireEvent.change(view.getByRole('combobox', { name: t('log.filterTool') }), { target: { value: 'web_fetch' } })
  })
  assert.equal(requests.length, 2)
  assert.equal(requests[0].options.signal?.aborted, true, 'changing the filter aborts the older request')
  assert.equal(requests[1].options.signal?.aborted, false)

  const fresh = { callId: 'fresh', tool: 'web_fetch', url: 'https://fresh.test/', queries: ['new'] }
  await act(async () => {
    requests[1].resolve(logResponse([fresh], 1))
    await requests[1].promise
  })
  assert.deepEqual(
    logRows(view).map((button) => within(button).getByText('https://fresh.test/').textContent),
    ['https://fresh.test/'],
  )

  const stale = { callId: 'stale', tool: 'web_fetch', url: 'https://stale.test/', queries: ['old'] }
  await act(async () => {
    requests[0].resolve(logResponse([stale], 1))
    await requests[0].promise
  })
  assert.deepEqual(
    logRows(view).map((button) => within(button).getByText('https://fresh.test/').textContent),
    ['https://fresh.test/'],
    'a late response from the aborted request is ignored',
  )
})

test('raw log URLs only become links for HTTP and HTTPS', async () => {
  const unsafe = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.test/a',
    'not a URL',
  ]
  const safe = 'https://safe.test/path'
  const records = [
    {
      callId: 'fetched',
      tool: 'web_fetch',
      url: 'https://safe.test/path',
      ok: true,
      ts: '2026-01-01T00:00:00Z',
    },
    {
      callId: 'searched',
      tool: 'web_search',
      ok: true,
      ts: '2026-01-01T00:00:01Z',
      queries: ['safe'],
      sources: [...unsafe, safe].map((url, index) => ({ url, title: `source ${index}` })),
    },
    ...unsafe.map((url, index) => ({
      callId: `unsafe-${index}`,
      tool: 'web_fetch',
      url,
      ok: true,
      ts: '2026-01-01T00:00:02Z',
    })),
  ]
  globalThis.fetch = async () => logResponse(records)
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })

  const hrefs = []
  const expandButtons = logRows(view)
  for (const button of expandButtons) {
    await act(async () => {
      fireEvent.click(button)
    })
    hrefs.push(...view.queryAllByRole('link').map((node) => node.getAttribute('href')))
  }
  assert.deepEqual(hrefs, [safe, safe], 'unsafe and malformed URLs remain non-clickable text')
  const rendered = view.container.textContent
  assert.match(rendered, /javascript:alert\(1\)/)
  assert.match(rendered, /ftp:\/\/files\.test\/a/)
})

test('expanded log details align metadata, preserve long queries and reveal every source', async () => {
  const sources = Array.from({ length: 23 }, (_, i) => ({ title: `Source ${i + 1}`, url: `https://source${i + 1}.test/long/path` }))
  const records = [
    { callId: 'detail-search', tool: 'web_search', ok: true, ts: '2026-01-01T00:00:00Z', queries: ['a long query '.repeat(30)], executeMs: 0, queueMs: 12, turn: 4, sources },
    { callId: 'detail-fetch', tool: 'web_fetch', ok: false, ts: '2026-01-01T00:00:01Z', url: 'https://request.test/', finalUrl: 'https://final.test/', statusCode: 404, error: { code: 'HTTP_ERROR', message: 'Page not found' } },
  ]
  globalThis.fetch = async () => logResponse(records)
  const view = await mount(configElement())
  await act(async () => { fireEvent.click(view.getByRole('button', { name: t('log.open') })) })
  const buttons = logRows(view)
  await act(async () => { fireEvent.click(buttons[0]) })
  const searchDetail = logDetail(view)
  const searchDetailId = searchDetail.id
  assert.equal(buttons[0].getAttribute('aria-controls'), searchDetailId)
  assert.ok(searchDetail.querySelectorAll('dl').length > 0, 'metadata has label/value semantics')
  assert.ok(searchDetail.textContent.includes('0 ms'), 'zero execution time is meaningful')
  assert.equal(within(searchDetail).queryAllByRole('link').length, 23, 'sources beyond the old 20-item cutoff remain reachable')
  assert.equal(searchDetail.querySelectorAll('details').length, 0, 'all sources are displayed without a disclosure')
  assert.equal(searchDetail.querySelectorAll('summary').length, 0)
  assert.equal(searchDetail.querySelectorAll('ol').length, 1, 'all sources share one continuous list')
  assert.ok(within(searchDetail).getByText(records[0].queries[0], { selector: 'li', normalizer: (text) => text }), 'full query is preserved')
  await act(async () => { fireEvent.click(buttons[1]) })
  const fetchDetail = logDetail(view)
  const text = view.container.textContent
  assert.match(text, /HTTP_ERROR/)
  assert.match(text, /404/)
  assert.equal(within(fetchDetail).queryAllByRole('link').length, 2, 'request and redirect URLs remain separate')
  assert.equal(buttons[1].getAttribute('aria-controls'), fetchDetail.id)
  assert.notEqual(searchDetailId, fetchDetail.id)
})

test('statistics log details do not offer unavailable session or turn navigation', async () => {
  globalThis.fetch = async (url) => String(url).includes('/stats')
    ? response({ ok: true, value: { totals: { calls: 1 } } })
    : logResponse([
        { callId: 'with-turn', tool: 'web_fetch', sessionId: 's1', turn: 2, url: 'https://example.test/', ok: true },
        { callId: 'session-only', tool: 'web_fetch', sessionId: 's2', url: 'https://example.test/', ok: true },
      ])
  const view = await mount(React.createElement(statsSlot.component, { t, openTurnPanel() {} }))
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabLogs') }))
  })
  for (const button of logRows(view)) {
    await act(async () => { fireEvent.click(button) })
    const detail = logDetail(view)
    assert.equal(within(detail).queryAllByRole('button').length, 0, 'read-only detail has no broken navigation actions')
  }
})

test('sparse legacy fetch details preserve the HTTP status without an outcome flag', async () => {
  globalThis.fetch = async () => logResponse([{ callId: 'legacy-http', tool: 'web_fetch', url: 'https://legacy.test/', statusCode: 206 }])
  const view = await mount(configElement())
  await act(async () => { fireEvent.click(view.getByRole('button', { name: t('log.open') })) })
  await act(async () => { fireEvent.click(logRows(view)[0]) })
  assert.match(view.container.textContent, /HTTP 206/)
})

test('filters travel as one normalized query', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })

  const selects = [view.getByRole('combobox', { name: t('log.filterTool') }), view.getByRole('combobox', { name: t('log.filterStatus') })]
  await act(async () => {
    fireEvent.change(selects[0], { target: { value: 'web_fetch' } })
  })
  await act(async () => {
    fireEvent.change(selects[1], { target: { value: 'failed' } })
  })
  const inputByLabel = (label) =>
    view.getByLabelText(label)
  await act(async () => {
    fireEvent.change(inputByLabel(t('log.filterFrom')), { target: { value: '2026-11-01' } })
  })
  await act(async () => {
    fireEvent.change(inputByLabel(t('log.filterTo')), { target: { value: '2026-11-20' } })
  })
  await act(async () => {
    fireEvent.change(inputByLabel(t('log.filterHost')), { target: { value: 'www.Example.com' } })
  })
  await act(async () => {
    fireEvent.keyDown(inputByLabel(t('log.filterHost')), { key: 'Enter' })
  })

  const lastRequest = new URL(requests.at(-1), 'http://local.test')
  assert.equal(lastRequest.searchParams.get('tool'), 'web_fetch')
  assert.equal(lastRequest.searchParams.get('status'), 'failed')
  assert.equal(lastRequest.searchParams.get('from'), '2026-11-01')
  assert.equal(lastRequest.searchParams.get('to'), '2026-11-20')
  assert.equal(lastRequest.searchParams.get('host'), 'www.Example.com', 'the host is sent raw')
  assert.equal(
    lastRequest.searchParams.get('tz'),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    'day filters use the browser zone',
  )

  assert.equal(
    view.container.querySelectorAll('.wsl-log-export').length,
    0,
    'the log tab offers no export affordance',
  )
  assert.equal(
    view.container.querySelectorAll('.wsl-log-filter-actions').length,
    0,
    'no apply/clear bar remains; the toolbar owns those actions',
  )

  const reset = view.getByRole('button', { name: t('log.reset') })
  assert.ok(reset, 'the reset button sits in the toolbar')
  await act(async () => {
    fireEvent.click(reset)
  })
  const resetRequest = new URL(requests.at(-1), 'http://local.test')
  assert.equal(resetRequest.searchParams.get('tool'), null, 'reset drops the tool filter')
  assert.equal(resetRequest.searchParams.get('status'), null, 'reset drops the outcome filter')
  assert.equal(resetRequest.searchParams.get('from'), null, 'reset drops the start date')
  assert.equal(resetRequest.searchParams.get('to'), null, 'reset drops the end date')
  assert.equal(resetRequest.searchParams.get('host'), null, 'reset drops the domain filter')
})

test('a day or keyword in the statistics view drills into filtered logs', async () => {
  const statsFixture = {
    timeZone: 'Asia/Shanghai',
    from: '2026-11-14',
    to: '2026-11-20',
    generatedAt: '2026-11-20T10:00:00.000Z',
    coverage: { files: 1, unreadableFiles: 0, matchedRecords: 3 },
    totals: { calls: 3, queries: 3, sessions: 1, failedCalls: 0, sources: 1 },
    daily: [
      { day: '2026-11-14', calls: 1, queries: 1, sessions: 1, failedCalls: 0, sources: 0 },
      { day: '2026-11-15', calls: 2, queries: 2, sessions: 1, failedCalls: 0, sources: 1 },
    ],
    keywords: {
      queries: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh 插件开发', count: 3 }] },
      terms: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh', count: 3 }] },
    },
    fetch: {
      calls: 0,
      failedCalls: 0,
      succeededCalls: 0,
      failedRate: 0,
      truncatedCalls: 0,
      distinctHosts: 0,
      statuses: [],
      hosts: [],
      errors: [],
      coverage: { matchedRecords: 0 },
    },
    hosts: [
      {
        host: 'example.com',
        appearances: 2,
        sourceUrls: 1,
        citedUrls: 1,
        citationRate: 1,
        fetchCalls: 1,
        fetchFailed: 0,
        fetchSuccessRate: 1,
        avgFetchMs: 80,
        lastSeen: '2026-11-15T10:00:00.000Z',
      },
    ],
  }
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    if (String(url).includes('/stats')) return response({ ok: true, value: statsFixture })
    return logResponse([])
  }
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})

  const bars = statsFixture.daily.map(({ day }) => view.getByRole('button', { name: t('stats.drillDay', { day }) }))
  assert.equal(bars.length, 2)
  await act(async () => {
    fireEvent.click(bars[0])
  })
  const dayRequest = new URL(
    requests.filter((url) => url.includes('/logs')).at(-1),
    'http://local.test',
  )
  assert.equal(dayRequest.searchParams.get('from'), '2026-11-14')
  assert.equal(dayRequest.searchParams.get('to'), '2026-11-14')
  assert.equal(dayRequest.searchParams.get('tool'), null, 'drill-down starts from a clean filter set')
  assert.equal(
    view.queryAllByLabelText(t('stats.rangeGroup')).length,
    0,
    'the log tab hides the range selector, which never scopes the list',
  )

  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.keywordsTitle') }))
  })
  const keywordDrill = view.getByRole('button', { name: t('stats.drillKeyword', { text: 'dsh 插件开发' }) })
  await act(async () => {
    fireEvent.click(keywordDrill)
  })
  const keywordRequest = new URL(
    requests.filter((url) => url.includes('/logs')).at(-1),
    'http://local.test',
  )
  assert.equal(keywordRequest.searchParams.get('q'), 'dsh 插件开发')
  assert.equal(keywordRequest.searchParams.get('from'), null, 'a keyword drill replaces the day filter')

  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabHosts') }))
  })
  const hostButton = view.getByRole('button', { name: 'example.com' })
  await act(async () => {
    fireEvent.click(hostButton)
  })
  const hostRequest = new URL(
    requests.filter((url) => url.includes('/logs')).at(-1),
    'http://local.test',
  )
  assert.equal(hostRequest.searchParams.get('host'), 'example.com')
  assert.equal(hostRequest.searchParams.get('q'), null, 'a domain drill starts from a clean filter set')
})

test('same-origin requests rely on host authentication without a plugin header', async () => {
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    if (url.includes('/logs')) return logResponse([])
    if (url.includes('/stats')) return response({ ok: true, value: {} })
    return response({ ok: true, value: { sources: [], truncated: false } })
  }
  const views = []
  views.push(await mount(configElement()))
  await act(async () => {
    fireEvent.click(views[0].getByRole('button', { name: t('log.open') }))
  })
  views.push(await mount(React.createElement(statsSlot.component, { t })))
  views.push(await mount(React.createElement(quickSlot.component, { t, sessionId: 'behavior-headers' })))
  await act(async () => {
    fireEvent.change(views[2].getByRole('searchbox', { name: t('quick.inputLabel') }), { target: { value: 'query' } })
  })
  await act(async () => {
    fireEvent.click(views[2].getByRole('button', { name: t('quick.search'), exact: true }))
  })

  assert.equal(requests.length, 3)
  assert.ok(requests.some(({ url }) => url.includes('/logs')))
  assert.ok(requests.some(({ url }) => url.includes('/stats')))
  assert.ok(requests.some(({ url }) => url.includes('/quick-search')))
  for (const { options } of requests) {
    const headers = new Headers(options?.headers)
    assert.equal(headers.has('x-dsh-web-search-insights'), false)
    assert.ok(options?.credentials === undefined || options.credentials === 'same-origin')
  }
})

test('only failed log rows carry a visible outcome badge', async () => {
  const records = [
    { callId: 'ok-1', tool: 'web_search', ok: true, ts: '2026-01-01T00:00:01Z', queries: ['dsh'] },
    {
      callId: 'err-1',
      tool: 'web_fetch',
      ok: false,
      ts: '2026-01-01T00:00:02Z',
      url: 'https://fail.test/a',
      error: { message: 'TIMEOUT' },
    },
  ]
  globalThis.fetch = async () => logResponse(records)
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })

  const badges = view.container.querySelectorAll('span.wsl-log-status')
  assert.equal(badges.length, 1, 'successful rows render no visible outcome badge')
  assert.equal(badges[0].className, 'wsl-log-status wsl-log-status-err')

  // The outcome still reaches assistive tech: the success row keeps sr-only text.
  const silentOk = view.getAllByText(t('log.ok'), { selector: 'span.wsl-sr', exact: true })
  assert.equal(silentOk.length, 1, 'the success outcome stays available to screen readers')
})

test('the fetch scope note sits behind a question-mark disclosure', async () => {
  const statsFixture = {
    timeZone: 'Asia/Shanghai',
    from: '2026-11-14',
    to: '2026-11-20',
    generatedAt: '2026-11-20T10:00:00.000Z',
    coverage: { files: 1, unreadableFiles: 0, matchedRecords: 5 },
    totals: { calls: 3, queries: 3, sessions: 1, failedCalls: 0, sources: 1 },
    daily: [{ day: '2026-11-14', calls: 3, queries: 3, sessions: 1, failedCalls: 0, sources: 1 }],
    keywords: {
      queries: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh', count: 3 }] },
      terms: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh', count: 3 }] },
    },
    fetch: {
      calls: 4,
      failedCalls: 1,
      succeededCalls: 3,
      failedRate: 0.25,
      truncatedCalls: 0,
      distinctHosts: 2,
      statuses: [{ status: '200', count: 3 }],
      hosts: [{ host: 'example.com', count: 4 }],
      errors: [],
      coverage: { matchedRecords: 4 },
    },
  }
  globalThis.fetch = async (url) =>
    String(url).includes('/stats') ? response({ ok: true, value: statsFixture }) : logResponse([])
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})

  const fetchTab = view.getByRole('tab', { name: t('stats.tabFetch') })
  await act(async () => {
    fireEvent.click(fetchTab)
  })

  const info = () => view.getByRole('button', { name: t('stats.fetchDescToggle') })
  const scopeNote = () =>
    document.getElementById(info().getAttribute('aria-controls'))
  assert.equal(info().getAttribute('aria-expanded'), 'false')
  assert.equal(scopeNote().hidden, true, 'the scope note starts hidden')

  await act(async () => {
    fireEvent.click(info())
  })
  assert.equal(info().getAttribute('aria-expanded'), 'true')
  assert.equal(scopeNote().hidden, false, 'pressing the question mark reveals the scope note')

  await act(async () => {
    fireEvent.click(info())
  })
  assert.equal(info().getAttribute('aria-expanded'), 'false')
  assert.equal(scopeNote().hidden, true, 'pressing again collapses it')

  const values = Array.from(view.container.querySelectorAll('strong.wss-metric-value'), (node) => node.textContent)
  assert.ok(values.includes('1（25%）'), 'the failure rate is parenthesised inside the failure value')
})

test('the log search waits for a typing pause and never leaks an IME composition', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })
  assert.equal(requests.length, 1)

  const input = () => view.getByRole('searchbox', { name: t('log.searchLabel') })
  await act(async () => {
    fireEvent.change(input(), { target: { value: 'cha' } })
  })
  assert.equal(requests.length, 1, 'typing alone does not fetch')
  assert.equal(input().value, 'cha', 'the draft renders immediately')

  // A live composition keeps the draft local no matter how long the pause is.
  await act(async () => {
    fireEvent.compositionStart(input())
  })
  await act(async () => {
    fireEvent.change(input(), { target: { value: 'chajian' } })
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400))
  })
  assert.equal(requests.length, 1, 'a composition never reaches the host')
  assert.equal(input().value, 'chajian', 'the composing text stays visible')

  await act(async () => {
    fireEvent.compositionEnd(input())
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400))
  })
  assert.equal(requests.length, 2, 'the finished text fetches once')
  assert.equal(
    new URL(requests.at(-1), 'http://local.test').searchParams.get('q'),
    'chajian',
    'the committed query is the composed text, not its pinyin',
  )
})

test('log rows group by local day and expand from the row itself', async () => {
  const records = [
    { callId: 'a', tool: 'web_fetch', url: 'https://a.test/', ok: true, ts: '2026-11-27T02:00:00Z' },
    {
      callId: 'b',
      tool: 'web_search',
      ok: false,
      ts: '2026-11-27T01:00:00Z',
      queries: ['boom'],
      error: { message: 'TIMEOUT' },
    },
    { callId: 'c', tool: 'web_fetch', url: 'https://c.test/', ok: true, ts: '2026-11-26T04:00:00Z' },
  ]
  globalThis.fetch = async () => logResponse(records)
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })

  const localDays = new Set(records.map((record) => new Date(record.ts).toDateString()))
  const dayHeaders = view.getAllByRole('heading', { level: 3 }).filter((node) => node.classList.contains('wsl-log-day'))
  assert.equal(dayHeaders.length, localDays.size, 'one sticky header per local day')

  const reads = view.container.querySelectorAll('span.wsl-log-time')
  assert.ok(reads.length > 0)
  for (const node of reads) {
    assert.match(node.textContent, /^\d{1,2}:\d{2}:\d{2}$/, 'the row keeps only the clock time')
    assert.match(node.title, /\d{4}/, 'the full timestamp stays in the title')
  }

  const toggles = () =>
    logRows(view)
  assert.equal(toggles().length, 3, 'the row head is the toggle, with no per-row label')
  assert.equal(toggles()[0].getAttribute('aria-expanded'), 'false')
  assert.equal(
    view.container.querySelectorAll('.wsl-log-detail').length,
    0,
    'details start collapsed',
  )
  await act(async () => {
    fireEvent.click(toggles()[0])
  })
  assert.equal(toggles()[0].getAttribute('aria-expanded'), 'true')
  assert.equal(
    view.container.querySelectorAll('.wsl-log-detail').length,
    1,
  )

  const failedRows = view.container.querySelectorAll('.wsl-log-row[data-failed="true"]')
  assert.equal(failedRows.length, 1, 'only the failed record is tinted')
})

test('the search button commits a pending edit immediately', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })
  assert.equal(requests.length, 1)

  await act(async () => {
    fireEvent.change(view.getByRole('searchbox', { name: t('log.searchLabel') }), {
      target: { value: '插件' },
    })
  })
  assert.equal(requests.length, 1, 'the debounce has not fired yet')

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.search'), exact: true }))
  })
  assert.equal(requests.length, 2, 'pressing search bypasses the debounce')
  assert.equal(
    new URL(requests.at(-1), 'http://local.test').searchParams.get('q'),
    '插件',
  )
})
test('a manual refresh is one-shot and never sticks to later requests', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return response({ ok: true, value: {} })
  }
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})

  const statsQueries = () =>
    requests.filter((url) => url.includes('/stats')).map((url) => new URL(url, 'http://local.test'))
  assert.equal(statsQueries().length, 1)
  assert.equal(
    statsQueries()[0].searchParams.get('refresh'),
    null,
    'the first load reads through the host cache',
  )

  const refresh = view.getByRole('button', { name: t('stats.refresh') })
  await act(async () => {
    fireEvent.click(refresh)
  })
  assert.equal(
    statsQueries().at(-1).searchParams.get('refresh'),
    '1',
    'the refresh button bypasses the host cache',
  )

  const range = view.getByRole('radio', { name: t('stats.range', { count: 7 }), exact: true })
  await act(async () => {
    fireEvent.click(range)
  })
  const afterRange = statsQueries().at(-1)
  assert.equal(afterRange.searchParams.get('days'), '7')
  assert.equal(
    afterRange.searchParams.get('refresh'),
    null,
    'a later range change must not inherit the one-shot refresh',
  )
})

test('the sidebar live strip tracks the newest turn and follows it only when asked', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  assert.ok(pane, 'the search pane must be registered')

  const turn = (overrides) => ({
    searchCalls: 1,
    returned: 2,
    cited: 1,
    local: 1,
    occurrences: 1,
    queries: ['alpha'],
    sourceCount: 2,
    fetchCount: 0,
    fetches: [],
    sources: [],
    ...overrides,
  })
  const initial = {
    v: 1,
    session: { searches: 2, returned: 4, cited: 2, occurrences: 2, fetched: 0, fetchFailed: 0 },
    turns: {
      1: turn({}),
      2: turn({
        searchCalls: 2,
        returned: 3,
        cited: 2,
        queries: ['beta', 'gamma'],
        fetchCount: 1,
        fetches: [{ url: 'https://doc.test/a', statusCode: 200 }],
        failedFetchCount: 1,
        failedFetches: [{ url: 'https://bad.test/x' }],
      }),
    },
  }

  function Harness({ data, focusTurn, revision = 0 }) {
    return React.createElement(pane.component, {
      useProjection: () => data,
      useTabInfo: () => ({
        tab: {
          navigation: {
            params: focusTurn === undefined ? undefined : { turn: focusTurn },
            revision,
          },
        },
      }),
      t,
    })
  }

  const view = await mount(React.createElement(Harness, { data: initial }))
  const live = view.container.querySelector('.wsl-live')
  assert.ok(live, 'the fixed live strip renders above the scrolling body')
  assert.equal(live.querySelector('.wsl-live-turn').textContent, t('panel.liveTurn', { turn: 2 }))
  const metrics = live.querySelector('.wsl-live-metrics').textContent
  assert.match(metrics, /搜索 2 次/, 'live metrics count the latest turn searches')
  assert.match(metrics, /引用 2 个/, 'live metrics show the settled citation count')
  assert.match(metrics, /失败 1 个/, 'live metrics surface fetch failures')
  assert.equal(live.querySelector('.wsl-live-query').title, 'beta', 'the tooltip names the newest keyword')

  const follow = view.getByRole('button', { name: t('panel.followLatest') })
  assert.equal(follow.getAttribute('aria-pressed'), 'false', 'following is opt-in')

  await act(async () => {
    fireEvent.click(follow)
  })
  assert.equal(
    view.getByRole('button', { name: t('panel.followLatest') }).getAttribute('aria-pressed'),
    'true',
  )
  assert.equal(view.container.querySelectorAll('.wsl-card').length, 1, 'turn mode shows one card')
  assert.equal(view.container.querySelector('.wsl-card').getAttribute('data-turn'), '2')
  assert.ok(view.getByText(t('panel.followOn', { turn: 2 }), { selector: 'p' }))

  const withTurn3 = {
    ...initial,
    turns: {
      ...initial.turns,
      3: turn({ queries: ['delta'], searchCalls: 1, returned: 1 }),
    },
  }
  await act(async () => {
    view.rerender(React.createElement(Harness, { data: withTurn3 }))
  })
  assert.equal(
    view.container.querySelector('.wsl-live-turn').textContent,
    t('panel.liveTurn', { turn: 3 }),
    'the strip jumps to the newest turn as soon as it lands',
  )
  assert.equal(view.container.querySelector('.wsl-card').getAttribute('data-turn'), '3')

  // The turn-tail entry navigates with a new revision; that explicit target
  // must win over following, even while newer data keeps arriving.
  await act(async () => {
    view.rerender(React.createElement(Harness, { data: withTurn3, focusTurn: 1, revision: 1 }))
  })
  assert.equal(view.container.querySelector('.wsl-card').getAttribute('data-turn'), '1')
  assert.equal(
    view.getByRole('button', { name: t('panel.followLatest') }).getAttribute('aria-pressed'),
    'false',
    'an explicit navigation turns following off',
  )

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('panel.followLatest') }))
  })
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('panel.followLatest') }))
  })
  const withTurn4 = {
    ...withTurn3,
    turns: {
      ...withTurn3.turns,
      4: turn({ queries: ['epsilon'], searchCalls: 1, returned: 1 }),
    },
  }
  await act(async () => {
    view.rerender(React.createElement(Harness, { data: withTurn4, revision: 1 }))
  })
  assert.equal(
    view.container.querySelector('.wsl-live-turn').textContent,
    t('panel.liveTurn', { turn: 4 }),
    'the strip keeps updating while following is off',
  )
  assert.equal(
    view.container.querySelector('.wsl-card').getAttribute('data-turn'),
    '3',
    'turning following off keeps the reader on the selected turn',
  )
})

test('the session panel search section follows projection updates', async () => {
  const section = registrations.find(
    (entry) =>
      entry.options.name === 'conversation.session.panel.section' &&
      entry.options.id === 'dsh-web-search-insights',
  )
  assert.ok(section, 'the Session panel section must be registered')

  const turn = (overrides) => ({
    searchCalls: 1,
    returned: 2,
    cited: 1,
    local: 1,
    occurrences: 1,
    queries: ['alpha'],
    sourceCount: 2,
    fetchCount: 0,
    fetches: [],
    sources: [],
    ...overrides,
  })
  const initial = {
    v: 1,
    session: { searches: 1, returned: 2, cited: 1, occurrences: 1, fetched: 0, fetchFailed: 0 },
    turns: { 1: turn({}) },
  }

  function Harness({ data }) {
    return React.createElement(section.component, {
      useProjection: () => data,
      sessionId: 'session-1',
    })
  }

  const view = await mount(React.createElement(Harness, { data: initial }))
  assert.match(view.container.textContent, /第 1 轮/)
  const cellsOf = (row) => within(row).getAllByRole('cell').map((cell) => cell.textContent)
  let rows = view.getAllByRole('row')
  assert.equal(rows.length, 3, 'the mini table keeps a header and two rows')
  assert.deepEqual(cellsOf(rows[1]), ['1', '2', '1', '0'])
  assert.deepEqual(cellsOf(rows[2]), ['1', '2', '1', '0'])

  const next = {
    ...initial,
    session: { searches: 3, returned: 9, cited: 2, occurrences: 3, fetched: 0, fetchFailed: 0 },
    turns: {
      ...initial.turns,
      2: turn({ searchCalls: 2, returned: 7, cited: 1, queries: ['beta', 'gamma'] }),
    },
  }
  await act(async () => {
    view.rerender(React.createElement(Harness, { data: next }))
  })
  assert.match(view.container.textContent, /第 2 轮/)
  rows = view.getAllByRole('row')
  assert.deepEqual(cellsOf(rows[1]), ['2', '7', '1', '0'])
  assert.deepEqual(cellsOf(rows[2]), ['3', '9', '2', '0'])
})

test('session-mode turn cards collapse from a header toggle', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  assert.ok(pane, 'the search pane must be registered')

  const turn = (queries) => ({
    searchCalls: 1,
    returned: 2,
    cited: 1,
    local: 1,
    occurrences: 1,
    queries,
    sourceCount: 1,
    fetchCount: 0,
    fetches: [],
    sources: [{ url: 'https://a.test/x', title: 'A', cited: true, rerankScore: 2 }],
  })
  const data = {
    v: 1,
    session: { searches: 2, returned: 4, cited: 2, occurrences: 2, fetched: 0, fetchFailed: 0 },
    turns: { 1: turn(['alpha']), 2: turn(['beta']) },
  }
  function Harness({ value }) {
    return React.createElement(pane.component, {
      useProjection: () => value,
      useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
      t,
    })
  }

  const view = await mount(React.createElement(Harness, { value: data }))
  const card = view.container.querySelector('.wsl-card')
  const body = card.querySelector('.wsl-card-body')
  assert.ok(body, 'the card body is a separate region')
  assert.equal(body.hidden, false, 'cards start expanded')

  await act(async () => {
    fireEvent.click(within(card).getByRole('button', { name: t('panel.collapseTurn') }))
  })
  assert.equal(body.hidden, true, 'the toggle hides the card body')
  assert.equal(
    within(card).getByRole('button', { name: t('panel.expandTurn') }).getAttribute('aria-expanded'),
    'false',
  )

  await act(async () => {
    fireEvent.click(within(card).getByRole('button', { name: t('panel.expandTurn') }))
  })
  assert.equal(body.hidden, false, 'the toggle restores the card body')

  const lead = card.querySelector('.wsl-card-head-lead')
  assert.ok(lead, 'the title area is a collapse target')
  await act(async () => {
    fireEvent.click(lead)
  })
  assert.equal(body.hidden, true, 'clicking the title area also collapses the card')
  await act(async () => {
    fireEvent.keyDown(lead, { key: 'Enter' })
  })
  assert.equal(body.hidden, false, 'the title area responds to Enter')

  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('panel.turnMode'), exact: true }))
  })
  assert.equal(
    view.queryByRole('button', { name: t('panel.collapseTurn') }),
    null,
    'the single-turn view needs no collapse control',
  )
})

test('the session view can reveal turns without network activity', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  assert.ok(pane, 'the search pane must be registered')

  const data = {
    v: 1,
    session: { searches: 1, returned: 2, cited: 1, occurrences: 1, fetched: 0, fetchFailed: 0 },
    turns: {
      1: {
        searchCalls: 1,
        returned: 2,
        cited: 1,
        local: 1,
        occurrences: 1,
        queries: ['alpha'],
        sourceCount: 1,
        fetchCount: 0,
        fetches: [],
        sources: [{ url: 'https://a.test/x', title: 'A', cited: true }],
      },
    },
  }
  function Harness({ value }) {
    return React.createElement(pane.component, {
      useProjection: () => value,
      useSessionTurns: () => [3, 2, 1],
      useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
      t,
    })
  }

  const view = await mount(React.createElement(Harness, { value: data }))
  assert.equal(view.queryAllByText(t('panel.noNetworkRecord')).length, 0, 'gaps stay hidden by default')

  const toggle = view.getByRole('button', { name: t('panel.allTurns'), exact: true })
  await act(async () => {
    fireEvent.click(toggle)
  })
  assert.equal(
    view.getAllByText(t('panel.noNetworkRecord')).length,
    2,
    'missing turns fill in as placeholders',
  )
  assert.ok(view.container.querySelector('[data-turn="3"].wsl-card-missing'))
  assert.ok(view.container.querySelector('[data-turn="2"].wsl-card-missing'))

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('panel.allTurns'), exact: true }))
  })
  assert.equal(
    view.queryAllByText(t('panel.noNetworkRecord')).length,
    0,
    'turning the switch off returns to the sparse view',
  )
})

const failedStatsFixture = {
  timeZone: 'Asia/Shanghai',
  from: '2026-11-14',
  to: '2026-11-20',
  generatedAt: '2026-11-20T10:00:00.000Z',
  coverage: { files: 1, unreadableFiles: 0, matchedRecords: 3, earliestDay: '2026-11-01' },
  totals: { calls: 3, queries: 3, sessions: 1, failedCalls: 2, sources: 1 },
  daily: [{ day: '2026-11-14', calls: 3, queries: 3, sessions: 1, failedCalls: 2, sources: 1 }],
  keywords: {
    queries: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh', count: 3 }] },
    terms: { total: 3, distinct: 1, overflow: 0, items: [{ text: 'dsh', count: 3 }] },
  },
  fetch: {
    calls: 2,
    failedCalls: 1,
    succeededCalls: 1,
    failedRate: 0.5,
    truncatedCalls: 0,
    distinctHosts: 1,
    statuses: [],
    hosts: [],
    errors: [],
  },
  hosts: [],
}

test('a failed log request can be retried from the error state', async () => {
  let attempts = 0
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    attempts += 1
    if (attempts === 1) throw new Error('offline')
    return logResponse([], 0)
  }
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })
  await act(async () => {})
  assert.ok(
    view.getAllByText(t('log.loadFailed', { message: 'offline' })).length > 0,
    'the failure is visible',
  )
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.retry') }))
  })
  await act(async () => {})
  assert.equal(requests.length, 2, 'retry issues a fresh request')
  assert.equal(view.queryByText(t('log.loadFailed', { message: 'offline' })), null)
})

test('failed count metrics drill into the log with prefilled filters', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    if (String(url).includes('/stats')) return response({ ok: true, value: failedStatsFixture })
    return logResponse([], 0)
  }
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})

  await act(async () => {
    fireEvent.click(view.getByTitle(t('stats.drillFailed')))
  })
  let request = new URL(requests.filter((url) => url.includes('/logs')).at(-1), 'http://local.test')
  assert.equal(request.searchParams.get('status'), 'failed')
  assert.equal(request.searchParams.get('tool'), null)

  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabFetch') }))
  })
  await act(async () => {
    fireEvent.click(view.getByTitle(t('stats.drillFetchFailed')))
  })
  request = new URL(requests.filter((url) => url.includes('/logs')).at(-1), 'http://local.test')
  assert.equal(request.searchParams.get('tool'), 'web_fetch')
  assert.equal(request.searchParams.get('status'), 'failed')
})

test('quick results copy to the clipboard as a Markdown link list', async () => {
  let copied = ''
  const originalClipboard = navigator.clipboard
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text) => {
        copied = text
      },
    },
  })
  globalThis.fetch = async () =>
    response({
      ok: true,
      value: {
        sources: [
          { title: 'Alpha [docs]', url: 'https://alpha.test/a' },
          { url: 'https://beta.test/b' },
          { title: 'Gamma', url: 'https://gamma.test/a(b)' },
        ],
      },
    })
  try {
    const view = await mount(
      React.createElement(quickSlot.component, { t, sessionId: 'quick-copy' }),
    )
    await act(async () => {
      fireEvent.change(view.getByRole('searchbox', { name: t('quick.inputLabel') }), {
        target: { value: 'copy me' },
      })
    })
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: t('quick.search'), exact: true }))
    })
    await act(async () => {})
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: t('copy.results') }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(
      copied,
      [
        '- [Alpha \\[docs\\]](https://alpha.test/a)',
        '- [https://beta.test/b](https://beta.test/b)',
        '- [Gamma](<https://gamma.test/a(b)>)',
      ].join('\n'),
    )
    assert.ok(view.getByRole('button', { name: t('copy.copied') }), 'the button confirms the copy')
    assert.ok(
      view.getAllByRole('status').some((node) => node.textContent === t('copy.copied')),
      'the copy result is announced through a live region',
    )
  } finally {
    if (originalClipboard === undefined) delete navigator.clipboard
    else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: originalClipboard })
  }
})

test('statistics view and log filters survive remounts', async () => {
  globalThis.fetch = async (url) =>
    String(url).includes('/stats') ? response({ ok: true, value: failedStatsFixture }) : logResponse([], 0)

  const first = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  await act(async () => {
    fireEvent.click(first.getByRole('radio', { name: t('stats.range', { count: 7 }) }))
  })
  await act(async () => {
    fireEvent.click(first.getByRole('tab', { name: t('stats.keywordsTitle') }))
  })
  first.unmount()

  const second = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  assert.equal(
    second.getByRole('radio', { name: t('stats.range', { count: 7 }) }).getAttribute('aria-checked'),
    'true',
    'the selected range is restored',
  )
  assert.equal(
    second.getByRole('tab', { name: t('stats.keywordsTitle') }).getAttribute('aria-selected'),
    'true',
    'the active tab is restored',
  )
  await act(async () => {
    fireEvent.click(second.getByRole('tab', { name: t('stats.tabLogs') }))
  })
  await act(async () => {})
  await act(async () => {
    fireEvent.change(second.getByRole('combobox', { name: t('log.filterTool') }), {
      target: { value: 'web_fetch' },
    })
  })
  await act(async () => {})
  second.unmount()

  const third = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  assert.equal(
    third.getByRole('tab', { name: t('stats.tabLogs') }).getAttribute('aria-selected'),
    'true',
    'the active tab still points at the log view',
  )
  assert.equal(
    third.getByRole('combobox', { name: t('log.filterTool') }).value,
    'web_fetch',
    'the log tool filter is restored',
  )
})

test('sidebar scope, source filter and grouping survive remounts', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  const data = {
    v: 1,
    session: { searches: 1, returned: 2, cited: 1, occurrences: 1, fetched: 0, fetchFailed: 0 },
    turns: {
      1: {
        searchCalls: 1,
        returned: 2,
        cited: 1,
        local: 1,
        occurrences: 1,
        queries: ['alpha'],
        sourceCount: 2,
        fetchCount: 0,
        fetches: [],
        failedFetchCount: 0,
        failedFetches: [],
        sources: [
          { url: 'https://a.test/x', title: 'A', cited: true },
          { url: 'https://b.test/y', title: 'B', cited: false },
        ],
      },
    },
  }
  function Harness() {
    return React.createElement(pane.component, {
      useProjection: () => data,
      useSessionTurns: () => [1],
      useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
      t,
    })
  }
  const first = await mount(React.createElement(Harness))
  await act(async () => {
    fireEvent.click(first.getByRole('radio', { name: t('panel.turnMode') }))
  })
  await act(async () => {
    fireEvent.click(first.getByRole('radio', { name: t('panel.filterCited') }))
  })
  await act(async () => {
    fireEvent.click(first.getByRole('button', { name: t('panel.groupByDomain') }))
  })
  first.unmount()

  const second = await mount(React.createElement(Harness))
  assert.equal(
    second.getByRole('radio', { name: t('panel.turnMode') }).getAttribute('aria-checked'),
    'true',
    'the turn scope is restored',
  )
  assert.equal(
    second.getByRole('radio', { name: t('panel.filterCited') }).getAttribute('aria-checked'),
    'true',
    'the source filter is restored',
  )
  assert.equal(
    second.getByRole('button', { name: t('panel.groupByDomain') }).getAttribute('aria-pressed'),
    'true',
    'domain grouping is restored',
  )
})

test('restoring default filters clears saved preferences and resets the statistics view', async () => {
  globalThis.fetch = async (url) =>
    String(url).includes('/stats') ? response({ ok: true, value: failedStatsFixture }) : logResponse([], 0)
  localStorage.setItem('dsh.web-search-insights.panel.group-mode', '"domain"')

  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('stats.range', { count: 7 }) }))
  })
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.keywordsTitle') }))
  })
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabLogs') }))
  })
  await act(async () => {})
  await act(async () => {
    fireEvent.change(view.getByRole('combobox', { name: t('log.filterTool') }), {
      target: { value: 'web_fetch' },
    })
  })
  await act(async () => {})

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('stats.resetPrefs') }))
  })
  await act(async () => {})

  assert.equal(
    view.getByRole('radio', { name: t('stats.range', { count: 30 }) }).getAttribute('aria-checked'),
    'true',
    'the range returns to the default',
  )
  assert.equal(
    view.getByRole('tab', { name: t('stats.metricCalls') }).getAttribute('aria-selected'),
    'true',
    'the view returns to the default tab',
  )
  assert.equal(
    localStorage.getItem('dsh.web-search-insights.panel.group-mode'),
    null,
    'unmounted panel preferences are removed',
  )
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabLogs') }))
  })
  await act(async () => {})
  assert.equal(
    view.getByRole('combobox', { name: t('log.filterTool') }).value,
    '',
    'the log tool filter returns to all tools',
  )
})

test('quick search remembers the limit, removes single history entries and uses the composer', async () => {
  globalThis.fetch = async () => response({ ok: true, value: { sources: [] } })
  const inserted = []
  const view = await mount(
    React.createElement(quickSlot.component, {
      t,
      sessionId: 'quick-limit-a',
      insertIntoComposer: (text) => {
        inserted.push(text)
        return 'applied'
      },
    }),
  )
  await act(async () => {
    fireEvent.change(view.getByRole('combobox', { name: t('quick.limit') }), {
      target: { value: '5' },
    })
  })
  await act(async () => {
    fireEvent.change(view.getByRole('searchbox', { name: t('quick.inputLabel') }), {
      target: { value: 'alpha' },
    })
  })
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('quick.search'), exact: true }))
  })
  await act(async () => {})

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('quick.toComposer') }))
  })
  assert.deepEqual(inserted, ['alpha'], 'the composer receives the current keyword')
  assert.ok(
    view.getAllByRole('status').some((node) =>
      node.textContent.includes(t('quick.composerAdded', { query: 'alpha' })),
    ),
    'the composer result is announced',
  )

  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: `${t('quick.history')} (1)` }))
  })
  await act(async () => {
    fireEvent.click(
      view.getByRole('button', { name: t('quick.removeHistory', { query: 'alpha' }) }),
    )
  })
  assert.equal(
    localStorage.getItem('dsh.web-search-insights.quick-search.history'),
    '[]',
    'one history entry can be removed without clearing the rest',
  )
  view.unmount()

  const second = await mount(
    React.createElement(quickSlot.component, { t, sessionId: 'quick-limit-b' }),
  )
  assert.equal(
    second.getByRole('combobox', { name: t('quick.limit') }).value,
    '5',
    'a new session starts with the last chosen limit',
  )
})

test('statistics exports link to the current window and filter', async () => {
  globalThis.fetch = async (url) =>
    String(url).includes('/stats') ? response({ ok: true, value: failedStatsFixture }) : logResponse([], 0)
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})

  const jsonHref = view.getByRole('link', { name: t('stats.exportJson') }).getAttribute('href')
  const csvHref = view.getByRole('link', { name: t('stats.exportCsv') }).getAttribute('href')
  const jsonUrl = new URL(jsonHref, 'http://local.test')
  const csvUrl = new URL(csvHref, 'http://local.test')
  assert.equal(jsonUrl.pathname, '/api/dsh-web-search-insights/stats')
  assert.equal(jsonUrl.searchParams.get('days'), '30')
  assert.equal(jsonUrl.searchParams.get('format'), 'json')
  assert.equal(csvUrl.searchParams.get('format'), 'csv')
})

test('empty statistics and log views point at the next step', async () => {
  const emptyStats = {
    ...failedStatsFixture,
    totals: { calls: 0, queries: 0, sessions: 0, failedCalls: 0, sources: 0 },
    daily: [],
    keywords: {
      queries: { total: 0, distinct: 0, overflow: 0, items: [] },
      terms: { total: 0, distinct: 0, overflow: 0, items: [] },
    },
    fetch: {
      ...failedStatsFixture.fetch,
      calls: 0,
      failedCalls: 0,
      succeededCalls: 0,
      failedRate: 0,
      distinctHosts: 0,
    },
    hosts: [],
  }
  globalThis.fetch = async (url) =>
    String(url).includes('/stats') ? response({ ok: true, value: emptyStats }) : logResponse([], 0)
  const statsView = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  assert.ok(statsView.getByText(t('stats.emptyHint')), 'the empty statistics view names quick search')
  statsView.unmount()

  const logView = await mount(configElement())
  await act(async () => {
    fireEvent.click(logView.getByRole('button', { name: t('log.open') }))
  })
  await act(async () => {})
  assert.ok(logView.getByText(t('log.emptyHint')), 'an empty log explains how records are produced')
  await act(async () => {
    fireEvent.change(logView.getByRole('combobox', { name: t('log.filterTool') }), {
      target: { value: 'web_fetch' },
    })
  })
  await act(async () => {})
  assert.ok(logView.getByText(t('log.noMatchesHint')), 'a filtered empty log suggests clearing filters')
})

test('the sidebar can focus failed fetches', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  const data = {
    v: 1,
    session: { searches: 1, returned: 1, cited: 1, occurrences: 1, fetched: 1, fetchFailed: 1 },
    turns: {
      1: {
        searchCalls: 1,
        returned: 1,
        cited: 1,
        local: 1,
        occurrences: 1,
        queries: ['alpha'],
        sourceCount: 1,
        fetchCount: 1,
        fetches: [{ url: 'https://ok.test/a', statusCode: 200 }],
        failedFetchCount: 1,
        failedFetches: [{ url: 'https://bad.test/x' }],
        sources: [{ url: 'https://a.test/x', title: 'A', cited: true }],
      },
    },
  }
  function Harness() {
    return React.createElement(pane.component, {
      useProjection: () => data,
      useSessionTurns: () => [1],
      useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
      t,
    })
  }
  const view = await mount(React.createElement(Harness))
  const filter = view.getByRole('radio', { name: t('panel.filterFailed') })
  assert.notEqual(filter.getAttribute('aria-disabled'), 'true')
  await act(async () => {
    fireEvent.click(filter)
  })
  assert.deepEqual(
    view.getAllByRole('link').map((link) => link.getAttribute('href')),
    ['https://bad.test/x'],
    'only the failed fetch remains visible',
  )
})

test('log filters accept session and turn and mirror them into the URL', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([], 0)
  }
  const view = await mount(configElement())
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('log.open') }))
  })
  await act(async () => {})
  await act(async () => {
    fireEvent.change(view.getByLabelText(t('log.filterSession')), { target: { value: 'session-9' } })
  })
  await act(async () => {
    fireEvent.keyDown(view.getByLabelText(t('log.filterSession')), { key: 'Enter' })
  })
  await act(async () => {
    fireEvent.change(view.getByLabelText(t('log.filterTurn')), { target: { value: '3' } })
  })
  await act(async () => {
    fireEvent.keyDown(view.getByLabelText(t('log.filterTurn')), { key: 'Enter' })
  })
  await act(async () => {})

  const lastRequest = new URL(requests.at(-1), 'http://local.test')
  assert.equal(lastRequest.searchParams.get('session'), 'session-9')
  assert.equal(lastRequest.searchParams.get('turn'), '3')
  const pageUrl = new URL(window.location.href)
  assert.equal(pageUrl.searchParams.get('wsi.session'), 'session-9')
  assert.equal(pageUrl.searchParams.get('wsi.turn'), '3')
})

test('custom statistics range compares against the previous period', async () => {
  const requests = []
  const previousFixture = {
    ...failedStatsFixture,
    from: '2026-11-07',
    to: '2026-11-13',
    totals: { calls: 2, queries: 2, sessions: 1, failedCalls: 0, sources: 0 },
    daily: [],
  }
  globalThis.fetch = async (url) => {
    const text = String(url)
    requests.push(text)
    if (!text.includes('/stats')) return logResponse([], 0)
    const parsed = new URL(text, 'http://local.test')
    if (parsed.searchParams.get('from') === '2026-11-07') {
      return response({ ok: true, value: previousFixture })
    }
    if (parsed.searchParams.get('from') === '2026-12-01') {
      return response({
        ok: true,
        value: { ...failedStatsFixture, from: '2026-12-01', to: '2026-12-01' },
      })
    }
    return response({ ok: true, value: failedStatsFixture })
  }
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  await act(async () => {})
  assert.ok(
    view.getAllByText(t('stats.compare', { change: '+50%' })).length > 0,
    'the overview compares the current window with the previous one',
  )

  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('stats.rangeCustom') }))
  })
  await act(async () => {})
  await act(async () => {
    fireEvent.change(view.getByLabelText(t('stats.rangeFrom')), {
      target: { value: '2026-12-01' },
    })
  })
  await act(async () => {
    fireEvent.change(view.getByLabelText(t('stats.rangeTo')), {
      target: { value: '2026-12-01' },
    })
  })
  await act(async () => {})
  const custom = requests
    .map((url) => new URL(url, 'http://local.test'))
    .find(
      (url) =>
        url.pathname === '/api/dsh-web-search-insights/stats' &&
        url.searchParams.get('from') === '2026-12-01' &&
        url.searchParams.get('to') === '2026-12-01',
    )
  assert.ok(custom, 'a custom range sends from/to to the stats route')
  assert.equal(custom.searchParams.get('days'), null)
})

test('statistics refresh once when the page regains focus', async () => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return String(url).includes('/stats')
      ? response({ ok: true, value: failedStatsFixture })
      : logResponse([], 0)
  }
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  const before = requests.length
  await act(async () => {
    window.dispatchEvent(new window.Event('focus'))
  })
  await act(async () => {})
  assert.ok(requests.length > before)
  assert.ok(
    requests.slice(before).some((url) => url.includes('refresh=1')),
    'the focus refresh uses the existing one-shot refresh path',
  )
})

test('statistics refresh when sessions start or stop running', async () => {
  let snapshot = { byId: { 'session-running': { running: false } } }
  let listener
  const sessionList = {
    getSnapshot: () => snapshot,
    subscribe: (callback) => {
      listener = callback
      return () => {
        listener = undefined
      }
    },
  }
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return String(url).includes('/stats')
      ? response({ ok: true, value: failedStatsFixture })
      : logResponse([], 0)
  }
  await mount(React.createElement(statsSlot.component, { t, sessionList }))
  await act(async () => {})
  assert.equal(typeof listener, 'function')
  snapshot = { byId: { 'session-running': { running: true } } }
  await act(async () => {
    listener()
  })
  await act(async () => {})
  assert.ok(requests.some((url) => url.includes('refresh=1')))
})

test('the sidebar navigates turns and shows fetch duration and failures', async () => {
  const pane = registrations.find(
    (entry) =>
      entry.options.name === 'sidebar.right.pane.tab' &&
      entry.options.key === 'dsh-web-search-insights',
  )
  const turn = (number, extra = {}) => ({
    searchCalls: 1,
    returned: 1,
    cited: 1,
    local: 1,
    occurrences: 1,
    queries: [`q${number}`],
    sourceCount: 1,
    fetchCount: 0,
    fetches: [],
    failedFetchCount: 0,
    failedFetches: [],
    sources: [],
    ...extra,
  })
  const data = {
    v: 1,
    session: { searches: 3, returned: 3, cited: 3, occurrences: 3, fetched: 1, fetchFailed: 1 },
    turns: {
      1: turn(1),
      2: turn(2, {
        fetchCount: 1,
        fetches: [{ url: 'https://ok.test/a', statusCode: 200, durationMs: 80 }],
        failedFetchCount: 1,
        failedFetches: [{ url: 'https://bad.test/x', durationMs: 120, error: 'timeout' }],
        sources: [{ url: 'https://a.test/x', title: 'A', cited: true }],
      }),
      3: turn(3),
    },
  }
  function Harness() {
    return React.createElement(pane.component, {
      useProjection: () => data,
      useSessionTurns: () => [3, 2, 1],
      useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
      t,
    })
  }
  const view = await mount(React.createElement(Harness))
  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('panel.turnMode') }))
  })
  assert.equal(view.getByRole('button', { name: t('panel.latestTurn') }).disabled, true)
  assert.equal(view.getByRole('button', { name: t('panel.nextTurn') }).disabled, true)
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('panel.prevTurn') }))
  })
  assert.equal(view.container.querySelector('.wsl-card').getAttribute('data-turn'), '2')
  assert.ok(view.getByText('timeout'), 'the failed fetch shows its reason inline')
  assert.ok(view.getByText('120 ms'), 'the failed fetch shows its duration inline')
  assert.ok(view.getByText('80 ms'), 'the successful fetch shows its duration inline')
  const copy = view.getByRole('button', { name: t('copy.sources') })
  assert.ok(copy.closest('.wsl-card-tail'), 'the source copy action lives in the card header')
  assert.equal(view.container.querySelector('.wsl-sources-head'), null, 'no separate body row remains')
  await act(async () => {
    fireEvent.click(view.getByRole('button', { name: t('panel.nextTurn') }))
  })
  assert.equal(view.container.querySelector('.wsl-card').getAttribute('data-turn'), '3')
})

test('source insights can filter by domain text and health', async () => {
  const hosts = [
    {
      host: 'example.com',
      appearances: 5,
      sourceUrls: 2,
      citedUrls: 1,
      citationRate: 0.5,
      fetchCalls: 2,
      fetchFailed: 1,
      fetchSuccessRate: 0.5,
      avgFetchMs: 80,
      lastSeen: '2026-11-20T10:00:00.000Z',
    },
    {
      host: 'low.test',
      appearances: 4,
      sourceUrls: 2,
      citedUrls: 0,
      citationRate: 0,
      fetchCalls: 0,
      fetchFailed: 0,
      fetchSuccessRate: null,
      avgFetchMs: null,
      lastSeen: '2026-11-19T10:00:00.000Z',
    },
    {
      host: 'strong.test',
      appearances: 4,
      sourceUrls: 2,
      citedUrls: 2,
      citationRate: 1,
      fetchCalls: 1,
      fetchFailed: 0,
      fetchSuccessRate: 1,
      avgFetchMs: 20,
      lastSeen: '2026-11-18T10:00:00.000Z',
    },
  ]
  globalThis.fetch = async (url) =>
    String(url).includes('/stats')
      ? response({ ok: true, value: { ...failedStatsFixture, hosts } })
      : logResponse([], 0)
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabHosts') }))
  })
  const search = view.getByLabelText(t('stats.hostSearchLabel'))
  await act(async () => {
    fireEvent.change(search, { target: { value: 'low' } })
  })
  assert.ok(view.getByRole('button', { name: 'low.test' }))
  assert.equal(view.queryByRole('button', { name: 'example.com' }), null)
  await act(async () => {
    fireEvent.change(search, { target: { value: '' } })
  })
  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('stats.hostFilterFailed') }))
  })
  assert.ok(view.getByRole('button', { name: 'example.com' }))
  assert.equal(view.queryByRole('button', { name: 'low.test' }), null)
  await act(async () => {
    fireEvent.click(view.getByRole('radio', { name: t('stats.hostFilterLowCitation') }))
  })
  assert.ok(view.getByRole('button', { name: 'low.test' }))
  assert.equal(view.queryByRole('button', { name: 'example.com' }), null)
})

test('quality tab surfaces repeated queries and fetches', async () => {
  const withDuplicates = {
    ...failedStatsFixture,
    quality: {
      funnel: { searches: 3, sources: 1, cited: 0, fetches: 2, fetchSucceeded: 1 },
      avgSourcesPerSearch: 0.33,
      searchTruncatedCalls: 0,
      searchTruncatedRate: 0,
      fetchCoverage: 0.67,
      fetchSuccessRate: 0.5,
      sourceHosts: [],
      duration: { samples: 1, avg: 100, p50: 100, p95: 100, slowCalls: 0, thresholdMs: 3000, calls: [] },
      citation: {
        turns: 0,
        sessions: 0,
        cited: 0,
        returned: 0,
        rate: 0,
        window: { cited: 0, returned: 0, rate: 0 },
      },
    },
    duplicates: {
      queries: { total: 4, distinct: 2, redundant: 1, items: [{ text: 'alpha', count: 2 }] },
      fetches: {
        total: 2,
        distinct: 1,
        redundant: 1,
        items: [{ url: 'https://repeated.test/a', count: 2 }],
      },
    },
  }
  globalThis.fetch = async (url) =>
    String(url).includes('/stats')
      ? response({ ok: true, value: withDuplicates })
      : logResponse([], 0)
  const view = await mount(React.createElement(statsSlot.component, { t }))
  await act(async () => {})
  await act(async () => {
    fireEvent.click(view.getByRole('tab', { name: t('stats.tabQuality') }))
  })
  assert.ok(view.getByText('alpha'))
  assert.ok(view.getByText('https://repeated.test/a'))
  assert.ok(view.getAllByText(/可减少 1 次/).length > 0)
})

test('a shared log URL seeds filters and opens the statistics panel', async () => {
  window.history.replaceState(
    null,
    '',
    '/?wsi.session=session-7&wsi.turn=2&wsi.status=failed',
  )
  let selected
  const deepCtx = {
    ...ctx,
    layout: {
      selectPanel(panelId) {
        selected = panelId
      },
    },
  }
  client.apply(deepCtx)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(selected, 'dsh-web-search-stats')
  const stored = JSON.parse(
    localStorage.getItem('dsh.web-search-insights.log-filters'),
  )
  assert.equal(stored.session, 'session-7')
  assert.equal(stored.turn, '2')
  assert.equal(stored.status, 'failed')
})
