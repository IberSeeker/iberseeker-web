/* Ficha del inmueble · «El entorno»: reúne datos públicos alrededor de un punto.
   GET /api/entorno?lat=&lon=                 → zona (INE), transporte (CRTM), colegios y centros sanitarios (Ayuntamiento de Madrid,
                                                solo en Madrid capital; fuera, OpenStreetMap) y supermercados (OpenStreetMap).
   GET /api/entorno?lat=&lon=&parte=edificios → año de construcción de los edificios de alrededor (Catastro, INSPIRE). Es la parte lenta.
   La respuesta queda en la caché de Vercel: el mismo punto no se recalcula en días. Si una fuente falla, se devuelve el resto y
   la caché dura minutos para reintentar pronto. */
'use strict';
var INE = 'https://www.ine.es/servergis/rest/services/Hosted/';
var CRTM = 'https://services5.arcgis.com/UxADft6QPcvFyDU1/arcgis/rest/services/';
var AYTO = {
  edu: 'https://datos.madrid.es/dataset/300614-0-centros-educativos/resource/300614-5-centros-educativos-json/download/300614-5-centros-educativos-json.json',
  med: 'https://datos.madrid.es/dataset/212769-0-atencion-medica/resource/212769-2-atencion-medica-json/download/212769-0-atencion-medica.json'
};
var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
var UA = { 'User-Agent': 'IberSeeker-ficha/1.0 (+https://www.iberseeker.com/ficha)' };
var mem = {}; /* ficheros del Ayuntamiento en memoria mientras viva la instancia */

function get(url, ms, opt) {
  var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, ms || 8000);
  opt = Object.assign({ headers: UA }, opt || {}, { signal: ctl.signal });
  return fetch(url, opt).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
}
async function json(url, ms, opt) { var r = await get(url, ms, opt); if (!r.ok) throw new Error(r.status + ' ' + url); return r.json(); }
function dist(a, b) { var k = 111320, dy = (a.y - b.y) * k, dx = (a.x - b.x) * k * Math.cos(a.y * Math.PI / 180); return Math.round(Math.sqrt(dx * dx + dy * dy)); }
var walk = function (m) { return Math.max(1, Math.round(m * 1.25 / 80)); }; /* minutos andando aprox.: 80 m/min y un 25 % de rodeo */
var num = function (n) { return typeof n === 'number' && isFinite(n) ? n : null; };
var small = /^(de|del|la|las|el|los|y|e|a|en)$/;
function tc(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map(function (w, i) { return i && small.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1); }).join(' '); }
function val(r) { return r.status === 'fulfilled' ? r.value : null; }

/* ── INE: su servidor no envía el certificado intermedio. Se descarga de la dirección que indica el propio certificado
   (AIA), igual que hacen los navegadores, y se verifica la conexión con él. ── */
var tls = require('tls'), https = require('https'), crypto = require('crypto');
async function ineCA() {
  if (mem.ineCA) return mem.ineCA;
  var cert = await new Promise(function (ok, ko) {
    var so = tls.connect(443, 'www.ine.es', { servername: 'www.ine.es', rejectUnauthorized: false }, function () { var c = so.getPeerCertificate(true); so.end(); ok(c); });
    so.setTimeout(6000, function () { so.destroy(new Error('tls timeout')); }); so.on('error', ko);
  });
  var pems = [], c = cert, seen = {};
  for (var i = 0; i < 3 && c; i++) {
    var uri = ((c.infoAccess || {})['CA Issuers - URI'] || [])[0]; if (!uri || seen[uri]) break; seen[uri] = 1;
    var der = Buffer.from(await (await get(uri, 6000)).arrayBuffer());
    var x = new crypto.X509Certificate(der); pems.push(x.toString());
    c = { infoAccess: x.infoAccess ? { 'CA Issuers - URI': (x.infoAccess.match(/CA Issuers - URI:(\S+)/) || [])[1] ? [x.infoAccess.match(/CA Issuers - URI:(\S+)/)[1]] : [] } : null };
    if (x.issuer === x.subject) break;
  }
  mem.ineCA = tls.rootCertificates.concat(pems);
  return mem.ineCA;
}
function ineJson(url, ms) {
  return ineCA().then(function (ca) {
    return new Promise(function (ok, ko) {
      var rq = https.get(url, { ca: ca, headers: UA, timeout: ms || 8000 }, function (r) {
        var b = ''; r.setEncoding('utf8'); r.on('data', function (d) { b += d; });
        r.on('end', function () { if (r.statusCode !== 200) return ko(new Error('INE ' + r.statusCode)); try { ok(JSON.parse(b)); } catch (e) { ko(e); } });
      });
      rq.on('timeout', function () { rq.destroy(new Error('INE timeout')); }); rq.on('error', ko);
    });
  });
}

