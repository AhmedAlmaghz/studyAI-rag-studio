export interface ILogger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

export class ConsoleLogger implements ILogger {
  private fmt(level: string, msg: string, meta?: Record<string, unknown>) {
    return JSON.stringify({ ts: new Date().toISOString(), level, msg, ...meta });
  }
  debug(msg: string, meta?: Record<string, unknown>) {
    if (process.env.DEBUG) console.debug(this.fmt("DEBUG", msg, meta));
  }
  info(msg: string, meta?: Record<string, unknown>) {
    console.info(this.fmt("INFO", msg, meta));
  }
  warn(msg: string, meta?: Record<string, unknown>) {
    console.warn(this.fmt("WARN", msg, meta));
  }
  error(msg: string, meta?: Record<string, unknown>) {
    console.error(this.fmt("ERROR", msg, meta));
  }
}

export const logger: ILogger = new ConsoleLogger();