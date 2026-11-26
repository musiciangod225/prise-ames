/* Prise d'âmes : logique de l'application.
   Deux modes :
   - partagé (Firebase) quand les valeurs du projet Firebase sont connues : soit dans config.js,
     soit enregistrées sur le téléphone par l'assistant de configuration (ou par un lien d'invitation) ;
   - démonstration (données locales) sinon. */
(function () {
"use strict";

const APP_VERSION = "1.2";
const FB_VERSION = "10.13.2";
const ST = [["PRE", "Présent"], ["MIS", "Mission"], ["PER", "Permission"], ["REP", "Repos"], ["MAL", "Malade"], ["STG", "Stage"], ["ABS", "Absent irrégulier"]];
const STL = Object.fromEntries(ST);
const isSt = s => Object.prototype.hasOwnProperty.call(STL, s);
const SV = [["prevu", "Prévu"], ["encours", "En cours"], ["fait", "Exécuté"], ["nonfait", "Non exécuté"]];
const RANKS = ["COL", "LCL", "CDT", "CNE", "LTN", "SLT", "ASP", "MAJ", "ADC", "ADJ", "MDC", "MDL", "BRC", "BRI", "GND"];
const TABS = ["effectif", "services", "rapport", "historique"];
const MSG_RULES = "Les règles de sécurité ne sont pas à jour : ouvrez Configuration, touchez « Préparer les règles », publiez-les dans Firebase, puis rouvrez l'application.";

const cfg = window.PRISE_CONFIG || {};
const isPlaceholder = v => !v || /COLLEZ|VOTRE|XXXX|\.\.\./i.test(String(v));
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { /* stockage indisponible */ } };

/* ---------- configuration Firebase : fichier config.js, sinon valeurs enregistrées sur le téléphone ---------- */
const CFG_KEYS = ["apiKey", "authDomain", "projectId", "storageBucket", "messagingSenderId", "appId"];
const QUOTE = "[\"'‘’“”`]";
function pickValue(txt, key) {
  const m = new RegExp(QUOTE + "?" + key + QUOTE + "?\\s*[:=]\\s*" + QUOTE + "([^\"'‘’“”`\\s]+)" + QUOTE, "i").exec(txt);
  return m ? m[1] : "";
}
function parseFirebaseConfig(txt) {
  const o = {};
  CFG_KEYS.forEach(k => { o[k] = pickValue(txt, k); });
  if (!o.authDomain && o.projectId) o.authDomain = o.projectId + ".firebaseapp.com";
  if (!o.messagingSenderId && o.appId) o.messagingSenderId = String(o.appId).split(":")[1] || "";
  return o;
}
function cfgProblem(o) {
  const miss = ["apiKey", "projectId", "appId"].filter(k => !o || !o[k]);
  if (miss.length) return "Il manque : " + miss.join(", ") + ". Copiez le bloc firebaseConfig en entier, de « const firebaseConfig = { » jusqu'à « }; ».";
  if (!/^AIza[\w-]{20,}$/.test(o.apiKey)) return "La clé « apiKey » semble incorrecte : elle commence normalement par AIza. Recopiez-la sans espace.";
  if (!/^[a-z][a-z0-9-]{3,}$/.test(o.projectId)) return "L'identifiant du projet (projectId) semble incorrect.";
  if (!/^\d+:\d+:\w+:\w+$/.test(o.appId)) return "L'identifiant de l'application (appId) semble incorrect.";
  if (o.authDomain && !/^[a-z0-9.-]+$/i.test(o.authDomain)) return "Le domaine (authDomain) semble incorrect.";
  return "";
}
const cleanCfg = o => { const c = {}; CFG_KEYS.forEach(k => { if (o[k]) c[k] = String(o[k]); }); return c; };
const b64u = s => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => { let t = s.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return atob(t); };
function encodeInvite(c) {
  const o = { a: c.apiKey, p: c.projectId, i: c.appId };
  if (c.authDomain && c.authDomain !== c.projectId + ".firebaseapp.com") o.d = c.authDomain;
  return b64u(JSON.stringify(o));
}
function decodeInvite(tok) {
  try {
    const o = JSON.parse(unb64u(tok));
    const c = { apiKey: o.a, projectId: o.p, appId: o.i, authDomain: o.d || (o.p + ".firebaseapp.com"), messagingSenderId: String(o.i || "").split(":")[1] || "" };
    return cfgProblem(c) ? null : cleanCfg(c);
  } catch (e) { return null; }
}
/* Accepte un lien d'invitation, le code d'invitation seul, ou le bloc « firebaseConfig » de Firebase. */
function extractConfig(text) {
  const t = String(text || "").trim();
  if (!t) return { error: "Collez d'abord le lien ou le bloc de configuration." };
  const m = /pam=([A-Za-z0-9_-]+)/.exec(t);
  const tok = m ? m[1] : (/^[A-Za-z0-9_-]{60,}$/.test(t) ? t : "");
  if (tok) {
    const c = decodeInvite(tok);
    return c ? { cfg: c } : { error: "Ce lien d'invitation est incomplet ou abîmé. Demandez-en un nouveau au service général." };
  }
  const o = parseFirebaseConfig(t), err = cfgProblem(o);
  return err ? { error: err } : { cfg: cleanCfg(o) };
}
function storedCfg() {
  try { const o = JSON.parse(lsGet("pam.cfg") || "null"); return o && !cfgProblem(o) ? cleanCfg(o) : null; } catch (e) { return null; }
}
function inviteFromHash() {
  const m = /^#pam=([A-Za-z0-9_-]+)/.exec(location.hash || "");
  if (!m) return null;
  const c = decodeInvite(m[1]);
  return c ? { cfg: c } : { bad: true };
}
function clearHash() { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* facultatif */ } }

const fileCfg = cfg.firebase || {};
const fromFile = !isPlaceholder(fileCfg.apiKey) && !isPlaceholder(fileCfg.projectId);
const localCfg = fromFile ? null : storedCfg();
const fbc = fromFile ? fileCfg : (localCfg || {});
const hasFirebase = fromFile || !!localCfg;
let curCfg = hasFirebase ? cleanCfg(fbc) : null;
let cfgSource = fromFile ? "file" : (localCfg ? "local" : "");

/* ---------- utilitaires ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const keyOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const todayKey = () => keyOf(new Date());
const parseKey = k => { const p = k.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const shift = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const fmtLong = k => cap(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(parseKey(k)));
const fmtShort = k => cap(new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" }).format(parseKey(k)));
const hhmm = iso => { const d = new Date(iso); return isNaN(d) ? "" : pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
const rk = g => { const i = RANKS.indexOf(String(g || "").toUpperCase().replace(/[.\s]/g, "")); return i < 0 ? 99 : i; };
const normPup = p => { let k = String(p || "").trim().toLowerCase(); if (k.length > 3 && k.endsWith("s")) k = k.slice(0, -1); return k; };
const niceName = email => {
  const l = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return l.split(/\s+/).map(cap).join(" ") || "Utilisateur";
};

/* ---------- état ---------- */
const S = {
  mode: hasFirebase ? "cloud" : "demo",
  db: null, auth: null, uid: null, email: "", who: "",
  role: "lecteur", canWrite: false, canEdit: false,
  day: todayKey(), today: todayKey(),
  roster: new Map(), dayDoc: null, svc: [], recent: [],
  groups: new Map(), tpl: new Map(), rulesOld: false,
  tab: "effectif", filter: "ALL", group: "ALL", bulk: false,
  rosterReady: false, dayReady: false, svcReady: false, grpReady: false, tplReady: false,
  definitive: false, pending: false, pend: {}, stale: false, failed: false, wfail: false, errCode: "",
  offline: !navigator.onLine,
  editing: null, manageOpened: false, timer: null, sheet: null, sheetPush: false, sheetOpener: null, svcOpen: {},
  statUnsubs: [], dayUnsubs: [], started: false, setupBack: ""
};

/* ---------- affichage des écrans ---------- */
function showView(name) {
  ["boot", "loginView", "gateView", "appView", "setupView", "joinView"].forEach(id => { $(id).hidden = (id !== name); });
}
function showGate(title, msg, opts) {
  opts = opts || {};
  setText($("gateTitle"), title);
  setText($("gateMsg"), msg);
  $("gateOut").hidden = !opts.logout;
  $("gateRetry").hidden = !opts.retry;
  $("gateSetup").hidden = !opts.setup;
  showView("gateView");
}
function setBanner(txt) { $("banner").hidden = !txt; setText($("bannerTxt"), txt || ""); }
let toastT = null;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4200);
}

/* ---------- données ---------- */
const members = () => Array.from(S.roster, ([id, v]) => ({ id, grade: v.grade || "", nom: v.nom || "", pupitre: v.pupitre || "", actif: v.actif !== false }));
const sortM = (a, b) => (rk(a.grade) - rk(b.grade)) || a.nom.localeCompare(b.nom, "fr");
const actives = () => members().filter(m => m.actif).sort(sortM);
const statuts = () => (S.dayDoc && S.dayDoc.statuts) || {};
function counts(act, st) {
  const c = { NP: 0 };
  ST.forEach(x => { c[x[0]] = 0; });
  act.forEach(m => { const s = (st[m.id] || {}).s; if (isSt(s)) c[s]++; else c.NP++; });
  return c;
}

