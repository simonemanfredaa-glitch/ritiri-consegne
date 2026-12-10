// Diagnosi lettura documenti: prova Gemini via Firebase AI Logic e legge lo stato di App Check.
import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { P } from './progetto.mjs';
const key = /apiKey: "([^"]+)"/.exec(readFileSync('config.js', 'utf8'))[1];
const c = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
const h = { 'x-goog-user-project': P };
for (const s of ['firebasevertexai.googleapis.com', 'firebaseml.googleapis.com', 'generativelanguage.googleapis.com']) {
  try { const r = await c.request({ url: `https://serviceusage.googleapis.com/v1/projects/${P}/services/${s}`, headers: h }); console.log('Servizio', s, r.data.state); }
  catch (e) { console.log('Servizio', s, 'errore', e.response?.status); }
}
try { const r = await c.request({ url: `https://firebaseappcheck.googleapis.com/v1/projects/${P}/services/firebasevertexai.googleapis.com`, headers: h }); console.log('App Check AI Logic:', JSON.stringify(r.data)); }
catch (e) { console.log('App Check: errore', e.response?.status, JSON.stringify(e.response?.data || {}).slice(0, 300)); }
for (const m of ['gemini-flash-latest', 'gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.0-flash']) {
  const r = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${P}/locations/global/publishers/google/models/${m}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Referer': `https://${P}.web.app/` },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Rispondi solo: ok' }] }] }) });
  const t = await r.text(); console.log('Modello', m, r.status, t.slice(0, 300).replace(/\s+/g, ' '));
  const r2 = await fetch(`https://firebasevertexai.googleapis.com/v1beta/projects/${P}/models/${m}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Referer': `https://${P}.web.app/` },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Rispondi solo: ok' }] }] }) });
  console.log('  (googleai)', m, r2.status, (await r2.text()).slice(0, 300).replace(/\s+/g, ' '));
}
