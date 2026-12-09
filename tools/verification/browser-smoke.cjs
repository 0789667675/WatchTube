// Explicit local fixture journeys. Never run this against a public hostname.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const localRequire = createRequire(path.resolve(process.env.WATCHTUBE_BROWSER_TOOLS || 'apps/web/package.json'));
const {chromium} = localRequire('playwright-core');
let AxeBuilder; try { AxeBuilder = localRequire('@axe-core/playwright').default; } catch { /* optional explicit accessibility tooling */ }
const origin = process.env.WATCHTUBE_BROWSER_ORIGIN || 'http://127.0.0.1:3100';
if (!['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) throw new Error('Loopback fixture only');
const result={started:new Date().toISOString(),scope:'local disposable database; worker stopped; no R2/AI/SMTP provider',journeys:[],accessibility:[],screenshots:[],browserErrors:[],apiResponses:[],externalRequestsBlocked:0};
const artifactDir=path.resolve('reports/evidence');
const password='Local-test-only!48-Strong';
const email=`local-browser-${Date.now()}@example.test`;
function passed(name){result.journeys.push({name,status:'passed'});console.log('PASS '+name)}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||u.protocol==='data:')return route.continue();result.externalRequestsBlocked++;return route.abort();});
  const page=await context.newPage(); page.on('pageerror',error=>result.browserErrors.push(error.message)); page.on('response',response=>{const u=new URL(response.url());if(u.pathname.startsWith('/api/'))result.apiResponses.push({path:u.pathname,status:response.status()});});
  async function visit(route){await page.goto(origin+route,{waitUntil:'networkidle'});assert.ok(!await page.getByText('Application error:').count());}
  async function a11y(name){if(!AxeBuilder)return;const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();result.accessibility.push({name,violations:audit.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,targets:v.nodes.map(n=>n.target)}))});}
  assert.equal((await context.request.get(origin+'/health')).status(),200);passed('Web health without worker');
  await visit('/');await a11y('home-desktop');passed('Public home and empty state');
  await page.screenshot({path:path.join(artifactDir,'home-desktop.png'),fullPage:true});result.screenshots.push('home-desktop.png');
  await visit('/auth/register');await a11y('register');
  await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign Up',exact:true}).click();
  await Promise.race([page.waitForURL('**/auth/login'),page.locator('p[role=alert]').waitFor().then(async()=>{throw new Error('Registration error: '+await page.locator('p[role=alert]').innerText())})]);passed('Register through Next transport');
  await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign In',exact:true}).click();await page.waitForURL('**/studio');
  await page.getByRole('heading',{name:'Create your first channel'}).waitFor();passed('Cookie login and protected Studio while worker stopped');
  await page.getByRole('link',{name:'Go to channel content'}).click();await page.getByRole('dialog').waitFor();
  await page.getByLabel('Channel name',{exact:true}).fill('LOCAL TEST CHANNEL — NOT PRODUCTION');await page.getByLabel('Handle',{exact:true}).fill('local_test_'+Date.now());
  await page.getByRole('button',{name:'Create Channel',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});passed('Create one owned channel in Studio');
  const second=await page.evaluate(async()=>{const r=await fetch('/api/v1/channels',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'LOCAL SECOND CHANNEL FIXTURE',handle:'@local_second_fixture'})});return r.status;});assert.equal(second,409);passed('Second channel rejected server-side');
  await a11y('studio-content');
  for(const route of ['/studio','/studio/comments','/studio/settings','/studio/monetization','/profile','/search?q=local-fixture']) {await visit(route);passed('Native route '+route);}
  await visit('/studio/assistant');await page.getByLabel('Title',{exact:true}).fill('Local fixture title');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Suggest improvements'}).click();await page.getByText('AI assistance is not available. Your content has not changed.').waitFor();passed('AI disabled fallback without provider calls');await a11y('assistant');
  const csrf=await context.request.post(origin+'/api/v1/channels',{headers:{Origin:'https://foreign.example'},data:{name:'LOCAL CSRF FIXTURE',handle:'@local_csrf'}});assert.equal(csrf.status(),403);passed('Cross-origin cookie mutation denied');
  const staff=await context.request.get(origin+'/api/v1/admin/users');assert.equal(staff.status(),403);passed('Ordinary account denied staff API');
  await page.setViewportSize({width:390,height:844});await visit('/studio/content');await a11y('studio-mobile');await page.screenshot({path:path.join(artifactDir,'studio-mobile.png'),fullPage:true});result.screenshots.push('studio-mobile.png');result.mobileOverflow=await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(el=>el.getBoundingClientRect().right>innerWidth && getComputedStyle(el).position!=='absolute').slice(0,12).map(el=>({tag:el.tagName,className:el.className,right:el.getBoundingClientRect().right})));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);passed('Mobile Studio fits viewport');
  await visit('/');await a11y('home-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);passed('Mobile home fits viewport');
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'}).catch(()=>{});await context.setOffline(false);await visit('/studio');passed('Session survives reconnect and page reload');
  const logout=await page.evaluate(async()=>{const r=await fetch('/api/v1/auth/logout',{method:'POST'});return r.status;});assert.ok([200,204].includes(logout));await visit('/studio');await page.waitForURL('**/auth/login');passed('Logout clears access to Studio');
  assert.deepEqual(result.browserErrors,[],'Unexpected browser runtime/hydration error');
  assert.ok(AxeBuilder,'Accessibility tooling must be installed for release verification');
  assert.ok(result.accessibility.every(audit=>audit.violations.length===0),'Accessibility audit violations');
 } finally {await browser.close();result.finished=new Date().toISOString();fs.writeFileSync(path.join(artifactDir,'browser-smoke.json'),JSON.stringify(result,null,2)+'\n');}
})().catch(error=>{console.error(error);process.exitCode=1});
