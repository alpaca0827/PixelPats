// AI 서비스 흉내. Cloudflare는 늘 한도 초과를, Pollinations는 간단한 캐릭터 그림을 돌려준다.
// 사용법: node scripts/mock-ai.mjs 실행 후 PIXELPOT_DATA_DIR과 PIXELPOT_AI_BASE=http://127.0.0.1:8799 로 앱을 켠다.
import http from 'node:http'; import zlib from 'node:zlib';
const crc=b=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xEDB88320:c>>>1}return ~c>>>0};
const chunk=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(d.length);c.writeUInt32BE(crc(b));return Buffer.concat([l,b,c])};
function png(stride,bg){const n=1024,raw=Buffer.alloc(n*(n*3+1));
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){let c=bg;const j=(Math.random()*8-4)|0;
  const E=(cx,cy,rx,ry)=>((x-cx)/rx)**2+((y-cy)/ry)**2<1;
  const leg=(dir,col)=>{if(y>690&&y<930){const t=(y-690)/240,cx=512+dir*stride*t;if(Math.abs(x-cx)<38)c=t>.8?[70,45,35]:col}};
  leg(-1,[40,60,130]);leg(1,[55,80,170]);
  if(E(512,600,110,150))c=[200,60,70];
  if(E(530,310,190,180))c=[250,205,165];
  if(E(500,240,200,140)&&!(x>560&&y>250))c=[90,55,40];
  if(E(620,330,18,34))c=[30,25,40];
  if(E(512+(stride?-stride/2:20),600,36,100))c=[225,90,95];
  const i=y*(n*3+1)+1+x*3;for(let k=0;k<3;k++)raw[i+k]=Math.max(0,Math.min(255,c[k]+j));}
 const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
http.createServer((q,r)=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{const t=Buffer.concat(b).toString('latin1');
 const files=(t.match(/filename=/g)||[]).length; console.log(q.method,q.url,'files',files,'auth',(q.headers.authorization||'').slice(0,14),/walking stride/.test(t)?'step':'base');
 const send=(s,o)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
 if(q.url.startsWith('/client'))return send(429,{success:false,errors:[{code:3036,message:'quota'}]});
 const bg=/green/.test(t)?[0,255,0]:/magenta/.test(t)?[255,0,255]:[0,0,255];
 const s=/walking stride/.test(t)?(/forward with its heel/.test(t)?120:-120):0;
 send(200,{data:[{b64_json:png(s,bg).toString('base64')}]})})}).listen(8799,'127.0.0.1');
