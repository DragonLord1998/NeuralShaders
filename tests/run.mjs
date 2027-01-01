// Opens tests/page.html in a real browser without a window and prints what it finds: npm test
// Another Chrome than the one of Playwright: CHROME=/path/to/chrome npm test
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT) : 'playwright').then((m) => m.default || m);
const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (ask, answer) => {
  const path = normalize(decodeURIComponent(new URL(ask.url, 'http://x').pathname));
  try {
    const data = await readFile(join(root, path));
    answer.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(data);
  } catch {
    answer.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  channel: process.env.CHROME ? undefined : 'chromium', // the full browser: the small one has no WebGPU
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--enable-webgpu-developer-features'],
});
let ok = false;
try {
  const page = await browser.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[page]', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/tests/page.html`);
  await page.waitForFunction('window.result', null, { timeout: +process.env.PATIENCE || 100000, polling: 200 });
  const result = await page.evaluate('window.result');
  console.log(result.lines.join('\n'));
  ok = result.ok;
} finally {
  await browser.close();
  server.close();
}
console.log(ok ? 'all is well' : 'something is wrong');
process.exit(ok ? 0 : 1);
