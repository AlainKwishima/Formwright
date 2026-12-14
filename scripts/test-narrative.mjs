import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir=await mkdtemp(path.join(tmpdir(),'formwright-narrative-'));
const cwd=process.cwd(), fetch0=globalThis.fetch, key0=process.env.OPENROUTER_API_KEY, model0=process.env.OPENROUTER_MODEL;
let calls=[];let statuses=[200],blockNext=false;
try {
  process.chdir(dir);await mkdir('output');
  process.env.OPENROUTER_API_KEY='synthetic-test-key';process.env.OPENROUTER_MODEL='synthetic/provider-model';
  const { NarrativeWorkflow, isNarrativeField }=await import('../dist/narrative.js?synthetic='+Date.now());
  const syntheticResume=path.join(dir,'synthetic-resume.txt');
  await writeFile(syntheticResume,[
    'Synthetic Candidate | synthetic@example.test | 555 555 0100',
    'Led a fictional reliability project and reduced batch processing delays by 30 percent using a synthetic benchmark.',
    'Built a test-only migration plan for a fictional service and coordinated a five-person practice team.'
  ].join('\n'));
  const workflow=new NarrativeWorkflow();await workflow.init();
  globalThis.fetch=async(url,options)=>{
    calls.push({url:String(url),headers:options.headers,body:JSON.parse(options.body)});
    if(blockNext){blockNext=false;return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('synthetic abort')), {once:true}));}
    const status=statuses.shift() ?? 200;
    if(status!==200)return new Response('synthetic retry fixture',{status});
    return Response.json({choices:[{message:{content:'I coordinated a fictional migration and reduced processing delays by 30 percent.'}}]});
  };
  const job={url:'https://jobs.example.test/synthetic-role',title:'Synthetic Platform Engineer'};
  const profile={firstName:'Synthetic',email:'synthetic@example.test',resumePath:syntheticResume};
  const question={key:'question-1',label:'Describe a project challenge you solved',context:'Share the project challenge, your actions, and the result.',kind:'textarea',required:true};
  assert.equal(isNarrativeField(question),true);
  assert.equal(isNarrativeField({...question,label:'Are you authorized to work in the country?'}),false);
  assert.equal(isNarrativeField({...question,label:'What is your expected salary?'}),false);
  assert.equal(await workflow.draftAndReview(job,profile,question),undefined,'No external processing before explicit in-app consent');
  assert.equal(calls.length,0);

  const imported=await workflow.importResume(syntheticResume);
  assert.equal(imported.imported,2,'Synthetic résumé excerpts import locally and contact line is filtered');
  assert.ok(workflow.view().stories.every(story=>story.status==='pending'));
  await workflow.setConsent(true);
  assert.equal(await workflow.draftAndReview(job,profile,question),undefined,'Pending résumé excerpts are never sent to OpenRouter');
  assert.equal(calls.length,0,'Only approved stories may supply external context');
  const approved=await workflow.saveStory({title:'Synthetic reliability project',text:'Led a fictional reliability project and reduced batch processing delays by 30 percent using a synthetic benchmark.',tags:['project','challenge','reliability'],source:'Synthetic test résumé',approve:true});
  statuses=[503,200];
  const pending=workflow.draftAndReview(job,profile,question);
  for(let i=0;i<100 && !workflow.view().drafts.some(draft=>draft.status==='pending');i++)await new Promise(resolve=>setTimeout(resolve,5));
  const draft=workflow.view().drafts.find(item=>item.status==='pending');
  assert.ok(draft,'Generated draft must pause for in-app review');
  assert.equal(calls.length,2,'Transient provider failure gets exactly one retry');
  assert.equal(calls[0].url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[0].headers.Authorization,'Bearer synthetic-test-key');
  const sent=JSON.stringify(calls[0].body);
  assert.match(sent,/Describe a project challenge/);
  assert.match(sent,/Synthetic Platform Engineer/);
  assert.match(sent,/fictional reliability project/);
  assert.doesNotMatch(sent,/synthetic@example\.test|555 555 0100|OPENROUTER_API_KEY/,'Only approved narrative context is sent; profile contacts and secret stay local');
  assert.equal(draft.sourceTitle,'Synthetic reliability project');

  await workflow.reviewDraft({id:draft.id,action:'approve',answer:'Reviewed synthetic answer with a corrected result.'});
  assert.equal(await pending,'Reviewed synthetic answer with a corrected result.','Only reviewed content is returned to the form filler');
  assert.equal(workflow.view().drafts.find(item=>item.id===draft.id).reviewedAnswer,'Reviewed synthetic answer with a corrected result.');

  const mode=await stat('output/narrative-state.json');
  assert.equal(mode.mode & 0o777,0o600,'Narrative story/draft data is owner-only on disk');
  const stored=await readFile('output/narrative-state.json','utf8');
  assert.doesNotMatch(stored,/synthetic-test-key/,'API key is never persisted');
  await workflow.setConsent(true);
  blockNext=true;
  const inFlight=workflow.draftAndReview(job,profile,{...question,label:'Describe another project challenge'});
  for(let i=0;i<100 && calls.length<3;i++)await new Promise(resolve=>setTimeout(resolve,5));
  await workflow.setConsent(false);
  assert.equal(await inFlight,undefined,'Revoking consent aborts a provider request already in progress');
  await workflow.setConsent(false);
  assert.equal(workflow.view().consent,false,'Consent can be revoked');
  const blocked=await workflow.draftAndReview(job,profile,{...question,label:'Describe your demographic background'});
  assert.equal(blocked,undefined);assert.equal(calls.length,3,'Sensitive questions and revoked consent never call the model');
  await workflow.deleteDraft(draft.id);
  assert.equal(workflow.view().drafts.some(item=>item.id===draft.id),false,'User can remove retained draft records');
  console.log('PASS: consent gate, local résumé import, pending story review, OpenRouter minimal payload/retry, pre-fill human approval, deletion and owner-only storage. Synthetic fixtures; no live OpenRouter request.');
} finally {
  process.chdir(cwd);globalThis.fetch=fetch0;
  if(key0===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=key0;
  if(model0===undefined)delete process.env.OPENROUTER_MODEL;else process.env.OPENROUTER_MODEL=model0;
  await rm(dir,{recursive:true,force:true});
}
