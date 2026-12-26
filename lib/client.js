// @ypingcn/dsh-web-search-insights — browser half.
//
// Hand-written client bundle in the official module-system format:
//   window.__ModuleLoader__.load({ id, factory })
// `id` must be the npm package name: the Host keys every client graph row by
// the resolved package name and rejects a bundle that registers anything else.
// The factory runs once, on materialization; `require` resolves the shell
// baseline (React and the shared settings-form primitives). The Host half owns
// the session projection and config storage; this file renders the turn-tail
// entry, the right-sidebar panel, and the plugin page's configuration card.
window.__ModuleLoader__.load({
  id: "@ypingcn/dsh-web-search-insights",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" })
    var React = require("react")
    var h = React.createElement

    const NS = "dsh-web-search-insights"
    /** Sidebar tab/slot id; stable across package renames, unrelated to npm name. */
    const PKG = "dsh-web-search-insights"
    /** npm package name the Host keys client rows and bundle-config slots by. */
    const PACKAGE_NAME = "@ypingcn/dsh-web-search-insights"
    const KIND = "web-search-insights"
    const PROJECTION_KEY = "webSearchInsights"
    /** Host settings namespace for this plugin row (its profile entry id). */
    const CONFIG_NS = "web-search-insights"
    /** Mirrors the Host's default log directory for unsaved snapshots. */
    const DEFAULT_LOG_DIRECTORY = "~/.dsh/logs"
    /** Same-origin Host route backing the quick-search view. */
    const QUICK_SEARCH_PATH = "/api/dsh-web-search-insights/quick-search"
    /** Same-origin Host route backing the in-config log browser. */
    const LOG_BROWSER_PATH = "/api/dsh-web-search-insights/logs"
    /** Same-origin Host route backing the right-sidebar statistics tab. */
    const STATS_PATH = "/api/dsh-web-search-insights/stats"
    /** Statistics view identity: right-sidebar tab, left nav row, and main panel key. */
    const STATS_TAB_ID = "dsh-web-search-stats"
    /** Session-panel activity id; distinct from the section id so both can coexist. */
    const ACTIVITY_ID = "dsh-web-search-activity"
    const STATS_TAB_KIND = "web-search-stats"
    /** Left nav row order: after Schedules (10), before later extensions. */
    const STATS_PANEL_ORDER = 20
    const STATS_RANGES = [7, 30, 90]
    const STATS_TOP_OPTIONS = [10, 20, 50]
    /** Typing pause before the log search commits a new query. */
    const LOG_FILTER_DEBOUNCE_MS = 300
    const QUICK_SEARCH_LIMITS = [5, 10, 15, 20]
    const QUICK_SEARCH_DEFAULT_LIMIT = 10
    const QUICK_SEARCH_HISTORY_KEY = "dsh.web-search-insights.quick-search.history"
    const QUICK_SEARCH_LIMIT_KEY = "dsh.web-search-insights.quick-search.limit"
    const QUICK_SEARCH_HISTORY_MAX = 20
    /** localStorage keys that remember the last view state across mounts. */
    const STATS_VIEWS = ["calls", "keywords", "cloud", "fetch", "quality", "hosts", "logs"]
    const STATS_MODES = ["queries", "terms"]
    const HOST_SORT_VALUES = ["appearances", "citationRate", "fetchFailed", "avgFetchMs", "lastSeen"]
    const LOG_TOOL_VALUES = ["", "web_search", "web_fetch"]
    const LOG_STATUS_VALUES = ["", "ok", "failed"]
    const STORED_KEYS = {
      statsDays: "dsh.web-search-insights.stats.days",
      statsView: "dsh.web-search-insights.stats.view",
      statsMode: "dsh.web-search-insights.stats.keyword-mode",
      statsTopN: "dsh.web-search-insights.stats.top-n",
      statsHostSort: "dsh.web-search-insights.stats.host-sort",
      statsRangeMode: "dsh.web-search-insights.stats.range-mode",
      statsFrom: "dsh.web-search-insights.stats.from",
      statsTo: "dsh.web-search-insights.stats.to",
      logFilters: "dsh.web-search-insights.log-filters",
      panelMode: "dsh.web-search-insights.panel.mode",
      panelSourceFilter: "dsh.web-search-insights.panel.source-filter",
      panelGroupMode: "dsh.web-search-insights.panel.group-mode",
      panelShowAllTurns: "dsh.web-search-insights.panel.show-all-turns",
      panelFollowLatest: "dsh.web-search-insights.panel.follow-latest",
    }
    /** Log filters mirrored into namespaced URL query parameters for sharing. */
    const URL_LOG_FILTER_FIELDS = ["q", "tool", "status", "from", "to", "host", "session", "turn"]
    const URL_LOG_FILTER_PREFIX = "wsi."
    /** Window event that resets every mounted persisted view state together. */
    const STORAGE_RESET_EVENT = "dsh-web-search-insights:reset-view-state"
    /** Turns rendered per page in the sidebar's "session" mode. */
    const PANEL_TURNS_PAGE = 20
    /** Rows of keywords kept visible before the rest folds behind "+N". */
    const PANEL_QUERY_ROWS = 2
    /** Snippet length above which the result card offers an expand toggle. */
    const RESULT_SNIPPET_PREVIEW_CHARS = 140

    /** Live `fetchEntry` preference; the settings form updates it in place. */
    let fetchEntryEnabled = true
    const fetchEntryListeners = new Set()

    function subscribeFetchEntry(listener) {
      fetchEntryListeners.add(listener)
      return () => fetchEntryListeners.delete(listener)
    }

    function getFetchEntryEnabled() {
      return fetchEntryEnabled
    }

    function setFetchEntryEnabled(next) {
      const value = next !== false
      if (value === fetchEntryEnabled) return
      fetchEntryEnabled = value
      for (const listener of fetchEntryListeners) listener()
    }

    const MESSAGES = {
      zh: {
        "panel.title": "搜索记录",
        "panel.guideDesc": "查看本次会话的搜索、抓取与引用情况",
        "panel.turnMode": "本轮",
        "panel.sessionMode": "本会话",
        "panel.summary":
          "会话累计引用 {cited} 个来源（共 {occurrences} 次） · 返回 {returned} 个 · 搜索 {searches} 次",
        "panel.turnSummary":
          "本轮回答引用 {cited} 个来源，其中 {local} 个来自本轮搜索；本轮共返回 {returned} 个来源。",
        "panel.turnLabel": "第 {turn} 轮",
        "panel.searches": "{count} 次搜索",
        "panel.fetches": "{count} 个页面",
        "panel.fetchesFilteredOut": "已按筛选隐藏 {count} 个抓取页面。",
        "panel.fetchGroupCount": "{count} 项",
        "panel.fetchFailed": "失败",
        "panel.fetchFailedCount": "{count} 个失败",
        "panel.fetchFailedSummary": "失败 {count} 个网页",
        "panel.fetchTime": "{ms} ms",
        "panel.noData": "还没有联网记录。发起一次需要联网的提问后再回来看看。",
        "panel.unavailable": "搜索统计未启用或尚未就绪。",
        "panel.noTurn": "这一轮没有联网记录。",
        "panel.cited": "已引用",
        "panel.notCited": "未引用",
        "panel.fetched": "可能看过",
        "panel.fetchedSummary": "获取 {count} 个网页",
        "panel.fetchesTitle": "主动抓取的页面",
        "panel.httpSuccess": "请求成功（{code}）",
        "panel.httpFailure": "请求失败（{code}）",
        "panel.moreSources": "还有 {count} 个来源未展示。",
        "panel.moreQueries": "展开其余 {count} 个关键词",
        "panel.collapseQueries": "收起",
        "panel.loadMore": "加载更多（剩余 {count} 轮）",
        "panel.filterAll": "全部",
        "panel.filterCited": "已引用",
        "panel.filterUncited": "未引用",
        "panel.filterFetched": "已抓取",
        "panel.filterFailed": "抓取失败",
        "panel.filterNoFailed": "本会话还没有失败的抓取",
        "panel.scopeGroup": "统计范围",
        "panel.filterGroup": "来源筛选",
        "panel.filterChanged": "已筛选：{filter}",
        "panel.modeChanged": "已切换到{mode}",
        "panel.groupedOn": "已按域名分组",
        "panel.groupedOff": "已取消域名分组",
        "panel.loadedMore": "已显示 {count} 轮",
        "panel.groupByDomain": "按域名分组",
        "panel.searchSources": "搜索来源",
        "panel.searchPlaceholder": "按关键词、域名或网址筛选",
        "panel.searchClear": "清除筛选",
        "panel.searchResults": "匹配 {count} 项",
        "panel.matchSummary": "{turns} 轮 · {sources} 个来源 · {fetches} 个抓取页面",
        "panel.noMatches": "没有匹配的来源",
        "panel.groupCount": "{count} 个 · 引用 {cited}",
        "panel.filteredOut": "已按筛选隐藏 {count} 个来源。",
        "panel.openHint": "查看搜索结果",
        "panel.live": "实时",
        "panel.liveTurn": "第 {turn} 轮",
        "panel.liveQuery": "「{query}」",
        "panel.liveQueryMore": "「{query}」等 {count} 个",
        "panel.liveSearches": "搜索 {count} 次",
        "panel.liveReturned": "返回 {count} 条",
        "panel.liveCited": "引用 {count} 个",
        "panel.liveFetched": "抓取 {count} 个",
        "panel.liveFetchFailed": "失败 {count} 个",
        "panel.liveHint": "搜索与抓取结果实时更新；引用数在本轮结束时结算。",
        "panel.latest": "最新",
        "panel.filterNoFetched": "本会话还没有抓取记录",
        "panel.citedOnly": "引用 {count} 条（来自之前的搜索）",
        "panel.noActivity": "本轮无联网活动",
        "panel.collapseTurn": "收起本轮",
        "panel.expandTurn": "展开本轮",
        "panel.allTurns": "全部轮次",
        "panel.allTurnsHint": "显示没有联网记录的轮次",
        "panel.noNetworkRecord": "无联网记录",
        "panel.followLatest": "跟随最新",
        "panel.followHint": "新数据到达时自动定位到最新一轮",
        "panel.followOn": "已跟随最新一轮（第 {turn} 轮）",
        "panel.followOff": "已停止跟随最新轮次",
        "panel.turnNavLabel": "切换轮次",
        "panel.prevTurn": "上一轮",
        "panel.nextTurn": "下一轮",
        "panel.latestTurn": "最新",
        "panel.turnSelected": "已切换到第 {turn} 轮",
        "aside.title": "搜索洞察",
        "aside.open": "查看",
        "aside.openHint": "在右侧栏查看搜索结果",
        "aside.colSearches": "搜索",
        "aside.colSources": "来源",
        "aside.colCited": "引用",
        "aside.colFetched": "抓取",
        "aside.rowTurn": "本轮",
        "aside.rowSession": "会话",
        "aside.tableLabel": "本轮与会话的搜索统计",
        "aside.fetchedWithFailures": "抓取 {count} 个，失败 {failed} 个",
        "aside.rowChildren": "子会话",
        "aside.relatedToggle": "关联会话 {count}",
        "aside.relatedCounts": "{searches} 搜索 · {sources} 来源 · {cited} 引用",
        "aside.running": "运行中",
        "rowBadge.title": "未读会话最近一轮联网引用 {count} 条（{sources} 条来源）",
        "rowHover.summary": "最近一轮联网：引用 {cited} 条 · {sources} 条来源",
        "activity.title": "联网搜索",
        "activity.running": "正在搜索",
        "activity.searches": "搜索 {count} 次",
        "activity.returned": "{count} 条来源",
        "activity.cited": "引用 {count}",
        "activity.fetched": "抓取 {count}",
        "entry.cited": "本轮引用 {count} 个网页",
        "entry.returned": "搜索返回 {count} 个网页",
        "entry.session": "会话累计 {count} 个网页",
        "entry.fetched": "主动抓取 {count} 个网页数据",
        "entry.fetchFailed": "获取失败 {count} 个网页",
        "entry.tooltipFetched": "本轮获取的网页数据",
        "entry.open": "查看",
        "entry.tooltip": "其中本轮搜索来源 {local} 个网页",
        "copy.sources": "复制来源",
        "copy.results": "复制结果",
        "copy.copied": "已复制",
        "copy.failed": "复制失败",
        "copy.sourcesHint": "复制为 Markdown 链接列表",
        "copy.resultsHint": "复制全部结果为 Markdown 链接列表",
        "config.title": "插件配置",
        "config.sectionLabel": "搜索溯源",
        "config.enabled": "启用插件",
        "config.enabledHint": "关闭后不再写入审计日志；日志与统计接口一并停用，会话末尾入口也会消失。",
        "config.directory": "日志目录",
        "config.directoryHint":
          "支持 ~；相对路径按宿主进程的当前目录解析。请填目录而不是文件：插件固定写入 web-search.jsonl，轮转后改名为 web-search.jsonl.<时间戳>。",
        "config.directoryInvalid": "请填写非空路径。",
        "config.recordErrors": "记录失败调用",
        "config.recordErrorsHint": "搜索或抓取失败时也写一条记录，宿主返回错误码时一并写入。",
        "config.quickSearchView": "快速搜索视图",
        "config.quickSearchViewHint": "控制会话视图切换里的「快速搜索」页面；关闭后该页面与对应接口一起停用。",
        "config.statsPanel": "搜索统计面板",
        "config.statsPanelHint": "在左侧菜单、主面板与右侧栏显示「搜索统计」，含搜索次数、关键词分布、词云、抓取、质量、来源与日志七个标签页。",
        "config.fetchEntry": "纯抓取轮次显示入口",
        "config.fetchEntryHint": "关闭后，只有主动抓取、没有搜索的轮次不显示回答末尾入口。",
        "config.maxSizeMb": "日志大小上限（MB）",
        "config.maxSizeMbHint": "活动日志超过该大小时轮转，0 表示不轮转。",
        "config.maxFiles": "保留轮转份数",
        "config.maxFilesHint": "轮转后最多保留几个历史文件，0 表示不限制。",
        "config.retentionDays": "保留天数",
        "config.retentionDaysHint": "超过该天数的轮转文件会被清理，0 表示不按时间清理。",
        "config.numberInvalid": "请填写非负整数。",
        "config.megabyteInvalid": "请填写非负数，可带小数。",
        "config.save": "保存",
        "config.saving": "保存中…",
        "config.saveFailed": "宿主没有接受这些值，已保留供你修改。",
        "config.readOnly": "当前部署不允许修改配置。",
        "config.unavailable": "插件未加载或配置尚未就绪。",
        "config.reset": "恢复默认",
        "config.resetAll": "重置全部",
        "config.resetAllHint": "将所有配置恢复默认并立即保存。",
        "config.resetAllConfirm": "确认重置",
        "config.cancel": "取消",
        "config.saved": "已保存",
        "config.overridden": "已覆盖",
        "log.title": "审计日志",
        "log.desc": "浏览 web_search 与 web_fetch 的审计记录，支持按关键词、工具、结果、日期与来源域名筛选。",
        "log.open": "展开日志",
        "log.close": "收起日志",
        "log.search": "搜索",
        "log.reset": "重置",
        "log.loadMore": "加载更多（剩余 {count} 条）",
        "log.empty": "还没有日志记录。",
        "log.emptyHint": "发起一次需要联网的提问后，搜索与抓取记录会出现在这里；也可以先在会话视图里使用「快速搜索」（不计入日志）。",
        "log.loading": "加载中…",
        "log.loadFailed": "日志加载失败：{message}",
        "log.retry": "重试",
        "log.searchPlaceholder": "按关键词、网址或域名筛选",
        "log.searchLabel": "筛选日志",
        "log.filterTool": "按工具筛选",
        "log.filterStatus": "按结果筛选",
        "log.filterFrom": "开始日期",
        "log.filterFromShort": "开始",
        "log.filterTo": "结束日期",
        "log.filterToShort": "结束",
        "log.filterHost": "来源域名",
        "log.filterHostPlaceholder": "域名",
        "log.filterSession": "会话 ID",
        "log.filterSessionPlaceholder": "会话 ID",
        "log.filterTurn": "轮次",
        "log.filterTurnPlaceholder": "轮次",
        "log.filterAllTools": "全部工具",
        "log.filterAllStatuses": "全部结果",
        "log.noMatches": "没有匹配的记录。",
        "log.noMatchesHint": "试试清空筛选条件或放宽日期范围。",
        "log.toolSearch": "搜索",
        "log.toolFetch": "抓取",
        "log.ok": "成功",
        "log.failed": "失败",
        "log.queries": "关键词",
        "log.sources": "返回来源",
        "log.duration": "{ms} ms",
        "log.executeTime": "执行 {ms} ms",
        "log.queueTime": "等待 {ms} ms",
        "log.turn": "第 {turn} 轮",
        "log.finalUrl": "最终 URL",
        "log.requestUrl": "请求地址",
        "log.outcome": "调用结果",
        "log.executionLabel": "执行耗时",
        "log.durationLabel": "总耗时",
        "log.queueLabel": "等待耗时",
        "log.turnLabel": "所属轮次",
        "log.errorDetails": "错误详情",
        "log.moreSources": "查看其余 {count} 个来源",
        "log.sourceCount": "{count} 个来源",
        "log.openTurn": "查看该轮",
        "log.openSession": "查看会话",
        "log.today": "今天",
        "log.yesterday": "昨天",
        "log.listLabel": "日志记录",
        "view.quickSearch": "快速搜索",
        "quick.title": "快速搜索",
        "quick.desc": "输入一个关键词，直接调用 DSH 的搜索能力；不会写入会话记录或统计。",
        "quick.scopeNote": "快速搜索不会写入会话记录，也不计入统计。",
        "quick.resultQuery": "当前结果来自「{query}」。",
        "quick.searchingQuery": "正在搜索「{query}」…",
        "quick.searchError": "搜索「{query}」失败：{message}",
        "quick.placeholder": "输入一个关键词…",
        "quick.inputLabel": "搜索关键词",
        "quick.queryRequired": "请输入搜索关键词。",
        "quick.confirmClear": "确认清空",
        "quick.historyCleared": "历史查询已清空。",
        "quick.historyRemoved": "已删除历史查询「{query}」。",
        "quick.search": "搜索",
        "quick.searching": "搜索中…",
        "quick.cancel": "取消",
        "quick.limit": "结果数量",
        "quick.limitOption": "{count} 条",
        "quick.help": "关于快速搜索",
        "quick.history": "历史查询",
        "quick.clearHistory": "清空历史",
        "quick.removeHistory": "删除历史查询「{query}」",
        "quick.toComposer": "带入对话",
        "quick.toComposerHint": "将当前关键词追加到对话框",
        "quick.composerAdded": "已将「{query}」带入对话框。",
        "quick.composerBlocked": "对话框正在提交，稍后再试。",
        "quick.composerUnavailable": "当前会话无法写入对话框。",
        "quick.empty": "输入关键词后按回车或点击「搜索」。",
        "quick.noResults": "没有找到结果。",
        "quick.truncated": "仅显示前 {count} 个结果。",
        "quick.resultsAnnounce": "已返回 {count} 条结果。",
        "quick.errorAnnounce": "搜索失败：{message}",
        "quick.historyEmpty": "还没有手动查询记录。",
        "quick.expandSnippet": "展开摘要",
        "quick.collapseSnippet": "收起摘要",
        "stats.title": "搜索统计",
        "stats.resetPrefs": "恢复默认筛选",
        "stats.resetPrefsHint": "清除已保存的筛选与界面偏好",
        "stats.exportJson": "导出 JSON",
        "stats.exportJsonHint": "下载当前时间窗口的完整统计快照（JSON）",
        "stats.exportCsv": "导出 CSV",
        "stats.exportCsvHint": "下载按天统计（CSV，含窗口合计）",
        "stats.openConfig": "插件配置",
        "stats.guideDesc": "按天查看搜索次数与关键词分布",
        "stats.rangeGroup": "统计范围",
        "stats.range": "最近 {count} 天",
        "stats.rangeCustom": "自定义",
        "stats.rangeFrom": "开始日期",
        "stats.rangeTo": "结束日期",
        "stats.compare": "较上周期 {change}",
        "stats.compareNew": "新增",
        "stats.refresh": "刷新",
        "stats.updatedAt": "更新于 {time}",
        "stats.timeZone": "时区：{zone}",
        "stats.loading": "正在统计…",
        "stats.loadFailed": "统计加载失败：{message}",
        "stats.unknownError": "未知错误",
        "stats.retry": "重试",
        "stats.empty": "还没有可统计的搜索记录。",
        "stats.emptyHint": "可以在任意会话的视图切换里打开「快速搜索」直接查一次，或先发起需要联网的提问。",
        "stats.viewLogs": "查看日志",
        "stats.coverage": "仅统计当前保留的日志，最早可回溯到 {day}。",
        "stats.coverageUnknown": "统计范围受日志轮转与保留策略影响。",
        "stats.metricCalls": "搜索次数",
        "stats.metricQueries": "关键词总数",
        "stats.metricSessions": "涉及会话",
        "stats.metricFailed": "失败次数",
        "stats.drillFailed": "查看失败调用日志",
        "stats.viewGroup": "统计视图",
        "stats.dailyTable": "按天明细",
        "stats.toggleTable": "展开按天明细",
        "stats.collapseTable": "收起按天明细",
        "stats.day": "日期",
        "stats.calls": "搜索次数",
        "stats.queries": "关键词数",
        "stats.sessions": "会话数",
        "stats.failed": "失败数",
        "stats.chartSummary": "共 {total} 次搜索，最高 {peak} 次（{day}）",
        "stats.keywordsTitle": "关键词分布",
        "stats.cloudTitle": "词云",
        "stats.cloudHint": "按分词结果生成，字号表示出现次数；点击词汇可在「关键词分布」中过滤",
        "stats.cloudLabel": "关键词词云（按分词）",
        "stats.cloudWord": "「{text}」出现 {count} 次，点击过滤",
        "stats.modeGroup": "关键词口径",
        "stats.modeQuery": "整句",
        "stats.modeTerm": "分词",
        "stats.topGroup": "显示数量",
        "stats.topOption": "前 {count} 个",
        "stats.filterLabel": "过滤关键词列表",
        "stats.filterPlaceholder": "过滤关键词…",
        "stats.filterClear": "清除过滤",
        "stats.filterBy": "按「{text}」过滤",
        "stats.distinct": "共 {count} 个不同关键词",
        "stats.overflow": "另有 {count} 次出现因超出统计上限未纳入",
        "stats.queriesTotal": "关键词共出现 {count} 次",
        "stats.termsTotal": "分词共出现 {count} 次",
        "stats.noKeywords": "这段时间还没有关键词记录。",
        "stats.noMatches": "没有匹配的关键词。",
        "stats.count": "{count} 次",
        "stats.percent": "{percent}%",
        "stats.termHint": "英文按空白与标点切分，中文使用 Intl.Segmenter 按词切分。",
        "stats.loaded": "已更新 {count} 天的统计。",
        "stats.tabFetch": "抓取",
        "stats.tabQuality": "质量",
        "stats.tabHosts": "来源",
        "stats.tabLogs": "日志",
        "stats.hostsTitle": "来源洞察",
        "stats.hostsHint": "按域名汇总返回来源、引用与抓取健康度；点击域名查看对应日志（关键词过滤不影响此页）。",
        "stats.hostSearchLabel": "筛选来源域名",
        "stats.hostSearchPlaceholder": "按域名筛选",
        "stats.hostFilterGroup": "来源筛选",
        "stats.hostFilterAll": "全部",
        "stats.hostFilterFailed": "只看抓取失败",
        "stats.hostFilterLowCitation": "只看低引用率",
        "stats.hostFilterLowCitationHint": "引用率低于 50% 的来源",
        "stats.hostFilterEmpty": "没有匹配的来源域名",
        "stats.host": "域名",
        "stats.hostAppearances": "返回次数",
        "stats.hostCitation": "引用率",
        "stats.hostFetch": "抓取成功率",
        "stats.hostFetchAvg": "平均耗时",
        "stats.hostLastSeen": "最近出现",
        "stats.hostSort": "排序",
        "stats.hostSortAppearances": "返回次数",
        "stats.hostSortCitation": "引用率",
        "stats.hostSortFailed": "抓取失败",
        "stats.hostSortAvg": "平均耗时",
        "stats.hostSortLastSeen": "最近出现",
        "stats.hostNoData": "这个时间窗口内还没有来源记录。",
        "stats.hostAppearancesTitle": "{count} 次返回 · {urls} 个去重 URL",
        "stats.hostCitationTitle": "{cited}/{returned} 个去重 URL 被引用",
        "stats.hostFetchTitle": "抓取 {calls} 次，失败 {failed} 次",
        "stats.writerWarning": "审计日志写入失败，已丢失 {count} 条记录（详见宿主日志）",
        "stats.qualityTitle": "质量漏斗",
        "stats.metricAvgSources": "平均来源数",
        "stats.metricFetchCoverage": "抓取覆盖率",
        "stats.metricFetchSuccess": "抓取成功率",
        "stats.metricP50": "P50 耗时",
        "stats.metricP95": "P95 耗时",
        "stats.funnelLabel": "质量链路",
        "stats.funnelSearches": "搜索",
        "stats.funnelSources": "返回来源",
        "stats.funnelCited": "引用",
        "stats.funnelFetches": "抓取",
        "stats.funnelSucceeded": "成功",
        "stats.metricCitationRate": "窗口去重引用率",
        "stats.metricSessionCitationRate": "会话引用率",
        "stats.metricCitedSources": "引用来源",
        "stats.citationHint": "窗口去重 {windowCited}/{windowReturned}，会话累计 {cited}/{returned}；{sessions} 个会话、{turns} 轮有摘要。",
        "stats.sourceHostsTitle": "来源域名",
        "stats.durationTitle": "调用耗时",
        "stats.duplicateQueriesTitle": "重复关键词",
        "stats.duplicateFetchesTitle": "重复抓取",
        "stats.duplicateRedundant": "可减少 {count} 次",
        "stats.duplicateNoQueries": "没有重复关键词",
        "stats.duplicateNoFetches": "没有重复抓取",
        "stats.durationHint": "耗时优先取 executeMs，旧记录回退 durationMs；慢调用阈值为 {ms} ms。",
        "stats.durationHintToggle": "调用耗时口径说明",
        "stats.noSourceHosts": "还没有来源域名数据。",
        "stats.showAll": "查看全部 {count} 条",
        "stats.drawerHosts": "来源域名（全部）",
        "stats.drawerDurations": "调用耗时（全部）",
        "stats.close": "关闭",
        "stats.ms": "{ms} ms",
        "stats.drillDay": "查看 {day} 的日志",
        "stats.drillKeyword": "在日志中查看「{text}」",
        "stats.drillFetchFailed": "查看失败的抓取日志",
        "stats.fetchDesc": "只统计 web_fetch；与上方搜索指标分开计算。",
        "stats.fetchDescToggle": "抓取统计口径说明",
        "stats.metricFetchCalls": "抓取次数",
        "stats.metricFetchFailed": "抓取失败",
        "stats.metricFetchFailedValue": "{count}（{percent}）",
        "stats.metricFetchHosts": "涉及域名",
        "stats.fetchStatusTitle": "HTTP 状态分布",
        "stats.fetchHostsTitle": "Top 来源域名",
        "stats.fetchErrorsTitle": "错误码排行",
        "stats.fetchErrorsEmpty": "没有失败的抓取记录",
        "stats.fetchNoData": "这段时间还没有抓取记录。",
        "stats.fetchStatusError": "网络错误",
        "stats.fetchStatusUnknown": "未知状态",
        "stats.fetchTruncated": "其中 {count} 次内容被截断。",
      },
      en: {
        "panel.title": "Search sources",
        "panel.guideDesc": "Review this session's searches, fetched pages, and citations",
        "panel.turnMode": "This turn",
        "panel.sessionMode": "Session",
        "panel.summary":
          "Session: {cited} cited sources ({occurrences} citations) · {returned} returned · {searches} searches",
        "panel.turnSummary":
          "This answer cites {cited} sources, {local} from this turn's searches; {returned} sources were returned this turn.",
        "panel.turnLabel": "Turn {turn}",
        "panel.searches": "{count} searches",
        "panel.fetches": "{count} pages",
        "panel.fetchesFilteredOut": "{count} fetched pages hidden by the filter.",
        "panel.fetchGroupCount": "{count} items",
        "panel.fetchFailed": "failed",
        "panel.fetchFailedCount": "{count} failed",
        "panel.fetchFailedSummary": "{count} fetch failures",
        "panel.fetchTime": "{ms} ms",
        "panel.noData": "No web activity yet. Ask something that needs the web, then come back.",
        "panel.unavailable": "Search statistics are unavailable or not ready.",
        "panel.noTurn": "This turn has no web records.",
        "panel.cited": "cited",
        "panel.notCited": "not cited",
        "panel.fetched": "may have read",
        "panel.fetchedSummary": "{count} pages fetched",
        "panel.fetchesTitle": "Pages fetched directly",
        "panel.httpSuccess": "Request succeeded ({code})",
        "panel.httpFailure": "Request failed ({code})",
        "panel.moreSources": "{count} more sources not shown.",
        "panel.moreQueries": "Show {count} more keywords",
        "panel.collapseQueries": "Show less",
        "panel.loadMore": "Show more ({count} turns left)",
        "panel.filterAll": "All",
        "panel.filterCited": "Cited",
        "panel.filterUncited": "Uncited",
        "panel.filterFetched": "Fetched",
        "panel.filterFailed": "Fetch failed",
        "panel.filterNoFailed": "This session has no failed fetches",
        "panel.scopeGroup": "Statistics scope",
        "panel.filterGroup": "Source filter",
        "panel.filterChanged": "Filter: {filter}",
        "panel.modeChanged": "Switched to {mode}",
        "panel.groupedOn": "Grouped by domain",
        "panel.groupedOff": "Domain grouping off",
        "panel.loadedMore": "Showing {count} turns",
        "panel.groupByDomain": "By domain",
        "panel.searchSources": "Search sources",
        "panel.searchPlaceholder": "Filter by keyword, domain, or URL",
        "panel.searchClear": "Clear filter",
        "panel.searchResults": "{count} matches",
        "panel.matchSummary": "{turns} turns · {sources} sources · {fetches} fetched pages",
        "panel.noMatches": "No matching sources",
        "panel.groupCount": "{count} · {cited} cited",
        "panel.filteredOut": "{count} sources hidden by the filter.",
        "panel.openHint": "View search sources",
        "panel.live": "Live",
        "panel.liveTurn": "Turn {turn}",
        "panel.liveQuery": "“{query}”",
        "panel.liveQueryMore": "“{query}” +{count}",
        "panel.liveSearches": "{count} searches",
        "panel.liveReturned": "{count} returned",
        "panel.liveCited": "{count} cited",
        "panel.liveFetched": "{count} fetched",
        "panel.liveFetchFailed": "{count} fetch failed",
        "panel.liveHint": "Search and fetch results update live; citations settle when the turn ends.",
        "panel.latest": "Latest",
        "panel.filterNoFetched": "No fetched pages in this session yet",
        "panel.citedOnly": "Cites {count} pages from earlier searches",
        "panel.noActivity": "No network activity this turn",
        "panel.collapseTurn": "Collapse turn",
        "panel.expandTurn": "Expand turn",
        "panel.allTurns": "All turns",
        "panel.allTurnsHint": "Show turns without network activity",
        "panel.noNetworkRecord": "No network activity",
        "panel.followLatest": "Follow latest",
        "panel.followHint": "Jump to the newest turn when new data arrives",
        "panel.followOn": "Following the latest turn ({turn})",
        "panel.followOff": "Stopped following the latest turn",
        "panel.turnNavLabel": "Turn navigation",
        "panel.prevTurn": "Previous turn",
        "panel.nextTurn": "Next turn",
        "panel.latestTurn": "Latest",
        "panel.turnSelected": "Showing turn {turn}",
        "aside.title": "Search insights",
        "aside.open": "View",
        "aside.openHint": "Open search sources in the right sidebar",
        "aside.colSearches": "Search",
        "aside.colSources": "Sources",
        "aside.colCited": "Cited",
        "aside.colFetched": "Fetched",
        "aside.rowTurn": "Turn",
        "aside.rowSession": "Session",
        "aside.tableLabel": "Search totals for this turn and the session",
        "aside.fetchedWithFailures": "{count} fetched, {failed} failed",
        "aside.rowChildren": "Children",
        "aside.relatedToggle": "Related sessions {count}",
        "aside.relatedCounts": "{searches} searches · {sources} sources · {cited} cited",
        "aside.running": "Running",
        "rowBadge.title": "Unread session: latest web turn cited {count} pages ({sources} sources)",
        "rowHover.summary": "Latest web turn: {cited} cited · {sources} sources",
        "activity.title": "Web search",
        "activity.running": "Searching",
        "activity.searches": "{count} searches",
        "activity.returned": "{count} sources",
        "activity.cited": "{count} cited",
        "activity.fetched": "{count} fetched",
        "entry.cited": "This turn cites {count} pages",
        "entry.returned": "Searches returned {count} pages",
        "entry.session": "Session: {count} pages",
        "entry.fetched": "Fetched {count} pages this turn",
        "entry.fetchFailed": "{count} fetches failed",
        "entry.tooltipFetched": "Pages fetched this turn",
        "entry.open": "View",
        "entry.tooltip": "{local} from this turn's searches",
        "copy.sources": "Copy sources",
        "copy.results": "Copy results",
        "copy.copied": "Copied",
        "copy.failed": "Copy failed",
        "copy.sourcesHint": "Copy as a Markdown link list",
        "copy.resultsHint": "Copy all results as a Markdown link list",
        "config.title": "Plugin settings",
        "config.sectionLabel": "Search insights",
        "config.enabled": "Enable plugin",
        "config.enabledHint": "When off, no audit records are written; the log and stats routes stop serving and turn-tail entries disappear.",
        "config.directory": "Log directory",
        "config.directoryHint":
          "Supports ~; a relative path resolves against the Host process cwd. Enter a directory, not a file: the plugin always writes web-search.jsonl there, and rotations become web-search.jsonl.<timestamp>.",
        "config.directoryInvalid": "Enter a non-empty path.",
        "config.recordErrors": "Record failed calls",
        "config.recordErrorsHint": "Write a record when a search or fetch fails, including the host's error code when it supplies one.",
        "config.quickSearchView": "Quick search view",
        "config.quickSearchViewHint": "Show the Quick search view in the conversation view switcher; turning it off also disables its route.",
        "config.statsPanel": "Search statistics panel",
        "config.statsPanelHint": "Show Search statistics in the left navigation, the main panel, and the right sidebar, with counts, keyword, cloud, fetch, quality, sources, and log tabs.",
        "config.fetchEntry": "Fetch-only entry",
        "config.fetchEntryHint": "When off, turns that only fetched pages show no turn-tail entry.",
        "config.maxSizeMb": "Max log size (MB)",
        "config.maxSizeMbHint": "Rotate the active log once it exceeds this size; 0 disables rotation.",
        "config.maxFiles": "Rotated files to keep",
        "config.maxFilesHint": "How many rotated files to keep; 0 keeps all of them.",
        "config.retentionDays": "Retention (days)",
        "config.retentionDaysHint": "Delete rotated files older than this many days; 0 disables age cleanup.",
        "config.numberInvalid": "Enter a non-negative integer.",
        "config.megabyteInvalid": "Enter a non-negative number; decimals are allowed.",
        "config.save": "Save",
        "config.saving": "Saving…",
        "config.saveFailed": "The deployment did not accept these values; they were left for you to correct.",
        "config.readOnly": "This deployment stores settings read-only.",
        "config.unavailable": "This plugin is not loaded or its settings are not ready yet.",
        "config.reset": "Reset to default",
        "config.resetAll": "Reset all",
        "config.resetAllHint": "Restore every setting to its default and save immediately.",
        "config.resetAllConfirm": "Confirm reset",
        "config.cancel": "Cancel",
        "config.saved": "Saved",
        "config.overridden": "Overridden",
        "log.title": "Audit log",
        "log.desc": "Browse web_search and web_fetch audit records, filterable by keyword, tool, outcome, date, and source host.",
        "log.open": "Show log",
        "log.close": "Hide log",
        "log.search": "Search",
        "log.reset": "Reset",
        "log.loadMore": "Load more ({count} left)",
        "log.empty": "No log records yet.",
        "log.emptyHint": "Ask a question that needs the web and its search and fetch records will appear here; “Quick search” in a conversation view is also available (not logged).",
        "log.loading": "Loading…",
        "log.loadFailed": "Failed to load log: {message}",
        "log.retry": "Retry",
        "log.searchPlaceholder": "Filter by keyword, URL, or domain",
        "log.searchLabel": "Filter log",
        "log.filterTool": "Filter by tool",
        "log.filterStatus": "Filter by outcome",
        "log.filterFrom": "From date",
        "log.filterFromShort": "Start",
        "log.filterTo": "To date",
        "log.filterToShort": "End",
        "log.filterHost": "Source domain",
        "log.filterHostPlaceholder": "Domain",
        "log.filterSession": "Session ID",
        "log.filterSessionPlaceholder": "Session ID",
        "log.filterTurn": "Turn",
        "log.filterTurnPlaceholder": "Turn",
        "log.filterAllTools": "All tools",
        "log.filterAllStatuses": "All outcomes",
        "log.noMatches": "No matching records.",
        "log.noMatchesHint": "Try clearing filters or widening the date range.",
        "log.toolSearch": "Search",
        "log.toolFetch": "Fetch",
        "log.ok": "OK",
        "log.failed": "Failed",
        "log.queries": "Queries",
        "log.sources": "Sources",
        "log.duration": "{ms} ms",
        "log.executeTime": "Execute {ms} ms",
        "log.queueTime": "Queue {ms} ms",
        "log.turn": "Turn {turn}",
        "log.finalUrl": "Final URL",
        "log.requestUrl": "Request URL",
        "log.outcome": "Outcome",
        "log.executionLabel": "Execution time",
        "log.durationLabel": "Total time",
        "log.queueLabel": "Queue time",
        "log.turnLabel": "Turn",
        "log.errorDetails": "Error details",
        "log.moreSources": "Show {count} more sources",
        "log.sourceCount": "{count} sources",
        "log.openTurn": "Open turn",
        "log.openSession": "Open session",
        "log.today": "Today",
        "log.yesterday": "Yesterday",
        "log.listLabel": "Log records",
        "view.quickSearch": "Quick search",
        "quick.title": "Quick search",
        "quick.desc": "Run one keyword through DSH's search provider directly; this does not enter the conversation log or statistics.",
        "quick.scopeNote": "Quick searches are not written to the conversation log or included in statistics.",
        "quick.resultQuery": "Current results are for “{query}”.",
        "quick.searchingQuery": "Searching for “{query}”…",
        "quick.searchError": "Search for “{query}” failed: {message}",
        "quick.placeholder": "Enter one keyword…",
        "quick.inputLabel": "Search keyword",
        "quick.queryRequired": "Enter a search keyword first.",
        "quick.confirmClear": "Confirm clear",
        "quick.historyCleared": "Search history cleared.",
        "quick.historyRemoved": "Removed “{query}” from history.",
        "quick.search": "Search",
        "quick.searching": "Searching…",
        "quick.cancel": "Cancel",
        "quick.limit": "Results",
        "quick.limitOption": "{count} results",
        "quick.help": "About quick search",
        "quick.history": "Recent searches",
        "quick.clearHistory": "Clear history",
        "quick.removeHistory": "Remove “{query}” from history",
        "quick.toComposer": "Use in composer",
        "quick.toComposerHint": "Append the current keyword to the message composer",
        "quick.composerAdded": "Added “{query}” to the composer.",
        "quick.composerBlocked": "The composer is busy submitting; try again in a moment.",
        "quick.composerUnavailable": "This session's composer is unavailable.",
        "quick.empty": "Type a keyword, then press Enter or click Search.",
        "quick.noResults": "No results.",
        "quick.truncated": "Showing the first {count} results.",
        "quick.resultsAnnounce": "Showing {count} results.",
        "quick.errorAnnounce": "Search failed: {message}",
        "quick.historyEmpty": "No manual searches yet.",
        "quick.expandSnippet": "Show full summary",
        "quick.collapseSnippet": "Show less",
        "stats.title": "Search statistics",
        "stats.resetPrefs": "Reset filters",
        "stats.resetPrefsHint": "Clear saved filters and view preferences",
        "stats.exportJson": "Export JSON",
        "stats.exportJsonHint": "Download the current window snapshot as JSON",
        "stats.exportCsv": "Export CSV",
        "stats.exportCsvHint": "Download daily statistics as CSV with window totals",
        "stats.openConfig": "Plugin settings",
        "stats.guideDesc": "Daily search counts and keyword distribution",
        "stats.rangeGroup": "Range",
        "stats.range": "Last {count} days",
        "stats.rangeCustom": "Custom",
        "stats.rangeFrom": "Start date",
        "stats.rangeTo": "End date",
        "stats.compare": "vs previous {change}",
        "stats.compareNew": "new",
        "stats.refresh": "Refresh",
        "stats.updatedAt": "Updated {time}",
        "stats.timeZone": "Time zone: {zone}",
        "stats.loading": "Aggregating…",
        "stats.loadFailed": "Could not load statistics: {message}",
        "stats.unknownError": "unknown error",
        "stats.retry": "Retry",
        "stats.empty": "No search records to aggregate yet.",
        "stats.emptyHint": "Open “Quick search” from a conversation's view switcher to run one, or ask a question that needs the web.",
        "stats.viewLogs": "View logs",
        "stats.coverage": "Only retained logs are counted; the earliest day is {day}.",
        "stats.coverageUnknown": "Coverage depends on log rotation and retention.",
        "stats.metricCalls": "Searches",
        "stats.metricQueries": "Keywords",
        "stats.metricSessions": "Sessions",
        "stats.metricFailed": "Failures",
        "stats.drillFailed": "View failed calls in the log",
        "stats.viewGroup": "Statistics view",
        "stats.dailyTable": "Daily details",
        "stats.toggleTable": "Show daily details",
        "stats.collapseTable": "Hide daily details",
        "stats.day": "Date",
        "stats.calls": "Searches",
        "stats.queries": "Keywords",
        "stats.sessions": "Sessions",
        "stats.failed": "Failures",
        "stats.chartSummary": "{total} searches total; peak {peak} on {day}",
        "stats.keywordsTitle": "Keyword distribution",
        "stats.cloudTitle": "Word cloud",
        "stats.cloudHint": "Built from tokenised terms; size reflects frequency. Click a word to filter the ranked list.",
        "stats.cloudLabel": "Keyword word cloud (tokenised)",
        "stats.cloudWord": "\"{text}\" appears {count} times; click to filter",
        "stats.modeGroup": "Keyword mode",
        "stats.modeQuery": "Whole query",
        "stats.modeTerm": "Terms",
        "stats.topGroup": "Show",
        "stats.topOption": "Top {count}",
        "stats.filterLabel": "Filter keywords",
        "stats.filterPlaceholder": "Filter keywords…",
        "stats.filterClear": "Clear filter",
        "stats.filterBy": "Filter by \"{text}\"",
        "stats.distinct": "{count} distinct keywords",
        "stats.overflow": "{count} occurrences exceeded the statistics cap",
        "stats.queriesTotal": "{count} keyword occurrences",
        "stats.termsTotal": "{count} term occurrences",
        "stats.noKeywords": "No keywords in this range yet.",
        "stats.noMatches": "No matching keywords.",
        "stats.count": "{count}×",
        "stats.percent": "{percent}%",
        "stats.termHint": "Latin text splits on whitespace and punctuation; Chinese is segmented into words with Intl.Segmenter.",
        "stats.loaded": "Updated statistics for {count} days.",
        "stats.tabFetch": "Fetches",
        "stats.tabQuality": "Quality",
        "stats.tabHosts": "Sources",
        "stats.tabLogs": "Logs",
        "stats.hostsTitle": "Source insights",
        "stats.hostsHint": "Aggregated by domain across returned sources, citations and fetch health; click a domain to open its logs (keyword filter does not apply here).",
        "stats.hostSearchLabel": "Filter source domains",
        "stats.hostSearchPlaceholder": "Filter by domain",
        "stats.hostFilterGroup": "Source filter",
        "stats.hostFilterAll": "All",
        "stats.hostFilterFailed": "Fetch failures only",
        "stats.hostFilterLowCitation": "Low citation only",
        "stats.hostFilterLowCitationHint": "Sources cited in fewer than 50% of returns",
        "stats.hostFilterEmpty": "No matching source domains",
        "stats.host": "Domain",
        "stats.hostAppearances": "Returns",
        "stats.hostCitation": "Citation rate",
        "stats.hostFetch": "Fetch success",
        "stats.hostFetchAvg": "Avg fetch",
        "stats.hostLastSeen": "Last seen",
        "stats.hostSort": "Sort",
        "stats.hostSortAppearances": "Returns",
        "stats.hostSortCitation": "Citation rate",
        "stats.hostSortFailed": "Fetch failures",
        "stats.hostSortAvg": "Avg fetch",
        "stats.hostSortLastSeen": "Last seen",
        "stats.hostNoData": "No source records in this window.",
        "stats.hostAppearancesTitle": "{count} returns · {urls} distinct URLs",
        "stats.hostCitationTitle": "{cited}/{returned} distinct URLs cited",
        "stats.hostFetchTitle": "{calls} fetches · {failed} failed",
        "stats.writerWarning": "The audit log dropped {count} records (see the host log)",
        "stats.qualityTitle": "Quality funnel",
        "stats.metricAvgSources": "Avg sources",
        "stats.metricFetchCoverage": "Fetch coverage",
        "stats.metricFetchSuccess": "Fetch success",
        "stats.metricP50": "P50 latency",
        "stats.metricP95": "P95 latency",
        "stats.funnelLabel": "Quality funnel",
        "stats.funnelSearches": "Searches",
        "stats.funnelSources": "Returned",
        "stats.funnelCited": "Cited",
        "stats.funnelFetches": "Fetches",
        "stats.funnelSucceeded": "Succeeded",
        "stats.metricCitationRate": "Window dedup citation rate",
        "stats.metricSessionCitationRate": "Session citation rate",
        "stats.metricCitedSources": "Cited sources",
        "stats.citationHint": "Window dedup {windowCited}/{windowReturned}; session lifetime {cited}/{returned}; {sessions} sessions and {turns} turn summaries.",
        "stats.sourceHostsTitle": "Source hosts",
        "stats.durationTitle": "Call latency",
        "stats.duplicateQueriesTitle": "Repeated queries",
        "stats.duplicateFetchesTitle": "Repeated fetches",
        "stats.duplicateRedundant": "{count} avoidable repeats",
        "stats.duplicateNoQueries": "No repeated queries",
        "stats.duplicateNoFetches": "No repeated fetches",
        "stats.durationHint": "Latency prefers executeMs and falls back to durationMs; slow calls use a {ms} ms threshold.",
        "stats.durationHintToggle": "Call latency scope",
        "stats.noSourceHosts": "No source-host data yet.",
        "stats.showAll": "View all {count}",
        "stats.drawerHosts": "Source hosts (all)",
        "stats.drawerDurations": "Call latency (all)",
        "stats.close": "Close",
        "stats.ms": "{ms} ms",
        "stats.drillDay": "View logs for {day}",
        "stats.drillKeyword": "View log records for \"{text}\"",
        "stats.drillFetchFailed": "View failed fetches in the log",
        "stats.fetchDesc": "Counts only web_fetch and stays separate from the search metrics above.",
        "stats.fetchDescToggle": "Fetch statistics scope",
        "stats.metricFetchCalls": "Fetches",
        "stats.metricFetchFailed": "Failed fetches",
        "stats.metricFetchFailedValue": "{count} ({percent})",
        "stats.metricFetchHosts": "Domains",
        "stats.fetchStatusTitle": "HTTP status distribution",
        "stats.fetchHostsTitle": "Top source domains",
        "stats.fetchErrorsTitle": "Error code ranking",
        "stats.fetchErrorsEmpty": "No failed fetches",
        "stats.fetchNoData": "No fetch records in this range yet.",
        "stats.fetchStatusError": "Network error",
        "stats.fetchStatusUnknown": "Unknown status",
        "stats.fetchTruncated": "{count} fetches were truncated.",
      },
    }

    const CSS = `
.wsl-entry{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);background:var(--dsw-alias-bg-layer-2,transparent);color:var(--dsw-alias-label-primary,inherit);border-radius:8px;padding:5px 8px 5px 10px;font:inherit;font-size:12px;line-height:1.5;cursor:pointer;text-align:left}
.wsl-entry:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-entry-icons{display:inline-flex;align-items:center;flex:none;padding-left:2px}
.wsl-entry-text{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wsl-icon{width:18px;height:18px;border-radius:50%;object-fit:cover;background:var(--dsw-alias-bg-layer-2,#f2f2f2);border:1px solid var(--dsw-alias-border-l1,#eee);display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:600;color:var(--dsw-alias-label-secondary,#666);flex:none;overflow:hidden}
.wsl-entry-icons .wsl-icon{box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-2,#fff)}
.wsl-entry-icons .wsl-icon+.wsl-icon{margin-left:-4px}
.wsl-entry-action{flex:none;display:inline-flex;align-items:center;gap:3px;margin-left:4px;border:1px solid var(--dsw-static-deepseek-450,#5686fe);background:transparent;color:var(--dsw-alias-label-primary,inherit);border-radius:999px;padding:2px 9px;font-size:11px;line-height:1.6;font-weight:600;transition:background-color .15s ease,color .15s ease}
.wsl-entry-action::after{content:"›";content:"›" / "";font-size:14px;line-height:1}
.wsl-entry:hover .wsl-entry-action{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));border-color:var(--dsw-static-deepseek-500,#4176e6);color:var(--dsw-alias-label-primary,inherit)}
.wsl-entry-wrap{display:flex;align-items:center;gap:6px;min-width:0}
.wsl-entry-wrap>.wsl-entry{flex:1;width:auto;min-width:0}
.wsl-copy{flex:none;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.5;padding:2px 9px;cursor:pointer;white-space:nowrap}
.wsl-copy:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-copy:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-copy.wsl-copy-icon-button{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;min-width:24px;padding:0;border:0;border-radius:6px;color:var(--dsw-alias-label-tertiary,#8a929e)}
.wsl-copy.wsl-copy-icon-button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-copy-icon{width:14px;height:14px;flex:none}
.wsl-panel{container-type:inline-size;display:flex;flex-direction:column;gap:10px;padding:12px;height:100%;min-height:0;overflow:hidden;font-size:13px;color:var(--dsw-alias-label-primary,inherit)}
.wsl-chrome{display:flex;flex-direction:column;gap:10px;flex:none;min-width:0}
.wsl-body{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-label-tertiary,#6b6b6b) transparent;scrollbar-gutter:stable}
.wsl-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.wsl-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.wsl-stats{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary,#666);line-height:1.5;font-size:11px}
.wsl-head .wsl-stats{justify-content:flex-end;flex:1;min-width:0}
.wsl-stat{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.wsl-stat-visual{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.wsl-stat-icon{width:13px;height:13px;flex:none;opacity:.85}
.wsl-stat-count{font-variant-numeric:tabular-nums}
.wsl-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;min-width:0;border-bottom:1px solid var(--dsw-alias-border-l1,#eee);padding-bottom:8px}
.wsl-live{display:flex;flex-direction:column;gap:4px;flex:none;min-width:0;border:.5px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:10px;background:var(--dsw-alias-bg-layer-2,transparent);padding:5px 8px}
.wsl-live-head{display:flex;align-items:center;gap:6px;min-width:0}
.wsl-live-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#1f9d55);flex:none}
@media (prefers-reduced-motion:no-preference){.wsl-live-dot{animation:wsl-live-pulse 2s ease-in-out infinite}}
@keyframes wsl-live-pulse{0%,100%{opacity:.5}50%{opacity:1}}
.wsl-live-label{flex:none;color:var(--dsw-alias-state-success-primary,#1f9d55);font-size:11px;font-weight:600;line-height:1.5}
.wsl-live-turn{flex:none;color:var(--dsw-alias-label-secondary,#666);font-size:11px;line-height:1.5}
.wsl-live-query{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:11px;line-height:1.5}
.wsl-live-follow{flex:none;margin-left:auto;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);background:transparent;color:var(--dsw-alias-label-secondary,#666);border-radius:999px;padding:1px 8px;font:inherit;font-size:11px;line-height:1.6;cursor:pointer;white-space:nowrap}
.wsl-live-follow:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-live-follow[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4a7dff);color:var(--dsw-alias-state-business-primary,#4a7dff)}
.wsl-turn-nav{display:flex;align-items:center;gap:4px;flex:none}
.wsl-turn-nav-btn{border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.5;padding:1px 8px;cursor:pointer;white-space:nowrap}
.wsl-turn-nav-btn:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-turn-nav-btn:disabled{opacity:.4;cursor:default}
.wsl-turn-nav-btn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-live-metrics{display:flex;align-items:center;gap:6px;flex:none;margin-left:auto;color:var(--dsw-alias-label-secondary,#666);font-size:11px;line-height:1.5}
.wsl-live-query{flex:1 1 auto}
.wsi-aside{display:flex;flex-direction:column;gap:3px;min-width:0;box-sizing:border-box;padding-inline-end:8px;color:var(--dsw-alias-label-secondary,#666);font-size:11px;line-height:1.55}
.wsi-aside-head{display:flex;align-items:center;gap:5px;min-width:0;min-height:17px;line-height:17px;margin-top:2px;margin-bottom:-2px}
.wsi-aside-dot{width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#1f9d55);flex:none}
.wsi-aside-live{flex:none;line-height:17px;color:var(--dsw-alias-state-success-primary,#1f9d55);font-weight:600}
.wsi-aside-turn{flex:none;line-height:17px}
.wsi-aside-query{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a929e)}
.wsi-aside-open{flex:none;display:inline-flex;align-items:center;height:17px;margin-left:auto;border:0;background:transparent;color:var(--dsw-alias-brand-primary,#4a7dff);font:inherit;font-size:11px;line-height:17px;padding:0;cursor:pointer}
.wsi-aside-open::after{content:" ›"}
.wsi-aside-open:hover{text-decoration:underline}
.wsi-aside-open:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.wsi-aside-table{display:flex;flex-direction:column;gap:1px;min-width:0;margin-top:2px;font-size:11px;line-height:1.5;font-variant-numeric:tabular-nums}
.wsi-aside-trow{display:grid;grid-template-columns:minmax(2.4em,auto) repeat(4,minmax(0,1fr));align-items:center;column-gap:6px;min-width:0}
.wsi-aside-th{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a929e);font-weight:400;text-align:right}
.wsi-aside-th:first-child{text-align:left}
.wsi-aside-rowlabel{white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a929e)}
.wsi-aside-cell{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--dsw-alias-label-secondary,#666)}
.wsi-aside-trow-current .wsi-aside-cell{color:var(--dsw-alias-label-primary,inherit);font-weight:600}
.wsi-aside-table .wsi-aside-cell-warn{color:var(--dsw-alias-state-error-primary,#d64545)}
.wsi-row-badge{display:inline-flex;align-items:center;gap:2px;color:var(--dsw-alias-state-business-primary,#4a7dff);font-size:10px;line-height:1;font-variant-numeric:tabular-nums}
.wsi-row-badge .wsl-stat-icon{width:12px;height:12px;opacity:.9}
.wsi-row-badge-count{font-weight:600}
.wsi-hover-row{color:var(--dsw-alias-label-secondary,#666);font-size:11px;line-height:1.5}
.wsi-aside-related{display:flex;flex-direction:column;gap:4px;min-width:0;margin-top:2px}
.wsi-aside .wsi-aside-related-toggle{display:flex;align-items:center;gap:4px;width:100%;min-width:0;appearance:none;-webkit-appearance:none;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.5;padding:0;margin:0;cursor:pointer;text-align:left}
.wsi-aside .wsi-aside-related-toggle:hover{color:var(--dsw-alias-label-primary,inherit)}
.wsi-aside-related-chevron{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8a929e)}
.wsi-aside-related-list{display:flex;flex-direction:column;gap:2px;list-style:none;margin:0;padding:0}
.wsi-aside .wsi-aside-related-item{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:6px;width:100%;min-width:0;appearance:none;-webkit-appearance:none;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.5;padding:1px 0;margin:0;cursor:pointer;text-align:left}
.wsi-aside .wsi-aside-related-item:hover{color:var(--dsw-alias-label-primary,inherit)}
.wsi-aside-related-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wsi-aside-related-counts{white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a929e);font-variant-numeric:tabular-nums}
.wsi-aside-related-running{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#1f9d55);flex:none}
.wsi-aside-related-toggle:focus-visible,.wsi-aside-related-item:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-search{display:flex;align-items:center;gap:4px;flex:1 1 180px;min-width:0;min-height:30px;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);padding:0 10px}
.wsl-search:focus-within{border-color:var(--dsw-alias-state-business-primary,#4a7dff);background:var(--dsw-alias-bg-layer-1,#fff)}
.wsl-search-input{flex:1;min-width:0;border:0;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12px;line-height:1.5;padding:0;outline:none}
.wsl-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#999)}
.wsl-search-clear{border:0;background:0 0;color:var(--dsw-alias-label-tertiary,#999);cursor:pointer;font:inherit;font-size:13px;line-height:1;padding:0;flex:none;min-width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center}
.wsl-search-clear:hover{color:var(--dsw-alias-label-primary,#111);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-search-clear:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-seg{display:inline-flex;flex:none;flex-wrap:nowrap;gap:2px;align-items:center;padding:0;border-radius:14px;background:transparent}
.wsl-group{display:flex;flex-direction:column;gap:4px;list-style:none}
.wsl-group-head{display:flex;align-items:center;gap:6px;margin:0;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary,#666)}
.wsl-group-head .wsl-muted{margin-left:auto;font-weight:400}
.wsl-group-sources{display:flex;flex-direction:column;gap:5px;list-style:none;margin:0;padding-left:2px}
.wsl-seg button{box-sizing:border-box;height:26px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8a929e);border-radius:14px;padding:0 8px;font:inherit;font-size:12px;line-height:20px;cursor:pointer;white-space:nowrap;transition:color .12s ease,background-color .12s ease}
.wsl-seg button:hover{color:var(--dsw-alias-label-primary,#111);background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.14))}
.wsl-seg button:disabled{opacity:.4;cursor:default;background:transparent;color:var(--dsw-alias-label-tertiary,#8a929e)}
.wsl-seg button[aria-checked="true"]{color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));box-shadow:none}
.wsl-icon-toggle{display:inline-flex;align-items:center;justify-content:center;flex:none;margin-left:auto;align-self:stretch;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#666);border-radius:8px;padding:4px 5px;cursor:pointer;transition:color .12s ease,background-color .12s ease,border-color .12s ease}
.wsl-icon-toggle:hover{color:var(--dsw-alias-label-primary,#111);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-icon-toggle[aria-pressed="true"]{color:var(--dsw-alias-brand-primary,#4a7dff);background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.14))}
.wsl-icon-toggle .wsl-stat-icon{width:14px;height:14px}
@container (max-width:380px){.wsl-head .wsl-stats{gap:6px;font-size:10px}.wsl-head .wsl-stat,.wsl-head .wsl-stat-visual{gap:2px}.wsl-head .wsl-stat-icon{width:12px;height:12px}}
@container (min-width:304px){.wsl-seg button{padding:3px 6px}}
@container (min-width:316px){.wsl-seg button{padding:3px 7px}}
@container (min-width:328px){.wsl-seg button{padding:3px 8px}}
@container (min-width:352px){.wsl-seg button{padding:4px 10px}}
.wsl-card{border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1,transparent)}
.wsl-card-compact{border:0;border-bottom:1px solid var(--dsw-alias-border-l1,#eee);border-radius:0;padding:3px 2px;background:transparent;flex-direction:row;align-items:center;gap:6px;margin-block:-4px}
.wsl-card-compact .wsl-card-title{font-weight:500}
.wsl-card-compact-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wsl-card-missing{opacity:.6;border-bottom-style:dashed}
.wsl-all-turns{flex:none;min-height:24px;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.5;padding:2px 8px;cursor:pointer;white-space:nowrap}
.wsl-all-turns:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-all-turns[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4a7dff);color:var(--dsw-alias-state-business-primary,#4a7dff)}
.wsl-all-turns:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-card-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:19px}
.wsl-card-head-lead{display:flex;align-items:center;gap:8px;min-width:0}
.wsl-card-head-lead-toggle{cursor:pointer;margin:-3px -4px;padding:3px 4px;border-radius:6px}
.wsl-card-head-lead-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-card-head-lead-toggle:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-card-title{margin:0;font-size:inherit;font-weight:600;line-height:19px}
.wsl-card-head .wsl-stats{margin-left:auto;min-height:19px;align-items:center}
.wsl-card-tail{display:flex;align-items:center;gap:8px;min-width:0;margin-left:auto}
.wsl-card-tail .wsl-stats{margin-left:0}
.wsl-card-toggle{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a929e);padding:0;cursor:pointer}
.wsl-card-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-card-toggle:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-card-toggle-icon{width:14px;height:14px;flex:none}
.wsl-card-body{display:flex;flex-direction:column;gap:8px;min-width:0}
.wsl-card-body[hidden]{display:none}
.wsl-muted{color:var(--dsw-alias-label-tertiary,#8a929e);font-size:12px;line-height:1.5}
.wsl-queries{display:flex;flex-wrap:wrap;gap:5px}
.wsl-queries-block{position:relative;display:flex;flex-direction:column;gap:4px;min-width:0}
.wsl-queries-measure{position:absolute;top:0;left:0;right:0;visibility:hidden;pointer-events:none}
.wsl-queries-probe{position:absolute;top:0;left:0;right:auto;bottom:auto;display:inline-block;visibility:hidden;pointer-events:none}
.wsl-chip{border:1px solid var(--dsw-alias-border-l1,#eee);border-radius:14px;padding:2px 8px;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:12px;line-height:1.6;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wsl-queries-toggle{flex:none;border:1px dashed var(--dsw-alias-border-l2,#d9d9d9);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.6;padding:1px 8px;cursor:pointer;white-space:nowrap}
.wsl-queries-toggle:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-queries-toggle:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-sources{display:flex;flex-direction:column;gap:5px;list-style:none;margin:0;padding:0}
.wsl-source{display:flex;align-items:center;gap:8px;min-width:0;padding:4px;border-radius:6px;margin-inline:-4px}
.wsl-source-cited,.wsl-source-both{background:color-mix(in srgb, var(--dsw-static-deepseek-450,#5686fe) 9%, transparent)}
.wsl-source-fetched{background:color-mix(in srgb, var(--dsw-alias-label-tertiary,#8a929e) 9%, transparent)}
.wsl-source-icon{position:relative;width:16px;height:16px;flex:none;display:inline-flex;align-items:center;justify-content:center}
.wsl-source-main{display:flex;align-items:baseline;gap:6px;min-width:0;flex:1}
.wsl-source-title{display:block;flex:1 1 auto;min-width:0;color:var(--dsw-alias-brand-primary,#3568d9);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:19px}
.wsl-group-sources .wsl-source-host{display:none}
.wsl-source .wsl-icon{width:14px;height:14px;font-size:8px}
.wsl-source-main .wsl-source-host{max-width:45%;flex:none}
.wsl-source-badge{position:absolute;box-sizing:content-box;width:9px;height:9px;border-radius:50%;border:1.5px solid var(--dsw-alias-bg-layer-1,#fff);display:inline-flex;align-items:center;justify-content:center;font-size:7px;line-height:1;color:#fff}
.wsl-source-badge-cited{right:-3px;bottom:-2px;background:var(--dsw-static-deepseek-450,#5686fe);font-weight:700;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace)}
.wsl-source-badge-fetched{left:-3px;bottom:-2px;background:var(--dsw-alias-label-tertiary,#8a929e)}
.wsl-source-badge .wsl-stat-icon{width:7px;height:7px;opacity:1}
.wsl-source-title:hover{text-decoration:underline}
.wsl-source-host{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:12px;line-height:17px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wsl-fetches{display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--dsw-alias-border-l1,#eee);padding-top:7px}
.wsl-fetch-list{display:flex;flex-direction:column;gap:4px;list-style:none;margin:0;padding:0}
.wsl-fetch-group{display:flex;flex-direction:column;gap:4px;list-style:none}
.wsl-fetch-group-sources{display:flex;flex-direction:column;gap:4px;list-style:none;margin:0;padding:0}
.wsl-fetch-group-head{display:flex;align-items:center;gap:6px;margin:0;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary,#666)}
.wsl-fetch-group-head .wsl-muted{margin-left:auto;font-weight:400}
.wsl-fetch{display:flex;align-items:center;gap:6px;min-width:0;list-style:none}
.wsl-fetch a{color:var(--dsw-alias-label-secondary,#666);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;line-height:16px}
.wsl-fetch a:hover{text-decoration:underline}
.wsl-fetch-status{display:inline-flex;align-items:center;gap:2px;flex:none;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:999px;padding:0 5px;height:16px;font-size:11px;font-weight:600;line-height:1;color:var(--dsw-alias-label-secondary,#666);background:transparent}
.wsl-fetch-ok{border-color:var(--dsw-alias-state-success-primary,#1f9d55)}
.wsl-fetch-err{border-color:var(--dsw-alias-state-error-primary,#d64545)}
.wsl-fetch-status svg{width:9px;height:9px;flex:none}
.wsl-fetch-time{flex:none;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:10px;line-height:1.4;font-variant-numeric:tabular-nums;white-space:nowrap}
.wsl-fetch-reason{flex:0 1 auto;min-width:0;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-state-error-primary,#d64545);font-size:10px;line-height:1.4}
.wsl-fetch-ok svg{color:var(--dsw-alias-state-success-primary,#1f9d55)}
.wsl-fetch-err svg{color:var(--dsw-alias-state-error-primary,#d64545)}
.wsl-empty{color:var(--dsw-alias-label-secondary,#666);padding:12px 4px;line-height:1.6}
.wsl-more{align-self:stretch;border:1px dashed var(--dsw-alias-border-l2,#d9d9d9);background:transparent;color:var(--dsw-alias-label-secondary,#666);border-radius:8px;padding:6px 10px;font:inherit;font-size:11px;line-height:1.5;cursor:pointer}
.wsl-more:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-entry:focus-visible,.wsl-live-follow:focus-visible,.wsl-seg button:focus-visible,.wsl-icon-toggle:focus-visible,.wsl-more:focus-visible,.wsl-source-title:focus-visible,.wsl-fetch a:focus-visible,.wsq-help:focus-visible,.wsq-history-toggle:focus-visible,.wsq-history-clear:focus-visible,.wsq-submit:focus-visible,.wsq-select:focus-visible,.wsq-chip:focus-visible,.wsq-cancel:focus-visible,.wsq-result-title:focus-visible,.wsq-snippet-toggle:focus-visible,.wsi-reset:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-seg button,.wsl-live-follow,.wsl-queries-toggle,.wsl-icon-toggle,.wsq-help,.wsq-history-toggle,.wsq-history-clear,.wsq-cancel,.wsq-chip,.wsq-snippet-toggle,.wsi-reset{min-block-size:24px;min-inline-size:24px}
@media (pointer:coarse){.wsl-seg button,.wsl-live-follow,.wsl-queries-toggle,.wsl-icon-toggle,.wsq-help,.wsq-history-toggle,.wsq-history-clear,.wsq-cancel,.wsq-chip,.wsq-snippet-toggle,.wsi-reset{min-block-size:32px;min-inline-size:32px}}
@media (forced-colors:active){.wsl-seg button[aria-checked="true"]{border-color:ButtonText;background:Highlight;color:HighlightText}.wsl-icon-toggle[aria-pressed="true"]{border-color:ButtonText;background:Highlight;color:HighlightText}}
.wsi-config{container-type:inline-size;display:flex;flex-direction:column;gap:14px;width:100%;min-width:0}
.wsi-config-head{margin:0;font-size:14px;font-weight:600;line-height:22px}
.wsi-toggle-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px}
.wsi-toggle-grid .wsi-field-toggle{border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;padding:10px 12px}
.wsi-limit-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 20px;border-top:1px solid var(--dsw-alias-border-l2)}
.wsi-limit-grid>*+*{border-top:0!important}
@container (max-width:720px){.wsi-toggle-grid,.wsi-limit-grid{grid-template-columns:minmax(0,1fr)}}
.wsi-field{display:flex;flex-direction:column;gap:6px}
.wsi-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}
.wsi-toggle-actions{display:inline-flex;align-items:center;gap:10px;flex:none}
.wsi-field-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}
.wsi-label{color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.wsi-badges{display:inline-flex;align-items:center;gap:8px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:12px;line-height:18px;flex:none}
.wsi-reset{border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;cursor:pointer;padding:0}
.wsi-reset:hover{text-decoration:underline}
.wsi-hint{margin:0;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:12px;line-height:18px}
.wsi-invalid{margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.wsi-form{display:flex;flex-direction:column}
.wsi-readonly,.wsi-unavailable{margin:0 0 12px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#6b6b6b)}
.wsi-footer{display:flex;align-items:center;gap:8px;padding-top:16px}
.wsi-failed{flex:1;min-width:0;margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}
.wsi-saved{flex:1;min-width:0;margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-success-primary,#1f9d55)}
.wsi-foot-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.wsi-save{appearance:none;border:1px solid transparent;border-radius:var(--dsw-radius-md);padding:5px 14px;font:inherit;font-size:13px;line-height:1.5;cursor:pointer;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}
.wsi-save:disabled{opacity:.4;cursor:default}
.wsi-save:focus-visible,.wsi-reset-all:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsi-reset-all{appearance:none;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);padding:5px 14px;font:inherit;font-size:13px;line-height:1.5;cursor:pointer;background:transparent;color:var(--dsw-alias-label-secondary)}
.wsi-reset-all:hover:not(:disabled){border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsi-reset-all:disabled{opacity:.4;cursor:default}
.wsq-page{box-sizing:border-box;width:min(100%, 960px);margin:0 auto;padding:28px clamp(24px,4vw,48px) 48px;display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.6}
.wsq-head{display:flex;flex-direction:column;gap:4px}
.wsq-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wsq-title{margin:0;font-size:20px;font-weight:500;line-height:28px}
.wsq-help{box-sizing:border-box;flex:none;width:20px;height:20px;border:.5px solid var(--dsw-alias-border-l3);border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#6b6b6b);font:inherit;font-size:12px;line-height:1;padding:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.wsq-help:hover,.wsq-help[data-active="true"]{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}
.wsq-history-toggle{margin-left:auto;border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:18px;padding:0;cursor:pointer}
.wsq-history-toggle:hover{text-decoration:underline}
.wsq-form{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.wsq-input{box-sizing:border-box;flex:1 1 180px;min-width:0;height:36px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.5;outline:none;padding:0 12px}
.wsq-input:focus-visible{border-color:var(--dsw-alias-state-business-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsq-submit{flex:none;height:32px;border-radius:16px;border:1px solid transparent;background:var(--dsw-static-deepseek-600,#3568d9);color:#fff;font:inherit;font-size:13px;line-height:1.5;padding:0 14px;cursor:pointer}
.wsq-submit:hover:not(:disabled){background:var(--dsw-static-deepseek-700,#2b56b8)}
.wsq-submit:disabled{opacity:.45;cursor:default}
.wsq-to-composer{flex:none;height:32px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1.5;padding:0 12px;cursor:pointer}
.wsq-to-composer:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary,#aaa);color:var(--dsw-alias-label-primary)}
.wsq-to-composer:disabled{opacity:.45;cursor:default}
.wsq-to-composer:focus-visible,.wsq-chip-remove:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsq-select-wrap{position:relative;flex:none;display:inline-flex}
.wsq-select{appearance:none;-webkit-appearance:none;flex:none;height:36px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.5;padding:0 30px 0 10px;cursor:pointer}
.wsq-select-icon{position:absolute;right:9px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;pointer-events:none;color:var(--dsw-alias-label-tertiary,#6b6b6b)}
.wsq-select-icon svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.wsq-select:disabled{opacity:.55;cursor:default}
.wsq-history{display:flex;flex-direction:column;gap:8px;border-top:.5px solid var(--dsw-alias-border-l2);padding-top:12px}
.wsq-history[hidden]{display:none}
.wsq-history-head{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:12px}
.wsq-history-clear{border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;cursor:pointer;padding:0}
.wsq-history-clear:hover{text-decoration:underline}
.wsq-history-confirm{display:inline-flex;align-items:center;gap:8px}
.wsq-history-confirm-yes{color:var(--dsw-alias-state-error-primary)}
.wsq-chips{display:flex;flex-wrap:wrap;gap:6px}
.wsq-chip{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:.5px solid var(--dsw-alias-border-l1);border-radius:14px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1.5;padding:3px 10px;cursor:pointer}
.wsq-chip:hover{border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.wsq-chip-wrap{display:inline-flex;align-items:stretch;max-width:100%;min-width:0}
.wsq-chip-wrap .wsq-chip{min-width:0;border-top-right-radius:0;border-bottom-right-radius:0;border-right:0;padding-right:8px}
.wsq-chip-remove{box-sizing:border-box;flex:none;border:.5px solid var(--dsw-alias-border-l1);border-left:0;border-radius:0 14px 14px 0;background:transparent;color:var(--dsw-alias-label-tertiary,#6b6b6b);font:inherit;font-size:12px;line-height:1.5;padding:3px 7px;cursor:pointer}
.wsq-chip-remove:hover{border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.wsq-status{display:flex;align-items:center;gap:10px;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:13px;line-height:20px;margin:0;min-height:20px}
.wsq-progress{box-sizing:border-box;width:14px;height:14px;flex:none;appearance:none;background:transparent;border:2px solid var(--dsw-alias-border-l3,#ccc);border-top-color:var(--dsw-alias-state-business-primary);border-radius:50%;animation:wsq-spin .8s linear infinite}
@keyframes wsq-spin{to{transform:rotate(1turn)}}
@media (prefers-reduced-motion:reduce){.wsq-progress{animation-duration:6s}}
@media (forced-colors:active){.wsq-progress{forced-color-adjust:none;border-color:CanvasText;border-top-color:Highlight}}
.wsq-error{color:var(--dsw-alias-state-error-primary)}
.wsq-cancel{border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1.5;padding:1px 10px;cursor:pointer}
.wsq-results{display:flex;flex-direction:column;gap:10px;margin:0;padding:0;list-style:none}
.wsq-result{display:flex;flex-direction:column;gap:4px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;padding:12px;background:var(--dsw-alias-bg-layer-1);transition:border-color .12s ease,background-color .12s ease}
.wsq-result:hover{border-color:var(--dsw-alias-border-l3,var(--dsw-alias-border-l2));background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsq-result-title{color:var(--dsw-alias-state-business-primary);text-decoration:none;font-size:14px;font-weight:500;line-height:21px;overflow-wrap:anywhere}
.wsq-result-title:hover{text-decoration:underline}
.wsq-result-url{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;line-height:16px;overflow-wrap:anywhere}
.wsq-result-snippet{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.wsq-clamped{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.wsq-snippet-toggle{align-self:flex-start;border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:18px;padding:0;cursor:pointer;min-block-size:24px}
.wsq-snippet-toggle:hover{text-decoration:underline}
.wsq-result-date{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px;line-height:16px}
.wsl-log{display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--dsw-alias-border-l2,#d9d9d9);padding-top:14px}
.wsl-log-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.wsl-log-title{margin:0;font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}
.wsl-log-desc{margin:0;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#6b6b6b)}
.wsl-log-actions{display:flex;align-items:center;gap:6px;flex:none}
.wsl-log-toggle{border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;cursor:pointer;padding:0}
.wsl-log-toggle:hover{text-decoration:underline}
.wsl-log-refresh{display:inline-flex;align-items:center;box-sizing:border-box;height:28px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:0 10px;cursor:pointer}
.wsl-log-refresh:hover:not(:disabled){border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.wsl-log-refresh:disabled{opacity:.5;cursor:default}
.wsl-log-explorer{display:flex;flex-direction:column;gap:10px}
.wsl-log-search{display:flex;align-items:center;gap:6px}
.wsl-log-search-input{flex:1;min-width:0;height:28px;border:.5px solid var(--dsw-alias-border-l3,#ccc);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 10px;outline:none}
.wsl-log-search-input:focus-visible{border-color:var(--dsw-alias-state-business-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-log-filter-grid{display:flex;flex-wrap:wrap;gap:8px 6px}
.wsl-log-filter-grid > *{flex:1 1 84px;min-width:0}
.wsl-log-select,.wsl-log-date-field{box-sizing:border-box;min-width:0;height:28px;border:.5px solid var(--dsw-alias-border-l3,#ccc);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;padding:0 6px}
.wsl-log-select{flex:1 1 84px}
.wsl-log-select:focus-visible,.wsl-log-date-field:focus-within{border-color:var(--dsw-alias-state-business-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-log-date-field{display:flex;align-items:center;gap:4px;flex:1 1 106px}
.wsl-log-date-label{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-tertiary,#6b6b6b)}
.wsl-log-date-input{flex:1;min-width:0;height:26px;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:10px;padding:0;outline:none}
.wsl-log-meta{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px}
.wsl-log-skeleton{display:flex;flex-direction:column;gap:8px;padding:4px 10px}
.wsl-log-retry{box-sizing:border-box;height:24px;border:1px solid var(--dsw-alias-border-l2,#d9d9d9);border-radius:12px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1.4;padding:0 9px;cursor:pointer}
.wsl-log-retry:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#111)}
.wsl-log-retry:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-log-groups{display:flex;flex-direction:column;gap:8px;max-height:420px;overflow:auto;scrollbar-width:thin}
.wsl-log-groups:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsl-log-group{display:flex;flex-direction:column;gap:6px}
.wsl-log-day{position:sticky;top:0;z-index:1;margin:0;padding:0 10px;font-size:11px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-tertiary,#6b6b6b);background:var(--dsw-alias-bg-layer-1,#fff)}
.wsl-log-list{display:flex;flex-direction:column;gap:6px;list-style:none;margin:0;padding:0}
.wss-main .wsl-log-groups{max-height:none;overflow:visible}
.wsl-log-row{display:flex;flex-direction:column;gap:4px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.wsl-log-row[data-failed="true"]{border-color:rgba(214,69,69,.32);background:rgba(214,69,69,.05);box-shadow:inset 2px 0 0 var(--dsw-alias-state-error-primary,#d64545)}
.wsl-log-row-toggle{display:flex;align-items:center;gap:8px;min-width:0;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.wsl-log-row-toggle:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.wsl-log-chevron{flex:none;width:0;height:0;border-left:4px solid var(--dsw-alias-label-tertiary,#999);border-top:4px solid transparent;border-bottom:4px solid transparent;transition:transform .12s ease}
.wsl-log-row-toggle[aria-expanded="true"] .wsl-log-chevron{transform:rotate(90deg)}
.wsl-log-time{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;flex:none}
.wsl-log-tool{display:inline-flex;align-items:center;border-radius:999px;padding:0 7px;font-size:11px;font-weight:600;line-height:18px;flex:none}
.wsl-log-tool-search{background:rgba(53,104,217,.1);color:var(--dsw-static-deepseek-600,#3568d9)}
.wsl-log-tool-fetch{background:rgba(168,100,0,.1);color:var(--dsw-alias-state-warn-primary,#a86400)}
.wsl-log-status{font-size:11px;font-weight:600;flex:none}
.wsl-log-status-err{color:var(--dsw-alias-state-error-primary,#d64545)}
.wsl-log-summary{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-primary)}
.wsl-log-row{container:wsl-record / inline-size;gap:0}
.wsl-log-row:not([data-failed="true"]):has(.wsl-log-detail){border-color:var(--dsw-alias-border-l2)}
.wsl-log-explorer .wsl-log-row-toggle{min-block-size:36px;padding-block:6px}
.wsl-log-row-toggle:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wsl-log-row-toggle[aria-expanded="true"]{border-radius:8px 8px 0 0}
.wsl-log-detail{display:flex;flex-direction:column;gap:10px;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1);min-width:0}
.wsl-log-facts{display:flex;flex-wrap:wrap;gap:4px 20px;margin:0;padding:0 0 8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.wsl-log-fact{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;min-width:0}
.wsl-log-fact dt{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.wsl-log-fact dd{min-width:0;margin:0;color:var(--dsw-alias-label-primary);font-size:12px;line-height:20px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.wsl-log-section{display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-width:0}
.wsl-log-detail-label{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px;margin:0;font-size:12px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.wsl-log-section-count{font-size:11px;font-weight:400;color:var(--dsw-alias-label-tertiary)}
.wsl-log-queries{display:flex;flex-direction:column;gap:4px;list-style:none;margin:0;padding:0;min-width:0}
.wsl-log-query{padding:4px 8px;border-inline-start:2px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:0 6px 6px 0;font-size:12px;line-height:20px;overflow-wrap:anywhere;white-space:pre-wrap}
@container wsl-record (min-width:480px){.wsl-log-section{grid-template-columns:80px minmax(0,1fr);gap:12px}.wsl-log-detail{padding:10px 16px}}
@container wsl-record (max-width:300px){.wsl-log-detail{padding:8px 10px;gap:8px}.wsl-log-facts{column-gap:12px}}
.wsl-log-url{color:var(--dsw-alias-label-secondary,#666);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;overflow-wrap:anywhere}
.wsl-log-url a{color:inherit;text-decoration:none}
.wsl-log-url a:hover{text-decoration:underline}
.wsl-log-sources{display:flex;flex-direction:column;gap:0;list-style:none;margin:0;padding:0}
.wsl-log-source{display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;align-items:start;min-width:0;padding-block:4px}
.wsl-log-source+.wsl-log-source{border-top:1px solid var(--dsw-alias-border-l1)}
.wsl-log-source-index{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:20px;font-variant-numeric:tabular-nums;text-align:end}
.wsl-log-source-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,30%);gap:8px;align-items:baseline;min-width:0}
.wsl-log-source-title{display:block;color:var(--dsw-alias-state-business-primary);text-decoration:none;font-size:12px;line-height:20px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wsl-log-source-domain{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:20px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:end}
.wsl-log-source-title:hover{text-decoration:underline}
.wsl-log-source-results{min-width:0}
.wsl-log-error{display:flex;flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:4px 10px;padding:6px 10px;border-inline-start:2px solid var(--dsw-alias-state-error-primary);border-radius:0 6px 6px 0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:20px;overflow-wrap:anywhere}
.wsl-log-error-code{min-width:0;max-width:100%;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px}
.wsl-log-error p{flex:1 1 180px;min-width:0;margin:0;white-space:pre-wrap}
.wsl-log-detail-footer{display:flex;justify-content:flex-end;padding-top:0}
.wsl-log-context-action{display:inline-flex;align-items:center;justify-content:center;min-block-size:28px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);padding:4px 10px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:20px;cursor:pointer}
.wsl-log-context-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.wsl-log-detail :is(a,button,summary):focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.wsl-log-empty{color:var(--dsw-alias-label-secondary,#666);padding:12px 10px;font-size:12px;line-height:1.5}
.wsl-log-empty p{margin:0}
.wsl-log-empty-hint{margin-top:4px!important;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:11px}
.wsl-log-more{align-self:stretch;border:1px dashed var(--dsw-alias-border-l2,#d9d9d9);background:transparent;color:var(--dsw-alias-label-secondary,#666);border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer}
.wsl-log-more:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary,#aaa);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wsl-log-more:disabled{opacity:.5;cursor:default}
.wss-page{box-sizing:border-box;container-type:inline-size;display:flex;flex-direction:column;gap:12px;padding:14px 14px 28px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.6}
.wss-main{container:wss-main / inline-size;flex:1;min-width:0;min-height:0;overflow:auto;scrollbar-gutter:stable;background:var(--dsw-alias-bg-base)}
.wss-main .wss-page{box-sizing:content-box;max-width:960px;margin:0 auto;padding:28px clamp(24px,4vw,48px) 48px;gap:16px}
.wss-main .wss-title{font-size:20px;line-height:28px;font-weight:500}
.wss-main .wss-metrics{grid-template-columns:repeat(4,minmax(0,1fr))}
.wss-main .wss-chart{height:200px}
.wss-main .wss-keyword-share{width:56px}
@container wss-main (max-width:720px){.wss-main .wss-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container wss-main (max-width:480px){.wss-main .wss-page{padding:16px 14px 32px}.wss-main .wss-title-actions{width:100%;justify-content:flex-start}}
@container wss-main (max-width:720px){.wss-main .wss-metrics.wss-quality-metrics{grid-auto-flow:row;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-columns:auto}}
.wss-metrics.wss-fetch-metrics{display:flex;flex-wrap:wrap;gap:8px}
.wss-metrics.wss-fetch-metrics > .wss-metric{flex:1 1 96px}
.wss-metrics.wss-quality-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,128px),1fr));grid-auto-flow:row;gap:8px}
/* The quality page's eight cards read as one strip: one column flow, so they
   share a single row instead of wrapping into 2–3 lines on wide panels. */
.wss-main .wss-metrics.wss-quality-metrics{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.wss-metrics.wss-quality-metrics > .wss-metric{padding:7px 8px}
.wss-quality-metrics .wss-metric-value{font-size:16px;line-height:1.35}
.wss-quality-metrics .wss-metric-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wss-funnel{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin:0;padding:0;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary,#666);overflow:hidden}
.wss-funnel-step{display:flex;flex-direction:column;gap:2px;min-width:0;padding:9px 12px}
.wss-funnel-step+.wss-funnel-step{border-left:1px solid var(--dsw-alias-border-l1,#eee)}
.wss-funnel-value{font-size:20px;font-weight:600;line-height:1.2;color:var(--dsw-alias-label-primary,inherit);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wss-funnel-label{font-size:11px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@container (max-width:460px){.wss-funnel{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}.wss-funnel-step{padding:8px}.wss-funnel-step:nth-child(4){border-left:0}.wss-funnel-step:nth-child(n+4){border-top:1px solid var(--dsw-alias-border-l1)}.wss-funnel-value{font-size:18px}.wss-funnel-label{font-size:11px}.wss-title-row{align-items:flex-start}.wss-title-actions{gap:6px}}
.wss-duration{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.wss-duration-row{display:grid;grid-template-columns:58px 44px minmax(0,1fr) auto;gap:6px;align-items:center;font-size:11px;line-height:18px;min-width:0;position:relative}
.wss-duration-ms{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.wss-duration-tool{color:var(--dsw-alias-label-tertiary,#6b6b6b);white-space:nowrap}
.wss-duration-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#666)}
.wss-duration-time{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-variant-numeric:tabular-nums;white-space:nowrap}
.wss-drawer{box-sizing:border-box;width:min(680px,calc(100% - 32px));max-height:min(80dvh,720px);padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 20px 60px rgba(0,0,0,.24)}
.wss-drawer[open]{display:flex;flex-direction:column}
.wss-drawer-content{display:flex;flex-direction:column;min-height:0}
.wss-drawer:modal,.wss-drawer-body{overscroll-behavior:contain}
.wss-drawer::backdrop{background:rgba(0,0,0,.38);overflow:hidden;overscroll-behavior:contain}
.wss-drawer-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1,#eee)}
.wss-drawer-title{margin:0;font-size:14px;font-weight:600;line-height:22px}
.wss-drawer-body{padding:10px 14px 16px;overflow:auto;min-height:0}
.wss-drawer-body .wss-rank{margin:0}
.wss-head{display:flex;flex-direction:column;gap:4px}
.wss-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wss-title{margin:0;font-size:16px;font-weight:600;line-height:24px;flex:1}
.wss-refresh{flex:none;box-sizing:border-box;display:inline-flex;align-items:center;height:32px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:0 12px;cursor:pointer;text-decoration:none}
.wss-refresh:hover:not(:disabled){border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}
.wss-refresh:disabled{opacity:.5;cursor:default}
.wss-seg{display:inline-flex;align-items:center;gap:4px;padding:0;border:0;background:transparent}
.wss-seg-btn{box-sizing:border-box;height:28px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8a929e);font:inherit;font-size:13px;line-height:22px;padding:0 10px;border-radius:14px;cursor:pointer;white-space:nowrap}
.wss-seg-btn[aria-checked="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary);box-shadow:none}
.wss-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary)}
.wss-custom-range{display:inline-flex;align-items:center;gap:4px}
.wss-custom-date{display:inline-flex;align-items:center}
.wss-date{box-sizing:border-box;height:28px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 8px}
.wss-date:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wss-date-sep{color:var(--dsw-alias-label-tertiary,#8a929e);font-size:12px}
.wss-state{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:16px 0}
.wss-state-empty{align-items:center;justify-content:center;text-align:center;gap:8px;padding:48px 20px}
.wss-empty,.wss-empty-inline{margin:0;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:14px;line-height:1.6}
.wss-error{margin:0;color:var(--dsw-alias-state-error-primary,#d64545);font-size:12px;overflow-wrap:anywhere}
.wss-retry{box-sizing:border-box;height:32px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:0 12px;cursor:pointer}
.wss-state-empty .wss-retry{margin-top:8px}
.wss-progress{box-sizing:border-box;width:16px;height:16px;appearance:none;background:transparent;border:2px solid var(--dsw-alias-border-l3,#ccc);border-top-color:var(--dsw-alias-state-business-primary);border-radius:50%;animation:wsq-spin .8s linear infinite}
@keyframes wss-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
.wss-skeleton{display:block;box-sizing:border-box;border-radius:8px;background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#f2f2f2) 25%,var(--dsw-alias-bg-layer-3,#e8e8e8) 37%,var(--dsw-alias-bg-layer-2,#f2f2f2) 63%);background-size:400% 100%;animation:wss-shimmer 1.4s ease infinite}
.wss-skeleton-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;width:100%}
.wss-skeleton-metric{height:60px}
.wss-skeleton-chart{width:100%;height:160px}
.wss-skeleton-line{height:12px;width:100%;border-radius:6px}
.wss-skeleton-short{width:55%}
.wss-skeleton-medium{width:75%}
@media (prefers-reduced-motion:reduce){.wss-skeleton{animation:none}}
.wss-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.wss-metric{display:flex;flex-direction:column;gap:2px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;padding:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.wss-metric-delta{color:var(--dsw-alias-label-tertiary,#8a929e);font-size:11px;line-height:16px;white-space:nowrap}
.wss-metric-action{box-sizing:border-box;appearance:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.wss-metric-action:hover{border-color:var(--dsw-alias-label-tertiary,#aaa)}
.wss-metric-action:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wss-metric-label{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:12px}
.wss-metric-value{font-size:18px;font-weight:600;line-height:24px;font-variant-numeric:tabular-nums}
.wss-tabs{display:flex;align-items:center;gap:4px;margin-top:2px;overflow-x:auto;scrollbar-width:thin}
.wss-tab{box-sizing:border-box;height:28px;border:0;border-radius:14px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a929e);font:inherit;font-size:13px;line-height:22px;padding:0 10px;cursor:pointer;white-space:nowrap}
.wss-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wss-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary);font-weight:500;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.wss-panel{display:flex;flex-direction:column;gap:8px;min-width:0}
.wss-panel[hidden]{display:none}
.wss-panel-tools{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.wss-cloud{list-style:none;display:flex;flex-wrap:wrap;align-items:baseline;justify-content:center;gap:5px 12px;margin:0;padding:12px;min-height:72px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.wss-cloud li{display:inline-flex;max-width:100%;min-width:0}
.wss-cloud-word{border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;line-height:1.15;padding:0 1px;cursor:pointer;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.wss-cloud-word:hover{color:var(--dsw-alias-state-business-primary,#3568d9)}
.wss-cloud-word[data-top="true"]{color:var(--dsw-static-deepseek-600,#3568d9)}
.wss-tabs-row{display:flex;align-items:center;gap:6px;min-width:0}
.wss-tabs-row .wss-tabs{flex:1 1 auto;min-width:0}
.wss-info{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;padding:0;border:1px solid var(--dsw-alias-border-l3,#ccc);border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#6b6b6b);font:inherit;font-size:10px;line-height:1;cursor:pointer}
.wss-info:hover{border-color:var(--dsw-alias-label-tertiary,#aaa);color:var(--dsw-alias-label-secondary)}
.wss-info[aria-expanded="true"]{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}
.wss-info:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wss-tip{position:relative;display:inline-flex;align-items:center}
.wss-tip-bubble{position:absolute;left:0;top:calc(100% + 6px);z-index:20;display:none;width:max-content;max-width:300px;padding:6px 10px;border-radius:8px;background:var(--dsw-alias-tooltip-bg,#2b2b2b);color:var(--dsw-alias-tooltip-label,#fff);font-size:12px;font-weight:400;line-height:18px;white-space:normal;box-shadow:0 6px 18px rgba(0,0,0,.18);pointer-events:none}
.wss-tip:hover .wss-tip-bubble,.wss-tip:focus-within .wss-tip-bubble{display:block}
.wss-link{border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:11px;padding:0;cursor:pointer;white-space:nowrap}
.wss-link:hover{text-decoration:underline}
.wss-chart-wrap{display:flex;flex-direction:column;gap:4px}
.wss-chart{display:flex;align-items:flex-end;gap:1px;height:120px;padding:4px 2px 0;border-bottom:.5px solid var(--dsw-alias-border-l2);background:linear-gradient(to top,var(--dsw-alias-bg-layer-2),transparent)}
.wss-bar-slot{flex:1 1 0;min-width:1px;height:100%;display:flex;align-items:flex-end;border:0;background:transparent;padding:0;font:inherit;cursor:pointer}
.wss-bar-slot:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wss-bar{width:100%;border-radius:2px 2px 0 0;background:var(--dsw-static-deepseek-600,#3568d9);opacity:.82;min-height:0}
.wss-bar-slot:hover .wss-bar{opacity:1}
.wss-axis{display:flex;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:10px;font-variant-numeric:tabular-nums}
.wss-table-wrap{max-height:260px;overflow:auto;scrollbar-width:thin;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px}
.wss-table{width:100%;border-collapse:collapse;font-size:11px;font-variant-numeric:tabular-nums}
.wss-table th,.wss-table td{padding:5px 8px;text-align:right;border-bottom:.5px solid var(--dsw-alias-border-l1);white-space:nowrap}
.wss-table thead th{position:sticky;top:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-weight:600;z-index:1}
.wss-table th:first-child,.wss-table td:first-child{text-align:left}
.wss-hosts-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.wss-hosts-tools .wss-hint{margin:0;flex:1 1 240px}
.wss-host-search{display:inline-flex;flex:0 1 180px;min-width:0}
.wss-host-link{border:0;background:transparent;padding:0;color:var(--dsw-alias-brand-primary,#3568d9);font:inherit;font-size:11px;line-height:1.4;text-align:left;cursor:pointer;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wss-host-link:hover{text-decoration:underline}
.wss-host-link:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px;border-radius:2px}
.wss-table tbody tr:last-child th,.wss-table tbody tr:last-child td{border-bottom:0}
.wss-keyword-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.wss-filter{flex:1 1 120px;min-width:0;height:28px;border:.5px solid var(--dsw-alias-border-l3,#ccc);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:0 10px;outline:none}
.wss-filter:focus-visible{border-color:var(--dsw-alias-state-business-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wss-top{display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px;flex:none}
.wss-select{height:28px;border:.5px solid var(--dsw-alias-border-l3,#ccc);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;padding:0 6px}
.wss-meta{margin:0;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px;line-height:16px}
.wss-keywords{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.wss-keyword{display:flex;align-items:center;gap:2px;min-width:0}
.wss-keyword-logs{flex:none;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10px;line-height:18px;padding:0 7px;cursor:pointer}
.wss-keyword-logs:hover{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}
.wss-day-link{border:0;background:0 0;color:var(--dsw-alias-state-business-primary);font:inherit;padding:0;cursor:pointer}
.wss-day-link:hover{text-decoration:underline}
.wss-keyword-row{display:flex;align-items:center;gap:6px;box-sizing:border-box;flex:1;width:auto;border:.5px solid transparent;border-radius:7px;background:transparent;color:inherit;font:inherit;padding:4px 6px;cursor:pointer;text-align:left;min-width:0}
.wss-keyword-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));border-color:var(--dsw-alias-border-l1)}
.wss-keyword-rank{flex:none;width:18px;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:10px;font-variant-numeric:tabular-nums;text-align:right}
.wss-keyword-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.wss-keyword-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.wss-keyword-track{display:block;height:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-3)}
.wss-keyword-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-static-deepseek-600,#3568d9);opacity:.7}
.wss-keyword-count{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px;font-variant-numeric:tabular-nums}
.wss-keyword-share{flex:none;width:44px;text-align:right;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px;font-variant-numeric:tabular-nums}
.wss-fetch-grid{display:flex;flex-direction:column;gap:14px}
.wss-fetch-grid > div{display:flex;flex-direction:column;gap:6px;min-width:0}
.wss-fetch-grid > div + div{border-top:.5px solid var(--dsw-alias-border-l1,#ececec);padding-top:12px}
.wss-main .wss-fetch-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 20px}
/* The quality tab pairs two columns; the fetch tab keeps its three. */
.wss-main .wss-quality-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.wss-main .wss-fetch-grid > div + div{border-top:0;border-left:.5px solid var(--dsw-alias-border-l1,#ececec);padding-top:0;padding-left:20px}
@container wss-main (max-width:800px){.wss-main .wss-fetch-grid{display:flex;flex-direction:column;gap:14px}
.wss-main .wss-fetch-grid > div + div{border-top:.5px solid var(--dsw-alias-border-l1,#ececec);border-left:0;padding-top:12px;padding-left:0}}
.wss-rank{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.wss-rank-row{display:flex;align-items:center;gap:8px;min-width:0;font-size:11px;line-height:18px;position:relative}
.wss-rank-row::before,.wss-duration-row::before{content:"";position:absolute;inset-block:1px;inset-inline-start:0;width:var(--wss-fill,0%);border-radius:5px;background:rgba(53,104,217,.2);pointer-events:none}
.wss-rank-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);position:relative}
.wss-rank-count{flex:none;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-variant-numeric:tabular-nums}
.wss-rank-empty{margin:0;color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:11px;line-height:18px}
.wss-subhead{margin:0;font-size:12px;font-weight:600;line-height:18px}
.wss-subhead-row{display:flex;align-items:center;gap:6px;min-width:0;min-height:28px}
/* One heading height for every quality/fetch column, and the trailing link
   pinned to the shared bottom edge, so sibling columns read as one row. */
.wss-fetch-grid > div > .wss-subhead,.wss-fetch-grid > div > .wss-subhead-row{display:flex;align-items:center;min-height:28px;margin:0}
.wss-fetch-grid > div > .wss-link{margin-top:auto}
.wss-rank-inline{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 10px}
.wss-rank-inline .wss-rank-row{align-items:center;gap:6px;flex:0 0 auto}
.wss-rank-inline .wss-rank-label{flex:none;font-size:10px;font-weight:600;line-height:16px;padding:0 6px;border-radius:999px}
.wss-rank-inline .wss-rank-count{flex:none;font-size:12px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary,#1c1c1c)}
.wss-rank-inline .wss-status-ok{background:rgba(31,157,85,.12);color:var(--dsw-alias-state-success-primary,#1f9d55)}
.wss-rank-inline .wss-status-redirect{background:rgba(53,104,217,.12);color:var(--dsw-alias-state-business-primary,#3568d9)}
.wss-rank-inline .wss-status-warn{background:rgba(168,100,0,.12);color:var(--dsw-alias-state-warn-primary,#a86400)}
.wss-rank-inline .wss-status-error{background:rgba(214,69,69,.12);color:var(--dsw-alias-state-error-primary,#d64545)}
.wss-rank-inline .wss-status-unknown{background:var(--dsw-alias-bg-layer-2,#f0f0f0);color:var(--dsw-alias-label-tertiary,#6b6b6b)}
.wss-hint{margin:0;color:var(--dsw-alias-label-tertiary,#8a929e);font-size:13px;line-height:20px}
.wss-writer-warning{margin:0;color:var(--dsw-alias-state-error-primary,#d64545);font-size:11px;line-height:16px;overflow-wrap:anywhere}
.wss-title-meta{color:var(--dsw-alias-label-tertiary,#6b6b6b);font-size:10px;line-height:16px;white-space:nowrap;min-width:0}
.wss-title-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px;margin-left:auto}
.wss-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.wss-page :focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
@container (max-width:280px){.wss-page .wss-metrics{grid-template-columns:1fr}}
.wss-page :is(button:not(.wss-bar-slot),select,input),.wsl-log-explorer :is(button,select){box-sizing:border-box;min-block-size:28px}
.wss-page :is(button:not(.wss-bar-slot),select),.wsl-search-clear{min-inline-size:24px}
.wss-info{inline-size:28px;block-size:28px}
.wss-title-actions{align-items:center}
.wss-refresh{justify-content:center;line-height:20px}
.wss-seg-btn{min-block-size:28px;line-height:20px}
.wsl-seg button[aria-checked="true"]{box-shadow:0 0 0 1px var(--dsw-alias-border-l2)}
.wsl-search{min-block-size:30px}
.wsl-search-input{font-size:12px;line-height:20px}
.wsl-search-clear{min-block-size:24px}
.wsl-search-feedback{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px}
.wsl-search-feedback button{min-inline-size:24px;min-block-size:28px;flex:none}
.wsl-search-feedback button:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.wsq-result-context{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;overflow-wrap:anywhere}
.wsq-result-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-width:0}
.wsq-result-head .wsq-result-context{flex:1;min-width:0}
@media (pointer:coarse){.wss-page :is(button:not(.wss-bar-slot),select,input),.wsl-log-explorer :is(button,select,input),.wsl-search-clear{min-block-size:36px}.wss-page button:not(.wss-bar-slot),.wsl-search-clear{min-inline-size:32px}}
@media (prefers-reduced-motion:reduce){.wss-progress{animation-duration:6s}}
`.trim()

    if (typeof document !== "undefined") {
      const tag = "dsh-web-search-insights/client.css"
      const existing = document.querySelector(`style[data-plugin-css="${tag}"]`)
      if (existing !== null) {
        // HMR reloads re-run the factory in the same document; refresh the
        // existing stylesheet instead of skipping it, otherwise CSS edits
        // never reach the open page.
        existing.textContent = CSS
      } else {
        const style = document.createElement("style")
        style.dataset.plugin = PKG
        style.dataset.pluginCss = tag
        style.textContent = CSS
        document.head.appendChild(style)
      }
    }

    /** Hostname for a source row's secondary label. */
    function hostOf(url) {
      try {
        return new URL(url).hostname.replace(/^www\./, "")
      } catch {
        return url
      }
    }

    /** Origin favicon as the fallback when the provider supplies no site_icon. */
    function faviconOf(url) {
      try {
        return `${new URL(url).origin}/favicon.ico`
      } catch {
        return ""
      }
    }

    /** External links accept only absolute HTTP(S) URLs, including raw log data. */
    function externalUrl(value) {
      if (typeof value !== "string" || value.trim() === "") return ""
      const candidate = value.trim()
      try {
        const url = new URL(candidate)
        return url.protocol === "http:" || url.protocol === "https:" ? candidate : ""
      } catch {
        return ""
      }
    }

    function ExternalLink({ href, children, ...props }) {
      const url = externalUrl(href)
      return url === ""
        ? h("span", props, children)
        : h("a", { ...props, href: url, target: "_blank", rel: "noreferrer" }, children)
    }

    /** Render sources or fetched pages as a deduplicated Markdown link list. */
    function markdownLinkList(items) {
      const lines = []
      const seen = new Set()
      for (const item of Array.isArray(items) ? items : []) {
        if (item === null || typeof item !== "object") continue
        const url = externalUrl(item.url)
        if (url === "" || seen.has(url)) continue
        const title =
          typeof item.title === "string" && item.title.trim() !== "" ? item.title.trim() : url
        const text = title.replace(/\s+/g, " ").replace(/([\\\[\]])/g, "\\$1")
        const href = /[\s()<>]/.test(url)
          ? `<${url.replace(/</g, "%3C").replace(/>/g, "%3E")}>`
          : url
        seen.add(url)
        lines.push(`- [${text}](${href})`)
      }
      return lines.join("\n")
    }

    /** Copy plain text through the Clipboard API, falling back to a hidden textarea. */
    async function copyPlainText(text) {
      try {
        if (
          typeof navigator !== "undefined" &&
          navigator.clipboard !== undefined &&
          typeof navigator.clipboard.writeText === "function"
        ) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        /* the legacy path below may still work */
      }
      try {
        if (typeof document === "undefined" || typeof document.execCommand !== "function") return false
        const area = document.createElement("textarea")
        area.value = text
        area.setAttribute("readonly", "")
        area.style.position = "fixed"
        area.style.opacity = "0"
        document.body.append(area)
        area.select()
        const copied = document.execCommand("copy") === true
        area.remove()
        return copied
      } catch {
        return false
      }
    }

    /** Small copy-to-clipboard button with transient success/failure feedback. */
    function MarkdownCopyButton({ t, text, labelKey, hintKey, className = "", iconOnly = false }) {
      const [status, setStatus] = React.useState("idle")
      const timerRef = React.useRef(undefined)
      const mountedRef = React.useRef(true)
      React.useEffect(
        () => () => {
          mountedRef.current = false
          clearTimeout(timerRef.current)
        },
        [],
      )
      const onCopy = () => {
        void copyPlainText(text).then((copied) => {
          if (!mountedRef.current) return
          setStatus(copied ? "copied" : "failed")
          clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => {
            if (mountedRef.current) setStatus("idle")
          }, 2000)
        })
      }
      const label =
        status === "copied" ? t("copy.copied") : status === "failed" ? t("copy.failed") : t(labelKey)
      const announcement = status === "copied" ? t("copy.copied") : status === "failed" ? t("copy.failed") : ""
      const icon = h(
        "svg",
        {
          className: "wsl-copy-icon",
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.3",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
        },
        h("rect", { x: "5", y: "5", width: "8", height: "8", rx: "1.5" }),
        h("path", { d: "M11 5V4a1.5 1.5 0 0 0-1.5-1.5h-5A1.5 1.5 0 0 0 3 4v5A1.5 1.5 0 0 0 4.5 10.5H5" }),
      )
      return h(
        React.Fragment,
        null,
        h(
          "button",
          {
            type: "button",
            className: `wsl-copy${iconOnly ? " wsl-copy-icon-button" : ""} ${className}`.trim(),
            title: t(hintKey),
            ...(iconOnly ? { "aria-label": label } : {}),
            onClick: onCopy,
          },
          iconOnly ? icon : label,
        ),
        h(
          "span",
          {
            className: "wsl-sr",
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
          },
          announcement,
        ),
      )
    }

    /** First host letter, used when even the fallback favicon fails to load. */
    function initialOf(url) {
      try {
        return new URL(url).hostname.replace(/^www\./, "").charAt(0).toUpperCase() || "?"
      } catch {
        return "?"
      }
    }

    /** Human label for an icon tooltip. */
    function iconTitle(source, t) {
      const title = source.title || hostOf(source.url)
      // Citation state wins when a source is both cited and fetched; a fetched
      // page with no citation of its own is reported as "may have read".
      const status = source.cited
        ? t("panel.cited")
        : source.fetched === true
          ? t("panel.fetched")
          : t("panel.notCited")
      const score = typeof source.rerankScore === "number" ? ` · score ${source.rerankScore}` : ""
      const authority = typeof source.authority === "string" && source.authority !== "" ? ` · ${source.authority}` : ""
      return `${title} · ${status}${score}${authority}`
    }

    /** Site icon with two graceful fallbacks: provider icon → favicon → initial. */
    function SiteIcon({ source, t }) {
      const [failed, setFailed] = React.useState(false)
      const src = typeof source.icon === "string" && source.icon !== "" ? source.icon : faviconOf(source.url)
      if (src === "" || failed) {
        return h(
          "span",
          { className: "wsl-icon wsl-icon-fallback", title: iconTitle(source, t), "aria-hidden": "true" },
          initialOf(source.url),
        )
      }
      return h("img", {
        className: "wsl-icon",
        src,
        alt: "",
        loading: "lazy",
        referrerPolicy: "no-referrer",
        title: iconTitle(source, t),
        onError: () => setFailed(true),
      })
    }

    /**
     * Pick up to five icons for the turn-tail row: cited sources first, each
     * group ordered by rerank_score descending, then fill from uncited sources.
     */
    function iconSources(entry) {
      const sources = Array.isArray(entry.sources) ? entry.sources : []
      return sources
        .map((source, index) => ({ source, index }))
        .filter(({ source }) => source && typeof source.url === "string" && source.url !== "")
        .sort((left, right) => {
          const cited = Number(right.source.cited) - Number(left.source.cited)
          if (cited !== 0) return cited
          const leftScore = typeof left.source.rerankScore === "number" ? left.source.rerankScore : -Infinity
          const rightScore = typeof right.source.rerankScore === "number" ? right.source.rerankScore : -Infinity
          if (rightScore !== leftScore) return rightScore - leftScore
          return left.index - right.index
        })
        .slice(0, 5)
        .map(({ source }) => source)
    }

    /**
     * Pick up to five fetched-page icons for a fetch-only turn-tail row.
     *
     * These pages came from `web_fetch` rather than a search result, so they
     * carry no provider icon or citation state; `SiteIcon` falls back to the
     * host favicon and then to the host initial. Multiple pages from one host
     * share that favicon, so only the first page per host is kept.
     */
    function fetchIconSources(entry) {
      const fetches = Array.isArray(entry.fetches) ? entry.fetches : []
      const seen = new Set()
      const picked = []
      for (const fetch of fetches) {
        if (!fetch || typeof fetch.url !== "string" || fetch.url === "") continue
        const host = hostOf(fetch.url)
        if (seen.has(host)) continue
        seen.add(host)
        picked.push({ url: fetch.url, title: "", fetched: true })
        if (picked.length === 5) break
      }
      return picked
    }

    /** Small line icon for one compact statistic. */
    function StatIcon({ kind }) {
      const common = {
        className: "wsl-stat-icon",
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.5",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true",
      }
      const paths = {
        link: [
          h("path", { key: 1, d: "M6.5 9.5l3-3" }),
          h("path", { key: 2, d: "M7 5l1.5-1.5a2.5 2.5 0 013.5 3.5L10.5 8.5" }),
          h("path", { key: 3, d: "M9 11l-1.5 1.5a2.5 2.5 0 01-3.5-3.5L5.5 7.5" }),
        ],
        list: [h("path", { key: 1, d: "M3 4.5h10M3 8h10M3 11.5h7" })],
        grid: [
          h("rect", { key: 1, x: "3", y: "3", width: "4", height: "4", rx: "1" }),
          h("rect", { key: 2, x: "9", y: "3", width: "4", height: "4", rx: "1" }),
          h("rect", { key: 3, x: "3", y: "9", width: "4", height: "4", rx: "1" }),
          h("rect", { key: 4, x: "9", y: "9", width: "4", height: "4", rx: "1" }),
        ],
        search: [
          h("circle", { key: 1, cx: "6.5", cy: "6.5", r: "3.5" }),
          h("path", { key: 2, d: "M9 9l4 4" }),
        ],
        repeat: [h("path", { key: 1, d: "M4 6.5h8l-2-2M12 9.5H4l2 2" })],
        page: [
          h("path", { key: 1, d: "M4 2.5h5l3 3v8H4z" }),
          h("path", { key: 2, d: "M9 2.5v3h3M8 8v3M6.5 9.5L8 11l1.5-1.5" }),
        ],
        target: [
          h("circle", { key: 1, cx: "8", cy: "8", r: "4.5" }),
          h("circle", { key: 2, cx: "8", cy: "8", r: "1.5", fill: "currentColor", stroke: "none" }),
        ],
        eye: [
          h("path", { key: 1, d: "M1.8 8s2.2-3.5 6.2-3.5S14.2 8 14.2 8s-2.2 3.5-6.2 3.5S1.8 8 1.8 8z" }),
          h("circle", { key: 2, cx: "8", cy: "8", r: "1.7" }),
        ],
        warn: [
          h("path", { key: 1, d: "M8 2.2l6 10.6H2z" }),
          h("path", { key: 2, d: "M8 6v3.2" }),
          h("path", { key: 3, d: "M8 11.3v.2" }),
        ],
      }
      return h("svg", common, paths[kind] ?? [])
    }

    /** One compact "icon + count" statistic; `title`, when given, is its accessible text. */
    function Stat({ kind, count, title }) {
      return h(
        "span",
        { className: "wsl-stat" },
        h(
          "span",
          { className: "wsl-stat-visual", "aria-hidden": "true" },
          h(StatIcon, { kind }),
          h("span", { className: "wsl-stat-count" }, String(count)),
        ),
        title !== undefined ? h("span", { className: "wsl-sr" }, title) : null,
      )
    }

    /** Compact fetch outcome: check/x icon plus the numeric HTTP status code. */
    function FetchStatus({ statusCode, t }) {
      const ok = statusCode >= 200 && statusCode < 400
      const label = ok
        ? t("panel.httpSuccess", { code: statusCode })
        : t("panel.httpFailure", { code: statusCode })
      return h(
        "span",
        {
          className: `wsl-fetch-status ${ok ? "wsl-fetch-ok" : "wsl-fetch-err"}`,
          title: label,
        },
        h(
          "svg",
          {
            viewBox: "0 0 12 12",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "1.8",
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": "true",
          },
          ok
            ? h("path", { d: "M2.5 6.2l2.2 2.2 4.8-5" })
            : h("path", { d: "M3 3l6 6M9 3L3 9" }),
        ),
        h("span", { "aria-hidden": "true" }, String(statusCode)),
        h("span", { className: "wsl-sr" }, label),
      )
    }

    /** One fetched page row, shared by the flat and domain-grouped renderings. */
    function FetchRow({ fetch, t }) {
      return h(
        "li",
        { className: "wsl-fetch" },
        h(ExternalLink, { href: fetch.url, title: fetch.url }, fetch.url),
        fetch.failed === true && typeof fetch.error === "string" && fetch.error !== ""
          ? h("span", { className: "wsl-fetch-reason", title: fetch.error }, fetch.error)
          : null,
        fetch.failed === true
          ? h(
              "span",
              { className: "wsl-fetch-status wsl-fetch-err", title: t("panel.fetchFailed") },
              t("panel.fetchFailed"),
            )
          : typeof fetch.statusCode === "number"
            ? h(FetchStatus, { statusCode: fetch.statusCode, t })
            : null,
        typeof fetch.durationMs === "number" && Number.isFinite(fetch.durationMs)
          ? h(
              "span",
              { className: "wsl-fetch-time", title: t("panel.fetchTime", { ms: Math.round(fetch.durationMs) }) },
              t("panel.fetchTime", { ms: Math.round(fetch.durationMs) }),
            )
          : null,
      )
    }

    /** Source filters offered above the panel body. */
    const SOURCE_FILTERS = ["all", "cited", "uncited", "fetched", "failed"]

    /** Locale key for one filter kind (`all` → `panel.filterAll`). */
    function filterLabelKey(kind) {
      return `panel.filter${kind[0].toUpperCase()}${kind.slice(1)}`
    }

    /**
     * Arrow/Home/End navigation for a segmented radio group. Selecting from
     * the keyboard also activates the option, matching native radio groups.
     */
    function radioKeyDown(event) {
      const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"]
      if (!keys.includes(event.key)) return
      const buttons = Array.from(
        event.currentTarget.parentElement?.querySelectorAll('[role="radio"]') ?? [],
      )
      if (buttons.length === 0) return
      event.preventDefault()
      const current = buttons.indexOf(event.currentTarget)
      let next = current
      if (event.key === "Home") next = 0
      else if (event.key === "End") next = buttons.length - 1
      else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        next = (current + 1) % buttons.length
      } else {
        next = (current - 1 + buttons.length) % buttons.length
      }
      const target = buttons[next]
      target.focus()
      target.click()
    }

    /** Horizontal roving focus for the statistics view tabs. */
    function tabKeyDown(event) {
      const keys = ["ArrowRight", "ArrowLeft", "Home", "End"]
      if (!keys.includes(event.key)) return
      const buttons = Array.from(
        event.currentTarget.parentElement?.querySelectorAll('[role="tab"]') ?? [],
      )
      if (buttons.length === 0) return
      event.preventDefault()
      const current = buttons.indexOf(event.currentTarget)
      let next
      if (event.key === "Home") next = 0
      else if (event.key === "End") next = buttons.length - 1
      else if (event.key === "ArrowRight") next = (current + 1) % buttons.length
      else next = (current - 1 + buttons.length) % buttons.length
      const target = buttons[next]
      target.focus()
      target.click()
    }

    /** Apply one source filter without reordering the list. */
    function filterSources(sources, filter) {
      if (filter === "cited") return sources.filter((source) => source.cited === true)
      if (filter === "uncited") return sources.filter((source) => source.cited !== true)
      if (filter === "fetched") return sources.filter((source) => source.fetched === true)
      if (filter === "failed") return sources.filter((source) => source.failed === true)
      return sources
    }

    /** Keep session-level matching and each turn's displayed rows in sync. */
    function matchingTurnRows(entry, filter, searchQuery) {
      const needle = searchQuery.trim().toLowerCase()
      const queryMatch = (entry.queries ?? []).join(" ").toLowerCase().includes(needle)
      const matches = (row) => needle === "" || queryMatch ||
        `${row.title ?? ""} ${row.url ?? ""} ${hostOf(row.url)}`.toLowerCase().includes(needle)
      const sources = filterSources(Array.isArray(entry.sources) ? entry.sources : [], filter).filter(matches)
      const fetches = filter === "cited" ? [] : [
        ...(entry.fetches ?? []).map((row) => ({ ...row, failed: false })),
        ...(entry.failedFetches ?? []).map((row) => ({ ...row, failed: true })),
      ].filter((row) => filter !== "failed" || row.failed === true).filter(matches)
      return { sources, fetches }
    }

    /** Group sources by host, preserving first-appearance order. */
    function groupSourcesByHost(sources) {
      const groups = new Map()
      for (const source of sources) {
        const host = hostOf(source.url)
        if (!groups.has(host)) groups.set(host, [])
        groups.get(host).push(source)
      }
      return [...groups.entries()]
    }

    /** One source row, shared by the flat and grouped renderings. */
    function SourceRow({ source, t }) {
      const stateClass =
        source.cited && source.fetched
          ? " wsl-source-both"
          : source.cited
            ? " wsl-source-cited"
            : source.fetched
              ? " wsl-source-fetched"
              : ""
      const iconLabel = iconTitle(source, t)
      return h(
        "li",
        { className: `wsl-source${stateClass}` },
        h(
          "span",
          {
            className: "wsl-source-icon",
            role: "img",
            "aria-label": iconLabel,
            title: iconLabel,
          },
          h(SiteIcon, { source, t }),
          source.cited
            ? h(
                "span",
                { className: "wsl-source-badge wsl-source-badge-cited", "aria-hidden": "true" },
                "@",
              )
            : null,
          source.fetched
            ? h(
                "span",
                { className: "wsl-source-badge wsl-source-badge-fetched", "aria-hidden": "true" },
                h(StatIcon, { kind: "eye" }),
              )
            : null,
        ),
        h(
          "div",
          { className: "wsl-source-main" },
          h(
            ExternalLink,
            {
              className: "wsl-source-title",
              href: source.url,
              title: source.title ? `${source.title} — ${source.url}` : source.url,
            },
            source.title || hostOf(source.url),
          ),
          h("span", { className: "wsl-source-host", title: hostOf(source.url) }, hostOf(source.url)),
        ),
      )
    }

    /** Prefer the paint-blocking effect so unfolded chips never flash. */
    const useMeasureEffect = React.useLayoutEffect ?? React.useEffect

    /**
     * Fit the keyword chips and the "+N" pill into the first two rows.
     * Returns how many chips to keep before folding the rest, or
     * `overflow: false` when every chip already fits in two rows.
     */
    function queryLayoutOf(list, probe) {
      const chips = Array.from(list.querySelectorAll("[data-query-chip]"))
      if (chips.length === 0) return { overflow: false, visible: 0, hidden: 0 }
      const rows = []
      for (let index = 0; index < chips.length; index += 1) {
        const top = chips[index].offsetTop
        if (rows.length === 0 || top > rows[rows.length - 1].top) rows.push({ top, start: index })
      }
      if (rows.length <= PANEL_QUERY_ROWS) return { overflow: false, visible: chips.length, hidden: 0 }

      const listRect = list.getBoundingClientRect()
      const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 5
      const pillWidth = probe === null ? 0 : probe.getBoundingClientRect().width
      const lastRowStart = rows[PANEL_QUERY_ROWS - 1].start
      let visible = rows[PANEL_QUERY_ROWS].start
      // Drop trailing last-row chips until the pill fits on that row;
      // stopping at lastRowStart lets the pill start the last row instead.
      while (visible > lastRowStart) {
        const lastRect = chips[visible - 1].getBoundingClientRect()
        if (listRect.right - lastRect.right >= pillWidth + gap + 4) break
        visible -= 1
      }
      return { overflow: true, visible, hidden: chips.length - visible }
    }

    /** One turn's card: counters, keywords, sources, and fetched pages. */
    function TurnCard({
      entry,
      turn,
      t,
      filter = "all",
      groupMode = "flat",
      searchQuery = "",
      collapsible = false,
    }) {
      const queries = Array.isArray(entry.queries) ? entry.queries : []
      const queryKey = queries.join("\u0000")
      const measureList = React.useRef(null)
      const measureProbe = React.useRef(null)
      const [measureState, setMeasureState] = React.useState("idle")
      const [queriesExpanded, setQueriesExpanded] = React.useState(false)
      const [queryLayout, setQueryLayout] = React.useState("unmeasured")
      // Numeric state keeps the real-React behavior without colliding with the
      // structural tests' `useState(false)` override for keyword folding.
      const [collapsedState, setCollapsedState] = React.useState(0)
      const collapsed = collapsible && collapsedState === 1
      const bodyId = `wsl-turn-body-${turn}`
      const toggleCollapsed = () => setCollapsedState((value) => (value === 0 ? 1 : 0))
      // Mount the hidden measuring list first; tests and non-DOM renders keep
      // seeing only the real list.
      useMeasureEffect(() => {
        setMeasureState("ready")
      }, [])
      useMeasureEffect(() => {
        const list = measureList.current
        if (measureState !== "ready" || list === null || typeof ResizeObserver === "undefined") return undefined
        const measure = () => {
          const next = queryLayoutOf(list, measureProbe.current)
          setQueryLayout((previous) =>
            previous !== "unmeasured" &&
            previous.overflow === next.overflow &&
            previous.visible === next.visible &&
            previous.hidden === next.hidden
              ? previous
              : next,
          )
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(list)
        return () => observer.disconnect()
      }, [measureState, queryKey])
      const canMeasure = measureState === "ready"
      const layout = queryLayout === "unmeasured" ? null : queryLayout
      const folded = layout !== null && layout.overflow
      const shownQueries = folded && !queriesExpanded ? queries.slice(0, layout.visible) : queries
      const fetchCount = typeof entry.fetchCount === "number" ? entry.fetchCount : 0
      const failedFetchCount = entry.failedFetchCount ?? 0
      const fetchOnly = entry.searchCalls === 0 && entry.cited === 0
      const headerStats = [
        { kind: "link", count: entry.cited },
        { kind: "target", count: entry.local },
        { kind: "list", count: entry.returned },
      ].filter((item) => item.count > 0)
      const turnSummary = t("panel.turnSummary", {
        cited: entry.cited,
        local: entry.local,
        returned: entry.returned,
      })
      const allSources = Array.isArray(entry.sources) ? entry.sources : []
      const needle = searchQuery.trim().toLowerCase()
      const { sources, fetches: visibleFetchRows } = matchingTurnRows(entry, filter, searchQuery)
      const filteredOut = allSources.length - sources.length
      const allFetches = Array.isArray(entry.fetches) ? entry.fetches : []
      const failedFetches = Array.isArray(entry.failedFetches) ? entry.failedFetches : []
      const allFetchRows = [
        ...allFetches.map((fetch) => ({ ...fetch, failed: false })),
        ...failedFetches.map((fetch) => ({ ...fetch, failed: true })),
      ]
      const compact =
        entry.searchCalls === 0 &&
        fetchCount === 0 &&
        failedFetchCount === 0 &&
        allSources.length === 0 &&
        queries.length === 0
      if (compact) {
        return h(
          "section",
          { className: "wsl-card wsl-card-compact", "data-turn": turn },
          h("h3", { className: "wsl-card-title", tabIndex: -1 }, t("panel.turnLabel", { turn })),
          h(
            "span",
            { className: "wsl-muted wsl-card-compact-text", title: turnSummary },
            entry.cited > 0 ? t("panel.citedOnly", { count: entry.cited }) : t("panel.noActivity"),
          ),
        )
      }
      // Direct fetches are excluded by the cited-search-source filter.
      const hiddenFetches = allFetchRows.length - visibleFetchRows.length
      const fetchGroups = groupMode === "domain" ? groupSourcesByHost(visibleFetchRows) : null
      const shown = allSources.length
      const hidden = typeof entry.sourceCount === 'number' ? Math.max(0, entry.sourceCount - shown) : 0
      const sourceList =
        groupMode === "domain"
          ? h(
              "ul",
              { className: "wsl-sources", role: "list" },
              groupSourcesByHost(sources).map(([host, items]) =>
                h(
                  "li",
                  { className: "wsl-group", key: host },
                  h(
                    "h4",
                    { className: "wsl-group-head" },
                    h("span", null, host),
                    h(
                      "span",
                      { className: "wsl-muted" },
                      t("panel.groupCount", {
                        count: items.length,
                        cited: items.filter((source) => source.cited === true).length,
                      }),
                    ),
                  ),
                  h(
                    "ul",
                    { className: "wsl-group-sources", role: "list" },
                    items.map((source, index) =>
                      h(SourceRow, {
                        key: `${index}:${source.url}`,
                        source,
                        t,
                      }),
                    ),
                  ),
                ),
              ),
            )
          : h(
              "ul",
              { className: "wsl-sources", role: "list" },
              sources.map((source, index) =>
                h(SourceRow, { key: `${index}:${source.url}`, source, t }),
              ),
            )
      return h(
        "section",
        { className: "wsl-card", "data-turn": turn },
        h(
          "div",
          { className: "wsl-card-head" },
          h(
            "div",
            {
              className: collapsible
                ? "wsl-card-head-lead wsl-card-head-lead-toggle"
                : "wsl-card-head-lead",
              ...(collapsible
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-expanded": collapsed ? "false" : "true",
                    "aria-controls": bodyId,
                    onClick: toggleCollapsed,
                    onKeyDown: (event) => {
                      if (event.key !== "Enter" && event.key !== " ") return
                      event.preventDefault()
                      toggleCollapsed()
                    },
                  }
                : {}),
            },
            h("h3", { className: "wsl-card-title", tabIndex: -1 }, t("panel.turnLabel", { turn })),
            h(
              "span",
              { className: "wsl-muted" },
              fetchOnly
                ? fetchCount > 0
                  ? t("panel.fetches", { count: fetchCount })
                  : t("panel.fetchFailedCount", { count: failedFetchCount })
                : t("panel.searches", { count: entry.searchCalls }),
            ),
          ),
          h(
            "div",
            { className: "wsl-card-tail" },
            headerStats.length > 0
              ? h(
                  "div",
                  { className: "wsl-stats", title: turnSummary },
                  h("span", { className: "wsl-sr" }, turnSummary),
                  headerStats.map((item) => h(Stat, { key: item.kind, kind: item.kind, count: item.count })),
                )
              : null,
            sources.length > 0
              ? h(MarkdownCopyButton, {
                  t,
                  text: markdownLinkList(sources),
                  labelKey: "copy.sources",
                  hintKey: "copy.sourcesHint",
                  iconOnly: true,
                })
              : null,
            collapsible
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "wsl-card-toggle",
                    "aria-expanded": collapsed ? "false" : "true",
                    "aria-controls": bodyId,
                    title: collapsed ? t("panel.expandTurn") : t("panel.collapseTurn"),
                    "aria-label": collapsed ? t("panel.expandTurn") : t("panel.collapseTurn"),
                    onClick: toggleCollapsed,
                  },
                  h(
                    "svg",
                    {
                      className: "wsl-card-toggle-icon",
                      viewBox: "0 0 16 16",
                      fill: "none",
                      stroke: "currentColor",
                      strokeWidth: "1.5",
                      strokeLinecap: "round",
                      strokeLinejoin: "round",
                      "aria-hidden": "true",
                    },
                    h("path", { d: collapsed ? "M6 4l4 4-4 4" : "M4 6l4 4 4-4" }),
                  ),
                )
              : null,
          ),
        ),
        h(
          "div",
          { className: "wsl-card-body", id: bodyId, hidden: collapsed },
          queries.length > 0
          ? h(
              "div",
              { className: "wsl-queries-block" },
              canMeasure
                ? h(
                    "div",
                    {
                      ref: measureList,
                      className: "wsl-queries wsl-queries-measure",
                      "aria-hidden": "true",
                    },
                    queries.map((query, index) =>
                      h(
                        "span",
                        {
                          className: "wsl-chip",
                          key: `measure:${index}:${query}`,
                          title: query,
                          "data-query-chip": "true",
                        },
                        query,
                      ),
                    ),
                    h(
                      "span",
                      {
                        ref: measureProbe,
                        className: "wsl-queries-toggle wsl-queries-probe",
                        "aria-hidden": "true",
                      },
                      `+${queries.length}`,
                    ),
                  )
                : null,
              h(
                "div",
                { className: "wsl-queries" },
                shownQueries.map((query, index) =>
                  h("span", { className: "wsl-chip", key: `${index}:${query}`, title: query }, query),
                ),
                folded
                  ? h(
                      "button",
                      {
                        // One stable element: expanding must not replace the
                        // focused button with a new node and drop focus.
                        key: "queries-toggle",
                        type: "button",
                        className: "wsl-queries-toggle",
                        "aria-expanded": queriesExpanded ? "true" : "false",
                        title: queriesExpanded
                          ? undefined
                          : t("panel.moreQueries", { count: layout.hidden }),
                        "aria-label": queriesExpanded
                          ? undefined
                          : t("panel.moreQueries", { count: layout.hidden }),
                        onClick: () => setQueriesExpanded((value) => !value),
                      },
                      queriesExpanded ? t("panel.collapseQueries") : `+${layout.hidden}`,
                    )
                  : null,
              ),
            )
          : null,
        sources.length > 0 ? sourceList : null,
        needle !== "" && sources.length === 0 && visibleFetchRows.length === 0
          ? h("div", { className: "wsl-empty" }, t("panel.noMatches"))
          : null,
        filteredOut > 0
          ? h("div", { className: "wsl-muted" }, t("panel.filteredOut", { count: filteredOut }))
          : null,
        hidden > 0 ? h("div", { className: "wsl-muted" }, t("panel.moreSources", { count: hidden })) : null,
        visibleFetchRows.length > 0
          ? h(
              "div",
              { className: "wsl-fetches" },
              h("div", { className: "wsl-muted" }, t("panel.fetchesTitle")),
              h(
                "ul",
                { className: "wsl-fetch-list", role: "list" },
                fetchGroups
                  ? fetchGroups.map(([host, items]) =>
                      h(
                        "li",
                        { className: "wsl-fetch-group", key: host },
                        h(
                          "h4",
                          { className: "wsl-fetch-group-head" },
                          h("span", null, host),
                          h(
                            "span",
                            { className: "wsl-muted" },
                            t(
                              items.some((item) => item.failed === true)
                                ? "panel.fetchGroupCount"
                                : "panel.fetches",
                              { count: items.length },
                            ),
                          ),
                        ),
                        h(
                          "ul",
                          { className: "wsl-fetch-group-sources", role: "list" },
                          items.map((fetch, index) =>
                            h(FetchRow, { key: `${index}:${fetch.url}`, fetch, t }),
                          ),
                        ),
                      ),
                    )
                  : visibleFetchRows.map((fetch, index) =>
                      h(FetchRow, { key: `${index}:${fetch.url}`, fetch, t }),
                    ),
              ),
            )
          : null,
        hiddenFetches > 0
          ? h("div", { className: "wsl-muted" }, t("panel.fetchesFilteredOut", { count: hiddenFetches }))
          : null,
        ),
      )
    }

    /** Compact placeholder for a turn that has no network activity. */
    function MissingTurnCard({ turn, t }) {
      return h(
        "section",
        { className: "wsl-card wsl-card-compact wsl-card-missing", "data-turn": turn },
        h("h3", { className: "wsl-card-title", tabIndex: -1 }, t("panel.turnLabel", { turn })),
        h("span", { className: "wsl-muted wsl-card-compact-text" }, t("panel.noNetworkRecord")),
      )
    }

    /** Entry row appended after each completed answer in the Chat view. */
    function EntryRow(props) {
      const { turn, useProjection, t, openPanel } = props
      const turnKey = String(turn.turn)
      const entry = useProjection(PROJECTION_KEY, (value) => {
        if (value === undefined || value === null || value.v !== 1) return null
        return value.turns[turnKey] ?? null
      })
      const sessionCited = useProjection(PROJECTION_KEY, (value) =>
        value !== undefined && value !== null && value.v === 1 ? value.session.cited : null,
      )
      const fetchEntry = React.useSyncExternalStore(subscribeFetchEntry, getFetchEntryEnabled)
      if (entry === null || sessionCited === null) return null

      const fetchCount = typeof entry.fetchCount === "number" ? entry.fetchCount : 0
      const failedFetchCount = typeof entry.failedFetchCount === "number" ? entry.failedFetchCount : 0
      const searchActivity = entry.searchCalls > 0 || entry.cited > 0
      // A turn that only fetched pages is still a networked answer: keep its
      // entry so the fetched-page list stays reachable. Only turns with no
      // search, no citation, and no fetch activity stay invisible; the
      // settings switch can hide fetch-only entries on top of that.
      if (!searchActivity && fetchCount === 0 && failedFetchCount === 0) return null
      if (!searchActivity && fetchEntry === false) return null

      const parts = searchActivity
        ? [t("entry.cited", { count: entry.cited }), t("entry.session", { count: sessionCited })]
        : []
      if (!searchActivity) {
        if (fetchCount > 0) parts.push(t("entry.fetched", { count: fetchCount }))
        if (failedFetchCount > 0) parts.push(t("entry.fetchFailed", { count: failedFetchCount }))
      }
      if (searchActivity && entry.cited === 0 && entry.searchCalls > 0) {
        parts.push(t("entry.returned", { count: entry.returned }))
      }
      if (searchActivity && fetchCount > 0) {
        parts.push(t("entry.fetched", { count: fetchCount }))
      }
      if (searchActivity && failedFetchCount > 0) {
        parts.push(t("entry.fetchFailed", { count: failedFetchCount }))
      }
      const sources = searchActivity ? iconSources(entry) : fetchIconSources(entry)
      const allSourceItems = Array.isArray(entry.sources) ? entry.sources : []
      const citedSourceItems = allSourceItems.filter(
        (source) => source !== null && typeof source === "object" && source.cited === true,
      )
      const copyText = markdownLinkList(
        searchActivity
          ? citedSourceItems.length > 0
            ? citedSourceItems
            : allSourceItems
          : Array.isArray(entry.fetches)
            ? entry.fetches
            : [],
      )
      return h(
        "div",
        { className: "wsl-entry-wrap" },
        h(
          "button",
          {
            type: "button",
            className: "wsl-entry",
            title: searchActivity
              ? t("entry.tooltip", { local: entry.local })
              : t("entry.tooltipFetched"),
            "aria-label": `${parts.join(" · ")} · ${t("panel.openHint")}`,
            onClick: () => openPanel(turn.turn),
          },
          h(
            "span",
            { className: "wsl-entry-icons" },
            sources.map((source, index) =>
              h(SiteIcon, { key: `${index}:${source.url}`, source, t }),
            ),
          ),
          h("span", { className: "wsl-entry-text", title: parts.join(" · ") }, parts.join(" · ")),
          h("span", { className: "wsl-entry-action" }, t("entry.open")),
        ),
        copyText === ""
          ? null
          : h(MarkdownCopyButton, {
              t,
              text: copyText,
              labelKey: "copy.sources",
              hintKey: "copy.sourcesHint",
              className: "wsl-entry-copy",
            }),
      )
    }

    /**
     * Newest turn that has network activity. The projection only keeps rows
     * for turns that searched or fetched, so the highest key is the newest one.
     * @param {any} stats - `webSearchInsights` projection value.
     * @returns {{ turn: number, entry: any } | undefined} newest live turn.
     */
    function latestLiveTurn(stats) {
      if (stats === null || stats === undefined || stats.v !== 1) return undefined
      const keys = Object.keys(stats.turns ?? {}).sort((left, right) => Number(right) - Number(left))
      if (keys.length === 0) return undefined
      return { turn: Number(keys[0]), entry: stats.turns[keys[0]] }
    }

    /** Current open turn of a client session, from its committed event window. */
    function runningTurnOf(binding) {
      try {
        const entries = binding?.session?.eventSource?.getSnapshot?.()?.entries
        if (!Array.isArray(entries)) return undefined
        let turn
        for (const entry of entries) {
          const event = entry?.event
          if (event?.type === "turn/start" && typeof event.data?.turn === "number") {
            turn = event.data.turn
          } else if (event?.type === "turn/end" && event.data?.turn === turn) {
            turn = undefined
          }
        }
        return turn
      } catch {
        return undefined
      }
    }

    /**
     * One live activity row while this turn is searching. It disappears once
     * the turn settles, leaving the static section as the completed-data view.
     */
    function searchActivityItem(binding, stats, t, openPanel) {
      if (binding === undefined) return undefined
      const snapshot = binding.session?.getSnapshot?.()
      if (snapshot?.running !== true) return undefined
      const turn = runningTurnOf(binding)
      if (turn === undefined) return undefined
      const latest = latestLiveTurn(stats)
      if (latest === undefined || latest.turn !== turn) return undefined
      const entry = latest.entry
      const searches = entry.searchCalls ?? 0
      const returned = entry.returned ?? 0
      const cited = entry.cited ?? 0
      const fetched = entry.fetchCount ?? 0
      if (searches === 0 && returned === 0 && fetched === 0) return undefined
      const parts = []
      if (searches > 1) parts.push(t("activity.searches", { count: searches }))
      if (returned > 0) parts.push(t("activity.returned", { count: returned }))
      if (cited > 0) parts.push(t("activity.cited", { count: cited }))
      if (fetched > 0) parts.push(t("activity.fetched", { count: fetched }))
      return {
        id: "searching",
        status: "running",
        text: [t("panel.liveTurn", { turn }), ...parts].join(" · "),
        action: { kind: "goto", onClick: () => openPanel(turn) },
        details: { title: t("activity.title"), statusText: t("activity.running") },
      }
    }

    /**
     * Localized metric fragments for one turn. Shared by the sidebar strip and
     * the session-panel section so both read the same numbers.
     */
    function liveMetricParts(entry, t) {
      const parts = []
      const searches = entry.searchCalls ?? 0
      if (searches > 0) {
        parts.push(t("panel.liveSearches", { count: searches }))
        parts.push(t("panel.liveReturned", { count: entry.returned ?? 0 }))
        parts.push(t("panel.liveCited", { count: entry.cited ?? 0 }))
      }
      if ((entry.fetchCount ?? 0) > 0) {
        parts.push(t("panel.liveFetched", { count: entry.fetchCount }))
      }
      if ((entry.failedFetchCount ?? 0) > 0) {
        parts.push(t("panel.liveFetchFailed", { count: entry.failedFetchCount }))
      }
      return parts
    }

    /** Structured icon counters for the sidebar live strip. */
    function liveStatItems(entry) {
      const items = []
      const searches = entry.searchCalls ?? 0
      if (searches > 0) {
        items.push(
          { kind: "search", count: searches, labelKey: "panel.liveSearches" },
          { kind: "list", count: entry.returned ?? 0, labelKey: "panel.liveReturned" },
          { kind: "link", count: entry.cited ?? 0, labelKey: "panel.liveCited" },
        )
      }
      if ((entry.fetchCount ?? 0) > 0) {
        items.push({ kind: "page", count: entry.fetchCount, labelKey: "panel.liveFetched" })
      }
      if ((entry.failedFetchCount ?? 0) > 0) {
        items.push({ kind: "warn", count: entry.failedFetchCount, labelKey: "panel.liveFetchFailed" })
      }
      return items
    }

    /** Newest keyword of one turn, folded to a short label. */
    function liveQueryLabel(entry, t) {
      const queries = entry !== undefined && Array.isArray(entry.queries) ? entry.queries : []
      if (queries.length === 0) return ""
      return queries.length > 1
        ? t("panel.liveQueryMore", { query: queries[0], count: queries.length })
        : t("panel.liveQuery", { query: queries[0] })
    }

    /**
     * Compact view of a session's full `webSearchInsights` wire value. The
     * session list already carries this project's summary value, so row-level
     * surfaces can read it without binding or retaining the Session.
     */
    /** List-carried search projection value for one Session (visible or hidden). */
    function sessionSearchValue(state, sessionId) {
      return (
        state?.projectionsBySession?.[sessionId]?.values?.[PROJECTION_KEY] ??
        state?.byId?.[sessionId]?.projectionValues?.[PROJECTION_KEY]
      )
    }

    function searchSummaryOf(value) {
      if (value === null || value === undefined || value.v !== 1) return undefined
      const turns = value.turns ?? {}
      const keys = Object.keys(turns)
      const turn =
        typeof value.latestTurn === "number"
          ? value.latestTurn
          : keys.length > 0
            ? Math.max(...keys.map(Number))
            : undefined
      const latest = turn === undefined ? undefined : turns[String(turn)]
      if (latest === undefined) return undefined
      return { session: value.session ?? {}, latest, turn }
    }

    const EMPTY_TURNS = []
    const sessionTurnsCache = new WeakMap()

    /** Turn numbers present in a loaded Session event window. */
    function sessionTurnNumbersOf(binding) {
      try {
        const entries = binding?.session?.eventSource?.getSnapshot?.()?.entries
        if (!Array.isArray(entries)) return EMPTY_TURNS
        const cached = sessionTurnsCache.get(entries)
        if (cached !== undefined) return cached
        const seen = new Set()
        const turns = []
        for (const entry of entries) {
          const event = entry?.event
          if (
            event?.type === "turn/start" &&
            typeof event.data?.turn === "number" &&
            !seen.has(event.data.turn)
          ) {
            seen.add(event.data.turn)
            turns.push(event.data.turn)
          }
        }
        turns.sort((left, right) => right - left)
        sessionTurnsCache.set(entries, turns)
        return turns
      } catch {
        return EMPTY_TURNS
      }
    }

    /** Subscribe a panel to the Session's turn/start events. */
    function useSessionTurnNumbers(ctx, sessionId) {
      const subscribe = React.useCallback(
        (notify) => {
          try {
            const binding = ctx.get?.("sessions")?.binding(sessionId)
            return binding?.session?.eventSource?.subscribe?.(notify) ?? (() => {})
          } catch {
            return () => {}
          }
        },
        [ctx, sessionId],
      )
      const snapshot = React.useCallback(() => {
        try {
          return sessionTurnNumbersOf(ctx.get?.("sessions")?.binding(sessionId))
        } catch {
          return EMPTY_TURNS
        }
      }, [ctx, sessionId])
      return React.useSyncExternalStore(subscribe, snapshot)
    }

    /**
     * Session ids below `rootId`: parentId links plus the parent-owned
     * subagent/side-chat catalogs (subagent Sessions stay out of the visible
     * workspace list, so parentId alone is not enough).
     */
    function descendantSessionIds(byId, projectionsBySession, rootId) {
      const children = new Map()
      for (const row of Object.values(byId ?? {})) {
        if (row === null || typeof row !== "object" || typeof row.parentId !== "string") continue
        const list = children.get(row.parentId) ?? []
        list.push(row.id)
        children.set(row.parentId, list)
      }
      const catalogOf = (id) => {
        const values = projectionsBySession?.[id]?.values ?? {}
        const ids = []
        for (const key of ["subagentCatalog", "sidechatCatalog"]) {
          const catalog = values[key]
          if (!Array.isArray(catalog)) continue
          for (const entry of catalog) {
            if (entry !== null && typeof entry === "object" && typeof entry.id === "string") {
              ids.push(entry.id)
            }
          }
        }
        return ids
      }
      const visited = new Set([rootId])
      const queue = [...(children.get(rootId) ?? []), ...catalogOf(rootId)]
      const ids = []
      while (queue.length > 0) {
        const id = queue.shift()
        if (visited.has(id)) continue
        visited.add(id)
        ids.push(id)
        queue.push(...(children.get(id) ?? []), ...catalogOf(id))
      }
      return ids
    }

    /** Unread citation badge in the Session row's trailing icon seat. */
    function SearchRowBadge({ sessionId, useSessionStatus, useSessions, t }) {
      const status = useSessionStatus((statuses) =>
        typeof statuses?.get === "function" ? statuses.get(sessionId) : statuses?.[sessionId],
      )
      const value = useSessions((state) => sessionSearchValue(state, sessionId))
      const summary = searchSummaryOf(value)
      if (status?.completionUnread !== true || summary === undefined) return null
      const cited = summary.latest.cited ?? 0
      const returned = summary.latest.returned ?? 0
      if (cited === 0) return null
      const label = t("rowBadge.title", { count: cited, sources: returned })
      return h(
        "span",
        { className: "wsi-row-badge", title: label, "aria-label": label },
        h(StatIcon, { kind: "search" }),
        h("span", { className: "wsi-row-badge-count" }, String(cited)),
      )
    }

    /** Search line in the Session row's hover card. */
    function SearchRowHover({ sessionId, useSessions, t }) {
      const value = useSessions((state) => sessionSearchValue(state, sessionId))
      const summary = searchSummaryOf(value)
      if (summary === undefined) return null
      const cited = summary.latest.cited ?? 0
      const returned = summary.latest.returned ?? 0
      if (cited === 0 && returned === 0) return null
      return h(
        "div",
        { className: "wsi-hover-row" },
        t("rowHover.summary", { cited, sources: returned }),
      )
    }

    /**
     * Session-panel section that follows the Context section, so the live
     * search summary sits where the reader already looks for environment and
     * token context. Renders nothing until the session has a networked turn.
     */
    function AsideSection({
      t,
      sessionId,
      useProjection,
      useSessions = () => undefined,
      openPanel,
      openSession,
      dismissOverlay,
    }) {
      const stats = useProjection(PROJECTION_KEY)
      const list = useSessions((state) => state)
      const [relatedOpen, setRelatedOpen] = React.useState(false)
      const live = latestLiveTurn(stats)
      const running = list === undefined ? true : list.byId?.[sessionId]?.running === true
      const childRows = []
      for (const id of descendantSessionIds(list?.byId, list?.projectionsBySession, sessionId)) {
        const summary = searchSummaryOf(sessionSearchValue(list, id))
        if (summary === undefined) continue
        childRows.push({
          id,
          title: list?.byId?.[id]?.displayTitle ?? id,
          running: list?.byId?.[id]?.running === true,
          summary,
        })
      }
      if (live === undefined && childRows.length === 0) return null
      const queries = live === undefined || !Array.isArray(live.entry.queries) ? [] : live.entry.queries
      const queryLabel = live === undefined ? "" : liveQueryLabel(live.entry, t)
      const session = stats?.session ?? {}
      const latestValues =
        live === undefined
          ? [0, 0, 0, 0]
          : [
              live.entry.searchCalls ?? 0,
              live.entry.returned ?? 0,
              live.entry.cited ?? 0,
              live.entry.fetchCount ?? 0,
            ]
      const sessionValues =
        live === undefined
          ? [0, 0, 0, 0]
          : [
              session.searches ?? 0,
              session.returned ?? 0,
              session.cited ?? 0,
              session.fetched ?? 0,
            ]
      const latestFailures = [0, 0, 0, live === undefined ? 0 : live.entry.failedFetchCount ?? 0]
      const sessionFailures = [0, 0, 0, live === undefined ? 0 : session.fetchFailed ?? 0]
      const childTotals = childRows.reduce(
        (total, row) => {
          const counts = row.summary.session
          total.searches += counts.searches ?? 0
          total.returned += counts.returned ?? 0
          total.cited += counts.cited ?? 0
          total.fetched += counts.fetched ?? 0
          return total
        },
        { searches: 0, returned: 0, cited: 0, fetched: 0 },
      )
      const tableRow = (key, label, values, failures, className) =>
        h(
          "div",
          { key, className: `wsi-aside-trow ${className}`, role: "row" },
          h("span", { className: "wsi-aside-rowlabel", role: "rowheader" }, label),
          values.map((value, index) => {
            const failed = failures[index] ?? 0
            return h(
              "span",
              {
                key: index,
                className: failed > 0 ? "wsi-aside-cell wsi-aside-cell-warn" : "wsi-aside-cell",
                role: "cell",
                ...(failed > 0
                  ? {
                      title: t("aside.fetchedWithFailures", { count: value, failed }),
                      "aria-label": t("aside.fetchedWithFailures", { count: value, failed }),
                    }
                  : {}),
              },
              String(value),
            )
          }),
        )
      const rows = []
      if (live !== undefined) {
        rows.push(tableRow("turn", t("aside.rowTurn"), latestValues, latestFailures, "wsi-aside-trow-current"))
        rows.push(
          tableRow("session", t("aside.rowSession"), sessionValues, sessionFailures, "wsi-aside-trow-session"),
        )
      }
      if (childRows.length > 0) {
        rows.push(
          tableRow(
            "children",
            t("aside.rowChildren"),
            [childTotals.searches, childTotals.returned, childTotals.cited, childTotals.fetched],
            [0, 0, 0, 0],
            "wsi-aside-trow-related",
          ),
        )
      }
      return h(
        "div",
        { className: "wsi-aside" },
        live === undefined
          ? null
          : h(
              "div",
              { className: "wsi-aside-head" },
              h("span", { className: "wsi-aside-dot", "aria-hidden": "true" }),
              h("span", { className: "wsi-aside-live" }, running ? t("panel.live") : t("panel.latest")),
              h("span", { className: "wsi-aside-turn" }, t("panel.liveTurn", { turn: live.turn })),
              queryLabel !== ""
                ? h("span", { className: "wsi-aside-query", title: queries[0] }, queryLabel)
                : null,
              h(
                "button",
                {
                  type: "button",
                  className: "wsi-aside-open",
                  title: t("aside.openHint"),
                  onClick: () => {
                    if (typeof dismissOverlay === "function") dismissOverlay()
                    openPanel(live.turn)
                  },
                },
                t("aside.open"),
              ),
            ),
        h(
          "div",
          {
            className: "wsi-aside-table",
            role: "table",
            "aria-label": t("aside.tableLabel"),
            title: t("panel.liveHint"),
          },
          h(
            "div",
            { className: "wsi-aside-trow wsi-aside-trow-head", role: "row" },
            h("span", { className: "wsi-aside-th", role: "columnheader", "aria-hidden": "true" }),
            [t("aside.colSearches"), t("aside.colSources"), t("aside.colCited"), t("aside.colFetched")].map(
              (label) => h("span", { key: label, className: "wsi-aside-th", role: "columnheader" }, label),
            ),
          ),
          rows,
        ),
        childRows.length === 0
          ? null
          : h(
              "div",
              { className: "wsi-aside-related" },
              h(
                "button",
                {
                  type: "button",
                  className: "wsi-aside-related-toggle",
                  "aria-expanded": relatedOpen ? "true" : "false",
                  onClick: () => setRelatedOpen(!relatedOpen),
                },
                t("aside.relatedToggle", { count: childRows.length }),
                h("span", { className: "wsi-aside-related-chevron", "aria-hidden": "true" }, relatedOpen ? "▴" : "▾"),
              ),
              relatedOpen
                ? h(
                    "ul",
                    { className: "wsi-aside-related-list", role: "list" },
                    childRows.map((row) =>
                      h(
                        "li",
                        { key: row.id },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "wsi-aside-related-item",
                            title: row.title,
                            onClick: () => {
                              if (typeof openSession === "function") openSession(row.id)
                            },
                          },
                          h("span", { className: "wsi-aside-related-name" }, row.title),
                          h(
                            "span",
                            { className: "wsi-aside-related-counts" },
                            t("aside.relatedCounts", {
                              searches: row.summary.session.searches ?? 0,
                              sources: row.summary.session.returned ?? 0,
                              cited: row.summary.session.cited ?? 0,
                            }),
                          ),
                          row.running
                            ? h("span", {
                                className: "wsi-aside-related-running",
                                role: "img",
                                "aria-label": t("aside.running"),
                              })
                            : null,
                        ),
                      ),
                    ),
                  )
                : null,
            ),
      )
    }

    /** Right-sidebar panel body. */
    function PanelBody(props) {
      const { sessionId, useProjection, useTabInfo, useSessionStatus, useSessionTurns, t } = props
      const tabInfo = useTabInfo()
      const readSessionStatus = useSessionStatus ?? (() => undefined)
      const sessionStatus = readSessionStatus((statuses) =>
        typeof statuses?.get === "function" ? statuses.get(sessionId) : statuses?.[sessionId],
      )
      const running = sessionStatus === undefined ? true : sessionStatus.running === true
      const readSessionTurns = useSessionTurns ?? (() => EMPTY_TURNS)
      const sessionTurns = readSessionTurns(sessionId) ?? EMPTY_TURNS
      const navigation = tabInfo.tab.navigation
      const params = navigation.params
      const focusTurn =
        params !== null && typeof params === "object" && typeof params.turn === "number"
          ? params.turn
          : undefined
      const stats = useProjection(PROJECTION_KEY)
      const [mode, setMode] = useStoredState(
        STORED_KEYS.panelMode,
        () => (focusTurn === undefined ? "session" : "turn"),
        storedIn(["turn", "session"]),
      )
      const [selectedTurn, setSelectedTurn] = React.useState(focusTurn)
      const [visibleTurns, setVisibleTurns] = React.useState(PANEL_TURNS_PAGE)
      const [sourceFilter, setSourceFilter] = useStoredState(
        STORED_KEYS.panelSourceFilter,
        "all",
        storedIn(SOURCE_FILTERS),
      )
      const [groupMode, setGroupMode] = useStoredState(
        STORED_KEYS.panelGroupMode,
        "flat",
        storedIn(["flat", "domain"]),
      )
      const [searchQuery, setSearchQuery] = React.useState("")
      const [panelNotice, setPanelNotice] = React.useState("")
      const [followLatest, setFollowLatest] = useStoredState(
        STORED_KEYS.panelFollowLatest,
        false,
        storedBoolean,
      )
      const [showAllTurns, setShowAllTurns] = useStoredState(
        STORED_KEYS.panelShowAllTurns,
        false,
        storedBoolean,
      )
      const panelRef = React.useRef(null)
      const searchInputRef = React.useRef(null)
      const bodyRef = React.useRef(null)
      const [gutter, setGutter] = React.useState(0)
      const followRevisionRef = React.useRef(navigation.revision)

      React.useEffect(() => {
        if (focusTurn !== undefined) {
          setMode("turn")
          setSelectedTurn(focusTurn)
          setFollowLatest(false)
        }
      }, [navigation.revision, focusTurn])

      React.useEffect(() => {
        const body = bodyRef.current
        if (body === null) return undefined
        const measure = () => setGutter(body.offsetWidth - body.clientWidth)
        measure()
        if (typeof ResizeObserver === "undefined") return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(body)
        return () => observer.disconnect()
      }, [])

      // React registers `wheel` as a passive listener, so preventDefault() in
      // an onWheel handler is ignored. Register natively with passive:false so
      // a wheel over the fixed chrome scrolls the body without also scrolling
      // the page behind the sidebar.
      React.useEffect(() => {
        const panel = panelRef.current
        if (panel === null) return undefined
        const forwardWheel = (event) => {
          const body = bodyRef.current
          if (body === null || event.deltaY === 0 || body.contains(event.target)) return
          // Firefox reports wheel deltas in lines (deltaMode 1) rather than
          // pixels; scaling by the line height keeps it from barely moving.
          const lineHeight = Number.parseFloat(getComputedStyle(body).lineHeight) || 16
          const unit = event.deltaMode === 1 ? lineHeight : event.deltaMode === 2 ? body.clientHeight : 1
          const before = body.scrollTop
          body.scrollTop = before + event.deltaY * unit
          if (body.scrollTop !== before) event.preventDefault()
        }
        panel.addEventListener("wheel", forwardWheel, { passive: false })
        return () => panel.removeEventListener("wheel", forwardWheel)
      }, [])

      // Only a scope or turn change moves the reader: filtering and grouping
      // re-order rows in place, so keeping the scroll position avoids losing
      // the row the user was looking at.
      React.useEffect(() => {
        const body = bodyRef.current
        if (body !== null) body.scrollTop = 0
      }, [mode, selectedTurn])

      // A new turn takes over `本轮` only while the user asked to follow the
      // latest one. An explicit tab navigation (the turn-tail entry) always
      // wins, so the render that carries a new revision is skipped here.
      React.useEffect(() => {
        const navigated = followRevisionRef.current !== navigation.revision
        followRevisionRef.current = navigation.revision
        if (navigated || !followLatest || mode !== "turn") return
        const latest = latestLiveTurn(stats)
        if (latest === undefined) return
        if (selectedTurn !== latest.turn) setSelectedTurn(latest.turn)
      }, [followLatest, mode, selectedTurn, stats, navigation.revision])

      if (stats === undefined || stats === null || stats.v !== 1) {
        return h(
          "div",
          { className: "wsl-panel", ref: panelRef },
          h("div", { className: "wsl-empty" }, t("panel.unavailable")),
        )
      }

      const turnKeys = Object.keys(stats.turns ?? {}).sort((left, right) => Number(right) - Number(left))
      const latestKnownTurn = [...sessionTurns, ...turnKeys.map(Number)].reduce(
        (max, number) => (Number.isFinite(number) && number > max ? number : max),
        0,
      )
      const allTurnNumbers =
        latestKnownTurn > 0
          ? Array.from({ length: latestKnownTurn }, (_, index) => latestKnownTurn - index)
          : EMPTY_TURNS
      const latestTurn = turnKeys.length > 0 ? Number(turnKeys[0]) : undefined
      const activeTurn = selectedTurn ?? focusTurn ?? latestTurn
      const activeEntry = activeTurn === undefined ? undefined : stats.turns[String(activeTurn)]
      const latestEntry = latestTurn === undefined ? undefined : stats.turns[String(latestTurn)]
      const liveQueries =
        latestEntry !== undefined && Array.isArray(latestEntry.queries) ? latestEntry.queries : []
      const latestQuery = liveQueries.length > 0 ? liveQueries[0] : ""
      const liveParts = latestEntry === undefined ? [] : liveMetricParts(latestEntry, t)
      const liveStats = latestEntry === undefined ? [] : liveStatItems(latestEntry)
      const liveQueryText = liveQueryLabel(latestEntry, t)
      const toggleFollowLatest = () => {
        if (followLatest) {
          setFollowLatest(false)
          setPanelNotice(t("panel.followOff"))
          return
        }
        setFollowLatest(true)
        if (latestTurn !== undefined) {
          setMode("turn")
          setSelectedTurn(latestTurn)
          setPanelNotice(t("panel.followOn", { turn: latestTurn }))
        }
      }
      const selectTurn = (turn) => {
        if (typeof turn !== "number") return
        if (followLatest) setFollowLatest(false)
        setMode("turn")
        setSelectedTurn(turn)
        setPanelNotice(t("panel.turnSelected", { turn }))
      }
      const activeTurnIndex = turnKeys.indexOf(String(activeTurn))
      const olderTurn =
        activeTurnIndex >= 0 && activeTurnIndex + 1 < turnKeys.length
          ? Number(turnKeys[activeTurnIndex + 1])
          : undefined
      const newerTurn =
        activeTurnIndex > 0 ? Number(turnKeys[activeTurnIndex - 1]) : undefined
      const turnNav =
        mode === "turn" && turnKeys.length > 1
          ? h(
              "div",
              { className: "wsl-turn-nav", role: "group", "aria-label": t("panel.turnNavLabel") },
              h(
                "button",
                {
                  type: "button",
                  className: "wsl-turn-nav-btn",
                  disabled: olderTurn === undefined,
                  onClick: () => selectTurn(olderTurn),
                },
                t("panel.prevTurn"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "wsl-turn-nav-btn",
                  disabled: newerTurn === undefined,
                  onClick: () => selectTurn(newerTurn),
                },
                t("panel.nextTurn"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "wsl-turn-nav-btn",
                  disabled: activeTurn === latestTurn,
                  onClick: () => selectTurn(latestTurn),
                },
                t("panel.latestTurn"),
              ),
            )
          : null
      const filtering = searchQuery.trim() !== "" || sourceFilter !== "all"
      const scopeKeys = mode === "turn" ? (activeEntry === undefined ? [] : [String(activeTurn)]) : turnKeys
      let matchedSources = 0
      let matchedFetches = 0
      const matchingKeys = scopeKeys.filter((key) => {
        if (!filtering) return true
        const rows = matchingTurnRows(stats.turns[key], sourceFilter, searchQuery)
        matchedSources += rows.sources.length
        matchedFetches += rows.fetches.length
        return rows.sources.length + rows.fetches.length > 0
      })
      const sessionDisplayTurns =
        mode === "session"
          ? showAllTurns && !filtering
            ? allTurnNumbers
            : matchingKeys.map(Number)
          : []
      const searchFeedback = filtering ? t("panel.matchSummary", {
        sources: matchedSources, fetches: matchedFetches, turns: matchingKeys.length,
      }) : ""
      const fetched = stats.session.fetched ?? 0
      const fetchFailed = stats.session.fetchFailed ?? 0
      // Zero counters are not information: a fetch-only session would otherwise
      // show four trailing zeros next to its page count.
      const sessionStats = [
        { kind: "link", count: stats.session.cited },
        { kind: "repeat", count: stats.session.occurrences },
        { kind: "list", count: stats.session.returned },
        { kind: "search", count: stats.session.searches },
        { kind: "page", count: fetched },
        { kind: "warn", count: fetchFailed },
      ].filter((item) => item.count > 0)
      const hasSearchTotals =
        stats.session.cited > 0 ||
        stats.session.occurrences > 0 ||
        stats.session.returned > 0 ||
        stats.session.searches > 0
      const summary = [
        hasSearchTotals
          ? t("panel.summary", {
              cited: stats.session.cited,
              occurrences: stats.session.occurrences,
              returned: stats.session.returned,
              searches: stats.session.searches,
            })
          : "",
        fetched > 0 ? t("panel.fetchedSummary", { count: fetched }) : "",
        fetchFailed > 0 ? t("panel.fetchFailedSummary", { count: fetchFailed }) : "",
      ]
        .filter((part) => part !== "")
        .join(" · ")
      const hasFetched =
        fetched > 0 ||
        fetchFailed > 0 ||
        turnKeys.some((key) => {
          const item = stats.turns[key]
          return (item?.fetchCount ?? 0) > 0 || (item?.failedFetchCount ?? 0) > 0
        })
      const hasFailedFetch =
        fetchFailed > 0 ||
        turnKeys.some((key) => (stats.turns[key]?.failedFetchCount ?? 0) > 0)

      return h(
        "div",
        { className: "wsl-panel", ref: panelRef, role: "region", "aria-label": t("panel.title") },
        h(
          "div",
          { className: "wsl-chrome", style: gutter > 0 ? { paddingRight: gutter } : undefined },
          sessionStats.length > 0
            ? h(
                "div",
                { className: "wsl-head" },
                h("h2", { className: "wsl-sr" }, t("panel.title")),
                h(
                  "div",
                  { className: "wsl-stats", title: summary },
                  h("span", { className: "wsl-sr" }, summary),
                  sessionStats.map((item) => h(Stat, { key: item.kind, kind: item.kind, count: item.count })),
                ),
              )
            : h("h2", { className: "wsl-sr" }, t("panel.title")),
          h(
            "div",
            { className: "wsl-toolbar" },
            h(
              "div",
              { className: "wsl-search", role: "search" },
              h("label", { className: "wsl-sr", htmlFor: "wsl-search-input" }, t("panel.searchSources")),
              h("input", {
                id: "wsl-search-input",
                type: "search",
                className: "wsl-search-input",
                ref: searchInputRef,
                value: searchQuery,
                placeholder: t("panel.searchPlaceholder"),
                "aria-label": t("panel.searchSources"),
                onChange: (event) => {
                  const next = event.target.value
                  setSearchQuery(next)
                  setVisibleTurns(PANEL_TURNS_PAGE)
                },
                onKeyDown: (event) => {
                  if (event.key === "Escape" && searchQuery !== "") {
                    setSearchQuery("")
                    event.target.focus()
                  }
                },
              }),
              searchQuery !== ""
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "wsl-search-clear",
                      "aria-label": t("panel.searchClear"),
                      title: t("panel.searchClear"),
                      onClick: () => setSearchQuery(""),
                    },
                    "×",
                  )
                : null,
            ),
            h(
              "div",
              { className: "wsl-seg wsl-scope", role: "radiogroup", "aria-label": t("panel.scopeGroup") },
              h(
                "button",
                {
                  type: "button",
                  role: "radio",
                  "aria-checked": mode === "turn" ? "true" : "false",
                  tabIndex: mode === "turn" ? 0 : -1,
                  onKeyDown: radioKeyDown,
                  onClick: () => {
                    setMode("turn")
                    if (followLatest && latestTurn !== undefined) setSelectedTurn(latestTurn)
                    setPanelNotice(t("panel.modeChanged", { mode: t("panel.turnMode") }))
                  },
                },
                t("panel.turnMode"),
              ),
              h(
                "button",
                {
                  type: "button",
                  role: "radio",
                  "aria-checked": mode === "session" ? "true" : "false",
                  tabIndex: mode === "session" ? 0 : -1,
                  onKeyDown: radioKeyDown,
                  onClick: () => {
                    setMode("session")
                    setPanelNotice(t("panel.modeChanged", { mode: t("panel.sessionMode") }))
                  },
                },
                t("panel.sessionMode"),
              ),
            ),
            h(
              "div",
              { className: "wsl-seg wsl-filter", role: "radiogroup", "aria-label": t("panel.filterGroup") },
              SOURCE_FILTERS.map((kind) => {
                const unavailable =
                  (kind === "fetched" && !hasFetched && sourceFilter !== "fetched") ||
                  (kind === "failed" && !hasFailedFetch && sourceFilter !== "failed")
                return h(
                  "button",
                  {
                    key: kind,
                    type: "button",
                    role: "radio",
                    "aria-checked": sourceFilter === kind ? "true" : "false",
                    "aria-disabled": unavailable ? "true" : undefined,
                    disabled: unavailable,
                    tabIndex: unavailable ? -1 : sourceFilter === kind ? 0 : -1,
                    title: unavailable
                      ? kind === "failed"
                        ? t("panel.filterNoFailed")
                        : t("panel.filterNoFetched")
                      : undefined,
                    onKeyDown: unavailable ? undefined : radioKeyDown,
                    onClick: unavailable
                      ? undefined
                      : () => {
                          setSourceFilter(kind)
                          setPanelNotice(
                            t("panel.filterChanged", { filter: t(filterLabelKey(kind)) }),
                          )
                        },
                  },
                  t(filterLabelKey(kind)),
                )
              }),
            ),
            mode === "session"
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "wsl-all-turns",
                    "aria-pressed": showAllTurns ? "true" : "false",
                    title: t("panel.allTurnsHint"),
                    onClick: () => {
                      setShowAllTurns((value) => !value)
                      setVisibleTurns(PANEL_TURNS_PAGE)
                    },
                  },
                  t("panel.allTurns"),
                )
              : null,
            h(
              "button",
              {
                type: "button",
                className: "wsl-icon-toggle",
                "aria-pressed": groupMode === "domain" ? "true" : "false",
                title: t("panel.groupByDomain"),
                "aria-label": t("panel.groupByDomain"),
                onClick: () => {
                  const next = groupMode === "domain" ? "flat" : "domain"
                  setGroupMode(next)
                  setPanelNotice(t(next === "domain" ? "panel.groupedOn" : "panel.groupedOff"))
                },
              },
              h(StatIcon, { kind: "grid" }),
            ),
          ),
        ),
        latestEntry !== undefined && (running || liveParts.length > 0)
          ? h(
              "div",
              {
                className: "wsl-live",
                role: "group",
                "aria-label": running ? t("panel.live") : t("panel.latest"),
              },
              h(
                "div",
                { className: "wsl-live-head" },
                h("span", { className: "wsl-live-dot", "aria-hidden": "true" }),
                h(
                  "span",
                  { className: "wsl-live-label" },
                  running ? t("panel.live") : t("panel.latest"),
                ),
                h("span", { className: "wsl-live-turn" }, t("panel.liveTurn", { turn: latestTurn })),
                liveQueryText !== ""
                  ? h(
                      "span",
                      { className: "wsl-live-query", title: latestQuery },
                      liveQueryText,
                    )
                  : null,
                liveStats.length > 0
                  ? h(
                      "div",
                      { className: "wsl-live-metrics", title: t("panel.liveHint") },
                      liveStats.map((item) =>
                        h(Stat, {
                          key: item.kind,
                          kind: item.kind,
                          count: item.count,
                          title: t(item.labelKey, { count: item.count }),
                        }),
                      ),
                    )
                  : null,
                running
                  ? h(
                      "button",
                      {
                        type: "button",
                        className: "wsl-live-follow",
                        "aria-pressed": followLatest ? "true" : "false",
                        title: t("panel.followHint"),
                        onClick: toggleFollowLatest,
                      },
                      t("panel.followLatest"),
                    )
                  : null,
              ),
            )
          : null,
        turnNav,
        h(
          "p",
          { className: "wsl-sr", role: "status", "aria-live": "polite", "aria-atomic": "true" },
          [searchFeedback, panelNotice].filter(Boolean).join(" · "),
        ),
        filtering ? h("div", { className: "wsl-search-feedback" },
          h("span", null, searchFeedback),
          h("button", { type: "button", className: "wss-link", onClick: () => {
            setSearchQuery("")
            setSourceFilter("all")
            setPanelNotice("")
            searchInputRef.current?.focus()
          } }, t("panel.searchClear")),
        ) : null,
        h(
          "div",
          { className: "wsl-body", ref: bodyRef },
          turnKeys.length === 0
            ? h("div", { className: "wsl-empty" }, t("panel.noData"))
            : mode === "turn"
              ? activeEntry === undefined
                ? h("div", { className: "wsl-empty" }, t("panel.noTurn"))
                : h(TurnCard, {
                    key: String(activeTurn),
                    entry: activeEntry,
                    turn: activeTurn,
                    t,
                    filter: sourceFilter,
                    groupMode,
                    searchQuery,
                  })
              : h(
                  React.Fragment,
                  null,
                  sessionDisplayTurns.length === 0
                    ? h("div", { className: "wsl-empty" }, t("panel.noMatches"))
                    : null,
                  sessionDisplayTurns.slice(0, visibleTurns).map((turnNumber) => {
                    const entry = stats.turns[String(turnNumber)]
                    return entry === undefined
                      ? h(MissingTurnCard, { key: String(turnNumber), turn: turnNumber, t })
                      : h(TurnCard, {
                          key: String(turnNumber),
                          entry,
                          turn: turnNumber,
                          t,
                          filter: sourceFilter,
                          groupMode,
                          searchQuery,
                          collapsible: true,
                        })
                  }),
                  sessionDisplayTurns.length > visibleTurns
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "wsl-more",
                          onClick: () => {
                            const next = Math.min(
                              visibleTurns + PANEL_TURNS_PAGE,
                              sessionDisplayTurns.length,
                            )
                            setVisibleTurns(next)
                            setPanelNotice(t("panel.loadedMore", { count: next }))
                            // The last page removes the button itself, so move
                            // focus to the first newly revealed turn instead of
                            // letting it fall back to <body>.
                            if (next < sessionDisplayTurns.length) return
                            const firstNew = sessionDisplayTurns[visibleTurns]
                            const focusFirstNew = () => {
                              const heading = bodyRef.current?.querySelector(
                                `[data-turn="${firstNew}"] .wsl-card-title`,
                              )
                              if (heading !== null && heading !== undefined) heading.focus()
                            }
                            if (typeof requestAnimationFrame === "function") {
                              requestAnimationFrame(focusFirstNew)
                            } else {
                              setTimeout(focusFirstNew, 0)
                            }
                          },
                        },
                        t("panel.loadMore", { count: sessionDisplayTurns.length - visibleTurns }),
                      )
                    : null,
                ),
        ),
      )
    }

    /** Lazily load the shared UI primitives (settings form controls). */
    let primitives
    function uiPrimitives() {
      if (primitives === undefined) primitives = require("@deepseek-ai/dsh-client-ui-primitives")
      return primitives
    }

    /**
     * Number model that shows the schema default when the Host serves no
     * resolved section. Without it a linked plugin (or a Host that has not
     * reloaded the new schema yet) renders an empty input even though the
     * plugin actually runs with the default.
     */
    function numberSpec(field, fallback, integer = false) {
      return {
        field,
        format: (value) =>
          typeof value === "number" && Number.isFinite(value) ? String(value) : String(fallback),
        parse: (text) => {
          const next = String(text).trim()
          if (next === "") return { kind: "clear" }
          const parsed = Number(next)
          if (!Number.isFinite(parsed) || parsed < 0) return undefined
          if (integer && !Number.isInteger(parsed)) return undefined
          return { kind: "set", value: parsed }
        },
      }
    }

    /**
     * Text model for a boolean field; the Switch still renders the control.
     * `fallback` mirrors the schema default when a deployment serves no
     * resolved section (so the switch agrees with the actual runtime default).
     */
    function booleanSpec(field, fallback = false) {
      return {
        field,
        format: (value) =>
          value === true ? "true" : value === false ? "false" : fallback ? "true" : "",
        parse: (text) => {
          const next = String(text).trim().toLowerCase()
          if (next === "true") return { kind: "set", value: true }
          if (next === "false") return { kind: "set", value: false }
          return undefined
        },
      }
    }

    /**
     * Text model for the log directory. Shows the schema default when the Host
     * serves no resolved section, matching the runtime path the Host derives.
     */
    function directorySpec() {
      return {
        field: "directory",
        format: (value) =>
          typeof value === "string" && value.trim() !== "" ? value : DEFAULT_LOG_DIRECTORY,
        parse: (text) => {
          const next = String(text).trim()
          return next === "" ? { kind: "clear" } : { kind: "set", value: next }
        },
      }
    }

    /**
     * Every field reset by the global action, in order. `file` is the deprecated
     * legacy path: it is not rendered, but resetting it prevents an old override
     * from resurfacing after the directory override is cleared.
     */
    const CONFIG_FIELDS = [
      "enabled",
      "recordErrors",
      "quickSearchView",
      "statsPanel",
      "fetchEntry",
      "directory",
      "file",
      "maxSizeMb",
      "maxFiles",
      "retentionDays",
    ]

    /** Build the settings form model over this plugin row's config namespace. */
    function createConfigForm(configForms) {
      const ui = uiPrimitives()
      const scope = configForms.get(CONFIG_NS)
      const form = new ui.SettingsFormModel(scope, [
        directorySpec(),
        ui.settingsTextField("file"),
        booleanSpec("enabled", true),
        booleanSpec("recordErrors", true),
        booleanSpec("quickSearchView", true),
        booleanSpec("statsPanel", true),
        booleanSpec("fetchEntry", true),
        numberSpec("maxSizeMb", 10),
        numberSpec("maxFiles", 5, true),
        numberSpec("retentionDays", 0, true),
      ])
      const state = form.bind(() => ({
        ...form.shell(),
        directory: form.field("directory"),
        file: form.field("file"),
        enabled: form.field("enabled"),
        recordErrors: form.field("recordErrors"),
        quickSearchView: form.field("quickSearchView"),
        statsPanel: form.field("statsPanel"),
        fetchEntry: form.field("fetchEntry"),
        maxSizeMb: form.field("maxSizeMb"),
        maxFiles: form.field("maxFiles"),
        retentionDays: form.field("retentionDays"),
      }))
      const actions = form.actions()
      /**
       * One-click reset: stage every field back to its schema default and
       * persist in the same action, so the user does not have to press Save
       * afterwards.
       */
      const resetAll = () => {
        for (const field of CONFIG_FIELDS) actions.resetField(field)
        actions.save()
      }
      return {
        inject: () => ({
          store: state,
          edit: actions.edit,
          resetField: actions.resetField,
          resetAll,
          save: actions.save,
          discard: actions.discard,
        }),
        dispose: () => form.dispose(),
      }
    }

    /** One boolean setting rendered as a Switch over the text-model draft. */
    function ConfigToggle(props) {
      const { id, label, hint, field, disabled, onToggle, onReset, resetLabel, overriddenLabel } = props
      const checked = field.text === "true"
      return h(
        "div",
        { className: "wsi-field wsi-field-toggle" },
        h(
          "div",
          { className: "wsi-toggle-row" },
          h("label", { className: "wsi-label", htmlFor: id }, label),
          h(
            "span",
            { className: "wsi-toggle-actions" },
            field.overridden
              ? h(
                  "span",
                  { className: "wsi-badges" },
                  overriddenLabel,
                  h("button", { type: "button", className: "wsi-reset", onClick: onReset, disabled }, resetLabel),
                )
              : null,
            h(uiPrimitives().Switch, {
              id,
              checked,
              label,
              disabled,
              "aria-describedby": `${id}-hint`,
              onChange: onToggle,
            }),
          ),
        ),
        h("p", { className: "wsi-hint", id: `${id}-hint` }, hint),
      )
    }

    /**
     * SettingsForm-compatible shell. The shared primitive only renders Save in
     * its footer, so the plugin owns the footer here to place the reset-all
     * action directly to the right of Save. Unmounting still discards staged
     * edits, matching the primitive's behaviour.
     */
    function ConfigFormShell(props) {
      const { state, labels, onSave, onDiscard, onResetAll, resetDisabled, children } = props
      const discard = React.useRef(onDiscard)
      discard.current = onDiscard
      React.useEffect(
        () => () => {
          discard.current()
        },
        [],
      )
      // A save gives no visible acknowledgement on its own: the button simply
      // stops being disabled. Announce the transition so the outcome is clear.
      const [saveNotice, setSaveNotice] = React.useState("")
      const wasSaving = React.useRef(false)
      React.useEffect(() => {
        if (state.saving) {
          wasSaving.current = true
          return
        }
        if (!wasSaving.current) return
        wasSaving.current = false
        setSaveNotice(!state.failed && !state.dirty ? "saved" : "")
      }, [state.saving, state.failed, state.dirty])
      React.useEffect(() => {
        if (state.dirty) setSaveNotice("")
      }, [state.dirty])
      // Leaving the page reloads or discards the staged draft. In-app
      // navigation still needs a Host hook; this at least protects tab close.
      React.useEffect(() => {
        if (!state.dirty || typeof window === "undefined" || typeof window.addEventListener !== "function") {
          return undefined
        }
        const warn = (event) => {
          event.preventDefault()
          event.returnValue = ""
        }
        window.addEventListener("beforeunload", warn)
        return () => window.removeEventListener("beforeunload", warn)
      }, [state.dirty])
      // Reset-all clears every stored override, so it takes a second click on
      // the same button (focus never leaves it) rather than firing on one.
      const [resetState, setResetState] = React.useState("")
      const formRef = React.useRef(null)
      const resetAllRef = React.useRef(null)
      const cancelReset = () => {
        setResetState("")
        resetAllRef.current?.focus()
      }
      const confirmReset = () => {
        setResetState("")
        onResetAll()
        const focusNext = () => {
          const next = formRef.current?.querySelector(
            "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
          )
          if (next !== null && next !== undefined) next.focus()
        }
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(focusNext)
        else setTimeout(focusNext, 0)
      }
      if (!state.available) {
        return h("p", { className: "wsi-unavailable", role: "status" }, labels.unavailable)
      }
      const saveDisabled = !state.dirty || state.invalid || state.saving
      return h(
        "div",
        { className: "wsi-form", ref: formRef },
        state.writable ? null : h("p", { className: "wsi-readonly", role: "status" }, labels.readOnly),
        children,
        h(
          "div",
          { className: "wsi-footer" },
          state.failed
            ? h("p", { className: "wsi-failed", role: "status" }, labels.saveFailed)
            : saveNotice === "saved"
              ? h("p", { className: "wsi-saved", role: "status" }, labels.saved)
              : null,
          h(
            "div",
            { className: "wsi-foot-actions" },
            h(
              "button",
              { type: "button", className: "wsi-save", disabled: saveDisabled, onClick: onSave },
              state.saving ? labels.saving : labels.save,
            ),
            h(
              "button",
              {
                type: "button",
                className: "wsi-reset-all",
                ref: resetAllRef,
                title: resetDisabled || resetState === "confirm" ? undefined : labels.resetAllHint,
                disabled: resetDisabled,
                onClick: resetState === "confirm" ? confirmReset : () => setResetState("confirm"),
              },
              resetState === "confirm" ? labels.resetAllConfirm : labels.resetAll,
            ),
            resetState === "confirm"
              ? h(
                  "button",
                  { type: "button", className: "wsi-reset-all", onClick: cancelReset },
                  labels.cancel,
                )
              : null,
          ),
        ),
      )
    }

    /** Resolve the active storage area; private modes may throw or hide it. */
    function storageArea() {
      try {
        if (typeof localStorage !== "undefined") return localStorage
      } catch {
        /* fall through to the window-scoped accessor */
      }
      try {
        if (typeof window !== "undefined" && window.localStorage !== undefined) return window.localStorage
      } catch {
        /* storage may be unavailable */
      }
      return undefined
    }

    /** Safe localStorage read: private modes and tests may not expose it. */
    function readStoredText(key) {
      const storage = storageArea()
      if (storage === undefined) return undefined
      try {
        return storage.getItem(key) ?? undefined
      } catch {
        return undefined
      }
    }

    /** Safe localStorage write. */
    function writeStoredText(key, value) {
      const storage = storageArea()
      if (storage === undefined) return
      try {
        storage.setItem(key, value)
      } catch {
        /* storage may be unavailable */
      }
    }

    /** Read a JSON-persisted view state; malformed or missing values read as undefined. */
    function readStoredJson(key) {
      const raw = readStoredText(key)
      if (raw === undefined) return undefined
      try {
        return JSON.parse(raw)
      } catch {
        return undefined
      }
    }

    /** Persist a view state as JSON; storage errors never break the view. */
    function writeStoredJson(key, value) {
      try {
        writeStoredText(key, JSON.stringify(value))
      } catch {
        /* storage may be unavailable */
      }
    }

    /** Accept only known enum values; anything else falls back to the default. */
    function storedIn(values) {
      return (value) => (values.includes(value) ? value : undefined)
    }

    /** Accept only real booleans from storage. */
    function storedBoolean(value) {
      return typeof value === "boolean" ? value : undefined
    }

    /** Accept only strict YYYY-MM-DD day strings from storage or URL state. */
    function storedDay(value) {
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined
    }

    /** Format one instant as a local `YYYY-MM-DD` day. */
    function localDayString(date) {
      const month = String(date.getMonth() + 1).padStart(2, "0")
      const day = String(date.getDate()).padStart(2, "0")
      return `${date.getFullYear()}-${month}-${day}`
    }

    /** Move a `YYYY-MM-DD` day label by whole calendar days (UTC arithmetic). */
    function shiftDayString(day, delta) {
      const [year, month, date] = day.split("-").map(Number)
      const shifted = new Date(Date.UTC(year, month - 1, date + delta))
      const nextMonth = String(shifted.getUTCMonth() + 1).padStart(2, "0")
      const nextDay = String(shifted.getUTCDate()).padStart(2, "0")
      return `${shifted.getUTCFullYear()}-${nextMonth}-${nextDay}`
    }

    /** Inclusive number of days between two valid labels, or 0 when malformed. */
    function inclusiveDaySpan(from, to) {
      if (storedDay(from) === undefined || storedDay(to) === undefined) return 0
      const [fy, fm, fd] = from.split("-").map(Number)
      const [ty, tm, td] = to.split("-").map(Number)
      const span = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
      return span >= 0 ? span + 1 : 0
    }

    /** Validate persisted log filters, dropping unknown choices and malformed dates. */
    function sanitizeStoredLogFilters(value) {
      if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined
      const text = (field, max) => (typeof field === "string" ? field.slice(0, max) : "")
      const date = (field) =>
        typeof field === "string" && /^\d{4}-\d{2}-\d{2}$/.test(field) ? field : ""
      const turn =
        typeof value.turn === "string" && /^\d+$/.test(value.turn)
          ? value.turn
          : typeof value.turn === "number" && Number.isInteger(value.turn) && value.turn >= 0
            ? String(value.turn)
            : ""
      return {
        q: text(value.q, 200),
        tool: LOG_TOOL_VALUES.includes(value.tool) ? value.tool : "",
        status: LOG_STATUS_VALUES.includes(value.status) ? value.status : "",
        from: date(value.from),
        to: date(value.to),
        host: text(value.host, 253),
        session: text(value.session, 200),
        turn,
      }
    }

    /**
     * State that survives unmounts through localStorage. The reviver returns
     * undefined for values that should fall back to the initial state.
     */
    function useStoredState(key, initial, revive) {
      const [value, setValue] = React.useState(() => {
        const stored = readStoredJson(key)
        const revived = stored === undefined || revive === undefined ? stored : revive(stored)
        if (revived !== undefined) return revived
        return typeof initial === "function" ? initial() : initial
      })
      const initialRef = React.useRef(initial)
      initialRef.current = initial
      React.useEffect(() => {
        writeStoredJson(key, value)
      }, [key, value])
      React.useEffect(() => {
        if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined
        const handleReset = () => {
          const fallback = initialRef.current
          setValue(typeof fallback === "function" ? fallback() : fallback)
        }
        window.addEventListener(STORAGE_RESET_EVENT, handleReset)
        return () => window.removeEventListener(STORAGE_RESET_EVENT, handleReset)
      }, [])
      return [value, setValue]
    }

    /** Drop every saved view preference and reset mounted views to their defaults. */
    function clearStoredViewState() {
      const storage = storageArea()
      if (storage !== undefined) {
        for (const key of Object.values(STORED_KEYS)) {
          try {
            storage.removeItem(key)
          } catch {
            /* storage may be unavailable */
          }
        }
      }
      try {
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
          const EventCtor = typeof window.Event === "function" ? window.Event : undefined
          if (EventCtor !== undefined) window.dispatchEvent(new EventCtor(STORAGE_RESET_EVENT))
        }
      } catch {
        /* mounted views also fall back on their next mount */
      }
    }

    /** Read log filters from namespaced URL query parameters, if any are present. */
    function readUrlLogFilters() {
      try {
        if (typeof window === "undefined" || window.location === undefined) return undefined
        const params = new URLSearchParams(window.location.search || "")
        const raw = {}
        let found = false
        for (const field of URL_LOG_FILTER_FIELDS) {
          const value = params.get(URL_LOG_FILTER_PREFIX + field)
          if (value !== null) {
            raw[field] = value
            found = true
          }
        }
        return found ? sanitizeStoredLogFilters(raw) : undefined
      } catch {
        return undefined
      }
    }

    /** Mirror the current log filters into namespaced URL query parameters. */
    function writeUrlLogFilters(filters) {
      try {
        if (typeof window === "undefined" || window.location === undefined) return
        if (typeof window.history?.replaceState !== "function") return
        const url = new URL(window.location.href)
        for (const field of URL_LOG_FILTER_FIELDS) {
          const value = filters[field]
          const text = typeof value === "string" ? value.trim() : ""
          const name = URL_LOG_FILTER_PREFIX + field
          if (text !== "") url.searchParams.set(name, text)
          else url.searchParams.delete(name)
        }
        const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
        const next = `${url.pathname}${url.search}${url.hash}`
        if (next !== current) window.history.replaceState(window.history.state, "", next)
      } catch {
        /* URL syncing is a convenience only */
      }
    }

    /** Last chosen result limit; a new session starts from it instead of the default. */
    function readQuickSearchLimit() {
      const stored = readStoredJson(QUICK_SEARCH_LIMIT_KEY)
      return QUICK_SEARCH_LIMITS.includes(stored) ? stored : QUICK_SEARCH_DEFAULT_LIMIT
    }

    /** Remember the chosen result limit for later sessions. */
    function rememberQuickSearchLimit(limit) {
      if (QUICK_SEARCH_LIMITS.includes(limit)) writeStoredJson(QUICK_SEARCH_LIMIT_KEY, limit)
    }

    /** Global manual-query history, newest first. */
    function readQuickSearchHistory() {
      const raw = readStoredText(QUICK_SEARCH_HISTORY_KEY)
      if (raw === undefined) return []
      try {
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed
          .filter((item) => item && typeof item.query === "string" && item.query.trim() !== "")
          .slice(0, QUICK_SEARCH_HISTORY_MAX)
          .map((item) => ({
            query: item.query,
            at: typeof item.at === "number" ? item.at : 0,
            ...QUICK_SEARCH_LIMITS.includes(item.limit) ? { limit: item.limit } : {},
          }))
      } catch {
        return []
      }
    }

    /** Move one query to the front of the global history and persist it. */
    function rememberQuickSearch(query, limit) {
      const next = [
        { query, at: Date.now(), ...QUICK_SEARCH_LIMITS.includes(limit) ? { limit } : {} },
        ...readQuickSearchHistory().filter((item) => item.query !== query),
      ].slice(0, QUICK_SEARCH_HISTORY_MAX)
      writeStoredText(QUICK_SEARCH_HISTORY_KEY, JSON.stringify(next))
      return next
    }

    /** Clear the persisted history and return the empty list. */
    function clearQuickSearchHistory() {
      writeStoredText(QUICK_SEARCH_HISTORY_KEY, "[]")
      return []
    }

    /** Remove one query from the persisted history and return the remaining list. */
    function removeQuickSearchHistory(query) {
      const next = readQuickSearchHistory().filter((item) => item.query !== query)
      writeStoredText(QUICK_SEARCH_HISTORY_KEY, JSON.stringify(next))
      return next
    }

    /** Date-only format for provider timestamps; the raw value stays in `title`. */
    const QUICK_SEARCH_DATE = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    })

    /**
     * Format a provider `publishedAt` for display. Unparseable values stay
     * verbatim so a non-ISO provider string never becomes "Invalid Date".
     */
    function quickSearchDate(value) {
      if (typeof value !== "string" || value === "") return ""
      // A date-only provider value is a calendar date, not an instant:
      // `new Date("2026-01-02")` parses as UTC midnight and drifts a day west
      // of UTC. Parse it as local midnight instead.
      const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00`)
        : new Date(value)
      return Number.isNaN(date.getTime()) ? value : QUICK_SEARCH_DATE.format(date)
    }

    /** Render one result row: linked title, URL, optional snippet, optional date. */
    function QuickSearchResult({ source, index, t }) {
      const title = typeof source.title === "string" && source.title !== "" ? source.title : hostOf(source.url)
      const [snippetOpen, setSnippetOpen] = React.useState(false)
      const snippet = typeof source.snippet === "string" ? source.snippet : ""
      const longSnippet = snippet.length > RESULT_SNIPPET_PREVIEW_CHARS
      return h(
        "li",
        { className: "wsq-result", key: `${index}:${source.url}` },
        h(
          ExternalLink,
          {
            className: "wsq-result-title",
            href: source.url,
            title: source.url,
          },
          title,
        ),
        h("div", { className: "wsq-result-url" }, source.url),
        snippet !== ""
          ? h(
              React.Fragment,
              null,
              h(
                "p",
                { className: snippetOpen ? "wsq-result-snippet" : "wsq-result-snippet wsq-clamped" },
                snippet,
              ),
              longSnippet
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "wsq-snippet-toggle",
                      "aria-expanded": snippetOpen ? "true" : "false",
                      onClick: () => setSnippetOpen((value) => !value),
                    },
                    snippetOpen ? t("quick.collapseSnippet") : t("quick.expandSnippet"),
                  )
                : null,
            )
          : null,
        typeof source.publishedAt === "string" && source.publishedAt !== ""
          ? h(
              "time",
              { className: "wsq-result-date", dateTime: source.publishedAt, title: source.publishedAt },
              quickSearchDate(source.publishedAt),
            )
          : null,
      )
    }

    /** Per-session view state survives tab switches without keeping React mounted. */
    const quickViewStates = new Map()
    const quickViewListeners = new Set()
    const quickViewAborts = new Map()

    function quickViewKey(sessionId) {
      return typeof sessionId === "string" && sessionId !== "" ? sessionId : "global"
    }

    function defaultQuickViewState() {
      return {
        query: "",
        resultQuery: "",
        requestQuery: "",
        limit: readQuickSearchLimit(),
        status: "idle",
        sources: [],
        truncated: false,
        message: "",
      }
    }

    function getQuickViewState(sessionId) {
      const key = quickViewKey(sessionId)
      let state = quickViewStates.get(key)
      if (state === undefined) {
        state = defaultQuickViewState()
        quickViewStates.set(key, state)
      }
      return state
    }

    function updateQuickViewState(sessionId, patch) {
      const key = quickViewKey(sessionId)
      quickViewStates.set(key, { ...getQuickViewState(sessionId), ...patch })
      for (const listener of quickViewListeners) listener()
    }

    function subscribeQuickViewState(listener) {
      quickViewListeners.add(listener)
      return () => quickViewListeners.delete(listener)
    }

    /** Conversation view: one keyword input, a result limit, and direct results. */
    function QuickSearchView({ sessionId, t, insertIntoComposer }) {
      const state = React.useSyncExternalStore(subscribeQuickViewState, () => getQuickViewState(sessionId))
      const ui = uiPrimitives()
      // Per-instance ids keep labels and descriptions wired even if the view
      // is ever mounted twice (split panes, previews).
      const uid = React.useId()
      const queryId = `wsq-query-${uid}`
      const limitId = `wsq-limit-${uid}`
      const historyId = `wsq-history-${uid}`
      const queryErrorId = `wsq-query-error-${uid}`
      const [history, setHistory] = React.useState(readQuickSearchHistory)
      const [showHistory, setShowHistory] = React.useState(false)
      const [validation, setValidation] = React.useState("")
      const [clearState, setClearState] = React.useState("idle")
      const [historyNotice, setHistoryNotice] = React.useState("")
      // Alternating a zero-width space makes an identical repeat announce again
      // without changing the visible text.
      const [announceVersion, setAnnounceVersion] = React.useState(0)
      const inputRef = React.useRef(null)
      const historyToggleRef = React.useRef(null)
      const confirmClearRef = React.useRef(null)
      const clearButtonRef = React.useRef(null)
      const restoreClearFocus = React.useRef(false)
      const mounted = React.useRef(true)

      // Reset on setup as well as teardown: StrictMode runs setup → cleanup →
      // setup on the same instance, so a cleanup-only flag would stay false and
      // silently stop history updates after the first search.
      React.useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      // A two-step inline confirmation replaces the destructive action, so the
      // confirm button receives focus instead of the list vanishing under it.
      React.useEffect(() => {
        if (clearState === "confirm") {
          confirmClearRef.current?.focus()
        } else if (clearState === "idle" && restoreClearFocus.current) {
          // Cancelling re-renders the original button; focus it, not the
          // unrelated history toggle above.
          restoreClearFocus.current = false
          clearButtonRef.current?.focus()
        }
      }, [clearState])

      const run = async (rawQuery, nextLimit) => {
        const nextQuery = String(rawQuery ?? "").trim()
        if (nextQuery === "") return
        setValidation("")
        setHistoryNotice("")
        rememberQuickSearchLimit(nextLimit)
        const key = quickViewKey(sessionId)
        quickViewAborts.get(key)?.abort()
        const controller = new AbortController()
        quickViewAborts.set(key, controller)
        updateQuickViewState(sessionId, {
          query: nextQuery,
          requestQuery: nextQuery,
          limit: nextLimit,
          status: "loading",
          message: "",
        })
        try {
          const response = await fetch(QUICK_SEARCH_PATH, {
            method: "POST",
            headers: {
              "content-type": "application/json",
            },
            body: JSON.stringify({ query: nextQuery, limit: nextLimit }),
            signal: controller.signal,
          })
          const payload = await response.json().catch(() => undefined)
          if (!response.ok) {
            throw new Error(payload?.error?.message ?? `HTTP ${response.status}`)
          }
          if (payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? "search failed")
          }
          if (quickViewAborts.get(key) !== controller) return
          const value = payload.value ?? {}
          const sources = Array.isArray(value.sources) ? value.sources : []
          quickViewAborts.delete(key)
          updateQuickViewState(sessionId, {
            status: "ready",
            resultQuery: nextQuery,
            limit: nextLimit,
            sources,
            truncated: value.truncated === true,
            message: "",
          })
          setAnnounceVersion((value) => value + 1)
          const nextHistory = rememberQuickSearch(nextQuery, nextLimit)
          if (mounted.current) setHistory(nextHistory)
        } catch (error) {
          if (controller.signal.aborted) return
          if (quickViewAborts.get(key) === controller) quickViewAborts.delete(key)
          updateQuickViewState(sessionId, {
            status: "error",
            limit: nextLimit,
            message: error instanceof Error ? error.message : String(error),
          })
          setAnnounceVersion((value) => value + 1)
        }
      }

      const submit = (event) => {
        event.preventDefault()
        if (state.query.trim() === "") {
          setValidation(t("quick.queryRequired"))
          inputRef.current?.focus()
          return
        }
        setValidation("")
        run(state.query, state.limit)
      }

      const cancel = () => {
        const key = quickViewKey(sessionId)
        quickViewAborts.get(key)?.abort()
        quickViewAborts.delete(key)
        updateQuickViewState(sessionId, { status: "idle", message: "" })
      }

      // Changing the result limit only stages the choice: a `<select>` change
      // must not submit the search by itself, so the user re-runs it explicitly.
      const changeLimit = (next) => {
        rememberQuickSearchLimit(next)
        updateQuickViewState(sessionId, { limit: next })
      }

      const chooseHistory = (item) => {
        const nextLimit = QUICK_SEARCH_LIMITS.includes(item.limit) ? item.limit : state.limit
        updateQuickViewState(sessionId, { query: item.query })
        run(item.query, nextLimit)
      }

      const confirmClear = () => {
        setHistory(clearQuickSearchHistory())
        setHistoryNotice(t("quick.historyCleared"))
        setAnnounceVersion((value) => value + 1)
        setClearState("idle")
        inputRef.current?.focus()
      }

      const removeHistory = (query) => {
        const next = removeQuickSearchHistory(query)
        setHistory(next)
        setHistoryNotice(t("quick.historyRemoved", { query }))
        setAnnounceVersion((value) => value + 1)
        if (next.length === 0) {
          setShowHistory(false)
          inputRef.current?.focus()
        } else {
          historyToggleRef.current?.focus()
        }
      }

      const useInComposer = (rawQuery) => {
        const query = String(rawQuery ?? "").trim()
        if (query === "" || typeof insertIntoComposer !== "function") return
        let result = "unavailable"
        try {
          result = insertIntoComposer(query)
        } catch {
          result = "unavailable"
        }
        setHistoryNotice(
          result === "applied"
            ? t("quick.composerAdded", { query })
            : result === "blocked"
              ? t("quick.composerBlocked")
              : t("quick.composerUnavailable"),
        )
        setAnnounceVersion((value) => value + 1)
      }

      const cancelClear = () => {
        restoreClearFocus.current = true
        setClearState("idle")
      }

      // Only outcomes are announced: the visible "searching" text is an
      // interstitial state, and the live region stays mounted so a completed
      // search or a failure never updates a node that was just replaced.
      const announcement =
        state.status === "error"
          ? t("quick.searchError", { query: state.requestQuery, message: state.message })
          : state.status === "ready"
            ? state.sources.length === 0
              ? t("quick.noResults")
              : state.truncated
                ? t("quick.truncated", { count: state.sources.length })
                : t("quick.resultsAnnounce", { count: state.sources.length })
            : ""
      const liveMessage = historyNotice !== "" ? historyNotice : announcement
      const repeatSuffix =
        announceVersion % 2 === 1 ? String.fromCharCode(0x200b) : ""
      const liveText = liveMessage === "" ? "" : `${liveMessage}${repeatSuffix}`

      // Keep the previous results visible while a new search is in flight, so
      // the layout and reading position do not collapse on every submission.
      const results =
        state.resultQuery !== ""
          ? h(
              "div",
              { className: "wsq-results-wrap" },
              h(
                "div",
                { className: "wsq-result-head" },
                h(
                  "p",
                  { className: "wsq-result-context" },
                  t("quick.resultQuery", { query: state.resultQuery }),
                ),
                state.sources.length > 0
                  ? h(MarkdownCopyButton, {
                      t,
                      text: markdownLinkList(state.sources),
                      labelKey: "copy.results",
                      hintKey: "copy.resultsHint",
                    })
                  : null,
              ),
              state.sources.length === 0
                ? h("p", { className: "wsq-status" }, t("quick.noResults"))
                : h(
                    "ul",
                    { className: "wsq-results", role: "list" },
                    state.sources.map((source, index) =>
                      h(QuickSearchResult, { key: `${index}:${source.url}`, source, index, t }),
                    ),
                  ),
              state.truncated
                ? h(
                    "p",
                    { className: "wsq-status" },
                    t("quick.truncated", { count: state.sources.length }),
                  )
                : null,
            )
          : null

      return h(
        "div",
        { className: "wsq-page" },
        h(
          "div",
          { className: "wsq-head" },
          h(
            "div",
            { className: "wsq-title-row" },
            h("h2", { className: "wsq-title" }, t("quick.title")),
            h(
              ui.Tooltip,
              {
                label: t("quick.desc"),
                side: "bottom",
                maxWidth: 360,
                openOnClick: true,
              },
              h(
                "button",
                {
                  className: "wsq-help",
                  type: "button",
                  title: t("quick.help"),
                  "aria-label": t("quick.help"),
                },
                "?",
              ),
            ),
            history.length > 0
              ? h(
                  "button",
                  {
                    className: "wsq-history-toggle",
                    type: "button",
                    "aria-expanded": showHistory ? "true" : "false",
                    "aria-controls": historyId,
                    ref: historyToggleRef,
                    onClick: () => setShowHistory((value) => !value),
                  },
                  `${t("quick.history")} (${history.length})`,
                )
              : null,
          ),
          h("p", { className: "wsq-status" }, t("quick.scopeNote")),
        ),
        h(
          "search",
          null,
          h(
            "form",
            { className: "wsq-form", noValidate: true, onSubmit: submit },
            h("label", { className: "wsl-sr", htmlFor: queryId }, t("quick.inputLabel")),
            h("input", {
              id: queryId,
              name: "query",
              className: "wsq-input",
              type: "search",
              value: state.query,
              placeholder: t("quick.placeholder"),
              required: true,
              "aria-invalid": validation !== "" ? "true" : undefined,
              "aria-describedby": validation !== "" ? queryErrorId : undefined,
              autoCorrect: "off",
              autoCapitalize: "none",
              spellCheck: false,
              enterKeyHint: "search",
              ref: inputRef,
              onChange: (event) => {
                if (validation !== "") setValidation("")
                updateQuickViewState(sessionId, { query: event.target.value })
              },
            }),
            h("label", { className: "wsl-sr", htmlFor: limitId }, t("quick.limit")),
            h(
              "span",
              { className: "wsq-select-wrap" },
              h(
                "select",
                {
                  id: limitId,
                  name: "limit",
                  className: "wsq-select",
                  value: String(state.limit),
                  disabled: state.status === "loading",
                  onChange: (event) => changeLimit(Number(event.target.value)),
                },
                QUICK_SEARCH_LIMITS.map((value) =>
                  h("option", { key: value, value: String(value) }, t("quick.limitOption", { count: value })),
                ),
              ),
              h(
                "span",
                { className: "wsq-select-icon", "aria-hidden": "true" },
                h("svg", { viewBox: "0 0 12 12" }, h("path", { d: "M2.5 4.5L6 8l3.5-3.5" })),
              ),
            ),
            h(
              "button",
              {
                className: "wsq-submit",
                type: "submit",
                disabled: state.status === "loading",
              },
              t("quick.search"),
            ),
            typeof insertIntoComposer === "function"
              ? h(
                  "button",
                  {
                    className: "wsq-to-composer",
                    type: "button",
                    title: t("quick.toComposerHint"),
                    disabled: state.query.trim() === "",
                    onClick: () => useInComposer(state.query),
                  },
                  t("quick.toComposer"),
                )
              : null,
          ),
        ),
        validation !== ""
          ? h(
              "p",
              { className: "wsq-status wsq-error", role: "alert", id: queryErrorId },
              validation,
            )
          : null,
        h(
          "p",
          {
            className: "wsl-sr",
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
          },
          liveText,
        ),
        history.length > 0
          ? h(
              "div",
              { className: "wsq-history", id: historyId, hidden: !showHistory },
              h(
                "div",
                { className: "wsq-history-head" },
                h("span", null, t("quick.history")),
                clearState === "confirm"
                  ? h(
                      "span",
                      {
                        className: "wsq-history-confirm",
                        role: "group",
                        "aria-label": t("quick.clearHistory"),
                      },
                      h(
                        "button",
                        {
                          className: "wsq-history-clear wsq-history-confirm-yes",
                          type: "button",
                          ref: confirmClearRef,
                          onClick: confirmClear,
                        },
                        t("quick.confirmClear"),
                      ),
                      h(
                        "button",
                        {
                          className: "wsq-history-clear",
                          type: "button",
                          onClick: cancelClear,
                        },
                        t("quick.cancel"),
                      ),
                    )
                  : h(
                      "button",
                      {
                        className: "wsq-history-clear",
                        type: "button",
                        ref: clearButtonRef,
                        onClick: () => setClearState("confirm"),
                      },
                      t("quick.clearHistory"),
                    ),
              ),
              h(
                "div",
                { className: "wsq-chips" },
                history.map((item, index) =>
                  h(
                    "span",
                    {
                      key: `${index}:${item.query}`,
                      className: "wsq-chip-wrap",
                    },
                    h(
                      "button",
                      {
                        className: "wsq-chip",
                        type: "button",
                        title: item.query,
                        onClick: () => chooseHistory(item),
                      },
                      item.query,
                    ),
                    h(
                      "button",
                      {
                        className: "wsq-chip-remove",
                        type: "button",
                        title: t("quick.removeHistory", { query: item.query }),
                        "aria-label": t("quick.removeHistory", { query: item.query }),
                        onClick: () => removeHistory(item.query),
                      },
                      "×",
                    ),
                  ),
                ),
              ),
            )
          : null,
        state.status === "loading"
          ? h(
              "div",
              { className: "wsq-results-wrap", "aria-busy": "true" },
              h(
                "p",
                { className: "wsq-status" },
                h("progress", {
                  className: "wsq-progress",
                  "aria-label": t("quick.searching"),
                }),
                t("quick.searchingQuery", { query: state.requestQuery }),
                h("button", { className: "wsq-cancel", type: "button", onClick: cancel }, t("quick.cancel")),
              ),
              results,
            )
          : state.status === "error"
            ? h(
                React.Fragment,
                null,
                h("p", { className: "wsq-status wsq-error" }, t("quick.searchError", { query: state.requestQuery, message: state.message })),
                results,
              )
            : (results ??
                h(
                  "p",
                  { className: "wsq-status" },
                  history.length === 0 ? t("quick.empty") : t("quick.historyEmpty"),
                )),
      )
    }

    /** Format an ISO timestamp as local date+time for the log list. */
    const LOG_TIME = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })

    function logTime(value) {
      if (typeof value !== "string" || value === "") return ""
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? value : LOG_TIME.format(date)
    }

    /** Time-only formatter: the day now lives in the list's sticky header. */
    const LOG_CLOCK = new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })

    function logClock(value) {
      if (typeof value !== "string" || value === "") return ""
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? value : LOG_CLOCK.format(date)
    }

    /** Local `YYYY-MM-DD` key; grouping must follow the reader's zone. */
    function logDayKey(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ""
      const month = String(date.getMonth() + 1).padStart(2, "0")
      const day = String(date.getDate()).padStart(2, "0")
      return `${date.getFullYear()}-${month}-${day}`
    }

    function logDayLabel(key, t) {
      const today = logDayKey(new Date().toISOString())
      if (key === today) return t("log.today")
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      return key === logDayKey(yesterday.toISOString()) ? t("log.yesterday") : key
    }

    /** Empty filter state shared by the config card and the statistics tab. */
    function emptyLogFilters() {
      return { q: "", tool: "", status: "", from: "", to: "", host: "", session: "", turn: "" }
    }

    /** Build the same-origin query for page reads and streaming exports. */
    function logFilterParams(filters) {
      const params = new URLSearchParams()
      if (filters.q.trim() !== "") params.set("q", filters.q.trim())
      if (filters.tool !== "") params.set("tool", filters.tool)
      if (filters.status !== "") params.set("status", filters.status)
      if (filters.from !== "") params.set("from", filters.from)
      if (filters.to !== "") params.set("to", filters.to)
      if (filters.host.trim() !== "") params.set("host", filters.host.trim())
      if (filters.session.trim() !== "") params.set("session", filters.session.trim())
      const turn = filters.turn.trim()
      if (/^\d+$/.test(turn)) params.set("turn", turn)
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        if (zone) params.set("tz", zone)
      } catch {
        /* keep the host default when the browser exposes no zone */
      }
      return params
    }

    function logFiltersActive(filters) {
      return (
        filters.q.trim() !== "" ||
        filters.tool !== "" ||
        filters.status !== "" ||
        filters.from !== "" ||
        filters.to !== "" ||
        filters.host.trim() !== "" ||
        filters.session.trim() !== "" ||
        filters.turn.trim() !== ""
      )
    }

    /** Read-only audit details: metadata, request content, sources and errors. */
    function LogRecordDetails({ record, id, t }) {
      const isSearch = record.tool === "web_search"
      const queries = Array.isArray(record.queries) ? record.queries : []
      const sources = Array.isArray(record.sources)
        ? record.sources.filter((source) => source !== null && typeof source === "object") : []
      const field = (label, value) => h("div", { className: "wsl-log-fact", key: label },
        h("dt", null, label), h("dd", null, value))
      const section = (label, content, key = label) => h("section", { className: "wsl-log-section", key },
        h("h4", { className: "wsl-log-detail-label" }, label), content)
      const sourceList = (items, offset = 0) => h("ol", { className: "wsl-log-sources", role: "list", start: offset + 1 },
        items.map((source, index) => {
          const url = typeof source.url === "string" ? source.url : ""
          const title = typeof source.title === "string" && source.title !== "" ? source.title : url
          return h("li", { className: "wsl-log-source", key: `${index}:${url}` },
            h("span", { className: "wsl-log-source-index", "aria-hidden": "true" }, String(offset + index + 1)),
            h("div", { className: "wsl-log-source-body" },
              h(ExternalLink, { className: "wsl-log-source-title", href: url, title: `${title} — ${url}` }, title),
              h("span", { className: "wsl-log-source-domain", title: url }, hostOf(url) || url)))
        }))
      return h("div", { className: "wsl-log-detail", id },
        h("dl", { className: "wsl-log-facts" },
          typeof record.ok === "boolean" || Number.isFinite(record.statusCode) ? field(t("log.outcome"),
            h("span", { className: record.ok === false ? "wsl-log-status-err" : "wsl-log-outcome" },
              [typeof record.ok === "boolean" ? t(record.ok ? "log.ok" : "log.failed") : null,
                Number.isFinite(record.statusCode) ? `HTTP ${record.statusCode}` : null].filter(Boolean).join(" · "))) : null,
          Number.isFinite(record.executeMs) ? field(t("log.executionLabel"), t("log.duration", { ms: record.executeMs }))
            : Number.isFinite(record.durationMs) ? field(t("log.durationLabel"), t("log.duration", { ms: record.durationMs })) : null,
          Number.isFinite(record.queueMs) ? field(t("log.queueLabel"), t("log.duration", { ms: record.queueMs })) : null,
          Number.isInteger(record.turn) ? field(t("log.turnLabel"), t("log.turn", { turn: record.turn })) : null),
        isSearch && queries.length > 0 ? section(t("log.queries"),
          h("ul", { className: "wsl-log-queries", role: "list" }, queries.map((query, index) =>
            h("li", { className: "wsl-log-query", key: index }, query)))) : null,
        !isSearch && typeof record.url === "string" ? section(t("log.requestUrl"),
          h("div", { className: "wsl-log-url" }, h(ExternalLink, { href: record.url }, record.url))) : null,
        !isSearch && typeof record.finalUrl === "string" && record.finalUrl !== "" && record.finalUrl !== record.url
          ? section(t("log.finalUrl"), h("div", { className: "wsl-log-url" },
              h(ExternalLink, { href: record.finalUrl }, record.finalUrl))) : null,
        record.ok === false && (record.error?.message || record.error?.code)
          ? section(t("log.errorDetails"), h("div", { className: "wsl-log-error" },
              record.error.code ? h("strong", { className: "wsl-log-error-code" }, String(record.error.code)) : null,
              record.error.message ? h("p", null, record.error.message) : null)) : null,
        isSearch && sources.length > 0 ? section(
          h(React.Fragment, null, t("log.sources"), h("span", { className: "wsl-log-section-count" }, t("log.sourceCount", { count: sources.length }))),
          h("div", { className: "wsl-log-source-results" }, sourceList(sources)), "sources") : null)
    }

    /** Shared explorer with controlled filters for statistics drill-down. */
    function LogExplorer({ t, filters, onChange }) {
      const uid = React.useId()
      const searchId = `wsl-log-search-${uid}`
      const [records, setRecords] = React.useState([])
      const [total, setTotal] = React.useState(0)
      const [offset, setOffset] = React.useState(0)
      const [loading, setLoading] = React.useState(false)
      const [error, setError] = React.useState("")
      const [expanded, setExpanded] = React.useState(null)
      // Text filters are edited locally and committed after a pause, so an IME
      // composition (pinyin letters) never reaches the host as a query.
      const [draft, setDraft] = React.useState(() => ({
        q: filters.q,
        host: filters.host,
        session: filters.session,
        turn: filters.turn,
      }))
      const [composing, setComposing] = React.useState(false)
      const committedRef = React.useRef({
        q: filters.q,
        host: filters.host,
        session: filters.session,
        turn: filters.turn,
      })
      const limit = 50
      const requestIdRef = React.useRef(0)
      const controllerRef = React.useRef(null)

      const load = React.useCallback(
        (reset) => {
          const nextOffset = reset ? 0 : offset
          const requestId = ++requestIdRef.current
          controllerRef.current?.abort()
          const controller = typeof AbortController === "function" ? new AbortController() : undefined
          controllerRef.current = controller
          setLoading(true)
          setError("")
          const params = logFilterParams(filters)
          params.set("offset", String(nextOffset))
          params.set("limit", String(limit))
          fetch(`${LOG_BROWSER_PATH}?${params.toString()}`, {
            ...(controller === undefined ? {} : { signal: controller.signal }),
          })
            .then((response) => response.json())
            .then((payload) => {
              if (requestIdRef.current !== requestId || controller?.signal.aborted) return
              if (payload?.ok) {
                const value = payload.value
                setRecords((previous) => (reset ? value.records : [...previous, ...value.records]))
                setTotal(value.total)
                setOffset(nextOffset + value.records.length)
              } else {
                setError(payload?.error?.message ?? "unknown error")
              }
            })
            .catch((err) => {
              if (requestIdRef.current !== requestId || controller?.signal.aborted) return
              setError(err instanceof Error ? err.message : String(err))
            })
            .finally(() => {
              if (requestIdRef.current === requestId && !controller?.signal.aborted) setLoading(false)
            })
        },
        [offset, filters],
      )

      const filterKey = [
        filters.q,
        filters.tool,
        filters.status,
        filters.from,
        filters.to,
        filters.host,
        filters.session,
        filters.turn,
      ].join("\u0000")

      // Fetch the first page when the panel opens or any filter changes.
      React.useEffect(() => {
        load(true)
        setExpanded(null)
        return () => {
          requestIdRef.current += 1
          controllerRef.current?.abort()
        }
        // The primitive filter key is the intended dependency; callers rebuild
        // the filter object on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [filterKey])

      React.useEffect(() => {
        writeUrlLogFilters(filters)
        // The primitive filter key is the intended dependency; callers rebuild
        // the filter object on every render.
      }, [filterKey])

      // Adopt filters changed elsewhere (drill-down, clear) instead of fighting
      // them: the draft only wins for text the reader is currently typing.
      React.useEffect(() => {
        const applied = committedRef.current
        const next = {
          q: filters.q,
          host: filters.host,
          session: filters.session,
          turn: filters.turn,
        }
        if (
          next.q === applied.q &&
          next.host === applied.host &&
          next.session === applied.session &&
          next.turn === applied.turn
        ) {
          return
        }
        committedRef.current = next
        setDraft(next)
      }, [filters.q, filters.host, filters.session, filters.turn])

      const commitDraft = React.useCallback(() => {
        const applied = committedRef.current
        if (
          draft.q === applied.q &&
          draft.host === applied.host &&
          draft.session === applied.session &&
          draft.turn === applied.turn
        ) {
          return
        }
        committedRef.current = {
          q: draft.q,
          host: draft.host,
          session: draft.session,
          turn: draft.turn,
        }
        onChange({
          ...filters,
          q: draft.q,
          host: draft.host,
          session: draft.session,
          turn: draft.turn,
        })
      }, [draft, filters, onChange])

      // One request per typing pause; nothing while an IME composition is live.
      React.useEffect(() => {
        if (composing) return undefined
        const applied = committedRef.current
        if (
          draft.q === applied.q &&
          draft.host === applied.host &&
          draft.session === applied.session &&
          draft.turn === applied.turn
        ) {
          return undefined
        }
        const timer = setTimeout(commitDraft, LOG_FILTER_DEBOUNCE_MS)
        return () => clearTimeout(timer)
      }, [draft, composing, commitDraft])

      const patch = (next) => onChange({ ...filters, ...next })
      const hasFilters = logFiltersActive(filters)
      const hasMore = offset < total
      // Records arrive newest-first, so a single pass yields contiguous day
      // groups; the date leaves every row and becomes a sticky header.
      const groups = []
      for (const record of records) {
        const key = logDayKey(record.ts)
        const last = groups[groups.length - 1]
        if (last !== undefined && last.key === key) last.records.push(record)
        else groups.push({ key, records: [record] })
      }

      const renderRecord = (record, index) => {
        const callId = typeof record.callId === "string" ? record.callId : String(index)
        const isSearch = record.tool === "web_search"
        const isOpen = expanded === callId
        const detailId = `${uid}-record-${encodeURIComponent(`${record.ts ?? ""}-${callId}`)}`
        const summary = isSearch
          ? Array.isArray(record.queries)
            ? record.queries.join(" · ")
            : ""
          : typeof record.url === "string"
            ? record.url
            : ""
        return h(
          "li",
          {
            className: "wsl-log-row",
            key: callId,
            "data-failed": record.ok === false ? "true" : undefined,
          },
          // The whole row head is the toggle: repeating "show details" on every
          // line said nothing the chevron does not say for free.
          h(
            "button",
            {
              type: "button",
              className: "wsl-log-row-toggle",
              "aria-expanded": isOpen ? "true" : "false",
              "aria-controls": detailId,
              onClick: () => setExpanded(isOpen ? null : callId),
            },
            h("span", { className: "wsl-log-time", title: logTime(record.ts) }, logClock(record.ts)),
            h(
              "span",
              {
                className: `wsl-log-tool ${isSearch ? "wsl-log-tool-search" : "wsl-log-tool-fetch"}`,
              },
              isSearch ? t("log.toolSearch") : t("log.toolFetch"),
            ),
            // Only failures earn a visible badge: most records succeed, and a
            // green "ok" pill on every row drowns out the one row that matters.
            // The outcome stays in the tree as screen-reader-only text.
            record.ok === false
              ? h("span", { className: "wsl-log-status wsl-log-status-err" }, t("log.failed"))
              : h("span", { className: "wsl-sr" }, t("log.ok")),
            h("span", { className: "wsl-log-summary", title: summary }, summary),
            h("span", { className: "wsl-log-chevron", "aria-hidden": "true" }),
          ),
          isOpen
            ? h(LogRecordDetails, { record, id: detailId, t })
            : null,
        )
      }

      return h(
        "div",
        { className: "wsl-log-explorer" },
        h(
          "div",
          { className: "wsl-log-search" },
          h("label", { className: "wsl-sr", htmlFor: searchId }, t("log.searchLabel")),
          h("input", {
            id: searchId,
            type: "search",
            className: "wsl-log-search-input",
            placeholder: t("log.searchPlaceholder"),
            value: draft.q,
            onChange: (event) => setDraft((prev) => ({ ...prev, q: event.target.value })),
            onCompositionStart: () => setComposing(true),
            onCompositionEnd: () => setComposing(false),
            onKeyDown: (event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              commitDraft()
            },
            "aria-label": t("log.searchLabel"),
          }),
          h(
            "button",
            {
              type: "button",
              className: "wsl-log-refresh",
              onClick: () => {
                if (
                  !hasFilters &&
                  draft.q === "" &&
                  draft.host === "" &&
                  draft.session === "" &&
                  draft.turn === ""
                ) {
                  return
                }
                onChange(emptyLogFilters())
              },
            },
            t("log.reset"),
          ),
          h(
            "button",
            {
              type: "button",
              className: "wsl-log-refresh",
              disabled: loading,
              onClick: () => {
                const applied = committedRef.current
                // An unchanged draft means "reload"; a pending edit means "run it now".
                if (
                  draft.q === applied.q &&
                  draft.host === applied.host &&
                  draft.session === applied.session &&
                  draft.turn === applied.turn
                ) {
                  load(true)
                }
                else commitDraft()
              },
            },
            t("log.search"),
          ),
        ),
        h(
          "div",
          { className: "wsl-log-filter-grid" },
          h(
            "select",
            {
              className: "wsl-log-select",
              value: filters.tool,
              "aria-label": t("log.filterTool"),
              onChange: (event) => patch({ tool: event.target.value }),
            },
            h("option", { value: "" }, t("log.filterAllTools")),
            h("option", { value: "web_search" }, t("log.toolSearch")),
            h("option", { value: "web_fetch" }, t("log.toolFetch")),
          ),
          h(
            "select",
            {
              className: "wsl-log-select",
              value: filters.status,
              "aria-label": t("log.filterStatus"),
              onChange: (event) => patch({ status: event.target.value }),
            },
            h("option", { value: "" }, t("log.filterAllStatuses")),
            h("option", { value: "ok" }, t("log.ok")),
            h("option", { value: "failed" }, t("log.failed")),
          ),
          h(
            "label",
            { className: "wsl-log-date-field" },
            h(
              "span",
              { className: "wsl-log-date-label", "aria-hidden": "true" },
              t("log.filterFromShort"),
            ),
            h("input", {
              type: "date",
              className: "wsl-log-date-input",
              value: filters.from,
              "aria-label": t("log.filterFrom"),
              onChange: (event) => patch({ from: event.target.value }),
            }),
          ),
          h(
            "label",
            { className: "wsl-log-date-field" },
            h(
              "span",
              { className: "wsl-log-date-label", "aria-hidden": "true" },
              t("log.filterToShort"),
            ),
            h("input", {
              type: "date",
              className: "wsl-log-date-input",
              value: filters.to,
              "aria-label": t("log.filterTo"),
              onChange: (event) => patch({ to: event.target.value }),
            }),
          ),
          h("input", {
            type: "search",
            className: "wsl-log-search-input wsl-log-host",
            placeholder: t("log.filterHostPlaceholder"),
            value: draft.host,
            "aria-label": t("log.filterHost"),
            onChange: (event) => setDraft((prev) => ({ ...prev, host: event.target.value })),
            onCompositionStart: () => setComposing(true),
            onCompositionEnd: () => setComposing(false),
            onKeyDown: (event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              commitDraft()
            },
          }),
          h("input", {
            type: "search",
            className: "wsl-log-search-input wsl-log-session",
            placeholder: t("log.filterSessionPlaceholder"),
            value: draft.session,
            "aria-label": t("log.filterSession"),
            onChange: (event) => setDraft((prev) => ({ ...prev, session: event.target.value })),
            onCompositionStart: () => setComposing(true),
            onCompositionEnd: () => setComposing(false),
            onKeyDown: (event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              commitDraft()
            },
          }),
          h("input", {
            type: "search",
            inputMode: "numeric",
            className: "wsl-log-search-input wsl-log-turn",
            placeholder: t("log.filterTurnPlaceholder"),
            value: draft.turn,
            "aria-label": t("log.filterTurn"),
            onChange: (event) =>
              setDraft((prev) => ({
                ...prev,
                turn: event.target.value.replace(/[^\d]/g, ""),
              })),
            onKeyDown: (event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              commitDraft()
            },
          }),
        ),
        // The live region stays mounted so state changes are announced; the
        // visible line only appears while something is actually happening.
        h(
          "p",
          { className: "wss-sr", role: "status", "aria-live": "polite" },
          loading ? t("log.loading") : error !== "" ? t("log.loadFailed", { message: error }) : "",
        ),
        loading
          ? h(
              "div",
              { className: "wsl-log-skeleton", "aria-hidden": "true" },
              h("span", { className: "wss-skeleton wss-skeleton-line" }),
              h("span", { className: "wss-skeleton wss-skeleton-line wss-skeleton-short" }),
              h("span", { className: "wss-skeleton wss-skeleton-line wss-skeleton-medium" }),
            )
          : null,
        error !== ""
          ? h(
              "div",
              { className: "wsl-log-meta" },
              h("span", { "aria-hidden": "true" }, t("log.loadFailed", { message: error })),
              h(
                "button",
                {
                  type: "button",
                  className: "wsl-log-retry",
                  onClick: () => load(true),
                },
                t("log.retry"),
              ),
            )
          : null,
        records.length === 0 && !loading
          ? h(
              "div",
              { className: "wsl-log-empty" },
              h("p", null, hasFilters ? t("log.noMatches") : t("log.empty")),
              h(
                "p",
                { className: "wsl-log-empty-hint" },
                hasFilters ? t("log.noMatchesHint") : t("log.emptyHint"),
              ),
            )
          : h(
              "div",
              {
                className: "wsl-log-groups",
                role: "group",
                tabIndex: 0,
                "aria-label": t("log.listLabel"),
              },
              groups.map((group) =>
                h(
                  "section",
                  { className: "wsl-log-group", key: group.key === "" ? "unknown" : group.key },
                  h("h3", { className: "wsl-log-day" }, logDayLabel(group.key, t)),
                  h("ul", { className: "wsl-log-list" }, group.records.map(renderRecord)),
                ),
              ),
            ),
        hasMore && records.length > 0
          ? h(
              "button",
              {
                type: "button",
                className: "wsl-log-more",
                disabled: loading,
                onClick: () => load(false),
              },
              t("log.loadMore", { count: total - offset }),
            )
          : null,
      )
    }

    /**
     * In-config audit log browser. Collapsed by default so the settings form
     * stays the primary surface; expanding mounts the shared explorer.
     */
    function LogBrowser({ t }) {
      const [open, setOpen] = React.useState(false)
      const [filters, setFilters] = useStoredState(
        STORED_KEYS.logFilters,
        emptyLogFilters,
        sanitizeStoredLogFilters,
      )
      return h(
        "div",
        { className: "wsl-log" },
        h(
          "div",
          { className: "wsl-log-head" },
          h(
            "div",
            null,
            h("h3", { className: "wsl-log-title" }, t("log.title")),
            h("p", { className: "wsl-log-desc" }, t("log.desc")),
          ),
          h(
            "div",
            { className: "wsl-log-actions" },
            h(
              "button",
              {
                type: "button",
                className: "wsl-log-toggle",
                onClick: () => setOpen((value) => !value),
                "aria-expanded": open ? "true" : "false",
              },
              open ? t("log.close") : t("log.open"),
            ),
          ),
        ),
        open ? h(LogExplorer, { t, filters, onChange: setFilters }) : null,
      )
    }

    /**
     * Search statistics view, shared by the right-sidebar tab and the global
     * left-nav panel (`page` switches the heading level and wide layout).
     *
     * The host aggregates the JSONL audit log; this view only renders the
     * payload, so switching keyword mode or the visible top N never triggers
     * another log scan. `refresh=1` bypasses the host's short-lived cache.
     */
    function StatsPanel({ t, page = false, openPluginConfig, sessionList }) {
      const uid = React.useId()
      const filterId = `wss-filter-${uid}`
      const tableId = `wss-table-${uid}`
      const callsTabId = `wss-calls-tab-${uid}`
      const keywordsTabId = `wss-keywords-tab-${uid}`
      const cloudTabId = `wss-cloud-tab-${uid}`
      const fetchTabId = `wss-fetch-tab-${uid}`
      const qualityTabId = `wss-quality-tab-${uid}`
      const hostsTabId = `wss-hosts-tab-${uid}`
      const logsTabId = `wss-logs-tab-${uid}`
      const callsPanelId = `wss-calls-panel-${uid}`
      const keywordsPanelId = `wss-keywords-panel-${uid}`
      const cloudPanelId = `wss-cloud-panel-${uid}`
      const fetchPanelId = `wss-fetch-panel-${uid}`
      const qualityPanelId = `wss-quality-panel-${uid}`
      const hostsPanelId = `wss-hosts-panel-${uid}`
      const fetchDescId = `wss-fetch-desc-${uid}`
      const durationTipId = `wss-duration-tip-${uid}`
      const logsPanelId = `wss-logs-panel-${uid}`
      const [days, setDays] = useStoredState(STORED_KEYS.statsDays, 30, storedIn(STATS_RANGES))
      const [rangeMode, setRangeMode] = useStoredState(
        STORED_KEYS.statsRangeMode,
        "preset",
        storedIn(["preset", "custom"]),
      )
      const [customFrom, setCustomFrom] = useStoredState(STORED_KEYS.statsFrom, "", storedDay)
      const [customTo, setCustomTo] = useStoredState(STORED_KEYS.statsTo, "", storedDay)
      const [data, setData] = React.useState(null)
      const [previous, setPrevious] = React.useState(null)
      const [status, setStatus] = React.useState("loading")
      const [error, setError] = React.useState("")
      const [view, setView] = useStoredState(STORED_KEYS.statsView, "calls", storedIn(STATS_VIEWS))
      const [mode, setMode] = useStoredState(STORED_KEYS.statsMode, "queries", storedIn(STATS_MODES))
      const [topN, setTopN] = useStoredState(
        STORED_KEYS.statsTopN,
        20,
        storedIn(STATS_TOP_OPTIONS),
      )
      const [filter, setFilter] = React.useState("")
      const [appliedFilter, setAppliedFilter] = React.useState("")
      const [showTable, setShowTable] = React.useState(false)
      const [fetchDescOpen, setFetchDescOpen] = React.useState(false)
      const [drawer, setDrawer] = React.useState(null)
      const [hostSort, setHostSort] = useStoredState(
        STORED_KEYS.statsHostSort,
        "appearances",
        storedIn(HOST_SORT_VALUES),
      )
      const [hostQuery, setHostQuery] = React.useState("")
      const [hostFilter, setHostFilter] = React.useState("all")

      const drawerRef = React.useRef(null)
      React.useEffect(() => {
        const dialog = drawerRef.current
        if (drawer === null || dialog === null) return undefined
        dialog.showModal()
        return () => { if (dialog.open) dialog.close() }
      }, [drawer])
      const [logFilters, setLogFilters] = useStoredState(
        STORED_KEYS.logFilters,
        emptyLogFilters,
        sanitizeStoredLogFilters,
      )
      const [reload, setReload] = React.useState(0)
      const controllerRef = React.useRef(null)
      // One-shot refresh nonce: set by the refresh/retry buttons and consumed by
      // the very next request, so `refresh=1` never sticks to later range or
      // filter changes (which would bypass the host cache from then on).
      const refreshRef = React.useRef(false)
      const autoRefreshAtRef = React.useRef(0)
      const requestAutoRefresh = React.useCallback(() => {
        const now = Date.now()
        if (now - autoRefreshAtRef.current < 3000) return
        autoRefreshAtRef.current = now
        refreshRef.current = true
        setReload((value) => value + 1)
      }, [])

      // Refresh once when the page regains focus or becomes visible again.
      React.useEffect(() => {
        if (typeof window === "undefined" || typeof document === "undefined") return undefined
        const onFocus = () => {
          if (document.visibilityState !== "hidden") requestAutoRefresh()
        }
        const onVisibility = () => {
          if (document.visibilityState === "visible") requestAutoRefresh()
        }
        window.addEventListener("focus", onFocus)
        document.addEventListener("visibilitychange", onVisibility)
        return () => {
          window.removeEventListener("focus", onFocus)
          document.removeEventListener("visibilitychange", onVisibility)
        }
      }, [requestAutoRefresh])

      // Refresh once whenever the set of running sessions changes.
      React.useEffect(() => {
        if (
          sessionList === undefined ||
          sessionList === null ||
          typeof sessionList.subscribe !== "function"
        ) {
          return undefined
        }
        const runningIds = (state) => {
          const ids = new Set()
          const byId = state?.byId ?? {}
          for (const [id, row] of Object.entries(byId)) {
            if (row?.running === true) ids.add(id)
          }
          return ids
        }
        let previous = runningIds(sessionList.getSnapshot?.())
        const unsubscribe = sessionList.subscribe(() => {
          const next = runningIds(sessionList.getSnapshot?.())
          let changed = next.size !== previous.size
          if (!changed) {
            for (const id of next) {
              if (!previous.has(id)) {
                changed = true
                break
              }
            }
          }
          previous = next
          if (changed) requestAutoRefresh()
        })
        return typeof unsubscribe === "function" ? unsubscribe : undefined
      }, [sessionList, requestAutoRefresh])

      // The host filters the full retained keyword table; debounce the input so
      // typing does not trigger one log scan per keystroke.
      React.useEffect(() => {
        const timer = setTimeout(() => setAppliedFilter(filter.trim()), 300)
        return () => clearTimeout(timer)
      }, [filter])

      React.useEffect(() => {
        const controller = typeof AbortController === "function" ? new AbortController() : undefined
        controllerRef.current = controller
        setStatus("loading")
        setError("")
        setPrevious(null)
        const params = new URLSearchParams()
        if (
          rangeMode === "custom" &&
          storedDay(customFrom) !== undefined &&
          storedDay(customTo) !== undefined
        ) {
          params.set("from", customFrom)
          params.set("to", customTo)
        } else {
          params.set("days", String(days))
        }
        let zone = ""
        try {
          zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
        } catch {
          zone = ""
        }
        if (zone !== "") params.set("tz", zone)
        if (appliedFilter !== "") params.set("q", appliedFilter)
        // A manual refresh asks the host to skip its result cache, once.
        const forceRefresh = refreshRef.current === true
        refreshRef.current = false
        if (forceRefresh) params.set("refresh", "1")
        fetch(`${STATS_PATH}?${params.toString()}`, {
          ...(controller === undefined ? {} : { signal: controller.signal }),
        })
          .then((response) => response.json())
          .then((payload) => {
            if (controller?.signal.aborted) return
            if (payload?.ok === true && payload.value !== undefined) {
              setData(payload.value)
              setStatus("ready")
            } else {
              setError(payload?.error?.message ?? t("stats.unknownError"))
              setStatus("error")
            }
          })
          .catch((err) => {
            if (controller?.signal.aborted) return
            setError(err instanceof Error ? err.message : String(err))
            setStatus("error")
          })
        return () => {
          if (controller !== undefined) controller.abort()
        }
      }, [days, reload, appliedFilter, rangeMode, customFrom, customTo])

      React.useEffect(() => {
        if (data === null || typeof data.from !== "string" || typeof data.to !== "string") {
          return undefined
        }
        const span = inclusiveDaySpan(data.from, data.to)
        if (span <= 0) return undefined
        const previousTo = shiftDayString(data.from, -1)
        const previousFrom = shiftDayString(previousTo, -(span - 1))
        const params = new URLSearchParams({ from: previousFrom, to: previousTo })
        if (typeof data.timeZone === "string" && data.timeZone !== "") {
          params.set("tz", data.timeZone)
        }
        const controller = typeof AbortController === "function" ? new AbortController() : undefined
        setPrevious(null)
        fetch(`${STATS_PATH}?${params.toString()}`, {
          ...(controller === undefined ? {} : { signal: controller.signal }),
        })
          .then((response) => response.json())
          .then((payload) => {
            if (controller?.signal.aborted) return
            setPrevious(payload?.ok === true && payload.value !== undefined ? payload.value : null)
          })
          .catch(() => {
            if (controller?.signal.aborted) return
            setPrevious(null)
          })
        return () => {
          if (controller !== undefined) controller.abort()
        }
      }, [data])

      const total = data?.totals ?? {
        calls: 0,
        queries: 0,
        sessions: 0,
        failedCalls: 0,
        sources: 0,
      }
      const daily = Array.isArray(data?.daily) ? data.daily : []
      const fetchStats = data?.fetch ?? {
        calls: 0,
        failedCalls: 0,
        succeededCalls: 0,
        failedRate: 0,
        truncatedCalls: 0,
        distinctHosts: 0,
        statuses: [],
        hosts: [],
        errors: [],
      }
      const fetchStatuses = Array.isArray(fetchStats.statuses) ? fetchStats.statuses : []
      const fetchHosts = Array.isArray(fetchStats.hosts) ? fetchStats.hosts : []
      const fetchErrors = Array.isArray(fetchStats.errors) ? fetchStats.errors : []
      const hosts = Array.isArray(data?.hosts) ? data.hosts : []
      const quality = data?.quality ?? {
        funnel: { searches: 0, sources: 0, cited: 0, fetches: 0, fetchSucceeded: 0 },
        avgSourcesPerSearch: 0,
        searchTruncatedCalls: 0,
        searchTruncatedRate: 0,
        fetchCoverage: 0,
        fetchSuccessRate: 0,
        sourceHosts: [],
        duration: { samples: 0, avg: 0, p50: 0, p95: 0, slowCalls: 0, thresholdMs: 3000, calls: [] },
        citation: {
          turns: 0,
          sessions: 0,
          cited: 0,
          returned: 0,
          rate: 0,
          window: { cited: 0, returned: 0, rate: 0 },
        },
      }
      const qualityDuration = quality.duration ?? {
        samples: 0,
        avg: 0,
        p50: 0,
        p95: 0,
        slowCalls: 0,
        thresholdMs: 3000,
      }
      const qualityDuplicates = data?.duplicates ?? {
        queries: { total: 0, distinct: 0, redundant: 0, items: [] },
        fetches: { total: 0, distinct: 0, redundant: 0, items: [] },
      }
      const duplicateQueries = Array.isArray(qualityDuplicates.queries?.items)
        ? qualityDuplicates.queries.items
        : []
      const duplicateFetches = Array.isArray(qualityDuplicates.fetches?.items)
        ? qualityDuplicates.fetches.items
        : []
      const qualityHosts = Array.isArray(quality.sourceHosts) ? quality.sourceHosts : []
      const durationCalls = Array.isArray(qualityDuration.calls) ? qualityDuration.calls : []
      // The audit writer is best-effort; a dropped record means the log has a
      // gap, so surface it instead of leaving it in the host log only.
      const writerHealth = data && typeof data.writer === "object" && data.writer !== null ? data.writer : null
      const writerDropped = Number(writerHealth?.dropped ?? 0)
      const writerWarning =
        writerDropped > 0
          ? h(
              "p",
              { className: "wss-writer-warning", role: "status" },
              t("stats.writerWarning", { count: writerDropped }),
            )
          : null
      const hostPreview = qualityHosts.slice(0, 10)
      const durationPreview = durationCalls.slice(0, 10)
      // Bars scale against the whole window, not the truncated preview, so the
      // visible rows keep their true proportion.
      const hostFillMax = qualityHosts.reduce((max, item) => Math.max(max, item.count), 0)
      const durationFillMax = durationCalls.reduce((max, call) => Math.max(max, call.ms), 0)
      const keywords = data?.keywords?.[mode] ?? { total: 0, distinct: 0, overflow: 0, items: [] }
      const needle = filter.trim().toLowerCase()
      const matched = (Array.isArray(keywords.items) ? keywords.items : []).filter(
        (item) => needle === "" || item.text.toLowerCase().includes(needle),
      )
      const visible = matched.slice(0, topN)
      const maxCount = matched.reduce((max, item) => Math.max(max, item.count), 0)
      // The cloud always reflects the tokenised view, even while the ranked
      // list is showing whole queries.
      const termsStats = data?.keywords?.terms ?? {
        total: 0,
        distinct: 0,
        overflow: 0,
        items: [],
      }
      const termItems = Array.isArray(termsStats.items) ? termsStats.items : []
      const cloudWords = termItems.slice(0, 30)
      const cloudMax = cloudWords.reduce((max, item) => Math.max(max, item.count), 0)
      const dailyMax = daily.reduce((max, entry) => Math.max(max, entry.calls), 0)
      const peak = daily.reduce(
        (best, entry) => (entry.calls > (best?.calls ?? 0) ? entry : best),
        undefined,
      )
      const isEmpty =
        status === "ready" &&
        total.calls === 0 &&
        total.failedCalls === 0 &&
        fetchStats.calls === 0
      const failedPercent = fetchStats.failedRate * 100
      const failedRateText = t("stats.percent", {
        percent:
          failedPercent >= 10 || failedPercent === 0
            ? String(Math.round(failedPercent))
            : failedPercent.toFixed(1),
      })
      // Drill-down always starts from a clean filter set so a keyword click
      // never inherits a stale day or host from an earlier drill.
      const drillToLogs = (patch) => {
        setLogFilters({ ...emptyLogFilters(), ...patch })
        setView("logs")
      }
      const resetViewPreferences = () => {
        setFilter("")
        setAppliedFilter("")
        setHostQuery("")
        setHostFilter("all")
        clearStoredViewState()
      }
      const exportHref = (format) => {
        const params = new URLSearchParams()
        if (
          rangeMode === "custom" &&
          storedDay(customFrom) !== undefined &&
          storedDay(customTo) !== undefined
        ) {
          params.set("from", customFrom)
          params.set("to", customTo)
        } else {
          params.set("days", String(days))
        }
        params.set("format", format)
        let zone = ""
        try {
          zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
        } catch {
          zone = ""
        }
        if (zone !== "") params.set("tz", zone)
        if (appliedFilter !== "") params.set("q", appliedFilter)
        return `${STATS_PATH}?${params.toString()}`
      }

      // Freshness, zone and coverage live in one tooltip: the toolbar row has
      // no room for three statements, and they only matter on demand.
      const coverageNote = data?.coverage?.earliestDay
        ? t("stats.coverage", { day: data.coverage.earliestDay })
        : t("stats.coverageUnknown")
      const metaTitle =
        data === null
          ? undefined
          : [
              t("stats.updatedAt", { time: logTime(data.generatedAt) }),
              t("stats.timeZone", { zone: data.timeZone }),
              coverageNote,
            ].join(" · ")

      const metric = (label, value, options) => {
        const content = [
          h("span", { className: "wss-metric-label", key: "label" }, label),
          h("strong", { className: "wss-metric-value", key: "value" }, String(value)),
        ]
        if (typeof options?.delta === "string" && options.delta !== "") {
          content.push(
            h("span", { className: "wss-metric-delta", key: "delta" }, options.delta),
          )
        }
        if (options?.onClick === undefined) {
          return h("div", { className: "wss-metric" }, content)
        }
        return h(
          "button",
          {
            type: "button",
            className: "wss-metric wss-metric-action",
            title: options.hint,
            onClick: options.onClick,
          },
          content,
        )
      }

      const previousTotals = previous?.totals
      const comparison = (key) => {
        const prior = previousTotals?.[key]
        const current = total[key]
        if (typeof prior !== "number" || typeof current !== "number") return undefined
        let change
        if (prior === 0) {
          change = current === 0 ? "0%" : t("stats.compareNew")
        } else {
          const percent = Math.round(((current - prior) / prior) * 100)
          change = `${percent >= 0 ? "+" : ""}${percent}%`
        }
        return t("stats.compare", { change })
      }

      const enterCustomRange = () => {
        setRangeMode("custom")
        if (customFrom === "" || customTo === "") {
          const to = typeof data?.to === "string" ? data.to : localDayString(new Date())
          const from = typeof data?.from === "string" ? data.from : shiftDayString(to, -(days - 1))
          setCustomFrom(from)
          setCustomTo(to)
        }
      }

      const rangeButtons = h(
        "div",
        { className: "wss-seg", role: "radiogroup", "aria-label": t("stats.rangeGroup") },
        [
          ...STATS_RANGES.map((value) =>
            h(
              "button",
              {
                key: value,
                type: "button",
                className: "wss-seg-btn",
                role: "radio",
                "aria-checked": rangeMode === "preset" && days === value ? "true" : "false",
                tabIndex: rangeMode === "preset" && days === value ? 0 : -1,
                onKeyDown: radioKeyDown,
                onClick: () => {
                  setRangeMode("preset")
                  setDays(value)
                },
              },
              t("stats.range", { count: value }),
            ),
          ),
          h(
            "button",
            {
              key: "custom",
              type: "button",
              className: "wss-seg-btn",
              role: "radio",
              "aria-checked": rangeMode === "custom" ? "true" : "false",
              tabIndex: rangeMode === "custom" ? 0 : -1,
              onKeyDown: radioKeyDown,
              onClick: enterCustomRange,
            },
            t("stats.rangeCustom"),
          ),
        ],
      )

      const customRangeInputs =
        rangeMode === "custom"
          ? h(
              "div",
              { className: "wss-custom-range" },
              h(
                "label",
                { className: "wss-custom-date" },
                h("span", { className: "wss-sr" }, t("stats.rangeFrom")),
                h("input", {
                  type: "date",
                  className: "wss-date",
                  value: customFrom,
                  "aria-label": t("stats.rangeFrom"),
                  onChange: (event) => setCustomFrom(event.target.value),
                }),
              ),
              h("span", { className: "wss-date-sep", "aria-hidden": "true" }, "–"),
              h(
                "label",
                { className: "wss-custom-date" },
                h("span", { className: "wss-sr" }, t("stats.rangeTo")),
                h("input", {
                  type: "date",
                  className: "wss-date",
                  value: customTo,
                  "aria-label": t("stats.rangeTo"),
                  onChange: (event) => setCustomTo(event.target.value),
                }),
              ),
            )
          : null

      const modeButtons = h(
        "div",
        { className: "wss-seg", role: "radiogroup", "aria-label": t("stats.modeGroup") },
        [
          ["queries", t("stats.modeQuery")],
          ["terms", t("stats.modeTerm")],
        ].map(([value, label]) =>
          h(
            "button",
            {
              key: value,
              type: "button",
              className: "wss-seg-btn",
              role: "radio",
              "aria-checked": mode === value ? "true" : "false",
              tabIndex: mode === value ? 0 : -1,
              onKeyDown: radioKeyDown,
              onClick: () => setMode(value),
            },
            label,
          ),
        ),
      )

      const cloudPanel = h(
        "section",
        {
          className: "wss-panel",
          role: "tabpanel",
          id: cloudPanelId,
          "aria-labelledby": cloudTabId,
          hidden: view !== "cloud",
        },
        cloudWords.length === 0
          ? h("p", { className: "wss-empty-inline" }, t("stats.noKeywords"))
          : h(
              React.Fragment,
              null,
              h(
                "ul",
                { className: "wss-cloud", "aria-label": t("stats.cloudLabel") },
                cloudWords.map((item, index) => {
                  const ratio = cloudMax > 0 ? Math.sqrt(item.count / cloudMax) : 0
                  return h(
                    "li",
                    { key: item.text },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "wss-cloud-word",
                        "data-top": index === 0 ? "true" : undefined,
                        style: {
                          fontSize: `${12 + Math.round(ratio * 14)}px`,
                          opacity: 0.6 + 0.4 * ratio,
                        },
                        title: t("stats.count", { count: item.count }),
                        "aria-label": t("stats.cloudWord", {
                          text: item.text,
                          count: item.count,
                        }),
                        onClick: () => {
                          setFilter(item.text)
                          setView("keywords")
                        },
                      },
                      item.text,
                    ),
                  )
                }),
              ),
              h(
                "p",
                { className: "wss-meta" },
                t("stats.termsTotal", { count: termsStats.total }),
                termsStats.distinct > 0
                  ? ` · ${t("stats.distinct", { count: termsStats.distinct })}`
                  : null,
                termsStats.overflow > 0
                  ? ` · ${t("stats.overflow", { count: termsStats.overflow })}`
                  : null,
              ),
            ),
        h("p", { className: "wss-hint" }, t("stats.cloudHint")),
      )

      const rankList = (items, labelOf, { className = "wss-rank", labelClass, bar } = {}) =>
        h(
          "ol",
          { className },
          items.map((item, index) =>
            h(
              "li",
              {
                className: "wss-rank-row",
                key: `${labelOf(item)}:${index}`,
                style:
                  bar === undefined
                    ? undefined
                    : { "--wss-fill": `${Math.round((bar.value(item) / Math.max(1, bar.max)) * 100)}%` },
              },
              h(
                "span",
                {
                  className: labelClass === undefined ? "wss-rank-label" : `wss-rank-label ${labelClass(item)}`,
                  title: labelOf(item),
                },
                labelOf(item),
              ),
              // The ranked column is already numbers under a counted heading, so
              // the visible unit is dropped; the screen-reader text keeps it.
              h("span", { className: "wss-rank-count", "aria-hidden": "true" }, String(item.count)),
              h("span", { className: "wss-sr" }, t("stats.count", { count: item.count })),
            ),
          ),
        )

      // Keep the list to one row; the overflow is reported next to the heading
      // instead of growing the panel by one line per status code. The five most
      // Every status renders; the row wraps on its own, so the count adapts to
      // the column width instead of being capped at a fixed number. Worded
      // statuses still trail the compact codes.
      const visibleStatuses = [
        ...fetchStatuses.filter((item) => /^\d+$/.test(item.status)),
        ...fetchStatuses.filter((item) => !/^\d+$/.test(item.status)),
      ]

      const statusLabel = (status) =>
        status === "error"
          ? t("stats.fetchStatusError")
          : status === "unknown"
            ? t("stats.fetchStatusUnknown")
            : status

      // HTTP class drives the badge tint: 2xx good, 3xx informational, 4xx the
      // caller's fault, 5xx the server's, and the two synthetic values stay
      // neutral so they never look like a real code.
      const statusTone = (status) => {
        if (status === "error") return "wss-status-error"
        if (status === "unknown") return "wss-status-unknown"
        const code = Number(status)
        if (!Number.isFinite(code)) return "wss-status-unknown"
        if (code >= 500) return "wss-status-error"
        if (code >= 400) return "wss-status-warn"
        if (code >= 300) return "wss-status-redirect"
        return "wss-status-ok"
      }

      const fetchPanel = h(
        "section",
        {
          className: "wss-panel",
          role: "tabpanel",
          id: fetchPanelId,
          "aria-labelledby": fetchTabId,
          hidden: view !== "fetch",
        },
        // Always rendered so `aria-controls` resolves; `hidden` keeps it out of
        // the accessibility tree while collapsed.
        h(
          "p",
          { className: "wss-hint", id: fetchDescId, hidden: !fetchDescOpen },
          t("stats.fetchDesc"),
        ),
        fetchStats.calls === 0
          ? h("p", { className: "wss-empty-inline" }, t("stats.fetchNoData"))
          : h(
              React.Fragment,
              null,
              h(
                "div",
                { className: "wss-metrics wss-fetch-metrics" },
                metric(t("stats.metricFetchCalls"), fetchStats.calls),
                // The rate rides along with the count it qualifies instead of
                // occupying a card of its own.
                metric(
                  t("stats.metricFetchFailed"),
                  t("stats.metricFetchFailedValue", {
                    count: fetchStats.failedCalls,
                    percent: failedRateText,
                  }),
                  {
                    onClick: () => drillToLogs({ tool: "web_fetch", status: "failed" }),
                    hint: t("stats.drillFetchFailed"),
                  },
                ),
                metric(t("stats.metricFetchHosts"), fetchStats.distinctHosts),
              ),
              fetchStats.truncatedCalls > 0
                ? h(
                    "p",
                    { className: "wss-hint" },
                    t("stats.fetchTruncated", { count: fetchStats.truncatedCalls }),
                  )
                : null,
              h(
                "div",
                { className: "wss-fetch-grid" },
                h(
                  "div",
                  null,
                  h("h3", { className: "wss-subhead" }, t("stats.fetchStatusTitle")),
                  rankList(visibleStatuses, (item) => statusLabel(item.status), {
                    className: "wss-rank wss-rank-inline",
                    labelClass: (item) => statusTone(item.status),
                  }),
                ),
                h(
                  "div",
                  null,
                  h("h3", { className: "wss-subhead" }, t("stats.fetchHostsTitle")),
                  rankList(fetchHosts, (item) => item.host),
                ),
                h(
                  "div",
                  null,
                  h("h3", { className: "wss-subhead" }, t("stats.fetchErrorsTitle")),
                  fetchErrors.length > 0
                    ? rankList(fetchErrors, (item) => item.code)
                    : h("p", { className: "wss-rank-empty" }, t("stats.fetchErrorsEmpty")),
                ),
              ),
            ),
      )

      const durationRow = (call, index) =>
        h(
          "li",
          {
            className: "wss-duration-row",
            key: `${call.ts}:${index}`,
            style: { "--wss-fill": `${Math.round((call.ms / Math.max(1, durationFillMax)) * 100)}%` },
          },
          h("span", { className: "wss-duration-ms" }, t("stats.ms", { ms: call.ms })),
          h(
            "span",
            { className: "wss-duration-tool" },
            t(call.tool === "web_fetch" ? "log.toolFetch" : "log.toolSearch"),
          ),
          h(
            "span",
            { className: "wss-duration-label", title: typeof call.label === "string" ? call.label : undefined },
            typeof call.label === "string" && call.label !== "" ? call.label : "—",
          ),
          h(
            "time",
            { className: "wss-duration-time", dateTime: call.ts, title: logTime(call.ts) },
            logClock(call.ts),
          ),
        )

      const qualityPercent = (fraction) => {
        const percent = fraction * 100
        return t("stats.percent", {
          percent:
            percent >= 10 || percent === 0 ? String(Math.round(percent)) : percent.toFixed(1),
        })
      }

      const qualityPanel = h(
        "section",
        {
          className: "wss-panel",
          role: "tabpanel",
          id: qualityPanelId,
          "aria-labelledby": qualityTabId,
          hidden: view !== "quality",
        },
        quality.funnel.searches === 0 && quality.funnel.fetches === 0
          ? h("p", { className: "wss-empty-inline" }, t("stats.empty"))
          : h(
              React.Fragment,
              null,
              h(
                "div",
                {
                  className: "wss-funnel",
                  role: "group",
                  "aria-label": t("stats.funnelLabel"),
                },
                [
                  ["searches", t("stats.funnelSearches"), quality.funnel.searches],
                  ["sources", t("stats.funnelSources"), quality.funnel.sources],
                  ["cited", t("stats.funnelCited"), quality.funnel.cited],
                  ["fetches", t("stats.funnelFetches"), quality.funnel.fetches],
                  ["succeeded", t("stats.funnelSucceeded"), quality.funnel.fetchSucceeded],
                ].map(([key, label, value]) =>
                  h(
                    "div",
                    { className: "wss-funnel-step", key },
                    h("span", { className: "wss-funnel-value" }, String(value)),
                    h("span", { className: "wss-funnel-label" }, label),
                  ),
                ),
              ),
              h(
                "div",
                { className: "wss-metrics wss-quality-metrics" },
                metric(t("stats.metricAvgSources"), quality.avgSourcesPerSearch.toFixed(1)),
                metric(
                  t("stats.metricFetchCoverage"),
                  qualityPercent(quality.fetchCoverage),
                ),
                metric(
                  t("stats.metricFetchSuccess"),
                  qualityPercent(quality.fetchSuccessRate),
                ),
                metric(
                  t("stats.metricCitationRate"),
                  qualityPercent(quality.citation.window.rate),
                ),
                metric(
                  t("stats.metricSessionCitationRate"),
                  qualityPercent(quality.citation.rate),
                ),
                metric(t("stats.metricCitedSources"), quality.citation.cited),
                metric(
                  t("stats.metricP50"),
                  qualityDuration.samples > 0 ? t("stats.ms", { ms: qualityDuration.p50 }) : "—",
                ),
                metric(
                  t("stats.metricP95"),
                  qualityDuration.samples > 0 ? t("stats.ms", { ms: qualityDuration.p95 }) : "—",
                ),
              ),
              h(
                "div",
                { className: "wss-fetch-grid wss-quality-grid" },
                h(
                  "div",
                  null,
                  h("h3", { className: "wss-subhead" }, t("stats.sourceHostsTitle")),
                  hostPreview.length > 0
                    ? rankList(hostPreview, (item) => item.host, {
                        bar: { max: hostFillMax, value: (item) => item.count },
                      })
                    : h("p", { className: "wss-rank-empty" }, t("stats.noSourceHosts")),
                  qualityHosts.length > hostPreview.length
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "wss-link",
                          onClick: () => setDrawer("hosts"),
                        },
                        t("stats.showAll", { count: qualityHosts.length }),
                      )
                    : null,
                ),
                h(
                  "div",
                  null,
                  h(
                    "div",
                    { className: "wss-subhead-row" },
                    h("h3", { className: "wss-subhead" }, t("stats.durationTitle")),
                    // Hover/focus tooltip rather than an inline disclosure: the
                    // scope note is a reminder, not panel content.
                    h(
                      "span",
                      { className: "wss-tip" },
                      h(
                        "button",
                        {
                          type: "button",
                          className: "wss-info",
                          "aria-label": t("stats.durationHintToggle"),
                          "aria-describedby": durationTipId,
                        },
                        "?",
                      ),
                      h(
                        "span",
                        { className: "wss-tip-bubble", id: durationTipId, role: "tooltip" },
                        t("stats.durationHint", { ms: qualityDuration.thresholdMs }),
                      ),
                    ),
                  ),
                  qualityDuration.samples > 0
                    ? null
                    : h("p", { className: "wss-rank-empty" }, "—"),
                  durationPreview.length > 0
                    ? h("ol", { className: "wss-duration" }, durationPreview.map(durationRow))
                    : null,
                  durationCalls.length > durationPreview.length
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "wss-link",
                          onClick: () => setDrawer("durations"),
                        },
                        t("stats.showAll", { count: durationCalls.length }),
                      )
                    : null,
                ),
              ),
              h(
                "div",
                { className: "wss-fetch-grid wss-quality-grid" },
                h(
                  "div",
                  null,
                  h(
                    "h3",
                    { className: "wss-subhead" },
                    t("stats.duplicateQueriesTitle"),
                    qualityDuplicates.queries?.redundant > 0
                      ? ` · ${t("stats.duplicateRedundant", {
                          count: qualityDuplicates.queries.redundant,
                        })}`
                      : "",
                  ),
                  duplicateQueries.length > 0
                    ? rankList(duplicateQueries, (item) => item.text)
                    : h(
                        "p",
                        { className: "wss-rank-empty" },
                        t("stats.duplicateNoQueries"),
                      ),
                ),
                h(
                  "div",
                  null,
                  h(
                    "h3",
                    { className: "wss-subhead" },
                    t("stats.duplicateFetchesTitle"),
                    qualityDuplicates.fetches?.redundant > 0
                      ? ` · ${t("stats.duplicateRedundant", {
                          count: qualityDuplicates.fetches.redundant,
                        })}`
                      : "",
                  ),
                  duplicateFetches.length > 0
                    ? rankList(duplicateFetches, (item) => item.url)
                    : h(
                        "p",
                        { className: "wss-rank-empty" },
                        t("stats.duplicateNoFetches"),
                      ),
                ),
              ),
              h(
                "p",
                { className: "wss-hint" },
                t("stats.citationHint", {
                  sessions: quality.citation.sessions,
                  turns: quality.citation.turns,
                  cited: quality.citation.cited,
                  returned: quality.citation.returned,
                  windowCited: quality.citation.window.cited,
                  windowReturned: quality.citation.window.returned,
                }),
              ),
            ),
      )

      const hostSortValue = (row) => {
        if (hostSort === "citationRate") return row.citationRate ?? -1
        if (hostSort === "fetchFailed") return row.fetchFailed ?? 0
        if (hostSort === "avgFetchMs") return row.avgFetchMs ?? -1
        if (hostSort === "lastSeen") return row.lastSeen ? Date.parse(row.lastSeen) : -1
        return row.appearances ?? 0
      }
      const sortedHosts = hosts
        .slice()
        .sort(
          (left, right) =>
            hostSortValue(right) - hostSortValue(left) ||
            (left.host < right.host ? -1 : left.host > right.host ? 1 : 0),
        )
      const hostNeedle = hostQuery.trim().toLowerCase()
      const visibleHosts = sortedHosts.filter((row) => {
        if (hostNeedle !== "" && !row.host.toLowerCase().includes(hostNeedle)) return false
        if (hostFilter === "failed") return (row.fetchFailed ?? 0) > 0
        if (hostFilter === "lowCitation") {
          return typeof row.citationRate === "number" && row.citationRate < 0.5
        }
        return true
      })
      const hostsPanel = h(
        "section",
        {
          className: "wss-panel",
          role: "tabpanel",
          id: hostsPanelId,
          "aria-labelledby": hostsTabId,
          hidden: view !== "hosts",
        },
        h(
          "div",
          { className: "wss-hosts-tools" },
          h("p", { className: "wss-hint" }, t("stats.hostsHint")),
          h(
            "label",
            { className: "wss-host-search" },
            h("span", { className: "wss-sr" }, t("stats.hostSearchLabel")),
            h("input", {
              type: "search",
              className: "wss-filter",
              placeholder: t("stats.hostSearchPlaceholder"),
              value: hostQuery,
              "aria-label": t("stats.hostSearchLabel"),
              onChange: (event) => setHostQuery(event.target.value),
            }),
          ),
          h(
            "div",
            {
              className: "wss-seg",
              role: "radiogroup",
              "aria-label": t("stats.hostFilterGroup"),
            },
            [
              ["all", "stats.hostFilterAll"],
              ["failed", "stats.hostFilterFailed"],
              ["lowCitation", "stats.hostFilterLowCitation"],
            ].map(([value, key]) =>
              h(
                "button",
                {
                  key: value,
                  type: "button",
                  className: "wss-seg-btn",
                  role: "radio",
                  "aria-checked": hostFilter === value ? "true" : "false",
                  tabIndex: hostFilter === value ? 0 : -1,
                  title:
                    value === "lowCitation"
                      ? t("stats.hostFilterLowCitationHint")
                      : undefined,
                  onKeyDown: radioKeyDown,
                  onClick: () => setHostFilter(value),
                },
                t(key),
              ),
            ),
          ),
          h(
            "label",
            { className: "wss-top" },
            h("span", null, t("stats.hostSort")),
            h(
              "select",
              {
                className: "wss-select",
                value: hostSort,
                "aria-label": t("stats.hostSort"),
                onChange: (event) => setHostSort(event.target.value),
              },
              [
                ["appearances", "stats.hostSortAppearances"],
                ["citationRate", "stats.hostSortCitation"],
                ["fetchFailed", "stats.hostSortFailed"],
                ["avgFetchMs", "stats.hostSortAvg"],
                ["lastSeen", "stats.hostSortLastSeen"],
              ].map(([value, key]) =>
                h("option", { key: value, value }, t(key)),
              ),
            ),
          ),
        ),
        view !== "hosts"
          ? null
          : hosts.length === 0
            ? h("p", { className: "wss-empty-inline" }, t("stats.hostNoData"))
          : visibleHosts.length === 0
            ? h("p", { className: "wss-empty-inline" }, t("stats.hostFilterEmpty"))
          : h(
              "div",
              { className: "wss-table-wrap" },
              h(
                "table",
                { className: "wss-table" },
                h("caption", { className: "wss-sr" }, t("stats.hostsTitle")),
                h(
                  "thead",
                  null,
                  h(
                    "tr",
                    null,
                    h("th", { scope: "col" }, t("stats.host")),
                    h("th", { scope: "col" }, t("stats.hostAppearances")),
                    h("th", { scope: "col" }, t("stats.hostCitation")),
                    h("th", { scope: "col" }, t("stats.hostFetch")),
                    h("th", { scope: "col" }, t("stats.hostFetchAvg")),
                    h("th", { scope: "col" }, t("stats.hostLastSeen")),
                  ),
                ),
                h(
                  "tbody",
                  null,
                  visibleHosts.map((row) =>
                    h(
                      "tr",
                      { key: row.host },
                      h(
                        "th",
                        { scope: "row" },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "wss-host-link",
                            title: t("stats.viewLogs"),
                            onClick: () => drillToLogs({ host: row.host }),
                          },
                          row.host,
                        ),
                      ),
                      h(
                        "td",
                        {
                          title: t("stats.hostAppearancesTitle", {
                            count: row.appearances,
                            urls: row.sourceUrls,
                          }),
                        },
                        row.appearances,
                      ),
                      h(
                        "td",
                        {
                          title: t("stats.hostCitationTitle", {
                            cited: row.citedUrls,
                            returned: row.sourceUrls,
                          }),
                        },
                        row.citationRate === null ? "—" : qualityPercent(row.citationRate),
                      ),
                      h(
                        "td",
                        {
                          title: t("stats.hostFetchTitle", {
                            calls: row.fetchCalls,
                            failed: row.fetchFailed,
                          }),
                        },
                        row.fetchSuccessRate === null ? "—" : qualityPercent(row.fetchSuccessRate),
                      ),
                      h(
                        "td",
                        null,
                        row.avgFetchMs === null ? "—" : t("stats.ms", { ms: row.avgFetchMs }),
                      ),
                      h(
                        "td",
                        null,
                        !row.lastSeen
                          ? "—"
                          : h(
                              "time",
                              { dateTime: row.lastSeen, title: logTime(row.lastSeen) },
                              logTime(row.lastSeen),
                            ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
      )

      const logsPanel = h(
        "section",
        {
          className: "wss-panel",
          role: "tabpanel",
          id: logsPanelId,
          "aria-labelledby": logsTabId,
          hidden: view !== "logs",
        },
        view === "logs"
          ? h(LogExplorer, {
              t,
              filters: logFilters,
              onChange: setLogFilters,
            })
          : null,
      )

      const viewTabs = h(
        "div",
        { className: "wss-tabs-row" },
        h(
          "div",
          { className: "wss-tabs", role: "tablist", "aria-label": t("stats.viewGroup") },
          [
            ["calls", t("stats.metricCalls"), callsTabId, callsPanelId],
            ["keywords", t("stats.keywordsTitle"), keywordsTabId, keywordsPanelId],
            ["cloud", t("stats.cloudTitle"), cloudTabId, cloudPanelId],
            ["fetch", t("stats.tabFetch"), fetchTabId, fetchPanelId],
            ["quality", t("stats.tabQuality"), qualityTabId, qualityPanelId],
            ["hosts", t("stats.tabHosts"), hostsTabId, hostsPanelId],
            ["logs", t("stats.tabLogs"), logsTabId, logsPanelId],
          ].map(([value, label, tabId, panelId]) =>
            h(
              "button",
              {
                key: value,
                type: "button",
                role: "tab",
                id: tabId,
                className: "wss-tab",
                "aria-selected": view === value ? "true" : "false",
                "aria-controls": panelId,
                tabIndex: view === value ? 0 : -1,
                onKeyDown: tabKeyDown,
                onClick: () => setView(value),
              },
              label,
            ),
          ),
        ),
        // The fetch scope note lives outside the tablist: only the fetch tab
        // needs it, and a non-tab control inside role="tablist" is invalid.
        view === "fetch"
          ? h(
              "button",
              {
                type: "button",
                className: "wss-info",
                "aria-label": t("stats.fetchDescToggle"),
                "aria-expanded": fetchDescOpen ? "true" : "false",
                "aria-controls": fetchDescId,
                title: t("stats.fetchDescToggle"),
                onClick: () => setFetchDescOpen((value) => !value),
              },
              "?",
            )
          : null,
      )

      const dailyTable = showTable
        ? h(
            "div",
            { className: "wss-table-wrap", id: tableId },
            h(
              "table",
              { className: "wss-table" },
              h("caption", { className: "wss-sr" }, t("stats.dailyTable")),
              h(
                "thead",
                null,
                h(
                  "tr",
                  null,
                  h("th", { scope: "col" }, t("stats.day")),
                  h("th", { scope: "col" }, t("stats.calls")),
                  h("th", { scope: "col" }, t("stats.queries")),
                  h("th", { scope: "col" }, t("stats.sessions")),
                  h("th", { scope: "col" }, t("stats.failed")),
                ),
              ),
              h(
                "tbody",
                null,
                daily
                  .slice()
                  .reverse()
                  .map((entry) =>
                    h(
                      "tr",
                      { key: entry.day },
                      h(
                        "th",
                        { scope: "row" },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "wss-day-link",
                            title: t("stats.drillDay", { day: entry.day }),
                            "aria-label": t("stats.drillDay", { day: entry.day }),
                            onClick: () => drillToLogs({ from: entry.day, to: entry.day }),
                          },
                          h("time", { dateTime: entry.day }, entry.day),
                        ),
                      ),
                      h("td", null, String(entry.calls)),
                      h("td", null, String(entry.queries)),
                      h("td", null, String(entry.sessions)),
                      h("td", null, String(entry.failedCalls)),
                    ),
                  ),
              ),
            ),
          )
        : null

      const keywordRow = (item, index) => {
        const percent = keywords.total > 0 ? (item.count / keywords.total) * 100 : 0
        const width = maxCount > 0 ? (item.count / maxCount) * 100 : 0
        return h(
          "li",
          { className: "wss-keyword", key: `${index}:${item.text}` },
          h(
            "button",
            {
              type: "button",
              className: "wss-keyword-row",
              title: t("stats.filterBy", { text: item.text }),
              onClick: () => setFilter(item.text),
            },
            h("span", { className: "wss-keyword-rank" }, String(index + 1)),
            h(
              "span",
              { className: "wss-keyword-main" },
              h("span", { className: "wss-keyword-text" }, item.text),
              h(
                "span",
                { className: "wss-keyword-track", "aria-hidden": "true" },
                h("span", { className: "wss-keyword-fill", style: { width: `${width}%` } }),
              ),
            ),
            h("span", { className: "wss-keyword-count" }, t("stats.count", { count: item.count })),
            h(
              "span",
              { className: "wss-keyword-share" },
              t("stats.percent", {
                percent: percent >= 10 ? String(Math.round(percent)) : percent.toFixed(1),
              }),
            ),
          ),
          h(
            "button",
            {
              type: "button",
              className: "wss-keyword-logs",
              title: t("stats.drillKeyword", { text: item.text }),
              "aria-label": t("stats.drillKeyword", { text: item.text }),
              onClick: () => drillToLogs({ q: item.text }),
            },
            t("stats.tabLogs"),
          ),
        )
      }

      let body
      if (status === "error") {
        body = h(
          "div",
          { className: "wss-state" },
          h("p", { className: "wss-error" }, t("stats.loadFailed", { message: error })),
          h(
            "button",
            {
              type: "button",
              className: "wss-retry",
              onClick: () => {
                refreshRef.current = true
                setReload((value) => value + 1)
              },
            },
            t("stats.retry"),
          ),
        )
      } else if (status === "loading" && data === null) {
        body = h(
          "div",
          { className: "wss-state wss-skeleton-state", "aria-busy": "true" },
          h("progress", { className: "wss-sr", "aria-label": t("stats.loading") }),
          h(
            "div",
            { className: "wss-skeleton-grid", "aria-hidden": "true" },
            [0, 1, 2, 3].map((index) =>
              h("span", { key: index, className: "wss-skeleton wss-skeleton-metric" }),
            ),
          ),
          h("span", { className: "wss-skeleton wss-skeleton-chart", "aria-hidden": "true" }),
        )
      } else if (isEmpty && view !== "logs") {
        body = h(
          "div",
          { className: "wss-state wss-state-empty" },
          h("p", { className: "wss-empty" }, t("stats.empty")),
          h("p", { className: "wss-hint" }, t("stats.emptyHint")),
          h("p", { className: "wss-hint" }, t("stats.coverageUnknown")),
          h(
            "button",
            { type: "button", className: "wss-retry", onClick: () => setView("logs") },
            t("stats.viewLogs"),
          ),
        )
      } else {
        body = h(
          React.Fragment,
          null,
          h(
            "div",
            { className: "wss-metrics" },
            metric(t("stats.metricCalls"), total.calls, { delta: comparison("calls") }),
            metric(t("stats.metricQueries"), total.queries, { delta: comparison("queries") }),
            metric(t("stats.metricSessions"), total.sessions, { delta: comparison("sessions") }),
            metric(t("stats.metricFailed"), total.failedCalls, {
              onClick: () => drillToLogs({ status: "failed" }),
              hint: t("stats.drillFailed"),
              delta: comparison("failedCalls"),
            }),
          ),
          viewTabs,
          h(
            "section",
            {
              className: "wss-panel",
              role: "tabpanel",
              id: callsPanelId,
              "aria-labelledby": callsTabId,
              hidden: view !== "calls",
            },
            h(
              "div",
              { className: "wss-panel-tools" },
              h(
                "button",
                {
                  type: "button",
                  className: "wss-link",
                  "aria-expanded": showTable ? "true" : "false",
                  "aria-controls": tableId,
                  onClick: () => setShowTable((value) => !value),
                },
                showTable ? t("stats.collapseTable") : t("stats.toggleTable"),
              ),
            ),
            h(
              "div",
              { className: "wss-chart-wrap" },
              h(
                "div",
                {
                  className: "wss-chart",
                  role: "group",
                  "aria-label": t("stats.chartSummary", {
                    total: total.calls,
                    peak: peak?.calls ?? 0,
                    day: peak?.day ?? data.from,
                  }),
                },
                daily.map((entry) =>
                  h(
                    "button",
                    {
                      type: "button",
                      className: "wss-bar-slot",
                      key: entry.day,
                      title: t("stats.drillDay", { day: entry.day }),
                      "aria-label": t("stats.drillDay", { day: entry.day }),
                      onClick: () => drillToLogs({ from: entry.day, to: entry.day }),
                    },
                    h("div", {
                      className: "wss-bar",
                      style: {
                        height: `${
                          dailyMax === 0
                            ? 0
                            : Math.max(entry.calls > 0 ? 4 : 0, (entry.calls / dailyMax) * 100)
                        }%`,
                      },
                      title: `${entry.day} · ${t("stats.count", { count: entry.calls })}`,
                    }),
                  ),
                ),
              ),
              h(
                "div",
                { className: "wss-axis" },
                h("time", { dateTime: data.from }, data.from),
                h("time", { dateTime: data.to }, data.to),
              ),
            ),
            dailyTable,
          ),
          h(
            "section",
            {
              className: "wss-panel",
              role: "tabpanel",
              id: keywordsPanelId,
              "aria-labelledby": keywordsTabId,
              hidden: view !== "keywords",
            },
            h(
              "div",
              { className: "wss-keyword-toolbar" },
              h("label", { className: "wss-sr", htmlFor: filterId }, t("stats.filterLabel")),
              h("input", {
                id: filterId,
                type: "search",
                className: "wss-filter",
                placeholder: t("stats.filterPlaceholder"),
                value: filter,
                "aria-label": t("stats.filterLabel"),
                onChange: (event) => setFilter(event.target.value),
              }),
              filter === ""
                ? null
                : h(
                    "button",
                    { type: "button", className: "wss-link", onClick: () => setFilter("") },
                    t("stats.filterClear"),
                  ),
              h(
                "label",
                { className: "wss-top" },
                h("span", null, t("stats.topGroup")),
                h(
                  "select",
                  {
                    className: "wss-select",
                    value: String(topN),
                    "aria-label": t("stats.topGroup"),
                    onChange: (event) => setTopN(Number(event.target.value)),
                  },
                  STATS_TOP_OPTIONS.map((value) =>
                    h("option", { key: value, value: String(value) }, t("stats.topOption", { count: value })),
                  ),
                ),
              ),
              modeButtons,
            ),
            h(
              "p",
              { className: "wss-meta" },
              mode === "queries"
                ? t("stats.queriesTotal", { count: keywords.total })
                : t("stats.termsTotal", { count: keywords.total }),
              keywords.distinct > 0 ? ` · ${t("stats.distinct", { count: keywords.distinct })}` : null,
              keywords.overflow > 0 ? ` · ${t("stats.overflow", { count: keywords.overflow })}` : null,
            ),
            keywords.total === 0
              ? h("p", { className: "wss-empty-inline" }, t("stats.noKeywords"))
              : visible.length === 0
                ? h("p", { className: "wss-empty-inline" }, t("stats.noMatches"))
                : h("ol", { className: "wss-keywords" }, visible.map(keywordRow)),
            mode === "terms" ? h("p", { className: "wss-hint" }, t("stats.termHint")) : null,
          ),
          cloudPanel,
          fetchPanel,
          qualityPanel,
          hostsPanel,
          logsPanel,
        )
      }

      const drawerPanel =
        drawer === null
          ? null
          : h(
              "dialog",
              {
                className: "wss-drawer",
                ref: drawerRef,
                closedby: "any",
                "aria-labelledby": `wss-drawer-title-${uid}`,
                onClose: (event) => { if (!event.currentTarget.open) setDrawer(null) },
              },
              h(
                "div",
                { className: "wss-drawer-content" },
                h(
                  "div",
                  { className: "wss-drawer-head" },
                  h(
                    "h1",
                    { className: "wss-drawer-title", id: `wss-drawer-title-${uid}` },
                    drawer === "hosts" ? t("stats.drawerHosts") : t("stats.drawerDurations"),
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      className: "wss-link",
                      autoFocus: true,
                      onClick: () => drawerRef.current?.close(),
                    },
                    t("stats.close"),
                  ),
                ),
                h(
                  "div",
                  { className: "wss-drawer-body" },
                  drawer === "hosts"
                    ? qualityHosts.length > 0
                      ? rankList(qualityHosts, (item) => item.host)
                      : h("p", { className: "wss-rank-empty" }, t("stats.noSourceHosts"))
                    : durationCalls.length > 0
                      ? h("ol", { className: "wss-duration" }, durationCalls.map(durationRow))
                      : h("p", { className: "wss-rank-empty" }, "—"),
                ),
              ),
            )

      return h(
        "div",
        { className: "wss-page" },
        h(
          "div",
          { className: "wss-head" },
          h(
            "div",
            { className: "wss-title-row" },
            h(page ? "h1" : "h2", { className: "wss-title" }, t("stats.title")),
            // The stamp rides next to the heading at caption size: it qualifies
            // the numbers, it is not a peer of the title.
            h(
              "span",
              { className: "wss-title-meta", title: metaTitle },
              status === "loading"
                ? t("stats.loading")
                : data === null
                  ? null
                  : h(
                      "time",
                      { dateTime: data.generatedAt },
                      t("stats.updatedAt", { time: logClock(data.generatedAt) }),
                    ),
            ),
            h(
              "div",
              { className: "wss-title-actions" },
              // The range scopes the aggregates only; the log tab reads every
              // file, so the selector is hidden there rather than implying a filter.
              view === "logs"
                ? null
                : h(React.Fragment, null, rangeButtons, customRangeInputs),
              typeof openPluginConfig === "function"
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "wss-refresh",
                      onClick: openPluginConfig,
                    },
                    t("stats.openConfig"),
                  )
                : null,
              h(
                "button",
                {
                  type: "button",
                  className: "wss-refresh",
                  disabled: status === "loading",
                  onClick: () => {
                    refreshRef.current = true
                    setReload((value) => value + 1)
                  },
                },
                t("stats.refresh"),
              ),
              h(
                "a",
                {
                  className: "wss-refresh",
                  href: exportHref("json"),
                  download: "",
                  title: t("stats.exportJsonHint"),
                },
                t("stats.exportJson"),
              ),
              h(
                "a",
                {
                  className: "wss-refresh",
                  href: exportHref("csv"),
                  download: "",
                  title: t("stats.exportCsvHint"),
                },
                t("stats.exportCsv"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "wss-refresh",
                  title: t("stats.resetPrefsHint"),
                  onClick: resetViewPreferences,
                },
                t("stats.resetPrefs"),
              ),
            ),
          ),
        ),
        h(
          "p",
          {
            className: "wss-sr",
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
          },
          status === "loading"
            ? t("stats.loading")
            : status === "ready"
              ? t("stats.loaded", { count: days })
              : "",
        ),
        body,
        writerWarning,
        drawerPanel,
      )
    }

    /**
     * Full-page shell for the global left-nav panel. The right-sidebar tab
     * keeps the compact layout; the main panel centers the same view at page
     * width and owns its scrolling.
     */
    function StatsPage(props) {
      return h("div", { className: "wss-main" }, h(StatsPanel, { ...props, page: true }))
    }

    /**
     * Left navigation glyph. The sidebar owns the button, label, active state,
     * and tooltip; this is decorative and inherits the row's current color.
     */
    function StatsNavIcon({ size = 16 }) {
      return h(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.4,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        h("path", { d: "M3 13V8" }),
        h("path", { d: "M8 13V3" }),
        h("path", { d: "M13 13V6" }),
      )
    }

    /** Bundle-level configuration card shown on the plugin page. */
    function ConfigCard(props) {
      const { t, store, edit, resetField, resetAll, save, discard } = props
      const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
      if (props.view === "summary") return null
      const ui = uiPrimitives()
      const labels = {
        save: t("config.save"),
        saving: t("config.saving"),
        saveFailed: t("config.saveFailed"),
        readOnly: t("config.readOnly"),
        unavailable: t("config.unavailable"),
        resetAll: t("config.resetAll"),
        resetAllHint: t("config.resetAllHint"),
        resetAllConfirm: t("config.resetAllConfirm"),
        cancel: t("config.cancel"),
        saved: t("config.saved"),
      }
      const disabled = !state.writable || state.saving
      // Enabled when anything is overridden or edited; resetting everything
      // without overrides would be a no-op save.
      const hasOverrides = CONFIG_FIELDS.some((field) => state[field]?.overridden === true)
      const resetDisabled = disabled || (!state.dirty && !hasOverrides)
      return h(
        "div",
        { className: "wsi-config" },
        h("h3", { className: "wsi-config-head" }, t("config.title")),
        h(
          ConfigFormShell,
          { state, labels, onSave: save, onDiscard: discard, onResetAll: resetAll, resetDisabled },
          h(
            "div",
            { className: "wsi-toggle-grid" },
            h(ConfigToggle, {
              id: "wsi-enabled",
              label: t("config.enabled"),
              hint: t("config.enabledHint"),
              field: state.enabled,
              disabled,
              onToggle: (checked) => edit("enabled", checked ? "true" : "false"),
              onReset: () => resetField("enabled"),
              resetLabel: t("config.reset"),
              overriddenLabel: t("config.overridden"),
            }),
            h(ConfigToggle, {
              id: "wsi-record-errors",
              label: t("config.recordErrors"),
              hint: t("config.recordErrorsHint"),
              field: state.recordErrors,
              disabled,
              onToggle: (checked) => edit("recordErrors", checked ? "true" : "false"),
              onReset: () => resetField("recordErrors"),
              resetLabel: t("config.reset"),
              overriddenLabel: t("config.overridden"),
            }),
            h(ConfigToggle, {
              id: "wsi-quick-search-view",
              label: t("config.quickSearchView"),
              hint: t("config.quickSearchViewHint"),
              field: state.quickSearchView,
              disabled,
              onToggle: (checked) => edit("quickSearchView", checked ? "true" : "false"),
              onReset: () => resetField("quickSearchView"),
              resetLabel: t("config.reset"),
              overriddenLabel: t("config.overridden"),
            }),
            h(ConfigToggle, {
              id: "wsi-stats-panel",
              label: t("config.statsPanel"),
              hint: t("config.statsPanelHint"),
              field: state.statsPanel,
              disabled,
              onToggle: (checked) => edit("statsPanel", checked ? "true" : "false"),
              onReset: () => resetField("statsPanel"),
              resetLabel: t("config.reset"),
              overriddenLabel: t("config.overridden"),
            }),
            h(ConfigToggle, {
              id: "wsi-fetch-entry",
              label: t("config.fetchEntry"),
              hint: t("config.fetchEntryHint"),
              field: state.fetchEntry,
              disabled,
              onToggle: (checked) => edit("fetchEntry", checked ? "true" : "false"),
              onReset: () => resetField("fetchEntry"),
              resetLabel: t("config.reset"),
              overriddenLabel: t("config.overridden"),
            }),
          ),
          h(ui.SettingsValueField, {
            id: "wsi-directory",
            label: t("config.directory"),
            hint: t("config.directoryHint"),
            text: state.directory.text,
            invalid: state.directory.invalid,
            invalidLabel: t("config.directoryInvalid"),
            overridden: state.directory.overridden,
            overriddenLabel: t("config.overridden"),
            resetLabel: t("config.reset"),
            onReset: () => resetField("directory"),
            disabled,
            onEdit: (text) => edit("directory", text),
          }),
          h(
            "div",
            { className: "wsi-limit-grid" },
            h(ui.SettingsValueField, {
              id: "wsi-max-size-mb",
              label: t("config.maxSizeMb"),
              hint: t("config.maxSizeMbHint"),
              text: state.maxSizeMb.text,
              inputMode: "numeric",
              invalid: state.maxSizeMb.invalid,
              invalidLabel: t("config.megabyteInvalid"),
              overridden: state.maxSizeMb.overridden,
              overriddenLabel: t("config.overridden"),
              resetLabel: t("config.reset"),
              onReset: () => resetField("maxSizeMb"),
              disabled,
              onEdit: (text) => edit("maxSizeMb", text),
            }),
            h(ui.SettingsValueField, {
              id: "wsi-max-files",
              label: t("config.maxFiles"),
              hint: t("config.maxFilesHint"),
              text: state.maxFiles.text,
              inputMode: "numeric",
              invalid: state.maxFiles.invalid,
              invalidLabel: t("config.numberInvalid"),
              overridden: state.maxFiles.overridden,
              overriddenLabel: t("config.overridden"),
              resetLabel: t("config.reset"),
              onReset: () => resetField("maxFiles"),
              disabled,
              onEdit: (text) => edit("maxFiles", text),
            }),
            h(ui.SettingsValueField, {
              id: "wsi-retention-days",
              label: t("config.retentionDays"),
              hint: t("config.retentionDaysHint"),
              text: state.retentionDays.text,
              inputMode: "numeric",
              invalid: state.retentionDays.invalid,
              invalidLabel: t("config.numberInvalid"),
              overridden: state.retentionDays.overridden,
              overriddenLabel: t("config.overridden"),
              resetLabel: t("config.reset"),
              onReset: () => resetField("retentionDays"),
              disabled,
              onEdit: (text) => edit("retentionDays", text),
            }),
          ),
        ),
        h(LogBrowser, { t }),
      )
    }

    /** Client entry: one turn-tail row, one sidebar tab type, one pane body. */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, MESSAGES), "web-search-insights: dictionaries")
      const t = ctx.locale.bind(NS)
      // A shared log link carries its filters in namespaced query parameters.
      // Seed them before the statistics panel mounts, and select that panel so
      // the shared view is what the reader lands on.
      const urlLogFilters = readUrlLogFilters()
      if (urlLogFilters !== undefined) {
        writeStoredJson(STORED_KEYS.logFilters, urlLogFilters)
        writeStoredJson(STORED_KEYS.statsView, "logs")
      }

      /** Open this bundle's configuration page in the plugin manager. */
      const openPluginConfig = () => {
        try {
          ctx.get?.("pluginNavigation")?.openBundle(PACKAGE_NAME)
        } catch {
          /* plugin manager may be unavailable in a minimal composition */
        }
      }

      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PKG,
            kind: KIND,
            priority: "extension",
            title: () => t("panel.title"),
            guide: [
              {
                id: PKG,
                order: 40,
                title: () => t("panel.title"),
                description: () => t("panel.guideDesc"),
              },
            ],
          }),
        "web-search-insights: sidebar type",
      )

      const readSessionTurns = (sessionId) => useSessionTurnNumbers(ctx, sessionId)
      ctx.slots.inject("sidebar.right.pane.tab", () =>
        ctx.slots.register(
          {
            name: "sidebar.right.pane.tab",
            key: PKG,
            locale: NS,
            inject: () => ({ useSessionTurns: readSessionTurns }),
          },
          PanelBody,
        ),
      )

      ctx.slots.inject("conversation.chat.turnTail", () =>
        ctx.slots.register(
          {
            name: "conversation.chat.turnTail",
            id: PKG,
            order: 30,
            locale: NS,
            inject: (sessionId) => ({
              openPanel: (turnNumber) => {
                try {
                  ctx.sidebarRight.openTab(KIND, { params: { sessionId, turn: turnNumber } })
                } catch {
                  /* the sidebar may be unavailable in a minimal composition */
                }
              },
            }),
          },
          EntryRow,
        ),
      )

      // The Session panel renders custom sections below the built-in
      // environment one; order 20 follows the Context section's 10, so the
      // live search summary lands right after it.
      const asideSection = (props) =>
        h(AsideSection, {
          t,
          sessionId: props.sessionId,
          useProjection:
            typeof props.useProjection === "function" ? props.useProjection : () => undefined,
          useSessions:
            typeof props.useSessions === "function" ? props.useSessions : () => undefined,
          dismissOverlay: props.dismissOverlay,
          openSession: (sessionId) => {
            if (typeof props.openSession === "function") {
              props.openSession(sessionId)
              return
            }
            try {
              ctx.get?.("uiWorkspace")?.openSession(sessionId)
            } catch {
              /* the workspace service may be unavailable in a minimal composition */
            }
          },
          openPanel: (turnNumber) => {
            try {
              ctx.sidebarRight.openTab(KIND, { params: { sessionId: props.sessionId, turn: turnNumber } })
            } catch {
              /* the sidebar may be unavailable in a minimal composition */
            }
          },
        })
      ctx.slots.inject("conversation.session.panel.section", () =>
        ctx.slots.register(
          {
            name: "conversation.session.panel.section",
            id: PKG,
            order: 20,
            locale: NS,
            label: () => t("aside.title"),
          },
          asideSection,
        ),
      )

      ctx.slots.inject("sidebar.session.row.trailing", () =>
        ctx.slots.register(
          { name: "sidebar.session.row.trailing", id: PKG, order: 20, locale: NS },
          SearchRowBadge,
        ),
      )
      ctx.slots.inject("sidebar.session.row.hover", () =>
        ctx.slots.register(
          { name: "sidebar.session.row.hover", id: PKG, order: 20, locale: NS },
          SearchRowHover,
        ),
      )

      // While a turn runs, the session panel's activity area shows the live
      // search status next to background jobs and subagents. The row goes away
      // when the turn settles; the static section above keeps the final table.
      ctx.inject(["sessions", "sessionPanelActivities"], (activityScope) => {
        const sessions = activityScope.sessions
        const activities = activityScope.sessionPanelActivities
        if (sessions === undefined || activities === undefined) return
        activityScope.effect(
          () =>
            activities.register({
              id: ACTIVITY_ID,
              order: 250,
              title: () => t("activity.title"),
              observe: (sessionId) => {
                const key = String(sessionId)
                let binding = sessions.binding(key)
                let face = binding?.session?.projections?.faceOf(PROJECTION_KEY)
                const openPanel = (turnNumber) => {
                  try {
                    ctx.sidebarRight.openTab(KIND, { params: { sessionId: key, turn: turnNumber } })
                  } catch {
                    /* the sidebar may be unavailable in a minimal composition */
                  }
                }
                return {
                  getSnapshot: () => {
                    if (binding === undefined) {
                      binding = sessions.binding(key)
                      face = binding?.session?.projections?.faceOf(PROJECTION_KEY)
                    }
                    const stats = face?.getSnapshot()
                    const item = searchActivityItem(binding, stats, t, openPanel)
                    return item === undefined ? [] : [item]
                  },
                  subscribe: (listener) => {
                    let faceOff = face?.subscribe?.(listener) ?? (() => {})
                    const listOff =
                      sessions.list?.subscribe?.(() => {
                        const next = sessions.binding(key)
                        if (next !== binding) {
                          binding = next
                          faceOff()
                          face = next?.session?.projections?.faceOf(PROJECTION_KEY)
                          faceOff = face?.subscribe?.(listener) ?? (() => {})
                        }
                        listener()
                      }) ?? (() => {})
                    return () => {
                      faceOff()
                      listOff()
                    }
                  },
                }
              },
            }),
          "web-search-insights: search activity",
        )
      })

      ctx.slots.inject("conversation.session.panel.activity.icon", () =>
        ctx.slots.register(
          { name: "conversation.session.panel.activity.icon", key: ACTIVITY_ID },
          () => h(StatIcon, { kind: "search" }),
        ),
      )

      // The statistics view has its own gate (`statsPanel`). It has three
      // surfaces: the left navigation row + global main panel, and the
      // right-sidebar tab. Register them up front so compositions without the
      // settings service still get the feature; the configForms effect below
      // removes them when the user turns it off.
      const registerStatsSurfaces = () => {
        // Main panel first: the left row must never address a missing panel.
        const disposeMain = ctx.slots.inject("main", () =>
          ctx.slots.register(
            {
              name: "main",
              key: STATS_TAB_ID,
              locale: NS,
              inject: () => ({ openPluginConfig, sessionList: ctx.get?.("sessions")?.list }),
            },
            StatsPage,
          ),
        )
        const disposeNav = ctx.slots.inject("sidebar.panellist", () =>
          ctx.slots.register(
            {
              name: "sidebar.panellist",
              id: STATS_TAB_ID,
              order: STATS_PANEL_ORDER,
              locale: NS,
              label: () => t("stats.title"),
            },
            StatsNavIcon,
          ),
        )
        const disposePane = ctx.slots.inject("sidebar.right.pane.tab", () =>
          ctx.slots.register(
            {
              name: "sidebar.right.pane.tab",
              key: STATS_TAB_ID,
              locale: NS,
              inject: () => ({ openPluginConfig, sessionList: ctx.get?.("sessions")?.list }),
            },
            StatsPanel,
          ),
        )
        const disposeType = ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: STATS_TAB_ID,
              kind: STATS_TAB_KIND,
              priority: "extension",
              title: () => t("stats.title"),
              guide: [
                {
                  id: STATS_TAB_ID,
                  order: 41,
                  title: () => t("stats.title"),
                  description: () => t("stats.guideDesc"),
                },
              ],
            }),
          "web-search-insights: stats tab",
        )
        return () => {
          // If the main panel is the active page, return to the conversation
          // before its slot disappears, then unregister the row before the
          // panel it points at.
          try {
            if (ctx.layout?.panelInfo?.getSnapshot?.().activePanelId === STATS_TAB_ID) {
              ctx.layout.selectPanel(null)
            }
          } catch {
            /* layout may be unavailable in a minimal composition */
          }
          disposePane()
          disposeNav()
          disposeMain()
          disposeType()
        }
      }
      let disposeStatsSurfaces
      const syncStatsSurfaces = (enabled) => {
        if (enabled && disposeStatsSurfaces === undefined) {
          disposeStatsSurfaces = registerStatsSurfaces()
        } else if (!enabled && disposeStatsSurfaces !== undefined) {
          const dispose = disposeStatsSurfaces
          disposeStatsSurfaces = undefined
          dispose()
        }
      }
      syncStatsSurfaces(true)

      // The quick-search view follows the `quickSearchView` switch. The config
      // form is the live source; while the snapshot is still loading the view
      // stays on, matching the schema default.
      const registerQuickView = () =>
        ctx.slots.inject("conversation.view", () =>
          ctx.slots.register(
            {
              name: "conversation.view",
              id: "quick-search",
              order: 20,
              locale: NS,
              label: () => t("view.quickSearch"),
              inject: (sessionId) => ({
                insertIntoComposer: (text) => {
                  try {
                    const binding = ctx.get?.("sessions")?.binding(sessionId)
                    const conversation = ctx.get?.("conversation")
                    if (binding === undefined || conversation?.input === undefined) return "unavailable"
                    const result = conversation.input.requestDraftInitialization(binding, {
                      prompt: String(text ?? ""),
                      whenDraftExists: "append",
                    })
                    if (result === "applied") conversation.input.for(binding.ctx)?.focus?.()
                    return result
                  } catch {
                    return "unavailable"
                  }
                },
              }),
            },
            QuickSearchView,
          ),
        )

      ctx.inject(["configForms"], (configScope) => {
        configScope.effect(() => {
          const form = configScope.configForms.get(CONFIG_NS)
          let disposeView
          const sync = () => {
            const snapshot = form.getSnapshot()
            // Only an explicit false hides either surface: loading snapshots
            // and deployments without a served config keep the defaults (on).
            setFetchEntryEnabled(snapshot.value?.fetchEntry)
            const enabled = snapshot.value?.quickSearchView !== false
            if (enabled && disposeView === undefined) {
              const dispose = registerQuickView()
              disposeView = typeof dispose === "function" ? dispose : () => {}
            } else if (!enabled && disposeView !== undefined) {
              const dispose = disposeView
              disposeView = undefined
              dispose()
            }
          }
          const unsubscribe = form.subscribe(sync)
          sync()
          return () => {
            unsubscribe()
            if (disposeView !== undefined) {
              const dispose = disposeView
              disposeView = undefined
              dispose()
            }
          }
        }, "web-search-insights: quick search view")
      })

      // The statistics surfaces follow `statsPanel`; an explicit false disposes
      // the left nav row, main panel, and right tab; an absent value (loading
      // snapshot) keeps them on.
      ctx.inject(["configForms"], (configScope) => {
        configScope.effect(() => {
          const form = configScope.configForms.get(CONFIG_NS)
          const sync = () => {
            const snapshot = form.getSnapshot()
            syncStatsSurfaces(snapshot.value?.statsPanel !== false)
          }
          const unsubscribe = form.subscribe(sync)
          sync()
          return () => {
            unsubscribe()
            syncStatsSurfaces(false)
          }
        }, "web-search-insights: stats panel")
      })

      // Bundle-level configuration page in the plugin manager. The form only
      // exists while the Host serves this row's settings namespace; optional
      // injection keeps compositions without the settings service untouched.
      ctx.inject(["configForms"], (configScope) => {
        configScope.effect(
          () =>
            configScope.configForms.whileServed([CONFIG_NS], () => {
              const form = createConfigForm(configScope.configForms)
              const disposeSlot = ctx.slots.inject("plugins.bundle.config", () =>
                ctx.slots.register(
                  {
                    name: "plugins.bundle.config",
                    key: PACKAGE_NAME,
                    locale: NS,
                    inject: () => form.inject(),
                  },
                  ConfigCard,
                ),
              )
              // Also surface the same form inside Settings → Plugins.
              const disposeSettingsTab = ctx.slots.inject("settings.plugins.tab", () =>
                ctx.slots.register(
                  {
                    name: "settings.plugins.tab",
                    id: CONFIG_NS,
                    order: 50,
                    label: () => t("config.sectionLabel"),
                    locale: NS,
                    inject: () => form.inject(),
                  },
                  ConfigCard,
                ),
              )
              return () => {
                disposeSettingsTab()
                disposeSlot()
                form.dispose()
              }
            }),
          "web-search-insights: config page",
        )
      })

      if (urlLogFilters !== undefined) {
        queueMicrotask(() => {
          try {
            ctx.layout?.selectPanel?.(STATS_TAB_ID)
          } catch {
            /* the panel may be disabled by configuration */
          }
        })
      }
    }

    exports.name = PACKAGE_NAME
    exports.inject = ["slots", "locale", "layout", "sidebarRight", "sidebarRightTabs"]
    exports.apply = apply
    return module.exports
  },
})