/* ---------- groupes et services habituels ---------- */
const arr = v => Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
const groupList = () => Array.from(S.groups, ([id, v]) => ({ id, nom: String(v.nom || "Groupe"), membres: arr(v.membres) })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
const tplList = () => Array.from(S.tpl, ([id, v]) => ({ id, titre: String(v.titre || "Service"), heure: v.heure || "", lieu: v.lieu || "", groupes: arr(v.groupes), membres: arr(v.membres) }))
  .sort((a, b) => (a.heure || "99").localeCompare(b.heure || "99") || a.titre.localeCompare(b.titre, "fr"));
/* Éléments actifs du groupe choisi dans l'onglet Effectif (tous si aucun groupe n'est choisi). */
function scope() {
  const act = actives(), g = S.group === "ALL" ? null : S.groups.get(S.group);
  if (!g) return act;
  const ids = new Set(arr(g.membres));
  return act.filter(m => ids.has(m.id));
}
/* Éléments engagés dans un service (groupes + éléments choisis un à un) et leur situation du jour. */
function engagement(groupes, membres, act, st) {
  const ids = new Set(arr(membres));
  arr(groupes).forEach(gid => { const g = S.groups.get(gid); if (g) arr(g.membres).forEach(id => ids.add(id)); });
  const out = { all: [], pres: [], indis: [], np: [] };
  act.forEach(m => {
    if (!ids.has(m.id)) return;
    const e = st[m.id] || {}, s = isSt(e.s) ? e.s : "NP", x = { m: m, s: s, note: e.note || "" };
    out.all.push(x);
    (s === "PRE" ? out.pres : s === "NP" ? out.np : out.indis).push(x);
  });
  return out;
}
const groupNames = ids => arr(ids).map(id => (S.groups.get(id) || {}).nom).filter(Boolean);
const fullName = m => [m.grade, m.nom].filter(Boolean).join(" ");
function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }

/* ---------- écritures ---------- */
function onWriteErr(e) {
  if (e && e.code === "permission-denied") {
    applyRole("lecteur"); renderAll();
    toast("Modification refusée : ce compte est en lecture seule.");
    return;
  }
  S.wfail = true; renderLive();
  setTimeout(() => { S.wfail = false; renderLive(); }, 6000);
  toast("Enregistrement impossible. Vérifiez la connexion puis réessayez.");
}
function guard(p) { if (p && p.catch) p.catch(onWriteErr); return p; }
/* Groupes et services habituels : si les règles publiées sont anciennes, on l'explique au lieu de passer en lecture seule. */
function guardOpt(p) {
  if (p && p.catch) p.catch(e => { if (e && e.code === "permission-denied" && S.rulesOld) toast(MSG_RULES); else onWriteErr(e); });
  return p;
}
function writeDay(patch) {
  if (!S.canWrite) return;
  const data = Object.assign({ date: S.day }, patch, { maj: { par: S.who, a: new Date().toISOString() } });
  guard(S.db.doc("jours/" + S.day).set(data, { merge: true }));
}
const svcCol = () => S.db.doc("jours/" + S.day).collection("services");
function setStatus(id, s) {
  const cur = statuts()[id] || {};
  const note = (s && s !== "PRE") ? (cur.note || "") : "";
  writeDay({ statuts: { [id]: { s: s, note: note } } });
}
function setNote(id, note) {
  const cur = statuts()[id] || {};
  writeDay({ statuts: { [id]: { s: cur.s || "", note: note.trim() } } });
}
function bulkPresent() {
  const st = statuts(), patch = {};
  scope().forEach(m => { if (!(st[m.id] && isSt(st[m.id].s))) patch[m.id] = { s: "PRE", note: "" }; });
  if (Object.keys(patch).length) writeDay({ statuts: patch });
}

/* ---------- abonnements en direct ---------- */
function meta(key, m) {
  S.pend[key] = !!m.hasPendingWrites;
  S.pending = Object.keys(S.pend).some(k => S.pend[k]);
  if (!m.fromCache) { S.definitive = true; S.stale = false; S.failed = false; clearTimeout(S.timer); }
  renderLive();
}
function onErr(e) {
  S.failed = true; S.errCode = (e && e.code) || "";
  if (S.errCode === "permission-denied") {
    showGate("Accès refusé", "Ce compte n'est pas autorisé à consulter ces données. Demandez au service général d'ajouter votre adresse e-mail aux règles de sécurité.", { logout: true });
    return;
  }
  renderLive();
}
/* Groupes et services habituels : si les règles publiées sont anciennes, l'application reste utilisable sans eux. */
function onErrOpt(e) {
  if (e && e.code === "permission-denied") { S.rulesOld = true; S.grpReady = true; S.tplReady = true; renderAll(); return; }
  onErr(e);
}
function stopAll() {
  S.statUnsubs.concat(S.dayUnsubs).forEach(u => { try { u(); } catch (e) { /* déjà arrêté */ } });
  S.statUnsubs = []; S.dayUnsubs = [];
  clearTimeout(S.timer);
}
function subDay() {
  S.dayUnsubs.forEach(u => { try { u(); } catch (e) { /* déjà arrêté */ } });
  S.dayUnsubs = [];
  S.dayDoc = null; S.svc = []; S.dayReady = false; S.svcReady = false;
  const day = S.day, ref = S.db.doc("jours/" + day);
  S.dayUnsubs.push(ref.onSnapshot(s => {
    if (day !== S.day) return;
    S.dayDoc = s.exists ? s.data() : null; S.dayReady = true;
    meta("day", s.metadata); renderAll();
  }, onErr));
  S.dayUnsubs.push(ref.collection("services").onSnapshot(q => {
    if (day !== S.day) return;
    S.svc = q.docs.map(d => Object.assign({ id: d.id }, d.data())); S.svcReady = true;
    meta("svc", q.metadata); renderServices(); renderReport();
  }, onErr));
}
function subStatic() {
  S.statUnsubs.push(S.db.collection("effectif").onSnapshot(q => {
    S.roster = new Map(); q.docs.forEach(d => S.roster.set(d.id, d.data())); S.rosterReady = true;
    meta("eff", q.metadata); renderAll();
  }, onErr));
  S.statUnsubs.push(S.db.collection("jours").orderBy("date", "desc").limit(8).onSnapshot(q => {
    S.recent = q.docs.map(d => d.data());
    meta("hist", q.metadata); renderHistory();
  }, onErr));
  S.statUnsubs.push(S.db.collection("groupes").onSnapshot(q => {
    S.groups = new Map(); q.docs.forEach(d => S.groups.set(d.id, d.data())); S.grpReady = true;
    meta("grp", q.metadata); renderAll();
  }, onErrOpt));
  S.statUnsubs.push(S.db.collection("typesServices").onSnapshot(q => {
    S.tpl = new Map(); q.docs.forEach(d => S.tpl.set(d.id, d.data())); S.tplReady = true;
    meta("tpl", q.metadata); renderAll();
  }, onErrOpt));
  clearTimeout(S.timer);
  S.timer = setTimeout(() => { if (!S.definitive) { S.stale = true; renderLive(); } }, 10000);
}
function beginData() {
  S.started = true;
  S.definitive = false; S.stale = false; S.failed = false; S.errCode = ""; S.pend = {}; S.pending = false;
  subStatic(); subDay();
  renderTabs(); renderAll();
}
function endSession() {
  stopAll();
  closeSheet(true);
  S.started = false; S.uid = null; S.email = ""; S.who = "";
  S.roster = new Map(); S.dayDoc = null; S.svc = []; S.recent = [];
  S.groups = new Map(); S.tpl = new Map(); S.rulesOld = false; S.svcOpen = {};
  S.rosterReady = false; S.dayReady = false; S.svcReady = false; S.grpReady = false; S.tplReady = false;
  S.definitive = false; S.pend = {}; S.pending = false; S.failed = false; S.errCode = "";
  S.filter = "ALL"; S.group = "ALL"; S.bulk = false;
  applyRole("lecteur");
}

