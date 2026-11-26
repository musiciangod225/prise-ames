/* Base de données locale du mode démonstration.
   Les données restent sur l'appareil et ne sont partagées avec personne.
   Elle reproduit la petite partie de l'API Firestore dont l'application a besoin. */
(function () {
  "use strict";

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function deepMerge(a, b) {
    var out = isObj(a) ? clone(a) : {};
    Object.keys(b).forEach(function (k) { out[k] = isObj(b[k]) ? deepMerge(out[k], b[k]) : clone(b[k]); });
    return out;
  }
  function fail(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function newId() {
    var c = "abcdefghijklmnopqrstuvwxyz0123456789", s = "";
    for (var i = 0; i < 20; i++) s += c.charAt(Math.floor(Math.random() * c.length));
    return s;
  }
  function last(p) { return p.slice(p.lastIndexOf("/") + 1); }

  window.createDemoDb = function (storageKey) {
    var docs = {};
    var listeners = new Set();
    var meta = { fromCache: false, hasPendingWrites: false };

    function load() { try { var raw = localStorage.getItem(storageKey); docs = raw ? JSON.parse(raw) : {}; } catch (e) { docs = {}; } }
    function save() { try { localStorage.setItem(storageKey, JSON.stringify(docs)); } catch (e) { /* stockage indisponible : données gardées en mémoire */ } }
    function notify() { listeners.forEach(function (fire) { setTimeout(fire, 0); }); }
    function write(fn) {
      return new Promise(function (resolve, reject) {
        try { fn(); save(); notify(); resolve(); } catch (e) { reject(e); }
      });
    }

    function docSnap(path) {
      var d = docs[path];
      return { id: last(path), exists: d !== undefined, data: function () { return clone(d); }, metadata: meta };
    }
    function colSnap(col, q) {
      var rows = Object.keys(docs)
        .filter(function (p) { return p.indexOf(col + "/") === 0 && p.slice(col.length + 1).indexOf("/") < 0; })
        .map(function (p) { return { p: p, d: docs[p] }; });
      if (q.order) {
        var f = q.order.f, dir = q.order.dir === "desc" ? -1 : 1;
        rows = rows.filter(function (r) { return r.d[f] !== undefined; });
        rows.sort(function (a, b) { return (a.d[f] < b.d[f] ? -1 : a.d[f] > b.d[f] ? 1 : 0) * dir; });
      } else {
        rows.sort(function (a, b) { return a.p < b.p ? -1 : 1; });
      }
      if (q.lim) rows = rows.slice(0, q.lim);
      var ds = rows.map(function (r) {
        return { id: last(r.p), exists: true, data: function () { return clone(r.d); }, metadata: meta };
      });
      return { docs: ds, size: ds.length, empty: ds.length === 0, metadata: meta };
    }
    function subscribe(compute, next) {
      var alive = true;
      var fire = function () { if (alive) next(compute()); };
      listeners.add(fire);
      setTimeout(fire, 0);
      return function () { alive = false; listeners["delete"](fire); };
    }

    function docRef(path) {
      return {
        id: last(path), path: path,
        get: function () { return Promise.resolve(docSnap(path)); },
        set: function (data, opts) {
          return write(function () { docs[path] = opts && opts.merge ? deepMerge(docs[path], data) : clone(data); });
        },
        update: function (data) {
          return write(function () {
            if (docs[path] === undefined) throw fail("not-found", "Document introuvable");
            Object.keys(data).forEach(function (k) { docs[path][k] = clone(data[k]); });
          });
        },
        "delete": function () { return write(function () { delete docs[path]; }); },
        onSnapshot: function (next) { return subscribe(function () { return docSnap(path); }, next); },
        collection: function (sub) { return colRef(path + "/" + sub); }
      };
    }
    function colRef(path, q) {
      q = q || {};
      return {
        path: path,
        doc: function (id) { return docRef(path + "/" + (id || newId())); },
        add: function (data) { var r = docRef(path + "/" + newId()); return r.set(data).then(function () { return r; }); },
        orderBy: function (f, dir) { return colRef(path, { order: { f: f, dir: dir || "asc" }, lim: q.lim }); },
        limit: function (n) { return colRef(path, { order: q.order, lim: n }); },
        get: function () { return Promise.resolve(colSnap(path, q)); },
        onSnapshot: function (next) { return subscribe(function () { return colSnap(path, q); }, next); }
      };
    }

    load();
    window.addEventListener("storage", function (e) { if (e.key === storageKey) { load(); notify(); } });

    return {
      doc: docRef,
      collection: function (p) { return colRef(p); },
      terminate: function () { return Promise.resolve(); },
      clearPersistence: function () { docs = {}; save(); return Promise.resolve(); }
    };
  };
})();
