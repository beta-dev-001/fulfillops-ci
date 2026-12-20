import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openDatabase } from '../../../packages/storage/src/database.ts';
import { seedCatalog } from '../../../packages/storage/src/seed.ts';
import { buildServer } from '../src/server.ts';
async function setup(t: any) {
  const db=openDatabase(':memory:');seedCatalog(db);
  const server=buildServer(db);server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{await new Promise<void>(r=>server.close(()=>r()));db.close();});
  const url='http://127.0.0.1:'+(server.address() as any).port;
  async function call(path: string,method='GET',body?: unknown,token='northstar-demo',key?: string) {
    const headers: Record<string,string>={authorization:'Bearer '+token};
    if(body!==undefined) headers['content-type']='application/json';
    if(key) headers['idempotency-key']=key;
    const res=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    return {status:res.status,data:await res.json()};
  }
  return {call,url};
}
const input={externalRef:'API-1',customer:'Example buyer',warehouseId:'NS-EAST',lines:[{sku:'BX-120',quantity:2}]};
test('health endpoint has no auth requirement',async t=>{
  const {call}=await setup(t);assert.deepEqual(await call('/api/health','GET',undefined,'none'),{status:200,data:{status:'ok',database:true}});
});
test('rejects invalid token',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/orders','GET',undefined,'none')).status,401);
});
test('lists tenant catalog',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/products')).data.length,12);
  assert.equal((await call('/api/warehouses','GET',undefined,'harbor-demo')).data[0].id,'HB-MAIN');
});
test('create, allocate, dispatch and deliver via API',async t=>{
  const {call}=await setup(t);
  const created=await call('/api/orders','POST',input);assert.equal(created.status,201);
  const id=created.data.id;assert.equal((await call('/api/orders/'+id+'/allocate','POST')).data.status,'ALLOCATED');
  const s=await call('/api/shipments','POST',{orderId:id,carrier:'Local Parcel'});
  assert.equal(s.status,201);
  const path='/api/shipments/'+s.data.id+'/advance';
  assert.equal((await call(path,'POST',{status:'PACKED'})).status,200);
  assert.equal((await call(path,'POST',{status:'DISPATCHED',trackingRef:'TRACK-1'})).status,200);
  assert.equal((await call(path,'POST',{status:'DELIVERED'})).data.status,'DELIVERED');
  assert.equal((await call('/api/orders/'+id)).data.status,'SHIPPED');
});
test('order endpoint enforces tenant boundaries',async t=>{
  const {call}=await setup(t);const o=await call('/api/orders','POST',input);
  assert.equal((await call('/api/orders/'+o.data.id,'GET',undefined,'harbor-demo')).status,404);
});
test('idempotency key replay returns same order',async t=>{
  const {call}=await setup(t);
  const first=await call('/api/orders','POST',input,'northstar-demo','create-01');
  const second=await call('/api/orders','POST',input,'northstar-demo','create-01');
  assert.deepEqual(first.data,second.data);
});
test('rejects viewer writes',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/orders','POST',input,'northstar-viewer')).status,403);
});
test('validates malformed input and pagination',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/orders','POST',{...input,lines:[]})).status,400);
  assert.equal((await call('/api/orders?limit=300')).status,400);
  assert.equal((await call('/api/orders?status=UNKNOWN')).status,400);
});
test('returns safe not-found error',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/nope')).data.error.code,'NOT_FOUND');
});
test('rejects malformed JSON and incorrect media type',async t=>{
  const {url}=await setup(t);
  const headers={authorization:'Bearer northstar-demo','content-type':'application/json'};
  assert.equal((await fetch(url+'/api/orders',{method:'POST',headers,body:'{'})).status,400);
  assert.equal((await fetch(url+'/api/orders',{method:'POST',headers:{...headers,'content-type':'text/plain'},body:'x'})).status,415);
});
test('shipment creation rejects a second shipment for one order',async t=>{
  const {call}=await setup(t);const o=await call('/api/orders','POST',input);
  await call('/api/orders/'+o.data.id+'/allocate','POST');
  await call('/api/shipments','POST',{orderId:o.data.id,carrier:'Parcel'});
  assert.equal((await call('/api/shipments','POST',{orderId:o.data.id,carrier:'Parcel'})).status,409);
});
test('inventory adjustment applies once for duplicate request key',async t=>{
  const {call}=await setup(t);
  const body={warehouseId:'NS-EAST',sku:'BX-120',delta:5,reason:'Inbound receipt'};
  const a=await call('/api/inventory/adjust','POST',body,'northstar-demo','receipt');
  const b=await call('/api/inventory/adjust','POST',body,'northstar-demo','receipt');
  assert.deepEqual(a.data,b.data);assert.equal(a.data.on_hand,35);
});
test('order filtering and pagination respect tenant dataset',async t=>{
  const {call}=await setup(t);
  const first=await call('/api/orders','POST',input);
  await call('/api/orders','POST',{...input,externalRef:'API-2'});
  await call('/api/orders/'+first.data.id+'/allocate','POST');
  assert.equal((await call('/api/orders?status=ALLOCATED')).data.length,1);
  assert.equal((await call('/api/orders?limit=1')).data.length,1);
  assert.equal((await call('/api/orders?offset=2')).data.length,0);
});
test('demo viewer can read tenant orders without write permissions',async t=>{
  const {call}=await setup(t);await call('/api/orders','POST',input);
  assert.equal((await call('/api/orders','GET',undefined,'northstar-viewer')).data.length,1);
});
test('audit and job endpoints are tenant-scoped',async t=>{
  const {call}=await setup(t);await call('/api/orders','POST',input);
  assert.equal((await call('/api/audit')).data.length,1);
  assert.equal((await call('/api/jobs','GET',undefined,'harbor-demo')).data.length,0);
});
test('rejects invalid idempotency key',async t=>{
  const {call}=await setup(t);assert.equal((await call('/api/orders','POST',input,'northstar-demo','invalid key')).status,400);
});
test('static dashboard uses same-origin content security policy',async t=>{
  const {url}=await setup(t);const r=await fetch(url+'/');
  assert.equal(r.status,200);assert.ok(r.headers.get('content-security-policy')?.includes("default-src 'self'"));
  assert.ok((await r.text()).includes('Warehouse operations'));
});
test('receiving API creates and partially receives purchase order',async t=>{
  const {call}=await setup(t);
  const po=await call('/api/receiving','POST',{externalRef:'PO-API',supplier:'Demo supplier',warehouseId:'NS-EAST',lines:[{sku:'BX-120',quantity:8}]});
  assert.equal(po.status,201);
  const receipt=await call('/api/receiving/'+po.data.id+'/receive','POST',{deliveryRef:'DEL-API',lines:[{sku:'BX-120',quantity:3}]});
  assert.equal(receipt.status,200);assert.equal(receipt.data.status,'PARTIAL');
  assert.equal((await call('/api/receiving','GET',undefined,'harbor-demo')).data.length,0);
});
test('reject zero page size', async t => {
  const {call} = await setup(t);
  assert.equal((await call('/api/orders?limit=0')).status, 400);
})