/* ── INE: sección censal del punto ── */
function arc(svc, layer, p) { return INE + encodeURIComponent(svc) + '/FeatureServer/' + layer + '/query?geometry=' + p.x + ',' + p.y + '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json'; }
async function attrs(url) { var d = await ineJson(url, 8000); if (d && d.error) throw new Error(d.error.message); var f = d && d.features && d.features[0]; return f ? f.attributes : null; }
function ind(a, re) { if (!a) return null; for (var i = 1; i <= 20; i++) if (re.test(a['indicador' + i] || '')) return num(a['dato' + i]); return null; }
async function zona(p) {
  var r = await Promise.allSettled([
    attrs(arc('ADRH_2024_Renta_media_por_hogar', 3, p)),
    attrs(arc('ADRH_2024_Renta_media_por_hogar', 1, p)),
    attrs(arc('Censo_2026__Número_de_personas', 2, p)),
    attrs(arc('Viviendas_turísticas_2026M05', 3, p)),
    attrs(arc('Viviendas_turísticas_2026M05', 1, p))
  ]);
  var s = val(r[0]), m = val(r[1]), c = val(r[2]), ts = val(r[3]), tm = val(r[4]);
  if (!s && !c && !ts) { var why = r.map(function (x) { return x.status === 'fulfilled' ? (x.value ? 'ok' : 'vacío') : String(x.reason && x.reason.message || x.reason) + (x.reason && x.reason.cause ? ' [' + (x.reason.cause.code || '') + ' ' + (x.reason.cause.message || '') + ']' : ''); }).join(' | '); throw new Error('INE: ' + why); }
  var any = s || c || ts;
  return {
    seccion: any.cusec || null, municipio: any.nmun || null, cmun: any.cumun || null,
    renta: s ? { hogar: ind(s, /media por hogar/i), persona: ind(s, /media por persona/i), anyo: s.anyo || null } : null,
    rentaMun: m ? { hogar: ind(m, /media por hogar/i), persona: ind(m, /media por persona/i) } : null,
    edad: s ? { menores18: ind(s, /menor de 18/i), mayores65: ind(s, /65 y m/i) } : null,
    edadMun: m ? { menores18: ind(m, /menor de 18/i), mayores65: ind(m, /65 y m/i) } : null,
    vecinos: c ? num(c.n_personas) : null,
    turisticas: ts ? { pct: num(ts.porcentaje_vivienda_turistica), n: num(ts.vivienda_turistica), periodo: ts.periodo || null } : null,
    turisticasMun: tm ? { pct: num(tm.porcentaje_vivienda_turistica) } : null
  };
}

/* ── CRTM: estaciones de Metro, Cercanías y Metro Ligero a menos de 1,5 km ── */
async function transporte(p) {
  var modos = [['M4_Red', 'Metro'], ['M5_Red', 'Cercanías'], ['M10_Red', 'Metro Ligero']];
  var r = await Promise.allSettled(modos.map(function (m) {
    return json(CRTM + m[0] + '/FeatureServer/0/query?geometry=' + p.x + ',' + p.y + '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&distance=1500&units=esriSRUnit_Meter&outFields=DENOMINACION,LINEAS,GRADOACCESIBILIDAD&returnGeometry=true&outSR=4326&f=json', 8000);
  }));
  var out = {}, ok = false;
  r.forEach(function (x, i) {
    var d = val(x); if (!d || d.error) return; ok = true;
    (d.features || []).forEach(function (f) {
      var g = f.geometry, a = f.attributes || {}; if (!g || !a.DENOMINACION) return;
      var m = dist(p, { x: g.x, y: g.y }), k = modos[i][1] + '|' + a.DENOMINACION;
      if (!out[k] || out[k].m > m) out[k] = { nombre: tc(a.DENOMINACION), modo: modos[i][1], lineas: String(a.LINEAS || '').replace(/\s+/g, ''), accesible: a.GRADOACCESIBILIDAD === 'T', m: m, min: walk(m) };
    });
  });
  if (!ok) return null;
  return Object.keys(out).map(function (k) { return out[k]; }).sort(function (a, b) { return a.m - b.m; }).slice(0, 4);
}

