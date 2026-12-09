export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const assert = (ok, status, message) => { if (!ok) throw new AppError(status,message); };
export function dateRange(start,end,{future=true}={}) {
  function valid(v) { return typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v; }
  assert(valid(start)&&valid(end)&&start<end,400,'Enter valid pickup and return dates; return must be after pickup.');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  assert(!future||start>=today,400,'Pickup cannot be in the past.');
  const days=(Date.parse(end)-Date.parse(start))/86400000;
  assert(days<=90,400,'Maximum rental or maintenance window is 90 days.');
  return days;
}
export function positiveId(value) { const n=Number(value); assert(Number.isSafeInteger(n)&&n>0,400,'Invalid ID.'); return n; }
export function str(value,label,max=100) { assert(typeof value==='string'&&value.trim().length>0&&value.trim().length<=max,400,`${label} is required (max ${max} characters).`); return value.trim(); }
export function availability(db,id,start,end) {
  return !db.prepare("SELECT 1 FROM bookings WHERE vehicle_id=? AND status='confirmed' AND start_date<? AND end_date>? UNION ALL SELECT 1 FROM maintenance WHERE vehicle_id=? AND start_date<? AND end_date>? LIMIT 1").get(id,end,start,id,end,start);
}
export function tx(db,fn) { db.exec('BEGIN IMMEDIATE'); try { const result=fn(); db.exec('COMMIT'); return result; } catch(e){db.exec('ROLLBACK');throw e;} }
export function book(db,customer,id,start,end) {
  const days=dateRange(start,end);
  return tx(db,()=>{
    const car=db.prepare('SELECT * FROM vehicles WHERE id=? AND active=1').get(id);
    assert(car,404,'Vehicle unavailable.');
    assert(availability(db,id,start,end),409,'Vehicle is already booked or in maintenance for these dates.');
    const total=days*car.daily_paise;
    const result=db.prepare('INSERT INTO bookings(customer_id,vehicle_id,start_date,end_date,daily_paise,total_paise) VALUES(?,?,?,?,?,?)').run(customer,id,start,end,car.daily_paise,total);
    return {id:Number(result.lastInsertRowid),days,total_paise:total,status:'confirmed'};
  });
}
