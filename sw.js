/* Carnet de révision : fonctionnement hors ligne et mise à jour en deux temps.
   La page (chiffrée) vient du réseau d'abord. Une page neuve attend (ATTENTE) sans remplacer la page gardée (PAGE) ; elle la
   remplace quand acces/ecran.html signale une ouverture complète et que tous ses fichiers sont sur l'appareil. Les fichiers de
   l'ancienne version sont retirés ensuite. Les ressources portent l'empreinte de leur contenu : la copie de l'appareil suffit.
   Les polices Google : copie gardée d'abord. Rien d'autre n'est intercepté (synchronisation Google Drive comprise).
   Le nom du cache ne change pas : le changer viderait le hors-ligne de tous les appareils. */
var V = "carnet-2";
var PAGE = new URL("./", self.registration.scope).href, ATTENTE = PAGE + "?attente";
self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(V).then(function (c) {
    return c.match(PAGE).then(function (x) { return c.addAll((x ? [] : [PAGE]).concat(["manifest.webmanifest", "icone-192.png"])); });
  }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function garder(cle, rep) { if (rep && rep.ok) { var c = rep.clone(); caches.open(V).then(function (x) { return x.put(cle, c); }).catch(function () {}); } return rep; }
function gardee(cle) { return caches.open(V).then(function (c) { return c.match(cle); }); }
self.addEventListener("fetch", function (e) {
  var r = e.request; if (r.method !== "GET") return;
  var u = new URL(r.url);
  if (u.origin === self.location.origin) {
    if (r.mode === "navigate") {
      var v = u.searchParams.get("v"), page = function () { return gardee(PAGE); };
      /* v=garde : la page neuve n'a pas pu s'ouvrir, on rend la page gardée ; v=neuf : sans le cache du navigateur */
      var reseau = function () { return fetch(v === "neuf" ? new Request(PAGE, { cache: "reload" }) : r).then(function (rep) { if (rep.status >= 500) throw new Error("site indisponible"); return garder(ATTENTE, rep); }); };
      e.respondWith(v === "garde" ? page().then(function (x) { return x || reseau(); }) : reseau().catch(function (err) { return page().then(function (x) { if (x) return x; throw err; }); }));
    } else if (/\/ressources\//.test(u.pathname) && r.cache !== "reload") {
      e.respondWith(gardee(r).then(function (x) { return x || fetch(r).then(function (rep) { return garder(r, rep); }); }));
    } else {
      e.respondWith(fetch(r).then(function (rep) { return garder(r, rep); }).catch(function (err) { return gardee(r).then(function (x) { if (x) return x; throw err; }); }));
    }
  } else if (u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com") {
    e.respondWith(gardee(r).then(function (x) { return x || fetch(r).then(function (rep) { return garder(r, rep); }); }));
  }
});
/* ouverture complète de la version « ver » : { ver, fichiers: ["ressources/….bin"] } */
self.addEventListener("message", function (e) {
  var d = e.data || {}; if (!d.ver || !Array.isArray(d.fichiers)) return;
  var est = function (rep) { return rep ? rep.text().then(function (t) { return t.indexOf('ver: "' + d.ver + '"') >= 0; }) : false; };
  var liste = d.fichiers.map(function (f) { return new URL(f, PAGE).href; });
  e.waitUntil(caches.open(V).then(async function (c) {
    for (var i = 0; i < liste.length; i++) if (!(await c.match(liste[i]))) await c.add(liste[i]);
    if (await est(await c.match(ATTENTE))) { await c.put(PAGE, await c.match(ATTENTE)); await c.delete(ATTENTE); }
    else if (!(await est(await c.match(PAGE)))) return;
    var gardes = await c.keys();
    await Promise.all(gardes.filter(function (k) { return k.url.indexOf(PAGE + "ressources/") === 0 && liste.indexOf(k.url) < 0; }).map(function (k) { return c.delete(k); }));
  }).catch(function () {}));  /* réseau perdu en route : la version gardée reste, on recommencera à la prochaine ouverture */
});
