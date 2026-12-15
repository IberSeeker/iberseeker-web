/* Ficha del inmueble · «El entorno»: reúne datos públicos alrededor de un punto.
   GET /api/entorno?lat=&lon=                 → zona (INE), transporte (CRTM), colegios y centros sanitarios (Ayuntamiento de Madrid,
                                                solo en Madrid capital; fuera, OpenStreetMap) y supermercados (OpenStreetMap, vía Nominatim).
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
  var modos = [['M4_Red', 'Metro', 1500], ['M5_Red', 'Cercanías', 2500], ['M10_Red', 'Metro Ligero', 1500]];
  var r = await Promise.allSettled(modos.map(function (m) {
    return json(CRTM + m[0] + '/FeatureServer/0/query?geometry=' + p.x + ',' + p.y + '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&distance=' + m[2] + '&units=esriSRUnit_Meter&outFields=DENOMINACION,LINEAS,GRADOACCESIBILIDAD&returnGeometry=true&outSR=4326&f=json', 8000);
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

/* ── OpenStreetMap (ODbL) vía Nominatim: supermercados; colegios y salud fuera de Madrid capital.
   Una consulta por categoría y punto, con pausa de 1 s entre ellas y el resultado en caché (norma de uso de Nominatim). ── */
var NOMI = 'https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=es&limit=40&bounded=1';
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function nomi(q, p, R) {
  var dy = R / 111320, dx = R / (111320 * Math.cos(p.y * Math.PI / 180));
  var vb = (p.x - dx) + ',' + (p.y + dy) + ',' + (p.x + dx) + ',' + (p.y - dy);
  var d = await json(NOMI + '&q=' + encodeURIComponent(q) + '&viewbox=' + vb, 8000);
  return (Array.isArray(d) ? d : []).map(function (o) { return { n: String(o.name || '').trim(), k: o.type, y: +o.lat, x: +o.lon }; }).filter(function (o) { return o.n; }); /* sin nombre propio, fuera */
}
var strip = function (t) { return function (o) { if (t) o.tipo = t; delete o.k; return o; }; };
async function osm(p, madrid) {
  var out = { super: nearest(await nomi('supermercado', p, 800), p, function (o) { return o.k === 'supermarket'; }, 800, 3).map(strip()) };
  if (!madrid) {
    await sleep(1100); var col = await nomi('colegio', p, 1500);
    await sleep(1100); var sal = await nomi('centro de salud', p, 3000);
    await sleep(1100); var hos = await nomi('hospital', p, 5000);
    var noCole = /adult|EPA\b|autoescuela|idioma|academia|m[úu]sica|danza|conducci|formaci[óo]n|oposici|universidad|guarder/i;
    out.colegios = nearest(col, p, function (o) { return o.k === 'school' && !noCole.test(o.n); }, 1500, 3).map(strip('Colegio'));
    out.infantiles = nearest(col, p, function (o) { return o.k === 'kindergarten'; }, 1500, 1).map(strip('Escuela infantil'));
    var cs = nearest(sal, p, function (o) { return /centro de salud|consultorio/i.test(o.n); }, 3000, 1).map(strip('Centro de salud'));
    out.salud = (cs.length ? cs : nearest(sal, p, function (o) { return /^(clinic|doctors|health_centre|centre)$/.test(o.k); }, 3000, 1).map(strip('Centro de salud o clínica')))
      .concat(nearest(hos, p, function (o) { return o.k === 'hospital'; }, 5000, 1).map(strip('Hospital')));
  }
  return out;
}

/* ── Catastro (INSPIRE): año de construcción de los edificios con viviendas en unos 130 m ── */
/* Sol y orientación (14/12): fachadas libres del edificio = lados de su contorno en el Catastro que no tocan otro edificio.
   Se prueba 1,5 m hacia fuera de cada lado (a 1/4, 1/2 y 3/4): si cae dentro de otro edificio es medianera. Si delante
   hay menos de 6 m libres hasta la siguiente pared, es un patio de luces y tampoco cuenta. Lo demás es fachada. Se agrupan por orientación (8 rumbos) y se devuelven en metros respecto al punto. */
