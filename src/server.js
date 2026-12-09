import { demandForecast, serviceProjection } from './intelligence.js';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pkg from '../package.json' with { type: 'json' };
import { fileURLToPath } from 'node:url';
import { openDb, hashPassword, verifyPassword } from './db.js';
import { AppError, assert, dateRange, positiveId, str, availability, tx } from './domain.js';
import { audit, vehicle, scopedVehicle, quote, reserve, listBookings, bookingAction, ownerRequest, reviewOwner, reviewVehicle, recommendations, fleetMetrics, geofence } from './operations.js';

const hash = v => createHash('sha256').update(v).digest('hex');
const publicRoot = new URL('../public/',import.meta.url);
const staticFiles = {'/':['index.html','text/html; charset=utf-8'],'/styles.css':['styles.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/catalogue.js':['catalogue.js','text/javascript; charset=utf-8'],'/openapi.json':['openapi.json','application/json; charset=utf-8']};
const json = (res,status,data) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req){
  assert(req.headers['content-type']?.split(';')[0]==='application/json',415,'Use application/json.');
  let size=0;const parts=[];
  for await(const chunk of req){size+=chunk.length; if(size>16384)throw new AppError(413,'Request too large.');parts.push(chunk);}
  try{const v=JSON.parse(Buffer.concat(parts));assert(v&&typeof v==='object'&&!Array.isArray(v),400,'Invalid JSON.');return v;}catch{throw new AppError(400,'Invalid JSON.');}
}
function token(req){return req.headers.cookie?.match(/(?:^|;\s*)ds_session=([a-f0-9]{64})(?:;|$)/)?.[1];}
function currentUser(db,req){const t=token(req);return t?db.prepare('SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').get(hash(t),Date.now()):null;}
function need(user,...roles){assert(user,401,'Please sign in.');assert(!roles.length||roles.includes(user.role),403,'You do not have access.');return user;}
function sessionCookie(res,value,maxAge){res.setHeader('Set-Cookie',`ds_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.COOKIE_SECURE==='1'?'; Secure':''}`);}
function startSession(db,res,user){const t=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(t),user.id,Date.now()+86400000);sessionCookie(res,t,86400);}
function allowedVehicle(db,user,id){const v=db.prepare('SELECT * FROM vehicles WHERE id=?').get(id);assert(v,404,'Vehicle not found.');assert(user.role==='admin'||v.owner_id===user.id,403,'Vehicle belongs to another owner.');return v;}
export function createApp({db,showcase=process.env.SHOWCASE_MODE==='1'}={}){
  // Public preview must never open a user's persistent database or enable shared demo logins.
  if(showcase&&db)throw new Error('Showcase requires its own isolated in-memory database.');
  const demo=!showcase&&process.env.DEMO_MODE==='1';
  db=showcase?openDb(':memory:',true):db??openDb(process.env.DATABASE_PATH||'drivesphere.db',demo);
  const attempts=new Map();
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try{
      const u=new URL(req.url,'http://localhost');const p=u.pathname,m=req.method;
      if(m==='GET'&&staticFiles[p]){const [file,type]=staticFiles[p];const data=await readFile(new URL(file,publicRoot));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});return res.end(data);}
      // Fail closed: explicitly allow only the public catalogue and metadata in showcase mode.
      if(showcase){
        const allowed=m==='GET'&&(['/api/health','/api/config','/api/me','/api/vehicles','/api/recommendations','/api/intelligence/demand','/api/intelligence/service'].includes(p)||/^\/api\/vehicles\/\d+\/quote$/.test(p));
        assert(allowed,403,'Public showcase is read-only. Run the local demo for account and rental workflows.');
      }
      if(!['GET','HEAD','OPTIONS'].includes(m)){assert(req.headers['sec-fetch-site']!=='cross-site',403,'Cross-site requests are blocked.');if(req.headers.origin){let origin;try{origin=new URL(req.headers.origin);}catch{throw new AppError(403,'Invalid origin.');}assert(origin.host===req.headers.host,403,'Cross-site requests are blocked.');}}
      const user=showcase?null:currentUser(db,req);
      if(m==='GET'&&p==='/api/health')return json(res,200,{status:'ok',version:pkg.version,storage:showcase?'sqlite-memory':'sqlite',mode:showcase?'showcase':'workspace'});
      if(m==='GET'&&p==='/api/config')return json(res,200,{demo,showcase,payments:'simulation',telemetry:'simulation',recommendations:'rules',version:pkg.version});
      if(m==='GET'&&p==='/api/intelligence/demand')return json(res,200,demandForecast(u.searchParams.get('city'),u.searchParams.get('category'),u.searchParams.get('start')));
      if(m==='GET'&&p==='/api/intelligence/service'){const keys=['mileage','serviceAt','dailyKm'];assert(keys.every(k=>u.searchParams.has(k)&&u.searchParams.get(k).trim()!==''),400,'All service inputs are required.');return json(res,200,serviceProjection(...keys.map(k=>Number(u.searchParams.get(k)))));}
      if(m==='GET'&&p==='/api/me')return json(res,200,{user:user||null});
      if(m==='POST'&&(p==='/api/register'||p==='/api/login')){
        const now=Date.now(),ip=req.socket.remoteAddress;for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
        const a=attempts.get(ip)||{count:0,until:now+600000};a.count++;attempts.set(ip,a);assert(a.count<=20,429,'Too many authentication attempts. Try again later.');
        const b=await body(req),email=str(b.email,'Email',254).toLowerCase();assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Invalid email.');
        const pw=b.password;assert(typeof pw==='string'&&pw.length>=10&&pw.length<=128,400,'Password must have 10–128 characters.');
        let record=db.prepare('SELECT * FROM users WHERE email=?').get(email);
        if(p==='/api/register'){
          assert(!record,409,'Account already exists.');const name=str(b.name,'Name');
          const result=db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'customer')").run(name,email,hashPassword(pw));record=db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid);
        } else assert(record&&verifyPassword(pw,record.password_hash),401,'Invalid email or password.');
        if(token(req))db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token(req)));
        startSession(db,res,record);const {id,name,role}=record;return json(res,200,{user:{id,name,email,role}});
      }
      if(m==='POST'&&p==='/api/logout'){if(token(req))db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token(req)));sessionCookie(res,'',0);return json(res,200,{ok:true});}
      if(m==='GET'&&(p==='/api/vehicles'||p==='/api/recommendations')){
        const start=u.searchParams.get('start'),end=u.searchParams.get('end'),city=u.searchParams.get('city'),category=u.searchParams.get('category'),electric=u.searchParams.get('electric')==='1';
        if(start||end)dateRange(start,end);let rows=db.prepare("SELECT v.id,v.name,v.category,v.city,v.powertrain,v.seats,v.daily_paise FROM vehicles v JOIN vehicle_profiles p ON p.vehicle_id=v.id WHERE v.active=1 AND p.approval='approved' ORDER BY v.daily_paise").all();
        rows=rows.filter(v=>(!city||v.city.toLowerCase()===city.toLowerCase())&&(!category||v.category===category)&&(!electric||v.powertrain==='Electric')&&(!start||availability(db,v.id,start,end)));
        if(start)rows=rows.map(v=>({...v,quote:quote(db,v,start,end)}));
        if(p==='/api/recommendations')rows=recommendations(db,rows,u.searchParams);
        return json(res,200,{vehicles:rows,method:p==='/api/recommendations'?'explainable_rules':'catalogue'});
      }
      if(m==='GET'&&/^\/api\/vehicles\/\d+\/quote$/.test(p)){const id=positiveId(p.split('/')[3]),v=vehicle(db,id);assert(v&&v.active&&v.approval==='approved',404,'Vehicle unavailable.');return json(res,200,quote(db,v,u.searchParams.get('start'),u.searchParams.get('end')));}
      if(m==='POST'&&p==='/api/bookings'){need(user,'customer');const b=await body(req);return json(res,201,reserve(db,user,positiveId(b.vehicle_id),b.start_date,b.end_date,b.expected_total_paise));}
      if(m==='GET'&&p==='/api/bookings'){need(user);return json(res,200,{bookings:listBookings(db,user)});}
      const action=p.match(/^\/api\/bookings\/(\d+)\/(pay|cancel|pickup|return)$/);
      if(m==='POST'&&action){need(user);const input=['pickup','return'].includes(action[2])?await body(req):{};return json(res,200,bookingAction(db,user,positiveId(action[1]),action[2],input));}
      if(p==='/api/owner-request'&&m==='GET'){need(user);return json(res,200,{application:db.prepare('SELECT * FROM owner_requests WHERE user_id=?').get(user.id)||null});}
      if(p==='/api/owner-request'&&m==='POST'){need(user,'customer');return json(res,201,ownerRequest(db,user,await body(req)));}
      if(p==='/api/admin'&&m==='GET'){need(user,'admin');return json(res,200,{applications:db.prepare('SELECT r.*,u.name,u.email FROM owner_requests r JOIN users u ON u.id=r.user_id ORDER BY r.id DESC').all(),listings:db.prepare("SELECT v.id,v.name,v.city,p.approval,u.name AS owner FROM vehicles v JOIN vehicle_profiles p ON p.vehicle_id=v.id JOIN users u ON u.id=v.owner_id ORDER BY v.id DESC").all(),audit:db.prepare('SELECT a.*,u.name AS actor FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 100').all(),users:db.prepare('SELECT role,COUNT(*) AS count FROM users GROUP BY role').all()});}
      const review=p.match(/^\/api\/admin\/(owners|vehicles)\/(\d+)\/review$/);
      if(m==='POST'&&review){need(user,'admin');const b=await body(req);return json(res,200,(review[1]==='owners'?reviewOwner:reviewVehicle)(db,user,positiveId(review[2]),b.decision));}
      if(m==='GET'&&p==='/api/fleet'){need(user,'owner','admin');return json(res,200,{vehicles:fleetMetrics(db,user)});}
      if(m==='POST'&&p==='/api/fleet'){
        need(user,'owner');const b=await body(req);const name=str(b.name,'Name'),city=str(b.city,'City'),category=str(b.category,'Category'),powertrain=str(b.powertrain,'Powertrain');assert(['SUV','Hatchback','Sedan','MPV'].includes(category),400,'Invalid category.');assert(['Electric','Petrol','Diesel','Hybrid'].includes(powertrain),400,'Invalid powertrain.');const seats=Number(b.seats),price=Number(b.daily_paise);assert(Number.isInteger(seats)&&seats>=2&&seats<=9&&Number.isInteger(price)&&price>=10000&&price<=10000000,400,'Invalid seats or daily price.');
        return json(res,201,tx(db,()=>{const r=db.prepare('INSERT INTO vehicles(owner_id,name,city,category,powertrain,seats,daily_paise,active) VALUES(?,?,?,?,?,?,?,0)').run(user.id,name,city,category,powertrain,seats,price);const id=Number(r.lastInsertRowid);db.prepare("INSERT INTO vehicle_profiles(vehicle_id,approval) VALUES(?,'pending')").run(id);audit(db,user,'vehicle.submitted','vehicle',id);return {id,approval:'pending'};}));
      }
      const tele=p.match(/^\/api\/fleet\/(\d+)\/telemetry$/);
      if(m==='POST'&&tele){need(user,'owner','admin');return json(res,201,geofence(db,user,positiveId(tele[1]),await body(req)));}
      const service=p.match(/^\/api\/fleet\/(\d+)\/service$/);
      if(m==='POST'&&service){need(user,'owner','admin');const id=positiveId(service[1]),b=await body(req),v=scopedVehicle(db,user,id);assert(Number.isSafeInteger(b.mileage_km)&&b.mileage_km>=v.mileage_km&&b.mileage_km<=10000000,400,'Invalid service odometer.');assert(Number.isSafeInteger(b.interval_km)&&b.interval_km>=1000&&b.interval_km<=30000,400,'Service interval must be 1000–30000 km.');return json(res,200,tx(db,()=>{db.prepare('UPDATE vehicle_profiles SET mileage_km=?,service_at_km=? WHERE vehicle_id=?').run(b.mileage_km,b.mileage_km+b.interval_km,id);audit(db,user,'vehicle.serviced','vehicle',id);return {ok:true};}));}
      const maint=p.match(/^\/api\/fleet\/(\d+)\/maintenance$/);
      if(maint&&m==='POST'){need(user,'owner','admin');const id=positiveId(maint[1]),b=await body(req);allowedVehicle(db,user,id);dateRange(b.start_date,b.end_date);const reason=str(b.reason,'Reason',200);return json(res,201,tx(db,()=>{assert(availability(db,id,b.start_date,b.end_date),409,'Window conflicts with existing reservation or maintenance.');const r=db.prepare('INSERT INTO maintenance(vehicle_id,start_date,end_date,reason) VALUES(?,?,?,?)').run(id,b.start_date,b.end_date,reason);const mid=Number(r.lastInsertRowid);audit(db,user,'maintenance.scheduled','vehicle',id);return {id:mid};}));}
      if(maint&&m==='GET'){need(user,'owner','admin');const id=positiveId(maint[1]);allowedVehicle(db,user,id);return json(res,200,{maintenance:db.prepare('SELECT * FROM maintenance WHERE vehicle_id=? ORDER BY start_date').all(id)});}
      return json(res,404,{error:'Not found.'});
    }catch(e){if(!(e instanceof AppError))console.error(e);if(!res.headersSent)json(res,e instanceof AppError?e.status:500,{error:e instanceof AppError?e.message:'Internal server error.'});else res.end();}
  });return {server,db};
}
export function startServer(options={}){
  const {server,db}=createApp(options);const port=Number(process.env.PORT||3000);
  server.listen(port,()=>console.log(`DriveSphere running on http://localhost:${port}`));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>{db.close();process.exit(0);}));
  return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])startServer();
