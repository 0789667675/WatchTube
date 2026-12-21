import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTransport } from '../server/transport';
// Uses only the locally compiled composition root; no external config is loaded.
Object.assign(process.env, { NODE_ENV: 'test' });process.env.WATCHTUBE_LOCAL_ONLY='1';
process.env.JWT_SECRET='watchtube-test-only-secret-not-for-runtime';
process.env.DATABASE_URL='postgresql://127.0.0.1:1/watchtube_unavailable_test?schema=public';
process.env.DATABASE_URL_UNPOOLED=process.env.DATABASE_URL;
process.env.WATCHTUBE_DATABASE_URL=process.env.DATABASE_URL;
process.env.WATCHTUBE_DIRECT_URL=process.env.DATABASE_URL;
test('all protected domains still reject anonymous requests through Next transport',async()=>{
 const {app,closeApplication}=await import('@watchtube/api/application');
 const handle=createTransport(app);
 try {
  for(const path of ['/api/v1/auth/me','/api/v1/studio/analytics','/api/v1/notifications','/api/v1/admin/users','/api/v1/wallet/balance']) {
   const res=await handle(new Request(`http://localhost${path}`));
   assert.ok([401,403].includes(res.status),`${path} unexpected ${res.status}`);
  }
  const ai=await handle(new Request('http://localhost/api/v1/ai/creator-assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Local test',consentToExternalProcessing:true})}));assert.equal(ai.status,401);
  const health=await handle(new Request('http://localhost/api/v1/health'));assert.equal(health.status,200);
  const ready=await handle(new Request('http://localhost/api/v1/ready'));assert.equal(ready.status,503);
 } finally {await closeApplication();}
});
