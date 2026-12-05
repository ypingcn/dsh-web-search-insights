import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import TestRenderer, { act } from 'react-test-renderer'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let captured
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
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
  let renderer
  await act(async () => {
    renderer = TestRenderer.create(element)
  })
  return renderer
}

async function unmount(renderer) {
  await act(async () => {
    renderer.unmount()
  })
}

function byClass(renderer, className, type) {
  return renderer.root.find((node) => node.type === type && node.props.className === className)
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

test.after(() => {
  globalThis.fetch = originalFetch
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

test('quick search keeps results attributed through edits, loading, failure and cancellation', async (context) => {
  const requests = []
  globalThis.fetch = (_url, options) => {
    const pending = deferred()
    requests.push({ options, ...pending })
    return pending.promise
  }
  const renderer = await mount(React.createElement(quickSlot.component, { t, sessionId: 'quick-attribution' }))
  context.after(() => unmount(renderer))
  const editQuery = async (value) => act(async () => {
    byClass(renderer, 'wsq-input', 'input').props.onChange({ target: { value } })
  })
  const submit = async () => act(async () => {
    byClass(renderer, 'wsq-form', 'form').props.onSubmit({ preventDefault() {} })
  })
  const hasText = (text) => renderer.root.findAll(
    (node) => node.type === 'p' && node.children.join('') === text,
  ).length > 0
  const assertOldResults = () => {
    assert.equal(hasText(t('quick.resultQuery', { query: 'alpha' })), true, 'the retained results name their own query')
    assert.equal(renderer.root.findAllByType('a').some((node) => node.props.href === 'https://alpha.test/'), true)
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
  assert.ok(JSON.stringify(renderer.toJSON()).includes(t('quick.searchingQuery', { query: 'beta' })))
  await editQuery('gamma')
  assertOldResults()
  assert.ok(JSON.stringify(renderer.toJSON()).includes(t('quick.searchingQuery', { query: 'beta' })), 'loading names the submitted query, not the draft')
  await act(async () => {
    requests[1].resolve(response({ ok: false, error: { message: 'beta failed' } }))
  })
  assertOldResults()
  assert.equal(byClass(renderer, 'wsq-input', 'input').props.value, 'gamma', 'failure cannot overwrite the newer draft')
  assert.equal(hasText(t('quick.searchError', { query: 'beta', message: 'beta failed' })), true)

  await submit()
  await act(async () => {
    byClass(renderer, 'wsq-cancel', 'button').props.onClick()
  })
  assert.equal(requests[2].options.signal.aborted, true)
  assertOldResults()
  await act(async () => {
    requests[2].resolve(response({ ok: true, value: { sources: [{ title: 'Late', url: 'https://late.test/' }] } }))
  })
  assertOldResults()
})

test('quick search preserves a newer draft when results arrive and labels empty results', async (context) => {
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  const renderer = await mount(React.createElement(quickSlot.component, { t, sessionId: 'quick-empty-attribution' }))
  context.after(() => unmount(renderer))
  const head = byClass(renderer, 'wsq-head', 'div')
  assert.ok(head.findAllByType('p').some((node) => node.children.join('') === t('quick.scopeNote')), 'the non-recording note is always visible below the title')
  await act(async () => {
    byClass(renderer, 'wsq-input', 'input').props.onChange({ target: { value: 'empty query' } })
  })
  await act(async () => {
    byClass(renderer, 'wsq-form', 'form').props.onSubmit({ preventDefault() {} })
  })
  await act(async () => {
    byClass(renderer, 'wsq-input', 'input').props.onChange({ target: { value: 'new draft' } })
  })
  await act(async () => {
    pending.resolve(response({ ok: true, value: { sources: [] } }))
  })
  assert.equal(byClass(renderer, 'wsq-input', 'input').props.value, 'new draft')
  assert.ok(renderer.root.findAllByType('p').some((node) => node.children.join('') === t('quick.resultQuery', { query: 'empty query' })))
  assert.ok(renderer.root.findAllByType('p').some((node) => node.children.join('') === t('quick.noResults')))
})

test('a stale log response cannot replace a newer filtered page', async (context) => {
  const requests = []
  globalThis.fetch = (_url, options) => {
    const pending = deferred()
    requests.push({ options, ...pending })
    return pending.promise
  }
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))

  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })
  assert.equal(requests.length, 1)
  await act(async () => {
    renderer.root
      .find((node) => node.type === 'select' && node.props['aria-label'] === t('log.filterTool'))
      .props.onChange({ target: { value: 'web_fetch' } })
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
    renderer.root.findAll((node) => node.type === 'span' && node.props.className === 'wsl-log-summary')
      .map((node) => node.children.join('')),
    ['https://fresh.test/'],
  )

  const stale = { callId: 'stale', tool: 'web_fetch', url: 'https://stale.test/', queries: ['old'] }
  await act(async () => {
    requests[0].resolve(logResponse([stale], 1))
    await requests[0].promise
  })
  assert.deepEqual(
    renderer.root.findAll((node) => node.type === 'span' && node.props.className === 'wsl-log-summary')
      .map((node) => node.children.join('')),
    ['https://fresh.test/'],
    'a late response from the aborted request is ignored',
  )
})

test('raw log URLs only become links for HTTP and HTTPS', async (context) => {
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
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })

  const hrefs = []
  const expandButtons = renderer.root.findAll(
    (node) => node.type === 'button' && node.props.className === 'wsl-log-row-toggle',
  )
  for (const button of expandButtons) {
    await act(async () => {
      button.props.onClick()
    })
    hrefs.push(...renderer.root.findAllByType('a').map((node) => node.props.href))
  }
  assert.deepEqual(hrefs, [safe, safe], 'unsafe and malformed URLs remain non-clickable text')
  const rendered = JSON.stringify(renderer.toJSON())
  assert.match(rendered, /javascript:alert\(1\)/)
  assert.match(rendered, /ftp:\/\/files\.test\/a/)
})

