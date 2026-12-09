import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';

const day = n => new Date(Date.now()+n*86400000).toISOString().slice(0,10);
test('end-to-end API: auth, roles, conflict handling, pricing, cancellations, fleet ownership', async t=>{
  const db=openDb(':memory:',true),{server}=createApp({db});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{await new Promise(r=>server.close(r));db.close();});
  const base=`http://127.0.0.1:${server.address().port}`;
  async function req(path,{method='GET',data,cookie}={}){const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
  async function login(role){const r=await req('/api/login',{method:'POST',data:{email:role+'@example.test',password:'DemoPass123!'}});assert.equal(r.status,200);assert.equal(r.data.user.role,role);return r.cookie;}
  const customer=await login('customer'),owner=await login('owner'),admin=await login('admin');
  const car=(await req('/api/vehicles')).data.vehicles[0];const booking={vehicle_id:car.id,start_date:day(3),end_date:day(5),total_paise:1};
  await t.test('authentication and authorization',async()=>{assert.equal((await req('/api/bookings')).status,401);assert.equal((await req('/api/fleet',{cookie:customer})).status,403);assert.equal((await req('/api/bookings',{method:'POST',data:booking,cookie:owner})).status,403);});
  let id;await t.test('server price and concurrent overlapping bookings',async()=>{const responses=await Promise.all([1,2].map(()=>req('/api/bookings',{method:'POST',data:booking,cookie:customer})));assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);const ok=responses.find(r=>r.status===201);id=ok.data.id;assert.equal(ok.data.total_paise,2*car.daily_paise);});
  await t.test('availability filters and non-overlapping boundary',async()=>{const r=await req(`/api/vehicles?start=${day(3)}&end=${day(4)}`);assert.ok(!r.data.vehicles.some(v=>v.id===car.id));assert.equal((await req('/api/bookings',{method:'POST',data:{...booking,start_date:day(5),end_date:day(6)},cookie:customer})).status,201);});
  await t.test('ownership and customer data isolation',async()=>{const other=await req('/api/register',{method:'POST',data:{name:'Other',email:'other@example.test',password:'LongPassword123!',role:'admin'}});assert.equal(other.data.user.role,'customer');assert.equal((await req('/api/bookings',{cookie:other.cookie})).data.bookings.length,0);assert.equal((await req(`/api/bookings/${id}/cancel`,{method:'POST',cookie:other.cookie})).status,403);assert.equal((await req('/api/bookings',{cookie:admin})).data.bookings.length,2);assert.equal((await req('/api/bookings',{cookie:owner})).data.bookings.length,2);});
  await t.test('maintenance conflict and cancellation',async()=>{const path=`/api/fleet/${car.id}/maintenance`;const data={start_date:day(3),end_date:day(5),reason:'Service'};assert.equal((await req(path,{method:'POST',data,cookie:owner})).status,409);assert.equal((await req(`/api/bookings/${id}/cancel`,{method:'POST',cookie:customer})).status,200);assert.equal((await req(path,{method:'POST',data,cookie:owner})).status,201);assert.equal((await req('/api/bookings',{method:'POST',data:booking,cookie:customer})).status,409);assert.equal((await req(path,{cookie:owner})).data.maintenance.length,1);});
  await t.test('invalid dates and fleet creation',async()=>{assert.equal((await req('/api/bookings',{method:'POST',data:{...booking,end_date:'2027-02-31'},cookie:customer})).status,400);assert.equal((await req('/api/fleet',{method:'POST',cookie:owner,data:{name:'Demo Sedan',city:'Noida',category:'Sedan',powertrain:'Petrol',seats:5,daily_paise:150000}})).status,201);});
});
