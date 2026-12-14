import { promises as fs } from 'node:fs';
import path from 'node:path';
import { jobKey } from './detect.js';
import { loadNotionJobs, type NotionConfig } from './notion.js';
import type { QueuedJob } from './types.js';

type LocalJobMetadata = Pick<QueuedJob, 'title' | 'resumePath' | 'reviewFlags'>;

async function localMetadata(): Promise<Map<string, LocalJobMetadata>> {
  let parsed: unknown;
  try { parsed = JSON.parse(await fs.readFile('data/job-metadata.json', 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
    throw new Error('Could not read data/job-metadata.json. Check that it contains a valid JSON object.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('data/job-metadata.json must be an object keyed by application URL.');
  const root = path.resolve('resumes');
  const result = new Map<string, LocalJobMetadata>();
  for (const [url, raw] of Object.entries(parsed)) {
    let key: string;
    try { key = jobKey(url); } catch { throw new Error('data/job-metadata.json contains an invalid application URL.'); }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Metadata for ${url} must be an object.`);
    const item = raw as Record<string, unknown>;
    if (item.title !== undefined && (typeof item.title !== 'string' || !item.title.trim())) throw new Error(`Metadata title for ${url} must be nonempty text.`);
    if (item.resumePath !== undefined) {
      if (typeof item.resumePath !== 'string' || !item.resumePath.trim()) throw new Error(`Metadata resumePath for ${url} must be a local file under resumes/.`);
      const resolved = path.resolve(item.resumePath);
      const relative = path.relative(root, resolved);
      if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) throw new Error(`Metadata resumePath for ${url} must point inside resumes/.`);
      try { if (!(await fs.stat(resolved)).isFile()) throw new Error(); }
      catch { throw new Error(`Mapped resume for ${url} is missing or is not a file.`); }
    }
    if (item.reviewFlags !== undefined && (!Array.isArray(item.reviewFlags) || item.reviewFlags.some(flag => typeof flag !== 'string'))) throw new Error(`Metadata reviewFlags for ${url} must be an array of text.`);
    result.set(key, {
      ...(typeof item.title === 'string' ? { title: item.title.trim() } : {}),
      ...(typeof item.resumePath === 'string' ? { resumePath: item.resumePath } : {}),
      ...(Array.isArray(item.reviewFlags) ? { reviewFlags: item.reviewFlags as string[] } : {})
    });
  }
  return result;
}

export async function loadJobQueue(args: Set<string>): Promise<QueuedJob[]> {
  const sourceArg = [...args].find(x => x.startsWith('--source='))?.slice(9);
  if (sourceArg && !['file', 'notion'].includes(sourceArg)) throw new Error('--source must be file or notion');
  if (args.has('--notion') && sourceArg === 'file') throw new Error('--notion conflicts with --source=file');
  const source = args.has('--notion') ? 'notion' : sourceArg ?? 'file';
  const singleUrl = [...args].find(x => x.startsWith('--url='))?.slice(6);
  if (source === 'notion') {
    if (singleUrl !== undefined) throw new Error('Use either --url or --source=notion, not both.');
    let config: NotionConfig;
    try {
      config = JSON.parse(await fs.readFile('config/notion.json', 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('Copy config/notion.example.json to config/notion.json and configure the database mapping.');
      throw new Error('Could not read config/notion.json. Check that it contains valid JSON.');
    }
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('config/notion.json must be a JSON object.');
    return loadNotionJobs(config, config.token);
  }
  const metadata = await localMetadata();
  const urls = (singleUrl ?? await fs.readFile('data/jobs.txt', 'utf8')).split(/\r?\n/)
    .map(x => x.trim()).filter(x => x && !x.startsWith('#'));
  return urls.map(url => ({ url, ...metadata.get(jobKey(url)) }));
}
