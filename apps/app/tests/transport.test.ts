import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { createTransport } from '../server/transport';
const requireApi = createRequire(new URL('../../api/package.json', import.meta.url));
const express: typeof import('express') = requireApi('express');
const cookieParser = requireApi('cookie-parser');
function setup() {
  const app = express();
  app.use(express.json({verify(req, _res, body) { (req as any).rawBody = body; }}));
  app.use(cookieParser());
  app.post('/api/v1/echo', (req, res) => res.json({query:req.query,body:req.body,cookie:req.cookies.token,raw:(req as any).rawBody.toString()}));
  app.post('/api/v1/auth/login', (_req, res) => { res.cookie('token','fixture',{httpOnly:true,secure:true,sameSite:'lax'}); res.cookie('second','two'); res.json({success:true}); });
  app.get('/api/v1/health', (_req, res) => res.json({status:'ok'}));
  app.delete('/api/v1/item', (_req,res)=>res.status(204).end());
  return createTransport(app);
}
test('same-origin JSON, cookie, repeated query, and raw webhook bytes survive transport',async()=>{
 const handle=setup();const body='{"label":"é"}';
 const res=await handle(new Request('https://watchtube.example/api/v1/echo?tag=one&tag=two',{method:'POST',headers:{origin:'https://watchtube.example','content-type':'application/json',cookie:'token=fixture'},body}));
 assert.equal(res.status,200);const data=await res.json();assert.deepEqual(data.query.tag,['one','two']);assert.equal(data.raw,body);assert.equal(data.cookie,'fixture');assert.equal(data.body.label,'é');
});
test('multiple HttpOnly/session cookies are retained with security attributes',async()=>{
 const res=await setup()(new Request('https://watchtube.example/api/v1/auth/login',{method:'POST',headers:{origin:'https://watchtube.example'}}));
 const cookies=res.headers.getSetCookie();assert.equal(cookies.length,2);assert.match(cookies[0],/HttpOnly/);assert.match(cookies[0],/Secure/);assert.match(cookies[0],/SameSite=Lax/);
});
test('cookie-authenticated mutations reject missing or cross-site origins',async()=>{
 for(const origin of [undefined,'https://attacker.example']) {
 const headers:Record<string,string>={cookie:'token=fixture'};if(origin)headers.origin=origin;
 const res=await setup()(new Request('https://watchtube.example/api/v1/echo',{method:'POST',headers}));assert.equal(res.status,403);
 }
});
test('unauthenticated cross-origin login is rejected before domain handlers',async()=>{
 const res=await setup()(new Request('https://watchtube.example/api/v1/auth/login',{method:'POST',headers:{origin:'https://attacker.example'}}));assert.equal(res.status,403);
});
test('large request rejected before buffering arbitrary media',async()=>{
 const res=await setup()(new Request('https://watchtube.example/api/v1/echo',{method:'POST',body:'x'.repeat(102401)}));assert.equal(res.status,413);
});
test('HEAD/204 responses carry no body and health needs no worker',async()=>{
 const handle=setup(); const res=await handle(new Request('https://watchtube.example/api/v1/health',{method:'HEAD'}));assert.equal(res.status,200);assert.equal(await res.text(),'');
 const deleted=await handle(new Request('https://watchtube.example/api/v1/item',{method:'DELETE'}));assert.equal(deleted.status,204);
});


test('configured public origin permits same-origin writes behind an internal Next URL without trusting forwarded headers', async () => {
  const previous = process.env.WATCHTUBE_PUBLIC_ORIGIN;
  process.env.WATCHTUBE_PUBLIC_ORIGIN = 'https://watchtube.example';
  try {
    const app = express(); app.use(express.json()); app.post('/api/write', (_req, res) => res.json({ accepted: true }));
    const handle = createTransport(app);
    const good = await handle(new Request('http://localhost:3100/api/write', { method: 'POST', headers: { origin: 'https://watchtube.example', cookie: 'session=fixture', 'content-type': 'application/json' }, body: '{}' }));
    assert.equal(good.status, 200);
    const attack = await handle(new Request('http://localhost:3100/api/write', { method: 'POST', headers: { origin: 'https://attacker.example', 'x-forwarded-host': 'attacker.example', cookie: 'session=fixture' } }));
    assert.equal(attack.status, 403);
    process.env.WATCHTUBE_PUBLIC_ORIGIN = 'https://watchtube.example/invalid-path';
    assert.equal((await handle(new Request('http://localhost:3100/api/write', { method: 'POST' }))).status, 503);
  } finally { if (previous === undefined) delete process.env.WATCHTUBE_PUBLIC_ORIGIN; else process.env.WATCHTUBE_PUBLIC_ORIGIN = previous; }
});
