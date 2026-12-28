import {readFile} from 'node:fs/promises';
const local = new URL('../', import.meta.url);
export function validateConfig(owner, hosting) {
  if (!owner || Object.keys(owner).join() !== 'email' || typeof owner.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(owner.email) || owner.email !== owner.email.trim().toLowerCase()) throw Error('A verified owner email is required in private owner configuration');
  if (!hosting || Object.keys(hosting).sort().join()!=='capabilities,d1,project_id' || !/^appgprj_[a-zA-Z0-9]+$/u.test(hosting.project_id ?? '') || JSON.stringify(hosting.capabilities) !== '["mcp"]' || hosting.d1 !== 'DB') throw Error('A verified, owner-private native project ID and its isolated DB binding are required');
}
export async function checkConfig() {
  const owner=JSON.parse(await readFile(new URL('worker/owner.json',local),'utf8'));
  const hosting=JSON.parse(await readFile(new URL('.openai/hosting.json',local),'utf8'));
  validateConfig(owner,hosting);
  return {owner,hosting};
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]) await checkConfig();
