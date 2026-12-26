/**
 * Client bundle contract test: loads the hand-written browser bundle with a
 * fake module loader and a fake React, then exercises the slot wiring and the
 * two rendered surfaces.
 *
 *   node test/client.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/** The Host keys client graph rows by the resolved npm package name. */
const packageName = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name

let captured
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      captured = definition
    },
  },
}

const stateOverrides = new Map()

const fakeReact = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    const nextProps = { ...(props ?? {}), children: children.flat(Infinity) }
    if (typeof type === 'function') return type(nextProps)
    return { type, props: props ?? {}, children: nextProps.children }
  },
  useState(initial) {
    if (stateOverrides.has(initial)) return [stateOverrides.get(initial), () => {}]
    const resolved = typeof initial === 'function' ? initial() : initial
    if (stateOverrides.has(resolved)) return [stateOverrides.get(resolved), () => {}]
    return [resolved, () => {}]
  },
  useEffect() {},
  useLayoutEffect() {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef(initial) {
    return { current: initial }
  },
  useId() {
    fakeReact.idSeed = (fakeReact.idSeed ?? 0) + 1
    return `t${fakeReact.idSeed}`
  },
  useSyncExternalStore(_subscribe, getSnapshot) {
    return getSnapshot()
  },
}

/** Minimal stand-in for the shared settings-form primitives. */
const formInstances = []
class FakeSettingsFormModel {
  constructor(scope, specs) {
    this.scope = scope
    this.specs = new Map(specs.map((spec) => [spec.field, spec]))
    formInstances.push(this)
  }

  bind(read) {
    const store = {
      value: read(),
      listeners: new Set(),
    }
    store.getSnapshot = () => store.value
    store.subscribe = (listener) => {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    }
    store.set = (value) => {
      store.value = value
      for (const listener of store.listeners) listener()
    }
    return store
  }

  shell() {
    return { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }
  }

  field(field) {
    const spec = this.specs.get(field)
    const value = this.scope.getSnapshot().value?.[field]
    return { text: spec.format(value), overridden: false, invalid: false }
  }

  actions() {
    const self = this
    return {
      edit() {},
      resetField(field) {
        self.resetFields = [...(self.resetFields ?? []), field]
      },
      save() {
        self.saveCalls = (self.saveCalls ?? 0) + 1
      },
      discard() {},
    }
  }

  dispose() {}
}

const fakePrimitives = {
  SettingsFormModel: FakeSettingsFormModel,
  SettingsForm(props) {
    return { type: 'form', props }
  },
  SettingsValueField(props) {
    return { type: 'field', props }
  },
  Switch(props) {
    return { type: 'switch', props }
  },
  Tooltip(props) {
    return { type: 'tooltip', props }
  },
  settingsTextField(field) {
    return {
      field,
      format: (value) => (typeof value === 'string' ? value : ''),
      parse: (text) => ({ kind: 'set', value: text.trim() }),
    }
  },
}

await import('../lib/client.js')
assert.ok(captured, 'bundle must register itself through __ModuleLoader__')
assert.equal(captured.id, packageName)
const client = captured.factory((name) => {
  if (name === 'react') return fakeReact
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return fakePrimitives
  throw new Error(`unexpected client require: ${name}`)
})
assert.equal(client.name, packageName)
assert.equal(typeof client.apply, 'function')
assert.ok(client.inject.includes('slots'))
assert.ok(client.inject.includes('sidebarRightTabs'))
assert.ok(client.inject.includes('layout'), 'the global main panel needs the layout service')
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.ok(
  manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'),
  'the client graph must load the layout panel slots',
)
assert.ok(
  manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'),
  'the client graph must load the left sidebar panel list',
)

const registrations = []
const tabs = []
let opened
const dictionaries = {}
const fakeConfigForms = {
  get() {
    return {
      getSnapshot: () => ({
        status: 'ready',
        writable: true,
        base: {},
        user: undefined,
        value: {
          enabled: true,
          recordErrors: true,
          quickSearchView: true,
          fetchEntry: true,
        },
      }),
      subscribe() {
        return () => {}
      },
    }
  },
  whileServed(_namespaces, register) {
    return register(new Set(['web-search-insights']))
  },
}
const panelActivities = []
const fakeSessions = {
  binding: () => undefined,
  list: {
    getSnapshot: () => ({ byId: {} }),
    subscribe: () => () => {},
  },
}
const fakeCtx = {
  effect(fn) {
    return fn()
  },
  inject(_services, factory) {
    const child = {
      configForms: fakeConfigForms,
      sessions: fakeSessions,
      sessionPanelActivities: {
        register(activity) {
          panelActivities.push(activity)
          return () => {}
        },
      },
      effect: (fn) => fn(),
    }
    factory(child)
    return { dispose() {} }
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
    inject(name, factory) {
      const dispose = factory()
      if (typeof dispose === 'function') return dispose
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      if (options.name === 'sidebar.right.pane.tab') tabs.push(options.key)
      return () => {}
    },
  },
  sidebarRightTabs: {
    register(definition) {
      tabs.push(definition)
      return () => {}
    },
  },
  sidebarRight: {
    openTab(kind, options) {
      opened = { kind, options }
    },
  },
}

client.apply(fakeCtx)
const t = fakeCtx.locale.bind('dsh-web-search-insights')

const turnTail = registrations.find((entry) => entry.options.name === 'conversation.chat.turnTail')
assert.ok(turnTail, 'turn-tail entry must be registered')
assert.equal(turnTail.options.id, 'dsh-web-search-insights')
const injected = turnTail.options.inject('session-1')
injected.openPanel(3)
assert.equal(opened.kind, 'web-search-insights')
assert.deepEqual(opened.options.params, { sessionId: 'session-1', turn: 3 })

const pane = registrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
assert.ok(pane, 'sidebar pane body must be registered')
assert.equal(pane.options.key, 'dsh-web-search-insights')
assert.ok(tabs.some((tab) => tab && tab.kind === 'web-search-insights'), 'sidebar type must be registered')

const statsPane = registrations.find(
  (entry) =>
    entry.options.name === 'sidebar.right.pane.tab' && entry.options.key === 'dsh-web-search-stats',
)
assert.ok(statsPane, 'statistics pane body must be registered')
assert.ok(
  tabs.some((tab) => tab && tab.kind === 'web-search-stats'),
  'statistics sidebar type must be registered',
)
assert.ok(
  tabs.some((tab) => tab && tab.guide?.[0]?.id === 'dsh-web-search-stats'),
  'the statistics tab advertises its guide entry',
)

const statsMain = registrations.find(
  (entry) => entry.options.name === 'main' && entry.options.key === 'dsh-web-search-stats',
)
assert.ok(statsMain, 'statistics global main panel must be registered')
const statsNav = registrations.find(
  (entry) =>
    entry.options.name === 'sidebar.panellist' && entry.options.id === 'dsh-web-search-stats',
)
assert.ok(statsNav, 'statistics left-nav row must be registered')
assert.equal(statsNav.options.id, statsMain.options.key, 'the nav row addresses its main panel')
assert.equal(statsNav.options.order, 20, 'the row sits after Schedules')
const statsMainText = JSON.stringify(statsMain.component({ t }))
assert.match(statsMainText, /wss-main/, 'the global page owns its scroll container')
assert.match(statsMainText, /"type":"h1"/, 'the global page has a top-level heading')
assert.match(statsMainText, /搜索统计/, 'the global page renders the same statistics view')
const statsIcon = statsNav.component({ size: 16, active: false })
assert.equal(statsIcon.type, 'svg', 'the nav row supplies a bar-chart glyph')
assert.equal(statsIcon.props.width, 16, 'the glyph honours the sidebar size')

const fixture = {
  v: 1,
  session: { searches: 2, returned: 3, cited: 2, occurrences: 3, fetched: 2 },
  latestTurn: 1,
  turns: {
    1: {
      searchCalls: 1,
      returned: 2,
      cited: 2,
      local: 1,
      occurrences: 2,
      queries: ['alpha'],
      sourceCount: 6,
      fetchCount: 2,
      fetches: [
        { url: 'https://a.test/x', statusCode: 200 },
        { url: 'https://c.test/z', statusCode: 500 },
      ],
      sources: [
        { url: 'https://a.test/x', title: 'A', cited: true, rerankScore: 2, icon: 'https://icons.test/a.png' },
        { url: 'https://b.test/y', title: 'B', cited: true, rerankScore: 1, icon: 'https://icons.test/b.png' },
        { url: 'https://c.test/z', title: 'C', cited: false, fetched: true, rerankScore: 9, icon: 'https://icons.test/c.png' },
        { url: 'https://d.test/z', title: 'D', cited: false, rerankScore: 8, icon: 'https://icons.test/d.png' },
        { url: 'https://e.test/z', title: 'E', cited: false, rerankScore: 7, icon: 'https://icons.test/e.png' },
        { url: 'https://f.test/z', title: 'F', cited: false, rerankScore: 6 },
      ],
    },
  },
}

// Every `t()` call must resolve: a missing key renders the key itself, which
// this fallback bind makes visible below.
for (const locale of ['zh', 'en']) {
  assert.equal(typeof dictionaries['dsh-web-search-insights'][locale]['panel.notCited'], 'string')
}

