// Ritiri & Consegne — app per producer (liste proprie) e driver (link condiviso, senza accesso).
(() => {
const F = window.FB, $ = id => document.getElementById(id), root = $("root");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = encodeURIComponent;
const toM = s => { const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(s || "").trim()); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = m => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const now = () => { const d = new Date(); return fmt(d.getHours() * 60 + d.getMinutes()); };
const km = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dg = (b.lng - a.lng) * r, x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dg / 2) ** 2; return 6371 * 2 * Math.asin(Math.sqrt(x)); };
const est = (a, b) => (a && b && a.lat && b.lat) ? Math.round(Math.min(70, Math.max(8, km(a, b) * 3.2 + 6))) : 20;
const nav = a => "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + enc(a);
const route = (o, ws, d) => "https://www.google.com/maps/dir/?api=1&travelmode=driving" + (o ? "&origin=" + enc(o) : "") + "&destination=" + enc(d) + (ws.length ? "&waypoints=" + ws.map(enc).join("%7C") : "");
const tel = p => (String(p).trim().startsWith("+") ? "" : "+39") + String(p).replace(/[^\d+]/g, "");
const uid = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const GIORNI = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"], MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const giorno = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); if (!m) return iso || ""; const d = new Date(+m[1], +m[2] - 1, +m[3]); return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`; };
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const PH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>';
const NV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>';
const LOGO = '<span class="logo">R<i></i></span>';

// ---------- stato ----------
const qs = new URLSearchParams(window.RC_QS ?? location.search);
const BASE = window.RC_BASE || location.origin + location.pathname;
const DRIVER = qs.get("g");           // link driver: ?g=<id lista>
let user = null, lists = [], cur = null, curId = qs.get("l") || null;
const docState = { busy: false, err: "", found: [], names: "" };
let ocrMsg = "", ocrPct = 0, menu = false, optBusy = false, optPlan = null, mapsMsg = "", mapsT = null, mapsBusy = false, dirty = false, edit = false, openForm = null, confirmDel = null, status = "", undo = [], saveT = null, pendingRender = false, modal = "";
const seen = {};                       // id lista -> spunte già viste (per i popup)
const mine = new Set();                // spunte fatte da me (niente popup)

const norm = L => { L.stops = L.stops || []; L.done = L.done || {}; L.start = L.start || { a: "", time: "09:00" }; L.lunch = L.lunch || { after: "", dur: 45, where: "" }; return L; };

// ---------- calcolo orari ----------
const compute = L => { let t = toM(L.start.time) ?? 540, prev = L.start; const rows = [];
  L.stops.forEach(s => {
    if (s.travel == null || s.travel === "") { s.travel = est(prev, s); s.est = true; }
    t += +s.travel || 0; const o = toM(s.open), f = toM(s.fixed), cs = [toM(s.close), toM(s.by)].filter(v => v != null), c = cs.length ? Math.min(...cs) : null; let wait = 0;
    const lim = Math.max(o ?? 0, f ?? 0); if (t < lim) { wait = lim - t; t = lim; }
    const arr = t; let risk = null; if (c != null) { if (arr > c) risk = "late"; else if (c - arr < 15) risk = "tight"; }
    t += +s.load || 15; const row = { arr, risk, wait, c };
    if (L.lunch.after === s.id) { row.lunch = [t, t + (+L.lunch.dur || 0)]; t += +L.lunch.dur || 0; }
    rows.push(row); prev = s; });
  return rows; };
const isComplete = L => !!L.chiusa || (L.stops.length > 0 && doneCount(L) === L.stops.length);
const doneCount = L => Object.keys(L.done || {}).filter(k => L.stops.some(s => s.id === k)).length;

// ---------- popup ----------
const pop = (k, v, cls = "") => {
  const el = document.createElement("div"); el.className = "pop " + cls;
  el.innerHTML = `<div class="v">${esc(v)}</div><div class="k">${esc(k)}</div>`;
  el.onclick = () => el.remove(); $("pop").prepend(el); [...$("pop").children].slice(3).forEach(x => x.remove());
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 6000);
  try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch (e) {}
};
const notify = (title, body) => {
  try { if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification(title, { body, icon: "icon-192.png", tag: title + body }); } catch (e) {}
};
const watchDone = (L, quiet) => {
  const prev = seen[L.id], d = L.done || {};
  if (prev && !quiet) {
    const nuovi = Object.keys(d).filter(k => !prev[k] && !mine.has(L.id + k) && L.stops.some(x => x.id === k)), who = L.driver || "Il driver";
    if (nuovi.length > 2) pop(`${L.titolo || "Lista"} · ${who}`, `✓ ${nuovi.length} tappe fatte`);
    else for (const k of nuovi) { const s = L.stops.find(x => x.id === k);
      pop(`${L.titolo || "Lista"} · ${who}`, `✓ ${s.n} alle ${d[k]}`);
      notify(`✓ ${s.n}`, `${who} · ${L.titolo || ""} · alle ${d[k]}`);
    }
    for (const k of Object.keys(prev)) if (!d[k] && !mine.has(L.id + k)) {
      const s = L.stops.find(x => x.id === k); if (s) pop(`${L.titolo || "Lista"} · ${L.driver || "Il driver"}`, `Annullato: ${s.n}`, "undo");
    }
  }
  seen[L.id] = { ...d };
};

// ---------- salvataggio (producer) ----------
const FIELDS = ["titolo", "data", "driver", "start", "lunch", "stops"];
const save = () => { clearTimeout(saveT); dirty = true; status = "Salvataggio…"; saveT = setTimeout(async () => {
  if (!cur) return; const data = { aggiornato: F.serverTimestamp() };
  FIELDS.forEach(f => data[f] = JSON.parse(JSON.stringify(cur[f] ?? null)));
  try { await F.updateDoc(F.doc(F.db, "liste", cur.id), data); status = "Salvato"; }
  catch (e) { status = "Non salvato: " + e.message; }
  dirty = false;
  const st = document.querySelector(".status"); if (st) st.firstChild.textContent = status + " ";
}, 500); };
const snap = () => { undo.push(JSON.stringify(cur)); if (undo.length > 30) undo.shift(); };

// ---------- geocodifica indirizzi (per stimare i tragitti) ----------
const geocode = async s => {
  if (!s.a) return;
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&q=" + enc(s.a), { headers: { "Accept-Language": "it" } });
    const j = await r.json(); if (j[0]) { s.lat = +(+j[0].lat).toFixed(4); s.lng = +(+j[0].lon).toFixed(4); }
  } catch (e) {}
};

