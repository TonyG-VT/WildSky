// Prints, as JSON, every successful Tripo API task on this account since a date,
// from Tripo's own server (GET /v3/account/usage/history). It goes through the
// tripo CLI's own client, so the CLI reads the key and it is never printed.
// Usage: node tripo_server_tasks.mjs [START_ISO] > tasks.json
// The server takes windows of at most 31 days and counts only finished tasks,
// so each window must end at least 30 minutes ago.
const CLIENT = process.env.TRIPO_CLI_CLIENT ||
  '/Users/tony.guillaro/.local/share/fnm/node-versions/v22.18.0/installation/lib/node_modules/tripo-cli/dist/core/client.js';
const { TripoClient } = await import(CLIENT);
const client = new TripoClient();
const start = new Date(process.argv[2] || Date.now() - 40 * 24 * 3600 * 1000);
const stop = new Date(Date.now() - 31 * 60 * 1000);
const WINDOW = 30 * 24 * 3600 * 1000;
const items = [];
for (let a = start; a < stop; a = new Date(a.getTime() + WINDOW)) {
  const b = new Date(Math.min(a.getTime() + WINDOW, stop.getTime()));
  let cursor = null;
  do {
    const q = new URLSearchParams({ start_time: a.toISOString(), end_time: b.toISOString(), page_size: '100' });
    if (cursor) q.set('cursor', cursor);
    const res = await client.request('GET', `/v3/account/usage/history?${q}`);
    const data = res && res.items ? res : (res && res.data) || {};
    items.push(...(data.items || []));
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
}
process.stdout.write(JSON.stringify(items));
