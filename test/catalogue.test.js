import test from 'node:test';
import assert from 'node:assert/strict';
import {sortVehicles,toggleSelection,comparisonRows,money} from '../public/catalogue.js';
const vehicle=(id,rate,seats)=>({id,name:`Car ${id}`,city:'Noida',powertrain:'Electric',category:'SUV',seats,quote:{daily_paise:rate,total_paise:rate*2,deposit_paise:50000,days:2,pricing_reason:'Base rate'}});
test('marketplace sorts without mutating ranked results',()=>{
  const cars=[vehicle(1,200000,5),vehicle(2,100000,7)];
  assert.deepEqual(sortVehicles(cars,'price').map(v=>v.id),[2,1]);
  assert.deepEqual(sortVehicles(cars,'seats').map(v=>v.id),[2,1]);
  assert.deepEqual(sortVehicles(cars,'default'),cars);
  assert.deepEqual(cars.map(v=>v.id),[1,2]);
});
test('comparison selection is capped at three and supports removal',()=>{
  const original=new Set([1,2,3]);
  assert.equal(toggleSelection(original,4),null);
  const next=toggleSelection(original,2);
  assert.deepEqual([...next],[1,3]);
  assert.deepEqual([...original],[1,2,3]);
  assert.deepEqual([...toggleSelection(next,4)],[1,3,4]);
});
test('comparison checkout includes refundable deposit',()=>{
  const car=vehicle(1,125000,5);
  const rows=Object.fromEntries(comparisonRows().map(([label,read])=>[label,read(car)]));
  assert.equal(rows['Due at simulated checkout'],money(300000));
  assert.equal(rows['Rental total'],money(250000));
});
