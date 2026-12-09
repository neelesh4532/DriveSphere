import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { openDb } from '../src/db.js';

test('showcase rejects injected workspace databases', () => {
  const db = openDb(':memory:', true);
  try { assert.throws(() => createApp({ db, showcase: true }), /isolated/); }
  finally { db.close(); }
});

test('public showcase is isolated, seeded and read-only', async t => {
  const {server,db}=createApp({showcase:true});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{await new Promise(r=>server.close(r));db.close();});
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async(path,method='GET',data)=>{
    const r=await fetch(base+path,{method,headers:data?{'content-type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
    return {status:r.status,data:await r.json()};
  };
  await t.test('only fictional inventory and public metadata are visible',async()=>{
    const health=await call('/api/health');assert.equal(health.data.mode,'showcase');assert.equal(health.data.storage,'sqlite-memory');
    const config=await call('/api/config');assert.equal(config.data.showcase,true);assert.equal(config.data.demo,false);
    assert.equal((await call('/api/me')).data.user,null);
    const catalogue=await call('/api/vehicles');assert.equal(catalogue.data.vehicles.length,6);
    assert.equal((await call('/api/recommendations?prefer=eco')).status,200);
    const days=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
    const next=new Date(Date.parse(days)+86400000).toISOString().slice(0,10);
    assert.equal((await call(`/api/vehicles/${catalogue.data.vehicles[0].id}/quote?start=${days}&end=${next}`)).status,200);
  });
  await t.test('all authentication, private reads and mutations are blocked',async()=>{
    for(const p of ['/api/login','/api/register','/api/logout','/api/bookings','/api/bookings/1/pay','/api/fleet','/api/fleet/1/telemetry','/api/admin/owners/1/review']){
      assert.equal((await call(p,'POST',{email:'admin@example.test',password:'DemoPass123!'})).status,403,p);
    }
    for(const p of ['/api/bookings','/api/fleet','/api/admin','/api/owner-request','/api/fleet/1/maintenance'])assert.equal((await call(p)).status,403,p);
    assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM bookings').get().n,0);
  });
});