/* ---------- rendu ---------- */
function reconcile(container, items, keyFn, create, apply) {
  const existing = new Map();
  Array.from(container.children).forEach(n => { if (n.dataset.key) existing.set(n.dataset.key, n); });
  const order = [];
  items.forEach(it => {
    const k = keyFn(it); let n = existing.get(k);
    if (n) existing.delete(k); else { n = create(it); n.dataset.key = k; }
    apply(n, it); order.push(n);
  });
  existing.forEach(n => n.remove());
  order.forEach((n, i) => { if (container.children[i] !== n) container.insertBefore(n, container.children[i] || null); });
}
function renderLive() {
  const el = $("live"); let st = "ok", tx = "En direct";
  if (S.mode === "demo") { st = "wait"; tx = "Démonstration"; }
  else if (S.failed && S.errCode === "revoked") { st = "bad"; tx = "Accès interrompu"; }
  else if (S.wfail) { st = "bad"; tx = "Erreur d'enregistrement"; }
  else if (S.offline) { st = "busy"; tx = S.pending ? "Hors ligne, envoi en attente" : "Hors ligne"; }
  else if (S.failed) { st = "bad"; tx = "Erreur de connexion" + (S.errCode ? " (" + S.errCode + ")" : ""); }
  else if (!S.definitive && S.stale) { st = "bad"; tx = "Données peut-être anciennes"; }
  else if (!S.definitive) { st = "wait"; tx = "Connexion…"; }
  else if (S.pending) { st = "busy"; tx = "Envoi en cours…"; }
  el.dataset.state = st; setText($("liveTxt"), tx);
}
function renderAcct() {
  setText($("acctName"), S.who);
  setText($("acctRole"), S.mode === "demo" ? "Mode démonstration : données sur cet appareil seulement" : (S.canWrite ? "Éditeur : peut modifier" : "Lecture seule : consultation"));
  $("logoutBtn").hidden = S.mode === "demo";
  $("setupBtn").hidden = !(S.mode === "demo" || S.canEdit);
  setText($("verTxt"), "Version " + APP_VERSION);
}
function renderHead() {
  setText($("dateTxt"), fmtLong(S.day)); $("dateIn").value = S.day; $("today").hidden = S.day === todayKey();
  $("roPill").hidden = S.canWrite || S.mode === "demo";
  document.body.classList.toggle("ro", !S.canWrite);
  const unite = cfg.unite || "Peloton musique · Service général";
  setText($("eyebrow"), unite); setText($("lgEyebrow"), unite);
  renderAcct();
}
function renderMaj() {
  const m = S.dayDoc && S.dayDoc.maj; let t = "";
  if (m && m.a) t = "Dernière mise à jour à " + hhmm(m.a) + (m.par ? " par " + m.par : "");
  else if (S.dayReady) t = "Aucun pointage enregistré pour ce jour.";
  setText($("maj"), t);
}
function renderSummary() {
  const act = scope(), st = statuts(), c = counts(act, st), total = act.length;
  const sg = S.group !== "ALL" ? S.groups.get(S.group) : null;
  $("grpNow").hidden = !sg; setText($("grpNow"), sg ? "Groupe : " + (sg.nom || "") : "");
  setText($("bigN"), total ? String(c.PRE) : "–");
  setText($("bigOf"), total ? (c.PRE > 1 ? " présents" : " présent") + " sur " + total : "");
  setText($("pointage"), total ? "Pointage : " + (total - c.NP) + " / " + total : "");
  const segs = ST.map(x => c[x[0]] ? '<i data-s="' + x[0] + '" style="flex:' + c[x[0]] + '"></i>' : "").join("") + (c.NP ? '<i data-s="NP" style="flex:' + c.NP + '"></i>' : "");
  $("stack").innerHTML = segs;
  $("stack").setAttribute("aria-label", total ? ST.map(x => STL[x[0]] + " " + c[x[0]]).join(", ") + ", à pointer " + c.NP : "Aucun élément enregistré");
  const defs = [["ALL", "Tous", total], ["NP", "À pointer", c.NP]].concat(ST.map(x => [x[0], x[1], c[x[0]]]));
  $("chips").innerHTML = defs.map(d => '<button type="button" class="chip' + (S.filter === d[0] ? " on" : "") + (d[2] ? "" : " zero") + '" data-f="' + d[0] + '" data-s="' + d[0] + '" aria-pressed="' + (S.filter === d[0]) + '"><span class="sw"></span>' + d[1] + " <b>" + d[2] + "</b></button>").join("");
  renderMaj();
  const b = $("bulk"), bn = $("bulkNo");
  if (c.NP > 0 && S.canWrite) {
    b.hidden = false; bn.hidden = !S.bulk; b.className = S.bulk ? "btn primary" : "btn";
    setText(b, S.bulk ? "Confirmer : " + c.NP + " présent" + (c.NP > 1 ? "s" : "") : "Marquer présents les " + c.NP + " non pointés" + (sg ? " du groupe" : ""));
  } else { b.hidden = true; bn.hidden = true; S.bulk = false; }
}
let rowGroups = new Map();
function createRow() {
  const li = document.createElement("li"); li.className = "row";
  li.innerHTML = '<div class="who"><span class="gr"></span><span class="nm"></span><span class="pu"></span></div>' +
    '<span class="sel"><select class="st"><option value="">À pointer</option>' + ST.map(x => '<option value="' + x[0] + '">' + x[1] + "</option>").join("") + "</select></span>" +
    '<input class="note" type="text" maxlength="120" placeholder="Motif, lieu, date de retour" hidden>';
  return li;
}
function applyRow(li, m) {
  const e = statuts()[m.id] || {}, s = isSt(e.s) ? e.s : "";
  li.dataset.s = s || "NP"; li.dataset.id = m.id;
  const gn = rowGroups.get(m.id);
  setText(li.querySelector(".gr"), m.grade); setText(li.querySelector(".nm"), m.nom); setText(li.querySelector(".pu"), (m.pupitre || "Sans pupitre") + (gn ? " · " + gn.join(", ") : ""));
  const sel = li.querySelector("select"); if (sel.value !== s) sel.value = s;
  sel.disabled = !S.canWrite; sel.setAttribute("aria-label", "Situation de " + m.nom);
  const note = li.querySelector(".note"); note.hidden = !(s && s !== "PRE"); note.readOnly = !S.canWrite;
  if (document.activeElement !== note && note.value !== (e.note || "")) note.value = e.note || "";
}
function renderRoster() {
  const act = scope(), st = statuts(), sg = S.group !== "ALL" ? S.groups.get(S.group) : null;
  rowGroups = new Map();
  groupList().forEach(g => g.membres.forEach(id => { if (!rowGroups.has(id)) rowGroups.set(id, []); rowGroups.get(id).push(g.nom); }));
  const list = act.filter(m => { const s0 = (st[m.id] || {}).s, s = isSt(s0) ? s0 : "NP"; return S.filter === "ALL" || S.filter === s; });
  reconcile($("roster"), list, m => m.id, createRow, applyRow);
  const em = $("rosterEmpty");
  if (!S.rosterReady) { em.hidden = false; em.textContent = "Chargement de la liste…"; }
  else if (!act.length) {
    em.hidden = false;
    em.textContent = sg ? (S.canEdit ? "Ce groupe est vide. Touchez « Modifier le groupe » pour y ajouter des éléments." : "Ce groupe est vide.")
      : (S.canEdit ? "Aucun élément enregistré. Ouvrez « Gérer la liste du peloton » ci-dessous pour saisir ou coller l'effectif." : "Aucun élément enregistré pour le moment.");
  }
  else if (!list.length) { em.hidden = false; em.textContent = "Aucun élément dans cette catégorie."; }
  else em.hidden = true;
  setText($("listTitle"), (S.filter === "ALL" ? "Éléments" : (S.filter === "NP" ? "À pointer" : STL[S.filter])) + (sg ? " · " + (sg.nom || "") : ""));
}
function renderPup() {
  const act = scope(), st = statuts(), g = new Map();
  act.forEach(m => {
    const k = normPup(m.pupitre) || "~autres";
    if (!g.has(k)) g.set(k, { label: m.pupitre ? cap(m.pupitre.trim()) : "Sans pupitre", items: [] });
    g.get(k).items.push(m);
  });
  const keys = Array.from(g.keys()).sort((a, b) => a === "~autres" ? 1 : b === "~autres" ? -1 : g.get(a).label.localeCompare(g.get(b).label, "fr"));
  $("pupList").innerHTML = keys.length ? keys.map(k => {
    const grp = g.get(k); let p = 0;
    const sq = grp.items.map(m => { const s0 = (st[m.id] || {}).s, s = isSt(s0) ? s0 : "NP"; if (s === "PRE") p++; return '<i data-s="' + s + '" title="' + esc(m.nom + " : " + (STL[s] || "À pointer")) + '"></i>'; }).join("");
    return '<div class="pr"><span class="pn">' + esc(grp.label) + '</span><span class="sq">' + sq + '</span><span class="pc">' + p + "/" + grp.items.length + "</span></div>";
  }).join("") : '<p class="empty">Les pupitres apparaîtront quand la liste du peloton sera saisie.</p>';
}
let svcCtx = { act: [], st: {} };
function createSvc() {
  const li = document.createElement("li"); li.className = "svc";
  li.innerHTML = '<time class="t"></time><div class="info"><strong class="ti"></strong><span class="lo"></span></div>' +
    '<span class="sel"><select class="ev">' + SV.map(x => '<option value="' + x[0] + '">' + x[1] + "</option>").join("") + "</select></span>" +
    '<div class="sub"><button class="link es" type="button" aria-expanded="false" hidden></button>' +
    '<span class="acts wonly"><button class="link edit" type="button">Modifier</button><button class="link del" type="button">Supprimer</button></span></div>' +
    '<div class="eng" hidden></div>' +
    '<input class="note" type="text" maxlength="120" placeholder="Motif de la non-exécution" hidden>';
  return li;
}
/* Liste des éléments engagés : indisponibles d'abord, puis ceux à pointer, puis les présents. */
function engHtml(g) {
  const li = x => '<li data-s="' + x.s + '"><i class="sw"></i><span>' + esc(fullName(x.m)) + (x.s !== "NP" ? " <em>" + esc(STL[x.s] + (x.note ? " : " + x.note : "")) + "</em>" : "") + "</span></li>";
  let h = "";
  if (g.indis.length) h += '<p class="eh bad">Indisponibles (' + g.indis.length + ")</p><ul>" + g.indis.map(li).join("") + "</ul>";
  if (g.np.length) h += '<p class="eh">À pointer (' + g.np.length + ")</p><ul>" + g.np.map(li).join("") + "</ul>";
  if (g.pres.length) h += '<p class="eh ok">Présents (' + g.pres.length + ')</p><p class="pl">' + g.pres.map(x => esc(fullName(x.m))).join(", ") + "</p>";
  return h;
}
function applySvc(li, v) {
  const e = v.etat || "prevu"; li.dataset.e = e; li.dataset.id = v.id;
  setText(li.querySelector(".t"), v.heure || "––:––"); setText(li.querySelector(".ti"), v.titre || "Service");
  setText(li.querySelector(".lo"), [v.lieu, v.eff, groupNames(v.groupes).join(", ")].filter(Boolean).join(" · "));
  const sel = li.querySelector("select"); if (sel.value !== e) sel.value = e;
  sel.disabled = !S.canWrite; sel.setAttribute("aria-label", "État du service " + (v.titre || ""));
  const note = li.querySelector(".note"); note.hidden = e !== "nonfait"; note.readOnly = !S.canWrite;
  if (document.activeElement !== note && note.value !== (v.note || "")) note.value = v.note || "";
  const g = engagement(v.groupes, v.membres, svcCtx.act, svcCtx.st), es = li.querySelector(".es"), det = li.querySelector(".eng"), open = !!S.svcOpen[v.id];
  li.querySelector(".sub").hidden = !(S.canWrite || g.all.length);
  if (!g.all.length) { es.hidden = true; det.hidden = true; return; }
  es.hidden = false; es.setAttribute("aria-expanded", String(open)); es.dataset.bad = g.indis.length ? "1" : "";
  const h = plural(g.all.length, "engagé", "engagés") + (g.indis.length ? ' · <b class="bad">' + plural(g.indis.length, "indisponible", "indisponibles") + "</b>" : "") + (g.np.length ? " · " + g.np.length + " à pointer" : "");
  if (es.dataset.h !== h) { es.innerHTML = h; es.dataset.h = h; }
  det.hidden = !open;
  if (open) { const d = engHtml(g); if (det.dataset.h !== d) { det.innerHTML = d; det.dataset.h = d; } }
}
function renderServices() {
  svcCtx = { act: actives(), st: statuts() };
  const list = S.svc.slice().sort((a, b) => (a.heure || "99").localeCompare(b.heure || "99") || (a.titre || "").localeCompare(b.titre || "", "fr"));
  reconcile($("svcList"), list, v => v.id, createSvc, applySvc);
  const n = list.length, fait = list.filter(x => x.etat === "fait").length, nf = list.filter(x => x.etat === "nonfait").length;
  $("svcSum").innerHTML = n
    ? '<span class="big sm">' + fait + '</span><span class="bigof">exécuté' + (fait > 1 ? "s" : "") + " sur " + n + "</span>" + (nf ? ' <b class="bad">· ' + nf + " non exécuté" + (nf > 1 ? "s" : "") + "</b>" : "")
    : '<span class="muted">' + (S.svcReady ? "Aucun service enregistré pour ce jour." : "Chargement des services…") + "</span>";
  $("copyPrev").hidden = !(n === 0 && S.canWrite && S.svcReady);
  renderTpl();
}
/* Services habituels : boutons d'ajout rapide pour le jour affiché, et liste de gestion. */
function renderTpl() {
  const tl = tplList(), done = new Set(S.svc.map(v => v.tpl).filter(Boolean)), hint = $("tplHint");
  $("tplChips").innerHTML = tl.map(t => '<button type="button" class="chip tchip' + (done.has(t.id) ? " on" : "") + '" data-t="' + esc(t.id) + '">' + (done.has(t.id) ? "✓ " : "+ ") + esc(t.titre) + (t.heure ? " <b>" + esc(t.heure) + "</b>" : "") + "</button>").join("");
  hint.textContent = S.rulesOld ? MSG_RULES : (!S.tplReady ? "" : (tl.length ? "Touchez un service habituel pour l'ajouter à ce jour." : "Vous n'avez pas encore de service habituel : créez-les ci-dessous (« Mes services habituels ») pour les ajouter ensuite en un geste."));
  const dl = new Set(["Levée des couleurs", "Descente des couleurs", "Répétition", "Prestation", "Cérémonie", "Garde", "Permanence", "Piquet d'incendie", "Corvée"]);
  tl.forEach(t => dl.add(t.titre));
  const dls = Array.from(dl).map(x => '<option value="' + esc(x) + '">').join("");
  if ($("dlSvc").dataset.h !== dls) { $("dlSvc").innerHTML = dls; $("dlSvc").dataset.h = dls; }
  $("tplList").innerHTML = tl.length ? tl.map(t => {
    const det = [t.heure, t.lieu, groupNames(t.groupes).join(", "), t.membres.length ? plural(t.membres.length, "élément", "éléments") : ""].filter(Boolean).join(" · ");
    return '<li class="mrow" data-t="' + esc(t.id) + '"><div class="who"><span class="nm">' + esc(t.titre) + '</span><span class="pu">' + esc(det || "Aucun détail") + '</span></div><div class="acts"><button class="link" type="button" data-act="tpl-edit">Modifier</button></div></li>';
  }).join("") : "";
}
function buildReport() {
  const act = actives(), st = statuts(), c = counts(act, st), L = [];
  const unite = String(cfg.unite || "Peloton musique").split("·")[0].trim().toUpperCase();
  L.push(unite, "Situation du " + fmtLong(S.day).toLowerCase(), "", "Effectif : " + act.length, "Présents : " + c.PRE);
  ST.slice(1).forEach(x => { if (c[x[0]]) L.push(x[1] + " : " + c[x[0]]); });
  if (c.NP) L.push("Non pointés : " + c.NP);
  const out = act.filter(m => { const s = (st[m.id] || {}).s; return isSt(s) && s !== "PRE"; });
  if (out.length) {
    L.push("", "Indisponibles :");
    out.forEach(m => { const e = st[m.id]; L.push("- " + [m.grade, m.nom].filter(Boolean).join(" ") + " (" + STL[e.s] + (e.note ? " : " + e.note : "") + ")"); });
  }
  const grp = [];
  groupList().forEach(g => {
    const ids = new Set(g.membres), mm = act.filter(m => ids.has(m.id)); if (!mm.length) return;
    const cg = counts(mm, st); grp.push("- " + g.nom + " : " + plural(cg.PRE, "présent", "présents") + " sur " + mm.length);
  });
  if (grp.length) L.push("", "Groupes :", ...grp);
  const sv = S.svc.slice().sort((a, b) => (a.heure || "99").localeCompare(b.heure || "99"));
  if (sv.length) {
    L.push("", "Services :");
    sv.forEach(v => {
      L.push("- " + (v.heure ? v.heure + " " : "") + (v.titre || "Service") + (v.lieu ? ", " + v.lieu : "") + " : " + ((SV.find(x => x[0] === (v.etat || "prevu")) || [])[1] || "Prévu") + (v.etat === "nonfait" && v.note ? " (" + v.note + ")" : ""));
      const g = engagement(v.groupes, v.membres, act, st);
      if (!g.all.length) return;
      const gn = groupNames(v.groupes).join(", ");
      L.push("  Engagés : " + g.all.length + (gn ? " (" + gn + ")" : "") + " ; présents " + g.pres.length + (g.indis.length ? ", indisponibles " + g.indis.length : "") + (g.np.length ? ", à pointer " + g.np.length : ""));
      if (g.indis.length) L.push("  Indisponibles : " + g.indis.map(x => fullName(x.m) + " (" + STL[x.s] + (x.note ? " : " + x.note : "") + ")").join(" ; "));
    });
  }
  const obs = S.dayDoc && S.dayDoc.observation; if (obs) L.push("", "Observations : " + obs);
  const mj = S.dayDoc && S.dayDoc.maj; if (mj && mj.a) L.push("", "Mis à jour à " + hhmm(mj.a));
  return L.join("\n");
}
function renderReport() {
  const ta = $("repText"); if (document.activeElement !== ta) ta.value = buildReport();
  const ob = $("obs"); if (document.activeElement !== ob) { const v = (S.dayDoc && S.dayDoc.observation) || ""; if (ob.value !== v) ob.value = v; }
  ob.readOnly = !S.canWrite;
}
function renderHistory() {
  const act = actives(), rows = S.recent.filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date || "")).slice(0, 7);
  $("hist").innerHTML = rows.length ? rows.map(r => {
    const c = counts(act, r.statuts || {});
    const segs = ST.map(x => c[x[0]] ? '<i data-s="' + x[0] + '" style="flex:' + c[x[0]] + '"></i>' : "").join("") + (c.NP ? '<i data-s="NP" style="flex:' + c.NP + '"></i>' : "");
    return '<button type="button" class="hrow" data-d="' + r.date + '"><span class="d">' + esc(fmtShort(r.date)) + '</span><span class="hbar">' + segs + '</span><span class="n">' + c.PRE + "/" + act.length + "</span></button>";
  }).join("") : '<p class="empty">Aucun pointage enregistré pour le moment.</p>';
  $("legend").innerHTML = ST.map(x => '<span data-s="' + x[0] + '"><i data-s="' + x[0] + '"></i>' + x[1] + "</span>").join("") + '<span><i data-s="NP"></i>À pointer</span>';
}
function renderManage(force) {
  const el = $("manage"); el.hidden = !S.canEdit; if (!S.canEdit || !S.rosterReady) return;
  if (!S.manageOpened && S.roster.size === 0) { el.open = true; S.manageOpened = true; }
  if (force !== true && el.contains(document.activeElement)) return;
  const all = members().sort((a, b) => (a.actif === b.actif ? 0 : a.actif ? -1 : 1) || sortM(a, b));
  $("mlist").innerHTML = all.length ? all.map(m => {
    if (S.editing === m.id) {
      return '<li class="mrow" data-id="' + esc(m.id) + '"><div class="edit"><label class="field">Grade<input data-k="grade" list="dlGrade" maxlength="8" value="' + esc(m.grade) + '"></label><label class="field">Nom et prénom<input data-k="nom" maxlength="60" value="' + esc(m.nom) + '"></label><label class="field">Pupitre<input data-k="pupitre" list="dlPup" maxlength="30" value="' + esc(m.pupitre) + '"></label></div><div class="acts" style="grid-column:1/-1"><button class="btn primary" type="button" data-act="save">Enregistrer</button><button class="btn" type="button" data-act="cancel">Annuler</button></div></li>';
    }
    return '<li class="mrow' + (m.actif ? "" : " off") + '" data-id="' + esc(m.id) + '"><div class="who"><span class="gr">' + esc(m.grade) + '</span><span class="nm">' + esc(m.nom) + '</span><span class="pu">' + esc(m.pupitre || "Sans pupitre") + (m.actif ? "" : " · retiré de la liste") + '</span></div><div class="acts"><button class="link" type="button" data-act="edit">Modifier</button><button class="link" type="button" data-act="' + (m.actif ? "retire" : "restore") + '">' + (m.actif ? "Retirer" : "Rétablir") + "</button></div></li>";
  }).join("") : "";
}
function renderTabs() {
  TABS.forEach(t => { $("p-" + t).hidden = S.tab !== t; });
  document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === S.tab)));
}
/* Barre des groupes de l'onglet Effectif : filtre pour tous, création et modification pour les éditeurs. */
function renderGroups() {
  const bar = $("grpBar"), gl = groupList(), edit = S.canEdit;
  const show = gl.length > 0 || (edit && (S.grpReady || S.rulesOld));
  bar.hidden = !show; if (!show) return;
  const actIds = new Set(actives().map(m => m.id));
  const chips = [["ALL", "Tous", actIds.size]].concat(gl.map(g => [g.id, g.nom, g.membres.filter(id => actIds.has(id)).length]));
  const html = gl.length ? chips.map(d => '<button type="button" class="chip gchip' + (S.group === d[0] ? " on" : "") + '" data-g="' + esc(d[0]) + '" aria-pressed="' + (S.group === d[0]) + '">' + esc(d[1]) + " <b>" + d[2] + "</b></button>").join("") : "";
  if ($("grpChips").dataset.h !== html) { $("grpChips").innerHTML = html; $("grpChips").dataset.h = html; }
  const hint = $("grpHint");
  if (S.rulesOld && edit) { hint.hidden = false; setText(hint, MSG_RULES); }
  else if (!gl.length && edit) { hint.hidden = false; setText(hint, "Créez des groupes (Fanfare, Garde, Cérémonie…) pour filtrer l'effectif et engager des éléments dans les services."); }
  else hint.hidden = true;
  const sel = S.group !== "ALL" ? S.groups.get(S.group) : null, eb = $("grpEdit");
  eb.hidden = !(sel && edit);
  if (sel) setText(eb, "Modifier le groupe « " + (sel.nom || "") + " »");
}
function renderAll() {
  if (S.group !== "ALL" && S.grpReady && !S.groups.has(S.group)) S.group = "ALL";
  renderHead(); renderGroups(); renderSummary(); renderRoster(); renderPup(); renderServices(); renderReport(); renderHistory(); renderManage(); renderLive();
}

