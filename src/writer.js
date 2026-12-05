/**
 * Serialized JSONL writer with size-based rotation and age cleanup.
 *
 * The `tools/result` event is a synchronous emit, so appends are queued instead
 * of awaited in the listener. `flush()` lets the plugin's disposer drain the
 * queue on unload and gives tests a deterministic barrier. `drain()` adds a
 * best-effort fsync on top so a clean shutdown does not lose the last lines to
 * the page cache.
 *
 * Rotation happens inside the same queue as appends, so a rotation can never
 * interleave with a write. Rotated files sit next to the active log as
 * `<file>.<ISO timestamp>`, with a `-<n>` counter when two rotations land in the
 * same millisecond; only names matching that shape are considered for cleanup,
 * so unrelated files are never touched.
 *
 * A failed rotation is remembered: the writer keeps appending to the active
 * file (records are never lost) and only retries the rename after the file has
 * grown by a quarter of the cap or after a minute, so a permanently unwritable
 * directory warns once instead of on every append. `stats()` exposes the
 * counters the stats route reports.
 *
 * @module dsh-web-search-insights/writer
 */
import { appendFile, mkdir, open, readdir, rename, stat, unlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Suffix of a rotated file; also the guard for cleanup. Shared with the stats reader. */
export const ROTATION_SUFFIX = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z(?:-\d+)?$/u

/** Wait at most this long between two rotation attempts after a failure. */
const RETRY_ROTATION_AFTER_MS = 60_000

/** Warn on the first failure of a kind, then once per this many failures. */
const FAILURE_WARN_EVERY = 100

/** @param {unknown} value @returns {number} */
function readLimit(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

/** @param {unknown} error @returns {boolean} */
function isMissing(error) {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
}

/** ISO timestamp with filesystem-safe separators. */
function rotationSuffix() {
  return new Date().toISOString().replace(/[:.]/gu, '-')
}

/**
 * @typedef {object} RotationFailure
 * @property {number} bytes - active file size when the rename failed.
 * @property {number} at - `Date.now()` of the failed attempt.
 */

/**
 * Whether a rotation should be attempted again.
 *
 * A retry needs either a quarter of the cap worth of new records (so a transient
 * failure is retried promptly under load) or a minute of wall-clock time (so a
 * quiet writer eventually notices a fixed directory).
 *
 * @param {RotationFailure | undefined} failure - previous failed attempt, if any.
 * @param {number} currentBytes - current active file size.
 * @param {number} maxBytes - rotation threshold.
 * @param {number} now - current epoch milliseconds.
 * @returns {boolean} true when another rename is worth trying.
 */
function rotationRetryDue(failure, currentBytes, maxBytes, now) {
  if (failure === undefined) return true
  if (now - failure.at > RETRY_ROTATION_AFTER_MS) return true
  return currentBytes - failure.bytes >= maxBytes / 4
}

/** Append-only writer that never lets an I/O error escape to the caller. */
export class JsonlWriter {
  /** @type {string} */
  #file
  /** @type {{ warn?: (message: string) => void } | undefined} */
  #logger
  /** @type {Promise<void>} */
  #queue = Promise.resolve()
  /** @type {Promise<string | undefined> | undefined} */
  #directoryReady
  /** Active file size; `undefined` until the first stat. */
  /** @type {number | undefined} */
  #bytes
  /** Rotate when the active file would exceed this many bytes (0 = off). */
  #maxBytes = 0
  /** Rotated files to keep (0 = keep all). */
  #maxFiles = 0
  /** Delete rotated files older than this many days (0 = off). */
  #retentionDays = 0
  /** Whether the first-append cleanup has run for the current limits. */
  #pruned = false
  /** Records appended successfully. */
  #writes = 0
  /** Failed appendFile calls (each lost one record). */
  #appendFailures = 0
  /** Records that could not be serialized (each lost one record). */
  #serializeFailures = 0
  /** Failed rotation renames. */
  #rotationFailures = 0
  /** Successful rotations. */
  #rotations = 0
  /** Failed fsync attempts during `drain()`. */
  #syncFailures = 0
  /** @type {RotationFailure | undefined} */
  #rotationFailure

  /**
   * @param {string} file - absolute JSONL path.
   * @param {{ warn?: (message: string) => void } | undefined} logger - host logger.
   * @param {{ maxBytes?: number, maxFiles?: number, retentionDays?: number }} [options] -
   *   rotation limits; applied to appends queued after this call.
   */
  constructor(file, logger, options = {}) {
    this.#file = file
    this.#logger = logger
    this.configure(options)
  }

  /** Current file path, for diagnostics and tests. */
  get file() {
    return this.#file
  }

  /**
   * Replace the rotation limits. Safe to call on a live writer: queued appends
   * read the limits when they run.
   *
   * @param {{ maxBytes?: number, maxFiles?: number, retentionDays?: number }} [options] -
   *   new limits; omitted fields disable the corresponding behavior.
   * @returns {void}
   */
  configure(options = {}) {
    const maxBytes = readLimit(options?.maxBytes)
    const maxFiles = readLimit(options?.maxFiles)
    const retentionDays = readLimit(options?.retentionDays)
    if (
      maxBytes !== this.#maxBytes ||
      maxFiles !== this.#maxFiles ||
      retentionDays !== this.#retentionDays
    ) {
      this.#pruned = false
    }
    this.#maxBytes = maxBytes
    this.#maxFiles = maxFiles
    this.#retentionDays = retentionDays
  }

  /**
   * Counters for diagnostics: appended records, failed operations, records
   * confirmed lost (serialization or append failure), successful rotations, and
   * the active file.
   *
   * @returns {{ writes: number, failures: number, dropped: number, rotations: number, file: string }}
   */
  stats() {
    return {
      writes: this.#writes,
      failures: this.#appendFailures + this.#serializeFailures + this.#rotationFailures + this.#syncFailures,
      dropped: this.#appendFailures + this.#serializeFailures,
      rotations: this.#rotations,
      file: this.#file,
    }
  }

  /**
   * Queue one record. Serialization happens eagerly so a later mutation of
   * `record` cannot change what was queued.
   *
   * @param {Record<string, unknown>} record - plain JSON-serializable record.
   * @returns {void}
   */
  append(record) {
    let line
    try {
      line = `${JSON.stringify(record)}\n`
    } catch (error) {
      this.#serializeFailures += 1
      this.#warnOccasionally('cannot serialize record', error, this.#serializeFailures)
      return
    }
    const bytes = Buffer.byteLength(line)
    this.#queue = this.#queue
      .then(async () => {
        await this.#ensureDirectory()
        if (!this.#pruned) {
          this.#pruned = true
          await this.#prune()
        }
        await this.#ensureSize()
        const currentBytes = /** @type {number} */ (this.#bytes)
        if (
          this.#maxBytes > 0 &&
          currentBytes > 0 &&
          currentBytes + bytes > this.#maxBytes &&
          rotationRetryDue(this.#rotationFailure, currentBytes, this.#maxBytes, Date.now())
        ) {
          await this.#rotate()
        }
        // `mode` only applies on creation, so an existing log keeps its own
        // permissions while a new one is never group/world readable.
        await appendFile(this.#file, line, { encoding: 'utf8', mode: 0o600 })
        this.#bytes = /** @type {number} */ (this.#bytes) + bytes
        this.#writes += 1
      })
      .catch((error) => {
        this.#appendFailures += 1
        this.#warnOccasionally(`append to ${this.#file} failed`, error, this.#appendFailures)
      })
  }

  /**
   * Resolve after every queued append has settled, including appends queued
   * while this call was already waiting.
   *
   * @returns {Promise<void>}
   */
  async flush() {
    for (;;) {
      const snapshot = this.#queue
      await snapshot
      if (this.#queue === snapshot) return
    }
  }

  /**
   * Flush the queue, then ask the filesystem to persist the active file.
   * Called by the plugin disposer; errors only warn so unload never rejects.
   *
   * @returns {Promise<void>}
   */
  async drain() {
    await this.flush()
    /** @type {import('node:fs/promises').FileHandle | undefined} */
    let handle
    try {
      handle = await open(this.#file, 'r')
    } catch (error) {
      // Never-written logs have nothing to sync; anything else is worth a warning.
      if (!isMissing(error)) {
        this.#syncFailures += 1
        this.#warnOccasionally(`cannot open ${this.#file} for sync`, error, this.#syncFailures)
      }
      return
    }
    try {
      await handle.sync()
    } catch (error) {
      this.#syncFailures += 1
      this.#warnOccasionally(`cannot sync ${this.#file}`, error, this.#syncFailures)
    } finally {
      try {
        await handle.close()
      } catch {
        /* a leaked descriptor is less important than a failing disposer */
      }
    }
  }

  /** Create the log directory once; a failure resets the memo for a retry. */
  #ensureDirectory() {
    if (this.#directoryReady === undefined) {
      this.#directoryReady = mkdir(dirname(this.#file), { recursive: true, mode: 0o700 }).catch((error) => {
        this.#directoryReady = undefined
        throw error
      })
    }
    return this.#directoryReady
  }

  /** Learn the active file's current size once, so restarts respect the cap. */
  async #ensureSize() {
    if (this.#bytes !== undefined) return
    try {
      this.#bytes = (await stat(this.#file)).size
    } catch (error) {
      if (!isMissing(error)) this.#warn(`cannot stat ${this.#file}`, error)
      this.#bytes = 0
    }
  }

  /**
   * Move the active file aside and prune rotated siblings. A failure leaves the
   * writer on the active file rather than losing records, and remembers the
   * attempt so the next appends back off instead of retrying every time.
   *
   * @returns {Promise<void>}
   */
  async #rotate() {
    let renamed = false
    try {
      await rename(this.#file, await this.#rotationTarget())
      renamed = true
    } catch (error) {
      if (!isMissing(error)) {
        this.#rotationFailures += 1
        this.#rotationFailure = { bytes: /** @type {number} */ (this.#bytes), at: Date.now() }
        this.#warnOccasionally(`cannot rotate ${this.#file}`, error, this.#rotationFailures)
        return
      }
    }
    this.#rotationFailure = undefined
    if (renamed) this.#rotations += 1
    this.#bytes = 0
    await this.#prune()
  }

  /**
   * Pick a rotation name that does not exist yet. Multiple rotations can land in
   * the same millisecond, and `rename` would silently replace the earlier file,
   * dropping its records; a counter suffix keeps every rotation.
   *
   * @returns {Promise<string>} unused path next to the active log.
   */
  async #rotationTarget() {
    const stamp = rotationSuffix()
    let target = `${this.#file}.${stamp}`
    let counter = 0
    while (await this.#exists(target)) {
      counter += 1
      target = `${this.#file}.${stamp}-${counter}`
    }
    return target
  }

  /**
   * Whether a path exists; other stat failures are real errors for the caller.
   *
   * @param {string} path - absolute path to probe.
   * @returns {Promise<boolean>} true when a filesystem entry is present.
   */
  async #exists(path) {
    try {
      await stat(path)
      return true
    } catch (error) {
      if (isMissing(error)) return false
      throw error
    }
  }

  /** Delete rotated files beyond `maxFiles` or older than `retentionDays`. */
  async #prune() {
    if (this.#maxFiles <= 0 && this.#retentionDays <= 0) return
    const directory = dirname(this.#file)
    const prefix = `${basename(this.#file)}.`
    let names
    try {
      names = await readdir(directory)
    } catch (error) {
      this.#warn(`cannot list ${directory}`, error)
      return
    }

    const rotated = []
    for (const name of names) {
      if (!name.startsWith(prefix)) continue
      if (!ROTATION_SUFFIX.test(name.slice(prefix.length))) continue
      const path = join(directory, name)
      try {
        const info = await stat(path)
        rotated.push({ path, mtimeMs: info.mtimeMs })
      } catch {
        /* a concurrent cleanup already removed it */
      }
    }
    rotated.sort((left, right) => right.mtimeMs - left.mtimeMs)

    const cutoff = this.#retentionDays > 0 ? Date.now() - this.#retentionDays * 86_400_000 : undefined
    for (let index = 0; index < rotated.length; index += 1) {
      const item = rotated[index]
      const overCount = this.#maxFiles > 0 && index >= this.#maxFiles
      const expired = cutoff !== undefined && item.mtimeMs < cutoff
      if (!overCount && !expired) continue
      try {
        await unlink(item.path)
      } catch (error) {
        this.#warn(`cannot remove ${item.path}`, error)
      }
    }
  }

  /**
   * Warn on the first failure of a kind and then only every
   * `FAILURE_WARN_EVERY` failures, so a broken filesystem cannot flood the host
   * log through a hot append loop.
   *
   * @param {string} message - diagnostic prefix.
   * @param {unknown} error - failure detail.
   * @param {number} count - occurrences of this failure kind, including this one.
   * @returns {void}
   */
  #warnOccasionally(message, error, count) {
    if (count !== 1 && count % FAILURE_WARN_EVERY !== 0) return
    this.#warn(message, error)
  }

  /**
   * Best-effort warning: logging must never break the observed tool call.
   *
   * @param {string} message - diagnostic prefix.
   * @param {unknown} error - failure detail.
   */
  #warn(message, error) {
    const detail = error instanceof Error ? error.message : String(error)
    try {
      this.#logger?.warn?.(`[web-search-insights] ${message}: ${detail}`)
    } catch {
      /* logger is best-effort */
    }
  }
}
