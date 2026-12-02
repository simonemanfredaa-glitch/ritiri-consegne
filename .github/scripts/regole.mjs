// Pubblica firestore.rules su Firebase con la chiave di servizio.
import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { P } from './progetto.mjs';
const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
const base = `https://firebaserules.googleapis.com/v1/projects/${P}`;
const content = readFileSync('firestore.rules', 'utf8');
const rs = await client.request({ url: `${base}/rulesets`, method: 'POST', data: { source: { files: [{ name: 'firestore.rules', content }] } } });
const release = { name: `projects/${P}/releases/cloud.firestore`, rulesetName: rs.data.name };
try { await client.request({ url: `${base}/releases/cloud.firestore`, method: 'PATCH', data: { release } }); }
catch (e) { if (e.response && e.response.status === 404) await client.request({ url: `${base}/releases`, method: 'POST', data: release }); else throw e; }
console.log('Regole pubblicate su', P);
