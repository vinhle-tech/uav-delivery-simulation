import { once } from 'node:events';
import { createServer } from 'node:http';

const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Playwright smoke fixture</title></head>
  <body>
    <main>
      <h1>Playwright smoke fixture</h1>
      <form autocomplete="off">
        <label for="sample-name">Test name</label>
        <input id="sample-name" name="name" required>
        <button type="submit">Run check</button>
      </form>
      <p role="status">Ready</p>
    </main>
    <script>
      document.querySelector('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = document.querySelector('#sample-name').value;
        const response = await fetch('/api/smoke?name=' + encodeURIComponent(name));
        const result = await response.json();
        document.querySelector('[role="status"]').textContent = 'Checked ' + result.name;
        console.info('smoke form submitted');
      });
    </script>
  </body>
</html>`;

export async function startSmokeServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(html);
    } else if (url.pathname === '/api/smoke') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ name: url.searchParams.get('name') }));
    } else {
      response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    }),
  };
}
