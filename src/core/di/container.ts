import type { Lifecycle } from "./lifecycle";

export class DIContainer {
  private singletons = new Map<symbol, unknown>();
  private factories = new Map<symbol, { factory: () => unknown; lifecycle: Lifecycle }>();

  register<T>(token: symbol, factory: () => T, lifecycle: Lifecycle = "singleton"): void {
    this.factories.set(token, { factory, lifecycle });
  }

  resolve<T>(token: symbol): T {
    const entry = this.factories.get(token);
    if (!entry) throw new Error(`No registration for token ${String(token)}`);
    if (entry.lifecycle === "singleton") {
      if (!this.singletons.has(token)) this.singletons.set(token, entry.factory());
      return this.singletons.get(token) as T;
    }
    return entry.factory() as T;
  }

  tryResolve<T>(token: symbol): T | null {
    if (!this.factories.has(token)) return null;
    return this.resolve<T>(token);
  }

  isRegistered(token: symbol): boolean {
    return this.factories.has(token);
  }

  createScope(): DIContainer {
    const scope = new DIContainer();
    for (const [token, entry] of this.factories) {
      scope.factories.set(token, entry);
    }
    return scope;
  }

  clear(): void {
    this.singletons.clear();
  }
}

export const container = new DIContainer();