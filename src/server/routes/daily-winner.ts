import { Hono } from 'hono';
export function createDailyWinnerRouter(
  run: () => Promise<{ status: string }>
) {
  const app = new Hono();
  app.post('/announce-daily-winner', async (c) => {
    c.header('Cache-Control', 'no-store');
    let input: unknown;
    try {
      input = await c.req.json();
    } catch {
      return c.json({ status: 'error' }, 400);
    }
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length !== 2 ||
      !('name' in input) ||
      input.name !== 'announce-daily-winner' ||
      !('data' in input) ||
      !input.data ||
      typeof input.data !== 'object' ||
      Array.isArray(input.data) ||
      Object.keys(input.data).length !== 1 ||
      !('schemaVersion' in input.data) ||
      input.data.schemaVersion !== 1
    )
      return c.json({ status: 'error' }, 400);
    try {
      const result = await run();
      return c.json({ status: result.status }, 200);
    } catch {
      return c.json({ status: 'unavailable' }, 500);
    }
  });
  return app;
}
