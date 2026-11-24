import type { Context } from '@deepseek-ai/cordis'
import {
  Config,
  JsonlWriter,
  LOG_BROWSER_PATH,
  QUICK_SEARCH_PATH,
  STATS_PATH,
  aggregateLogs,
  apply,
  buildRecord,
  installLogBrowserRoute,
  installQuickSearchRoute,
  installStatsRoute,
  listLogFiles,
  name,
  normalizeQueries,
  webSearchInsightsDefinition,
  type SearchStats,
  type WebFetchLogRecord,
  type WebInsightLogRecord,
} from '@ypingcn/dsh-web-search-insights'
import '@ypingcn/dsh-web-search-insights/client'

const config: Config = {
  enabled: true,
  directory: '~/.dsh/logs',
  recordErrors: true,
  quickSearchView: true,
  statsPanel: true,
  fetchEntry: true,
  maxSizeMb: 10,
  maxFiles: 5,
  retentionDays: 0,
}

Config?.(config)
declare const ctx: Context
const dispose: () => Promise<void> = apply(ctx, config)
const disposed: Promise<void> = dispose()
const pluginName: 'web-search-insights' = name

const writer = new JsonlWriter('/tmp/web-search.jsonl', { warn: String }, { maxBytes: 1024 })
const file: string = writer.file
writer.configure({ maxFiles: 5, retentionDays: 0 })
const record: WebFetchLogRecord = {
  v: 1,
  ts: '2026-01-01T00:00:00.000Z',
  tool: 'web_fetch',
  callId: 'call-1',
  rootCallId: 'root-1',
  url: 'https://example.test/',
  ok: true,
  statusCode: 200,
}
const logged: WebInsightLogRecord = record
writer.append(logged)
const flushed: Promise<void> = writer.flush()

const queries: string[] = normalizeQueries(['one', '', 2])
const built: WebInsightLogRecord | undefined = buildRecord(
  { name: 'web_search', callId: 'call-1', rootCallId: 'root-1', arguments: { queries } },
  { isError: false, value: { sources: [] } },
  {
    enabled: true,
    file: '/tmp/web-search.jsonl',
    recordErrors: true,
    quickSearchView: true,
    statsPanel: true,
    fetchEntry: true,
    maxSizeMb: 10,
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 5,
    retentionDays: 0,
  },
)

const projectionKey: 'webSearchInsights' = webSearchInsightsDefinition.key
const stateVersion: 3 = webSearchInsightsDefinition.stateVersion
webSearchInsightsDefinition.stateSchema.parse({})
webSearchInsightsDefinition.init({}, 0)
webSearchInsightsDefinition.apply({}, {})
webSearchInsightsDefinition.wire.viewSchema.parse({})
webSearchInsightsDefinition.wire.view({})

installLogBrowserRoute(ctx, () => '/tmp/web-search.jsonl', () => true)
installQuickSearchRoute(ctx, { timeoutMs: 1000, maxConcurrent: 2 }, () => true)
installStatsRoute(ctx, () => '/tmp/web-search.jsonl', () => true)
const logPath: '/api/dsh-web-search-insights/logs' = LOG_BROWSER_PATH
const quickPath: '/api/dsh-web-search-insights/quick-search' = QUICK_SEARCH_PATH
const statsPath: '/api/dsh-web-search-insights/stats' = STATS_PATH
const files: Promise<string[]> = listLogFiles('/tmp/web-search.jsonl')
const stats: Promise<SearchStats> = aggregateLogs(['/tmp/web-search.jsonl'], {
  days: 30,
  timeZone: 'UTC',
  now: 0,
  maxKeywords: 100,
})

// @ts-expect-error unknown configuration keys are rejected
const invalidConfig: Config = { unknown: true }

void [disposed, pluginName, file, flushed, built, projectionKey, stateVersion]
void [logPath, quickPath, statsPath, files, stats, invalidConfig]