const quickView = registrations.find((entry) => entry.options.name === 'conversation.view')
assert.ok(quickView, 'quick-search conversation view must be registered')
assert.equal(quickView.options.id, 'quick-search')
assert.equal(quickView.options.order, 20)
assert.equal(quickView.options.label(), '快速搜索')
assert.equal(typeof quickView.options.inject, 'function', 'quick search injects the composer bridge')
const quickElement = quickView.component({ t, sessionId: 'session-1' })
const quickText = JSON.stringify(quickElement)
assert.match(quickText, /快速搜索/)
assert.match(quickText, /输入一个关键词/)
assert.doesNotMatch(quickText, /"className":"wsq-desc"/, 'description never occupies its own row')
assert.match(quickText, /"type":"tooltip"/, 'the help button carries a tooltip')
assert.match(quickText, /关于快速搜索/)
assert.match(quickText, /wsq-select/)
assert.match(quickText, /wsq-select-icon/, 'the native select uses an in-page chevron')
assert.match(quickText, /"role":"status"/, 'quick-search status text is announced')
assert.match(quickText, /"aria-live":"polite"/, 'quick-search status uses a polite live region')
assert.match(quickText, /"aria-atomic":"true"/, 'outcome live region announces the whole message')
assert.equal(elementsOfType(quickElement, 'search').length, 1, 'the search form is wrapped in <search>')
const quickInput = elementsOfType(quickElement, 'input')[0]
assert.equal(quickInput.props.name, 'query')
assert.equal(quickInput.props.enterKeyHint, 'search', 'mobile keyboards show a search key')
assert.equal(quickInput.props.autoCorrect, 'off')
assert.equal(quickInput.props.spellCheck, false)
const quickSubmit = elementsOfType(quickElement, 'button').find(
  (node) => node.props?.className === 'wsq-submit',
)
assert.ok(quickSubmit, 'the search button renders')
assert.equal(quickSubmit.props.disabled, false, 'an empty query is submitted so validation can explain it')
assert.match(quickText, /"5".*"10".*"15".*"20"/)

assert.match(JSON.stringify(statsPane.component({ t })), /"type":"h2"/, 'the sidebar keeps a section heading')

const statsElement = statsPane.component({ t })
const statsText = JSON.stringify(statsElement)
assert.match(statsText, /搜索统计/, 'the statistics tab has its own heading')
assert.match(statsText, /统计范围/, 'the range selector is labelled')
assert.match(statsText, /最近 30 天/, 'the default window is 30 days')
assert.match(statsText, /正在统计/, 'the first render announces aggregation')
assert.match(statsText, /"role":"status"/, 'statistics status text is announced')
assert.match(statsText, /"aria-live":"polite"/, 'statistics status uses a polite live region')
assert.equal(elementsOfType(statsElement, 'progress').length, 1, 'loading renders a progress control')
assert.match(statsText, /wss-skeleton/, 'loading renders a skeleton instead of a bare spinner')
assert.match(statsText, /wss-page/, 'the panel uses its own layout class')
assert.equal(
  (statsText.match(/"role":"radiogroup"/g) ?? []).length,
  1,
  'the range segment is a radio group',
)
assert.match(
  statsText,
  /"role":"radio","aria-checked":"true"[^}]*"tabIndex":0/,
  'only the selected option is tabbable',
)

// The fake React never runs effects, so seed the two states the fetch would
// settle (`data` and `status`) and exercise the full statistics branch.
const statsFixture = {
  timeZone: 'Asia/Shanghai',
  from: '2026-11-14',
  to: '2026-11-20',
  generatedAt: '2026-11-20T10:00:00.000Z',
  coverage: { files: 2, unreadableFiles: 0, matchedRecords: 5, earliestDay: '2026-11-01' },
  totals: { calls: 5, queries: 9, sessions: 2, failedCalls: 1, sources: 30 },
  daily: Array.from({ length: 7 }, (_, index) => ({
    day: `2026-11-${String(14 + index).padStart(2, '0')}`,
    calls: index + 1,
    queries: index + 2,
    sessions: 1,
    failedCalls: index === 6 ? 1 : 0,
    sources: index * 2,
  })),
  keywords: {
    queries: {
      total: 9,
      distinct: 2,
      overflow: 0,
      items: [
        { text: 'dsh 插件开发', count: 6 },
        { text: 'web search', count: 3 },
      ],
    },
    terms: {
      total: 12,
      distinct: 2,
      overflow: 0,
      items: [
        { text: 'dsh', count: 6 },
        { text: '插件开发', count: 6 },
      ],
    },
  },
  fetch: {
    calls: 4,
    failedCalls: 1,
    succeededCalls: 3,
    failedRate: 0.25,
    truncatedCalls: 1,
    distinctHosts: 2,
    statuses: [
      { status: '200', count: 3 },
      { status: 'error', count: 1 },
    ],
    hosts: [
      { host: 'example.com', count: 3 },
      { host: 'docs.example.com', count: 1 },
    ],
    errors: [{ code: 'TIMEOUT', count: 1 }],
    coverage: { matchedRecords: 4, earliestDay: '2026-11-01' },
  },
  hosts: [
    {
      host: 'example.com',
      appearances: 3,
      sourceUrls: 2,
      citedUrls: 1,
      citationRate: 0.5,
      fetchCalls: 3,
      fetchFailed: 1,
      fetchSuccessRate: 2 / 3,
      avgFetchMs: 120,
      lastSeen: '2026-11-15T10:00:00.000Z',
    },
    {
      host: 'docs.example.com',
      appearances: 1,
      sourceUrls: 1,
      citedUrls: 0,
      citationRate: 0,
      fetchCalls: 1,
      fetchFailed: 0,
      fetchSuccessRate: 1,
      avgFetchMs: 80,
      lastSeen: '2026-11-14T09:00:00.000Z',
    },
  ],
  quality: {
    funnel: { searches: 4, sources: 6, cited: 2, fetches: 4, fetchSucceeded: 3 },
    avgSourcesPerSearch: 1.5,
    searchTruncatedCalls: 0,
    searchTruncatedRate: 0,
    fetchCoverage: 1,
    fetchSuccessRate: 0.75,
    sourceHosts: [{ host: 'example.com', count: 3 }],
    duration: { samples: 2, avg: 100, p50: 80, p95: 120, slowCalls: 0, thresholdMs: 3000 },
    citation: {
      turns: 2,
      sessions: 1,
      cited: 2,
      returned: 3,
      rate: 2 / 3,
      window: { cited: 2, returned: 3, rate: 2 / 3 },
    },
  },
}
stateOverrides.set(null, statsFixture)
stateOverrides.set('loading', 'ready')
stateOverrides.set(30, 7)
const statsReadyElement = statsPane.component({ t })
const statsReadyText = JSON.stringify(statsReadyElement)
stateOverrides.set('calls', 'hosts')
const statsHostsText = JSON.stringify(statsPane.component({ t }))
stateOverrides.clear()

assert.match(statsReadyText, /搜索次数/, 'the ready view shows the call metric')
assert.match(statsHostsText, /wss-hosts-tools/, 'the source insights tab owns its toolbar')
assert.match(statsHostsText, /wss-host-link/, 'domains are clickable in the source table')
assert.match(statsHostsText, /example\.com/, 'source domains are rendered')
assert.match(statsHostsText, /50%/, 'citation rate is rendered')
assert.match(statsReadyText, /wss-metric-action/, 'the failure metric is a drill-down control')
assert.match(statsReadyText, /查看失败调用日志/, 'the metric names its log destination')
assert.match(statsReadyText, /查看失败的抓取日志/, 'the fetch failure metric names its log destination')
assert.match(statsReadyText, /恢复默认筛选/, 'the statistics view offers a saved-preference reset')
assert.match(statsReadyText, /导出 JSON/, 'the statistics view exports a JSON snapshot')
assert.match(statsReadyText, /导出 CSV/, 'the statistics view exports daily CSV')
assert.match(statsReadyText, /自定义/, 'the range selector offers a custom range')
assert.match(statsReadyText, /只看抓取失败/, 'source insights expose quick health filters')
assert.match(statsReadyText, /窗口去重引用率/, 'the quality view shows the window citation rate')
assert.match(statsReadyText, /会话引用率/, 'the quality view shows the session citation rate')
assert.equal(
  (statsReadyText.match(/"className":"wss-funnel-step"/g) ?? []).length,
  5,
  'the funnel is a five-cell control instead of a sentence',
)
assert.match(
  JSON.stringify(statsPane.component({ t, openPluginConfig: () => {} })),
  /插件配置/,
  'the statistics header links to the plugin configuration page',
)
assert.match(statsReadyText, /关键词分布/, 'the ready view shows the keyword section')
assert.equal(
  (statsReadyText.match(/"role":"tablist"/g) ?? []).length,
  1,
  'the calls and keywords views share one tab list',
)
assert.equal(
  (statsReadyText.match(/"role":"tab"/g) ?? []).length,
  7,
  'the view switcher exposes the search, keyword, cloud, fetch, quality, source and log tabs',
)
assert.match(
  statsReadyText,
  /"role":"tab"[^}]*"aria-selected":"true"[^}]*"tabIndex":0/,
  'the selected tab is tabbable',
)
assert.match(
  statsReadyText,
  /"role":"tab"[^}]*"aria-selected":"false"[^}]*"tabIndex":-1/,
  'the unselected tabs stay out of the tab order',
)
assert.equal(
  (statsReadyText.match(/"role":"tabpanel"/g) ?? []).length,
  7,
  'every view renders as a tab panel',
)
assert.match(
  statsReadyText,
  /"aria-labelledby":"[^"]*","hidden":false/,
  'the calls panel starts visible',
)
assert.match(
  statsReadyText,
  /"aria-labelledby":"[^"]*","hidden":true/,
  'the other panels start hidden instead of stacking below',
)
assert.match(statsReadyText, /dsh 插件开发/, 'whole-query ranking renders')
assert.match(
  statsReadyText,
  /"aria-label":"共 5 次搜索，最高 7 次（2026-11-20）"/,
  'the chart summarises the window for screen readers',
)
assert.match(statsReadyText, /已更新 7 天的统计/, 'the ready state is announced once data lands')
assert.equal(
  (statsReadyText.match(/"role":"radiogroup"/g) ?? []).length,
  3,
  'the ready view exposes range, keyword-mode and host-filter radio groups',
)
assert.equal(
  statsReadyText.match(/"className":"wss-bar"/g)?.length,
  7,
  'one bar per day in the window',
)
assert.equal(
  elementsOfType(statsReadyElement, 'table').length,
  0,
  'the daily table starts collapsed',
)
const toolbarMeta = elementsOfType(statsReadyElement, 'span').find(
  (node) => node.props?.className === 'wss-title-meta',
)
assert.ok(toolbarMeta, 'the update stamp sits beside the heading')
assert.match(toolbarMeta.props.title, /时区：Asia\/Shanghai/, 'the time zone rides in the tooltip')
assert.match(
  toolbarMeta.props.title,
  /最早可回溯到 2026-11-01/,
  'the coverage note rides in the tooltip',
)
const clockStamps = elementsOfType(toolbarMeta, 'time').filter((node) =>
  /^\D*\d{1,2}:\d{2}:\d{2}$/.test(node.children.join('')),
)
assert.equal(clockStamps.length, 1, 'the toolbar shows only the clock time')
assert.doesNotMatch(
  clockStamps[0].children.join(''),
  /\d{4}/,
  'the visible stamp drops the date',
)
assert.equal(clockStamps[0].props.dateTime, statsFixture.generatedAt, 'the full instant stays in the markup')
assert.equal(
  elementsOfType(statsReadyElement, 'p').filter((node) => node.props?.className === 'wss-foot').length,
  0,
  'the bottom footer is gone',
)
assert.match(statsReadyText, /2026-11-01/, 'the earliest retained day is reported')
assert.doesNotMatch(statsReadyText, /导出快照/, 'the snapshot export link is gone')
assert.match(
  statsReadyText,
  /查看 2026-11-14 的日志/,
  'each day links to its audit-log records',
)
assert.match(
  statsReadyText,
  /在日志中查看「dsh 插件开发」/,
  'each keyword drills into the log view separately from filtering the list',
)
assert.match(statsReadyText, /HTTP 状态分布/, 'the fetch panel is present')
assert.doesNotMatch(statsReadyText, /抓取统计/, 'the panel keeps no heading of its own')
assert.match(statsReadyText, /example\.com/, 'fetch source hosts are ranked')
assert.match(statsReadyText, /TIMEOUT/, 'fetch error codes are ranked')

