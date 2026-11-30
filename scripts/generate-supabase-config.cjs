const fs = require('node:fs');
const path = require('node:path');

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
const isVercel = process.env.VERCEL === '1';

if (!supabaseUrl && !publishableKey && !isVercel) {
  process.exit(0);
}

if (!supabaseUrl || !publishableKey) {
  throw new Error(
    'Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the build environment.',
  );
}

if (!supabaseUrl.startsWith('https://')) {
  throw new Error('SUPABASE_URL must be an https URL.');
}

if (!publishableKey.startsWith('sb_publishable_')) {
  throw new Error('SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key.');
}

const config = {
  url: supabaseUrl,
  publishableKey,
};
const configPath = path.join(__dirname, '..', 'src', 'app', 'supabase', 'supabase-config.ts');

fs.writeFileSync(
  configPath,
  `export const supabaseConfig = ${JSON.stringify(config, null, 2)};\n`,
  'utf8',
);

console.log('Supabase browser config generated for this build.');