test('expanded log details align metadata, preserve long queries and reveal every source', async (context) => {
  const sources = Array.from({ length: 23 }, (_, i) => ({ title: `Source ${i + 1}`, url: `https://source${i + 1}.test/long/path` }))
  const records = [
    { callId: 'detail-search', tool: 'web_search', ok: true, ts: '2026-01-01T00:00:00Z', queries: ['a long query '.repeat(30)], executeMs: 0, queueMs: 12, turn: 4, sources },
    { callId: 'detail-fetch', tool: 'web_fetch', ok: false, ts: '2026-01-01T00:00:01Z', url: 'https://request.test/', finalUrl: 'https://final.test/', statusCode: 404, error: { code: 'HTTP_ERROR', message: 'Page not found' } },
  ]
  globalThis.fetch = async () => logResponse(records)
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => { byClass(renderer, 'wsl-log-toggle', 'button').props.onClick() })
  const buttons = renderer.root.findAll((node) => node.type === 'button' && node.props.className === 'wsl-log-row-toggle')
  await act(async () => { buttons[0].props.onClick() })
  const searchDetail = byClass(renderer, 'wsl-log-detail', 'div')
  const searchDetailId = searchDetail.props.id
  assert.equal(buttons[0].props['aria-controls'], searchDetailId)
  assert.ok(searchDetail.findAllByType('dl').length > 0, 'metadata has label/value semantics')
  assert.ok(JSON.stringify(searchDetail.toJSON?.() ?? renderer.toJSON()).includes('0 ms'), 'zero execution time is meaningful')
  assert.equal(searchDetail.findAllByType('a').length, 23, 'sources beyond the old 20-item cutoff remain reachable')
  assert.equal(searchDetail.findAllByType('details').length, 0, 'all sources are displayed without a disclosure')
  assert.equal(searchDetail.findAllByType('summary').length, 0)
  assert.equal(searchDetail.findAllByType('ol').length, 1, 'all sources share one continuous list')
  assert.ok(searchDetail.findAllByType('li').some((node) => node.children.includes(records[0].queries[0])), 'full query is preserved')
  await act(async () => { buttons[1].props.onClick() })
  const fetchDetail = byClass(renderer, 'wsl-log-detail', 'div')
  const text = JSON.stringify(renderer.toJSON())
  assert.match(text, /HTTP_ERROR/)
  assert.match(text, /404/)
  assert.equal(fetchDetail.findAllByType('a').length, 2, 'request and redirect URLs remain separate')
  assert.equal(buttons[1].props['aria-controls'], fetchDetail.props.id)
  assert.notEqual(searchDetailId, fetchDetail.props.id)
})

