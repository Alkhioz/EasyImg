export const LOG_LEVELS = Object.freeze({
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  silent: 4,
});

/**
 * Structured leveled logger with pluggable sink.
 */
export class Logger {
  #minLevel;
  #sink;

  /**
   * @param {{ level?: keyof typeof LOG_LEVELS, sink?: Console }} [options]
   */
  constructor({ level = 'info', sink = console } = {}) {
    this.#minLevel = LOG_LEVELS[level] ?? LOG_LEVELS.info;
    this.#sink = sink;
  }

  setLevel(level) {
    if (level in LOG_LEVELS) {
      this.#minLevel = LOG_LEVELS[level];
    }
  }

  debug(scope, message, meta) {
    this.#log('debug', scope, message, meta);
  }

  info(scope, message, meta) {
    this.#log('info', scope, message, meta);
  }

  warn(scope, message, meta) {
    this.#log('warn', scope, message, meta);
  }

  error(scope, message, meta) {
    this.#log('error', scope, message, meta);
  }

  #log(level, scope, message, meta) {
    if (LOG_LEVELS[level] < this.#minLevel) return;
    const prefix = `[EasyImg:${scope}] ${message}`;
    const fn = this.#sink[level] || this.#sink.log;
    if (meta !== undefined) {
      fn.call(this.#sink, prefix, meta);
    } else {
      fn.call(this.#sink, prefix);
    }
  }
}
