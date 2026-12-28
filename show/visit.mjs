// Opens a demo made with show.js in a real browser, at the sizes of a phone, a tablet and a desk, and checks what all of them have in common.
//   PLAYWRIGHT: folder of Playwright, if it is not installed here; CHROME: a browser with WebGPU instead of the one it brings
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const KINDS = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', webp: 'image/webp' };
const SIZES = { phone: [402, 874, true], sideways: [874, 402, true], tablet: [1180, 820, true], desk: [1440, 860, false] };

/** repo: name of the folder beside NeuralShaders; sizes: which; more(page, check, size): what this demo has to do; pictures: a folder for them, or nothing */
export async function visit(repo, sizes, more, pictures) {
  const root = path.resolve(import.meta.dirname, '../..'),
    lost = [];
  let bad = 0;
  const check = (name, ok, say = '') => (console.log(`${ok ? 'ok ' : 'NOT'} ${name}  ${say}`), (bad += !ok));
  const server = createServer(async (q, r) => {
    let file = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (file.endsWith('/')) file += 'index.html';
    const data = file.startsWith(root) && (await readFile(file).catch(() => null));
    if (!data) lost.push(q.url);
    r.writeHead(data ? 200 : 404, { 'content-type': KINDS[file.split('.').pop()] || 'application/octet-stream' }).end(data || '');
  }).listen(0);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan'],
  });
  for (const size of sizes) {
    const [width, height, touch] = SIZES[size],
      context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }),
      page = await context.newPage(),
      wrong = [];
    page.on('pageerror', (e) => wrong.push(e.message));
    page.on('console', (m) => m.type() === 'error' && wrong.push(m.text()));
    await page.goto(`http://127.0.0.1:${server.address().port}/${repo}/`);
    const there = await page.waitForFunction(() => globalThis.demo && document.querySelector('#notice').hidden, null, { timeout: 60000 }).then(() => true, () => false);
    check(`${size}: somebody is there`, there, there ? '' : `${await page.locator('body').innerText()} ${wrong.join(' ')}`);
    if (there) {
      const now = await page.evaluate(() => {
        const box = document.querySelector('#deck').getBoundingClientRect();
        return {
          beyond: document.documentElement.scrollWidth - innerWidth,
          inside: box.left >= -1 && box.right <= innerWidth + 1 && box.top >= 40 * (box.left < 9) && box.bottom <= innerHeight + 1,
          free: 1 - (box.width * box.height) / (innerWidth * innerHeight),
          small: [...document.querySelectorAll('#deck button, #bar a')].filter((b) => b.offsetParent && b.id !== 'grip' && (b.offsetHeight < 40 || b.offsetWidth < 40)).map((b) => b.textContent),
          cut: [...document.querySelectorAll('.segment button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
          names: [...document.querySelectorAll('button, input, a')].filter((b) => !(b.ariaLabel || b.textContent.trim() || b.labels?.length)).length,
        };
      });
      check(`${size}: the panel lies in the picture and leaves more than half of it free`, now.beyond <= 0 && now.inside && now.free > 0.5, `${Math.round(100 * now.free)} % free`);
      check(`${size}: everything can be hit with a finger, nothing is cut off, everything has a name`, !now.small.length && !now.cut.length && !now.names, [...now.small, ...now.cut].join(', '));
      await more(page, (name, ok, say) => check(`${size}: ${name}`, ok, say), size);
      // the picture turns with a finger or the mouse, and nothing else happens
      const yaw = () => page.evaluate(() => demo.show.stage.eye.yaw),
        before = await yaw();
      await page.mouse.move(150, 200);
      await page.mouse.down();
      await page.mouse.move(210, 200, { steps: 3 });
      await page.mouse.up();
      check(`${size}: dragging turns the picture`, Math.abs((await yaw()) - before) > 0.2);
      if (pictures) await page.screenshot({ path: path.join(pictures, `${repo}_${size}.png`) });
    }
    check(`${size}: no errors`, !wrong.length, wrong.slice(0, 2).join(' '));
    await context.close();
  }
  check('nothing is missing', !lost.filter((u) => !u.includes('favicon')).length, lost.join(' '));
  await browser.close();
  server.close();
  console.log(bad ? `${bad} wrong` : 'all right');
  process.exitCode = bad ? 1 : 0;
}