test('statistics log details do not offer unavailable session or turn navigation', async (context) => {
  globalThis.fetch = async (url) => String(url).includes('/stats')
    ? response({ ok: true, value: { totals: { calls: 1 } } })
    : logResponse([
        { callId: 'with-turn', tool: 'web_fetch', sessionId: 's1', turn: 2, url: 'https://example.test/', ok: true },
        { callId: 'session-only', tool: 'web_fetch', sessionId: 's2', url: 'https://example.test/', ok: true },
      ])
  const renderer = await mount(React.createElement(statsSlot.component, { t, openTurnPanel() {} }))
  context.after(() => unmount(renderer))
  await act(async () => {
    renderer.root.find((node) => node.type === 'button' && node.props.role === 'tab' && node.children.join('') === t('stats.tabLogs')).props.onClick()
  })
  for (const button of renderer.root.findAll((node) => node.type === 'button' && node.props.className === 'wsl-log-row-toggle')) {
    await act(async () => { button.props.onClick() })
    const detail = byClass(renderer, 'wsl-log-detail', 'div')
    assert.equal(detail.findAllByType('button').length, 0, 'read-only detail has no broken navigation actions')
  }
})

test('sparse legacy fetch details preserve the HTTP status without an outcome flag', async (context) => {
  globalThis.fetch = async () => logResponse([{ callId: 'legacy-http', tool: 'web_fetch', url: 'https://legacy.test/', statusCode: 206 }])
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => { byClass(renderer, 'wsl-log-toggle', 'button').props.onClick() })
  await act(async () => { byClass(renderer, 'wsl-log-row-toggle', 'button').props.onClick() })
  assert.match(JSON.stringify(renderer.toJSON()), /HTTP 206/)
})

test('filters travel as one normalized query', async (context) => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })

  const selects = renderer.root.findAll((node) => node.type === 'select')
  await act(async () => {
    selects[0].props.onChange({ target: { value: 'web_fetch' } })
  })
  await act(async () => {
    selects[1].props.onChange({ target: { value: 'failed' } })
  })
  const inputByLabel = (label) =>
    renderer.root.find((node) => node.type === 'input' && node.props['aria-label'] === label)
  await act(async () => {
    inputByLabel(t('log.filterFrom')).props.onChange({ target: { value: '2026-11-01' } })
  })
  await act(async () => {
    inputByLabel(t('log.filterTo')).props.onChange({ target: { value: '2026-11-20' } })
  })
  await act(async () => {
    inputByLabel(t('log.filterHost')).props.onChange({ target: { value: 'www.Example.com' } })
  })
  await act(async () => {
    inputByLabel(t('log.filterHost')).props.onKeyDown({ key: 'Enter', preventDefault() {} })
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
    renderer.root.findAll((node) => node.props.className === 'wsl-log-export').length,
    0,
    'the log tab offers no export affordance',
  )
  assert.equal(
    renderer.root.findAll((node) => node.props.className === 'wsl-log-filter-actions').length,
    0,
    'no apply/clear bar remains; the toolbar owns those actions',
  )

  const reset = renderer.root.find(
    (node) => node.type === 'button' && node.children.join('') === t('log.reset'),
  )
  assert.ok(reset, 'the reset button sits in the toolbar')
  await act(async () => {
    reset.props.onClick()
  })
  const resetRequest = new URL(requests.at(-1), 'http://local.test')
  assert.equal(resetRequest.searchParams.get('tool'), null, 'reset drops the tool filter')
  assert.equal(resetRequest.searchParams.get('status'), null, 'reset drops the outcome filter')
  assert.equal(resetRequest.searchParams.get('from'), null, 'reset drops the start date')
  assert.equal(resetRequest.searchParams.get('to'), null, 'reset drops the end date')
  assert.equal(resetRequest.searchParams.get('host'), null, 'reset drops the domain filter')
})

test('a day or keyword in the statistics view drills into filtered logs', async (context) => {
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
  }
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    if (String(url).includes('/stats')) return response({ ok: true, value: statsFixture })
    return logResponse([])
  }
  const renderer = await mount(React.createElement(statsSlot.component, { t }))
  context.after(() => unmount(renderer))
  await act(async () => {})

  const bars = renderer.root.findAll(
    (node) => node.type === 'button' && node.props.className === 'wss-bar-slot',
  )
  assert.equal(bars.length, 2)
  await act(async () => {
    bars[0].props.onClick()
  })
  const dayRequest = new URL(
    requests.filter((url) => url.includes('/logs')).at(-1),
    'http://local.test',
  )
  assert.equal(dayRequest.searchParams.get('from'), '2026-11-14')
  assert.equal(dayRequest.searchParams.get('to'), '2026-11-14')
  assert.equal(dayRequest.searchParams.get('tool'), null, 'drill-down starts from a clean filter set')
  assert.equal(
    renderer.root.findAll((node) => node.props?.['aria-label'] === t('stats.rangeGroup')).length,
    0,
    'the log tab hides the range selector, which never scopes the list',
  )

  const keywordDrill = renderer.root.find(
    (node) => node.type === 'button' && node.props.className === 'wss-keyword-logs',
  )
  await act(async () => {
    keywordDrill.props.onClick()
  })
  const keywordRequest = new URL(
    requests.filter((url) => url.includes('/logs')).at(-1),
    'http://local.test',
  )
  assert.equal(keywordRequest.searchParams.get('q'), 'dsh 插件开发')
  assert.equal(keywordRequest.searchParams.get('from'), null, 'a keyword drill replaces the day filter')
})