// ---------- spunta Fatto ----------
const toggleDone = async (L, id) => {
  const ref = F.doc(F.db, "liste", L.id), was = L.done[id];
  mine.add(L.id + id);
  if (was) { delete L.done[id]; } else { L.done[id] = now(); }
  render();
  try { await F.updateDoc(ref, { ["done." + id]: was ? F.deleteField() : L.done[id] }); }
  catch (e) { pop("Spunta non salvata", "Riprova: " + (navigator.onLine ? e.message : "sei offline"), "undo"); return; }
  if (DRIVER) { const s = L.stops.find(x => x.id === id), n = doneCount(L), N = L.stops.length;
    ring(L.avvisi, was ? `Annullato: ${s.n}` : `✓ ${s.n} alle ${L.done[id]}`, `${L.driver || "Il driver"} · ${L.titolo || ""} · ${n}/${N} fatte`, was ? "warning" : "white_check_mark"); }
};
// ---------- avvisi sul telefono con l'app ntfy (gratis, anche ad app chiusa) ----------
const ring = (topics, title, message, tag) => (topics || []).forEach(t => {
  try { fetch("https://ntfy.sh/", { method: "POST", body: JSON.stringify({ topic: t, title, message, tags: [tag], priority: 4, click: BASE }) }).catch(() => {}); } catch (e) {}
});
let myTopic = null;
const ensureTopic = async () => {
  if (myTopic || !user) return myTopic;
  const ref = F.doc(F.db, "utenti", user.uid);
  try { const d = await F.getDoc(ref); myTopic = d.exists() && d.data().ntfy; } catch (e) {}
  if (!myTopic) { const a = new Uint8Array(12); crypto.getRandomValues(a); myTopic = "rc-" + [...a].map(x => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join("");
    try { await F.setDoc(ref, { ntfy: myTopic, email: user.email || "" }, { merge: true }); } catch (e) { myTopic = null; } }
  return myTopic;
};
const syncTopic = async () => {
  const t = await ensureTopic(); if (!t) return;
  for (const L of lists) if (!(L.avvisi || []).includes(t)) {
    const avvisi = [...new Set((L.avvisi || []).concat(t))]; L.avvisi = avvisi;
    try { await F.updateDoc(F.doc(F.db, "liste", L.id), { avvisi }); } catch (e) {}
  }
};

// ---------- viste ----------
const header = big => `${user ? `<div class="usr"><span>${esc(user.displayName || user.email || "")}</span><a href="#" data-act="logout">Esci</a></div>` : ""}${big ? `<h1 class="brand">Ritiri &amp; Consegne<i>.</i></h1>` : ""}`;

const loginView = () => {
  const sent = localStorage.getItem("rc-email-sent");
  root.innerHTML = header(true) + `<div class="login">
    <h1>Accedi</h1><p>Ogni producer vede solo le proprie liste. Il driver non deve accedere: riceve un link.</p>
    <button class="btn pri" data-act="google" style="min-height:46px;font-size:15px">Continua con Google</button>
    <div class="sep">oppure con qualsiasi email</div>
    <label>Email<input id="em" type="email" autocomplete="email" placeholder="nome@azienda.it" value="${esc(localStorage.getItem("rc-email") || "")}"></label>
    <button class="btn" data-act="emaillink" style="min-height:44px">Mandami il link di accesso</button>
    ${sent ? `<p class="note">Link inviato a ${esc(sent)}: aprilo da questo dispositivo (controlla anche lo spam).</p>` : ""}
    <p class="note" id="lerr"></p></div>`;
};

const homeView = () => {
  root.dataset.tipo = "";
  const t = oggi();
  const byDate = (a, b) => (a.data || "9999").localeCompare(b.data || "9999");
  const complete = isComplete;
  const groups = [["rit", "Ritiri", lists.filter(L => L.tipo !== "riconsegna" && !complete(L)).sort(byDate), true],
    ["ric", "Riconsegne", lists.filter(L => L.tipo === "riconsegna" && !complete(L)).sort(byDate), true],
    ["fat", "Completate", lists.filter(complete).sort((a, b) => byDate(b, a)), false]];
  const card = L => { const n = doneCount(L), N = L.stops.length, full = isComplete(L);
    return `<button class="row${full ? " full" : ""}" data-act="open" data-id="${esc(L.id)}" style="--blue:${L.tipo === "riconsegna" ? "#3577e3" : "#17389a"}"><span class="rtxt"><span class="rtop"><b>${esc(L.titolo || "Senza titolo")}</b>${L.owner !== user.uid || (L.team && L.team.length) ? `<span class="shr" title="${L.owner !== user.uid ? "Condivisa con te" : "Condivisa con " + L.team.length}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>${L.owner !== user.uid ? "" : L.team.length}</span>` : ""}</span>
    <span>${esc(giorno(L.data)) || "Senza data"}${L.driver ? " · " + esc(L.driver) : ""} · ${full && n === N ? "tutte fatte" : `${n}/${N} fatte`}${L.chiusa && n < N ? " · chiusa a mano" : ""}${L.owner !== user.uid ? ` · di ${esc((L.ownerEmail || "").split("@")[0])}` : ""}</span>
    ${N && !full ? `<i class="rbar"><i style="width:${n / N * 100}%"></i></i>` : ""}</span><span class="chev">›</span></button>`; };
  const openOf = (k, d) => { try { const v = localStorage.getItem("rc-sec-" + k); return v == null ? d : v === "1"; } catch (e) { return d; } };
  root.innerHTML = header(true) + `
    ${isAdmin() && pending.length ? `<details class="sec" open><summary><span>Richieste di accesso</span><b>${pending.length}</b></summary><div class="group">${pending.map(p => `<div class="row req"><span class="rtxt"><b>${esc(p.nome || p.email)}</b><span>${esc(p.email)}</span></span><button class="btn w-auto" data-act="deny" data-uid="${esc(p.id)}">Rifiuta</button><button class="btn pri w-auto" data-act="approve" data-uid="${esc(p.id)}">Approva</button></div>`).join("")}</div></details>` : ""}
    ${lists.length ? "" : `<div class="group" style="padding:20px;color:var(--mute);text-align:center">Nessuna lista: crea la prima qui sotto.</div>`}
    ${groups.filter(g => g[2].length).map(([k, title, arr, d]) => `<details class="sec sec-${k}" data-sec="${k}"${openOf(k, d) ? " open" : ""}><summary><span>${title}</span><b>${arr.length}</b></summary><div class="group">${arr.map(card).join("")}</div></details>`).join("")}
    <button class="newbig" data-act="newask">+ Nuova lista</button>
    <div class="dock"><button class="bell" data-act="invite" title="Invita un collega" aria-label="Invita un collega"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg></button>
    <button class="bell" data-act="ntfy" title="Avvisi sul telefono" aria-label="Avvisi sul telefono anche ad app chiusa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></button></div>
    ${modal === "ntfy" ? `<div class="modal" data-act="closemodal"><div><h2 style="margin:0">Avvisi sul telefono</h2>
      <p class="note" style="margin:0">Quando il driver preme “Fatto” ti arriva una notifica con suono, anche con l'app chiusa e il telefono bloccato. Si fa una volta sola.</p>
      <ol class="steps2"><li>Installa l'app gratuita <b>ntfy</b>: <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a> · <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a>. Aprila e consenti le notifiche.</li>
      <li>Premi <b>+</b> e come “Topic” incolla il tuo codice (lascia il server com'è):<div class="code">${esc(myTopic || "…")}</div><button class="btn" data-act="copytopic" style="min-height:40px">Copia codice</button></li>
      <li>Premi <b>Subscribe</b>, poi qui sotto <b>Prova</b>: deve arrivarti una notifica.</li></ol>
      <button class="btn pri" data-act="testntfy" style="min-height:44px">Prova</button>
      <button class="btn" data-act="closemodal" style="min-height:40px">Chiudi</button></div></div>` : ""}
    ${modal === "new" ? `<div class="modal" data-act="closemodal"><div><h2 style="margin:0">Nuova lista</h2><p class="note" style="margin:0">Che giro è?</p>
      <button class="btn pri" data-act="new" data-tipo="ritiro" style="min-height:46px;font-size:15px;background:#17389a">Ritiro</button>
      <button class="btn pri" data-act="new" data-tipo="riconsegna" style="min-height:46px;font-size:15px;background:#3577e3">Riconsegna</button>
      <button class="btn" data-act="closemodal" style="min-height:40px">Annulla</button></div></div>` : ""}`;
};

const stopForm = (L, s) => { const items = s.i || [], lab = L.tipo === "riconsegna" ? "Da riconsegnare" : "Da ritirare"; return `<div class="form panel cf">
        <input class="full" data-f="n" value="${esc(s.n)}" placeholder="Nome / titolo del ${L.tipo === "riconsegna" ? "giro" : "ritiro"}" aria-label="Nome">
        <input class="full" data-f="a" value="${esc(s.a)}" placeholder="Indirizzo" aria-label="Indirizzo" autocomplete="street-address">
        <input data-f="ref" value="${esc(s.ref)}" placeholder="Referente" aria-label="Referente">
        <input data-f="p" value="${esc(s.p)}" placeholder="Telefono" aria-label="Telefono" inputmode="tel">
        <label>Apre<input type="time" data-f="open" value="${esc(s.open)}" step="300"></label>
        <label>Chiude<input type="time" data-f="close" value="${esc(s.close)}" step="300"></label>
        <label>Non prima delle<input type="time" data-f="fixed" value="${esc(s.fixed)}" step="300"></label>
        <label>Non dopo le<input type="time" data-f="by" value="${esc(s.by)}" step="300"></label>
        <label>Carico<select data-f="load">${[5, 10, 15, 20, 30, 45, 60].map(m => `<option value="${m}"${(+s.load || 15) === m ? " selected" : ""}>${m} min</option>`).join("")}</select></label>
        <label>Tragitto<div class="ro-field">${esc(s.travel)} min${s.gm ? " · Maps" : s.est ? " · stima" : ""}</div></label>
        <label class="full chk"><input type="checkbox" data-f="lock"${s.lock ? " checked" : ""}><span>Blocca posizione <span class="opt">· “Ottimizza giro” non la sposta</span></span></label>
        <textarea class="full" data-f="i" placeholder="${lab}: oggetti, quantità, note per il driver…" aria-label="${lab}">${esc(items.concat(s.note ? [s.note] : []).join("\n"))}</textarea>
        ${confirmDel === s.id ? `<div class="pair full" style="margin:0"><button class="btn" data-act="nodel">Annulla</button><button class="btn del" data-act="delstop" data-id="${esc(s.id)}">Sì, elimina</button></div>` : `<div class="pair full" style="margin:0"><button class="btn del" data-act="askdel" data-id="${esc(s.id)}">Elimina tappa</button><button class="btn pri" data-act="closestop">Fatto</button></div>`}</div>`; };

const inviteText = L => `Ti ho condiviso la lista "${L.titolo || "Senza titolo"}"${L.data ? " (" + giorno(L.data) + ")" : ""} su Ritiri & Consegne. Entra con la tua email (Google o link via email) e la trovi tra le tue liste:\n${BASE}?l=${L.id}`;
const listView = (L, driver) => {
  root.dataset.tipo = L.tipo === "riconsegna" ? "riconsegna" : "ritiro";
  const R = compute(L), n = doneCount(L);
  const li = L.stops.findIndex(s => s.id === L.lunch.after);
  const am = li >= 0 ? L.stops.slice(0, li + 1) : L.stops, pm = li >= 0 ? L.stops.slice(li) : [];
  const mapBtn = (lab, list, o) => list.length ? `<a target="_blank" rel="noopener" aria-label="Apri in Google Maps" href="${route(o, list.slice(0, -1).map(s => s.a), list[list.length - 1].a)}">${lab}</a>` : "";
  let h = driver ? `<div class="app">${LOGO}<b>Ritiri &amp; Consegne</b></div>` : header() + `<button class="back" data-act="home">‹ Le mie liste</button>`;
  h += `<div class="head"><div><span class="kind">${L.tipo === "riconsegna" ? "Riconsegna" : "Ritiro"}</span><h1>${esc(L.titolo || "Senza titolo")}</h1>${L.data ? `<div class="date">${esc(giorno(L.data))}</div>` : ""}
    <p class="sub">${L.driver ? esc(L.driver) + " · " : ""}${L.start.a ? "partenza " + esc(L.start.a) + " alle " + esc(L.start.time) : "primo arrivo alle " + (R.length ? fmt(R[0].arr) : esc(L.start.time))}</p></div>
    ${driver ? "" : `<div class="hbtn"><button class="spin${optBusy || mapsBusy ? " on" : ""}" data-act="optimize" title="Ottimizza giro" aria-label="Ottimizza il giro"${optBusy || mapsBusy ? " disabled" : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/></svg></button><button class="sq${menu ? " on" : ""}" data-act="menu" aria-label="${menu ? "Chiudi menu" : "Menu"}" aria-expanded="${menu}">${menu ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`}</button></div>`}</div>
    ${!driver && mapsMsg ? `<p class="note" style="margin:-6px 0 10px">${esc(mapsMsg)}</p>` : ""}`;
  const isOwner = !driver && user && L.owner === user.uid, team = L.team || [];
  if (!driver && !isOwner) h += `<p class="status" style="margin:-4px 0 12px">Condivisa con te da ${esc(L.ownerEmail || "un collega")}</p>`;
  if (!driver && menu) { const ml = (lab, list, o) => list.length ? `<a class="mi" target="_blank" rel="noopener" href="${route(o, list.slice(0, -1).map(s => s.a), list[list.length - 1].a)}">${NV}<span>${lab}</span></a>` : "";
    h += `<div class="menuback" data-act="menu"></div><div class="menu" role="menu">
      <button class="mi" data-act="share"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg><span><b>Condividi al driver</b><small>Link senza account</small></span></button>
      <button class="mi" data-act="team"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span><b>${isOwner ? "Colleghi" : "Colleghi"}</b><small>${team.length ? (isOwner ? `Condivisa con ${team.length}` : `Condivisa da ${esc((L.ownerEmail || "").split("@")[0])}`) : "Lavora sulla lista con un collega"}</small></span></button>
      ${pm.length > 1 ? ml("Giro mattina in Maps", L.start.a ? am : am.slice(1), L.start.a || (am[0] ? am[0].a : "")) + ml("Giro pomeriggio in Maps", pm, pm[0].a) : ml("Giro completo in Maps", L.start.a ? am : am.slice(1), L.start.a || (am[0] ? am[0].a : ""))}
      <button class="mi" data-act="gmaps"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><span><b>Ricalcola i tempi</b><small>Stesso ordine, traffico Google Maps</small></span></button>
      <button class="mi" data-act="mode"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-2.82-1.17l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3 13H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.17-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9.91 3.1V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.9 9.9H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg><span><b>Dati della lista</b><small>Titolo, giorno, driver, partenza, pranzo</small></span></button>
    </div>`; }
  h += `<div class="top">${driver ? `<div class="pair">${mapBtn(NV + (pm.length > 1 ? "Giro mattina" : "Giro completo in Maps"), L.start.a ? am : am.slice(1), L.start.a || (am[0] ? am[0].a : ""))}${pm.length > 1 ? mapBtn(NV + "Giro pomeriggio", pm, pm[0].a) : ""}</div>` : ""}
    <div class="count">${n} / ${L.stops.length} tappe fatte</div><div class="prog"><i style="width:${L.stops.length ? n / L.stops.length * 100 : 0}%"></i></div></div>`;


  h += `<ol>` + L.stops.map((s, i) => { const r = R[i], d = L.done[s.id], items = s.i || [];
    const wl = s.by ? `entro ${s.by}` : s.close ? `chiude ${s.close}` : (s.open && toM(s.open) > 720 ? `dalle ${s.open}` : (s.fixed ? `non prima ${s.fixed}` : ""));
    let x = `<li class="s${d ? " done" : ""}${driver ? "" : " mv"}" data-sid="${esc(s.id)}"><div class="t">${fmt(r.arr)}</div>${driver ? "" : `<span class="grip" aria-label="Tieni premuto per spostare" title="Trascina per spostare"><i></i><i></i><i></i><i></i><i></i><i></i></span>`}
      <div class="n"><span class="nm">${!driver && s.lock ? "🔒 " : ""}${esc(s.n || "Nuova tappa")}${s.ref ? `<span class="ref"> / ${esc(s.ref)}</span>` : ""}</span>${wl ? `<span class="w">${esc(wl)}</span>` : ""}</div><div class="a">${esc(s.a) || (driver ? "" : `<span style="color:var(--red)">Indirizzo mancante</span>`)}${s.note ? `<br><i>${esc(s.note)}</i>` : ""}</div>
      <div class="bar">${items.length ? `<details><summary>${L.tipo === "riconsegna" ? "Da riconsegnare" : "Da ritirare"}</summary><p class="itx">${items.map(esc).join("<br>")}</p></details>` : "<span></span>"}
      <div class="r">${s.p ? `<a href="tel:${esc(tel(s.p))}" aria-label="Chiama ${esc(s.p)}">${PH}<span class="lg">Chiama</span></a>` : "<span></span>"}<a href="${nav(s.a)}" target="_blank" rel="noopener" aria-label="Naviga">${NV}<span class="tx">Naviga</span></a>
      <button class="ok" data-act="done" data-id="${esc(s.id)}">${d ? "✓ " + esc(d) : "Fatto"}</button></div></div>`;
    if (!driver) {
      if (r.risk === "late") x += `<div class="flag late">Arriva alle ${fmt(r.arr)}, oltre il limite delle ${fmt(r.c)}</div>`;
      else if (r.risk === "tight") x += `<div class="flag tight">Solo ${r.c - r.arr} min prima della chiusura</div>`;
      if (edit && r.wait > 0) x += `<div class="flag wait">Attende ${r.wait} min l'apertura o l'orario fissato</div>`;
    }
    x += `</li>`;
    if (r.lunch) x += `<li class="lunch">Pausa pranzo ${fmt(r.lunch[0])}–${fmt(r.lunch[1])}${L.lunch.where ? " · " + esc(L.lunch.where) : (L.stops.find(x => x.id === L.lunch.after) ? " · in zona " + esc(L.stops.find(x => x.id === L.lunch.after).n) : "")}</li>`;
    return x; }).join("") + `</ol>`;
  if (!driver) h += `<button class="addbig" data-act="addask">+ Aggiungi tappa</button>`;
  if (!L.stops.length) h += `<div class="empty">Lista vuota${driver ? "" : ": aggiungi la prima tappa"}.</div>`;
  if (R.length) h += `<p class="ro">Fine giro prevista verso le ${fmt(R[R.length - 1].arr + (+L.stops[L.stops.length - 1].load || 15))}.${driver ? " La pagina si aggiorna da sola: le spunte arrivano subito al producer." : ""}</p>`;
  if (!driver && L.stops.length) h += L.chiusa
    ? `<div class="closed"><b><svg style="width:20px;height:20px;vertical-align:-4px;margin-right:4px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Lista completata</b>${n < L.stops.length ? `<span>${L.stops.length - n} tappe non segnate dal driver</span>` : ""}<button class="btn w-auto" data-act="reopen">Riapri</button></div>`
    : (n < L.stops.length ? (confirmDel === "CLOSE" ? `<div class="pair" style="margin-top:18px"><button class="btn" data-act="nodel">Annulla</button><button class="btn" data-act="close-list" style="background:var(--ok);color:#fff">Sì, è completata</button></div>`
      : `<button class="btn closebtn" data-act="askclose"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Segna lista come completata</button>`) : "");
  if (!driver && L.tipo !== "riconsegna" && L.stops.length) { const rc = lists.find(x => x.da === L.id);
    h += rc ? `<button class="btn rcbtn" data-act="open" data-id="${esc(rc.id)}">${NV}Apri le riconsegne</button>` : `<button class="btn rcbtn" data-act="mkrc">${NV}Crea la lista delle riconsegne</button>`; }
  if (modal === "doc") {
    h += `<div class="modal" data-act="closemodal"><div style="max-height:86vh;overflow:auto"><h2 style="margin:0">Da documento</h2>
      ${docState.busy ? `<p class="note" style="margin:0">Sto leggendo ${esc(docState.names)}…</p>` : docState.err ? `<p class="note" style="margin:0;color:var(--red)">${esc(docState.err)}</p>` :
      `<p class="note" style="margin:0">${docState.found.length ? "Controlla e togli la spunta a quello che non serve: potrai correggere tutto dopo." : "Non ho trovato indirizzi nel documento."}</p>
      ${docState.found.map((x, k) => `<label class="found"><input type="checkbox" data-k="${k}" ${x.sel ? "checked" : ""}><span><b>${esc(x.n)}</b><br>${esc(x.a)}${x.p ? " · " + esc(x.p) : ""}${x.e ? " · " + esc(x.e) : ""}${x.i && x.i.length ? `<br>${esc(x.i.join(", "))}` : ""}${x.open || x.close ? `<br>orari ${esc(x.open || "")}–${esc(x.close || "")}` : ""}${x.note ? `<br><i>${esc(x.note)}</i>` : ""}</span></label>`).join("")}
      ${docState.found.length ? `<button class="btn pri" data-act="docadd" style="min-height:46px">Aggiungi alla lista</button>` : ""}`}
      <button class="btn" data-act="closemodal" style="min-height:40px">${docState.busy ? "Annulla" : "Chiudi"}</button></div></div>`; }
  if (!driver && edit) {
    h += `<div class="modal" data-act="closeedit"><div class="sheet"><div class="sheethead"><b>Dati della lista</b><button class="x" data-act="closeedit" aria-label="Chiudi">✕</button></div><p class="status" style="margin:0">${esc(status || "Le modifiche si salvano da sole e il driver le vede subito.")} ${undo.length ? `<button class="btn w-auto" style="display:inline-flex;min-height:30px;margin-left:6px" data-act="undo">Annulla ultima</button>` : ""}</p>
    <div class="panel">
      <label class="full">Titolo<input data-g="titolo" value="${esc(L.titolo)}"></label>
      <label>Giorno<input type="date" data-g="data" value="${esc(L.data || "")}"></label>
      <label>Driver<input data-g="driver" value="${esc(L.driver)}" placeholder="Nome"></label>
      <label>Partenza<input type="time" data-g="start.time" value="${esc(L.start.time)}" step="300"></label>
      <label>Fine giro<div class="ro-field">${R.length ? fmt(R[R.length - 1].arr + (+L.stops[L.stops.length - 1].load || 15)) : "—"}</div></label>
      <label class="full"><span>Indirizzo di partenza <span class="opt">· facoltativo</span></span><input data-g="start.a" value="${esc(L.start.a)}" placeholder="Se vuoto, si parte dalla prima tappa"></label>
      <label>Pausa pranzo dopo<select data-g="lunch.after"><option value="">Nessuna</option>${L.stops.map(s => `<option value="${esc(s.id)}"${s.id === L.lunch.after ? " selected" : ""}>${esc(s.n)}</option>`).join("")}</select></label>
      <label>Durata pausa<select data-g="lunch.dur">${[30, 45, 60, 75, 90].map(m => `<option value="${m}"${+L.lunch.dur === m ? " selected" : ""}>${m} min</option>`).join("")}</select></label>
    </div>
    ${isOwner ? `<div class="tools" style="margin:6px 0 0">${confirmDel === "LIST" ? `<button class="btn del" data-act="dellist">Sì, elimina la lista</button><button class="btn" data-act="nodel">No</button>` : `<button class="btn del" data-act="askdellist">Elimina lista</button>`}</div>` : ""}
    <button class="btn pri" data-act="closeedit" style="min-height:44px">Fatto</button></div></div>`;
  }
  if (modal === "addask") h += `<div class="modal" data-act="closemodal"><div><h2 style="margin:0">Aggiungi tappa</h2>
      <button class="btn pri" data-act="add" data-i="${L.stops.length - 1}" style="min-height:46px;font-size:15px">Scrivi a mano</button>
      <button class="btn" data-act="ocr" style="min-height:46px;font-size:15px;border:1.5px solid var(--blue);color:var(--blue)">Da foto o screenshot</button>
      <p class="note" style="margin:0;text-align:center">Dalla foto leggo telefono, indirizzo e testo: poi controlli tu.</p>
      <button class="btn" data-act="closemodal" style="min-height:38px">Annulla</button></div></div>`;
  if (modal === "ocr") h += `<div class="modal"><div style="text-align:center;gap:10px"><b>Leggo la foto…</b><p class="note" style="margin:0">${esc(ocrMsg)}</p><div class="prog"><i style="width:${ocrPct}%"></i></div></div></div>`;
  if (modal === "opt" && optPlan) { const P = optPlan, byId = Object.fromEntries(L.stops.map(s => [s.id, s])), diff = P.endBefore - P.end;
    h += `<div class="modal" data-act="closemodal"><div class="sheet"><div class="sheethead"><b>Giro ottimizzato</b><button class="x" data-act="closemodal" aria-label="Chiudi">✕</button></div>
      <p class="note" style="margin:0">${P.same ? "L'ordine attuale è già il migliore." : `Fine giro alle <b>${fmt(P.end)}</b>${diff > 0 ? ` · ${diff} min prima di adesso` : ""}.`}${P.late ? ` <span style="color:var(--red)">Attenzione: ${P.late} min oltre gli orari di chiusura.</span>` : P.lateBefore ? " Ora tutte le tappe rispettano gli orari." : ""}</p>
      <ol class="optlist">${P.ids.map((id, i) => `<li><span>${i + 1}</span>${esc(byId[id] ? byId[id].n : "")}${byId[id] && (byId[id].lock || L.done[id]) ? ` <small>${L.done[id] ? "fatta" : "bloccata"}</small>` : ""}</li>`).join("")}</ol>
      <p class="note" style="margin:0">Tappe già fatte, bloccate o senza indirizzo restano al loro posto.</p>
      <div class="pair" style="margin:0"><button class="btn" data-act="closemodal">Annulla</button><button class="btn pri" data-act="applyopt">${P.same ? "Aggiorna i tempi" : "Applica"}</button></div></div></div>`; }
  if (modal === "stop") { const st = L.stops.find(x => x.id === openForm);
    if (st) h += `<div class="modal" data-act="closemodal"><div class="sheet"><div class="sheethead"><b>Tappa ${L.stops.indexOf(st) + 1}</b><button class="x" data-act="closestop" aria-label="Chiudi">✕</button></div>${stopForm(L, st)}</div></div>`; }
  if (modal === "team") {
    h += `<div class="modal" data-act="closemodal"><div><h2 style="margin:0">Colleghi su questa lista</h2>
      <p class="note" style="margin:0">Chi aggiungi la trova nelle sue liste quando entra con quell'email: la vedete e modificate entrambi, e a tutti e due arrivano i popup del driver.</p>
      <div class="team"><div><b>${esc(L.ownerEmail || "")}</b> <span class="note">proprietario</span></div>${team.map(m => `<div>${esc(m)}${isOwner ? `<button class="btn w-auto" data-act="rmteam" data-em="${esc(m)}" aria-label="Togli ${esc(m)}">Togli</button>` : ""}</div>`).join("")}</div>
      ${isOwner ? `<label>Email del collega<input id="tm" type="email" placeholder="nome@courage.it" autocomplete="off"></label>
      <button class="btn pri" data-act="addteam" style="min-height:44px">Aggiungi</button><p class="note" id="tmerr" style="margin:0"></p>` : `<p class="note" style="margin:0">Solo il proprietario può aggiungere o togliere colleghi.</p>`}
      ${team.length ? `<div class="invite"><b>Manda il link al collega</b><span class="note">Apre l'app direttamente su questa lista: deve entrare con l'email che hai aggiunto.</span>
        <div class="pair" style="margin:0">${navigator.share ? `<button class="btn" data-act="teamshare">Condividi…</button>` : `<a class="btn" href="mailto:${esc(team.join(","))}?subject=${enc("Lista " + (L.titolo || "") + " su Ritiri & Consegne")}&body=${enc(inviteText(L))}">Invia email</a>`}<button class="btn" data-act="teamcopy">Copia link</button></div>
        <a class="btn" href="https://wa.me/?text=${enc(inviteText(L))}" target="_blank" rel="noopener" style="min-height:40px">Invia con WhatsApp</a></div>` : ""}
      <button class="btn" data-act="closemodal" style="min-height:40px">Chiudi</button></div></div>`; }
  if (modal === "share") { const link = BASE + "?g=" + L.id;
    h += `<div class="modal" data-act="closemodal"><div><h2 style="margin:0">Link per ${esc(L.driver || "il driver")}</h2>
      <p class="note" style="margin:0">Il driver apre il link, vede il giro aggiornato e segna “Fatto”. Non serve nessun account. Chi ha il link può vedere la lista.</p>
      <div class="link">${esc(link)}</div>
      ${navigator.share ? `<button class="btn pri" data-act="sharenative" style="min-height:44px">Condividi…</button>` : ""}
      <button class="btn${navigator.share ? "" : " pri"}" data-act="copy" style="min-height:44px">Copia link</button>
      <a class="btn" href="https://wa.me/?text=${enc((L.titolo || "Giro") + " — " + giorno(L.data) + "\n" + link)}" target="_blank" rel="noopener" style="min-height:44px">Invia con WhatsApp</a>
      <button class="btn" data-act="closemodal" style="min-height:40px">Chiudi</button></div></div>`; }
  root.innerHTML = h;
  const mb = root.querySelector("[data-act=menu].sq"), mn = root.querySelector(".menu");
  if (mb && mn) { const r = mb.getBoundingClientRect(); mn.style.position = "fixed"; mn.style.top = (r.bottom + 8) + "px"; mn.style.right = Math.max(8, innerWidth - r.right) + "px"; }
};

const render = () => {
  if (drag && drag.on) return;
  const ae = document.activeElement;
  if (ae && root.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.dataset && (ae.dataset.f || ae.dataset.g)) { pendingRender = true; return; }
  pendingRender = false;
  if (DRIVER) return cur ? listView(cur, true) : null;
  if (!user) return loginView();
  if (meStato !== "ok") { root.dataset.tipo = ""; root.innerHTML = header(true) + (meStato == null ? `<p class="sub">Caricamento…</p>` : meStato === "no"
    ? `<div class="group" style="padding:18px"><b>Accesso non consentito</b><p class="note" style="margin:6px 0 0">Per informazioni contatta chi ti ha mandato il link.</p></div>`
    : `<div class="group" style="padding:18px;display:grid;gap:6px"><b style="font-size:17px">Richiesta inviata ✓</b><p class="note" style="margin:0">Hai effettuato l'accesso come <b>${esc(user.email || "")}</b>. Appena la tua richiesta viene approvata l'app si apre da sola: puoi lasciare questa pagina aperta.</p></div>`); return; }
  if (curId) { cur = lists.find(L => L.id === curId) || cur; if (cur && cur.id === curId) return listView(cur, false); return root.innerHTML = header() + `<p class="sub">Apro la lista…</p>`; }
  homeView();
};
document.addEventListener("focusout", () => setTimeout(() => { if (pendingRender) render(); }, 0));

// ---------- azioni ----------
root.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return; const a = b.dataset.act;
  const L = cur;
  switch (a) {
    case "done": e.preventDefault(); return toggleDone(L, b.dataset.id);
    case "logout": e.preventDefault(); await F.signOut(F.auth); try { location.href = location.pathname; } catch (er) {} return;
    case "google": try { await F.signInWithPopup(F.auth, new F.GoogleAuthProvider()); } catch (er) {
        if (/popup|cancel/i.test(er.code || "")) { try { await F.signInWithRedirect(F.auth, new F.GoogleAuthProvider()); } catch (e2) { $("lerr").textContent = e2.message; } }
        else $("lerr").textContent = er.message; } return;
    case "emaillink": { const em = $("em").value.trim(); if (!/.+@.+\..+/.test(em)) { $("lerr").textContent = "Scrivi un'email valida"; return; }
        try { await F.sendSignInLinkToEmail(F.auth, em, { url: location.origin + location.pathname, handleCodeInApp: true });
          localStorage.setItem("rc-email", em); localStorage.setItem("rc-email-sent", em); loginView(); }
        catch (er) { $("lerr").textContent = er.message; } return; }
    case "notif": try { await Notification.requestPermission(); } catch (er) {} return render();
    case "newask": modal = "new"; return render();
    case "new": { modal = ""; const tipo = b.dataset.tipo; const ref = await F.addDoc(F.collection(F.db, "liste"), { owner: user.uid, ownerEmail: user.email || "", ownerName: user.displayName || "", tipo, titolo: tipo === "riconsegna" ? "Riconsegne" : "Ritiri", data: oggi(), driver: "", start: { a: "", time: "09:00" }, lunch: { after: "", dur: 45, where: "" }, stops: [], done: {}, creato: F.serverTimestamp(), aggiornato: F.serverTimestamp() });
        edit = true; return go(ref.id); }
    case "open": edit = false; return go(b.dataset.id);
    case "home": edit = false; return go(null);
    case "mode": menu = false; edit = !edit; openForm = null; confirmDel = null; status = ""; return render();
    case "share": menu = false; modal = "share"; return render();
    case "closemodal": if (b.classList.contains("modal") && e.target !== b) return; modal = ""; openForm = null; confirmDel = null; return render();
    case "menu": menu = !menu; return render();
    case "addask": modal = "addask"; return render();
    case "ocr": { modal = ""; render(); let fi = $("ocrin"); if (!fi) { fi = document.createElement("input"); fi.type = "file"; fi.accept = "image/*"; fi.id = "ocrin"; fi.hidden = true; document.body.appendChild(fi); fi.addEventListener("change", () => { if (fi.files[0]) ocrPhoto(fi.files[0]); }); } fi.value = ""; fi.click(); return; }
    case "closeedit": if (b.classList.contains("modal") && e.target !== b) return; edit = false; confirmDel = null; status = ""; return render();
    case "closestop": modal = ""; openForm = null; confirmDel = null; return render();
    case "openstop": openForm = b.dataset.sid; confirmDel = null; modal = "stop"; return render();
    case "delstop": { snap(); const k = L.stops.findIndex(x => x.id === b.dataset.id); if (k < 0) return; const gone = L.stops.splice(k, 1)[0]; if (L.stops[k]) L.stops[k].travel = null;
        if (L.lunch.after === gone.id) L.lunch.after = ""; modal = ""; openForm = null; confirmDel = null; render(); save(); return; }
    case "copy": { const link = BASE + "?g=" + L.id; try { await navigator.clipboard.writeText(link); b.textContent = "Copiato ✓"; } catch (er) { prompt("Copia il link", link); } return; }
    case "sharenative": try { await navigator.share({ title: L.titolo, text: `${L.titolo} — ${giorno(L.data)}`, url: BASE + "?g=" + L.id }); } catch (er) {} return;
    case "mkrc": { const c = JSON.parse(JSON.stringify(L)); delete c.id; c.stops.forEach(s => { delete s.est; });
        const t = (L.titolo || "").replace(/^ritir[oi]\s*/i, "").trim();
        const ref = await F.addDoc(F.collection(F.db, "liste"), { ...c, owner: user.uid, tipo: "riconsegna", da: L.id, ownerEmail: user.email || "", ownerName: user.displayName || "", team: [...new Set((L.team || []).concat(L.ownerEmail ? [L.ownerEmail.toLowerCase()] : []))].filter(x => x !== (user.email || "").toLowerCase()), titolo: "Riconsegne" + (t ? " " + t : ""), data: "", done: {}, creato: F.serverTimestamp(), aggiornato: F.serverTimestamp() });
        edit = true; status = "Riconsegne create dal ritiro: togli, modifica o aggiungi le tappe e imposta il giorno."; return go(ref.id, true); }
    case "team": menu = false; modal = "team"; return render();
    case "ntfy": modal = "ntfy"; render(); await ensureTopic(); return render();
    case "copytopic": try { await navigator.clipboard.writeText(myTopic); b.textContent = "Copiato ✓"; } catch (er) { prompt("Copia il codice", myTopic); } return;
    case "testntfy": ring([await ensureTopic()], "✓ Prova riuscita", "Da ora ricevi qui gli avvisi del driver", "white_check_mark"); b.textContent = "Inviata: controlla il telefono"; return;
    case "gmaps": menu = false; return mapsTimes(L);
    case "doc": { modal = ""; render(); const fi = $("docin"); fi.value = ""; fi.accept = b.dataset.kind === "pdf" ? "application/pdf,.pdf" : "image/*"; fi.click(); return; }
    case "docadd": { snap(); const add = docState.found.filter(x => x.sel).map(x => ({ id: uid(), n: x.n || "Tappa", a: x.a || "", p: x.p || "", e: x.e || "", note: x.note || "", i: x.i || [], open: x.open || "", close: x.close || "", fixed: "", load: 15, travel: null, lat: null, lng: null }));
        L.stops.push(...add); modal = ""; render(); save();
        for (const s of add) await geocode(s); L.stops.forEach(s => { if (s.est) s.travel = null; }); render(); save(); return; }
    case "addteam": { const inp = $("tm"), em = (inp.value || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { $("tmerr").textContent = "Scrivi un'email valida"; return; }
        if (em === (user.email || "").toLowerCase()) { $("tmerr").textContent = "Questa è la tua email"; return; }
        const team = [...new Set((L.team || []).concat(em))]; L.team = team;
        try { await F.updateDoc(F.doc(F.db, "liste", L.id), { team }); } catch (er) { $("tmerr").textContent = er.message; return; }
        return render(); }
    case "approve": case "deny": try { await F.updateDoc(F.doc(F.db, "utenti", b.dataset.uid), { stato: a === "approve" ? "ok" : "no" }); } catch (er) { pop("Non riuscito", er.message, "undo"); } return;
    case "invite": { const text = "Ti invito su Ritiri & Consegne, l'app per i giri di ritiri e riconsegne con i driver. Entra con la tua email: appena ti approvo puoi creare le tue liste.";
        try { if (navigator.share) { await navigator.share({ title: "Ritiri & Consegne", text, url: BASE }); return; } } catch (er) { return; }
        try { await navigator.clipboard.writeText(text + "\n" + BASE); pop("Link copiato", "✓ Incollalo dove vuoi"); } catch (er) { prompt("Copia il link", BASE); } return; }
    case "optimize": menu = false; return optimize(L);
    case "applyopt": return applyOpt(L);
    case "teamcopy": try { await navigator.clipboard.writeText(BASE + "?l=" + L.id); b.textContent = "Copiato ✓"; } catch (er) { prompt("Copia il link", BASE + "?l=" + L.id); } return;
    case "teamshare": try { await navigator.share({ title: "Ritiri & Consegne", text: inviteText(L) }); } catch (er) {} return;
    case "rmteam": { const team = (L.team || []).filter(x => x !== b.dataset.em); L.team = team;
        await F.updateDoc(F.doc(F.db, "liste", L.id), { team }); return render(); }
    case "askclose": confirmDel = "CLOSE"; return render();
    case "close-list": confirmDel = null; L.chiusa = true; render(); try { await F.updateDoc(F.doc(F.db, "liste", L.id), { chiusa: true }); } catch (er) { pop("Non salvato", er.message, "undo"); } return;
    case "reopen": L.chiusa = false; render(); try { await F.updateDoc(F.doc(F.db, "liste", L.id), { chiusa: false }); } catch (er) { pop("Non salvato", er.message, "undo"); } return;
    case "askdellist": confirmDel = "LIST"; return render();
    case "dellist": await F.deleteDoc(F.doc(F.db, "liste", L.id)); edit = false; return go(null);
    case "undo": if (undo.length) { const u = JSON.parse(undo.pop()); FIELDS.forEach(f => L[f] = u[f]); render(); save(); } return;
    case "add": { snap(); const i = +b.dataset.i, s = { id: uid(), n: "", a: "", p: "", i: [], open: "", close: "", fixed: "", load: 15, travel: null, lat: null, lng: null };
        L.stops.splice(i + 1, 0, s); if (L.stops[i + 2]) L.stops[i + 2].travel = null; openForm = s.id; modal = "stop"; confirmDel = null; render(); save(); return; }
    case "form": openForm = openForm === b.dataset.id ? null : b.dataset.id; return render();
    case "close": openForm = null; return render();
    case "up": case "down": { const i = +b.dataset.i, j = a === "up" ? i - 1 : i + 1; if (j < 0 || j >= L.stops.length) return;
        snap(); [L.stops[i], L.stops[j]] = [L.stops[j], L.stops[i]];
        [i, j, i + 1, j + 1].forEach(k => { if (L.stops[k]) L.stops[k].travel = null; }); render(); save(); return; }
    case "askdel": confirmDel = b.dataset.id; return render();
    case "nodel": confirmDel = null; return render();
    case "del": { snap(); const i = +b.dataset.i, gone = L.stops.splice(i, 1)[0]; if (L.stops[i]) L.stops[i].travel = null;
        if (L.lunch.after === gone.id) L.lunch.after = ""; confirmDel = null; render(); save(); return; }
  }
});

// ---------- lettura documenti con Gemini (Firebase AI Logic) ----------
const MODELS = window.RC_MODELS || ["gemini-flash-latest", "gemini-3-flash", "gemini-2.5-flash", "gemini-2.0-flash"];
const toPart = f => new Promise((ok, ko) => {
  const r = new FileReader(); r.onerror = () => ko(new Error("File non leggibile"));
  if (f.type.startsWith("image/")) {
    r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement("canvas");
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      ok({ inlineData: { mimeType: "image/jpeg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] } }); }; im.onerror = () => ko(new Error("Immagine non leggibile")); im.src = r.result; };
  } else r.onload = () => ok({ inlineData: { mimeType: f.type || "application/pdf", data: String(r.result).split(",")[1] } });
  r.readAsDataURL(f); });
const readDocs = async (files, tipo) => {
  if (window.RC_FAKE_AI) return window.RC_FAKE_AI(files);
  const parts = await Promise.all([...files].map(toPart));
  const S = F.Schema, schema = S.object({ properties: { tappe: S.array({ items: S.object({ properties: {
    n: S.string({ description: "nome del fornitore, negozio o persona" }), a: S.string({ description: "indirizzo completo con città" }),
    p: S.string({ description: "telefono" }), e: S.string({ description: "email" }), i: S.array({ items: S.string(), description: "oggetti da " + (tipo === "riconsegna" ? "riconsegnare" : "ritirare") }),
    open: S.string({ description: "apertura HH:MM" }), close: S.string({ description: "chiusura HH:MM" }), note: S.string({ description: "numero ordine, citofono, referente o altre indicazioni utili al driver" }) },
    optionalProperties: ["p", "e", "i", "open", "close", "note"] }) }) } });
  const prompt = `Sei l'assistente di un producer video a Milano. Dal documento (ordine, preventivo, conferma noleggio, mail o foto) estrai le tappe per il driver che deve fare ${tipo === "riconsegna" ? "le riconsegne" : "i ritiri"}: per ogni indirizzo dove andare, nome, indirizzo completo, telefono, email, oggetti, orari e note utili. Ignora l'indirizzo di fatturazione e quello del cliente (Courage) se non è un luogo dove andare. Non inventare dati: lascia vuoto ciò che manca. Scrivi in italiano.`;
  const ai = F.getAI(F.app, { backend: new F.GoogleAIBackend() }); let last;
  for (const m of MODELS) {
    try { const model = F.getGenerativeModel(ai, { model: m, generationConfig: { responseMimeType: "application/json", responseSchema: schema } });
      const r = await model.generateContent([prompt, ...parts]); const j = JSON.parse(r.response.text()); window.RC_MODELS = [m]; return j.tappe || []; }
    catch (e) { last = e; if (!/not found|404|unsupported|not supported|invalid model|model/i.test(e.message || "")) break; }
  }
  throw last;
};
root.addEventListener("change", async e => {
  if (e.target.id !== "docin" || !e.target.files.length) return;
  handleDocs([...e.target.files]);
});
document.addEventListener("paste", e => {
  if (!cur || DRIVER || !user || (modal && modal !== "addask")) return;
  const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => f.type.startsWith("image/") || f.type === "application/pdf");
  if (!files.length) return; e.preventDefault(); handleDocs(files);
});
const handleDocs = async files => { Object.assign(docState, { busy: true, err: "", found: [], names: files.map(f => f.name).join(", ") }); modal = "doc"; render();
  try { docState.found = (await readDocs(files, cur.tipo)).map(x => ({ ...x, sel: true })); }
  catch (er) { docState.err = /AI Logic|firebasevertexai|PERMISSION|403|API has not been used/i.test(er.message || "") ? "La lettura dei documenti non è riuscita: " + (er.message || er) : "Non sono riuscito a leggere il documento: " + (er.message || er); }
  docState.busy = false; if (modal === "doc") render();
};
root.addEventListener("toggle", e => { const d = e.target; if (d.dataset && d.dataset.sec) try { localStorage.setItem("rc-sec-" + d.dataset.sec, d.open ? "1" : "0"); } catch (er) {} }, true);
root.addEventListener("click", e => { const c = e.target.closest(".found input"); if (c) docState.found[+c.dataset.k].sel = c.checked; });

// ---------- tempi reali con Google Maps (Routes API, traffico all'ora prevista) ----------
const routeMin = async (from, to, when) => {
  if (window.RC_FAKE_MAPS) return window.RC_FAKE_MAPS(from, to, when);
  const key = (window.FIREBASE_CONFIG || {}).mapsKey; if (!key) throw new Error("Manca la chiave di Google Maps");
  const body = { origin: { address: from }, destination: { address: to }, travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", languageCode: "it", regionCode: "IT" };
  if (when && when > Date.now() + 60000) body.departureTime = new Date(when).toISOString();
  const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || "Google Maps non risponde");
  const d = j.routes && j.routes[0] && j.routes[0].duration; if (!d) throw new Error(`Percorso non trovato: ${to}`);
  return Math.max(1, Math.round(parseInt(d) / 60));
};
const mapsTimes = async L => {
  mapsBusy = true; mapsMsg = "Calcolo i tragitti con Google Maps…"; render(); snap();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(L.data || ""), day = m ? [+m[1], +m[2] - 1, +m[3]] : null;
  try {
    for (let i = 0; i < L.stops.length; i++) {
      const s = L.stops[i], prev = i ? L.stops[i - 1].a : L.start.a; if (!prev || !s.a) { if (!i && !L.start.a) { s.travel = 0; delete s.est; } continue; }
      const R = compute(L), dep = i ? R[i - 1].arr + (+L.stops[i - 1].load || 15) + (R[i - 1].lunch ? +L.lunch.dur || 0 : 0) : toM(L.start.time) ?? 540;
      const when = day ? new Date(day[0], day[1], day[2], Math.floor(dep / 60), dep % 60).getTime() : null;
      s.travel = await routeMin(prev, s.a, when); delete s.est; s.gm = true;
      mapsMsg = `Google Maps: ${i + 1} di ${L.stops.length}…`; render();
    }
    mapsMsg = "Tempi aggiornati con Google Maps (traffico all'ora prevista).";
  } catch (e) { mapsMsg = "Google Maps: " + e.message; }
  mapsBusy = false; render(); save(); clearTimeout(mapsT); mapsT = setTimeout(() => { mapsMsg = ""; render(); }, 10000);
};

// ---------- tieni premuto e trascina per spostare una tappa (solo producer) ----------
const drag = { t: null, t0: null, el: null, x: 0, y: 0, cy: 0, sy: 0, on: false, scr: null, to: -1, line: null };
const cards = () => [...root.querySelectorAll("li.s[data-sid]")];
const dragEnd = commit => {
  clearTimeout(drag.t); clearTimeout(drag.t0); clearInterval(drag.scr);
  const el = drag.el; if (el) el.classList.remove("pressing");
  if (!drag.on) { drag.el = null; return; }
  drag.on = false; drag.el = null; drag.justDropped = true; setTimeout(() => drag.justDropped = false, 300); if (drag.line) { drag.line.remove(); drag.line = null; }
  el.classList.remove("dragging"); el.style.transform = ""; document.body.classList.remove("dragmode");
  const L = cur; if (!commit || !L) return render();
  const ids = L.stops.map(x => x.id), from = ids.indexOf(el.dataset.sid); let to = drag.to;
  if (from < 0 || to < 0 || to === from || to === from + 1) return render();
  snap(); const prevOf = {}; L.stops.forEach((x, i) => prevOf[x.id] = i ? L.stops[i - 1].id : null);
  const [m] = L.stops.splice(from, 1); if (to > from) to--; L.stops.splice(to, 0, m);
  L.stops.forEach((x, i) => { if ((i ? L.stops[i - 1].id : null) !== prevOf[x.id]) { x.travel = null; delete x.gm; } });
  if (L.stops[0] && !L.start.a) { L.stops[0].travel = 0; delete L.stops[0].est; }
  render(); save();
  try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
};
const dragMove = () => {
  const el = drag.el; el.style.transform = `translateY(${drag.cy - drag.y + (scrollY - drag.sy)}px) scale(1.02)`;
  const list = cards(), others = list.filter(x => x !== el);
  let to = list.length;
  for (const it of others) { const r = it.getBoundingClientRect(); if (drag.cy < r.top + r.height / 2) { to = list.indexOf(it); break; } }
  if (to === drag.to) return; drag.to = to;
  if (!drag.line) { drag.line = document.createElement("li"); drag.line.className = "dropline"; }
  const fromI = list.indexOf(el), same = to === fromI || to === fromI + 1;
  drag.line.classList.toggle("same", same);
  if (to < list.length) list[to].before(drag.line); else list[list.length - 1].after(drag.line);
  try { navigator.vibrate && navigator.vibrate(5); } catch (e) {}
};
root.addEventListener("click", e => {
  if (DRIVER || drag.justDropped) return;
  const li = e.target.closest("li.s.mv"); if (!li || e.target.closest("a,button,summary,details,input,select,textarea,.grip")) return;
  openForm = li.dataset.sid; confirmDel = null; modal = "stop"; render();
});
root.addEventListener("pointerdown", e => {
  const li = e.target.closest("li.s.mv"); if (!li || DRIVER || e.button > 0 || e.target.closest("a,button,input,textarea,select,summary,label,.form")) return;
  drag.el = li; drag.x = e.clientX; drag.y = drag.cy = e.clientY; drag.to = -1;
  const quick = !!e.target.closest(".grip"); if (quick) e.preventDefault();
  drag.t0 = setTimeout(() => li.classList.add("pressing"), quick ? 0 : 120);
  drag.t = setTimeout(() => {
    if (!drag.el) return; drag.on = true; drag.sy = scrollY; li.classList.remove("pressing"); li.classList.add("dragging"); document.body.classList.add("dragmode");
    try { navigator.vibrate && navigator.vibrate(30); } catch (er) {}
    dragMove();
    drag.scr = setInterval(() => { const h = innerHeight; if (drag.cy < 80) { scrollBy(0, -14); dragMove(); } else if (drag.cy > h - 80) { scrollBy(0, 14); dragMove(); } }, 30);
  }, quick ? 60 : 320);
});
addEventListener("pointermove", e => {
  if (!drag.el) return;
  if (!drag.on) { if (Math.abs(e.clientX - drag.x) > 10 || Math.abs(e.clientY - drag.y) > 10) dragEnd(false); return; }
  e.preventDefault(); drag.cy = e.clientY; dragMove();
}, { passive: false });
addEventListener("touchmove", e => { if (drag.on) e.preventDefault(); }, { passive: false });
addEventListener("pointerup", () => { if (drag.el) dragEnd(true); });
addEventListener("pointercancel", () => { if (drag.el) dragEnd(drag.on); });
addEventListener("contextmenu", e => { if (drag.el || e.target.closest("li.s.mv")) e.preventDefault(); });

// ---------- ottimizza giro: ordine migliore con tempi Google Maps, aperture, chiusure e vincoli ----------
const matrixMin = async (pts, when) => {
  const n = pts.length, M = pts.map(() => pts.map(() => 0));
  const key = (window.FIREBASE_CONFIG || {}).mapsKey;
  if (window.RC_FAKE_MAPS || !key) { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) M[i][j] = est(pts[i], pts[j]); return M; }
  const body = { origins: pts.map(p => ({ waypoint: { address: p.a } })), destinations: pts.map(p => ({ waypoint: { address: p.a } })), travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", languageCode: "it", regionCode: "IT" };
  if (when && when > Date.now() + 60000) body.departureTime = new Date(when).toISOString();
  const r = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "originIndex,destinationIndex,duration,condition" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || (j[0] && j[0].error && j[0].error.message) || "Google Maps non risponde");
  for (const e of j) { if (e.originIndex == null || e.destinationIndex == null) continue;
    M[e.originIndex][e.destinationIndex] = e.duration ? Math.max(1, Math.round(parseInt(e.duration) / 60)) : (e.originIndex === e.destinationIndex ? 0 : 999); }
  return M;
};
const simulate = (L, order, M, hasStart) => {
  let t = toM(L.start.time) ?? 540, prev = hasStart ? 0 : null, late = 0, legs = [];
  order.forEach((s, k) => {
    const leg = s._mi == null || prev == null ? (k === 0 && !hasStart ? 0 : (s._mi == null ? (+s.travel || 15) : 15)) : M[prev][s._mi];
    t += leg; legs.push(leg);
    const lim = Math.max(toM(s.open) ?? 0, toM(s.fixed) ?? 0); if (t < lim) t = lim;
    const cs = [toM(s.close), toM(s.by)].filter(v => v != null); if (cs.length && t > Math.min(...cs)) late += t - Math.min(...cs);
    t += +s.load || 15; if (L.lunch.after === s.id) t += +L.lunch.dur || 0;
    if (s._mi != null) prev = s._mi;
  });
  return { end: t, late, legs, cost: t + late * 1000 };
};
const optimize = async L => {
  if (L.stops.length < 3) { mapsMsg = "Servono almeno 3 tappe per ottimizzare il giro."; return render(); }
  optBusy = true; mapsMsg = "Calcolo il giro migliore con Google Maps…"; render();
  try {
    const hasStart = !!L.start.a, pts = [];
    if (hasStart) { if (!L.start.lat) await geocode(L.start); pts.push(L.start); }
    const stops = L.stops.map(s => ({ ...s }));
    for (const s of stops) { if (s.a) { if (!s.lat && (window.RC_FAKE_MAPS || !(window.FIREBASE_CONFIG || {}).mapsKey)) await geocode(s); s._mi = pts.length; pts.push(s); } else s._mi = null; }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(L.data || ""), st = toM(L.start.time) ?? 540;
    const when = m ? new Date(+m[1], +m[2] - 1, +m[3], Math.floor(st / 60), st % 60).getTime() : null;
    const M = await matrixMin(pts, when);
    // tappe ferme: già fatte, bloccate o senza indirizzo
    const fixedAt = stops.map(s => !!(L.done[s.id] || s.lock || s._mi == null));
    const free = stops.filter((s, i) => !fixedAt[i]), slots = stops.map((s, i) => fixedAt[i] ? null : i).filter(i => i != null);
    const build = perm => { const o = stops.slice(); slots.forEach((slot, k) => o[slot] = perm[k]); return o; };
    const score = perm => simulate(L, build(perm), M, hasStart).cost;
    let best = free.slice(), bestC = score(best);
    if (free.length <= 8) {
      const permute = (arr, k) => { if (k === arr.length) { const c = score(arr); if (c < bestC) { bestC = c; best = arr.slice(); } return; }
        for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; permute(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; } };
      permute(free.slice(), 0);
    } else {
      let improved = true, cur = best.slice(), curC = bestC;
      while (improved) { improved = false;
        for (let i = 0; i < cur.length; i++) for (let j = 0; j < cur.length; j++) { if (i === j) continue;
          const c = cur.slice(), [x] = c.splice(i, 1); c.splice(j, 0, x); const v = score(c); if (v < curC - 0.5) { cur = c; curC = v; improved = true; } }
        for (let i = 0; i < cur.length - 1; i++) for (let j = i + 1; j < cur.length; j++) {
          const c = cur.slice(0, i).concat(cur.slice(i, j + 1).reverse(), cur.slice(j + 1)); const v = score(c); if (v < curC - 0.5) { cur = c; curC = v; improved = true; } } }
      best = cur; bestC = curC;
    }
    const before = simulate(L, stops, M, hasStart), order = build(best), after = simulate(L, order, M, hasStart);
    optPlan = { ids: order.map(s => s.id), legs: after.legs, end: after.end, late: after.late, endBefore: before.end, lateBefore: before.late, same: order.every((s, i) => s.id === stops[i].id) };
    mapsMsg = ""; modal = "opt";
  } catch (e) { mapsMsg = "Ottimizzazione non riuscita: " + e.message; }
  optBusy = false; render();
};
const applyOpt = L => {
  if (!optPlan) return; snap();
  const byId = Object.fromEntries(L.stops.map(s => [s.id, s]));
  L.stops = optPlan.ids.map(id => byId[id]).filter(Boolean);
  L.stops.forEach((s, i) => { s.travel = optPlan.legs[i]; delete s.est; s.gm = !!(window.FIREBASE_CONFIG || {}).mapsKey && !window.RC_FAKE_MAPS; });
  optPlan = null; modal = ""; mapsMsg = "Giro ottimizzato ✓"; render(); save();
  clearTimeout(mapsT); mapsT = setTimeout(() => { mapsMsg = ""; render(); }, 8000);
};

// ---------- lettura foto sul telefono (gratis, senza Google): testo + telefono, email, indirizzo ----------
const loadScript = src => new Promise((ok, ko) => { if (window.Tesseract) return ok(); const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => ko(new Error("Lettore non scaricabile")); document.head.appendChild(sc); });
const shrink = f => new Promise((ok, ko) => { const r = new FileReader(); r.onerror = ko; r.onload = () => { const im = new Image(); im.onload = () => {
  const k = Math.min(1, 2000 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const g = c.getContext("2d"); g.filter = "grayscale(1) contrast(1.3)"; g.drawImage(im, 0, 0, c.width, c.height); ok(c); }; im.onerror = ko; im.src = r.result; }; r.readAsDataURL(f); });
const parseText = txt => {
  const lines = txt.split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(l => l.length > 1);
  const phoneRe = /(?:(?:\+|00)39[\s.\/-]?)?(?:3\d{2}|0\d{1,3})[\s.\/-]?\d{2,4}[\s.\/-]?\d{2,4}(?:[\s.\/-]?\d{1,4})?/;
  const emailRe = /[\w.+-]+@[\w-]+\.[\w.]+/;
  const addrRe = /\b(via|viale|v\.le|piazza|p\.za|piazzale|corso|c\.so|largo|vicolo|strada|alzaia|ripa|bastioni|galleria|passaggio)\b\.?\s+[^\n]{3,}/i;
  let p = "", e = "", a = "", used = new Set();
  lines.forEach((l, i) => { const m = l.match(phoneRe); if (!p && m && m[0].replace(/\D/g, "").length >= 9) { p = m[0].trim(); used.add(i); } const me = l.match(emailRe); if (!e && me) { e = me[0]; used.add(i); } });
  lines.forEach((l, i) => { if (a) return; const m = l.match(addrRe); if (m) { a = m[0].trim(); used.add(i);
    const cap = /\b\d{5}\b/.test(a) ? "" : (lines[i + 1] && /\b\d{5}\b/.test(lines[i + 1]) ? lines[i + 1] : ""); if (cap) { a += ", " + cap; used.add(i + 1); } } });
  const rest = lines.filter((l, i) => !used.has(i));
  const n = (rest.find(l => /[a-zà-ù]{3,}/i.test(l) && l.length <= 40) || "").replace(/[^\wÀ-ÿ&'.,\- ]/g, "").trim();
  return { n, a: a.replace(/[|_]/g, "").trim(), p, e, rest: rest.filter(l => l !== n) };
};
const ocrPhoto = async file => {
  const Lst = cur; if (!Lst) return;
  modal = "ocr"; ocrMsg = "Preparo il lettore (la prima volta ci mette qualche secondo)…"; ocrPct = 5; render();
  try {
    await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    const img = await shrink(file);
    const res = await window.Tesseract.recognize(img, "ita", { logger: m => { if (m.status === "recognizing text") { ocrMsg = "Leggo il testo…"; ocrPct = 10 + Math.round(m.progress * 85); const bar = document.querySelector(".modal .prog i"); if (bar) bar.style.width = ocrPct + "%"; } } });
    const d = parseText(res.data.text || "");
    snap(); const s = { id: uid(), n: d.n, a: d.a, p: d.p, ref: "", i: d.rest.slice(0, 12), open: "", close: "", fixed: "", load: 15, travel: null, lat: null, lng: null };
    if (d.e) s.i.push("Email: " + d.e);
    Lst.stops.push(s); openForm = s.id; modal = "stop"; confirmDel = null; render(); save();
    pop("Foto letta", d.p || d.a ? "✓ Controlla i campi" : "Testo poco leggibile: completa a mano", d.p || d.a ? "" : "undo");
    if (s.a) { await geocode(s); save(); }
  } catch (er) { modal = ""; render(); pop("Lettura non riuscita", er.message || String(er), "undo"); }
};

const setPath = (o, p, v) => { const k = p.split("."); let x = o; while (k.length > 1) x = x[k.shift()]; x[k[0]] = v; };
root.addEventListener("input", e => {
  const t = e.target, L = cur; if (!L || !(edit || modal === "stop")) return;
  if (t.dataset.g) { setPath(L, t.dataset.g, t.dataset.g === "lunch.dur" ? (+t.value || 0) : t.value); if (t.dataset.g === "start.a") { L.start.lat = null; L.start.lng = null; if (L.stops[0]) L.stops[0].travel = null; } save(); }
  if (t.dataset.f) { const s = L.stops.find(x => x.id === openForm); if (!s) return; const f = t.dataset.f;
    if (f === "lock") { s.lock = t.checked; save(); return; }
    if (f === "i") { delete s.note; } if (f === "i") s.i = t.value.split("\n").map(x => x.trim()).filter(Boolean);
    else if (f === "load") s.load = +t.value || 0;
    else if (f === "travel") { s.travel = t.value === "" ? null : (+t.value || 0); delete s.est; delete s.gm; }
    else s[f] = t.value;
    if (f === "a") { s.lat = null; s.lng = null; s._geo = true; }
    save(); }
});
root.addEventListener("change", async e => {
  const t = e.target, L = cur; if (!L || !(edit || modal === "stop") || (!t.dataset.f && !t.dataset.g)) return;
  if (t.dataset.g === "start.a" && L.start.a) { await geocode(L.start); }
  if (t.dataset.f === "a") { const s = L.stops.find(x => x.id === openForm); if (s && s._geo) { delete s._geo; if (s.gm) { delete s.gm; s.travel = null; } await geocode(s);
      const i = L.stops.indexOf(s); if (s.est || s.travel == null) s.travel = null; if (L.stops[i + 1] && L.stops[i + 1].est) L.stops[i + 1].travel = null; } }
  if (t.dataset.f !== "travel") L.stops.forEach(s => { if (s.est) s.travel = null; });
  pendingRender = false; setTimeout(render, 0); save();
});

// ---------- navigazione ----------
const go = (id, keep) => { curId = id; cur = id ? lists.find(L => L.id === id) || null : null; undo = []; openForm = null; confirmDel = null; modal = ""; if (!keep) status = "";
  const u = new URL(location.href); if (id) u.searchParams.set("l", id); else u.searchParams.delete("l"); try { history.pushState({}, "", u); } catch (e) {} render(); try { window.scrollTo(0, 0); } catch (e) {} };
window.addEventListener("popstate", () => { curId = new URLSearchParams(location.search).get("l"); cur = lists.find(L => L.id === curId) || null; edit = false; render(); });

document.addEventListener("click", e => { if (menu && !e.target.closest(".menu,[data-act=menu]")) { menu = false; render(); } else if (menu && e.target.closest("a.mi")) { menu = false; setTimeout(render, 0); } }, true);
// ---------- aggiornamento automatico (anche per l'app salvata sulla schermata Home) ----------
const checkVersion = async () => {
  if (!window.RC_VER) return;
  try {
    const v = (await (await fetch("version.txt?t=" + Date.now(), { cache: "no-store" })).text()).trim();
    if (!v || v === window.RC_VER) return;
    const busy = drag.on || modal || openForm || dirty || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!busy) return location.reload();
    if (!$("upd")) { const el = document.createElement("button"); el.id = "upd"; el.textContent = "Nuova versione disponibile · tocca per aggiornare"; el.onclick = () => location.reload(); document.body.appendChild(el); }
  } catch (e) {}
};
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVersion(); });
addEventListener("focus", checkVersion); setInterval(checkVersion, 5 * 60 * 1000); setTimeout(checkVersion, 3000);

// ---------- avvio ----------
if (DRIVER) {
  F.onSnapshot(F.doc(F.db, "liste", DRIVER), d => {
    if (!d.exists()) { root.innerHTML = `<div class="app">${LOGO}<b>Ritiri &amp; Consegne</b></div><div class="empty">Questa lista non esiste più. Chiedi un nuovo link al producer.</div>`; return; }
    cur = norm({ id: d.id, ...d.data() }); render();
  }, er => { root.innerHTML = `<div class="empty">Impossibile aprire la lista: ${esc(er.message)}</div>`; });
  return;
}

let unsub = null;
(async () => {
  try {
    if (F.isSignInWithEmailLink(F.auth, location.href)) {
      let em = localStorage.getItem("rc-email") || prompt("Conferma la tua email per entrare");
      if (em) { await F.signInWithEmailLink(F.auth, em, location.href); localStorage.removeItem("rc-email-sent"); }
      history.replaceState({}, "", location.pathname);
    }
    await F.getRedirectResult(F.auth);
  } catch (e) { console.warn(e); }
})();
const ADMINS = ["simonemanfredaa@gmail.com"];
let meStato = null, pending = [], unsubMe = null, unsubPend = null;
const isAdmin = () => !!user && ADMINS.includes((user.email || "").toLowerCase());
F.onAuthStateChanged(F.auth, async u => {
  user = u; myTopic = null; meStato = null; pending = [];
  [unsub, unsubMe, unsubPend].forEach(f => f && f()); unsub = unsubMe = unsubPend = null; lists = [];
  if (!u) return render();
  render();
  const ref = F.doc(F.db, "utenti", u.uid), mail0 = (u.email || "").toLowerCase();
  let d = null; try { d = await F.getDoc(ref); } catch (e) {}
  const stato = d && d.exists() ? d.data().stato : null;
  if (isAdmin()) { if (stato !== "ok") try { await F.setDoc(ref, { email: mail0, nome: u.displayName || "", stato: "ok" }, { merge: true }); } catch (e) {} }
  else if (!stato) {
    try { await F.setDoc(ref, { email: mail0, nome: u.displayName || "", stato: "attesa", creato: F.serverTimestamp() }, { merge: true }); } catch (e) {}
    try { const c = await F.getDoc(F.doc(F.db, "config", "app")); if (c.exists() && c.data().adminNtfy) ring([c.data().adminNtfy], "Nuova richiesta di accesso", `${u.displayName ? u.displayName + " · " : ""}${mail0} vuole usare Ritiri & Consegne`, "bust_in_silhouette"); } catch (e) {}
  }
  let started = false;
  unsubMe = F.onSnapshot(ref, snap => {
    meStato = isAdmin() ? "ok" : (snap.exists() && snap.data().stato) || "attesa";
    if (meStato === "ok" && !started) { started = true; startLists(u); }
    render();
  }, () => { meStato = isAdmin() ? "ok" : "attesa"; render(); });
  if (isAdmin()) {
    unsubPend = F.onSnapshot(F.query(F.collection(F.db, "utenti"), F.where("stato", "==", "attesa")), q => { pending = q.docs.map(x => ({ id: x.id, ...x.data() })); render(); }, () => {});
    ensureTopic().then(t => t && F.setDoc(F.doc(F.db, "config", "app"), { adminNtfy: t }, { merge: true }).catch(() => {}));
  }
});
const startLists = u => {
  const t0 = Date.now();
  const parts = { own: [], team: [] }, mail = (u.email || "").toLowerCase();
  const onSnap = key => qsnap => {
    parts[key] = qsnap.docs.map(d => norm({ id: d.id, ...d.data() }));
    const seenId = new Set(); lists = parts.own.concat(parts.team).filter(L => !seenId.has(L.id) && seenId.add(L.id));
    const quiet = qsnap.metadata.fromCache || Date.now() - t0 < 5000; lists.forEach(L => watchDone(L, quiet)); syncTopic();
    if (curId) { const fresh = lists.find(L => L.id === curId);
      if (fresh && cur && cur.id === curId && (dirty || qsnap.metadata.hasPendingWrites)) { cur.done = fresh.done; cur.team = fresh.team; cur.chiusa = fresh.chiusa; lists[lists.indexOf(fresh)] = cur; }
      else cur = fresh || null; }
    render(); };
  const err = er => { root.innerHTML = header() + `<div class="empty">Errore nel leggere le liste: ${esc(er.message)}</div>`; };
  const u1 = F.onSnapshot(F.query(F.collection(F.db, "liste"), F.where("owner", "==", u.uid)), onSnap("own"), err);
  const u2 = mail ? F.onSnapshot(F.query(F.collection(F.db, "liste"), F.where("team", "array-contains", mail)), onSnap("team"), err) : () => {};
  unsub = () => { u1(); u2(); };
};
})();
