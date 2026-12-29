/**
 * Returns a function that runs async tasks with at most `limit` running at once.
 * @param {number} limit
 */
export function createLimiter(limit) {
  const waiting = [];
  let running = 0;

  const release = () => {
    running -= 1;
    waiting.shift()?.();
  };

  return async function run(task) {
    if (running >= limit) await new Promise((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await task();
    } finally {
      release();
    }
  };
}