test('same-origin requests rely on host authentication without a plugin header', async (context) => {
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    if (url.includes('/logs')) return logResponse([])
    if (url.includes('/stats')) return response({ ok: true, value: {} })
    return response({ ok: true, value: { sources: [], truncated: false } })
  }
  const renderers = []
  context.after(async () => {
    for (const renderer of renderers) await unmount(renderer)
  })
  renderers.push(await mount(configElement()))
  await act(async () => {
    byClass(renderers[0], 'wsl-log-toggle', 'button').props.onClick()
  })
  renderers.push(await mount(React.createElement(statsSlot.component, { t })))
  renderers.push(await mount(React.createElement(quickSlot.component, { t, sessionId: 'behavior-headers' })))
  await act(async () => {
    byClass(renderers[2], 'wsq-input', 'input').props.onChange({ target: { value: 'query' } })
  })
  await act(async () => {
    byClass(renderers[2], 'wsq-form', 'form').props.onSubmit({ preventDefault() {} })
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

test('only failed log rows carry a visible outcome badge', async (context) => {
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
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })

  const badges = renderer.root.findAll(
    (node) =>
      node.type === 'span' &&
      typeof node.props.className === 'string' &&
      node.props.className.startsWith('wsl-log-status'),
  )
  assert.equal(badges.length, 1, 'successful rows render no visible outcome badge')
  assert.equal(badges[0].props.className, 'wsl-log-status wsl-log-status-err')

  // The outcome still reaches assistive tech: the success row keeps sr-only text.
  const silentOk = renderer.root.findAll(
    (node) => node.type === 'span' && node.props.className === 'wsl-sr' && node.children.join('') === t('log.ok'),
  )
  assert.equal(silentOk.length, 1, 'the success outcome stays available to screen readers')
})

test('the fetch scope note sits behind a question-mark disclosure', async (context) => {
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
  const renderer = await mount(React.createElement(statsSlot.component, { t }))
  context.after(() => unmount(renderer))
  await act(async () => {})

  const fetchTab = renderer.root.find(
    (node) =>
      node.type === 'button' &&
      node.props.role === 'tab' &&
      node.children.join('') === t('stats.tabFetch'),
  )
  await act(async () => {
    fetchTab.props.onClick()
  })

  const info = () => byClass(renderer, 'wss-info', 'button')
  const scopeNote = () =>
    renderer.root.find(
      (node) => node.type === 'p' && node.props.id === info().props['aria-controls'],
    )
  assert.equal(info().props['aria-expanded'], 'false')
  assert.equal(scopeNote().props.hidden, true, 'the scope note starts hidden')

  await act(async () => {
    info().props.onClick()
  })
  assert.equal(info().props['aria-expanded'], 'true')
  assert.equal(scopeNote().props.hidden, false, 'pressing the question mark reveals the scope note')

  await act(async () => {
    info().props.onClick()
  })
  assert.equal(info().props['aria-expanded'], 'false')
  assert.equal(scopeNote().props.hidden, true, 'pressing again collapses it')

  const values = renderer.root
    .findAll((node) => node.type === 'strong' && node.props.className === 'wss-metric-value')
    .map((node) => node.children.join(''))
  assert.ok(values.includes('1（25%）'), 'the failure rate is parenthesised inside the failure value')
})

test('the log search waits for a typing pause and never leaks an IME composition', async (context) => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })
  assert.equal(requests.length, 1)

  const input = () => byClass(renderer, 'wsl-log-search-input', 'input')
  await act(async () => {
    input().props.onChange({ target: { value: 'cha' } })
  })
  assert.equal(requests.length, 1, 'typing alone does not fetch')
  assert.equal(input().props.value, 'cha', 'the draft renders immediately')

  // A live composition keeps the draft local no matter how long the pause is.
  await act(async () => {
    input().props.onCompositionStart()
  })
  await act(async () => {
    input().props.onChange({ target: { value: 'chajian' } })
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400))
  })
  assert.equal(requests.length, 1, 'a composition never reaches the host')
  assert.equal(input().props.value, 'chajian', 'the composing text stays visible')

  await act(async () => {
    input().props.onCompositionEnd()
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

test('log rows group by local day and expand from the row itself', async (context) => {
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
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })

  const localDays = new Set(records.map((record) => new Date(record.ts).toDateString()))
  const dayHeaders = renderer.root.findAll(
    (node) => node.type === 'h3' && node.props.className === 'wsl-log-day',
  )
  assert.equal(dayHeaders.length, localDays.size, 'one sticky header per local day')

  const reads = renderer.root.findAll(
    (node) => node.type === 'span' && node.props.className === 'wsl-log-time',
  )
  assert.ok(reads.length > 0)
  for (const node of reads) {
    assert.match(node.children.join(''), /^\d{1,2}:\d{2}:\d{2}$/, 'the row keeps only the clock time')
    assert.match(node.props.title, /\d{4}/, 'the full timestamp stays in the title')
  }

  const toggles = () =>
    renderer.root.findAll(
      (node) => node.type === 'button' && node.props.className === 'wsl-log-row-toggle',
    )
  assert.equal(toggles().length, 3, 'the row head is the toggle, with no per-row label')
  assert.equal(toggles()[0].props['aria-expanded'], 'false')
  assert.equal(
    renderer.root.findAll((node) => node.props.className === 'wsl-log-detail').length,
    0,
    'details start collapsed',
  )
  await act(async () => {
    toggles()[0].props.onClick()
  })
  assert.equal(toggles()[0].props['aria-expanded'], 'true')
  assert.equal(
    renderer.root.findAll((node) => node.props.className === 'wsl-log-detail').length,
    1,
  )

  const failedRows = renderer.root.findAll(
    (node) => node.props.className === 'wsl-log-row' && node.props['data-failed'] === 'true',
  )
  assert.equal(failedRows.length, 1, 'only the failed record is tinted')
})