// The fetch tab keeps three cards: the failure count and its rate share one
// card, the host total is not repeated above the ranking, and ranked rows show
// a bare count instead of repeating the unit on every line.
const statsSpans = elementsOfType(statsReadyElement, 'span')
assert.deepEqual(
  statsSpans
    .filter((node) => node.props?.className === 'wss-metric-label')
    .map((node) => node.children.join('')),
  [
    '搜索次数',
    '关键词总数',
    '涉及会话',
    '失败次数',
    '抓取次数',
    '抓取失败',
    '涉及域名',
    '平均来源数',
    '抓取覆盖率',
    '抓取成功率',
    '窗口去重引用率',
    '会话引用率',
    '引用来源',
    'P50 耗时',
    'P95 耗时',
  ],
  'the fetch and quality panels keep their metric cards',
)
assert.deepEqual(
  elementsOfType(statsReadyElement, 'strong')
    .filter((node) => node.props?.className === 'wss-metric-value')
    .map((node) => node.children.join('')),
  ['5', '9', '2', '1', '4', '1（25%）', '2', '1.5', '100%', '75%', '67%', '67%', '2', '80 ms', '120 ms'],
  'the failure rate and quality metrics render their formatted values',
)
assert.equal(
  statsSpans.filter((node) => node.props?.className === 'wss-metric-hint').length,
  0,
  'no metric card carries a permanent hint line',
)
assert.deepEqual(
  statsSpans
    .filter((node) => node.props?.className === 'wss-rank-count')
    .map((node) => node.children.join('')),
  ['3', '1', '3', '1', '1', '3'],
  'ranked rows drop the repeated count unit',
)
assert.doesNotMatch(
  statsReadyText,
  /共 2 个不同域名/,
  'the domain total is gone; the metric card already reports it',
)
assert.equal(
  statsSpans.filter((node) => node.props?.className === 'wss-subhead-meta').length,
  0,
  'a short status list reports no overflow',
)
assert.equal(
  elementsOfType(statsReadyElement, 'div').filter(
    (node) => node.props?.className === 'wss-tabs-row',
  ).length,
  1,
  'the tab row owns the fetch disclosure button',
)
const scopeNotes = elementsOfType(statsReadyElement, 'p').filter(
  (node) => node.children.join('') === t('stats.fetchDesc'),
)
assert.equal(scopeNotes.length, 1, 'the scope note is rendered exactly once')
assert.equal(scopeNotes[0].props.hidden, true, 'the scope note starts hidden')
assert.ok(scopeNotes[0].props.id, 'the scope note carries the id the disclosure points at')

// Seven status codes: every one renders, wrapping with the column instead of
// being capped at a fixed count.
stateOverrides.set(null, {
  ...statsFixture,
  fetch: {
    ...statsFixture.fetch,
    statuses: [
      { status: '200', count: 9 },
      { status: '404', count: 7 },
      { status: 'error', count: 5 },
      { status: '500', count: 4 },
      { status: '403', count: 3 },
      { status: '301', count: 2 },
      { status: 'unknown', count: 1 },
    ],
    errors: [],
  },
})
stateOverrides.set(30, 7)
const manyStatusElement = statsPane.component({ t })
stateOverrides.clear()
const statusLists = elementsOfType(manyStatusElement, 'ol').filter(
  (node) => node.props?.className === 'wss-rank wss-rank-inline',
)
assert.equal(statusLists.length, 1, 'the status distribution keeps its own inline row')
assert.deepEqual(
  statusLists[0].children.map((row) => row.children[0].children.join('')),
  ['200', '404', '500', '403', '301', '网络错误', '未知状态'],
  'every status renders, with worded statuses moved last',
)
assert.deepEqual(
  statusLists[0].children.map((row) => row.children[0].props.className),
  [
    'wss-rank-label wss-status-ok',
    'wss-rank-label wss-status-warn',
    'wss-rank-label wss-status-error',
    'wss-rank-label wss-status-warn',
    'wss-rank-label wss-status-redirect',
    'wss-rank-label wss-status-error',
    'wss-rank-label wss-status-unknown',
  ],
  'each status badge is tinted by its HTTP class',
)
assert.equal(
  elementsOfType(manyStatusElement, 'span').filter(
    (node) => node.props?.className === 'wss-subhead-meta',
  ).length,
  0,
  'nothing is hidden, so no overflow note is needed',
)
assert.match(
  JSON.stringify(manyStatusElement),
  /错误码排行/,
  'the error ranking keeps its section even when nothing failed',
)
assert.match(
  JSON.stringify(manyStatusElement),
  /没有失败的抓取记录/,
  'an empty error ranking says so instead of disappearing',
)

// An empty window still offers a way into the log tab so records outside the
// statistics range remain reachable.
stateOverrides.set(null, {
  ...statsFixture,
  totals: { calls: 0, queries: 0, sessions: 0, failedCalls: 0, sources: 0 },
  daily: [],
  keywords: {
    queries: { total: 0, distinct: 0, overflow: 0, items: [] },
    terms: { total: 0, distinct: 0, overflow: 0, items: [] },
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
})
stateOverrides.set('loading', 'ready')
stateOverrides.set(30, 7)
const statsEmptyText = JSON.stringify(statsPane.component({ t }))
stateOverrides.clear()
assert.match(statsEmptyText, /还没有可统计的搜索记录/, 'the empty state is explained')
assert.match(
  statsEmptyText,
  /在任意会话的视图切换里打开「快速搜索」/,
  'the empty state points at quick search',
)
assert.match(statsEmptyText, /查看日志/, 'the empty state still reaches the audit log')

// Selecting the keyword tab flips the two panels instead of appending the
// keyword list below the chart.
stateOverrides.set(null, statsFixture)
stateOverrides.set('loading', 'ready')
stateOverrides.set(30, 7)
stateOverrides.set('calls', 'keywords')
const statsKeywordsElement = statsPane.component({ t })
stateOverrides.clear()
const statsKeywordsText = JSON.stringify(statsKeywordsElement)
assert.match(
  statsKeywordsText,
  /"role":"tab"[^}]*"id":"wss-keywords-tab-[^"]*"[^}]*"aria-selected":"true"/,
  'the keyword tab owns the selection',
)
assert.match(
  statsKeywordsText,
  /"role":"tabpanel"[^}]*"hidden":true.*"role":"tabpanel"[^}]*"hidden":false/,
  'the calls panel hides while the keyword panel shows',
)
assert.match(statsKeywordsText, /关键词共出现 9 次/, 'the keyword panel keeps its summary')
const keywordPanel = elementsOfType(statsKeywordsElement, 'section').find((node) =>
  String(node.props?.id ?? '').startsWith('wss-keywords-panel-'),
)
assert.ok(keywordPanel, 'the keyword panel is addressable by its tab')
assert.doesNotMatch(
  JSON.stringify(keywordPanel),
  /wss-cloud/,
  'the word cloud is a peer view, not nested under keyword distribution',
)

