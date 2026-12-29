// Stops a deployment that would go wrong: node scripts/check-deploy.ts staging|production
import { readFileSync } from 'node:fs';
import { readDeploySettings } from './deploy-settings.ts';

const target = process.argv[2] ?? '';
const problems: string[] = [];

if (JSON.stringify(readDeploySettings(target)).includes('FILL-IN')) {
  problems.push(`apps/api/wrangler.jsonc still has FILL-IN under env.${target}.`);
}

// Staging may show unfinished legal texts, the real site may not.
if (target === 'production') {
  if (!process.env.VITE_CONTACT_EMAIL) problems.push('The variable VITE_CONTACT_EMAIL is not set.');
  const legal = readFileSync('apps/web/src/legal-pages.tsx', 'utf8');
  if (legal.includes('to fill in]')) {
    problems.push('apps/web/src/legal-pages.tsx still has parts marked "to fill in".');
  }
  if (legal.includes('Draft of')) {
    problems.push('The legal pages are still marked as a draft. Have them checked first.');
  }
}

for (const problem of problems) console.error(`FAIL ${problem}`);
if (problems.length > 0) process.exit(1);
console.log(`ok   ${target} is ready to deploy`);
