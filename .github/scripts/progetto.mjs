// Legge l'ID del progetto Firebase dalla chiave di servizio (così non va scritto a mano).
import { readFileSync } from 'node:fs';
export const P = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')).project_id;