/* ---------- navigation ---------- */
function goDay(k) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k === S.day) return;
  S.day = k; S.bulk = false; S.svcOpen = {};
  if (S.db && S.started) subDay();
  renderAll();
}
function setTab(t) { if (!TABS.includes(t)) return; S.tab = t; renderTabs(); }

/* ---------- rôle (éditeur ou lecteur) ---------- */
function applyRole(role) {
  S.role = role; S.canWrite = role === "editeur"; S.canEdit = S.canWrite;
  document.body.classList.toggle("ro", !S.canWrite);
}
/* Les règles de sécurité n'autorisent la lecture du document « acces/editeur » qu'aux éditeurs :
   c'est ainsi que l'application sait si ce compte peut modifier. */
async function probeRole() {
  const k = "pam.role." + S.uid;
  try {
    await S.db.doc("acces/editeur").get({ source: "server" });
    lsSet(k, "editeur"); return "editeur";
  } catch (e) {
    if (e && e.code === "permission-denied") { lsSet(k, "lecteur"); return "lecteur"; }
    return null;
  }
}

/* ---------- connexion ---------- */
const AUTH_MSG = {
  "auth/invalid-credential": "Identifiant ou mot de passe incorrect.",
  "auth/wrong-password": "Identifiant ou mot de passe incorrect.",
  "auth/user-not-found": "Identifiant ou mot de passe incorrect.",
  "auth/invalid-email": "Identifiant invalide. Saisissez l'adresse e-mail de votre compte.",
  "auth/user-disabled": "Ce compte est désactivé. Contactez le service général.",
  "auth/too-many-requests": "Trop de tentatives. Patientez quelques minutes puis réessayez.",
  "auth/network-request-failed": "Pas de connexion internet. Réessayez quand le réseau est disponible.",
  "auth/operation-not-allowed": "La connexion par e-mail n'est pas activée dans Firebase (Authentication, Mode de connexion).",
  "auth/configuration-not-found": "L'authentification n'est pas activée dans Firebase : ouvrez Authentication et touchez « Commencer ».",
  "auth/unauthorized-domain": "Ce site n'est pas autorisé dans Firebase (Authentication, Paramètres, Domaines autorisés).",
  "auth/invalid-api-key": "La clé Firebase enregistrée est incorrecte. Ouvrez Configuration et recollez le bloc.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "La clé Firebase enregistrée est incorrecte. Ouvrez Configuration et recollez le bloc."
};
function setLoginMsg(msg, ok) { const el = $("lgErr"); el.textContent = msg || ""; el.className = ok ? "ok" : "err"; }
function loginId() {
  let id = $("lgId").value.trim().toLowerCase();
  if (id && id.indexOf("@") < 0 && cfg.domaineIdentifiant) id = id + "@" + String(cfg.domaineIdentifiant).replace(/^@/, "");
  return id;
}
async function startSession(user) {
  S.uid = user.uid; S.email = String(user.email || "").toLowerCase(); S.who = niceName(S.email);
  showView("boot");
  let role = lsGet("pam.role." + S.uid);
  if (role) {
    probeRole().then(r => { if (r && r !== S.role) { applyRole(r); renderAll(); } });
  } else {
    role = (await probeRole()) || "lecteur";
  }
  applyRole(role);
  beginData();
  showView("appView");
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) { /* facultatif */ } }
}
function onUser(user) {
  if (!user) {
    endSession(); showView("loginView");
    setTimeout(() => { try { $("lgId").focus(); } catch (e) { /* facultatif */ } }, 60);
    return;
  }
  if (S.started && S.uid === user.uid) return;
  startSession(user).catch(() => showGate("Connexion impossible", "Une erreur est survenue au démarrage. Vérifiez le réseau, puis réessayez.", { retry: true, logout: true }));
}
async function logout() {
  if (S.pending) { toast("Des modifications ne sont pas encore envoyées. Attendez le retour du réseau avant de vous déconnecter."); return; }
  try {
    stopAll();
    await S.auth.signOut();
    try { await S.db.terminate(); await S.db.clearPersistence(); } catch (e) { /* cache déjà vide */ }
  } catch (e) { /* on recharge quand même */ }
  location.reload();
}

