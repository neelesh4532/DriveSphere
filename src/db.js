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
  return db;
}