var RUMBOS = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
function anillos(b) {
  var out = [], re = /<gml:exterior>[\s\S]*?<gml:posList[^>]*>([^<]+)<\/gml:posList>/g, m;
  while ((m = re.exec(b))) {
    var a = m[1].trim().split(/\s+/).map(Number), r = [];
    for (var i = 0; i + 1 < a.length; i += 2) r.push([a[i], a[i + 1]]);
    if (r.length > 2) out.push(r);
  }
  return out;
}
function dentro(q, poly) {
  var c = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var a = poly[i], b = poly[j];
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function rayo(o, d, rings) { // distancia hasta la primera pared en la dirección d (máx. 60 m)
  var best = 60;
  rings.forEach(function (r) {
    for (var i = 0; i + 1 < r.length; i++) {
      var a = r[i], b = r[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], den = d[0] * ey - d[1] * ex; if (Math.abs(den) < 1e-9) continue;
      var wx = a[0] - o[0], wy = a[1] - o[1], t = (wx * ey - wy * ex) / den, u = (wx * d[1] - wy * d[0]) / den;
      if (t > 0.05 && t < best && u >= 0 && u <= 1) best = t;
    }
  });
  return best;
}
function areaSigno(r) { var s = 0; for (var i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] * r[i][1] - r[i][0] * r[j][1]); return s / 2; }
function fachadas(t, p, rc) {
  var KY = 111320, KX = 111320 * Math.cos(p.y * Math.PI / 180);
  var xy = function (q) { return [(q[1] - p.x) * KX, (q[0] - p.y) * KY]; };
  var bs = t.split('<bu-ext2d:Building ').slice(1).map(function (b) {
    return { id: (b.match(/gml:id="ES\.SDGC\.BU\.([^"]+)"/) || [])[1] || '', rs: anillos(b).map(function (r) {
      r = r.map(xy); var f = r[0], l = r[r.length - 1]; if (Math.abs(f[0] - l[0]) > 0.01 || Math.abs(f[1] - l[1]) > 0.01) r.push(f); return r; }) };
  });
  var me = (rc && bs.filter(function (b) { return b.id === rc; })[0]) || bs.filter(function (b) { return b.rs.some(function (r) { return dentro([0, 0], r); }); })[0];
  if (!me || !me.rs.length) return null;
  var todos = []; bs.forEach(function (b) { if (b === me || b.rs.some(function (r) { return r.some(function (q) { return Math.hypot(q[0], q[1]) < 90; }); })) todos = todos.concat(b.rs); });
  var g = {}, total = 0, libres = [], r1 = function (v) { return Math.round(v * 10) / 10; };
  me.rs.forEach(function (r) {
    var sg = areaSigno(r) > 0 ? 1 : -1;
    for (var i = 0; i + 1 < r.length; i++) {
      var a = r[i], b = r[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 1) continue;
      var nx = sg * dy / L, ny = -sg * dx / L, hits = 0;
      [0.25, 0.5, 0.75].forEach(function (f) { var q = [a[0] + dx * f + nx * 1.5, a[1] + dy * f + ny * 1.5]; if (todos.some(function (o) { return dentro(q, o); })) hits++; });
      if (hits >= 2) continue; // medianera
      var abre = [0.25, 0.5, 0.75].map(function (f) { return rayo([a[0] + dx * f, a[1] + dy * f], [nx, ny], todos); }).sort(function (u, v) { return u - v; })[1];
      if (abre < 6) continue; // patio de luces o pasillo estrecho: no es fachada
      libres.push([r1(a[0]), r1(a[1]), r1(b[0]), r1(b[1])]);
      var az = (Math.atan2(nx, ny) * 180 / Math.PI + 360) % 360, k = Math.round(az / 45) % 8;
      var x = g[k] = g[k] || { k: k, m: 0, sx: 0, sy: 0 }; x.m += L; x.sx += nx * L; x.sy += ny * L; total += L;
    }
  });
  var lista = Object.keys(g).map(function (k) { var x = g[k]; return { dir: RUMBOS[x.k], az: Math.round((Math.atan2(x.sx, x.sy) * 180 / Math.PI + 360) % 360), m: Math.round(x.m) }; })
    .filter(function (x) { return x.m >= Math.max(4, total * 0.12); }).sort(function (a, b) { return b.m - a.m; }).slice(0, 4);
  return { fachadas: lista, contorno: me.rs.map(function (r) { return r.map(function (q) { return [r1(q[0]), r1(q[1])]; }); }), libres: libres };
}