/* ---------- chargement de Firebase ---------- */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = src; s.crossOrigin = "anonymous";
    s.onload = resolve; s.onerror = () => reject(new Error("chargement impossible : " + src));
    document.head.appendChild(s);
  });
}
async function loadFirebase() {
  if (window.firebase && window.firebase.initializeApp) return;
  const base = "https://www.gstatic.com/firebasejs/" + FB_VERSION + "/";
  await loadScript(base + "firebase-app-compat.js");
  await loadScript(base + "firebase-auth-compat.js");
  await loadScript(base + "firebase-firestore-compat.js");
}
async function initCloud() {
  try { await loadFirebase(); }
  catch (e) { showGate("Connexion requise", "Le premier lancement a besoin d'internet pour charger l'application. Vérifiez le réseau, puis réessayez.", { retry: true }); return; }
  try {
    if (!window.firebase.apps || !window.firebase.apps.length) window.firebase.initializeApp(fbc);
    S.auth = window.firebase.auth(); S.auth.languageCode = "fr";
    S.db = window.firebase.firestore();
    try { S.db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) { /* réglage facultatif */ }
    try { await S.db.enablePersistence({ synchronizeTabs: true }); } catch (e) { /* cache hors ligne indisponible : on continue sans */ }
  } catch (e) {
    showGate("Configuration incorrecte", "Les valeurs Firebase enregistrées ne sont pas valides. Ouvrez la configuration pour les corriger.", { retry: true, setup: true });
    return;
  }
  S.auth.onAuthStateChanged(onUser);
}
function startDemo() {
  S.db = window.createDemoDb("pam.demo.v1");
  S.uid = "demo"; S.who = "Démonstration";
  applyRole("editeur");
  setBanner("Mode démonstration : les données restent sur ce téléphone et ne sont partagées avec personne. Pour partager avec le commandant : touchez l'icône du compte (en haut à droite), puis « Configuration et invitation ».");
  beginData(); showView("appView");
}

/* ---------- installation sur le téléphone ---------- */
let deferredPrompt = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function renderInstall() {
  const native = !!deferredPrompt && !isStandalone();
  const ios = isIOS() && !isStandalone();
  const dismissed = lsGet("pam.inst.no") === "1";
  $("installBar").hidden = !((native || ios) && !dismissed);
  $("installGo").hidden = !native;
  setText($("installTxt"), native ? "Installez l'application sur ce téléphone pour l'ouvrir comme les autres applications." : "Pour installer : touchez le bouton Partager de Safari, puis « Sur l'écran d'accueil ».");
  setText($("installLater"), native ? "Plus tard" : "Compris");
  $("installBtn").hidden = !native; $("iosHint").hidden = !ios; $("menuHint").hidden = native || ios || isStandalone();
}
async function doInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  try { await deferredPrompt.userChoice; } catch (e) { /* choix ignoré */ }
  deferredPrompt = null; renderInstall();
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; renderInstall(); });
window.addEventListener("appinstalled", () => { deferredPrompt = null; renderInstall(); toast("Application installée"); });
$("installGo").onclick = doInstall;
$("installBtn").onclick = () => { closeAcct(); doInstall(); };
$("installLater").onclick = () => { lsSet("pam.inst.no", "1"); renderInstall(); };

/* ---------- assistant de configuration ---------- */
const setMsg = (el, msg, ok) => { el.textContent = msg || ""; el.className = ok ? "ok" : "err"; };
async function copyField(el, okMsg) {
  const v = el.value;
  try { await navigator.clipboard.writeText(v); toast(okMsg); }
  catch (e) {
    el.focus(); el.select();
    try { el.setSelectionRange(0, v.length); } catch (x) { /* facultatif */ }
    toast("Texte sélectionné : copiez-le avec le menu du téléphone");
  }
}
const EMAIL_RE = /^[^\s@,;'"\\<>]+@[^\s@,;'"\\<>]+\.[^\s@,;'"\\<>]+$/;
function parseEmails(txt) {
  const ok = [], bad = [];
  String(txt || "").split(/[\s,;]+/).forEach(raw => {
    const x = raw.trim().toLowerCase(); if (!x) return;
    if (!EMAIL_RE.test(x)) bad.push(raw); else if (ok.indexOf(x) < 0) ok.push(x);
  });
  return { ok: ok, bad: bad };
}
function buildRules(ed, rd) {
  const list = a => "[" + a.map(x => "'" + x + "'").join(", ") + "]";
  return [
    "// Règles de sécurité « Prise d'âmes » préparées par l'application.",
    "// Éditeurs : lecture et modification. Lecteurs : consultation seulement. Toute autre personne : aucun accès.",
    "rules_version = '2';",
    "service cloud.firestore {",
    "  match /databases/{database}/documents {",
    "",
    "    function editeurs() {",
    "      return " + list(ed) + ";",
    "    }",
    "    function lecteurs() {",
    "      return " + list(rd) + ";",
    "    }",
    "",
    "    function connecte() {",
    "      return request.auth != null && request.auth.token.email != null;",
    "    }",
    "    function estEditeur() {",
    "      return connecte() && request.auth.token.email.lower() in editeurs();",
    "    }",
    "    function estLecteur() {",
    "      return connecte() && request.auth.token.email.lower() in lecteurs();",
    "    }",
    "    function peutLire() {",
    "      return estEditeur() || estLecteur();",
    "    }",
    "",
    "    match /effectif/{id} {",
    "      allow read: if peutLire();",
    "      allow write: if estEditeur();",
    "    }",
    "",
    "    match /groupes/{id} {",
    "      allow read: if peutLire();",
    "      allow write: if estEditeur();",
    "    }",
    "",
    "    match /typesServices/{id} {",
    "      allow read: if peutLire();",
    "      allow write: if estEditeur();",
    "    }",
    "",
    "    match /jours/{jour} {",
    "      allow read: if peutLire();",
    "      allow write: if estEditeur();",
    "      match /services/{sid} {",
    "        allow read: if peutLire();",
    "        allow write: if estEditeur();",
    "      }",
    "    }",
    "",
    "    match /acces/editeur {",
    "      allow read: if estEditeur();",
    "    }",
    "  }",
    "}"
  ].join("\n");
}
const inviteLink = () => new URL("./", location.href).href + "#pam=" + encodeInvite(curCfg);

