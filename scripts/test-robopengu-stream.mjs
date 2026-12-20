import test from 'node:test';
import assert from 'node:assert/strict';
import {readChatEvents} from '../src/lib/ai/chatStream.ts';
const enc=new TextEncoder();
const text='event: text\ndata: "Türkçe 🐧"\n\n';
const done='event: done\ndata: [DONE]\n\n';
const body=chunks=>new ReadableStream({start(c){for(const x of chunks)c.enqueue(typeof x==='string'?enc.encode(x):x);c.close();}});
async function collect(stream,signal=new AbortController().signal,onEvent=()=>{}){const events=[];for await(const event of readChatEvents(stream,{signal,idleMs:100,totalMs:1000})){events.push(event);onEvent(event);}return events;}
test('byte-split UTF-8 and explicit done preserve text',async()=>{const s=body(Array.from(enc.encode(text+done),x=>Uint8Array.of(x)));assert.deepEqual(await collect(s),[{event:'text',data:'"Türkçe 🐧"'}]);assert.equal(s.locked,false);});
test('EOF without done rejects but retains events already delivered',async()=>{const events=[],s=body([text]);await assert.rejects(collect(s,undefined,x=>events.push(x)),/kesildi/);assert.equal(events.length,1);assert.equal(s.locked,false);});
test('incorrect done payload is not a successful termination',async()=>{await assert.rejects(collect(body([text+'event: done\ndata: bogus\n\n'])),/tamamlanma/);});
test('done with no final blank line works',async()=>{assert.equal((await collect(body([text+done.trimEnd()]))).length,1);});
test('abort after first event suppresses buffered second event and done',async()=>{const c=new AbortController(),events=[];await assert.rejects(collect(body([text+text+done]),c.signal,x=>{events.push(x);c.abort();}),{name:'AbortError'});assert.equal(events.length,1);});
test('valid done ignores late payload',async()=>{assert.equal((await collect(body([text+done+text]))).length,1);});
test('stalled read cancels and unlocks',async()=>{let cancelled=false;const s=new ReadableStream({cancel(){cancelled=true;}});await assert.rejects(async()=>{for await(const _ of readChatEvents(s,{signal:new AbortController().signal,idleMs:10})){}},/durdu/);assert.equal(cancelled,true);assert.equal(s.locked,false);});
test('abort from onChunk suppresses every frame',async()=>{const c=new AbortController(),events=[];await assert.rejects(async()=>{for await (const event of readChatEvents(body([text+done]),{signal:c.signal,onChunk:()=>c.abort()})) events.push(event);},{name:'AbortError'});assert.deepEqual(events,[]);});

test('provider interruption after partial text fails even with transport done',async()=>{
 const status='event: status\ndata: {"mode":"unavailable","completed":false,"reason":"stream_interrupted"}\n\n';
 const events=[];await assert.rejects(collect(body([text+status+done]),undefined,e=>events.push(e)),/kesildi/);assert.equal(events.length,1);
});
test('unavailable before any text still allows explicit fallback and transport completion',async()=>{
 const status='event: status\ndata: {"mode":"unavailable","completed":false,"reason":"stream_interrupted"}\n\n';
 assert.equal((await collect(body([status+text+done]))).length,2);
});
test('failure warning retains the partial answer and starts with history exclusion marker',async()=>{
 const {formatChatStreamFailure}=await import('../src/lib/ai/chatStream.ts');
 assert.equal(formatChatStreamFailure('ilk metin','kesildi'),'⚠️ RoboPengu Bağlantı Hatası: kesildi\n\nilk metin');
 assert.equal(formatChatStreamFailure('','kesildi'),'⚠️ RoboPengu Bağlantı Hatası: kesildi');
});
test('failure text removes streaming tags without losing message or warning',async()=>{
 const {formatChatStreamFailure}=await import('../src/lib/ai/chatStream.ts');
 assert.equal(formatChatStreamFailure('[VOICE_SUMMARY]ses[/VOICE_SUMMARY][SUMMARY_CHAT]metin','kesildi'),'⚠️ RoboPengu Bağlantı Hatası: kesildi\n\nses\n\nmetin');
});

import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
// Run the actual route's SSE block with a synthetic provider, no catalogue,
// environment secrets, Next.js server or paid model requests.
const routeSource = readFileSync(new URL('../src/app/api/chat/route.ts',import.meta.url),'utf8');
const start=routeSource.indexOf('    // 8. SSE Yanıt Akışı');
const end=routeSource.indexOf('  } catch (error: any)',start);
assert.ok(start>=0&&end>start);
const sseBlock=stripTypeScriptTypes('function createResponse(geminiStreamResult,sidePanel,matchedProducts,normalizeChunkText,extractChunkFinishReason,customFallbackReply,buildCatalogChatReply,console){'+routeSource.slice(start,end)+'}');
const createResponse=new Function(sseBlock+';return createResponse;')();
async function simulate(chunks,interrupted){
 async function* provider(){for(const chunk of chunks)yield chunk;if(interrupted)throw new Error('mock failure');}
 const res=createResponse({stream:provider(),modelUsed:'mock'},null,[],c=>c.text,c=>c.reason,null,()=> 'catalog fallback',{warn(){}});
 const frames=await res.text();
 const statuses=[...frames.matchAll(/event: status\ndata: (.*)\n/g)].map(m=>JSON.parse(m[1]));
 return {statuses,frames};
}
test('actual SSE route never declares completed after provider throws',async()=>{
 const {statuses,frames}=await simulate([{text:'partial'}],true);
 assert.ok(statuses.some(x=>x.reason==='stream_interrupted'&&x.completed===false));
 assert.ok(!statuses.some(x=>x.completed===true));
 assert.match(frames,/event: done\ndata: \[DONE\]/);
});
test('actual SSE route preserves successful and token-limited completion',async()=>{
 const complete=await simulate([{text:'ok',reason:'STOP'}],false);
 assert.ok(complete.statuses.some(x=>x.completed===true&&x.finishReason==='STOP'));
 const limited=await simulate([{text:'partial',reason:'MAX_TOKENS'}],false);
 assert.ok(limited.statuses.some(x=>x.completed===false&&x.truncated===true));
 assert.ok(!limited.statuses.some(x=>x.completed===true));
});
test('actual SSE route sends catalogue fallback when provider fails before first token',async()=>{
 const {statuses,frames}=await simulate([],true);
 assert.ok(statuses.some(x=>x.reason==='stream_interrupted'));
 assert.match(frames,/catalog fallback/);
 assert.ok(!statuses.some(x=>x.completed===true));
});