async function edificios(p, rc) {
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
  var sol = null; try { sol = fachadas(t, p, rc); } catch (e) { sol = null; }
  if (!years.length) return { n: 0, radio: R, sol: sol };
  years.sort(function (a, b) { return a - b; });
  var pct = function (f) { return Math.round(100 * years.filter(f).length / years.length); };
  return { n: years.length, radio: R, mediana: years[Math.floor(years.length / 2)], antes1980: pct(function (y) { return y < 1980; }), desde2007: pct(function (y) { return y >= 2007; }), sol: sol, min: years[0], max: years[years.length - 1] };
}

function send(res, code, body, ttl) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', ttl ? 'public, max-age=300, s-maxage=' + ttl + ', stale-while-revalidate=86400' : 'no-store');
  res.end(JSON.stringify(body));
}

/* Zona inundable (14/12): Sistema Nacional de Cartografía de Zonas Inundables (MITECO), servido por la IDEE.
   Es un ráster con la profundidad del agua en metros; fuera de zona devuelve valores de "sin dato" (±3,4e38, 999). */
async function inundaT(p, capa) {
  var d = 0.0005, url = 'https://servicios.idee.es/wms-inspire/riesgos-naturales/inundaciones?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=' + capa + '&QUERY_LAYERS=' + capa
    + '&STYLES=&SRS=EPSG:4326&BBOX=' + (p.x - d) + ',' + (p.y - d) + ',' + (p.x + d) + ',' + (p.y + d) + '&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text/plain&FEATURE_COUNT=1';
  var r = await get(url, 8000); if (!r.ok) throw new Error(r.status);
  var m = (await r.text()).match(/GRAY_INDEX = (\S+)/); if (!m) throw new Error('sin respuesta');
  var v = parseFloat(m[1]); return v > 0 && v < 100 ? Math.round(v * 10) / 10 : 0;
}
async function inundaR(p, capa) { // la IDEE devuelve 503 a ratos: un reintento
  try { return await inundaT(p, capa); } catch (e) { await new Promise(function (r) { setTimeout(r, 800); }); return inundaT(p, capa); }
}
async function inundable(p) {
  var t500 = await inundaR(p, 'NZ.Flood.FluvialT500'); // de una en una: la IDEE devuelve 503 con varias seguidas
  return { t500: t500, t100: t500 ? await inundaT(p, 'NZ.Flood.FluvialT100').catch(function () { return 0; }) : 0 };
}

/* Fibra (14/12): Mapa de Servicios de Banda Ancha Fija del Ministerio para la Transformación Digital (datos de 2024),
   por referencia catastral de la parcela. "Cobertura" = operador;tecnología;Mbps;tipo;… separados por # */
async function fibra(rc) {
  var url = 'https://services-eu1.arcgis.com/3LqdsBPalJaUFvo1/arcgis/rest/services/CobBAFija_2024_vista/FeatureServer/17/query?f=json&returnGeometry=false&outFields=Cobertura&where='
    + encodeURIComponent("REFCAT='" + rc + "'");
  var d = await json(url, 8000); if (!d || d.error) throw new Error('fibra');
  var ops = {}, mb = 0, otra = false;
  (d.features || []).forEach(function (f) {
    String(f.attributes && f.attributes.Cobertura || '').split('#').forEach(function (e) {
      var x = e.split(';'); if (x[1] === 'FTTH') { ops[x[0]] = 1; mb = Math.max(mb, +x[2] || 0); } else if (x[1]) otra = true;
    });
  });
  var n = Object.keys(ops).length;
  return { si: n > 0, companias: n, mbps: mb, otra: otra };
}

/* Inspección del edificio, ITE / IEE (15/12): Registro de Edificios y Construcciones del Ayuntamiento de Madrid
   («Consulta ITE/IEE y datos del Registro de Edificios por Expediente o Dirección», servpub.madrid.es). Solo Madrid capital.
   Tres consultas sin sesión: vía por nombre (opcion 2) → números con su código (opcion 4) → ficha del portal (opcion 6). */
var GITE = 'https://servpub.madrid.es/GITEP_WBFICHA/SGiteCons';
var TVA = { CL: 'CALLE', AV: 'AVENIDA', PS: 'PASEO', PZ: 'PLAZA', RD: 'RONDA', CR: 'CARRETERA', CM: 'CAMINO', GL: 'GLORIETA', TR: 'TRAVESIA', PJ: 'PASAJE',
  CJ: 'CALLEJON', CS: 'CUESTA', CT: 'COSTANILLA', PA: 'PASADIZO', UR: 'URBANIZACION', CO: 'COLONIA', BV: 'BULEVAR', PQ: 'PARQUE', GV: 'GRAN VIA', PL: 'PLAZUELA' };
