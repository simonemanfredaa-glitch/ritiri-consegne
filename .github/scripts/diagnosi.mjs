// App Check: elenca i servizi e toglie l'obbligo dalla lettura documenti (AI Logic).
import { GoogleAuth } from 'google-auth-library';
import { P } from './progetto.mjs';
const c = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
const h = { 'x-goog-user-project': P };
const base = `https://firebaseappcheck.googleapis.com/v1beta/projects/${P}/services`;
let list = [];
try { list = (await c.request({ url: base, headers: h })).data.services || []; } catch (e) { console.log('Elenco: errore', e.response?.status, JSON.stringify(e.response?.data || {}).slice(0, 300)); }
for (const s of list) console.log('Servizio', s.name, s.enforcementMode);
for (const s of list.filter(s => /vertex|firebaseml|generativelanguage|ai/i.test(s.name.split('/').pop()) && s.enforcementMode !== 'OFF')) {
  try { const r = await c.request({ url: `https://firebaseappcheck.googleapis.com/v1beta/${s.name}?updateMask=enforcementMode`, method: 'PATCH', headers: h, data: { enforcementMode: 'OFF' } }); console.log('Aggiornato', r.data.name, r.data.enforcementMode); }
  catch (e) { console.log('Patch errore', s.name, e.response?.status, JSON.stringify(e.response?.data || {}).slice(0, 300)); }
}
import { readFileSync } from 'node:fs';
const key = /apiKey: "([^"]+)"/.exec(readFileSync('config.js', 'utf8'))[1];
for (const m of ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.0-flash-lite']) {
  const r = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${P}/models/${m}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Referer': `https://${P}.web.app/` },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Rispondi solo: ok' }] }] }) });
  console.log('Modello', m, r.status, (await r.text()).slice(0, 200).replace(/\s+/g, ' '));
}
