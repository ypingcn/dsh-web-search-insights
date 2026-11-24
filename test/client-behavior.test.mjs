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
    byClass(renderer, 'wsl-log-search-input', 'input').props.onChange({ target: { value: 'new' } })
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
    (node) => node.type === 'button' && node.props.className === 'wsl-log-expand',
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