var ENT = { ntilde: 'ñ', Ntilde: 'Ñ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  uuml: 'ü', Uuml: 'Ü', ordm: 'º', ordf: 'ª', nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', ccedil: 'ç' };
function hclean(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&([a-zA-Z]+);/g, function (m, n) { return ENT[n] != null ? ENT[n] : ' '; }).replace(/\s+/g, ' ').trim();
}
var anorm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
async function gite(body) {
  var r = await get(GITE, 9000, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, UA), body: new URLSearchParams(body).toString() });
  if (!r.ok) throw new Error('Registro de Edificios ' + r.status);
  return new TextDecoder('latin1').decode(await r.arrayBuffer());
}
function itePortal(h) {
  var a = h.indexOf('FECHAS DEL ACCESO'); if (a < 0) return null;
  var t = h.slice(a, h.indexOf('</table>', a)), fv = [], m, re = /celdaValor[^>]*>([\s\S]*?)<\/td>/g;
  while ((m = re.exec(t))) fv.push(hclean(m[1]));
  var b = h.indexOf('Presentadas', a), out = { anyo: fv[0] || '', oblig: fv[1] || '', proxIte: fv[2] || '', maxIee: fv[3] || '', informes: [] };
  if (b < 0) return out;
  var e = h.indexOf('<H4', b + 20), sec = h.slice(b, e > 0 ? e : h.length), cur = null, re2 = /celdaTitulo[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*celdaValor[^>]*>([\s\S]*?)<\/td>/g;
  while ((m = re2.exec(sec))) {
    var k = anorm(hclean(m[1])), v = hclean(m[2]);
    if (/^n. de expediente$|^n de expediente$|^no de expediente$/.test(k) || (k.indexOf('de expediente') > 0 && k.indexOf('tipo') < 0 && k.indexOf('orden') < 0)) { cur = { exp: v }; out.informes.push(cur); continue; }
    if (!cur) continue;
    if (k.indexOf('fecha presentacion') === 0) cur.fecha = v;
    else if (k === 'dictamen') cur.dictamen = v.toUpperCase();
    else if (k.indexOf('tipo de expediente') === 0) cur.tipo = /i\.?e\.?e/i.test(v) ? 'IEE' : /i\.?t\.?e/i.test(v) ? 'ITE' : v;
    else if (k.indexOf('parcial') === 0) cur.alcance = v;
    else if (k.indexOf('causa') === 0) cur.causas = v.replace(/^\[|\]$/g, '');
    else if (k.indexOf('situacion') === 0) cur.situacion = v === '-' ? '' : v;
    else if (k.indexOf('orden de ejecucion') >= 0) cur.orden = v;
  }
  var d = function (s) { var x = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return x ? x[3] + x[2] + x[1] : ''; };
  out.informes.sort(function (x, y) { return d(y.fecha) < d(x.fecha) ? -1 : d(y.fecha) > d(x.fecha) ? 1 : 0; });
  return out;
}
async function ite(q) {
  var nv = hclean(q.nv).slice(0, 80), n = parseInt(q.n, 10), l = String(q.l || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2), tv = TVA[String(q.tv || '').toUpperCase()] || '';
  if (!nv || !(n > 0)) return { estado: 'sin-direccion' };
  var h1 = await gite({ opcion: '2', origen: 'I', tipo_via: tv, nombre_via: anorm(nv).toUpperCase() }), m, vs = [], re = /verNumeros\((\d+),\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'\)/g;
  while ((m = re.exec(h1))) vs.push({ cod: m[1], tipo: m[2].trim(), part: m[3].trim(), nom: m[4].trim() });
  var want = anorm(nv), sc = function (v) { var a = anorm(v.nom), b = anorm(v.part + ' ' + v.nom); return (a === want || b === want ? 10 : 0) + (tv && v.tipo === tv ? 1 : 0); };
  vs = vs.filter(function (v) { return sc(v) >= 10; }).sort(function (x, y) { return sc(y) - sc(x); });
  if (!vs.length) return { estado: 'sin-via' };
  var h2 = await gite({ opcion: '4', origen: 'I', codVial: vs[0].cod }), ops = [], re3 = /<option value="(\d+)"[^>]*>\s*([^<]+?)\s*</gi;
  while ((m = re3.exec(h2))) ops.push({ ndp: m[1], t: m[2].replace(/\s+/g, ' ').trim().toUpperCase() });
  var tgt = String(n) + (l ? ' ' + l : ''), c = ops.filter(function (o) { return o.t === tgt; });
  if (!c.length && l) c = ops.filter(function (o) { return o.t === String(n); });
  if (!c.length) c = ops.filter(function (o) { return new RegExp('^' + n + ' [A-Z]{1,2}$').test(o.t); }).slice(0, 3);
  if (!c.length) return { estado: 'sin-numero' };
  var rs = await Promise.all(c.map(function (o) { return gite({ opcion: '6', origen: 'I', ndp: o.ndp }).then(itePortal); }));
  var r0 = rs[0]; if (!r0) return { estado: 'sin-datos' };
  var key = function (r) { return r && r.informes.map(function (i) { return i.exp; }).join(',') + '|' + r.maxIee + '|' + r.proxIte; };
  if (rs.some(function (r) { return key(r) !== key(r0); })) return { estado: 'varios', portales: c.map(function (o) { return o.t; }) };
  r0.estado = 'ok'; r0.portal = (vs[0].tipo + ' ' + (vs[0].part ? vs[0].part + ' ' : '') + vs[0].nom + ' ' + c[0].t).replace(/\s+/g, ' ');
  return r0;
}

module.exports = async function (req, res) {
  var q = req.query || {}, p = { y: Math.round(+q.lat * 1e5) / 1e5, x: Math.round(+q.lon * 1e5) / 1e5 };
  if (q.parte === 'ite') {
    var why = '', it = await ite(q).catch(function (e) { why = String(e && (e.cause && e.cause.code || e.message) || e).slice(0, 160); return null; });
    if (q.debug === '1') return send(res, 200, { ite: it, error: why }, 0);
    return send(res, 200, { ite: it }, it ? 259200 : 0);
  }
  if (!(p.y > 27 && p.y < 44.5 && p.x > -18.5 && p.x < 4.6)) return send(res, 400, { error: 'Coordenadas no válidas' }, 0);
  try {
    if (q.parte === 'edificios') {
      var e = await edificios(p, /^[0-9A-Z]{14}$/.test(String(q.rc || '')) ? String(q.rc) : '').catch(function () { return null; });
      return send(res, 200, { edificios: e }, e ? 2592000 : 0);
    }
    var rc = /^[0-9A-Z]{14}$/.test(String(q.rc || '')) ? String(q.rc) : '';
    var r = await Promise.allSettled([zona(p), transporte(p), osm(p, q.madrid === '1'), ayto('edu'), ayto('med'), inundable(p), rc ? fibra(rc) : Promise.resolve(null)]);
    var z = val(r[0]), tr = val(r[1]), o = val(r[2]), edu = val(r[3]), med = val(r[4]);
    var madrid = !!(z && z.cmun === '28079') || (!z && q.madrid === '1');
    var out = { punto: p, zona: z, transporte: tr, colegios: null, salud: null, super: o ? o.super : null, inundable: val(r[5]), fibra: val(r[6]), fuentes: {} };
    if (madrid && edu) { var ed = aytoEdu(edu, p); out.colegios = { lista: ed.colegios, instituto: ed.institutos[0] || null, infantil: ed.infantiles[0] || null }; out.fuentes.colegios = 'ayto'; }
    else if (o && o.colegios) { out.colegios = { lista: o.colegios, instituto: null, infantil: o.infantiles[0] || null }; out.fuentes.colegios = 'osm'; }
    if (madrid && med) { out.salud = aytoMed(med, p); out.fuentes.salud = 'ayto'; }
    else if (o && o.salud) { out.salud = o.salud; out.fuentes.salud = 'osm'; }
    var completo = z && tr && o && (!madrid || (edu && med)) && out.inundable && (!rc || out.fibra); /* si falta algo, se vuelve a pedir en 10 min */
    if (q.debug === '1') out.debug = ['zona', 'transporte', 'osm', 'ayto-edu', 'ayto-med', 'inundable', 'fibra'].map(function (n, i) { return n + ': ' + (r[i].status === 'fulfilled' ? (r[i].value ? 'ok' : 'vacío') : String(r[i].reason && (r[i].reason.errors ? r[i].reason.errors.map(String).join(' / ') : r[i].reason.message || r[i].reason)).slice(0, 300)); });
    send(res, 200, out, completo ? 604800 : 600);
  } catch (err) {
    send(res, 500, { error: 'No se pudo calcular el entorno' }, 0);
  }
};