// The cloud tab is a peer of the calls and keyword tabs.
stateOverrides.set(null, statsFixture)
stateOverrides.set('loading', 'ready')
stateOverrides.set(30, 7)
stateOverrides.set('calls', 'cloud')
const statsCloudElement = statsPane.component({ t })
stateOverrides.clear()
const statsCloudText = JSON.stringify(statsCloudElement)
assert.match(
  statsCloudText,
  /"role":"tab"[^}]*"id":"wss-cloud-tab-[^"]*"[^}]*"aria-selected":"true"/,
  'the cloud tab owns the selection',
)
assert.match(
  statsCloudText,
  /"role":"tabpanel"[^}]*"hidden":true.*"role":"tabpanel"[^}]*"hidden":true.*"role":"tabpanel"[^}]*"hidden":false/,
  'the calls and keyword panels hide while the cloud shows',
)
assert.match(statsCloudText, /分词共出现 12 次/, 'the cloud panel summarises tokenised totals')
assert.match(
  statsCloudText,
  /点击词汇可在「关键词分布」中过滤/,
  'the cloud explains its click-through behaviour',
)
assert.equal(
  (statsCloudText.match(/"className":"wss-cloud-word/g) ?? []).length,
  2,
  'the cloud uses the tokenised terms',
)
assert.match(
  statsCloudText,
  /"children":\["插件开发"\]/,
  'a token that only exists after segmentation appears in the cloud',
)
assert.match(
  statsCloudText,
  /"fontSize":"26px"/,
  'cloud words scale to the most frequent token',
)
assert.match(
  statsCloudText,
  /「dsh」出现 6 次，点击过滤/,
  'each cloud word announces its count and action',
)
const cloudButtons = elementsOfType(statsCloudElement, 'button').filter(
  (node) => node.props?.className === 'wss-cloud-word',
)
assert.equal(cloudButtons.length, 2, 'each cloud word is an interactive button')
assert.equal(
  typeof cloudButtons[0]?.props?.onClick,
  'function',
  'clicking a cloud word jumps to the filtered ranked list',
)

/** Depth-first search over fake React element trees. */
function elementsOfType(node, type, found = []) {
  if (node === null || typeof node !== 'object') return found
  if (node.type === type) found.push(node)
  for (const child of node.children ?? []) elementsOfType(child, type, found)
  return found
}

/** Find the first element carrying one className. */
function findClass(node, className) {
  if (node === null || typeof node !== 'object') return undefined
  if (node.props?.className === className) return node
  const children = [
    ...(Array.isArray(node.children) ? node.children : []),
    ...(Array.isArray(node.props?.children) ? node.props.children : []),
  ]
  for (const child of children) {
    const hit = findClass(child, className)
    if (hit !== undefined) return hit
  }
  return undefined
}

const originalFetch = globalThis.fetch
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    ok: true,
    value: {
      sources: [
        { url: 'https://a.test/result', title: 'A title', snippet: 'A snippet', publishedAt: '2026-01-02' },
      ],
      truncated: false,
    },
  }),
})
try {
  const sessionId = 'session-quick-search'
  const firstRender = quickView.component({ t, sessionId })
  elementsOfType(firstRender, 'input')[0].props.onChange({ target: { value: 'A' } })
  const secondRender = quickView.component({ t, sessionId })
  elementsOfType(secondRender, 'form')[0].props.onSubmit({ preventDefault() {} })
  await new Promise((resolve) => setTimeout(resolve, 10))
  const thirdRender = quickView.component({ t, sessionId })
  const persistedText = JSON.stringify(thirdRender)
  assert.match(persistedText, /A title/, 'query state survives remount')
  assert.match(persistedText, /A snippet/)
  assert.match(persistedText, /2026-01-02/)
  assert.match(persistedText, /"role":"list"/, 'flex results keep list semantics')
  assert.match(persistedText, /复制结果/, 'quick results offer a Markdown copy action')
  assert.match(persistedText, /wsq-result-head/, 'the copy action shares the result header row')
  const dateNode = findClass(thirdRender, 'wsq-result-date')
  assert.equal(dateNode.type, 'time', 'the publish date uses machine-readable time markup')
  assert.equal(dateNode.props.dateTime, '2026-01-02', 'the raw provider timestamp stays machine-readable')
  assert.equal(dateNode.props.title, '2026-01-02', 'the raw provider timestamp stays in the tooltip')
  assert.notEqual(dateNode.children[0], '2026-01-02', 'the visible date is formatted, not raw ISO')
} finally {
  globalThis.fetch = originalFetch
}

// The history toggle keeps a stable relationship with its panel even while
// the panel is collapsed.
{
  const originalStorage = globalThis.localStorage
  const stored = new Map([
    [
      'dsh.web-search-insights.quick-search.history',
      JSON.stringify([{ query: 'stored query', at: 1 }]),
    ],
  ])
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  }
  try {
    const withHistory = JSON.stringify(quickView.component({ t, sessionId: 'session-history' }))
    assert.match(withHistory, /"aria-controls":"wsq-history-[^"]+"/, 'history toggle points at its panel')
    assert.match(withHistory, /"id":"wsq-history-[^"]+"/, 'the history panel has the matching id')
    assert.match(withHistory, /"hidden":true/, 'the collapsed history panel stays in the DOM')
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = originalStorage
  }
}

const configSlot = registrations.find((entry) => entry.options.name === 'plugins.bundle.config')
assert.ok(configSlot, 'bundle config page must be registered')
assert.equal(configSlot.options.key, '@ypingcn/dsh-web-search-insights')
assert.equal(configSlot.options.locale, 'dsh-web-search-insights')
const settingsTab = registrations.find((entry) => entry.options.name === 'settings.plugins.tab')
assert.ok(settingsTab, 'the configuration card must also appear in Settings → Plugins')
assert.equal(settingsTab.options.id, 'web-search-insights')
assert.equal(settingsTab.options.locale, 'dsh-web-search-insights')
assert.equal(settingsTab.options.label(), '搜索溯源')
assert.ok(settingsTab.options.inject().store, 'the settings tab reuses a config form face')

const configFace = configSlot.options.inject()
const configCard = configSlot.component({ ...configFace, view: 'page', t })
const configText = JSON.stringify(configCard)
assert.match(configText, /插件配置/)
assert.match(configText, /启用插件/)
assert.match(configText, /日志目录/)
assert.match(configText, /web-search\.jsonl/, 'the fixed file name is explained')
assert.match(configText, /~\/\.dsh\/logs/, 'the directory falls back to the schema default')
assert.match(configText, /wsi-directory/)
assert.doesNotMatch(configText, /wsi-file/, 'the legacy path is not rendered')
assert.match(configText, /记录失败调用/)
assert.match(configText, /快速搜索视图/)
assert.match(configText, /搜索统计面板/)
assert.match(configText, /纯抓取轮次显示入口/)
assert.doesNotMatch(configText, /观察工具/, 'the ineffective tools setting is gone')
assert.match(configText, /日志大小上限（MB）/)
assert.match(configText, /保留轮转份数/)
assert.match(configText, /保留天数/)
const limitGrid = findClass(configCard, 'wsi-limit-grid')
assert.ok(limitGrid, 'the three rotation limits share one row')
assert.equal(
  limitGrid.children.filter((child) => child && child.type === 'field').length,
  3,
  'size, file count, and retention stay in the same grid',
)
assert.deepEqual(
  limitGrid.children
    .filter((child) => child && child.type === 'field')
    .map((child) => child.props.text),
  ['10', '5', '0'],
  'the three limits show their defaults when the Host serves no resolved section',
)
assert.equal(
  (configText.match(/"className":"wsi-field wsi-field-toggle"/g) ?? []).length,
  5,
  'all five toggles share the two-column grid',
)
assert.deepEqual(
  elementsOfType(configCard, 'switch').map((node) => node.props.id),
  [
    'wsi-enabled',
    'wsi-record-errors',
    'wsi-quick-search-view',
    'wsi-stats-panel',
    'wsi-fetch-entry',
  ],
  'each switch id matches its label so clicking the label toggles the control',
)
assert.equal(
  (configText.match(/"type":"field"/g) ?? []).length,
  4,
  'directory and the three rotation limits',
)
assert.match(configText, /wsi-field-toggle/)
assert.match(configText, /wsi-toggle-row/)
assert.match(configText, /wsi-toggle-grid/)
assert.match(configText, /重置全部/)
const footActions = findClass(configCard, 'wsi-foot-actions')
assert.ok(footActions, 'save and reset-all share one footer action group')
const footButtons = (footActions.children ?? []).filter((child) => child?.type === 'button')
assert.deepEqual(
  footButtons.map((button) => button.props.className),
  ['wsi-save', 'wsi-reset-all'],
  'reset-all sits to the right of Save',
)
assert.equal(footButtons[1].children[0], '重置全部')
{
  const model = formInstances.at(-1)
  configFace.resetAll()
  assert.deepEqual(
    model.resetFields,
    [
      'enabled',
      'recordErrors',
      'quickSearchView',
      'statsPanel',
      'fetchEntry',
      'directory',
      'file',
      'maxSizeMb',
      'maxFiles',
      'retentionDays',
    ],
    'reset-all stages every config field',
  )
  assert.equal(model.saveCalls, 1, 'reset-all saves immediately instead of waiting for Save')
}

// The audit log browser sits at the bottom of the config card, collapsed by
// default so it never triggers a log read until the user asks for one.
{
  const logSection = findClass(configCard, 'wsl-log')
  assert.ok(logSection, 'the config card renders the audit log browser')
  assert.equal(findClass(configCard, 'wsl-log-title').children[0], '审计日志')
  const logToggle = findClass(configCard, 'wsl-log-toggle')
  assert.ok(logToggle, 'the log browser has an expand toggle')
  assert.equal(logToggle.children[0], '展开日志', 'collapsed by default')
  assert.equal(logToggle.props['aria-expanded'], 'false')
  assert.equal(findClass(configCard, 'wsl-log-list'), undefined, 'no records load while collapsed')
  assert.equal(findClass(configCard, 'wsl-log-search-input'), undefined, 'the search box appears only when open')
}

const entryElement = turnTail.component({
  turn: { turn: 1 },
  useProjection: (_key, selector) => selector(fixture),
  t,
  openPanel: () => {},
})
const entryText = JSON.stringify(entryElement)
assert.match(entryText, /本轮引用 2 个网页 · 会话累计 2 个网页 · 主动抓取 2 个网页数据/)
assert.match(entryText, /查看/)
assert.match(
  entryText,
  /"aria-label":"本轮引用 2 个网页 · 会话累计 2 个网页 · 主动抓取 2 个网页数据 · 查看搜索结果"/,
  'the entry names the counts and the panel action for screen readers',
)
assert.match(entryText, /wsl-entry-wrap/, 'the entry keeps its copy control outside the navigation button')
assert.match(entryText, /复制来源/, 'the entry offers a Markdown source copy action')
assert.match(entryText, /未引用/, 'uncited icons carry a localized tooltip')
assert.doesNotMatch(entryText, /panel\.notCited/, 'no raw i18n key leaks into the UI')

