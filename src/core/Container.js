/**
 * Lightweight IoC / Dependency Injection Container.
 */
export class Container {
  #registry = new Map();
  #instances = new Map();
  #resolving = new Set();

  /**
   * Registers a lazily-instantiated singleton factory.
   * @param {string | symbol} token
   * @param {(container: Container) => any} factory
   * @returns {Container}
   */
  registerSingleton(token, factory) {
    if (typeof factory !== 'function') {
      throw new TypeError(`Singleton factory for "${String(token)}" must be a function`);
    }
    this.#registry.set(token, { kind: 'singleton', factory });
    this.#instances.delete(token);
    return this;
  }

  /**
   * Registers a transient factory invoked on every resolve().
   * @param {string | symbol} token
   * @param {(container: Container) => any} factory
   * @returns {Container}
   */
  registerFactory(token, factory) {
    if (typeof factory !== 'function') {
      throw new TypeError(`Factory for "${String(token)}" must be a function`);
    }
    this.#registry.set(token, { kind: 'factory', factory });
    this.#instances.delete(token);
    return this;
  }

  /**
   * Registers an already constructed value.
   * @param {string | symbol} token
   * @param {any} value
   * @returns {Container}
   */
  registerValue(token, value) {
    this.#registry.set(token, { kind: 'value' });
    this.#instances.set(token, value);
    return this;
  }

  /**
   * Checks whether a token is registered.
   * @param {string | symbol} token
   * @returns {boolean}
   */
  has(token) {
    return this.#registry.has(token);
  }

  /**
   * Resolves a registered dependency, detecting circular dependencies.
   * @param {string | symbol} token
   * @returns {any}
   */
  resolve(token) {
    const entry = this.#registry.get(token);
    if (!entry) {
      throw new Error(`Dependency "${String(token)}" is not registered`);
    }

    if (entry.kind === 'value') {
      return this.#instances.get(token);
    }

    if (entry.kind === 'singleton' && this.#instances.has(token)) {
      return this.#instances.get(token);
    }

    if (this.#resolving.has(token)) {
      throw new Error(`Circular dependency detected while resolving "${String(token)}"`);
    }

    this.#resolving.add(token);
    try {
      const instance = entry.factory(this);
      if (entry.kind === 'singleton') {
        this.#instances.set(token, instance);
      }
      return instance;
    } finally {
      this.#resolving.delete(token);
    }
  }
}
