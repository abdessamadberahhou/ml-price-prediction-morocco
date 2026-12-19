import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const [entry, port = '4180'] = process.argv.slice(2);
if (!entry) throw new Error('Usage: node preview-sites-worker.mjs <worker-entry> [port]');

const worker = (await import(pathToFileURL(resolve(entry)))).default;
const origin = `http://127.0.0.1:${port}`;
const server = createServer(async (incoming, outgoing) => {
  try {
    const init = { method: incoming.method, headers: incoming.headers };
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const response = await worker.fetch(new Request(new URL(incoming.url, origin), init));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end('The preview could not serve the request.');
  }
});
server.listen(Number(port), '127.0.0.1', () => console.log(`Darvalue preview at ${origin}/market.html`));
