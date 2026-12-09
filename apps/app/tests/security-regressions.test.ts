import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoginThrottle } from '../../api/src/services/authSecurity.service';
test('checking retry status does not erase accumulating failed logins',()=>{
 let now=0;const throttle=new LoginThrottle({now:()=>now,maxFailures:3,windowMs:1000});
 for(let i=0;i<2;i++){assert.equal(throttle.getRetryAfterSeconds('address','person@example.test'),0);throttle.recordFailure('address','person@example.test');}
 assert.equal(throttle.getRetryAfterSeconds('address','person@example.test'),0);
 assert.equal(throttle.recordFailure('address','person@example.test'),1);
 assert.equal(throttle.getRetryAfterSeconds('address','person@example.test'),1);
 now=1001;assert.equal(throttle.getRetryAfterSeconds('address','person@example.test'),0);
});