/* ── Ayuntamiento de Madrid (CC BY 4.0): colegios y centros sanitarios de Madrid capital ── */
async function ayto(key) {
  if (mem[key] && Date.now() - mem[key].t < 864e5) return mem[key].d;
  var d = await json(AYTO[key], 15000);
  var list = ((d && d['@graph']) || []).filter(function (o) { return o.location && o.location.latitude; }).map(function (o) {
    return { n: String(o.title || '').trim(), k: String(o['@type'] || '').split('/').pop(), y: +o.location.latitude, x: +o.location.longitude };
  });
  mem[key] = { t: Date.now(), d: list };
  return list;
}
function nearest(list, p, test, max, n) {
  var seen = {};
  return list.filter(test).map(function (o) { return { nombre: o.n, k: o.k, m: dist(p, o) }; })
    .filter(function (o) { return o.m <= max; }).sort(function (a, b) { return a.m - b.m; })
    .filter(function (o) { var k = o.nombre.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; })
    .slice(0, n).map(function (o) { o.min = walk(o.m); return o; });
}
var EDU = { ColegiosPublicos: 'Público', ColegiosPrivadosConcertados: 'Concertado o privado', InstitutosEnseñanzaSecundaria: 'Instituto', EscuelasInfantilesPublicas: 'Escuela infantil pública', EscuelasInfantilesPrivadasGuarderias: 'Escuela infantil privada' };
var MED = { CentrosSalud: 'Centro de salud', HospitalesClinicasSanatorios: 'Hospital o clínica', CentrosEspecialidadesMedicas: 'Especialidades' };
function aytoEdu(list, p) {
  var lab = function (o) { o.tipo = EDU[o.k]; delete o.k; return o; };
  return {
    colegios: nearest(list, p, function (o) { return /^Colegios/.test(o.k); }, 1500, 3).map(lab),
    institutos: nearest(list, p, function (o) { return o.k === 'InstitutosEnseñanzaSecundaria'; }, 2500, 1).map(lab),
    infantiles: nearest(list, p, function (o) { return /^EscuelasInfantiles/.test(o.k); }, 1500, 1).map(lab)
  };
}
function aytoMed(list, p) {
  var lab = function (o) { o.tipo = MED[o.k]; delete o.k; return o; };
  return nearest(list, p, function (o) { return o.k === 'CentrosSalud'; }, 2500, 1).map(lab)
    .concat(nearest(list, p, function (o) { return o.k === 'HospitalesClinicasSanatorios'; }, 5000, 1).map(lab))
    .concat(nearest(list, p, function (o) { return o.k === 'CentrosEspecialidadesMedicas'; }, 1300, 1).map(lab));
}

/* ── OpenStreetMap (ODbL): supermercados; colegios y salud fuera de Madrid capital ── */
async function osm(p) {
  var c = p.y + ',' + p.x;
  var q = '[out:json][timeout:10];(nwr(around:800,' + c + ')[shop=supermarket];nwr(around:1500,' + c + ')[amenity~"^(school|kindergarten)$"];nwr(around:3000,' + c + ')[amenity~"^(hospital|clinic)$"];nwr(around:3000,' + c + ')[healthcare=centre];);out center tags;';
  var tries = OVERPASS.map(function (u) {
    return get(u + '?data=' + encodeURIComponent(q), 9000)
      .then(function (r) { return r.text().then(function (t) { try { var d = JSON.parse(t); } catch (e) { throw new Error(u.split('/')[2] + ' ' + r.status + ': ' + t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400)); } if (!d.elements) throw new Error('sin datos'); return d.elements; }); }, function (e) { throw new Error(u.split('/')[2] + ': ' + e.message + (e.cause ? ' [' + (e.cause.code || '') + ']' : '')); });
  });
  var els = await Promise.any(tries);
  var pts = els.map(function (e) { var t = e.tags || {}; var y = e.lat || (e.center && e.center.lat), x = e.lon || (e.center && e.center.lon); return y ? { n: t.name || t.brand || '', t: t, y: y, x: x } : null; }).filter(function (o) { return o && o.n; });
  var withT = pts.map(function (o) { return { n: o.n, k: o.t.shop || o.t.amenity || o.t.healthcare || '', y: o.y, x: o.x }; });
  return {
    super: nearest(withT, p, function (o) { return o.k === 'supermarket'; }, 800, 3).map(function (o) { delete o.k; return o; }),
    colegios: nearest(withT, p, function (o) { return o.k === 'school'; }, 1500, 3).map(function (o) { o.tipo = 'Colegio'; delete o.k; return o; }),
    infantiles: nearest(withT, p, function (o) { return o.k === 'kindergarten'; }, 1500, 1).map(function (o) { o.tipo = 'Escuela infantil'; delete o.k; return o; }),
    salud: nearest(withT, p, function (o) { return o.k === 'centre' || o.k === 'clinic'; }, 3000, 1).map(function (o) { o.tipo = 'Centro de salud o clínica'; delete o.k; return o; })
      .concat(nearest(withT, p, function (o) { return o.k === 'hospital'; }, 5000, 1).map(function (o) { o.tipo = 'Hospital'; delete o.k; return o; }))
  };
}

