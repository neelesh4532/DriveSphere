import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openDb, hashPassword, verifyPassword } from './db.js';
import { AppError, assert, dateRange, positiveId, str, availability, tx, book } from './domain.js';

const hash = v => createHash('sha256').update(v).digest('hex');
const publicRoot = new URL('../public/',import.meta.url);
const staticFiles = {'/':['index.html','text/html; charset=utf-8'],'/styles.css':['styles.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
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
export function createApp({db=openDb(process.env.DATABASE_PATH||'drivesphere.db',process.env.DEMO_MODE==='1')}={}){
  const attempts=new Map();
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try{
      const u=new URL(req.url,'http://localhost');const p=u.pathname,m=req.method;
      if(m==='GET'&&staticFiles[p]){const [file,type]=staticFiles[p];res.writeHead(200,{'Content-Type':type});return res.end(await readFile(new URL(file,publicRoot)));}
      if(!['GET','HEAD','OPTIONS'].includes(m)&&req.headers['sec-fetch-site']==='cross-site')throw new AppError(403,'Cross-site requests are blocked.');
      const user=currentUser(db,req);
      if(m==='GET'&&p==='/api/health')return json(res,200,{status:'ok'});
      if(m==='GET'&&p==='/api/config')return json(res,200,{demo:process.env.DEMO_MODE==='1'});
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
      if(m==='GET'&&p==='/api/vehicles'){
        const start=u.searchParams.get('start'),end=u.searchParams.get('end'),city=u.searchParams.get('city'),category=u.searchParams.get('category'),electric=u.searchParams.get('electric')==='1';
        if(start||end)dateRange(start,end);let rows=db.prepare('SELECT id,name,category,city,powertrain,seats,daily_paise FROM vehicles WHERE active=1 ORDER BY daily_paise').all();
        rows=rows.filter(v=>(!city||v.city.toLowerCase()===city.toLowerCase())&&(!category||v.category===category)&&(!electric||v.powertrain==='Electric')&&(!start||availability(db,v.id,start,end)));return json(res,200,{vehicles:rows});
      }
      if(m==='POST'&&p==='/api/bookings'){need(user,'customer');const b=await body(req);return json(res,201,book(db,user.id,positiveId(b.vehicle_id),b.start_date,b.end_date));}
      if(m==='GET'&&p==='/api/bookings'){
        need(user);const base='SELECT b.id,b.start_date,b.end_date,b.total_paise,b.status,v.name AS vehicle_name,v.city FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id';
        const rows=user.role==='admin'?db.prepare(base+' ORDER BY b.id DESC').all():db.prepare(base+(user.role==='owner'?' WHERE v.owner_id=?':' WHERE b.customer_id=?')+' ORDER BY b.id DESC').all(user.id);return json(res,200,{bookings:rows});
      }
      const cancel=p.match(/^\/api\/bookings\/(\d+)\/cancel$/);
      if(m==='POST'&&cancel){need(user,'customer','admin');const id=positiveId(cancel[1]);const b=db.prepare('SELECT * FROM bookings WHERE id=?').get(id);assert(b,404,'Booking not found.');assert(user.role==='admin'||b.customer_id===user.id,403,'Not your booking.');assert(b.status==='confirmed',409,'Booking already cancelled.');const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());assert(b.start_date>today,409,'Cancellation is allowed only before pickup day.');db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);return json(res,200,{ok:true});}
      if(m==='GET'&&p==='/api/fleet'){
        need(user,'owner','admin');const cars=user.role==='admin'?db.prepare('SELECT * FROM vehicles').all():db.prepare('SELECT * FROM vehicles WHERE owner_id=?').all(user.id);
        const metrics=cars.map(v=>{const sums=db.prepare("SELECT COUNT(*) AS reservations,COALESCE(SUM(total_paise),0) AS booked_value_paise FROM bookings WHERE vehicle_id=? AND status='confirmed'").get(v.id);return {...v,...sums};});return json(res,200,{vehicles:metrics});
      }
      if(m==='POST'&&p==='/api/fleet'){need(user,'owner');const b=await body(req);const name=str(b.name,'Name'),city=str(b.city,'City'),category=str(b.category,'Category'),powertrain=str(b.powertrain,'Powertrain');assert(['SUV','Hatchback','Sedan','MPV'].includes(category),400,'Invalid category.');assert(['Electric','Petrol','Diesel','Hybrid'].includes(powertrain),400,'Invalid powertrain.');const seats=Number(b.seats),price=Number(b.daily_paise);assert(Number.isInteger(seats)&&seats>=2&&seats<=9&&Number.isInteger(price)&&price>=10000&&price<=10000000,400,'Invalid seats or daily price.');const r=db.prepare('INSERT INTO vehicles(owner_id,name,city,category,powertrain,seats,daily_paise) VALUES(?,?,?,?,?,?,?)').run(user.id,name,city,category,powertrain,seats,price);return json(res,201,{id:Number(r.lastInsertRowid)});}
      const maint=p.match(/^\/api\/fleet\/(\d+)\/maintenance$/);
      if(maint&&m==='POST'){need(user,'owner','admin');const id=positiveId(maint[1]),b=await body(req);allowedVehicle(db,user,id);dateRange(b.start_date,b.end_date);const reason=str(b.reason,'Reason',200);return json(res,201,tx(db,()=>{assert(availability(db,id,b.start_date,b.end_date),409,'Window conflicts with existing reservation or maintenance.');const r=db.prepare('INSERT INTO maintenance(vehicle_id,start_date,end_date,reason) VALUES(?,?,?,?)').run(id,b.start_date,b.end_date,reason);return {id:Number(r.lastInsertRowid)};}));}
      if(maint&&m==='GET'){need(user,'owner','admin');const id=positiveId(maint[1]);allowedVehicle(db,user,id);return json(res,200,{maintenance:db.prepare('SELECT * FROM maintenance WHERE vehicle_id=? ORDER BY start_date').all(id)});}
      return json(res,404,{error:'Not found.'});
    }catch(e){if(!(e instanceof AppError))console.error(e);if(!res.headersSent)json(res,e instanceof AppError?e.status:500,{error:e instanceof AppError?e.message:'Internal server error.'});else res.end();}
  });return {server,db};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){const {server,db}=createApp();const port=Number(process.env.PORT||3000);server.listen(port,()=>console.log(`DriveSphere running on http://localhost:${port}`));for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));}