const zeroFixture = {
  ...fixture,
  turns: {
    ...fixture.turns,
    2: {
      searchCalls: 1,
      returned: 4,
      cited: 0,
      local: 0,
      occurrences: 0,
      queries: ['zero'],
      sourceCount: 4,
      fetchCount: 0,
      fetches: [],
      sources: [],
    },
  },
}
const zeroEntry = turnTail.component({
  turn: { turn: 2 },
  useProjection: (_key, selector) => selector(zeroFixture),
  t,
  openPanel: () => {},
})
assert.match(JSON.stringify(zeroEntry), /本轮引用 0 个网页 · 会话累计 2 个网页 · 搜索返回 4 个网页/)

const fetchOnlyFixture = {
  ...fixture,
  turns: {
    ...fixture.turns,
    3: {
      searchCalls: 0,
      returned: 0,
      cited: 0,
      local: 0,
      occurrences: 0,
      queries: [],
      fetchCount: 3,
      fetches: [
        { url: 'https://doc.test/a', statusCode: 200 },
        { url: 'https://doc.test/b', statusCode: 404 },
        { url: 'https://other.test/c', statusCode: 200 },
      ],
      sourceCount: 0,
      sources: [],
    },
  },
}
const fetchOnlyEntry = turnTail.component({
  turn: { turn: 3 },
  useProjection: (_key, selector) => selector(fetchOnlyFixture),
  t,
  openPanel: () => {},
})
const fetchOnlyText = JSON.stringify(fetchOnlyEntry)
assert.match(fetchOnlyText, /主动抓取 3 个网页数据/, 'fetch-only entry reports the fetched page count')
assert.doesNotMatch(fetchOnlyText, /本轮引用 0 个网页/, 'fetch-only entry does not claim zero citations')
assert.doesNotMatch(fetchOnlyText, /会话累计/, 'fetch-only entry does not borrow the citation-session copy')
assert.match(fetchOnlyText, /本轮获取的网页数据/, 'fetch-only entry carries its own tooltip')
assert.match(fetchOnlyText, /可能看过/, 'fetched icons are labelled as may-have-read')

const failedFetchFixture = {
  ...fixture,
  session: { searches: 0, returned: 0, cited: 0, occurrences: 0, fetched: 0, fetchFailed: 1 },
  turns: {
    ...fixture.turns,
    5: {
      searchCalls: 0,
      returned: 0,
      cited: 0,
      local: 0,
      occurrences: 0,
      queries: [],
      fetchCount: 0,
      fetches: [],
      failedFetchCount: 1,
      failedFetches: [{ url: 'https://fail.test/a' }],
      sourceCount: 0,
      sources: [],
    },
  },
}
const failedFetchEntry = turnTail.component({
  turn: { turn: 5 },
  useProjection: (_key, selector) => selector(failedFetchFixture),
  t,
  openPanel: () => {},
})
assert.match(JSON.stringify(failedFetchEntry), /获取失败 1 个网页/, 'failed fetch still shows an entry')

const failedFetchPanel = pane.component({
  useProjection: () => failedFetchFixture,
  useTabInfo: () => ({
    tab: { navigation: { params: { sessionId: 'session-1', turn: 5 }, revision: 1 } },
  }),
  t,
})
const failedFetchPanelText = JSON.stringify(failedFetchPanel)
assert.match(failedFetchPanelText, /1 个失败/, 'failed fetch card reports the failed count')
assert.match(failedFetchPanelText, /失败 1 个网页/, 'failed fetch session summary reports the failure')
assert.match(failedFetchPanelText, /wsl-fetch-err/, 'failed fetch row uses the error pill')
assert.match(failedFetchPanelText, /https:\/\/fail.test\/a/)

stateOverrides.set("flat", "domain")
try {
  const groupedFailedPanel = JSON.stringify(
    pane.component({
      useProjection: () => failedFetchFixture,
      useTabInfo: () => ({ tab: { navigation: { params: { sessionId: 'session-1', turn: 5 }, revision: 1 } } }),
      t,
    }),
  )
  assert.match(groupedFailedPanel, /1 项/, 'a mixed fetch group reports items, not pages')
} finally {
  stateOverrides.clear()
}

const idleFixture = {
  ...fixture,
  turns: {
    ...fixture.turns,
    4: {
      searchCalls: 0,
      returned: 0,
      cited: 0,
      local: 0,
      occurrences: 0,
      queries: [],
      fetchCount: 0,
      fetches: [],
      sourceCount: 0,
      sources: [],
    },
  },
}
const idleEntry = turnTail.component({
  turn: { turn: 4 },
  useProjection: (_key, selector) => selector(idleFixture),
  t,
  openPanel: () => {},
})
assert.equal(idleEntry, null, 'a turn with no search, citation, or fetch keeps no entry')

const images = []
function collectImages(node, target = images) {
  if (node === null || typeof node !== 'object') return
  if (node.type === 'img') target.push(node.props.src)
  for (const child of node.children ?? []) collectImages(child, target)
}
collectImages(entryElement)
assert.deepEqual(images, [
  'https://icons.test/a.png',
  'https://icons.test/b.png',
  'https://icons.test/c.png',
  'https://icons.test/d.png',
  'https://icons.test/e.png',
], 'cited icons first, then uncited by rerank score, capped at five')

const fetchOnlyImages = []
collectImages(fetchOnlyEntry, fetchOnlyImages)
assert.deepEqual(fetchOnlyImages, [
  'https://doc.test/favicon.ico',
  'https://other.test/favicon.ico',
], 'fetch-only icons fall back to one favicon per fetched host')