/* ── Catastro (INSPIRE): año de construcción de los edificios con viviendas en unos 130 m ── */
async function edificios(p) {
  var R = 130, dy = R / 111320, dx = R / (111320 * Math.cos(p.y * Math.PI / 180));
  var url = 'https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=getfeature&TYPENAMES=bu:Building&SRSname=EPSG::4326&BBOX=' + (p.y - dy) + ',' + (p.x - dx) + ',' + (p.y + dy) + ',' + (p.x + dx);
  var r = await get(url, 26000); if (!r.ok) throw new Error('Catastro ' + r.status);
  var t = await r.text(), now = new Date().getFullYear(), years = [];
  t.split('<bu-ext2d:Building ').slice(1).forEach(function (b) {
    var y = +((b.match(/<bu-core2d:beginning>(\d{4})/) || [])[1] || 0);
    var use = (b.match(/<bu-ext2d:currentUse>([^<]+)/) || [])[1] || '';
    var dw = +((b.match(/<bu-ext2d:numberOfDwellings>(\d+)/) || [])[1] || 0);
    if (y >= 1500 && y <= now && (dw > 0 || /residential/i.test(use))) years.push(y);
  });
  if (!years.length) return { n: 0, radio: R };
  years.sort(function (a, b) { return a - b; });
  var pct = function (f) { return Math.round(100 * years.filter(f).length / years.length); };
  return { n: years.length, radio: R, mediana: years[Math.floor(years.length / 2)], antes1980: pct(function (y) { return y < 1980; }), desde2007: pct(function (y) { return y >= 2007; }), min: years[0], max: years[years.length - 1] };
}

function send(res, code, body, ttl) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', ttl ? 'public, max-age=300, s-maxage=' + ttl + ', stale-while-revalidate=86400' : 'no-store');
  res.end(JSON.stringify(body));
}

module.exports = async function (req, res) {
  var q = req.query || {}, p = { y: Math.round(+q.lat * 1e5) / 1e5, x: Math.round(+q.lon * 1e5) / 1e5 };
  if (!(p.y > 27 && p.y < 44.5 && p.x > -18.5 && p.x < 4.6)) return send(res, 400, { error: 'Coordenadas no válidas' }, 0);
  try {
    if (q.parte === 'edificios') {
      var e = await edificios(p).catch(function () { return null; });
      return send(res, 200, { edificios: e }, e ? 2592000 : 0);
    }
    var r = await Promise.allSettled([zona(p), transporte(p), osm(p), ayto('edu'), ayto('med')]);
    var z = val(r[0]), tr = val(r[1]), o = val(r[2]), edu = val(r[3]), med = val(r[4]);
    var madrid = !!(z && z.cmun === '28079') || (!z && q.madrid === '1');
    var out = { punto: p, zona: z, transporte: tr, colegios: null, salud: null, super: o ? o.super : null, fuentes: {} };
    if (madrid && edu) { var ed = aytoEdu(edu, p); out.colegios = { lista: ed.colegios, instituto: ed.institutos[0] || null, infantil: ed.infantiles[0] || null }; out.fuentes.colegios = 'ayto'; }
    else if (o) { out.colegios = { lista: o.colegios, instituto: null, infantil: o.infantiles[0] || null }; out.fuentes.colegios = 'osm'; }
    if (madrid && med) { out.salud = aytoMed(med, p); out.fuentes.salud = 'ayto'; }
    else if (o) { out.salud = o.salud; out.fuentes.salud = 'osm'; }
    var completo = z && tr && o && (!madrid || (edu && med));
    if (q.debug === '1') out.debug = ['zona', 'transporte', 'osm', 'ayto-edu', 'ayto-med'].map(function (n, i) { return n + ': ' + (r[i].status === 'fulfilled' ? (r[i].value ? 'ok' : 'vacío') : String(r[i].reason && (r[i].reason.errors ? r[i].reason.errors.map(String).join(' / ') : r[i].reason.message || r[i].reason)).slice(0, 300)); });
    send(res, 200, out, completo ? 604800 : 600);
  } catch (err) {
    send(res, 500, { error: 'No se pudo calcular el entorno' }, 0);
  }
};