test('the search button commits a pending edit immediately', async (context) => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return logResponse([])
  }
  const renderer = await mount(configElement())
  context.after(() => unmount(renderer))
  await act(async () => {
    byClass(renderer, 'wsl-log-toggle', 'button').props.onClick()
  })
  assert.equal(requests.length, 1)

  await act(async () => {
    byClass(renderer, 'wsl-log-search-input', 'input').props.onChange({
      target: { value: '插件' },
    })
  })
  assert.equal(requests.length, 1, 'the debounce has not fired yet')

  await act(async () => {
    renderer.root
      .find((node) => node.type === 'button' && node.children.join('') === t('log.search'))
      .props.onClick()
  })
  assert.equal(requests.length, 2, 'pressing search bypasses the debounce')
  assert.equal(
    new URL(requests.at(-1), 'http://local.test').searchParams.get('q'),
    '插件',
  )
})
test('a manual refresh is one-shot and never sticks to later requests', async (context) => {
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return response({ ok: true, value: {} })
  }
  const renderer = await mount(React.createElement(statsSlot.component, { t }))
  context.after(() => unmount(renderer))
  await act(async () => {})

  const statsQueries = () =>
    requests.filter((url) => url.includes('/stats')).map((url) => new URL(url, 'http://local.test'))
  assert.equal(statsQueries().length, 1)
  assert.equal(
    statsQueries()[0].searchParams.get('refresh'),
    null,
    'the first load reads through the host cache',
  )

  const refresh = renderer.root.find(
    (node) =>
      node.type === 'button' &&
      node.props.className === 'wss-refresh' &&
      node.children.join('') === t('stats.refresh'),
  )
  await act(async () => {
    refresh.props.onClick()
  })
  assert.equal(
    statsQueries().at(-1).searchParams.get('refresh'),
    '1',
    'the refresh button bypasses the host cache',
  )

  const range = renderer.root.find(
    (node) =>
      node.type === 'button' &&
      node.props.className === 'wss-seg-btn' &&
      node.children.join('') === t('stats.range', { count: 7 }),
  )
  await act(async () => {
    range.props.onClick()
  })
  const afterRange = statsQueries().at(-1)
  assert.equal(afterRange.searchParams.get('days'), '7')
  assert.equal(
    afterRange.searchParams.get('refresh'),
    null,
    'a later range change must not inherit the one-shot refresh',
  )
})

