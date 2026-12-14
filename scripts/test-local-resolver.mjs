import assert from 'node:assert/strict';
import { LocalAnswerResolver } from '../dist/local-resolver.js';
import { defaultAutofillSettings, validateAutofillSettings, loadAutofillSettings } from '../dist/autofill-settings.js';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const originalCwd=process.cwd(), originalFetch=globalThis.fetch;
let requests=0;
globalThis.fetch=async()=>{requests++;throw Error('No network requests are allowed by the deterministic resolver.');};
const field=(label,kind='text')=>({key:'synthetic',label,kind,required:true});
try {
  const profile={firstName:'Synthetic',lastName:'Candidate',email:'synthetic@example.test',phone:'5555550100',resumePath:'synthetic.pdf'};
  const resolver=new LocalAnswerResolver(defaultAutofillSettings,profile,{});
  assert.equal(await resolver.resolve(field('Your email')),undefined);
  assert.equal(await resolver.resolve(field('Describe a project challenge','textarea')),undefined);
  assert.equal(resolver.report.calls,0);
  assert.equal(resolver.report.mode,'deterministic');
  assert.equal(requests,0,'Deterministic matching makes no model or network requests');
  assert.equal(JSON.stringify(resolver.report).includes(profile.email),false,'Answer diagnostics omit personal values');

  const legacy={mode:'llm',baseUrl:'http://127.0.0.1:1234/v1',model:'old-local-model'};
  assert.equal(validateAutofillSettings(legacy).mode,'deterministic','Legacy private settings migrate without model use');
  assert.throws(()=>validateAutofillSettings({mode:'invalid'}));
  const temp=await mkdtemp(path.join(tmpdir(),'formwright-deterministic-config-'));
  try {
    process.chdir(temp);await mkdir('config');
    await writeFile('config/autofill.json',JSON.stringify(legacy));
    assert.equal((await loadAutofillSettings()).mode,'deterministic');
    await assert.rejects(loadAutofillSettings(new Set(['--autofill=llm'])));
    await assert.rejects(loadAutofillSettings(new Set(['--lmstudio-url=http://127.0.0.1:1234/v1'])));
  } finally {process.chdir(originalCwd);await rm(temp,{recursive:true,force:true});}
  console.log('PASS: unknown answer matching is deterministic/manual, legacy LM Studio settings are ignored, and no model requests occur.');
} finally {globalThis.fetch=originalFetch;process.chdir(originalCwd);}
