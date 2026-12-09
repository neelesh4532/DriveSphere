import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(password, salt, 64));
}
export function openDb(path = 'drivesphere.db', demo = false) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('customer','owner','admin')));
  CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS vehicles(id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, category TEXT NOT NULL, city TEXT NOT NULL, powertrain TEXT NOT NULL, seats INTEGER NOT NULL CHECK(seats>0), daily_paise INTEGER NOT NULL CHECK(daily_paise>0), active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES users(id), vehicle_id INTEGER NOT NULL REFERENCES vehicles(id), start_date TEXT NOT NULL, end_date TEXT NOT NULL, daily_paise INTEGER NOT NULL, total_paise INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','cancelled')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(start_date<end_date));
  CREATE INDEX IF NOT EXISTS bookings_availability ON bookings(vehicle_id,status,start_date,end_date);
  CREATE TABLE IF NOT EXISTS maintenance(id INTEGER PRIMARY KEY, vehicle_id INTEGER NOT NULL REFERENCES vehicles(id), start_date TEXT NOT NULL, end_date TEXT NOT NULL, reason TEXT NOT NULL, CHECK(start_date<end_date));
  CREATE INDEX IF NOT EXISTS maintenance_availability ON maintenance(vehicle_id,start_date,end_date);
  `);
  if (demo && !db.prepare('SELECT id FROM users LIMIT 1').get()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const add = db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)');
      const owner = add.run('Demo Fleet','owner@example.test',hashPassword('DemoPass123!'),'owner').lastInsertRowid;
      add.run('Demo Driver','customer@example.test',hashPassword('DemoPass123!'),'customer');
      add.run('Demo Administrator','admin@example.test',hashPassword('DemoPass123!'),'admin');
      const car = db.prepare('INSERT INTO vehicles(owner_id,name,category,city,powertrain,seats,daily_paise) VALUES(?,?,?,?,?,?,?)');
      for (const v of [['Tata Nexon EV','SUV','Noida','Electric',5,249900],['Maruti Swift','Hatchback','Noida','Petrol',5,129900],['Hyundai Creta','SUV','Delhi','Petrol',5,279900],['Toyota Innova Hycross','MPV','Delhi','Hybrid',7,429900],['Mahindra XUV 3XO','SUV','Gurugram','Petrol',5,239900],['Tata Punch EV','SUV','Gurugram','Electric',5,199900]]) car.run(owner,...v);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  // Additive schema migration: preserves existing v0.1 users, vehicles and bookings.
  db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS owner_requests(id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),business TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS vehicle_profiles(vehicle_id INTEGER PRIMARY KEY REFERENCES vehicles(id),approval TEXT NOT NULL DEFAULT 'approved' CHECK(approval IN ('pending','approved','rejected')),mileage_km INTEGER NOT NULL DEFAULT 0 CHECK(mileage_km>=0),service_at_km INTEGER NOT NULL DEFAULT 10000,home_lat REAL,home_lon REAL,radius_km REAL NOT NULL DEFAULT 20);
    CREATE TABLE IF NOT EXISTS rental_state(booking_id INTEGER PRIMARY KEY REFERENCES bookings(id),stage TEXT NOT NULL DEFAULT 'reserved' CHECK(stage IN ('reserved','picked_up','returned','cancelled')),deposit_paise INTEGER NOT NULL CHECK(deposit_paise>=0),pickup_km INTEGER,return_km INTEGER,damage_note TEXT NOT NULL DEFAULT '',picked_up_at TEXT,returned_at TEXT);
    CREATE TABLE IF NOT EXISTS payment_ledger(id INTEGER PRIMARY KEY,booking_id INTEGER NOT NULL REFERENCES bookings(id),kind TEXT NOT NULL CHECK(kind IN ('rental_charge','deposit_charge','rental_refund','deposit_refund','owner_credit')),amount_paise INTEGER NOT NULL CHECK(amount_paise>=0),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(booking_id,kind));
    CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY,actor_id INTEGER REFERENCES users(id),action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id INTEGER NOT NULL,detail TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS telemetry(id INTEGER PRIMARY KEY,vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),latitude REAL NOT NULL,longitude REAL NOT NULL,distance_km REAL NOT NULL,outside INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity_type,entity_id,id);
    CREATE INDEX IF NOT EXISTS telemetry_vehicle ON telemetry(vehicle_id,id);
    INSERT OR IGNORE INTO vehicle_profiles(vehicle_id) SELECT id FROM vehicles;
    INSERT OR IGNORE INTO rental_state(booking_id,stage,deposit_paise) SELECT id,CASE WHEN status='cancelled' THEN 'cancelled' ELSE 'reserved' END,CAST(ROUND(total_paise*0.2) AS INTEGER) FROM bookings;
    PRAGMA user_version=2;
    COMMIT;`);
  return db;
}