function renderSetup() {
  const on = !!curCfg;
  const st = $("setupStatus");
  st.textContent = on ? "Relié au projet « " + curCfg.projectId + " »" + (cfgSource === "file" ? " (fichier config.js)." : ".") : "Cette application n'est pas encore reliée à un peloton.";
  st.className = "setup-status" + (on ? " ok" : "");
  $("cfgBox").hidden = on; $("cfgDone").hidden = !on;
  $("setupReset").hidden = !(on && cfgSource === "local");
  $("setupAdmin").hidden = !on;
  $("invCard").hidden = !on || cfgSource === "file";
  $("invOut").value = on && cfgSource !== "file" ? inviteLink() : "";
  $("setupGo").hidden = !on;
  $("setupDemo").hidden = on || (S.mode === "demo" && S.started);
  $("setupBack").hidden = !S.setupBack;
  if (!$("edIn").value) $("edIn").value = lsGet("pam.setup.ed") || "";
  if (!$("rdIn").value) $("rdIn").value = lsGet("pam.setup.rd") || "";
}
function openSetup(back) {
  S.setupBack = back || "";
  renderSetup(); showView("setupView");
  try { window.scrollTo(0, 0); } catch (e) { /* facultatif */ }
}
function leaveSetup() {
  const b = S.setupBack; S.setupBack = "";
  if (b === "appView" && S.started) showView("appView");
  else if (b === "loginView" || b === "gateView") showView(b);
  else location.reload();
}
async function resetCfg() {
  if (S.pending) { toast("Des modifications ne sont pas encore envoyées. Attendez le retour du réseau."); return; }
  try {
    stopAll();
    if (S.auth) await S.auth.signOut();
    if (S.db && S.db.terminate) { await S.db.terminate(); await S.db.clearPersistence(); }
  } catch (e) { /* on continue quand même */ }
  lsDel("pam.cfg"); lsDel("pam.demo.on");
  location.reload();
}
function showJoin(c) {
  setText($("joinProj"), c.projectId);
  $("joinGo").onclick = () => {
    lsSet("pam.cfg", JSON.stringify(c));
    if (!storedCfg()) { toast("Le téléphone refuse d'enregistrer la configuration (navigation privée ?). Ouvrez le lien dans une fenêtre normale."); return; }
    clearHash(); location.reload();
  };
  $("joinNo").onclick = () => { clearHash(); openSetup(""); };
  showView("joinView");
}

$("cfgSave").onclick = () => {
  const r = extractConfig($("cfgIn").value);
  if (r.error) { setMsg($("cfgMsg"), r.error); return; }
  lsSet("pam.cfg", JSON.stringify(r.cfg));
  if (!storedCfg()) { setMsg($("cfgMsg"), "Le téléphone refuse d'enregistrer la configuration (navigation privée ?). Ouvrez l'application dans une fenêtre normale."); return; }
  curCfg = r.cfg; cfgSource = "local"; $("cfgIn").value = ""; setMsg($("cfgMsg"), "");
  renderSetup(); toast("Application reliée au projet « " + r.cfg.projectId + " »");
};
$("setupReset").onclick = () => {
  const b = $("setupReset");
  if (b.dataset.armed) { resetCfg(); return; }
  b.dataset.armed = "1"; b.textContent = "Confirmer : effacer la configuration de ce téléphone";
  setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Changer de projet Firebase"; } }, 4000);
};
$("rulesGen").onclick = () => {
  const ed = parseEmails($("edIn").value), rd = parseEmails($("rdIn").value), bad = ed.bad.concat(rd.bad);
  if (bad.length) { setMsg($("rulesMsg"), "Adresse incorrecte : " + bad.join(", ")); return; }
  if (!ed.ok.length) { setMsg($("rulesMsg"), "Saisissez au moins l'adresse de l'éditeur (la vôtre)."); return; }
  lsSet("pam.setup.ed", $("edIn").value.trim()); lsSet("pam.setup.rd", $("rdIn").value.trim());
  $("rulesOut").value = buildRules(ed.ok, rd.ok); $("rulesBox").hidden = false;
  setMsg($("rulesMsg"), "Règles prêtes : copiez-les, puis collez-les dans Firebase (onglet Règles).", true);
};
$("rulesCopy").onclick = () => copyField($("rulesOut"), "Règles copiées");
$("invCopy").onclick = () => copyField($("invOut"), "Lien copié");
if (navigator.share) $("invShare").hidden = false;
$("invShare").onclick = async () => {
  try { await navigator.share({ title: "Prise d'âmes", text: "Prise d'âmes : ouvrez ce lien pour relier l'application, puis connectez-vous avec le compte qui vous a été créé.", url: $("invOut").value }); }
  catch (e) { if (!e || e.name !== "AbortError") $("invCopy").click(); }
};
$("setupGo").onclick = () => location.reload();
$("setupBack").onclick = leaveSetup;
$("setupDemo").onclick = () => { lsSet("pam.demo.on", "1"); startDemo(); };
$("lgSetup").onclick = () => openSetup("loginView");
$("gateSetup").onclick = () => openSetup("gateView");
$("setupBtn").onclick = () => { closeAcct(); openSetup("appView"); };

/* ---------- fenêtre de saisie : groupes et services ---------- */
const pupKey = m => normPup(m.pupitre) || "~autres";
const checkedM = () => Array.from($("shForm").querySelectorAll("input[data-m]:checked")).map(x => x.dataset.m);
const checkedG = () => Array.from($("shForm").querySelectorAll("input[data-g]:checked")).map(x => x.dataset.g);
function pickBlock(act, sel) {
  if (!act.length) return '<p class="muted">La liste du peloton est vide. Ajoutez d\'abord les éléments (onglet Effectif, « Gérer la liste du peloton »).</p>';
  const seen = new Map();
  act.forEach(m => { const k = pupKey(m); if (k !== "~autres" && !seen.has(k)) seen.set(k, cap(m.pupitre.trim())); });
  const chips = Array.from(seen, ([k, label]) => '<button type="button" class="chip" data-pp="' + esc(k) + '">' + esc(label) + "</button>").join("");
  const rows = act.map(m => '<label class="pick"><input type="checkbox" data-m="' + esc(m.id) + '" data-p="' + esc(pupKey(m)) + '"' + (sel.has(m.id) ? " checked" : "") + '><span class="pk"><span class="gr">' + esc(m.grade) + '</span><span class="nm">' + esc(m.nom) + '</span><span class="pu">' + esc(m.pupitre || "Sans pupitre") + "</span></span></label>").join("");
  return '<div class="pickhead"><p class="muted pcnt"></p><div class="pickacts"><button type="button" class="link" data-a="all">Tout cocher</button><button type="button" class="link" data-a="none">Tout décocher</button></div></div>' +
    (chips ? '<p class="lbl">Cocher tout un pupitre</p><div class="chips pupchips">' + chips + "</div>" : "") +
    '<div class="picklist">' + rows + "</div>";
}
function updateSheet() {
  const sh = S.sheet; if (!sh) return;
  const nm = checkedM().length, f = $("shForm");
  f.querySelectorAll(".pcnt").forEach(el => { el.textContent = plural(nm, "élément coché", "éléments cochés"); });
  const cnt = $("sCnt"); if (cnt) cnt.textContent = nm ? "(" + nm + ")" : "";
  const el = $("sEng"); if (!el) return;
  const g = engagement(checkedG(), checkedM(), actives(), statuts());
  el.textContent = !g.all.length ? "Aucun élément engagé pour le moment."
    : plural(g.all.length, "élément engagé", "éléments engagés") + (sh.type === "svc" && g.indis.length ? ", dont " + plural(g.indis.length, "indisponible", "indisponibles") + " ce jour" : "");
}
function openSheet(spec, focusId) {
  S.sheet = spec;
  setText($("shTitle"), spec.title); setText($("shMsg"), "");
  $("shForm").innerHTML = spec.html; $("shForm").scrollTop = 0;
  const del = $("shDel"); del.hidden = !spec.id; del.textContent = "Supprimer"; delete del.dataset.armed;
  $("sheet").hidden = false;
  document.body.classList.add("noscroll");
  try { $("appView").inert = true; } catch (e) { /* facultatif */ }
  S.sheetOpener = document.activeElement;
  try { history.pushState({ pamSheet: 1 }, ""); S.sheetPush = true; } catch (e) { S.sheetPush = false; }
  updateSheet();
  const first = focusId && $(focusId), box = document.querySelector(".sheet-in");
  try { (first || box).focus(); } catch (e) { /* facultatif */ }
}
function closeSheet(fromPop) {
  if (!S.sheet) return;
  S.sheet = null;
  $("sheet").hidden = true; $("shForm").innerHTML = "";
  document.body.classList.remove("noscroll");
  try { $("appView").inert = false; } catch (e) { /* facultatif */ }
  const push = S.sheetPush; S.sheetPush = false;
  if (push && !fromPop) { try { history.back(); } catch (e) { /* facultatif */ } }
  const o = S.sheetOpener; S.sheetOpener = null;
  if (o && o.isConnected && o.focus) { try { o.focus(); } catch (e) { /* facultatif */ } }
}
window.addEventListener("popstate", () => { if (S.sheet) closeSheet(true); });

