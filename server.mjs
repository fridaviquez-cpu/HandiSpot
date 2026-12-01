/* HandiSpot | Project creator: Frida Viquez */
/**
 * HandiSpot prototype backend (zero npm dependencies; Node.js >= 20)
 * NOT an enforcement system. No cameras/images/plate numbers accepted or stored.
 * DEMO_MODE=true (default): prototype statuses and simulator.
 * DEMO_MODE=false: API remains readable, demo simulator disabled;
 *                  authentic sensor updates require SENSOR_API_KEY.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const template=JSON.parse(fs.readFileSync(path.join(root,'data/spots.json'),'utf8'));
const DEMO_MODE=process.env.DEMO_MODE!=='false';
const SENSOR_API_KEY=process.env.SENSOR_API_KEY||'';
const PORT=Number.parseInt(process.env.PORT||'3000',10);
const HOST=process.env.HOST||'127.0.0.1';
const MAX_STALE_MS=3*60*1000;
const corsPolicy=''; // same-origin app; no permissive CORS wildcard
let spots=template.map(s=>({...s,source:DEMO_MODE?'demo':'sensor',status:DEMO_MODE?s.status:'unknown',lastUpdated:null}));
const clients=new Set();
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const runtimePath=path.join(root,'data/runtime.json');
if(!DEMO_MODE && process.env.SAVE_SENSOR_STATE==='true' && fs.existsSync(runtimePath)){
  try{
    const saved=JSON.parse(fs.readFileSync(runtimePath,'utf8'));
    for(const record of saved){const spot=spots.find(s=>s.id===record.id);if(!spot||!Number.isFinite(Date.parse(record.lastUpdated)))continue;
      if(typeof record.magnetometerDetected==='boolean'&&typeof record.radarDetected==='boolean'){
        Object.assign(spot,{source:'sensor',magnetometerDetected:record.magnetometerDetected,radarDetected:record.radarDetected,lastUpdated:record.lastUpdated,status:record.status,deviceId:record.deviceId||spot.deviceId});
      }
    }
  }catch(err){console.error('Could not load runtime state',err.message)}
}
function statusForRead(s){
  const out={...s};
  if(out.source==='sensor'&&(!out.lastUpdated||Date.now()-Date.parse(out.lastUpdated)>MAX_STALE_MS))out.status='unknown';
  return out;
}
function list(){return spots.map(statusForRead)}
function sendJSON(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
function broadcast(){const event=`event: spots\ndata: ${JSON.stringify({updatedAt:new Date().toISOString()})}\n\n`;for(const res of clients){try{res.write(event)}catch{clients.delete(res)}}}
function persistPilot(){if(DEMO_MODE||process.env.SAVE_SENSOR_STATE!=='true')return;
  const data=spots.filter(s=>s.source==='sensor').map(({id,status,magnetometerDetected,radarDetected,lastUpdated,deviceId})=>({id,status,magnetometerDetected,radarDetected,lastUpdated,deviceId}));
  const temp=runtimePath+'.tmp';fs.writeFileSync(temp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(temp,runtimePath);
}
function acceptSensorUpdate(input,source){
  const spot=spots.find(s=>s.id===input.spotId);
  if(!spot)return {error:'Unknown spot ID; register locations in data/spots.json first'};
  if(typeof input.magnetometerDetected!=='boolean'||typeof input.radarDetected!=='boolean')return {error:'Both detected fields must be booleans'};
  const mag=input.magnetometerDetected,rad=input.radarDetected;
  spot.magnetometerDetected=mag;spot.radarDetected=rad;
  spot.status=mag===rad?(mag?'occupied':'available'):'unknown';
  spot.source=source;
  spot.lastUpdated=new Date().toISOString();
  if(typeof input.deviceId==='string'&&/^[A-Za-z0-9_-]{1,50}$/.test(input.deviceId))spot.deviceId=input.deviceId;
  return {spot,status:spot.status};
}
function keyValid(userKey){
  if(!SENSOR_API_KEY||SENSOR_API_KEY.length<16||typeof userKey!=='string')return false;
  const a=Buffer.from(userKey),b=Buffer.from(SENSOR_API_KEY);
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
async function readJSON(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>8192)throw new Error('Payload too large');chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new Error('Expected valid JSON')}
}
const server=http.createServer(async(req,res)=>{
  let pathname;try{pathname=new URL(req.url||'/','http://localhost').pathname}catch{return sendJSON(res,400,{error:'Invalid URL'})}
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)');
  if(req.method==='GET'&&pathname==='/api/health')return sendJSON(res,200,{ok:true,mode:DEMO_MODE?'demo':'pilot',spotCount:spots.length});
  if(req.method==='GET'&&pathname==='/api/spots')return sendJSON(res,200,{mode:DEMO_MODE?'demo':'pilot',spots:list(),updatedAt:new Date().toISOString()});
  if(req.method==='GET'&&pathname==='/api/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.write('retry: 3000\n\n');clients.add(res);
    res.on('close',()=>clients.delete(res));return;
  }
  if(req.method==='POST'&&pathname==='/api/demo/reset'){
    if(!DEMO_MODE)return sendJSON(res,403,{error:'Demo controls disabled'});
    spots=template.map(s=>({...s,source:'demo',lastUpdated:null}));broadcast();return sendJSON(res,200,{mode:'demo',spots:list()});
  }
  if(req.method==='POST'&&(pathname==='/api/demo/simulate'||pathname==='/api/sensors')){
    if(pathname==='/api/demo/simulate'&&!DEMO_MODE)return sendJSON(res,403,{error:'Demo controls disabled'});
    if(pathname==='/api/sensors'&&!keyValid(req.headers['x-api-key']))return sendJSON(res,401,{error:'Sensor API key missing or invalid'});
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return sendJSON(res,415,{error:'Content-Type must be application/json'});
    try{const data=await readJSON(req);if(!data||Array.isArray(data)||typeof data!=='object')return sendJSON(res,400,{error:'Expected JSON object'});
      const result=acceptSensorUpdate(data,pathname==='/api/sensors'?'sensor':'demo');
      if(result.error)return sendJSON(res,400,{error:result.error});
      persistPilot();broadcast();return sendJSON(res,200,{ok:true,status:result.status,spots:list()});
    }catch(err){return sendJSON(res,400,{error:err.message})}
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return sendJSON(res,405,{error:'Method not allowed'});
  if(pathname.startsWith('/api/'))return sendJSON(res,404,{error:'Unknown API endpoint'});
  let requested;
  try{requested=decodeURIComponent(pathname)}catch{return sendJSON(res,400,{error:'Invalid URL'})}
  if(requested.includes('\0'))return sendJSON(res,400,{error:'Invalid path'});
  const relative=requested==='/'?'index.html':requested.slice(1);
  const full=path.resolve(root,relative);
  if(!full.startsWith(root+path.sep))return sendJSON(res,403,{error:'Forbidden'});
  const allowed=/^(?:index\.html|styles\.css|app\.js|sw\.js|manifest\.webmanifest|data\/spots\.json|icons\/[A-Za-z0-9_-]+\.(?:png|svg|ico))$/;
  if(!allowed.test(relative))return sendJSON(res,404,{error:'Not found'});
  const ext=path.extname(full).toLowerCase();
  if(!types[ext])return sendJSON(res,404,{error:'Not found'});
  try{
    const st=fs.statSync(full);if(!st.isFile())throw Error('Not file');
    res.writeHead(200,{'Content-Type':types[ext],'Content-Length':st.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(full).pipe(res);
  }catch{return sendJSON(res,404,{error:'File not found'})}
});
setInterval(()=>{for(const res of clients){try{res.write(': ping\n\n')}catch{clients.delete(res)}}},25000).unref();
setInterval(()=>{if(!DEMO_MODE||spots.some(s=>s.source==='sensor'))broadcast()},60000).unref();
server.listen(PORT,HOST,()=>{
  console.log(`HandiSpot (${DEMO_MODE?'DEMO':'PILOT'}) at http://${HOST}:${PORT}`);
  if(!DEMO_MODE&&!SENSOR_API_KEY)console.warn('WARNING: SENSOR_API_KEY is not set; no sensor updates can be accepted.');
});
