// Carica una lista (file JSON) nell'account di un producer, dato il suo indirizzo email.
import { readFileSync } from 'node:fs';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { P } from './progetto.mjs';
initializeApp({ credential: applicationDefault(), projectId: P });
const [email, file] = [process.env.EMAIL, process.env.FILE];
let u;
try { u = await getAuth().getUserByEmail(email); }
catch (e) { console.log(`Nessun account con ${email}: entra prima nell'app con questa email.`); process.exit(1); }
const L = JSON.parse(readFileSync(file, 'utf8'));
delete L.title;
const ref = await getFirestore().collection('liste').add({ ...L, titolo: L.titolo || 'Lista importata', owner: u.uid, ownerEmail: (u.email || '').toLowerCase(), ownerName: u.displayName || '', team: [], done: {}, creato: FieldValue.serverTimestamp(), aggiornato: FieldValue.serverTimestamp() });
console.log('Lista creata:', ref.id, 'per', u.email);
console.log('Link driver: https://' + P + '.web.app/?g=' + ref.id);
