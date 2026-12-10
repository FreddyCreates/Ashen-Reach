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
  await page.setViewport({width:390, height:844, deviceScaleFactor:1, isMobile:true, hasTouch:true});
  await page.goto('http://127.0.0.1:' + (process.env.PORT || '4178'));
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
  await tap('Board ');
  await tap('Bridge','header button');
  await tap('Hearth harbor'); await tap('Plot Nacre'); await tap('Jump to orbit');
  await tap('Harbor','#actions button'); await tap('Use Hearth Exchange wormhole');
  await page.evaluate(() => {
    window.flightFrames=[];
    let last;
    function sample(t) {
      if(last) window.flightFrames.push(t-last);
      last=t;
      window.flightSample=requestAnimationFrame(sample);
    }
    window.flightSample=requestAnimationFrame(sample);
  });
  await awaitLanding();
  const samples=await page.evaluate(() => {
    cancelAnimationFrame(window.flightSample);
    return window.flightFrames.sort((a,b)=>a-b);
  });
  assert.ok(samples.length>0);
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
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({browser:await browser.version(),viewport:'390x844 DPR 1',
    samples:samples.length, approachFrameMs:[.5,.95,.99].map(p=>+samples[Math.ceil(p*samples.length)-1].toFixed(1)),receipt}));
} finally { await browser.close(); }
