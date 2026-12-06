#!/usr/bin/env node
/**
 * Capture the README screenshots from a running DSH Web GUI.
 *
 * The Web GUI authenticates browsers with a session cookie that is minted from
 * the one-time URL `dsh web` prints at startup (`…/?token=…`). This script
 * reuses one Chromium profile so the cookie survives between runs; only a new
 * `dsh web` process needs a fresh token URL.
 *
 * Requirements: a local `chromium` binary and the GUI reachable at the origin
 * inside that URL. No npm dependency is added: the driver talks CDP over the
 * WebSocket client that ships with Node.js.
 *
 * Usage:
 *   node scripts/shoot.mjs [options]
 *
 *   --url-file <path>     file holding the authenticated GUI URL
 *                         (default: .browser/web-url.txt, or $DSH_WEB_TOKEN_URL)
 *   --out <dir>           screenshot directory (default: docs/screenshots)
 *   --quick-query <text>  run one quick search so the shot shows results
 *   --session <id>        open this session id before shooting the panel
 *   --keep-open           leave Chromium running (debugging)
 *
 * The token URL is a credential: keep the file mode 0600 and out of git.
 * @module dsh-web-search-insights/scripts/shoot
 */
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.SHOOT_CDP_PORT ?? 9222)
const PROFILE = resolve(ROOT, '.browser/profile')

/** @param {string[]} argv */
function readArgs(argv) {
  const args = { out: resolve(ROOT, 'docs/screenshots'), keepOpen: false }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const next = () => {
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`${flag} needs a value`)
      i += 1
      return value
    }
    if (flag === '--url-file') args.urlFile = next()
    else if (flag === '--out') args.out = resolve(next())
    else if (flag === '--quick-query') args.quickQuery = next()
    else if (flag === '--session') args.session = next()
    else if (flag === '--keep-open') args.keepOpen = true
    else throw new Error(`unknown option ${flag}`)
  }
  return args
}

/** @param {string} path */
async function readTokenUrl(path) {
  const candidates = [path, process.env.DSH_WEB_TOKEN_URL, resolve(ROOT, '.browser/web-url.txt')]
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === '') continue
    const text = await readFile(candidate, 'utf8').catch(() => undefined)
    if (text !== undefined && text.trim() !== '') return text.trim()
  }
  throw new Error(
    'no authenticated GUI URL: pass --url-file, set DSH_WEB_TOKEN_URL, or write .browser/web-url.txt',
  )
}

/** @param {number} ms */
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** @param {string} url @param {number} timeout */
async function waitForCdp(url, timeout = 15000) {
  const deadline = Date.now() + timeout
  for (;;) {
    try {
      const response = await fetch(`${url}/json/list`)
      if (response.ok) return await response.json()
    } catch {
      /* the browser is still starting */
    }
    if (Date.now() > deadline) throw new Error('Chromium did not expose its debugging port')
    await sleep(200)
  }
}

