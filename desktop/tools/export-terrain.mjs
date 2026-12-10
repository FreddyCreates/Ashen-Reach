// Compile the canonical JS terrain into native assets, not a second noise implementation.
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {ground,CONTROL,WAR_RADIUS} from '../../dist/warfront-geography.mjs';
const out=fileURLToPath(new URL('../generated/',import.meta.url));
await mkdir(out,{recursive:true});
const step=2, extent=WAR_RADIUS+40, width=extent*2/step+1;
const data=Buffer.alloc(width*width*4);
let lo=Infinity,hi=-Infinity;
for(let z=0;z<width;z++)for(let x=0;x<width;x++){
 const h=ground(x*step-extent,z*step-extent);
 if(!Number.isFinite(h))throw Error('Nonfinite canonical height');
 lo=Math.min(lo,h);hi=Math.max(hi,h);data.writeFloatLE(h,(z*width+x)*4);
}
await writeFile(join(out,'aurelia.f32'),data);
await writeFile(join(out,'aurelia.json'),JSON.stringify({schema:1,body:0,extent,step,width,lo,hi,control:CONTROL,radius:WAR_RADIUS}));
console.log(JSON.stringify({width,samples:width*width,bytes:data.length,lo,hi}));