function openGroup(id) {
  if (!S.canEdit) return;
  if (S.rulesOld) { toast(MSG_RULES); return; }
  const g = id ? S.groups.get(id) : null; if (id && !g) return;
  const orig = arr(g && g.membres);
  openSheet({ type: "group", id: id || null, orig: orig, title: g ? "Modifier le groupe" : "Nouveau groupe",
    html: '<label class="field">Nom du groupe<input id="gNom" maxlength="40" placeholder="Fanfare" value="' + esc(g ? g.nom : "") + '"></label>' +
      '<p class="muted small">Cochez les éléments qui font partie du groupe.</p>' + pickBlock(actives(), new Set(orig)) }, g ? "" : "gNom");
}
function openService(kind, id) {
  if (!S.canWrite) return;
  if (kind === "tpl" && S.rulesOld) { toast(MSG_RULES); return; }
  const src = id ? (kind === "tpl" ? S.tpl.get(id) : S.svc.find(v => v.id === id)) : null;
  if (id && !src) return;
  const v = src || {}, act = actives(), actIds = new Set(act.map(m => m.id)), gsel = new Set(arr(v.groupes)), msel = new Set(arr(v.membres)), gl = groupList();
  const gHtml = gl.length
    ? '<div class="gpicks">' + gl.map(g => '<label class="gpick"><input type="checkbox" data-g="' + esc(g.id) + '"' + (gsel.has(g.id) ? " checked" : "") + "><span>" + esc(g.nom) + " <i>" + g.membres.filter(x => actIds.has(x)).length + "</i></span></label>").join("") + "</div>"
    : '<p class="muted small">' + (S.rulesOld ? MSG_RULES : "Aucun groupe pour le moment : vous pouvez en créer dans l'onglet Effectif.") + "</p>";
  openSheet({ type: kind, id: id || null, orig: arr(v.membres), title: kind === "tpl" ? (id ? "Modifier le service habituel" : "Nouveau service habituel") : (id ? "Modifier le service" : "Nouveau service"),
    html: (kind === "tpl" ? '<p class="muted small">Ce service sera proposé dans « Ajouter un service » : un seul toucher suffit pour le mettre sur le jour affiché.</p>' : "") +
      '<label class="field">Service<input id="sTitre" list="dlSvc" maxlength="60" placeholder="Levée des couleurs" value="' + esc(v.titre || "") + '"></label>' +
      '<div class="fgrid"><label class="field">Heure<input id="sHeure" type="time" value="' + esc(v.heure || "") + '"></label>' +
      '<label class="field">Lieu<input id="sLieu" maxlength="60" placeholder="Place d\'armes" value="' + esc(v.lieu || "") + '"></label></div>' +
      (kind === "svc" ? '<label class="field">Précision (facultatif)<input id="sEff" maxlength="60" placeholder="Tenue, consigne…" value="' + esc(v.eff || "") + '"></label>' : "") +
      '<fieldset class="gset"><legend class="lbl">Groupes engagés</legend>' + gHtml + "</fieldset>" +
      '<details class="indiv"' + (msel.size ? " open" : "") + '><summary>Éléments choisis un à un <span id="sCnt" class="muted"></span></summary>' + pickBlock(act, msel) + "</details>" +
      '<p id="sEng" class="eng-live" aria-live="polite"></p>' +
      (kind === "svc" && !id && !S.rulesOld ? '<label class="chk"><input type="checkbox" id="sKeep"><span>Ajouter aussi à mes services habituels</span></label>' : "") }, id ? "" : "sTitre");
}
const shMsg = t => setText($("shMsg"), t || "");
function saveGroup() {
  const sh = S.sheet, nom = $("gNom").value.trim();
  if (!nom) { shMsg("Donnez un nom au groupe."); $("gNom").focus(); return; }
  if (groupList().some(g => g.id !== sh.id && g.nom.toLowerCase() === nom.toLowerCase())) { shMsg("Un groupe porte déjà ce nom."); $("gNom").focus(); return; }
  const shown = new Set(actives().map(m => m.id));
  const data = { nom: nom, membres: checkedM().concat(arr(sh.orig).filter(id => !shown.has(id))) }, col = S.db.collection("groupes");
  guardOpt(sh.id ? col.doc(sh.id).set(data) : col.add(data));
  toast(sh.id ? "Groupe enregistré" : "Groupe « " + nom + " » créé");
  closeSheet();
}
function saveService() {
  const sh = S.sheet, titre = $("sTitre").value.trim();
  if (!titre) { shMsg("Donnez un nom au service."); $("sTitre").focus(); return; }
  const shown = new Set(actives().map(m => m.id));
  const base = { titre: titre, heure: $("sHeure").value || "", lieu: $("sLieu").value.trim(), groupes: checkedG(), membres: checkedM().concat(arr(sh.orig).filter(id => !shown.has(id))) };
  if (sh.type === "tpl") {
    const col = S.db.collection("typesServices");
    guardOpt(sh.id ? col.doc(sh.id).set(base) : col.add(base));
    toast(sh.id ? "Service habituel enregistré" : "Service habituel créé");
  } else if (sh.id) {
    guard(svcCol().doc(sh.id).update(Object.assign({}, base, { eff: $("sEff").value.trim() })));
    toast("Service enregistré");
  } else {
    const data = Object.assign({}, base, { eff: $("sEff").value.trim(), etat: "prevu", note: "" }), keep = !!($("sKeep") && $("sKeep").checked);
    if (keep) { const ref = S.db.collection("typesServices").doc(); guardOpt(ref.set(base)); data.tpl = ref.id; }
    guard(svcCol().add(data));
    toast(keep ? "Service ajouté et gardé dans vos services habituels" : "Service ajouté");
  }
  closeSheet();
}
function addFromTpl(tid) {
  const t = S.tpl.get(tid); if (!t || !S.canWrite) return;
  guard(svcCol().add({ titre: t.titre || "Service", heure: t.heure || "", lieu: t.lieu || "", eff: "", etat: "prevu", note: "", groupes: arr(t.groupes), membres: arr(t.membres), tpl: tid }));
  toast("Service ajouté");
}

$("shForm").onsubmit = e => { e.preventDefault(); if (!S.sheet || !S.canWrite) return; if (S.sheet.type === "group") saveGroup(); else saveService(); };
$("shForm").addEventListener("change", updateSheet);
$("shForm").addEventListener("input", () => shMsg(""));
$("shForm").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const boxes = Array.from($("shForm").querySelectorAll("input[data-m]"));
  if (b.dataset.a) { boxes.forEach(x => { x.checked = b.dataset.a === "all"; }); updateSheet(); }
  else if (b.dataset.pp) { const bx = boxes.filter(x => x.dataset.p === b.dataset.pp), all = bx.every(x => x.checked); bx.forEach(x => { x.checked = !all; }); updateSheet(); }
});
$("shCancel").onclick = () => closeSheet();
$("shClose").onclick = () => closeSheet();
$("shDel").onclick = () => {
  const sh = S.sheet, b = $("shDel"); if (!sh || !sh.id || !S.canWrite) return;
  if (!b.dataset.armed) {
    b.dataset.armed = "1"; b.textContent = "Confirmer la suppression";
    setTimeout(() => { if (b.isConnected && b.dataset.armed) { delete b.dataset.armed; b.textContent = "Supprimer"; } }, 3500);
    return;
  }
  if (sh.type === "group") { guardOpt(S.db.collection("groupes").doc(sh.id).delete()); if (S.group === sh.id) S.group = "ALL"; toast("Groupe supprimé"); }
  else { guardOpt(S.db.collection("typesServices").doc(sh.id).delete()); toast("Service habituel supprimé"); }
  closeSheet(); renderAll();
};

/* ---------- événements ---------- */
function closeAcct() { $("acct").hidden = true; $("menuBtn").setAttribute("aria-expanded", "false"); }
$("menuBtn").onclick = e => { e.stopPropagation(); const open = $("acct").hidden; $("acct").hidden = !open; $("menuBtn").setAttribute("aria-expanded", String(open)); };
document.addEventListener("click", e => { if (!$("acct").hidden && !$("acct").contains(e.target)) closeAcct(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (S.sheet) closeSheet(); else closeAcct(); } });
$("logoutBtn").onclick = logout;
$("gateOut").onclick = logout;
$("gateRetry").onclick = () => location.reload();

$("loginForm").onsubmit = async e => {
  e.preventDefault();
  const id = loginId(), pw = $("lgPw").value;
  setLoginMsg("");
  if (!id || !pw) { setLoginMsg("Saisissez votre identifiant et votre mot de passe."); return; }
  $("lgGo").disabled = true; setText($("lgGo"), "Connexion…");
  try { await S.auth.signInWithEmailAndPassword(id, pw); $("lgPw").value = ""; }
  catch (err) { setLoginMsg(AUTH_MSG[err && err.code] || "Connexion impossible. Vérifiez vos informations et le réseau."); }
  finally { $("lgGo").disabled = false; setText($("lgGo"), "Se connecter"); }
};
$("lgForgot").onclick = async () => {
  const id = loginId();
  if (!id) { setLoginMsg("Saisissez d'abord votre identifiant, puis touchez « Mot de passe oublié »."); return; }
  try { await S.auth.sendPasswordResetEmail(id); setLoginMsg("Si ce compte existe, un e-mail de réinitialisation vient d'être envoyé.", true); }
  catch (err) { setLoginMsg(err && err.code === "auth/network-request-failed" ? AUTH_MSG["auth/network-request-failed"] : "Impossible d'envoyer l'e-mail. Demandez un nouveau mot de passe au service général."); }
};