/** Minimal CDP session over the Node.js WebSocket client. */
class Session {
  /** @param {string} wsUrl */
  static async open(wsUrl) {
    const session = new Session()
    session.#ws = new WebSocket(wsUrl)
    await new Promise((done, fail) => {
      session.#ws.addEventListener('open', done, { once: true })
      session.#ws.addEventListener('error', fail, { once: true })
    })
    session.#ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      const pending = message.id === undefined ? undefined : session.#pending.get(message.id)
      if (pending === undefined) return
      session.#pending.delete(message.id)
      if (message.error) pending.fail(new Error(JSON.stringify(message.error)))
      else pending.done(message.result)
    })
    return session
  }

  /** @type {WebSocket} */
  #ws
  /** @type {Map<number, { done: (value: any) => void, fail: (error: Error) => void }>} */
  #pending = new Map()
  #seq = 0

  /** @param {string} method @param {object} [params] */
  send(method, params = {}) {
    return new Promise((done, fail) => {
      const id = ++this.#seq
      this.#pending.set(id, { done, fail })
      this.#ws.send(JSON.stringify({ id, method, params }))
    })
  }

  /** @param {string} expression */
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails !== undefined) {
      throw new Error(result.exceptionDetails.exception?.description ?? 'evaluate failed')
    }
    return result.result.value
  }

  /** @param {string} expression @param {number} [timeout] */
  async until(expression, timeout = 15000) {
    const deadline = Date.now() + timeout
    for (;;) {
      if (await this.evaluate(expression)) return
      if (Date.now() > deadline) throw new Error(`timed out waiting for: ${expression}`)
      await sleep(250)
    }
  }

  /** @param {string} selector */
  async box(selector) {
    const raw = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (el === null) return 'null'
      const rect = el.getBoundingClientRect()
      return JSON.stringify({
        x: Math.round(rect.x), y: Math.round(rect.y),
        width: Math.round(rect.width), height: Math.round(rect.height),
      })
    })()`)
    if (raw === 'null') throw new Error(`no element matches ${selector}`)
    return JSON.parse(raw)
  }

  /** @param {string} name @param {object} [clip] */
  async shot(name, clip) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      ...(clip === undefined ? {} : { clip: { ...clip, scale: 1 } }),
    })
    const path = resolve(args.out, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, Buffer.from(data, 'base64'))
    console.log(`saved ${path}`)
  }

  close() {
    this.#ws.close()
  }
}

const args = readArgs(process.argv.slice(2))
const tokenUrl = await readTokenUrl(args.urlFile)
const origin = new URL(tokenUrl).origin

await mkdir(PROFILE, { recursive: true })
const chrome = spawn(
  process.env.SHOOT_CHROMIUM ?? 'chromium',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--disable-dev-shm-usage',
    `--user-data-dir=${PROFILE}`,
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,900',
    'about:blank',
  ],
  { stdio: 'ignore', detached: false },
)

/** @type {Session | undefined} */
let session
const cleanup = () => {
  session?.close()
  if (!args.keepOpen && chrome.exitCode === null) chrome.kill('SIGTERM')
}
process.on('exit', cleanup)

/** Open a workspace session, then return from a global panel to the conversation. */
async function openSession() {
  const picked = await session.evaluate(`(() => {
    const nodes = [...document.querySelectorAll('[data-session-id]')]
    const node = ${args.session === undefined ? 'nodes[nodes.length - 1]' : `document.querySelector('[data-session-id="${args.session}"]')`}
    const target = node?.closest('button,[role="button"],li,a') ?? node?.parentElement
    target?.click()
    return target !== undefined
  })()`)
  if (picked) await sleep(2000)
  // A global panel (statistics) replaces the conversation; the tab brings it back.
  await session.evaluate(`(() => {
    const tab = [...document.querySelectorAll('[role="tab"]')]
      .find((node) => (node.textContent || '').trim() === '对话')
    tab?.click()
    return true
  })()`)
  await sleep(800)
}

/** Expand the right sidebar when it is collapsed. */
async function ensurePanelOpen() {
  await session.evaluate(`(() => {
    const visible = [...document.querySelectorAll('[data-sidebar-right-session]')]
      .some((node) => node.getBoundingClientRect().width > 0)
    if (!visible) {
      const button = [...document.querySelectorAll('button')]
        .find((node) => (node.getAttribute('aria-label') || '').startsWith('打开右侧边栏'))
      button?.click()
    }
    return true
  })()`)
  await session.until(`[...document.querySelectorAll('[data-sidebar-right-session]')]
    .some((node) => node.getBoundingClientRect().width > 0)`)
}

try {
  const targets = await waitForCdp(`http://127.0.0.1:${PORT}`)
  const page = targets.find((target) => target.type === 'page')
  if (page === undefined) throw new Error('Chromium exposed no page target')
  session = await Session.open(page.webSocketDebuggerUrl)
  await session.send('Page.enable')

  // The token URL exchanges the one-time token for the browser cookie.
  await session.send('Page.navigate', { url: tokenUrl })
  await session.until(`Boolean(document.querySelector('[data-conversation-content]'))`)
  const title = await session.evaluate(`document.title`)
  if (!String(title).includes('DeepSeek Harness')) {
    throw new Error('the GUI did not load; copy a fresh token URL from `dsh web`')
  }
  await sleep(1500)

  // 1) statistics: the six tabs, metrics and the daily trend.
  await session.evaluate(`(() => {
    const button = [...document.querySelectorAll('button,[role="button"]')]
      .find((node) => (node.textContent || '').trim() === '搜索统计')
    button?.click()
    return button !== undefined
  })()`)
  await session.until(`document.querySelectorAll('[role="tab"]').length >= 6`)
  await session.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')]
      .find((node) => (node.textContent || '').trim() === '最近 30 天')
    button?.click()
    return true
  })()`)
  await sleep(2500)
  await session.shot('stats-overview.png', await session.box('.wss-page'))

  // 2) search records: best effort, because the sidebar's tool rail is a
  // hover/expand affordance and can be absent in some layouts.
  try {
    // The tool rail is only offered while the sidebar stands on the landing
    // pane, so open it (and pick the panel) before entering a session.
    await ensurePanelOpen()
    await session.until(`[...document.querySelectorAll('button,[role="tab"]')]
      .some((node) => (node.textContent || '').trim() === '搜索记录')`)
    await session.evaluate(`(() => {
      const tab = [...document.querySelectorAll('button,[role="tab"]')]
        .find((node) => (node.textContent || '').trim() === '搜索记录')
      tab?.click()
      return tab !== undefined
    })()`)
    await openSession()
    // Switching sessions remounts the shell; the sidebar remembers its tab.
    await ensurePanelOpen()
    await session.until(`[...document.querySelectorAll('[data-sidebar-right-session]')]
      .some((node) => node.getBoundingClientRect().width > 0
        && node.innerText.includes('本轮'))`)
    await sleep(1500)
    await session.shot('search-panel-filter.png', await session.box('.wsl-panel'))
  } catch (error) {
    console.warn(`skipped search-panel-filter.png: ${error.message}`)
  }

  // 3) quick search: the view that never touches the audit log.
  await openSession()
  await session.evaluate(`(() => {
    const tab = [...document.querySelectorAll('[role="tab"],button')]
      .find((node) => (node.textContent || '').trim() === '快速搜索')
    tab?.click()
    return tab !== undefined
  })()`)
  await session.until(`Boolean(document.querySelector('.wsq-input'))`)
  if (args.quickQuery !== undefined) {
    await session.evaluate(`(() => {
      const input = document.querySelector('.wsq-input')
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, ${JSON.stringify(args.quickQuery)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector('.wsq-submit')?.click()
      return true
    })()`)
    await session.until(`document.body.innerText.includes('当前结果来自')`, 30000)
    await sleep(1200)
  }
  // Crop to the view itself: the ancestor of the input that owns the wsq-* root.
  const quick = JSON.parse(await session.evaluate(`(() => {
    const input = document.querySelector('.wsq-input')
    let root = input
    while (root !== null && !(root.getBoundingClientRect().height > 300
      && [...root.classList].some((name) => name.startsWith('wsq-')))) {
      root = root.parentElement
    }
    if (root === null) return 'null'
    const rect = root.getBoundingClientRect()
    return JSON.stringify({
      x: Math.round(rect.x), y: Math.round(rect.y),
      width: Math.round(rect.width), height: Math.min(Math.round(rect.height), 500),
    })
  })()`))
  await session.shot('quick-search.png', quick)

  console.log(`done: ${origin} → ${args.out}`)
} finally {
  cleanup()
}
