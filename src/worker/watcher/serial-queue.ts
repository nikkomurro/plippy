/**
 * Runs tasks one at a time, in order. A Durable Object can start handling another call whenever the
 * current one waits for the network, so without this two changes could overwrite each other.
 */
export class SerialQueue {
  #last: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#last.then(task);
    // A failed task is reported to its caller and must not stop the ones after it.
    this.#last = result.catch(() => undefined);
    return result;
  }
}
