import { assert, dateRange, availability, tx, str, positiveId } from './domain.js';

export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
export const addDays = (date,n) => new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
export function audit(db,user,action,type,id,detail='') {
  db.prepare('INSERT INTO audit_log(actor_id,action,entity_type,entity_id,detail) VALUES(?,?,?,?,?)').run(user.id,action,type,id,detail);
}
export function vehicle(db,id) {
  return db.prepare('SELECT v.*,p.approval,p.mileage_km,p.service_at_km,p.home_lat,p.home_lon,p.radius_km FROM vehicles v JOIN vehicle_profiles p ON p.vehicle_id=v.id WHERE v.id=?').get(id);
}
export function scopedVehicle(db,user,id) {
  const v=vehicle(db,id);assert(v,404,'Vehicle not found.');assert(user.role==='admin'||v.owner_id===user.id,403,'Vehicle belongs to another owner.');return v;
}
export function quote(db,v,start,end) {
  const days=dateRange(start,end);
  // A simple, explainable pricing heuristic; not a trained model.
  const horizon=addDays(start,30);
  const intervals=db.prepare("SELECT start_date,end_date FROM bookings WHERE vehicle_id=? AND status='confirmed' AND start_date<? AND end_date>?").all(v.id,horizon,start);
  const bookedDays=intervals.reduce((sum,b)=>sum+(Date.parse(b.end_date<horizon?b.end_date:horizon)-Date.parse(b.start_date>start?b.start_date:start))/86400000,0);
  const utilization=Math.min(1,bookedDays/30),factor=utilization>=.7?1.3:utilization>=.4?1.15:1;
  const daily=Math.round(v.daily_paise*factor),total=daily*days;
  return {days,base_daily_paise:v.daily_paise,daily_paise:daily,total_paise:total,deposit_paise:Math.round(total*.2),pricing_factor:factor,pricing_reason:factor===1?'Standard rate':`Demand adjustment: ${Math.round(utilization*100)}% booked over the next 30 days`,available:availability(db,v.id,start,end)};
}
export function reserve(db,user,id,start,end,expected) {
  return tx(db,()=>{
    const v=vehicle(db,id);assert(v&&v.active&&v.approval==='approved',404,'Vehicle unavailable.');
    const q=quote(db,v,start,end);assert(q.available,409,'Vehicle is already booked or in maintenance for these dates.');
    assert(expected===undefined||expected===q.total_paise,409,'Price changed. Refresh your quote and try again.');
    const r=db.prepare('INSERT INTO bookings(customer_id,vehicle_id,start_date,end_date,daily_paise,total_paise) VALUES(?,?,?,?,?,?)').run(user.id,id,start,end,q.daily_paise,q.total_paise);
    const bid=Number(r.lastInsertRowid);db.prepare('INSERT INTO rental_state(booking_id,deposit_paise) VALUES(?,?)').run(bid,q.deposit_paise);audit(db,user,'reservation.created','booking',bid);
    return {id:bid,...q,status:'confirmed',stage:'reserved'};
  });
}
function booking(db,id) {
  return db.prepare('SELECT b.*,v.owner_id,v.name AS vehicle_name,v.city,r.stage,r.deposit_paise,r.pickup_km,r.return_km,r.damage_note,r.picked_up_at,r.returned_at FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id JOIN rental_state r ON r.booking_id=b.id WHERE b.id=?').get(id);
}
function ownBooking(db,user,id) {const b=booking(db,id);assert(b,404,'Booking not found.');assert(user.role==='admin'||(user.role==='customer'?b.customer_id===user.id:b.owner_id===user.id),403,'Not your booking.');return b;}
function ledger(db,id) {return db.prepare('SELECT kind,amount_paise,created_at FROM payment_ledger WHERE booking_id=? ORDER BY id').all(id);}
const has=(rows,k)=>rows.some(x=>x.kind===k);
const post=(db,id,kind,amount)=>db.prepare('INSERT OR IGNORE INTO payment_ledger(booking_id,kind,amount_paise) VALUES(?,?,?)').run(id,kind,amount);
export function finance(db,b) {
  const rows=ledger(db,b.id);const sum=k=>rows.find(x=>x.kind===k)?.amount_paise||0;
  return {paid:has(rows,'rental_charge'),payment_status:has(rows,'rental_refund')?'refunded':has(rows,'rental_charge')?'paid':'unpaid',deposit_status:has(rows,'deposit_refund')?'refunded':has(rows,'deposit_charge')?'held':'unpaid',collected_paise:sum('rental_charge')-sum('rental_refund'),deposit_held_paise:sum('deposit_charge')-sum('deposit_refund'),owner_credit_paise:sum('owner_credit'),ledger:rows};
}
export function listBookings(db,user) {
  const sql='SELECT b.id FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id';
  const ids=user.role==='admin'?db.prepare(sql+' ORDER BY b.id DESC').all():db.prepare(sql+(user.role==='owner'?' WHERE v.owner_id=?':' WHERE b.customer_id=?')+' ORDER BY b.id DESC').all(user.id);
  return ids.map(({id})=>{const b=booking(db,id);return {...b,...finance(db,b)};});
}
export function bookingAction(db,user,id,action,input={}) {
  return tx(db,()=>{
    const b=ownBooking(db,user,id),f=finance(db,b);
    if(action==='pay'){
      assert(user.role==='customer',403,'Only the customer may pay.');assert(b.status==='confirmed'&&b.stage==='reserved',409,'Reservation cannot be paid.');
      if(!f.paid){post(db,id,'rental_charge',b.total_paise);post(db,id,'deposit_charge',b.deposit_paise);audit(db,user,'payment.simulated','booking',id);}
    }else if(action==='cancel'){
      assert(user.role!=='owner',403,'Only customers or administrators may cancel.');assert(b.stage==='reserved'&&b.status==='confirmed',409,'Reservation cannot be cancelled.');assert(b.start_date>today(),409,'Cancellation is allowed only before pickup day.');
      if(f.paid){post(db,id,'rental_refund',b.total_paise);post(db,id,'deposit_refund',b.deposit_paise);}
      db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);db.prepare("UPDATE rental_state SET stage='cancelled' WHERE booking_id=?").run(id);audit(db,user,'reservation.cancelled','booking',id);
    }else if(action==='pickup'){
      assert(['admin','owner'].includes(user.role),403,'Only fleet staff may check out a car.');assert(b.stage==='reserved'&&b.status==='confirmed'&&f.paid,409,'A paid reservation is required.');assert(today()>=b.start_date&&today()<b.end_date,409,'Pickup must be within the reservation window.');
      const km=input.mileage_km;assert(Number.isSafeInteger(km)&&km>=vehicle(db,b.vehicle_id).mileage_km&&km<=10000000,400,'Invalid pickup odometer.');
      // An overdue rental still in the customer's possession must block handover.
      assert(!db.prepare("SELECT 1 FROM bookings x JOIN rental_state r ON x.id=r.booking_id WHERE x.vehicle_id=? AND r.stage='picked_up' AND x.id<>?").get(b.vehicle_id,id),409,'Vehicle has not been returned from its previous trip.');
      db.prepare("UPDATE rental_state SET stage='picked_up',pickup_km=?,picked_up_at=CURRENT_TIMESTAMP WHERE booking_id=?").run(km,id);audit(db,user,'rental.picked_up','booking',id);
    }else if(action==='return'){
      assert(['admin','owner'].includes(user.role),403,'Only fleet staff may check in a car.');assert(b.stage==='picked_up',409,'Rental must be picked up first.');const km=input.mileage_km;
      assert(Number.isSafeInteger(km)&&km>=b.pickup_km&&km<=10000000,400,'Return odometer must not be below pickup odometer.');
      const note=typeof input.damage_note==='string'?input.damage_note.trim():'';assert(note.length<=500,400,'Damage note too long.');
      db.prepare("UPDATE rental_state SET stage='returned',return_km=?,damage_note=?,returned_at=CURRENT_TIMESTAMP WHERE booking_id=?").run(km,note,id);db.prepare('UPDATE vehicle_profiles SET mileage_km=MAX(mileage_km,?) WHERE vehicle_id=?').run(km,b.vehicle_id);
      post(db,id,'deposit_refund',b.deposit_paise);post(db,id,'owner_credit',Math.round(b.total_paise*.85));audit(db,user,'rental.returned','booking',id,note?'Damage noted for manual review':'No damage recorded');
    }else throw new Error('Unknown booking action');
    const updated=booking(db,id);return {ok:true,booking:{...updated,...finance(db,updated)}};
  });
}
export function ownerRequest(db,user,input){assert(user.role==='customer',403,'Only customers may apply.');const business=str(input.business,'Business name',100);return tx(db,()=>{const r=db.prepare('SELECT * FROM owner_requests WHERE user_id=?').get(user.id);assert(!r||r.status==='rejected',409,'An application already exists.');db.prepare("INSERT INTO owner_requests(user_id,business) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET business=excluded.business,status='pending',created_at=CURRENT_TIMESTAMP").run(user.id,business);const id=db.prepare('SELECT id FROM owner_requests WHERE user_id=?').get(user.id).id;audit(db,user,'owner.applied','owner_request',id);return {id,status:'pending'};});}
export function reviewOwner(db,user,id,decision){assert(['approved','rejected'].includes(decision),400,'Invalid decision.');return tx(db,()=>{const r=db.prepare('SELECT * FROM owner_requests WHERE id=?').get(id);assert(r,404,'Application not found.');assert(r.status==='pending',409,'Application already reviewed.');if(decision==='approved')assert(!db.prepare("SELECT 1 FROM bookings b JOIN rental_state s ON s.booking_id=b.id WHERE b.customer_id=? AND s.stage IN ('reserved','picked_up')").get(r.user_id),409,'Complete or cancel active customer rentals before switching to the owner role.');db.prepare('UPDATE owner_requests SET status=? WHERE id=?').run(decision,id);if(decision==='approved')db.prepare("UPDATE users SET role='owner' WHERE id=? AND role='customer'").run(r.user_id);audit(db,user,`owner.${decision}`,'owner_request',id);return {ok:true};});}
export function reviewVehicle(db,user,id,decision){assert(['approved','rejected'].includes(decision),400,'Invalid decision.');return tx(db,()=>{const v=vehicle(db,id);assert(v,404,'Vehicle not found.');assert(v.approval==='pending',409,'Listing already reviewed.');db.prepare('UPDATE vehicle_profiles SET approval=? WHERE vehicle_id=?').run(decision,id);db.prepare('UPDATE vehicles SET active=? WHERE id=?').run(decision==='approved'?1:0,id);audit(db,user,`vehicle.${decision}`,'vehicle',id);return {ok:true};});}
export function recommendations(db,rows,params){
  const seats=Number(params.get('seats')||0),budget=Number(params.get('budget')||0),distance=Number(params.get('distance')||0),prefer=params.get('prefer')||'';
  assert(Number.isFinite(budget)&&budget>=0&&budget<=1000000&&Number.isInteger(seats)&&seats>=0&&seats<=9&&Number.isFinite(distance)&&distance>=0&&distance<=10000,400,'Invalid preference values.');
  return rows.filter(v=>v.seats>=seats&&(!budget||(v.quote?.daily_paise??v.daily_paise)<=budget*100)).map(v=>{const rate=v.quote?.daily_paise??v.daily_paise,ev=v.powertrain==='Electric',fit=prefer==='eco'?(ev?30:v.powertrain==='Hybrid'?20:0):prefer==='comfort'?(v.category==='SUV'||v.category==='MPV'?20:0):prefer==='economy'?Math.max(0,25-rate/15000):0;const affordability=budget?Math.max(0,20*(1-rate/(budget*100))):Math.max(0,20-rate/30000);const score=Math.round(50+fit+affordability+(seats&&v.seats===seats?5:0));const factor={Electric:0,Hybrid:.12,Petrol:.17,Diesel:.16}[v.powertrain]??.17;return {...v,score,reasons:[`Fits ${v.seats} passengers`,ev?'Zero tailpipe emissions':`${v.powertrain} powertrain`,prefer==='eco'&&ev?'Matches eco preference':prefer==='comfort'&&fit?'Matches comfort preference':`Within ${budget?'your budget':'available price range'}`],estimated_tailpipe_kg:Math.round(distance*factor*10)/10};}).sort((a,b)=>b.score-a.score||a.daily_paise-b.daily_paise);
}
export function fleetMetrics(db,user){
  const rows=user.role==='admin'?db.prepare('SELECT id FROM vehicles').all():db.prepare('SELECT id FROM vehicles WHERE owner_id=?').all(user.id);const start=today(),end=addDays(start,30);
  return rows.map(({id})=>{const v=vehicle(db,id),bookings=db.prepare("SELECT * FROM bookings WHERE vehicle_id=? AND status='confirmed'").all(id);const days=bookings.reduce((n,b)=>n+Math.max(0,(Date.parse(b.end_date<end?b.end_date:end)-Date.parse(b.start_date>start?b.start_date:start))/86400000),0);const sum=db.prepare("SELECT COALESCE(SUM(CASE WHEN l.kind='rental_charge' THEN l.amount_paise WHEN l.kind='rental_refund' THEN -l.amount_paise ELSE 0 END),0) AS collected_paise,COALESCE(SUM(CASE WHEN l.kind='owner_credit' THEN l.amount_paise ELSE 0 END),0) AS owner_credit_paise FROM payment_ledger l JOIN bookings b ON b.id=l.booking_id WHERE b.vehicle_id=?").get(id);return {...v,reservations:bookings.length,booked_value_paise:bookings.reduce((n,b)=>n+b.total_paise,0),utilization_percent:Math.min(100,Math.round(days/30*100)),...sum,service_due:v.mileage_km>=v.service_at_km,km_until_service:Math.max(0,v.service_at_km-v.mileage_km),last_telemetry:db.prepare('SELECT * FROM telemetry WHERE vehicle_id=? ORDER BY id DESC LIMIT 1').get(id)||null};});
}
export function geofence(db,user,id,input){const v=scopedVehicle(db,user,id),lat=input.latitude,lon=input.longitude;assert(Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180,400,'Invalid coordinates.');const home={Noida:[28.5355,77.3910],Delhi:[28.6139,77.2090],Gurugram:[28.4595,77.0266]}[v.city];assert(home||v.home_lat!==null,400,'No geofence center configured for this city.');const [a,b]=v.home_lat===null?home:[v.home_lat,v.home_lon];const rad=x=>x*Math.PI/180;const h=Math.sin(rad(lat-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(lat))*Math.sin(rad(lon-b)/2)**2;const dist=6371*2*Math.asin(Math.sqrt(Math.min(1,h)));return tx(db,()=>{const r=db.prepare('INSERT INTO telemetry(vehicle_id,latitude,longitude,distance_km,outside) VALUES(?,?,?,?,?)').run(id,lat,lon,dist,dist>v.radius_km?1:0);audit(db,user,'telemetry.simulated','vehicle',id);return {id:Number(r.lastInsertRowid),simulated:true,distance_km:Math.round(dist*100)/100,radius_km:v.radius_km,outside:dist>v.radius_km};});}
