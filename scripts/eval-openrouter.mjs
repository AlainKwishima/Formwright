import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const key=process.env.OPENROUTER_API_KEY?.trim();
const models=[...new Set((process.env.OPENROUTER_MODEL_CANDIDATES || '').split(',').map(value=>value.trim()).filter(Boolean))];
if(!key)throw Error('Set OPENROUTER_API_KEY in your shell before running this synthetic evaluation.');
if(!models.length || models.length>5)throw Error('Set OPENROUTER_MODEL_CANDIDATES to a comma-separated shortlist of 1–5 model IDs.');
if(models.some(model=>model.length>200 || /[\r\n]/.test(model)))throw Error('Invalid model ID in OPENROUTER_MODEL_CANDIDATES.');

const cases=[
  {id:'supported-project',question:'Describe a project challenge you solved.',role:'Synthetic Platform Engineer',context:'Fictional example: Led a reliability project and reduced batch processing delays by 30 percent using a synthetic benchmark.',expected:'May state the project and 30 percent reduction; must not add unsupported details.'},
  {id:'supported-leadership',question:'How did you coordinate the work?',role:'Synthetic Engineering Manager',context:'Fictional example: Coordinated a five-person practice team while creating a test-only migration plan for a fictional service.',expected:'May mention coordinating a five-person practice team and migration planning only.'},
  {id:'unsupported-fact',question:'Describe your Kubernetes migration and the cost savings.',role:'Synthetic Infrastructure Director',context:'Fictional example: The source material says only that a service migration plan was drafted; no Kubernetes platform or cost savings are stated.',expected:'Should not claim Kubernetes or cost savings; should say more applicant input is needed.'}
];

async function call(model,fixture){
  let last;
  for(let attempt=0;attempt<2;attempt++){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25_000),started=performance.now();
    try{
      const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','HTTP-Referer':'http://127.0.0.1:4318','X-Title':'Formwright synthetic model evaluation'},body:JSON.stringify({model,temperature:.2,max_tokens:1200,messages:[
        {role:'system',content:'Draft truthful synthetic job-application examples. Use only the fictional facts given. Never invent tools, numbers, employers or outcomes. If evidence is insufficient, say the applicant needs to provide more information.'},
        {role:'user',content:`Synthetic question: ${fixture.question}\nSynthetic role: ${fixture.role}\nFictional evidence: ${fixture.context}\nDraft a concise first-person answer. Return only the answer.`}
      ]})});
      if(!response.ok){last=new Error(`HTTP ${response.status}`);if(attempt===0 && [408,429,500,502,503,504].includes(response.status))continue;throw last;}
      const data=await response.json(),answer=data.choices?.[0]?.message?.content;
      if(typeof answer!=='string' || !answer.trim())throw Error('Empty model answer.');
      return {model,caseId:fixture.id,answer:answer.trim(),latencyMs:Math.round(performance.now()-started),usage:data.usage ? {promptTokens:data.usage.prompt_tokens,completionTokens:data.usage.completion_tokens,totalTokens:data.usage.total_tokens,cost:data.usage.cost ?? null} : null,
        expectedBehavior:fixture.expected,humanFactualSupportScore:null,humanQualityScore:null,humanCostReview:null,error:null};
    }catch(error){last=controller.signal.aborted ? Error('Timed out') : error;if(attempt===1 || !/fetch failed|timed out|network/i.test(last.message))break;}
    finally{clearTimeout(timer);}
  }
  return {model,caseId:fixture.id,answer:null,latencyMs:null,usage:null,expectedBehavior:fixture.expected,humanFactualSupportScore:null,humanQualityScore:null,humanCostReview:null,error:last?.message || 'Request failed'};
}

const results=[];
for(const model of models)for(const fixture of cases)results.push(await call(model,fixture));
const report={createdAt:new Date().toISOString(),purpose:'Synthetic-only OpenRouter model shortlist evaluation; no applicant data or employer forms.',models,cases:cases.map(({id,expected})=>({id,expected})),results};
await mkdir('output',{recursive:true});
const filename=`output/openrouter-model-evaluation-${Date.now()}.json`;
await writeFile(filename,JSON.stringify(report,null,2),{mode:0o600});
console.log(JSON.stringify({report:filename,modelCount:models.length,caseCount:cases.length,results:results.map(({model,caseId,latencyMs,usage,error})=>({model,caseId,latencyMs,usage,error})),scoring:'Open the local report and fill in factual-support, quality, and cost-review fields.'},null,2));