const emptySession = {
  v: 1,
  session: { searches: 0, returned: 0, cited: 0, occurrences: 0, fetched: 0, fetchFailed: 0 },
  turns: {},
}
const emptyStatsPanel = pane.component({
  useProjection: () => emptySession,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
const emptyStatsText = JSON.stringify(emptyStatsPanel)
assert.match(emptyStatsText, /还没有联网记录/)
assert.doesNotMatch(emptyStatsText, /"className":"wsl-head"/, 'an empty session does not reserve a zero-height stats row')
assert.doesNotMatch(emptyStatsText, /"className":"wsl-live"/, 'an empty session shows no live strip')

const panelElement = pane.component({
  useProjection: () => fixture,
  useTabInfo: () => ({
    tab: { navigation: { params: { sessionId: 'session-1', turn: 1 }, revision: 2 } },
  }),
  t,
})
const panelText = JSON.stringify(panelElement)
assert.match(panelText, /搜索记录/)
assert.match(panelText, /"className":"wsl-chrome"/, 'head and toolbar share a fixed chrome wrapper')
assert.match(panelText, /"role":"region"/, 'the panel exposes a named region')
assert.match(panelText, /"className":"wsl-body"/, 'the turn list owns the panel scroll area')
assert.match(panelText, /"className":"wsl-sr"/, 'the visible panel title is delegated to the sidebar tab')
assert.match(panelText, /会话累计引用 2 个来源（共 3 次） · 返回 3 个 · 搜索 2 次 · 获取 2 个网页/)
assert.match(panelText, /本轮回答引用 2 个来源，其中 1 个来自本轮搜索；本轮共返回 2 个来源。/)
assert.match(panelText, /已引用/)
assert.match(panelText, /未引用/)
assert.match(panelText, /可能看过/)
assert.match(panelText, /wsl-source-badge/)
assert.match(panelText, /已引用/)
assert.match(panelText, /"@"/)
assert.match(panelText, /主动抓取的页面/)
assert.match(panelText, /wsl-fetch-ok/)
assert.match(panelText, /wsl-fetch-err/)
assert.match(panelText, /"200"/)
assert.match(panelText, /"500"/)
assert.doesNotMatch(panelText, /HTTP 200/)
assert.match(panelText, /按域名分组/)
assert.match(panelText, /已抓取/)
// Scope and filters share one wrapped toolbar; the grouping toggle is icon-only
// and carries its label through aria-label/title so the row stays compact.
assert.equal((panelText.match(/"className":"wsl-toolbar"/g) ?? []).length, 1)
assert.match(panelText, /"className":"wsl-seg wsl-scope"/)
assert.match(panelText, /"className":"wsl-seg wsl-filter"/)
assert.match(panelText, /"className":"wsl-icon-toggle"/)
assert.match(panelText, /"aria-label":"按域名分组"/)
assert.match(panelText, /"aria-checked":"true"/, 'scope and filters expose the selected option')
assert.match(panelText, /"role":"radiogroup"/, 'segmented controls are grouped for assistive tech')
assert.match(panelText, /"className":"wsl-stat-visual"/, 'visual counters sit next to an accessible summary')
assert.match(panelText, /"aria-live":"polite"/, 'panel state changes are announced')
assert.match(panelText, /"className":"wsl-live"/, 'a fixed live strip sits above the scrolling body')
assert.match(panelText, /跟随最新/, 'the live strip offers the follow control')
assert.match(panelText, /"aria-pressed":"false"/, 'an explicit turn navigation starts with following off')
const liveMetricsNode = elementsOfType(panelElement, 'div').find(
  (node) => node.props?.className === 'wsl-live-metrics',
)
assert.ok(liveMetricsNode, 'the live strip renders metric icons')
assert.deepEqual(
  elementsOfType(liveMetricsNode, 'span')
    .filter((node) => node.props?.className === 'wsl-stat-count')
    .map((node) => node.children.join('')),
  ['1', '2', '2', '2'],
  'the live strip shows search, source, citation and fetch counts as icons',
)
assert.match(panelText, /"className":"wsl-live-query"/, 'the newest keyword is shown next to the turn number')
assert.doesNotMatch(panelText, /"children":\["按域名分组"\]/)
assert.doesNotMatch(panelText, /wsl-stats-label/, 'the icon counters stay label-free; the tooltip carries the summary')

// A citation-only turn has no local search rows: it collapses to one line
// instead of an empty card, and the idle live strip can disappear.
const citationOnlySession = {
  v: 1,
  session: { searches: 2, returned: 3, cited: 2, occurrences: 2, fetched: 0, fetchFailed: 0 },
  latestTurn: 2,
  turns: {
    2: {
      searchCalls: 0,
      returned: 0,
      cited: 1,
      local: 0,
      occurrences: 1,
      queries: [],
      sourceCount: 0,
      fetchCount: 0,
      fetches: [],
      sources: [],
    },
  },
}
const compactPanel = pane.component({
  useProjection: () => citationOnlySession,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
const compactText = JSON.stringify(compactPanel)
assert.match(compactText, /wsl-card wsl-card-compact/, 'a citation-only turn collapses to a compact row')
assert.match(compactText, /引用 1 条（来自之前的搜索）/, 'the compact row explains where the citation came from')
assert.doesNotMatch(compactText, /0 次搜索/, 'the compact row does not claim a zero search count')

const idlePanel = pane.component({
  sessionId: 'session-1',
  useProjection: () => fixture,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  useSessionStatus: (selector) => selector(new Map([['session-1', { running: false }]])),
  t,
})
const idleText = JSON.stringify(idlePanel)
assert.match(idleText, /最新/, 'an idle session labels the strip as latest')
assert.doesNotMatch(idleText, /跟随最新/, 'the follow control only renders while the session runs')
const idleEmptyPanel = pane.component({
  sessionId: 'session-1',
  useProjection: () => citationOnlySession,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  useSessionStatus: (selector) => selector(new Map([['session-1', { running: false }]])),
  t,
})
assert.doesNotMatch(JSON.stringify(idleEmptyPanel), /"className":"wsl-live"/, 'an idle strip without metrics hides entirely')

const noFetchSession = {
  ...fixture,
  session: { ...fixture.session, fetched: 0, fetchFailed: 0 },
  turns: {
    1: { ...fixture.turns[1], fetchCount: 0, fetches: [], failedFetchCount: 0, failedFetches: [] },
  },
}
const noFetchPanel = pane.component({
  useProjection: () => noFetchSession,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
const noFetchFilter = elementsOfType(noFetchPanel, 'button').find(
  (button) => button.children[0] === '已抓取',
)
assert.ok(noFetchFilter, 'the fetched filter still renders')
assert.equal(noFetchFilter.props.disabled, true, 'the fetched filter disables when the session has no fetches')
assert.match(noFetchFilter.props.title, /还没有抓取记录/, 'the disabled filter explains why')
const fetchFilter = elementsOfType(panelElement, 'button').find(
  (button) => button.children[0] === '已抓取',
)
assert.notEqual(fetchFilter.props.disabled, true, 'a session with fetches keeps the filter enabled')

// A fetch-only turn keeps a card: fetch count replaces the zero-search label
// and the empty citation statistics stay out of the header.
const fetchOnlySessionFixture = {
  ...fetchOnlyFixture,
  session: { searches: 0, returned: 0, cited: 0, occurrences: 0, fetched: 3 },
}
const fetchOnlyPanel = pane.component({
  useProjection: () => fetchOnlySessionFixture,
  useTabInfo: () => ({
    tab: { navigation: { params: { sessionId: 'session-1', turn: 3 }, revision: 1 } },
  }),
  t,
})
const fetchOnlyPanelText = JSON.stringify(fetchOnlyPanel)
assert.match(fetchOnlyPanelText, /3 个页面/, 'fetch-only card surfaces the fetched page count')
assert.match(fetchOnlyPanelText, /获取 3 个网页/, 'fetch-only session summary keeps only the fetched total')
assert.match(fetchOnlyPanelText, /"className":"wsl-live"/, 'a fetch-only turn still gets a live strip')
assert.match(fetchOnlyPanelText, /抓取 3 个/, 'the live strip counts fetched pages without a search')
assert.equal(
  (fetchOnlyPanelText.match(/"wsl-stat-count"/g) ?? []).length,
  2,
  'the fetch-only header and live strip each show the page statistic; zero counters are dropped',
)
assert.doesNotMatch(fetchOnlyPanelText, /会话累计引用/, 'fetch-only session summary omits zero search totals')
assert.doesNotMatch(fetchOnlyPanelText, /0 次搜索/, 'fetch-only card does not claim zero searches')
assert.doesNotMatch(fetchOnlyPanelText, /本轮回答引用 0 个来源/, 'fetch-only card omits zero citation stats')
assert.match(fetchOnlyPanelText, /主动抓取的页面/)
assert.match(fetchOnlyPanelText, /wsl-fetch-ok/)
assert.match(fetchOnlyPanelText, /wsl-fetch-err/)

// The toolbar has three siblings: the scope track, the filter track, and a
// standalone grouping toggle. The toggle must stay outside the filter track so
// it reads as a separate control.
const findNode = (node, className) => {
  if (node === null || typeof node !== 'object') return undefined
  if (node.props?.className === className) return node
  for (const child of node.children ?? []) {
    const hit = findNode(child, className)
    if (hit !== undefined) return hit
  }
  return undefined
}
const toolbarNode = findNode(panelElement, 'wsl-toolbar')
assert.ok(toolbarNode, 'toolbar is rendered')
assert.equal(findNode(panelElement, 'wsl-card-title').type, 'h3', 'turn titles are real headings')
const sourcesList = findNode(panelElement, 'wsl-sources')
assert.equal(sourcesList.type, 'ul', 'sources use list markup')
assert.equal(sourcesList.props.role, 'list', 'list semantics survive flex layout')
assert.equal(findNode(panelElement, 'wsl-sources-head'), undefined, 'the copy action no longer adds a body row')
assert.ok(findNode(panelElement, 'wsl-card-tail'), 'the turn card header owns the copy action')
assert.match(JSON.stringify(panelElement), /wsl-copy-icon-button/, 'the panel copy action is an icon button')
assert.match(JSON.stringify(panelElement), /"aria-label":"复制来源"/, 'the icon names the source copy action')
const fetchList = findNode(panelElement, 'wsl-fetch-list')
assert.equal(fetchList.type, 'ul', 'fetched pages use list markup')
const sourceMain = findNode(panelElement, 'wsl-source-main')
assert.ok(sourceMain, 'source title and host share one line container')
assert.ok(findNode(sourceMain, 'wsl-source-title'), 'the title is inside the one-line container')
assert.ok(findNode(sourceMain, 'wsl-source-host'), 'the host is inside the one-line container')

// The Session panel section sits after the Context section and reuses the same
// latest-turn counters as the sidebar strip.
const asideSection = registrations.find(
  (entry) =>
    entry.options.name === 'conversation.session.panel.section' &&
    entry.options.id === 'dsh-web-search-insights',
)
assert.ok(asideSection, 'the Session panel section must be registered')
assert.equal(asideSection.options.order, 20, 'the section follows the Context section')
assert.equal(asideSection.options.label(), '搜索洞察')
const asideElement = asideSection.component({
  useProjection: () => fixture,
  sessionId: 'session-1',
})
const asideText = JSON.stringify(asideElement)
assert.match(asideText, /"className":"wsi-aside"/)
assert.match(asideText, /实时/)
assert.match(asideText, /第 1 轮/)
assert.match(asideText, /"className":"wsi-aside-table"/)
assert.match(asideText, /"role":"table"/)
const asideTable = findNode(asideElement, 'wsi-aside-table')
assert.ok(asideTable, 'the section renders a compact table')
const asideRows = asideTable.children.filter(
  (child) => child !== null && String(child.props?.className).includes('wsi-aside-trow'),
)
assert.equal(asideRows.length, 3, 'one header row and two data rows')
const asideHeaders = asideRows[0].children
  .filter((cell) => cell !== null && cell.props?.role === 'columnheader')
  .map((cell) => cell.children.join(''))
assert.deepEqual(asideHeaders, ['', '搜索', '来源', '引用', '抓取'], 'the header names every column once')
const asideCells = (row) =>
  row.children
    .filter((cell) => cell !== null && cell.props?.role === 'cell')
    .map((cell) => cell.children.join(''))
assert.equal(asideRows[1].children[0].children.join(''), '本轮')
assert.equal(asideRows[2].children[0].children.join(''), '会话')
assert.deepEqual(asideCells(asideRows[1]), ['1', '2', '2', '2'], 'the turn row carries the latest counters')
assert.deepEqual(asideCells(asideRows[2]), ['2', '3', '2', '2'], 'the session row carries the totals')
assert.match(asideText, /查看/)
const failedAside = asideSection.component({
  useProjection: () => ({
    ...fixture,
    turns: {
      1: {
        ...fixture.turns[1],
        failedFetchCount: 1,
        failedFetches: [{ url: 'https://bad.test/x' }],
      },
    },
  }),
  sessionId: 'session-1',
})
const failedRows = findNode(failedAside, 'wsi-aside-table').children.filter(
  (child) => child !== null && String(child.props?.className).includes('wsi-aside-trow'),
)
const failedFetchCell = failedRows[1].children
  .filter((cell) => cell !== null && cell.props?.role === 'cell')
  .at(-1)
assert.match(failedFetchCell.props.className, /wsi-aside-cell-warn/, 'a failed fetch tints its cell')
assert.match(failedFetchCell.props['aria-label'], /失败 1 个/, 'the failure count stays available to assistive tech')
const asideOpen = findNode(asideElement, 'wsi-aside-open')
assert.ok(asideOpen, 'the section links to the full search panel')
asideOpen.props.onClick()
assert.deepEqual(
  opened,
  { kind: 'web-search-insights', options: { params: { sessionId: 'session-1', turn: 1 } } },
  'View opens the sidebar focused on the newest turn',
)
assert.equal(
  asideSection.component({ useProjection: () => emptySession, sessionId: 'session-1' }),
  null,
  'a session without networked turns hides the section',
)

// The v0.3 session panel activity appears only while the current turn is
// running and has a network row; the completed view stays in the section.
const searchActivity = panelActivities.find((activity) => activity.id === 'dsh-web-search-activity')
assert.ok(searchActivity, 'the session panel search activity must be registered')
assert.equal(searchActivity.order, 250)
assert.equal(searchActivity.title(), '联网搜索')
assert.ok(
  registrations.some(
    (entry) =>
      entry.options.name === 'conversation.session.panel.activity.icon' &&
      entry.options.key === 'dsh-web-search-activity',
  ),
  'the activity contributes its toggle icon',
)
const activityFace = {
  getSnapshot: () => fixture,
  subscribe: () => () => {},
}
const activityBinding = {
  session: {
    getSnapshot: () => ({ running: true }),
    eventSource: {
      getSnapshot: () => ({ entries: [{ event: { type: 'turn/start', data: { turn: 1 } } }] }),
    },
    projections: { faceOf: () => activityFace },
  },
}
fakeSessions.binding = () => activityBinding
const liveItems = searchActivity.observe('session-1').getSnapshot()
assert.equal(liveItems.length, 1)
assert.equal(liveItems[0].status, 'running')
assert.match(liveItems[0].text, /第 1 轮/)
assert.match(liveItems[0].text, /2 条来源/)
assert.match(liveItems[0].text, /引用 2/)
liveItems[0].action.onClick()
assert.deepEqual(
  opened,
  { kind: 'web-search-insights', options: { params: { sessionId: 'session-1', turn: 1 } } },
  'the activity row opens the search panel at that turn',
)
fakeSessions.binding = () => ({
  ...activityBinding,
  session: { ...activityBinding.session, getSnapshot: () => ({ running: false }) },
})
assert.deepEqual(searchActivity.observe('session-1').getSnapshot(), [], 'idle sessions hide the activity')
fakeSessions.binding = () => ({
  ...activityBinding,
  session: {
    ...activityBinding.session,
    eventSource: {
      getSnapshot: () => ({ entries: [{ event: { type: 'turn/start', data: { turn: 2 } } }] }),
    },
  },
})
assert.deepEqual(
  searchActivity.observe('session-1').getSnapshot(),
  [],
  'a running turn without its own search row hides the activity',
)
fakeSessions.binding = () => undefined

// v0.3 Session-row surfaces: unread citation badge, hover line, and the
// parent's cross-session rollup over child summaries.
const badgeSlot = registrations.find(
  (entry) =>
    entry.options.name === 'sidebar.session.row.trailing' &&
    entry.options.id === 'dsh-web-search-insights',
)
assert.ok(badgeSlot, 'the unread citation badge must be registered')
const badgeSessions = (selector) =>
  selector({
    byId: { 'session-1': { id: 'session-1', displayTitle: 'Session 1' } },
    projectionsBySession: {
      'session-1': { values: { webSearchInsights: fixture } },
    },
  })
const badge = badgeSlot.component({
  sessionId: 'session-1',
  useSessionStatus: (selector) => selector(new Map([['session-1', { completionUnread: true }]])),
  useSessions: badgeSessions,
  t,
})
assert.match(JSON.stringify(badge), /最近一轮联网引用 2 条（2 条来源）/, 'the unread badge names the citation count')
const readBadge = badgeSlot.component({
  sessionId: 'session-1',
  useSessionStatus: (selector) => selector(new Map([['session-1', { completionUnread: false }]])),
  useSessions: badgeSessions,
  t,
})
assert.equal(readBadge, null, 'a read Session shows no badge')
const uncitedBadge = badgeSlot.component({
  sessionId: 'session-1',
  useSessionStatus: (selector) => selector(new Map([['session-1', { completionUnread: true }]])),
  useSessions: (selector) =>
    selector({
      byId: { 'session-1': { id: 'session-1', displayTitle: 'Session 1' } },
      projectionsBySession: {
        'session-1': {
          values: {
            webSearchInsights: {
              ...fixture,
              turns: { 1: { ...fixture.turns[1], cited: 0 } },
            },
          },
        },
      },
    }),
  t,
})
assert.equal(uncitedBadge, null, 'an unread turn without citations shows no badge')

const hoverSlot = registrations.find(
  (entry) =>
    entry.options.name === 'sidebar.session.row.hover' &&
    entry.options.id === 'dsh-web-search-insights',
)
assert.ok(hoverSlot, 'the Session-row hover line must be registered')
const hover = hoverSlot.component({ sessionId: 'session-1', useSessions: badgeSessions, t })
assert.match(JSON.stringify(hover), /最近一轮联网：引用 2 条 · 2 条来源/)

const childFixture = {
  v: 1,
  session: { searches: 3, returned: 6, cited: 1, occurrences: 1, fetched: 1, fetchFailed: 0 },
  latestTurn: 2,
  turns: {
    2: {
      searchCalls: 3,
      returned: 6,
      cited: 1,
      local: 1,
      occurrences: 1,
      queries: ['child'],
      sourceCount: 6,
      fetchCount: 1,
      fetches: [{ url: 'https://child.test/a', statusCode: 200 }],
      sources: [],
    },
  },
}
const childList = {
  byId: {
    'session-1': { id: 'session-1', displayTitle: 'Parent' },
    'child-1': { id: 'child-1', parentId: 'session-1', displayTitle: '子任务', running: true },
  },
  projectionsBySession: {
    'session-1': { values: { webSearchInsights: fixture } },
    'child-1': { values: { webSearchInsights: childFixture } },
  },
}
let openedChild
const crossSection = asideSection.component({
  useProjection: () => fixture,
  useSessions: (selector) => selector(childList),
  sessionId: 'session-1',
  openSession: (id) => {
    openedChild = id
  },
  t,
})
const crossText = JSON.stringify(crossSection)
assert.match(crossText, /子会话/, 'the rollup adds a child row')
assert.match(crossText, /关联会话 1/, 'the related-session toggle counts children')
const crossRows = findNode(crossSection, 'wsi-aside-table').children.filter(
  (child) => child !== null && String(child.props?.className).includes('wsi-aside-trow'),
)
assert.equal(crossRows.length, 4, 'the table keeps header, turn, session, and child rows')
const relatedCells = crossRows[3].children
  .filter((cell) => cell !== null && cell.props?.role === 'cell')
  .map((cell) => cell.children.join(''))
assert.deepEqual(relatedCells, ['3', '6', '1', '1'], 'the child row sums the child session totals')

stateOverrides.set(false, true)
const expandedCross = asideSection.component({
  useProjection: () => fixture,
  useSessions: (selector) => selector(childList),
  sessionId: 'session-1',
  openSession: (id) => {
    openedChild = id
  },
  t,
})
stateOverrides.delete(false)
const childItem = findNode(expandedCross, 'wsi-aside-related-item')
assert.ok(childItem, 'expanding the rollup lists the child session')
childItem.props.onClick()
assert.equal(openedChild, 'child-1', 'clicking a child opens that Session')

const sourceIcon = findNode(panelElement, 'wsl-source-icon')
assert.ok(sourceIcon, 'the source icon hosts the row status badges')
assert.match(sourceIcon.props['aria-label'], /已引用|可能看过|未引用/, 'the icon exposes its status to assistive tech')
assert.ok(
  elementsOfType(panelElement, 'span').some((node) =>
    String(node.props?.className).includes('wsl-source-badge-cited'),
  ),
  'cited rows carry a favicon badge',
)
assert.ok(
  elementsOfType(panelElement, 'span').some((node) =>
    String(node.props?.className).includes('wsl-source-badge-fetched'),
  ),
  'fetched rows carry a favicon badge',
)
assert.deepEqual(
  toolbarNode.children.filter((child) => child !== null).map((child) => child.props?.className),
  ['wsl-search', 'wsl-seg wsl-scope', 'wsl-seg wsl-filter', 'wsl-icon-toggle'],
  'keyword search, scope track, filter track and grouping toggle are separate toolbar children',
)

// The session view adds the all-turns switch and fills gaps with placeholders.
const sessionViewPanel = pane.component({
  useProjection: () => fixture,
  useSessionTurns: () => [3, 2, 1],
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
assert.ok(findNode(sessionViewPanel, 'wsl-all-turns'), 'session mode exposes the all-turns switch')
stateOverrides.set(false, true)
const allTurnsPanel = pane.component({
  useProjection: () => fixture,
  useSessionTurns: () => [3, 2, 1],
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
stateOverrides.delete(false)
const allTurnsText = JSON.stringify(allTurnsPanel)
assert.match(allTurnsText, /"className":"wsl-card wsl-card-compact wsl-card-missing"/, 'missing turns render as placeholders')
assert.match(allTurnsText, /无联网记录/, 'the placeholder explains the gap')
assert.match(allTurnsText, /"data-turn":3/, 'the newest gap is rendered')
assert.match(allTurnsText, /"data-turn":2/, 'the older gap is rendered')

// Keyword folding keeps two rendered rows: the measured cutoff decides how
// many chips stay, and "+N" follows the last visible chip on the same row.
assert.doesNotMatch(panelText, /wsl-queries-toggle/, 'one keyword needs no toggle')
const manyQueriesFixture = {
  ...fixture,
  turns: {
    1: { ...fixture.turns[1], queries: ['alpha', 'beta', 'gamma', 'delta'] },
  },
}
const manyQueriesPanel = () =>
  pane.component({
    useProjection: () => manyQueriesFixture,
    useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
    t,
  })

// Without a measurable DOM every chip renders; nothing is folded.
const unmeasuredQueries = JSON.stringify(manyQueriesPanel())
assert.match(unmeasuredQueries, /"children":\["delta"\]/)
assert.doesNotMatch(unmeasuredQueries, /wsl-queries-toggle/)

stateOverrides.set('unmeasured', { overflow: true, visible: 2, hidden: 2 })
try {
  const collapsedPanel = manyQueriesPanel()
  const collapsedQueries = JSON.stringify(collapsedPanel)
  assert.match(collapsedQueries, /"children":\["alpha"\]/)
  assert.match(collapsedQueries, /"children":\["beta"\]/)
  assert.doesNotMatch(collapsedQueries, /gamma/, 'extra keywords stay folded')
  assert.doesNotMatch(collapsedQueries, /delta/, 'extra keywords stay folded')
  assert.match(collapsedQueries, /"children":\["\+2"\]/)
  assert.match(collapsedQueries, /展开其余 2 个关键词/)

  const collapsedList = findNode(collapsedPanel, 'wsl-queries')
  assert.ok(collapsedList, 'the visible keyword list renders')
  assert.deepEqual(
    collapsedList.children.filter((child) => child !== null).map((child) => child.props?.className),
    ['wsl-chip', 'wsl-chip', 'wsl-queries-toggle'],
    'the +N pill follows the last visible chip instead of taking its own row',
  )
  assert.equal(
    findNode(collapsedPanel, 'wsl-queries-measure'),
    undefined,
    'the hidden measuring list only exists in a real DOM',
  )

  stateOverrides.set(false, true)
  const expandedPanel = manyQueriesPanel()
  const expandedQueries = JSON.stringify(expandedPanel)
  assert.doesNotMatch(expandedQueries, /\+2/, 'the toggle is replaced by the collapse link')
  assert.match(expandedQueries, /"children":\["gamma"\]/)
  assert.match(expandedQueries, /"children":\["delta"\]/)
  assert.match(expandedQueries, /收起/)
  const expandedList = findNode(expandedPanel, 'wsl-queries')
  assert.equal(
    expandedList.children.filter((child) => child !== null).at(-1).props?.className,
    'wsl-queries-toggle',
    'the collapse control shares the +N pill styling and row alignment',
  )
  stateOverrides.delete(false)

  stateOverrides.set('unmeasured', { overflow: false, visible: 4, hidden: 0 })
  const fittingQueries = JSON.stringify(manyQueriesPanel())
  assert.doesNotMatch(fittingQueries, /wsl-queries-toggle/, 'two rows that fit need no toggle')
} finally {
  stateOverrides.clear()
}

// Filters and domain grouping change the rendered rows, not the counters.
stateOverrides.set("all", "cited")
stateOverrides.set("flat", "domain")
try {
  const filteredPanel = pane.component({
    useProjection: () => fixture,
    useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
    t,
  })
  const filteredText = JSON.stringify(filteredPanel)
  assert.match(filteredText, /已按筛选隐藏 4 个来源。/)
  assert.match(filteredText, /已按筛选隐藏 2 个抓取页面。/, 'the cited filter also hides fetched pages')
  assert.equal((filteredText.match(/"className":"wsl-fetch"/g) ?? []).length, 0)
  assert.equal((filteredText.match(/"className":"wsl-group-head"/g) ?? []).length, 2)
  assert.equal(findNode(filteredPanel, 'wsl-group-head').type, 'h4', 'domain groups are headings')
  assert.match(filteredText, /"children":\["A"\]/)
  assert.match(filteredText, /"children":\["B"\]/)
  assert.doesNotMatch(filteredText, /"children":\["C"\]/)
  assert.doesNotMatch(filteredText, /"children":\["D"\]/)
} finally {
  stateOverrides.clear()
}

// Domain grouping also groups fetched pages, without changing source groups.
stateOverrides.set("flat", "domain")
try {
  const groupedPanel = pane.component({
    useProjection: () => fixture,
    useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
    t,
  })
  const groupedText = JSON.stringify(groupedPanel)
  assert.equal((groupedText.match(/"className":"wsl-fetch-group-head"/g) ?? []).length, 2)
  assert.equal((groupedText.match(/"className":"wsl-fetch"/g) ?? []).length, 2)
} finally {
  stateOverrides.clear()
}

assert.equal((panelText.match(/"className":"wsl-source-badge /g) ?? []).length, 3, 'mixed list marks each status on its favicon')

const noStatusFixture = {
  ...fixture,
  turns: {
    1: {
      ...fixture.turns[1],
      sources: fixture.turns[1].sources.map((source) => ({ ...source, cited: false, fetched: false })),
    },
  },
}
const noStatusPanel = pane.component({
  useProjection: () => noStatusFixture,
  useTabInfo: () => ({ tab: { navigation: { params: { sessionId: 'session-1', turn: 1 }, revision: 3 } } }),
  t,
})
assert.equal((JSON.stringify(noStatusPanel).match(/wsl-source-badge/g) ?? []).length, 0, 'no-status rows carry no badges')

// Without projection data both surfaces degrade to "unavailable" instead of throwing.
const emptyEntry = turnTail.component({
  turn: { turn: 1 },
  useProjection: (_key, selector) => selector(undefined),
  t,
  openPanel: () => {},
})
assert.equal(emptyEntry, null)
const emptyPanel = pane.component({
  useProjection: () => undefined,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
assert.match(JSON.stringify(emptyPanel), /统计未启用/)

// Session mode pages long histories instead of rendering every turn.
const manyTurns = { v: 1, session: fixture.session, turns: {} }
for (let index = 1; index <= 30; index += 1) {
  manyTurns.turns[index] = {
    ...fixture.turns[1],
    queries: [`q${index}`],
    sources: fixture.turns[1].sources.map((source) => ({ ...source })),
  }
}
const manyPanel = pane.component({
  useProjection: () => manyTurns,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
const manyText = JSON.stringify(manyPanel)
assert.equal((manyText.match(/"className":"wsl-card"/g) ?? []).length, 20, 'session mode renders one page')
assert.match(manyText, /加载更多（剩余 10 轮）/)

// The details overlay uses the browser's modal focus and dismissal semantics.
stateOverrides.set(null, 'hosts')
const dialogTree = statsPane.component({ t })
stateOverrides.clear()
const detailsDialog = elementsOfType(dialogTree, 'dialog')[0]
assert.ok(detailsDialog, 'details use a native dialog rather than a visual-only modal')
assert.equal(detailsDialog.props.role, undefined)
assert.equal(detailsDialog.props['aria-modal'], undefined)
assert.equal(detailsDialog.props.closedby, 'any')
assert.ok(detailsDialog.props['aria-labelledby'])
assert.equal(elementsOfType(detailsDialog, 'button')[0].props.autoFocus, true)

// Search covers the entire session before paging and hides non-matching turns.
stateOverrides.set('', 'q1')
const matchingPanel = pane.component({
  useProjection: () => manyTurns,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
stateOverrides.clear()
const matchingText = JSON.stringify(matchingPanel)
assert.match(matchingText, /"data-turn":1[,}]/, 'a match older than the first page stays discoverable')
assert.equal((matchingText.match(/"className":"wsl-card"/g) ?? []).length, 11, 'only matching turns render')
assert.match(matchingText, /wsl-search-feedback/, 'matching totals are visible, not just announced')
assert.doesNotMatch(matchingText, /加载更多/, 'pagination counts matching turns only')

stateOverrides.set('', 'no-source-can-match-this')
const unmatchedPanel = pane.component({
  useProjection: () => manyTurns,
  useTabInfo: () => ({ tab: { navigation: { params: undefined, revision: 0 } } }),
  t,
})
stateOverrides.clear()
assert.equal((JSON.stringify(unmatchedPanel).match(/"className":"wsl-card"/g) ?? []).length, 0)
assert.match(JSON.stringify(unmatchedPanel), /没有匹配的来源/)

// The quick-search view follows the `quickSearchView` switch.
{
  const offRegistrations = []
  let offSelectedPanel
  const offCtx = {
    effect(fn) {
      return fn()
    },
    inject(_services, factory) {
      factory({
        configForms: {
          get() {
            return {
              getSnapshot: () => ({
                status: 'ready',
                writable: true,
                revision: 1,
                base: {},
                user: undefined,
                value: { enabled: true, quickSearchView: false, statsPanel: false, fetchEntry: false },
              }),
              subscribe() {
                return () => {}
              },
            }
          },
          whileServed(_namespaces, register) {
            return register(new Set(['web-search-insights']))
          },
        },
        effect: (fn) => fn(),
      })
      return { dispose() {} }
    },
    locale: {
      register() {
        return () => {}
      },
      bind() {
        return (key) => key
      },
    },
    layout: {
      panelInfo: { getSnapshot: () => ({ activePanelId: 'dsh-web-search-stats' }) },
      selectPanel(panelId) {
        offSelectedPanel = panelId
      },
    },
    sidebarRightTabs: { register() { return () => {} } },
    sidebarRight: { openTab() {} },
    slots: {
      inject(_name, factory) {
        return factory()
      },
      register(options, component) {
        const entry = { options, component }
        offRegistrations.push(entry)
        return () => {
          const index = offRegistrations.indexOf(entry)
          if (index >= 0) offRegistrations.splice(index, 1)
        }
      },
    },
  }
  client.apply(offCtx)
  assert.equal(
    offRegistrations.some((entry) => entry.options.name === 'conversation.view'),
    false,
    'disabling quickSearchView removes the view',
  )
  assert.equal(
    offRegistrations.some(
      (entry) =>
        entry.options.name === 'sidebar.right.pane.tab' &&
        entry.options.key === 'dsh-web-search-stats',
    ),
    false,
    'disabling statsPanel removes the statistics pane',
  )
  assert.equal(
    offRegistrations.some(
      (entry) => entry.options.name === 'main' && entry.options.key === 'dsh-web-search-stats',
    ),
    false,
    'disabling statsPanel removes the global main panel',
  )
  assert.equal(
    offRegistrations.some(
      (entry) =>
        entry.options.name === 'sidebar.panellist' &&
        entry.options.id === 'dsh-web-search-stats',
    ),
    false,
    'disabling statsPanel removes the left-nav row',
  )
  assert.equal(
    offSelectedPanel,
    null,
    'disabling while the page is open returns to the conversation',
  )
  const offFetchOnlyEntry = turnTail.component({
    turn: { turn: 3 },
    useProjection: (_key, selector) => selector(fetchOnlyFixture),
    t,
    openPanel: () => {},
  })
  assert.equal(offFetchOnlyEntry, null, 'disabling fetchEntry hides fetch-only entries')
  const offSearchEntry = turnTail.component({
    turn: { turn: 1 },
    useProjection: (_key, selector) => selector(fixture),
    t,
    openPanel: () => {},
  })
  assert.notEqual(offSearchEntry, null, 'search entries stay visible when fetchEntry is off')
}

console.log('client tests passed')
