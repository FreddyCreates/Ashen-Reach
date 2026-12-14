// Start the game locally, then run this file with Puppeteer Core and a Chromium executable.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {default: puppeteer} = await import(require.resolve('puppeteer-core'));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN, headless: true,
  args: ['--enable-unsafe-swiftshader', ...(process.env.QA_NO_SANDBOX === '1' ? ['--no-sandbox'] : [])]
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const orientation = process.env.QA_ORIENTATION || 'portrait';
  assert.ok(['portrait','landscape'].includes(orientation), 'Invalid QA_ORIENTATION');
  const [width,height] = orientation === 'landscape' ? [844,390] : [390,844];
  await page.setViewport({width, height, deviceScaleFactor:1, isMobile:true, hasTouch:true});
  await page.goto('http://127.0.0.1:' + (process.env.PORT || '4178') + '/?freightQA=1');
  await page.evaluate(() => {
    window.__freightDownload = null;
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      blob.text().then(text => { window.__freightDownload = text; });
      return createObjectURL(blob);
    };
  });
  async function target(prefix, selector='button') {
    const handle = await page.waitForFunction((prefix, selector) =>
      [...document.querySelectorAll(selector)].find(e => e.offsetWidth && e.textContent.startsWith(prefix)),
      {}, prefix, selector);
    const point = await handle.evaluate(e => {
      e.scrollIntoView({block:'nearest'});
      const r = e.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      return {x,y,reachable:document.elementFromPoint(x,y)===e};
    });
    await handle.dispose();
    assert.ok(point.reachable, prefix + ' is occluded');
    return point;
  }
  async function tap(label,selector) {
    const {x,y} = await target(label,selector);
    await page.touchscreen.tap(x,y);
  }
  const awaitLanding = () => page.waitForFunction(() =>
    document.querySelector('#feedback').textContent.includes('landing envelope reached'),
    {timeout:240000,polling:100});
  let hangarScroll = null;
  if (orientation === 'landscape') {
    // Start the gesture on the visible mission button, where a pilot's thumb can land.
    const mission = await page.waitForSelector('.fleet-selector .primary-dispatch');
    const box = await mission.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.touchscreen.touchStart(x, y);
    try {
      for (let distance = 16; distance <= 192; distance += 16)
        await page.touchscreen.touchMove(x, y - distance);
    } finally { await page.touchscreen.touchEnd(); }
    await page.waitForFunction(() => {
      const button = document.querySelector('.fleet-selector .launch-row button');
      if (!button) return false;
      const r = button.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) === button;
    }, {timeout:5000});
    hangarScroll = await page.$eval('#panel', e => e.scrollTop);
    assert.ok(hangarScroll > 0, 'Hangar did not scroll');
  }
  await tap('Board ');
  await tap('Bridge','header button');
  await tap('Hearth harbor'); await tap('Plot Nacre'); await tap('Jump to orbit');
  await tap('Harbor','#actions button'); await tap('Use Hearth Exchange wormhole');
  await awaitLanding();
  await tap('Extract');
  assert.match(await page.$eval('#feedback',e=>e.textContent),/Recovered 4 units of Brine ice/);
  await tap('Harbor','#actions button'); await tap('Secure landing gear'); await tap('Depart N-04');
  const climb=await target('Climb','#actions button');
  await page.touchscreen.touchStart(climb.x,climb.y);
  try {
    await page.waitForFunction(()=>{
      const m=document.querySelector('#hud').textContent.match(/([\d,]+) m altitude/);
      return m && Number(m[1].replaceAll(',',''))>=50;
    },{timeout:30000});
  } finally { await page.touchscreen.touchEnd(); }
  await tap('Harbor','#actions button'); await tap('Request N-04 approach'); await awaitLanding();
  await tap('Harbor','#actions button'); await tap('Secure landing gear'); await tap('Enter mineral exchange');
  await tap('Manifest 4 Brine ice'); await tap('Deliver ');
  const receipt=await page.$eval('#body',e=>e.textContent);
  assert.match(receipt,/Trade credits 76 · Hold 0 \/ 0 \/ 0 \/ 0/);
  assert.match(receipt,/Hearth receiving 0 \/ 4 \/ 0 \/ 0/);
  await tap('Save freight playtest report');
  await page.waitForFunction(() => window.__freightDownload);
  const report=JSON.parse(await page.evaluate(() => window.__freightDownload));
  assert.ok(report.approach.samples>0);
  assert.deepEqual(report.controls.pointerTypes,['touch']);
  assert.deepEqual(report.controls.unreachable,[]);
  assert.equal(report.controls.canceledPointers,0);
  assert.deepEqual(report.controls.below44px,[],
    'Controls below 44px: '+JSON.stringify(report.controls.controls));
  assert.equal(report.credits,76);
  assert.deepEqual(report.hold,[0,0,0,0]);
  assert.deepEqual(report.receiving,[0,4,0,0]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({browser:await browser.version(),viewport:width+'x'+height+' DPR 1',hangarScroll,
    approach:report.approach,controls:report.controls,receipt}));
} finally { await browser.close(); }
