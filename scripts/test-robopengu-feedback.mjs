import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeedbackSubmitter} from '../src/lib/ai/feedbackSubmission.ts';
const payload={messageId:'m1',userPrompt:'sentetik soru',assistantResponse:'sentetik yanıt',rating:'negative'};
const ok=()=>Response.json({ok:true});
const publish=()=>{};
test('acceptance only after an explicit server ack',async()=>{
 let finish,calls=0;const states=[];
 const submit=createFeedbackSubmitter(async()=>{calls++;return new Promise(resolve=>finish=resolve);});
 const first=submit('m1:vote',payload,s=>states.push(s.status));
 assert.deepEqual(states,['pending']);
 assert.equal(await submit('m1:vote',payload,publish),false);assert.equal(calls,1);
 finish(ok());assert.equal(await first,true);assert.deepEqual(states,['pending','accepted']);
 assert.equal(await submit('m1:vote',payload,publish),false);assert.equal(calls,1);
});
test('HTTP failure never acknowledges and permits manual retry',async()=>{
 for(const status of [400,403,429,500,503]){
  let calls=0;const seen=[];const submit=createFeedbackSubmitter(async()=>++calls===1?Response.json({ok:true},{status}):ok());
  assert.equal(await submit('vote',payload,s=>seen.push(s.status)),false);assert.deepEqual(seen,['pending','failed']);
  assert.equal(await submit('vote',payload,s=>seen.push(s.status)),true);assert.equal(calls,2);
 }
});
test('HTTP success without exact ok=true is not accepted',async()=>{
 for(const response of [Response.json({ok:false}),Response.json({ok:'true'}),Response.json([true]),Response.json(null),new Response('<html>error</html>'),new Response(null,{status:204})]){
  const statuses=[];const submit=createFeedbackSubmitter(async()=>response);
  assert.equal(await submit('vote',payload,s=>statuses.push(s.status)),false);assert.deepEqual(statuses,['pending','failed']);
 }
});
test('a network failure is truthful and never automatically replays',async()=>{
 let calls=0;const statuses=[];const submit=createFeedbackSubmitter(async()=>{calls++;throw new Error('offline');});
 assert.equal(await submit('vote',payload,s=>statuses.push(s.status)),false);assert.equal(calls,1);assert.deepEqual(statuses,['pending','failed']);
});
test('stalled fetch aborts, unlocks and ignores a late successful result',async()=>{
 let signals=[],calls=0,late;const states=[];const submit=createFeedbackSubmitter(async(_url,opts)=>{signals.push(opts.signal);calls++;return calls===1?new Promise(resolve=>late=resolve):ok();},10);
 assert.equal(await submit('vote',payload,s=>states.push(s.status)),false);assert.equal(signals[0].aborted,true);
 late(ok());await Promise.resolve();assert.deepEqual(states,['pending','failed']);
 assert.equal(await submit('vote',payload,s=>states.push(s.status)),true);assert.deepEqual(states,['pending','failed','pending','accepted']);
});
test('a vote does not prevent an independent report on the same answer',async()=>{
 const requests=[];const submit=createFeedbackSubmitter(async(url,opts)=>{requests.push([url,JSON.parse(opts.body)]);return ok();});
 assert.equal(await submit('m1:vote',{...payload,rating:'positive'},publish),true);
 const report={...payload,reasonCategory:'other',userComment:'Kullanıcı uygunsuz yanıt bildirdi.'};
 assert.equal(await submit('m1:report',report,publish),true);
 assert.equal(requests.length,2);assert.deepEqual(requests[1],['/api/ai/feedback',report]);
});
test('no user question means no request',async()=>{
 let called=false;const submit=createFeedbackSubmitter(async()=>{called=true;return ok();});
 assert.equal(await submit('vote',{...payload,userPrompt:' '},publish),false);assert.equal(called,false);
});
test('timeout also bounds a stalled JSON acknowledgement',async()=>{
 let signal;const submit=createFeedbackSubmitter(async(_url,opts)=>{signal=opts.signal;return {ok:true,json:()=>new Promise(()=>{})};},10);
 assert.equal(await submit('vote',payload,publish),false);assert.equal(signal.aborted,true);
});

test('modal routes voting and explicit reporting through the acknowledged submitter',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../src/components/ai/AIAssistantModal.tsx',import.meta.url),'utf8');
 assert.match(source,/useRef\(createFeedbackSubmitter\(\)\)/);
 assert.match(source,/feedbackSubmitterRef\.current\(key,/);
 assert.match(source,/message\.id \+ \(report \? ':report' : ':vote'\)/);
 assert.match(source,/sendFeedback\(m, idx, 'negative', true\)/);
 assert.match(source,/aria-label="Uygunsuz yanıtı bildir"/);
 assert.match(source,/Bildirim için soru ve yanıt sunucuya gönderilir/);
 assert.doesNotMatch(source,/await fetch\('\/api\/ai\/feedback'/);
 assert.doesNotMatch(source,/İncelenmek üzere kaydedildi/);
});