$("prev").onclick = () => goDay(shift(S.day, -1));
$("next").onclick = () => goDay(shift(S.day, 1));
$("today").onclick = () => goDay(todayKey());
$("dateIn").onchange = e => { if (e.target.value) goDay(e.target.value); };
document.querySelector(".tabs").onclick = e => { const b = e.target.closest(".tab"); if (b) { setTab(b.dataset.tab); try { location.hash = b.dataset.tab; } catch (x) { /* facultatif */ } } };
window.addEventListener("hashchange", () => setTab(location.hash.slice(1)));
$("chips").onclick = e => { const b = e.target.closest(".chip"); if (!b) return; S.filter = (S.filter === b.dataset.f && b.dataset.f !== "ALL") ? "ALL" : b.dataset.f; renderSummary(); renderRoster(); };
$("grpChips").onclick = e => {
  const b = e.target.closest(".gchip"); if (!b) return;
  const g = b.dataset.g; S.group = (S.group === g && g !== "ALL") ? "ALL" : g; S.bulk = false;
  renderGroups(); renderSummary(); renderRoster(); renderPup();
};
$("grpNew").onclick = () => openGroup(null);
$("grpEdit").onclick = () => { if (S.group !== "ALL") openGroup(S.group); };
$("roster").addEventListener("change", e => {
  const li = e.target.closest(".row"); if (!li || !S.canWrite) return;
  if (e.target.matches("select")) setStatus(li.dataset.id, e.target.value);
  else if (e.target.matches(".note")) setNote(li.dataset.id, e.target.value);
});
$("bulk").onclick = () => { if (!S.bulk) { S.bulk = true; renderSummary(); } else { S.bulk = false; bulkPresent(); renderSummary(); } };
$("bulkNo").onclick = () => { S.bulk = false; renderSummary(); };

$("svcList").addEventListener("change", e => {
  const li = e.target.closest(".svc"); if (!li || !S.canWrite) return; const id = li.dataset.id;
  if (e.target.matches("select")) { const v = e.target.value; guard(svcCol().doc(id).update(v === "nonfait" ? { etat: v } : { etat: v, note: "" })); }
  else if (e.target.matches(".note")) { guard(svcCol().doc(id).update({ note: e.target.value.trim() })); }
});
$("svcList").addEventListener("click", e => {
  const li = e.target.closest(".svc"); if (!li) return;
  if (e.target.closest(".es")) { const id = li.dataset.id; S.svcOpen[id] = !S.svcOpen[id]; renderServices(); return; }
  if (!S.canWrite) return;
  if (e.target.closest(".edit")) { openService("svc", li.dataset.id); return; }
  const b = e.target.closest(".del"); if (!b) return;
  if (b.dataset.armed) { guard(svcCol().doc(li.dataset.id).delete()); }
  else { b.dataset.armed = "1"; b.textContent = "Confirmer la suppression"; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Supprimer"; } }, 3500); }
});
$("svcNew").onclick = () => openService("svc", null);
$("tplNew").onclick = () => openService("tpl", null);
$("tplChips").onclick = e => {
  const b = e.target.closest(".tchip"); if (!b || !S.canWrite) return;
  if (b.classList.contains("on") && !b.dataset.armed) {
    const html = b.innerHTML; b.dataset.armed = "1"; b.textContent = "Ajouter encore ?";
    setTimeout(() => { if (b.isConnected && b.dataset.armed) { delete b.dataset.armed; b.innerHTML = html; } }, 3500);
    return;
  }
  addFromTpl(b.dataset.t);
};
$("tplList").addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b || !S.canWrite) return;
  if (b.dataset.act === "tpl-edit") openService("tpl", b.closest(".mrow").dataset.t);
});
$("copyPrev").onclick = async () => {
  if (!S.canWrite) return;
  try {
    const snap = await S.db.doc("jours/" + shift(S.day, -1)).collection("services").get();
    if (snap.empty) { toast("Aucun service enregistré la veille."); return; }
    snap.docs.forEach(d => {
      const v = d.data();
      guard(svcCol().add(Object.assign({ titre: v.titre || "", heure: v.heure || "", lieu: v.lieu || "", eff: v.eff || "", etat: "prevu", note: "", groupes: arr(v.groupes), membres: arr(v.membres) }, v.tpl ? { tpl: v.tpl } : {})));
    });
    toast(snap.size + " service" + (snap.size > 1 ? "s" : "") + " repris de la veille");
  } catch (err) { toast("Impossible de lire les services de la veille. Réessayez avec le réseau."); }
};

$("obs").onchange = e => { if (S.canWrite) writeDay({ observation: e.target.value.trim() }); };
$("copyRep").onclick = async () => {
  const ta = $("repText"); ta.value = buildReport();
  try { await navigator.clipboard.writeText(ta.value); toast("Compte rendu copié"); }
  catch (e) { ta.focus(); ta.select(); try { ta.setSelectionRange(0, ta.value.length); } catch (x) { /* facultatif */ } toast("Texte sélectionné : copiez-le avec le menu du téléphone"); }
};
if (navigator.share) $("shareRep").hidden = false;
$("shareRep").onclick = async () => {
  const text = buildReport();
  try { await navigator.share({ title: "Prise d'âmes", text: text }); }
  catch (e) { if (!e || e.name !== "AbortError") $("copyRep").click(); }
};
$("hist").onclick = e => { const b = e.target.closest(".hrow"); if (!b) return; goDay(b.dataset.d); setTab("effectif"); try { location.hash = "effectif"; } catch (x) { /* facultatif */ } };

$("addForm").onsubmit = e => {
  e.preventDefault(); if (!S.canEdit) return;
  const nom = $("aNom").value.trim(); if (!nom) return;
  guard(S.db.collection("effectif").add({ grade: $("aGrade").value.trim().toUpperCase(), nom: nom, pupitre: cap($("aPup").value.trim()), actif: true }));
  $("addForm").reset(); toast("Élément ajouté"); $("aGrade").focus();
};
function parseLines(txt) {
  const out = [];
  txt.split(/\r?\n/).forEach(raw => {
    const line = raw.trim(); if (!line) return;
    const parts = line.split(/\s*[;\t|]\s*|\s*,\s*/);
    const toks = parts[0].trim().split(/\s+/); let grade = "";
    const t0 = toks[0].replace(/\./g, "").toUpperCase();
    if (toks.length > 1 && RANKS.includes(t0)) { grade = t0; toks.shift(); }
    const nom = toks.join(" ").trim(); if (!nom) return;
    out.push({ grade: grade, nom: nom, pupitre: cap((parts[1] || "").trim()), actif: true });
  });
  return out;
}
$("impForm").onsubmit = e => {
  e.preventDefault(); if (!S.canEdit) return;
  const rows = parseLines($("impTxt").value);
  if (!rows.length) { toast("Rien à importer : saisissez une ligne par élément."); return; }
  const have = new Set(members().map(m => (m.grade + "|" + m.nom).toLowerCase()));
  const fresh = rows.filter(r => !have.has((r.grade + "|" + r.nom).toLowerCase()));
  if (!fresh.length) { toast("Ces éléments figurent déjà dans la liste."); return; }
  const col = S.db.collection("effectif");
  fresh.forEach(r => guard(col.add(r)));
  toast(fresh.length + " élément" + (fresh.length > 1 ? "s" : "") + " ajouté" + (fresh.length > 1 ? "s" : ""));
  $("impTxt").value = "";
};
$("mlist").addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b || !S.canEdit) return;
  const li = b.closest(".mrow"), id = li.dataset.id, a = b.dataset.act;
  if (a === "edit") { S.editing = id; renderManage(true); }
  else if (a === "cancel") { S.editing = null; renderManage(true); }
  else if (a === "save") {
    const g = k => li.querySelector('[data-k="' + k + '"]').value.trim();
    const nom = g("nom"); if (!nom) { toast("Le nom est obligatoire."); return; }
    S.editing = null;
    guard(S.db.collection("effectif").doc(id).update({ grade: g("grade").toUpperCase(), nom: nom, pupitre: cap(g("pupitre")) }));
    renderManage(true);
  }
  else if (a === "retire") { guard(S.db.collection("effectif").doc(id).update({ actif: false })); }
  else if (a === "restore") { guard(S.db.collection("effectif").doc(id).update({ actif: true })); }
});

window.addEventListener("online", () => {
  S.offline = false; renderLive();
  if (S.mode === "cloud" && S.uid && S.started) probeRole().then(r => { if (r && r !== S.role) { applyRole(r); renderAll(); } });
});
window.addEventListener("offline", () => { S.offline = true; renderLive(); });

function checkDate() {
  const t = todayKey();
  if (t !== S.today) { const was = S.day === S.today; S.today = t; if (was && S.started) goDay(t); else renderHead(); }
}
setInterval(checkDate, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDate(); });

/* ---------- démarrage ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => { /* hors HTTPS : sans mode hors ligne */ }); });
}
setTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "effectif");
renderHead(); renderInstall();
const invite = inviteFromHash();
if (hasFirebase) {
  if (invite) {
    clearHash();
    toast(invite.cfg && invite.cfg.projectId === fbc.projectId ? "Cette application est déjà reliée à votre peloton." : "Cette application est déjà reliée à un autre projet. Pour en changer : Configuration, puis « Changer de projet Firebase ».");
  }
  initCloud();
} else if (invite && invite.cfg) {
  showJoin(invite.cfg);
} else if (invite) {
  clearHash(); openSetup("");
  setMsg($("cfgMsg"), "Ce lien d'invitation est incomplet ou abîmé. Demandez-en un nouveau au service général.");
} else if (lsGet("pam.demo.on") === "1") {
  startDemo();
} else {
  openSetup("");
}
})();
