(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) document.documentElement.classList.add('js');
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- Catastro: qué inmuebles de una parcela son los de la dirección buscada (común a Packs y Ficha) ----------
     Una parcela del Catastro puede tener varios portales (Hilarión Eslava 37 y 39), varias letras (10 A, 10 B, 10 C) o figurar
     con la dirección de la otra calle en los edificios de esquina (Hilarión Eslava 1 = Princesa 72). Barrido del 12/12/2026 en
     Madrid: ~1 de cada 5 portales figura con otra dirección y otro ~20 % comparte parcela con más portales.
     Regla: se filtra por calle + número + letra; si en la parcela no está esa dirección, se enseña todo agrupado por dirección
     y se avisa. Nada se esconde sin una opción para verlo. */
  window.IBSCAT = (function () {
    var TYP = /^(CALLE|CL|AVENIDA|AVDA|AV|PASEO|PS|PLAZA|PZA|PZ|CARRETERA|CTRA|CR|TRAVESIA|TR|CAMINO|CM|RONDA|RD|GLORIETA|GTA|GL|PASAJE|PJ|URBANIZACION|UR|CUESTA|CU|COSTANILLA|CS|BULEVAR|BV|PARQUE|PQ|POLIGONO|PG|ALAMEDA|AL|CALLEJON|CJ|PLAZUELA|PL)\s+/;
    function core(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/,.*$/, '').replace(TYP, '').replace(/\b(DE|DEL|LA|LAS|LOS|EL|Y)\b/g, ' ').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
    var ABR = { STA: 'SANTA', STO: 'SANTO', GRAL: 'GENERAL', DR: 'DOCTOR', DRA: 'DOCTORA', PDTE: 'PRESIDENTE', PROF: 'PROFESOR', NTRA: 'NUESTRA', SRA: 'SENORA', VGEN: 'VIRGEN', MTRO: 'MAESTRO', ING: 'INGENIERO', HNOS: 'HERMANOS', CTE: 'COMANDANTE', CNEL: 'CORONEL', MQS: 'MARQUES', CDE: 'CONDE' };
    /* Misma calle con los nombres de CartoCiudad y del Catastro: iguales sin tipo de vía, artículos ni abreviaturas;
       o el del Catastro recortado (nombres largos); o igual salvo una palabra si comparten al menos dos.
       «Princesa» y «Princesa de Éboli» no son la misma calle. */
    function sameSt(a, b) {
      if (!a || !b) return false;
      var f = function (t) { return t.split(' ').map(function (w) { return ABR[w] || w; }); };
      var A = f(a), B = f(b); a = A.join(' '); b = B.join(' ');
      if (a === b) return true;
      var s = a.length <= b.length ? a : b, l = s === a ? b : a;
      if (s.length >= 12 && l.indexOf(s) === 0) return true;
      var S = s === a ? A : B, L = s === a ? B : A, k = S.filter(function (w) { return L.indexOf(w) >= 0; }).length;
      return k === S.length && k >= 2 && L.length - k <= 1;
    }
    function d(u) { return (u && u.dir) || {}; }
    function key(u) { return core(d(u).nv) + '|' + (+d(u).pnp || 0) + '|' + String(d(u).plp || '').toUpperCase(); }
    /* Lo buscado, a partir de la sugerencia de CartoCiudad: calle, número y letra */
    function want(it) {
      if (!it || !it.pn) return null;
      var t = String(it.t || '').replace(/,.*$/, '').replace(/\s+\d+\s*[A-Za-z]?\s*$/, '');
      return { st: core(t), n: +it.pn, x: String(it.ext || '').toUpperCase(), t: String(it.t || '').replace(/,.*$/, '') };
    }
    function stOk(u, w) { return sameSt(core(d(u).nv), w.st); }
    function nOk(u, w) { return +d(u).pnp === w.n || (+d(u).snp > 0 && +d(u).snp === w.n); }
    function same(u, w) { return !!w && stOk(u, w) && nOk(u, w) && (!w.x || !d(u).plp || String(d(u).plp).toUpperCase() === w.x); }
    /* l: inmuebles a mostrar · multi: hay varias direcciones en la lista · other: la dirección buscada no está en la parcela
       · hidden: cuántos de la parcela se han dejado fuera (con opción de verlos) */
    function pick(list, w) {
      var ks = {}; list.forEach(function (u) { ks[key(u)] = 1; }); var nk = Object.keys(ks).length;
      if (!w) return { l: list, multi: nk > 1, other: false, hidden: 0 };
      var ex = list.filter(function (u) { return stOk(u, w) && nOk(u, w) && String(d(u).plp || '').toUpperCase() === w.x; });
      if (!ex.length) ex = list.filter(function (u) { return stOk(u, w) && nOk(u, w); });
      if (!ex.length) return { l: list, multi: nk > 1, other: true, hidden: 0 };
      var ek = {}; ex.forEach(function (u) { ek[key(u)] = 1; });
      return { l: ex, multi: Object.keys(ek).length > 1, other: false, hidden: list.length - ex.length };
    }
    /* Con coordenadas (sin referencia de CartoCiudad): de las parcelas cercanas, la que tenga esa calle y número */
    function pickParcel(lpcd, w) {
      var dd = function (x) { return (x.dt && x.dt.lourb && x.dt.lourb.dir) || {}; };
      if (w) {
        var m = lpcd.filter(function (x) { return sameSt(core(dd(x).nv), w.st) && +dd(x).pnp === w.n; })[0] || lpcd.filter(function (x) { return +dd(x).pnp === w.n; })[0];
        if (m) return m;
      }
      return lpcd[0];
    }
    /* Misma planta y puerta en distintas escaleras o bloques: hay que fijarse en la escalera */
    function dupFloors(list) {
      var s = {}; list.forEach(function (u) { var k = key(u) + '|' + (u.pt || '') + '|' + (u.pu || ''); (s[k] = s[k] || {})[(u.bq || '') + '|' + (u.es || '')] = 1; });
      return Object.keys(s).some(function (k) { return Object.keys(s[k]).length > 1; });
    }
    /* Aviso para el cliente, en una o dos frases */
    function note(r, addrs) {
      var a = addrs.map(function (x) { return '<b>' + x + '</b>'; });
      if (r.other) return a.length === 1
        ? 'En el Catastro, este portal figura como ' + a[0] + ' (pasa, por ejemplo, en los edificios de esquina). Elige tu piso en la lista.'
        : 'En el Catastro, esta parcela figura con otras direcciones: ' + a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] + '. Elige tu piso en la que corresponda.';
      return '';
    }
    /* 14/12: lo que escribe la gente, venga como venga («Ronda de Segovia 2 portal E, 5 B 28005 Madrid», «C/ Alcalá 200, esc. 2, 3º izda.»):
       se separan calle + número (+ letra del portal), que es lo único que entiende el buscador oficial (CartoCiudad), del resto:
       bloque, escalera, planta y puerta (para ir directo al inmueble) y el municipio (para ordenar las sugerencias). */
    var NOISE = /\b(portal|escalera|esc|bloque|blq|bl|piso|planta|pl|puerta|pta|pt|numero|num|n|no|izquierda|izqda|izda|izq|derecha|dcha|dch|der|centro|ctro|interior|int|exterior|ext|bajo|bajos|bj|bjo|atico|at|entresuelo|entlo|entreplanta|principal|ppal|semisotano|sotano|espana|spain)\b/g;
    var nrm = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    function puKey(v) {
      v = nrm(v).replace(/[.\s]/g, ''); if (!v) return '';
      if (/^\d+$/.test(v)) return String(+v);
      if (/^(iz|izq|izqda|izda|izquierda)$/.test(v)) return 'IZ'; if (/^(dr|dch|dcha|der|derecha|de)$/.test(v)) return 'DR'; if (/^(cn|ct|ce|ctr|ctro|centro)$/.test(v)) return 'CN';
      if (/^(int|interior)$/.test(v)) return 'INT'; if (/^(ext|exterior)$/.test(v)) return 'EXT';
      return v.toUpperCase();
    }
    function ptKey(v) {
      v = nrm(v).replace(/[.\sº°ª]/g, ''); if (!v) return '';
      if (/^-?\d+$/.test(v)) return String(+v);
      if (/^(bj|bajo|bjo|bajos)$/.test(v)) return '0'; if (/^(at|atico)$/.test(v)) return 'AT'; if (/^(en|entlo|entresuelo|entreplanta)$/.test(v)) return 'EN';
      if (/^(pr|ppal|principal)$/.test(v)) return 'PR'; if (/^(ss|sm|semisotano)$/.test(v)) return 'SS'; if (/^sotano$/.test(v)) return '-1';
      return v.toUpperCase();
    }
    function parseQ(s) {
      var raw = String(s || '').replace(/\s+/g, ' ').trim(), r = { raw: raw, q: raw, tail: '', n: 0, x: '', bq: '', es: '', pt: '', pu: '' };
      var t = raw.replace(/[ºª°]/g, 'º').replace(/\b\d{5}\b/g, ' ').replace(/\bc\s*\/\s*/i, 'Calle ');
      var re = /\d{1,4}(?!\d)/g, m, at = -1;
      while ((m = re.exec(t))) {
        var before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
        if ((before.match(/[A-Za-zÀ-ÿ]/g) || []).length < 3) continue;
        if (/^\s*º?\s*de\s+[A-Za-zÀ-ÿ]/i.test(after)) continue;          /* «Calle 2 de Mayo», «1º de Mayo»: es parte del nombre */
        at = m.index; break;
      }
      if (at < 0) { r.q = t.replace(/\s+/g, ' ').trim(); return r; }
      var street = t.slice(0, at).replace(/[,;]+\s*$/, '').replace(/\b(n|nº|no|num|numero|número)\.?\s*$/i, '').trim();
      var num = +m[0], rest = t.slice(at + m[0].length).normalize('NFD').replace(/[\u0300-\u036f]/g, '');   /* sin tildes: «ático», «sótano» */
      /* Pegados: «Bj2», «bajoizda» → «Bj 2», «bajo izda» */
      rest = rest.replace(/\b(bajo|bjo|bj|entreplanta|entresuelo|atico|principal|piso|planta|pl)(\d)/gi, '$1 $2').replace(/\b(bajo|bj|entreplanta|entresuelo|atico|principal)(izquierda|izqda|izda|izq|derecha|dcha|dch|der|centro|ctro|[a-z])\b/gi, '$1 $2');
      var lx = rest.match(/^\s*-?\s*(bis|[A-Za-z])(?![A-Za-zÀ-ÿ0-9º])/i);
      if (lx) { r.x = lx[1].toUpperCase(); rest = rest.slice(lx[0].length); }
      var take = function (rx) { var k = rest.match(rx); if (k) { rest = rest.replace(k[0], ' '); return k[1]; } return ''; };
      var por = take(/\bportal\s*(?:n?º?\.?\s*)?([A-Za-z0-9]{1,3})\b/i);
      if (por) { if (/^[A-Za-z]$/.test(por) && !r.x) r.x = por.toUpperCase(); else if (!/^[A-Za-z]$/.test(por)) r.es = por; }
      r.es = take(/\besc(?:alera|\.)?\s*(?:n?º?\.?\s*)?([A-Za-z0-9]{1,3})\b/i) || r.es;
      r.bq = take(/\b(?:bloque|blq?\.?)\s*(?:n?º?\.?\s*)?([A-Za-z0-9]{1,3})\b/i);
      var DOOR = '(izq(?:uierda|da)?\\.?|izqda\\.?|izda\\.?|dcha\\.?|derecha|der\\.?|dch\\.?|centro|ctro\\.?|interior|int\\.?|exterior|ext\\.?|\\d{1,2}[A-Za-z](?![A-Za-z])|[A-Za-z]{1,2}\\d{1,2}(?![A-Za-z0-9])|[A-Za-z]{1,3}(?![A-Za-zÀ-ÿ0-9])|\\d{1,2}(?!\\d))';
      var sp = rest.match(new RegExp('\\b(bajos?|bjo?|[áa]tico|at|entresuelo|entlo|entreplanta|principal|ppal|semis[óo]tano|s[óo]tano)\\b\\.?\\s*[-,·]?\\s*(?:(?:puerta|pta|pt)\\.?\\s*)?' + DOOR + '?', 'i'));
      var nf = rest.match(new RegExp('(?:\\b(?:piso|planta|pl)\\.?\\s*)?\\b(\\d{1,2})\\s*º?\\s*(?:piso|planta)?\\s*[-,·/]?\\s*(?:(?:puerta|pta|pt)\\.?\\s*)?' + DOOR + '?', 'i'));
      if (sp && (!nf || sp.index <= nf.index)) { r.pt = ptKey(sp[1]); r.pu = sp[2] ? puKey(sp[2]) : ''; rest = rest.replace(sp[0], ' '); }
      else if (nf) { r.pt = ptKey(nf[1]); r.pu = nf[2] ? puKey(nf[2]) : ''; rest = rest.replace(nf[0], ' '); }
      else { var dp = rest.match(new RegExp('\\b(?:puerta|pta)\\.?\\s*' + DOOR, 'i')); if (dp) { r.pu = puKey(dp[1]); rest = rest.replace(dp[0], ' '); } }
      if (r.pu && !/^(\d+|\d{1,2}[A-Z]|[A-Z]{1,2}\d{0,2}|[A-Z]{3}|IZ|DR|CN|INT|EXT)$/.test(r.pu)) r.pu = '';
      r.tail = nrm(rest).replace(NOISE, ' ').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 3; }).join(' ');   /* sobras de una o dos letras fuera */
      /* Al buscador solo va el municipio (palabras de 4 letras o más); restos como «izb» confundirían */
      var town = r.tail.split(' ').some(function (w) { return w.length >= 4; }) ? r.tail : '';
      var tail2 = (r.x && r.x !== 'BIS' ? ' ' + r.x : r.x === 'BIS' ? ' bis' : '') + (town ? ', ' + town : '');
      r.n = num; r.q = street + ' ' + num + tail2;
      /* Por si el tipo de vía no es el oficial («C/ Albufera» es Avenida): la misma búsqueda sin «Calle de…» */
      var bare = street.replace(/^(calle|cl|avenida|avda\.?|av\.?|paseo|p[ºo]\.?|plaza|pza\.?|pl\.?|ronda|camino|cmno\.?|carretera|ctra\.?|glorieta|travesia|travesía|costanilla|cuesta|callejón|callejon|pasaje|urbanizacion|urbanización)\s+((de\s+(la|las|los)|del|de)\s+)?/i, '');
      r.alt = bare && bare !== street && bare.length >= 3 ? bare + ' ' + num + tail2 : '';
      r.name = nrm(bare || street).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length >= 3 && !ART[w]; });
      var tp = nrm(street.slice(0, street.length - bare.length).split(' ')[0]).replace(/\./g, '');
      r.tipo = /^(calle|cl)$/.test(tp) ? 'calle' : /^(avenida|avda|av)$/.test(tp) ? 'avenida' : /^(paseo|po|pº)$/.test(tp) ? 'paseo' : /^(plaza|pza|pl)$/.test(tp) ? 'plaza' : /^(carretera|ctra)$/.test(tp) ? 'carretera' : /^(camino|cmno)$/.test(tp) ? 'camino' : tp;
      return r;
    }
    /* ¿Este inmueble es la planta/puerta (y escalera/bloque) que escribió? */
    function unitOk(u, r) {
      var eq = function (a, b) { a = String(a || ''); b = String(b || ''); return /^\d+$/.test(a) && /^\d+$/.test(b) ? +a === +b : a.toUpperCase() === b.toUpperCase(); };
      if (r.es && u.es && !eq(u.es, r.es)) return false;
      if (r.bq && u.bq && !eq(u.bq, r.bq)) return false;
      if (r.pt && ptKey(u.pt) !== r.pt) return false;
      if (r.pu && puKey(u.pu) !== r.pu) return false;
      return true;
    }
    function matchUnits(list, r) { if (!r || (!r.pt && !r.pu)) return null; return list.filter(function (u) { return unitOk(u, r); }); }
    var isStore = function (u) { return /almac|estacion|suelo/i.test(u.uso || ''); };
    /* «5º B», «esc. 2, bajo izda.»: lo que escribió, para los avisos */
    /* Para ordenar sugerencias: primero las que tienen el mismo número y la misma letra que lo escrito */
    /* Cuántas palabras del municipio aparecen detrás del número («Las Rozas de Madrid» gana a «Madrid» si se escribió «Las Rozas») */
    var ART = { los: 1, las: 1, del: 1 };
    function town(c, q) {
      if (!c.muni || !q || !q.n || !q.tail) return 0; var tw = ' ' + nrm(q.tail).replace(/[^a-z0-9]+/g, ' ') + ' ';
      return nrm(c.muni).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length >= 3 && !ART[w] && tw.indexOf(' ' + w + ' ') >= 0; }).length;
    }
    /* ¿Hace falta repetir sin el tipo de vía? Solo si no salió ningún portal con ese número ni la calle tal cual se escribió */
    /* Palabras del nombre de la calle que coinciden («Castellana» no es «Castelló») */
    function name(c, q) {
      if (!q || !q.name || !q.name.length) return 1; var aw = ' ' + nrm(String(c.address || '').split(',')[0]).replace(/[^a-z0-9]+/g, ' ') + ' ';
      var k = q.name.filter(function (w) { return aw.indexOf(' ' + w + ' ') >= 0; }).length; return k * 2 >= q.name.length ? 1 + k : 0;
    }
    function needAlt(got, q) {
      if (!q || !q.alt || got.some(function (c) { return exact(c, q) >= 2 && name(c, q); })) return false;
      var anyT = got.some(function (c) { return town(c, q) > 0; });
      return !got.some(function (c) { return c.type === 'portal' && name(c, q) && q.tipo && nrm(c.address).indexOf(q.tipo + ' ') === 0 && (anyT ? town(c, q) > 0 : c.muni === 'Madrid'); });
    }
    /* Orden de las sugerencias: municipio escrito, nombre de la calle, número y letra, tipo de vía, Madrid primero */
    function rank(a, b, q) {
      var ty = function (c) { return q && q.tipo && nrm(c.address).indexOf(q.tipo + ' ') === 0 ? 1 : 0; };
      return town(b, q) - town(a, q) || name(b, q) - name(a, q) || exact(b, q) - exact(a, q) || ty(b) - ty(a) || (b.muni === 'Madrid') - (a.muni === 'Madrid') || (b.province === 'Madrid') - (a.province === 'Madrid') || a._r - b._r;
    }
    function exact(c, q) { if (!q || !q.n) return 0; return (+c.portalNumber === q.n ? 2 : 0) + (q.x ? (nrm(c.extension) === nrm(q.x) ? 1 : 0) : (!c.extension ? 1 : 0)); }
    function qTxt(q) { if (!q) return 'esa planta y puerta'; var pl = q.pt === '0' ? 'bajo' : q.pt === 'AT' ? 'ático' : q.pt === 'EN' ? 'entreplanta' : q.pt === 'PR' ? 'principal' : /^-?\d+$/.test(q.pt) ? q.pt + 'º' : '';
      var pu = { IZ: 'izda.', DR: 'dcha.', CN: 'centro' }[q.pu] || q.pu; return [q.es ? 'esc. ' + q.es : '', [pl, pu].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'esa planta y puerta'; }
    return { core: core, sameSt: sameSt, key: key, want: want, same: same, pick: pick, pickParcel: pickParcel, dupFloors: dupFloors, note: note,
      parseQ: parseQ, matchUnits: matchUnits, isStore: isStore, qTxt: qTxt, exact: exact, town: town, name: name, needAlt: needAlt, rank: rank, ptKey: ptKey, puKey: puKey, nrm: nrm };
  })();
  /* ---------- Tarifas (comunes a Packs y Ficha: un solo sitio para cambiarlas) ----------
     Precios sin IVA por tramo de superficie construida (Catastro): hasta 90 · 90–150 · 150–300 · 300–500 · más de 500 m².
     Importes provisionales (27/11): desplazamiento incluido en el precio, sin línea aparte. Distancia en línea recta desde Sol.
     Gratis en Madrid capital y hasta 10 km; luego 10 € por cada 10 km. Más de 60 km: a consultar. Si el pedido lleva certificado,
     se suma el desplazamiento del técnico (0 dentro de la M-40 ≈ 9 km; +10 € hasta 20 km y +10 € cada 10 km). Casa o chalé: +50 € en el certificado. */
  window.IBSPRICE = (function () {
    var PACKS = {
      esencial: { n: 'Esencial', p: [139, 159, 179, 199, 219], f: [25, 30, 35, 40, 50], inc: [] },
      visual: { n: 'Visual', p: [299, 339, 379, 419, 459], f: [30, 35, 40, 50, 60], inc: [] },
      integral: { n: 'Integral', p: [499, 569, 639, 709, 779], f: [30, 35, 40, 50, 60], inc: ['tour', 'plano', 'cert'] },
      elite: { n: 'Élite', p: [629, 719, 809, 899, 989], f: [30, 35, 40, 50, 60], inc: ['dron', 'tour', 'plano', 'cert'] }
    };
    var FEE_STEP = 10, CASA_CERT = 50, MAX_KM = 60, MAX_M2 = 750;
    var LON0 = -3.7038, LAT0 = 40.4168, KX = 111.32 * Math.cos(LAT0 * Math.PI / 180), KY = 110.57;
    var toKm = function (lon, lat) { return [(lon - LON0) * KX, -(lat - LAT0) * KY]; };
    var toLL = function (x, y) { return [LAT0 - y / KY, LON0 + x / KX]; };   /* al revés: para el enlace del mapa en el pedido */
    var r9 = function (n) { return Math.ceil((n + 1) / 10) * 10 - 1; };
    var tierOf = function (m) { return m <= 90 ? 0 : m <= 150 ? 1 : m <= 300 ? 2 : m <= 500 ? 3 : 4; };
    var own = function (d, cap) { if (cap || d <= 10) return 0; return FEE_STEP * Math.floor(Math.min(d, MAX_KM) / 10); };
    var tech = function (d) { return d <= 9 ? 0 : d <= 20 ? 10 : 10 * (Math.ceil(Math.min(d, MAX_KM) / 10) - 1); };
    /* Precio cerrado de un pack para un inmueble: id del pack, m² del Catastro, casa (sí/no), posición y si es Madrid capital */
    function quote(id, m2, casa, lon, lat, cap) {
      var P = PACKS[id], k = toKm(lon, lat), d = Math.hypot(k[0], k[1]);
      if (d > MAX_KM || m2 > MAX_M2) return { consult: true, d: d };
      var c = P.inc.indexOf('cert') >= 0;
      return { consult: false, d: d, price: r9(P.p[tierOf(m2)] + (c ? (casa ? CASA_CERT : 0) + tech(d) : 0) + own(d, cap)), pack: P, fotos: P.f[tierOf(m2)] };
    }
    return { PACKS: PACKS, FEE_STEP: FEE_STEP, CASA_CERT: CASA_CERT, MAX_KM: MAX_KM, MAX_M2: MAX_M2, toKm: toKm, toLL: toLL, r9: r9, tierOf: tierOf, own: own, tech: tech, quote: quote };
  })();
  var DUP_NOTE = 'Hay pisos con la misma planta y puerta en distintas escaleras: comprueba la tuya. Si dudas, la referencia catastral del recibo del IBI lo aclara.';
  window.IBSCAT.DUP_NOTE = DUP_NOTE;
  /* Número que en el Catastro solo tiene garajes o trasteros (p. ej., la rampa del garaje con su propio número) */
  window.IBSCAT.onlyStore = function (l) { return l.length > 0 && l.every(function (u) { return /almac|estacion/i.test(u.uso || ''); }); };
  window.IBSCAT.STORE_NOTE = 'En el Catastro, en este número solo hay garajes o trasteros. Si buscas una vivienda o un local, elige «Ver también…» al final de la lista.';

  /* ---------- Página actual ---------- */
  var current = document.body.dataset.page || 'inicio';
  $$('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.dataset.nav === current); });

  /* ---------- Cabecera y menú ---------- */
  var top = $('#top'), mbar = $('#mbar'), menu = $('#menu'), burger = $('#burger'), mclose = $('#menuClose');
  function setMenu(o) { menu.classList.toggle('open', o); burger.setAttribute('aria-expanded', String(o)); mclose.hidden = !o; document.body.style.overflow = o ? 'hidden' : ''; }
  burger.addEventListener('click', function () { setMenu(true); });
  mclose.addEventListener('click', function () { setMenu(false); });
  $$('#menu a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  var heroEl = document.querySelector('.hero');
  function sync() {
    var y = window.scrollY;
    var over = current === 'inicio' && !!heroEl && y < heroEl.offsetHeight - 90;
    top.classList.toggle('over', over);
    top.classList.toggle('scrolled', !over && y > 10);
    var show = current !== 'contacto' && current !== 'packs' && y > window.innerHeight * 0.6;
    mbar.classList.toggle('on', show);
  }
  window.addEventListener('scroll', sync, { passive: true });

  /* ---------- Vídeo de portada ---------- */
  if (document.getElementById('heroVideo')) {
    var hv = $('#heroVideo');
    var tall = window.matchMedia('(max-width: 700px) and (max-aspect-ratio: 1/1)').matches;
    var cn = navigator.connection || {};
    var slow = !!cn.saveData || /(^|-)2g|3g/.test(cn.effectiveType || '');
    /* Decisión de Martín (20/11): 4K en ordenador y tableta; el móvil en vertical ya va a su resolución máxima útil (1080x1920) */
    var q = tall ? (slow ? 'm' : 'm1080') : slow ? 'd' : 'd2160';
    var force = (location.search.match(/[?&]hero=(m|d|m1080|d1440|d2160)\b/) || [])[1];
    if (force) q = force;
    hv.poster = q.charAt(0) === 'm' ? 'v/hero_mhq.jpg' : 'v/hero_hq.jpg';
    hv.addEventListener('error', function () { hv.style.display = 'none'; });
    hv.src = 'v/hero_' + q + '.mp4';
    hv.dataset.q = q;
    /* Red de seguridad: si un ordenador antiguo no mueve el 4K con fluidez, pasa a 1440p sin cortar */
    if (q === 'd2160' && hv.getVideoPlaybackQuality) {
      setTimeout(function () {
        var pq = hv.getVideoPlaybackQuality();
        if (pq.totalVideoFrames > 40 && pq.droppedVideoFrames / pq.totalVideoFrames > 0.15) {
          var t = hv.currentTime; hv.src = 'v/hero_d1440.mp4'; hv.dataset.q = 'd1440';
          hv.addEventListener('loadedmetadata', function () { try { hv.currentTime = t; } catch (e) {} }, { once: true });
          var p1 = hv.play(); if (p1 && p1.catch) p1.catch(function () {});
        }
      }, 5000);
    }
    var p0 = hv.play(); if (p0 && p0.catch) p0.catch(function () {});
  }

  /* ---------- Vídeos: solo se reproducen en pantalla ---------- */
  var vio = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var v = e.target;
      if (e.isIntersecting) { if (!v.getAttribute('src')) { v.addEventListener('error', function () { v.removeAttribute('src'); v.load(); }, { once: true }); v.src = v.dataset.src; } var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      else if (!v.paused) v.pause();
    });
  }, { rootMargin: '150px 0px', threshold: 0.01 });
  $$('video[data-src]').forEach(function (v) { vio.observe(v); });

  /* ---------- Apariciones ---------- */
  var rio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }); }, { threshold: 0.12 });
  function revealScan() { $$('.view.on [data-r]:not(.in)').forEach(function (el) { rio.observe(el); }); }

  /* ---------- Cifras que cuentan ---------- */
  if (document.getElementById('stats')) {
    var stl = $('#stats');
    $$('li', stl).forEach(function (li) { var c = li.cloneNode(true); c.classList.add('dup'); c.setAttribute('aria-hidden', 'true'); $$('a', c).forEach(function (x) { x.tabIndex = -1; }); stl.appendChild(c); });
    var why = $('.hstats'), nums = $$('#stats .n'), running = false, firstRun = true, nOrig = $$('#stats li:not(.dup)').length;
    function fmtN(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
    document.documentElement.classList.add('cnt');
    nums.forEach(function (el, i) {
      var fin = el.textContent; el.textContent = '';
      var g = document.createElement('span'); g.className = 'g'; g.setAttribute('aria-hidden', 'true'); g.textContent = fin;
      var v = document.createElement('span'); v.className = 'v'; v.textContent = (el.dataset.pre || '') + '0' + (el.dataset.suf || '');
      el.appendChild(g); el.appendChild(v); el._v = v;
    });
    function runStats() {
      var base = firstRun ? Math.max(0, (document.documentElement.classList.contains('nointro') ? 450 : 1800) - performance.now()) : 0; firstRun = false;
      running = true;
      nums.forEach(function (el, i) { el.parentNode.style.transitionDelay = ((base + (i % nOrig) * 140) / 1000) + 's'; });
      why.classList.add('go');
      nums.forEach(function (el, i) {
        var to = +el.dataset.to, pre = el.dataset.pre || '', suf = el.dataset.suf || '', d = 2000, wait = base + (i % nOrig) * 140 + 150, t0 = null;
        cancelAnimationFrame(el._r);
        function step(t) { if (t0 === null) t0 = t + wait; var k = Math.max(0, Math.min(1, (t - t0) / d)); k = 1 - Math.pow(1 - k, 3); el._v.textContent = pre + fmtN(Math.round(to * k)) + suf; if (k < 1) el._r = requestAnimationFrame(step); }
        el._r = requestAnimationFrame(step);
      });
    }
    function resetStats() {
      running = false; why.classList.remove('go');
      nums.forEach(function (el) { cancelAnimationFrame(el._r); el._v.textContent = (el.dataset.pre || '') + '0' + (el.dataset.suf || ''); });
    }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio >= 0.3) { if (!running) runStats(); } else if (!e.isIntersecting && running) resetStats(); });
    }, { threshold: [0, 0.3, 0.6] }).observe(why);
  }

  /* ---------- Filtro de trabajos ---------- */
  var activeFilter = 'all';
  function setFilter(f) {
    activeFilter = f;
    $$('#filters .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.f === f)); });
    $$('.proj').forEach(function (p) { p.hidden = !(f === 'all' || p.dataset.k === f); });
    revealScan();
  }
  $$('#filters .chip').forEach(function (c) { c.addEventListener('click', function () { setFilter(c.dataset.f); }); });

  /* ---------- Carruseles: flechas, arrastre y contador ---------- */
  $$('.car').forEach(function (car) {
    var tr = $('.track', car), items = tr.children.length;
    var bar = document.createElement('div'); bar.className = 'nav-btns';
    bar.innerHTML = '<span class="count"></span><button class="arrow" type="button" aria-label="Anterior">←</button><button class="arrow" type="button" aria-label="Siguiente">→</button>';
    car.appendChild(bar);
    var prev = bar.children[1], next = bar.children[2], count = bar.children[0];
    function upd() {
      var max = tr.scrollWidth - tr.clientWidth - 2;
      prev.disabled = tr.scrollLeft <= 2; next.disabled = tr.scrollLeft >= max;
      var idx = 0, kids = tr.children;
      for (var i = 0; i < kids.length; i++) { if (kids[i].offsetLeft - tr.offsetLeft <= tr.scrollLeft + 24) idx = i; }
      if (tr.scrollLeft >= max) idx = items - 1;
      count.textContent = (idx + 1) + ' / ' + items;
    }
    prev.addEventListener('click', function () { tr.scrollBy({ left: -tr.clientWidth * 0.8 }); });
    next.addEventListener('click', function () { tr.scrollBy({ left: tr.clientWidth * 0.8 }); });
    tr.addEventListener('scroll', function () { requestAnimationFrame(upd); }, { passive: true });
    window.addEventListener('resize', upd);
    $$('img', tr).forEach(function (im) { im.addEventListener('load', upd); });
    var down = false, sx = 0, sl = 0, moved = false;
    tr.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') return; down = true; moved = false; sx = e.clientX; sl = tr.scrollLeft; tr.classList.add('drag'); });
    window.addEventListener('pointermove', function (e) { if (!down) return; var dx = e.clientX - sx; if (Math.abs(dx) > 4) moved = true; tr.scrollLeft = sl - dx; });
    window.addEventListener('pointerup', function () { if (!down) return; down = false; tr.classList.remove('drag'); });
    tr.addEventListener('click', function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
    tr.addEventListener('dragstart', function (e) { e.preventDefault(); });
    upd(); setTimeout(upd, 400);
  });

  /* ---------- Antes / después ---------- */
  $$('.compare').forEach(function (cmp) {
    var rng = cmp.querySelector('input[type=range]');
    function setPos(v) { cmp.style.setProperty('--pos', v + '%'); }
    rng.addEventListener('input', function () { setPos(rng.value); }); setPos(50);
    if (reduce) return;
    var hinted = false;
    new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting || hinted) return; hinted = true;
      var seq = [[50, 30, 700], [30, 70, 1000], [70, 50, 700]], i = 0;
      function run() { if (i >= seq.length) return; var a = seq[i][0], b = seq[i][1], d = seq[i][2], t0 = null;
        function st(t) { if (!t0) t0 = t; var k = Math.min(1, (t - t0) / d); k = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; var v = a + (b - a) * k; setPos(v); rng.value = v; if (k < 1) requestAnimationFrame(st); else { i++; run(); } }
        requestAnimationFrame(st); }
      run();
    }, { threshold: 0.6 }).observe(cmp);
  });
  /* Pestañas de ejemplos (amueblado virtual: vivienda / local comercial) */
  $$('.xtabs [data-pane]').forEach(function (b) {
    b.addEventListener('click', function () {
      var box = b.closest('.xmedia'), k = b.dataset.pane;
      $$('[data-pane]', box).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      $$('[data-pane-id]', box).forEach(function (x) { x.hidden = x.dataset.paneId !== k; });
      $$('[data-cap]', box).forEach(function (x) { x.hidden = x.dataset.cap !== k; });
    });
  });

  /* ---------- Packs y carrito ---------- */
  if (document.getElementById('extras-list')) {
    /* Precios sin IVA por tramo de superficie construida (catastro): hasta 90 · 90–150 · 150–300 · 300–500 · más de 500 m². Máximo 40 fotos por pack. */
    var TIPO_L = { piso: 'Piso', local: 'Local', casa: 'Casa o chalé' };
    var SIZES = ['Hasta 90 m²', '90–150 m²', '150–300 m²', '300–500 m²', 'Más de 500 m²'];
    var PACKS = IBSPRICE.PACKS;
    var EXTRAS = [
      { id: 'amueblado', n: 'Amueblado virtual', p: 19, u: '/ img', d: 'Sobre la foto real de una estancia vacía, entregado como imagen virtual.' },
      { id: 'atardecer', n: 'Atardecer virtual', p: 19, u: '/ foto', d: 'Cielo de atardecer aplicado en edición.' },
      { id: 'fotos', n: '+10 fotos', p: 39, u: '', d: 'Diez fotos HDR más en alta resolución.' },
      { id: 'reel', n: 'Reel vertical', p: 59, u: '', d: 'Versión 9:16 para Reels, TikTok y Stories.' },
      { id: 'dron', n: 'Dron exterior', p: [149, 169, 189, 209, 229], u: '', d: 'Fotos aéreas y vídeo aéreo del exterior y el entorno.', one: true },
      { id: 'd360', n: 'Dron 360', p: 249, u: '', d: 'Un plano secuencia por escalera, patio o azotea.', one: true },
      { id: 'fpvint', n: 'Vuelo FPV interior', soon: true, d: 'Un recorrido completo por dentro de la vivienda, sin cortes.' },
      { id: 'combo', n: 'Tour virtual 3D + plano 2D', p: [138, 153, 168, 183, 198], u: '', d: 'Los dos juntos y ahorras 10 €. El tour incluye 3 meses online. <button type="button" class="tour-ej" data-tour-ej>Ver ejemplo</button>', one: true },
      { id: 'tour', n: 'Tour virtual 3D', p: [99, 114, 129, 144, 159], u: '', d: 'Recorrido 3D. Incluye 3 meses online; si sigue en venta, lo mantenemos activo. <button type="button" class="tour-ej" data-tour-ej>Ver ejemplo</button>', one: true },
      { id: 'plano', n: 'Plano 2D', p: 49, u: '', d: 'Plano de planta con medidas.', one: true },
      { id: 'cert', n: 'Certificado energético', p: [99, 119, 139, 159, 179], u: '', d: 'Técnico colegiado y registro oficial.', one: true }
    ];
    var st = { pack: null, size: 0, q: {}, tipo: 'piso', loc: null, cat: null, whole: null, manual: false, extra: 0, xOpen: false };
    var obarWant = false;   /* barra «Tu pedido» del móvil */
    var xSeen = false;   /* 20/12: el paso 3 (extras) ya pasó por la pantalla con un pack elegido */
    /* 14/12: metros que no salen en el Catastro (sótano, altillo, ampliación), indicados por el cliente: se suman para el tramo de precio */
    var m2Tot = function () { return st.cat ? st.cat.sfc + (st.extra || 0) : 0; };
    var keepCat = false;
    var tramoTxt = function () { var x = st.extra || 0; return (x ? fm(st.cat.sfc) + ' + ' + fm(x) + ' m² que indicas = <b>' + fm(m2Tot()) + ' m²</b> · ' : '') + 'Precio para el tramo «' + SIZES[tierOf(m2Tot())] + '»'; };   /* al escribir los metros extra no se rehace el recuadro (no se pierde el foco) */
    var custom = function () { return false; };
    var tier = function () { return st.size; };
    /* Importes provisionales (27/11): el desplazamiento va incluido en el precio, sin línea aparte.
       Distancia en línea recta desde Sol. Gratis en Madrid capital y hasta 10 km; luego 10 € por cada 10 km. Más de 60 km: a consultar.
       Si el pedido lleva certificado, se suma también el desplazamiento del técnico (0 dentro de la M-40 ≈ 9 km; +10 € hasta 20 km y +10 € cada 10 km). */
    var FEE_STEP = IBSPRICE.FEE_STEP, CASA_CERT = IBSPRICE.CASA_CERT, MAX_KM = IBSPRICE.MAX_KM;
    var DRON_F = [6, 8, 10, 12, 15];   /* fotos aéreas por tramo; el dron suma 30 s de tomas aéreas al vídeo (60 → 90 s) */
    var r9 = IBSPRICE.r9;
    var casaCert = function () { return st.tipo === 'casa' ? CASA_CERT : 0; };
    var tooFar = function () { return !!st.loc && st.loc.d > MAX_KM; };
    var big = function () { return !!st.cat && m2Tot() > IBSPRICE.MAX_M2; };   /* precio cerrado hasta 750 m² según el Catastro */
    var consult = function () { return tooFar() || big() || !!st.whole; };   /* edificio completo: siempre presupuesto a medida */
    var ownFee = function () { return st.loc ? IBSPRICE.own(st.loc.d, st.loc.cap) : 0; };
    var techFee = function () { return st.loc ? IBSPRICE.tech(st.loc.d) : 0; };
    var pkPrice = function (P) { return r9(P.p[tier()] + (P.inc.indexOf('cert') >= 0 ? casaCert() + techFee() : 0) + ownFee()); };
    var xPrice = function (x) { if (x.soon) return 0; var v = typeof x.p === 'number' ? x.p : x.p[tier()]; return x.id === 'cert' ? r9(v + casaCert() + techFee()) : v; };
    function km(n) { return n.toFixed(1).replace('.', ',') + ' km'; }
    function eur(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
    EXTRAS.forEach(function (x) { st.q[x.id] = 0; });
    var list = $('#extras-list');
    EXTRAS.forEach(function (x) {
      var li = document.createElement('li'); li.dataset.x = x.id;
      li.innerHTML = '<div><span class="x-rec" hidden>Recomendado para tu pack</span><b>' + x.n + '</b><span class="xp"></span></div><div class="stepper"><button type="button" aria-label="Quitar ' + x.n + '">−</button><output>0</output><button type="button" aria-label="Añadir ' + x.n + '">+</button></div><p>' + x.d + '</p><span class="why-off" hidden></span>';
      var bs = li.querySelectorAll('button');
      bs[0].addEventListener('click', function () { st.q[x.id] = Math.max(0, st.q[x.id] - 1); render(); });
      bs[1].addEventListener('click', function () {
        st.q[x.id] = x.one ? 1 : st.q[x.id] + 1;
        if (st.q.tour > 0 && st.q.plano > 0) { st.q.tour = 0; st.q.plano = 0; st.q.combo = 1; }   /* tour + plano por separado: se pasan solos al combo (10 € menos) */
        render();
      });
      list.appendChild(li);
    });
    $$('.pk').forEach(function (b) { b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }); b.addEventListener('click', function () { st.pack = st.pack === b.dataset.pack ? null : b.dataset.pack; xSeen = false; render(); }); });
    $$('[data-size]').forEach(function (c) { c.addEventListener('click', function () { st.size = +c.dataset.size; render(); }); });
    $$('[data-tipo]').forEach(function (c) { c.addEventListener('click', function () { st.tipo = c.dataset.tipo; render(); }); });
    function render() {
      var pk = st.pack ? PACKS[st.pack] : null, t = tier(), med = custom();
      $$('[data-size]').forEach(function (c) { c.setAttribute('aria-pressed', String(+c.dataset.size === st.size)); });
      $$('[data-tipo]').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.tipo === st.tipo)); });
      var th = $('#tipo-help'); if (th) th.hidden = st.tipo !== 'casa';
      var sn = $('#size-note'); if (sn) sn.hidden = st.size !== 4;   /* el tope de 750 m² solo se ve si eligen «Más de 500 m²» */
      var rec = st.tipo === 'casa' ? 'elite' : 'integral';   /* casas y chalés: Élite (dron); pisos y locales: Integral */
      $$('[data-rec]').forEach(function (bd) { bd.hidden = bd.dataset.rec !== rec; });
      $$('.pk').forEach(function (b) {
        var P = PACKS[b.dataset.pack];
        b.setAttribute('aria-pressed', String(b.dataset.pack === st.pack));
        $('.pr', b).innerHTML = consult() ? 'Consultar' : (st.loc ? '' : '<small>desde</small> ') + eur(pkPrice(P)) + ' <small>+ IVA</small>';
        $$('[data-f]', b).forEach(function (f) { f.textContent = P.f[t]; });
        $$('[data-a]', b).forEach(function (f) { f.textContent = DRON_F[t]; });
        $$('[data-v]', b).forEach(function (f) { f.textContent = st.pack === b.dataset.pack && st.q.dron > 0 ? 90 : 60; });
      });
      var lines = [], total = 0;
      /* 20/12: un solo extra recomendado según el pack (paso 3, sin preguntar ni bloquear). Casas sin dron: dron exterior */
      var recX = !pk ? '' : (st.tipo === 'casa' && pk.inc.indexOf('dron') < 0) ? 'dron' : ({ esencial: 'fotos', visual: 'combo', integral: 'reel', elite: 'reel' })[st.pack] || '';
      if (pk) { total += pkPrice(pk); lines.push(['Pack ' + pk.n + ' · ' + (st.whole ? 'Edificio completo' : TIPO_L[st.tipo] + ' · ' + SIZES[st.size]), eur(pkPrice(pk))]); }
      EXTRAS.forEach(function (x) {
        var li = list.querySelector('[data-x="' + x.id + '"]'), off = !pk, why = '', xp = xPrice(x);
        if (x.id === 'dron') li.querySelector('p').textContent = DRON_F[t] + ' fotos aéreas' + (pk && pk.n === 'Esencial' ? ' y un vídeo aéreo de 30 s.' : ' y 30 s de tomas aéreas dentro del vídeo, que pasa a 90 s.') + ' Sujeto a revisión de la zona de vuelo.';
        li.querySelector('.xp').textContent = x.soon ? 'Próximamente' : '+' + (med && typeof x.p !== 'number' ? 'desde ' : '') + xp + ' € ' + x.u;
        if (x.soon) { li.classList.add('off', 'soon-x'); st.q[x.id] = 0; li.querySelectorAll('button').forEach(function (bt) { bt.disabled = true; }); li.querySelector('.why-off').hidden = true; return; }
        if (pk && pk.inc.indexOf(x.id === 'combo' ? 'tour' : x.id) >= 0) { off = true; why = 'Ya incluido en el pack ' + pk.n + '.'; }
        else if (pk && (x.id === 'tour' || x.id === 'plano') && st.q.combo > 0) { off = true; why = 'Ya incluido en el combo Tour + plano.'; }
        if (pk && x.needs && st.q[x.needs] === 0 && pk.inc.indexOf(x.needs) < 0) { off = true; why = 'Añade antes el tour.'; }
        if (!pk) why = 'Elige primero un pack.';
        if (off) st.q[x.id] = 0;
        li.classList.toggle('off', off);
        var rc = li.querySelector('.x-rec'); if (rc) rc.hidden = !(x.id === recX && !off && !(st.q[x.id] > 0));
        var w = li.querySelector('.why-off'); w.hidden = !why || !off; w.textContent = why;
        var bs = li.querySelectorAll('button'); bs[0].disabled = off || st.q[x.id] === 0; bs[1].disabled = off || (x.one && st.q[x.id] >= 1);
        li.querySelector('output').textContent = st.q[x.id];
        if (st.q[x.id] > 0) { var s = xp * st.q[x.id]; total += s; lines.push([x.n + (st.q[x.id] > 1 ? ' × ' + st.q[x.id] : ''), med && typeof x.p !== 'number' ? 'a medida' : eur(s)]); }
      });
      var calc = $('#calc');
      if (calc) {
        var CP = pk || PACKS.visual, hasC = CP.inc.indexOf('cert') >= 0, cr = [['Pack ' + CP.n + (pk ? '' : ' (ejemplo: elige un pack)') + ' · ' + TIPO_L[st.tipo].toLowerCase() + ' · ' + SIZES[st.size], CP.p[t]]];
        if (hasC) cr.push(['Certificado incluido: recargo por casa o chalé', casaCert()]);
        cr.push(['Tu desplazamiento' + (st.loc ? ' · ' + km(st.loc.d) + ' desde Sol' + (st.loc.cap ? ' (Madrid capital)' : '') : ' · falta la dirección'), ownFee()]);
        if (hasC) cr.push(['Desplazamiento del técnico del certificado', techFee()]);
        var sum = cr.reduce(function (a, r) { return a + r[1]; }, 0), shown = pkPrice(CP);
        calc.innerHTML = '<table>' + cr.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + (r[1] ? '+ ' + eur(r[1]) : '0 €') + '</td></tr>'; }).join('').replace('+ ' + eur(CP.p[t]), eur(CP.p[t]))
          + '<tr class="sum"><td>Suma</td><td>' + eur(sum) + '</td></tr><tr><td>Redondeo hacia arriba a un precio terminado en 9</td><td>+ ' + eur(shown - sum) + '</td></tr>'
          + '<tr class="tot"><td>Precio que ve el cliente</td><td>' + (tooFar() ? 'A consultar' : eur(shown) + ' + IVA') + '</td></tr></table>';
      }
      if (st.cat && !keepCat) {
        /* Resultado fijo: los metros los da el Catastro; solo se puede cambiar entre piso y casa. Los metros extra son opcionales y van plegados */
        var c = st.cat;
        catMsg('<span class="ti-ok">Según el Catastro: <b>' + fm(c.sfc) + ' m² construidos</b> · ' + c.uso + (c.lbl !== 'Inmueble' ? ' · ' + c.lbl : '') + '</span>'
          + (c.cadr ? '<small class="ti-cadr">En el Catastro figura como ' + c.cadr + '</small>' : '')
          + '<small>Ref. catastral ' + c.ref + '</small><small id="cat-tramo" class="cat-tramo">' + tramoTxt() + '</small>'
          + (c.res && !c.part ? '<span class="ti-tipo">Tipo <button type="button" class="chip" data-ctipo="piso" aria-pressed="' + (st.tipo === 'piso') + '">Piso</button><button type="button" class="chip" data-ctipo="casa" aria-pressed="' + (st.tipo === 'casa') + '">Casa o chalé</button></span>' + (st.tipo === 'casa' ? '<small>En casas y chalés, el certificado energético tiene otra tarifa.</small>' : '') : '')
          + '<button type="button" class="cat-xbtn" aria-expanded="' + st.xOpen + '" aria-controls="cat-xbox">¿Tiene metros que no salen en el Catastro?</button>'
          + '<span class="cat-xbox" id="cat-xbox"' + (st.xOpen ? '' : ' hidden') + '><small>Sótano, altillo o ampliación. Aproximado vale.</small>'
          + '<span class="cat-xrow"><label for="cat-x">+</label><input id="cat-x" type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="0" value="' + (st.extra || '') + '"> m²</span>'
          + '<small id="cat-xerr" class="cat-xerr" hidden>Escribe solo números, por ejemplo 50.</small></span>'
          + '<button type="button" class="cat-no">¿No es tu inmueble o los metros no cuadran?</button>'
          + '<button type="button" class="cat-go">' + (st.loc ? 'Listo: tus precios ya están calculados.' : 'Listo: precios calculados con esta superficie.') + ' <b>Siguiente: elige tu pack ↓</b></button>', 'ok');
      }
      var exact = !!st.cat;   /* precio cerrado solo con los metros del Catastro */
      var on = $('#o-note'); if (on) on.textContent = !st.loc ? 'Busca tu inmueble para cerrar el precio.' : consult() ? 'Te respondemos con un presupuesto a medida.' : exact ? 'Precio cerrado, desplazamiento incluido.' : 'Precio orientativo: lo confirmamos con el Catastro antes de la sesión.';
      var ctx = $('#pk-ctx');
      if (ctx) ctx.innerHTML = !st.loc ? 'Precios desde, en Madrid capital. Busca tu inmueble arriba para ver tu precio cerrado.' : !exact && !consult() ? 'Precio orientativo para <b>' + st.loc.label + '</b>: lo confirmamos con el Catastro antes de la sesión.' : tooFar() ? 'Esta dirección está fuera de nuestra zona habitual. Cuéntanos tu proyecto y te respondemos.' : st.whole ? 'Edificio completo: elige el pack que te interese y te preparamos un presupuesto a medida.' : big() ? 'Inmueble de más de 750 m²: te preparamos un presupuesto a medida.' : 'Tu precio cerrado para <b>' + st.loc.label + '</b> · desplazamiento incluido';
      $('#o-title').textContent = pk ? 'Pack ' + pk.n : 'Elige un pack';
      $('#o-lines').innerHTML = lines.map(function (l) { return '<li><span>' + l[0] + '</span><span>' + l[1] + '</span></li>'; }).join('');
      $('#o-empty').hidden = !!pk;
      $('#o-total').textContent = pk && consult() ? 'A consultar' : eur(total) + ' + IVA';
      var send = $('#o-send'), done1 = !!st.loc && (!!st.cat || !!st.whole || st.manual);
      send.textContent = consult() ? 'Consultar por WhatsApp' : 'Pedir por WhatsApp';
      if (pk && st.loc && xSeen) {
        /* 20/12: mensaje del pedido con nº, qué incluye, dirección con planta y puerta, ficha y mapa (aprobado por Martín) */
        var dirTxt = st.loc.label + (st.loc.muni && st.loc.label.indexOf(st.loc.muni) < 0 ? ', ' + st.loc.muni : '');
        var vid = st.pack === 'elite' || st.q.dron > 0 ? 90 : 60;
        var inc = [pk.f[t] + ' fotos HDR'];
        if (st.pack !== 'esencial') inc.push((st.pack === 'visual' ? 'vídeo 4K de ' : 'vídeo de ') + vid + ' s');
        if (st.pack === 'elite') inc.push('dron exterior (' + DRON_F[t] + ' fotos aéreas)');
        if (pk.inc.indexOf('tour') >= 0) inc.push('tour 3D', 'plano 2D', 'certificado energético');
        var whenEl = $('.pk[data-pack="' + st.pack + '"] .when');
        var incTxt = '  Incluye ' + inc.slice(0, -1).join(', ') + (inc.length > 1 ? ' y ' : '') + inc[inc.length - 1] + (whenEl ? ' · ' + whenEl.textContent.trim().replace(/^Entrega/, 'entrega').replace(' · certificado', ' (certificado') + (/certificado/.test(whenEl.textContent) ? ')' : '') : '');
        var lst = lines.map(function (l, k) { return '· ' + l[0] + ': ' + (consult() ? '' : l[1]) + (k === 0 ? '\n' + incTxt : ''); }).join('\n');
        var ref = st.cat ? st.cat.ref : st.whole ? st.whole.ref : '';
        var ll = IBSPRICE.toLL(st.loc.x, st.loc.y);
        var txt = (consult() ? 'Hola, quiero consultar este trabajo (consulta {N}):\n' : 'Hola, quiero pedir (pedido {N}):\n') + lst
          + (consult() ? '' : '\nTotal: ' + $('#o-total').textContent + ' (desplazamiento incluido)')
          + '\nDirección: ' + dirTxt + (st.cat && st.cat.lbl !== 'Inmueble' ? ' · ' + st.cat.lbl : '')
          + (st.whole ? '\nEdificio completo · ' + fm(st.whole.sfc) + ' m² según el Catastro · ' + st.whole.desc + ' · Ref. ' + st.whole.ref : '')
          + (!st.cat && !st.whole ? '\nInmueble: ' + TIPO_L[st.tipo] + ' · ' + SIZES[st.size] + ' (elegido a mano, pendiente de confirmar con el Catastro)' : '')
          + (st.cat ? '\n' + st.cat.uso + ' · ' + fm(st.cat.sfc) + ' m² según el Catastro' + (st.extra ? ' + ' + fm(st.extra) + ' m² indicados por el cliente (sótano, altillo o ampliación) = ' + fm(m2Tot()) + ' m²' : '') + ' · Ref. ' + st.cat.ref + (st.cat.cadr ? '\nEn el Catastro figura como: ' + st.cat.cadr : '') : '')
          + (ref ? '\nFicha: https://iberseeker.com/ficha?ref=' + ref : '')
          + '\nMapa: https://www.google.com/maps?q=' + ll[0].toFixed(6) + ',' + ll[1].toFixed(6);
        send.dataset.txt = txt;
        txt = txt.replace('{N}', orderNo());
        send.href = 'https://wa.me/34634323162?text=' + encodeURIComponent(txt); send.removeAttribute('aria-disabled');
        send.classList.remove('need'); delete send.dataset.go; send.target = '_blank';
      } else {
        /* 20/12 (comentario de Julien): el botón ya no queda gris y muerto; lleva al paso que falta */
        send.removeAttribute('aria-disabled'); send.classList.add('need'); send.removeAttribute('target'); delete send.dataset.txt;
        /* El botón guía paso a paso: primero los extras (paso 3), luego la dirección si falta, y al final WhatsApp */
        if (!pk && st.loc) { send.dataset.go = '2'; send.href = '#paso-2'; send.textContent = 'Siguiente: elige tu pack ↓'; }
        else if (pk && !xSeen) { send.dataset.go = '3'; send.href = '#paso-3'; send.textContent = 'Siguiente: extras ↓'; }
        else { send.dataset.go = '1'; send.href = '#tu-inmueble'; send.textContent = 'Falta la dirección · Escríbela ↑'; }
      }
      /* Pasos: ✓ en el 1 cuando el inmueble está elegido y en el 2 cuando hay pack */
      done1 = !!st.loc && (!!st.cat || !!st.whole || st.manual);
      var s1 = $('#st1'); if (s1) { s1.classList.toggle('done', done1); $('i', s1).textContent = done1 ? '✓' : '1'; }
      var s2 = $('#st2'); if (s2) { s2.classList.toggle('done', !!pk); $('i', s2).textContent = pk ? '✓' : '2'; }
      var tb = $('#tu-inmueble'); if (tb) tb.classList.toggle('done', done1);
      var oi = $('#o-inm');
      if (oi) {
        var inm = !st.loc ? '' : st.loc.label + (st.cat && st.cat.lbl !== 'Inmueble' ? ' · ' + st.cat.lbl : '') + (st.cat ? ' · ' + fm(m2Tot()) + ' m²' : st.whole ? ' · edificio completo' : '');
        oi.hidden = !inm; oi.textContent = inm ? '✓ ' + inm : '';
      }
      /* 20/12: barra fija «Tu pedido» en el móvil (sale al elegir pack; misma acción que el botón del pedido) */
      var ob = $('#obar');
      if (ob) {
        if (pk) $('#obar-total').innerHTML = consult() ? 'A consultar' : (st.loc ? '' : '<span class="dd">desde</span>') + eur(total) + '<span>+ IVA</span>';
        var obs = $('#obar-send');
        obs.className = send.className; obs.href = send.href;
        obs.textContent = send.dataset.go === '1' ? 'Falta la dirección ↑' : send.textContent;
        if (send.dataset.go) { obs.dataset.go = send.dataset.go; obs.removeAttribute('target'); } else { delete obs.dataset.go; obs.target = '_blank'; }
        ob.classList.toggle('solo', !pk);
        obarWant = !!pk || done1; syncBar();
      }
      if (pk && !xSeen) setTimeout(checkX, 0);
    }
    function orderNo() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return 'IBS-' + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()); }
    function freshWa() { var o = $('#o-send'); if (!o || !o.dataset.txt || o.dataset.go) return; var h = 'https://wa.me/34634323162?text=' + encodeURIComponent(o.dataset.txt.replace('{N}', orderNo())); o.href = h; var b = $('#obar-send'); if (b && !b.dataset.go) b.href = h; }
    function checkX() {   /* marca el paso 3 como visto cuando entra en pantalla con un pack elegido */
      if (xSeen || !st.pack) return; var h = $('#paso-3'); if (!h) return;
      if (h.getBoundingClientRect().top < window.innerHeight * 0.8) { xSeen = true; render(); }
    }
    window.addEventListener('scroll', checkX, { passive: true });
    if ('IntersectionObserver' in window && $('#paso-3')) new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) checkX(); }, { rootMargin: '0px 0px -20% 0px' }).observe($('#paso-3'));
    function syncBar() {
      var ob = $('#obar'), ord = $('#order'); if (!ob || !ord) return;
      var ae = document.activeElement, typing = !!ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && /^(text|search|number|tel|email)$/.test(ae.type)));   /* mientras se escribe, no tapa las sugerencias */
      var on = obarWant && !typing && window.innerWidth < 960 && ord.getBoundingClientRect().top > window.innerHeight - 40;   /* se esconde al llegar a «Tu pedido» */
      ob.classList.toggle('on', on); if (on) ob.removeAttribute('inert'); else ob.setAttribute('inert', '');
    }
    window.addEventListener('scroll', syncBar, { passive: true });
    window.addEventListener('resize', syncBar);
    document.addEventListener('focusin', syncBar); document.addEventListener('focusout', function () { setTimeout(syncBar, 0); });
    function goStep(go) {
      if (go === '1') {
        var box = $('#tu-inmueble'), q = $('#loc-q');
        if (q) q.focus({ preventScroll: true });   /* en el móvil abre el teclado */
        if (box) { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); setTimeout(function () { box.classList.remove('flash'); }, 2200); }
      } else if (go === '3') { var p3 = $('#paso-3'); if (p3) p3.scrollIntoView({ behavior: 'smooth', block: 'start' }); xSeen = true; render(); }
      else { var p2 = $('#paso-2'); if (p2) p2.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
    var oSend = $('#o-send');
    if (oSend) oSend.addEventListener('click', function (e) { if (oSend.dataset.go) { e.preventDefault(); goStep(oSend.dataset.go); } else freshWa(); });
    var obSend = $('#obar-send');
    if (obSend) obSend.addEventListener('click', function (e) { if (obSend.dataset.go) { e.preventDefault(); goStep(obSend.dataset.go); } else freshWa(); });
    var obT = $('#obar-t');
    if (obT) obT.addEventListener('click', function () { $('#order').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    /* ---------- Ubicación: el municipio se saca de la posición (sin mapa a la vista) ---------- */
    var MAP = null;
    var toKm = IBSPRICE.toKm;
    var norm = function (t) { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };
    function inRing(x, y, r) { var c = false; for (var i = 0, j = r.length - 1; i < r.length; j = i++) { var a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    function muniAt(x, y) { if (!MAP) return null; for (var i = 0; i < MAP.m.length; i++) { var m = MAP.m[i]; if (x < m.bb[0] || x > m.bb[2] || y < m.bb[1] || y > m.bb[3]) continue; for (var k = 0; k < m.r.length; k++) if (inRing(x, y, m.r[k])) return m; } return null; }
    function setLoc(x, y, label) {
      var d = Math.hypot(x, y), m = muniAt(x, y);
      st.loc = { x: x, y: y, d: d, cap: !!m && m.n === 'Madrid', muni: m ? m.n : '', label: label || (m ? m.n : 'Dirección') };
      $('#loc-res').innerHTML = '<b>' + st.loc.label + '</b>' + (st.loc.muni && st.loc.label.indexOf(st.loc.muni) < 0 ? ' · ' + st.loc.muni : '');
      render();
    }
    fetch('data/madrid.json?v=1').then(function (r) { return r.json(); }).then(function (d) {
      d.m.forEach(function (m) { var xs = [], ys = []; m.r.forEach(function (r) { r.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); }); m.bb = [Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)]; m.k = norm(m.n); });
      MAP = d; if (st.loc) setLoc(st.loc.x, st.loc.y, st.loc.label);
    }).catch(function () {});
    var tc = function (t) { return t.toLowerCase().replace(/(^|[\s,(\/-])([a-záéíóúüñ])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Del|La|Las|Los|Y|E)(?= )/g, function (w) { return w.toLowerCase(); }); };
    var jn = 0;
    function jsonp(url, cb) {
      var name = '__cc' + (++jn), s = document.createElement('script'), done = false, prev = window.callback;
      function end(d) { if (done) return; done = true; window[name] = function () {}; window.callback = prev; s.remove(); cb(d); }
      window[name] = end; window.callback = end;
      s.onerror = function () { end(null); }; setTimeout(function () { end(null); }, 7000);
      s.src = url + (url.indexOf('?') < 0 ? '?' : '&') + 'callback=' + name; document.head.appendChild(s);
    }
    /* Buscador de direcciones reutilizable: CartoCiudad (IGN) + municipios sin conexión (solo en el campo Dirección) */
    function addrSearch(inp, sug, opt) {
      var items = [], msg = '', act = -1, seq = 0, tmr = 0, lastPQ = null;
      function show() {
        sug.innerHTML = items.map(function (it, i) { return '<li role="option" id="' + sug.id + '-' + i + '" aria-selected="' + (i === act) + '">' + it.t + '<small>' + it.s + '</small></li>'; }).join('') + (msg ? '<li class="msg" aria-disabled="true">' + msg + '</li>' : '');
        sug.hidden = !items.length && !msg; inp.setAttribute('aria-expanded', String(!sug.hidden));
        $$('li[role="option"]', sug).forEach(function (li, i) { li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(i); }); });
      }
      function pick(i) {
        var it = items[i], my = ++seq; if (!it) return; items = []; msg = ''; show(); inp.value = it.t;
        it.pq = lastPQ && (lastPQ.pt || lastPQ.pu) && (!it.pn || +it.pn === lastPQ.n) ? lastPQ : null;
        if (it.kind === 'mun' || (typeof it.lat === 'number' && (it.lat || it.lng))) return opt.onPick(it);
        if (opt.onWait) opt.onWait(it);
        jsonp('https://www.cartociudad.es/geocoder/api/geocoder/findJsonp?id=' + encodeURIComponent(it.id) + '&type=' + encodeURIComponent(it.type), function (d) {
          if (my !== seq) return;
          if (d && typeof d.lat === 'number' && (d.lat || d.lng)) { it.lat = d.lat; it.lng = d.lng; it.rc = d.refCatastral || it.rc; it.pn = d.portalNumber || it.pn; it.ext = d.extension || it.ext; it.type = d.type || it.type; opt.onPick(it); }
          else if (opt.onFail) opt.onFail(it);
        });
      }
      function localSug(q) {
        if (!opt.towns || !MAP) return []; var k = norm(q);
        return MAP.m.filter(function (m) { return m.k.indexOf(k) >= 0; }).sort(function (a, b) { return (b.k.indexOf(k) === 0) - (a.k.indexOf(k) === 0) || a.k.length - b.k.length; }).slice(0, 5)
          .map(function (m) { return { kind: 'mun', t: m.n, s: 'Municipio', m: m }; });
      }
      inp.addEventListener('input', function () {
        var q = inp.value.trim(), my = ++seq; act = -1;
        items = q.length >= 2 ? localSug(q) : []; msg = q.length >= 4 ? 'Buscando direcciones…' : ''; show();
        clearTimeout(tmr); if (q.length < 4) return;
        tmr = setTimeout(function () {
          /* Solo calle + número (+ letra) al buscador oficial; planta y puerta se guardan para elegir el inmueble solo (IBSCAT.parseQ) */
          var pq = IBSCAT.parseQ(q); lastPQ = pq;
          var got = [], left = 3, fail = 0, nq = norm(q), loc = localSug(q), nt0 = norm(pq.n ? pq.tail : '');
          var townFirst = !/\d/.test(q) && loc.length && loc[0].m.k.indexOf(nq) === 0;
          var retried = false;
          var draw = function () {
            if (my !== seq) return;
            if (!got.length) {
              if (left) { items = loc; msg = 'Buscando direcciones…'; show(); return; }
              items = loc; msg = items.length ? '' : fail < 3 ? opt.none : 'El buscador de calles no responde ahora. Inténtalo en un momento.'; show(); return;
            }
            var dir = got.slice().sort(function (a, b) { return IBSCAT.rank(a, b, pq); }).slice(0, 5)
              .map(function (c) { return { kind: 'dir', t: tc(c.address), s: (c.postalCode ? c.postalCode + ' · ' : '') + (c.province && c.province !== 'Madrid' ? c.province + ' · ' : '') + (c.type === 'portal' ? 'Dirección' : 'Calle'), id: c.id, type: c.type, lat: c.lat, lng: c.lng, rc: c.refCatastral, pn: c.portalNumber, ext: c.extension || '' }; });
            msg = ''; items = (townFirst ? loc.slice(0, 2).concat(dir) : dir.concat(loc)).slice(0, 7); show();
          };
          var add = function (k) { return function (d) { left--; if (d === null) fail++; else (d || []).forEach(function (c, i) { if (!got.some(function (g) { return g.id === c.id; })) { c._r = k * 100 + i; got.push(c); } });
            if (!left && !retried && IBSCAT.needAlt(got, pq)) { retried = true; left = 3; fire(pq.alt, 3); }
            draw(); }; };
          var fire = function (qq, k0) {
            var b = 'https://www.cartociudad.es/geocoder/api/geocoder/candidatesJsonp?q=' + encodeURIComponent(qq) + '&no_process=municipio,provincia,comunidad%20autonoma,poblacion,toponimo,expendeduria,punto_recarga_electrica,ngbe,carretera';
            jsonp(b + '&limit=6&provincia_filter=Madrid', add(k0));
            jsonp(b + '&limit=6&provincia_filter=Toledo', add(k0 + 1));
            jsonp(b + '&limit=6&provincia_filter=Guadalajara,Segovia,Avila,Cuenca', add(k0 + 2));
          };
          fire(pq.q, 0);
        }, 280);
      });
      inp.addEventListener('keydown', function (e) {
        if (!items.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; show(); }
        else if (e.key === 'Enter') { e.preventDefault(); pick(act < 0 ? 0 : act); }
        else if (e.key === 'Escape') { items = []; show(); }
      });
      inp.addEventListener('blur', function () { setTimeout(function () { items = []; msg = ''; show(); }, 150); });
      return { cancel: function () { seq++; clearTimeout(tmr); items = []; msg = ''; show(); } };
    }
    /* ---------- Catastro (Dirección General del Catastro, servicios web libres) ----------
       «Tu inmueble»: con calle y número, la referencia de la parcela (viene de CartoCiudad o se busca por coordenadas) da los
       inmuebles del portal con planta, puerta, uso y superficie construida; el cliente elige el suyo y los metros quedan fijados
       por el Catastro (solo puede cambiar piso/casa). Referencia catastral y elegir a mano (precio orientativo) solo como salida. */
    var CAT = 'https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/', cseq = 0, catUnits = [], afterRef = null;
    var catBox = $('#cat'), catSel = $('#cat-sel'), catRes = $('#cat-res'), catRefBox = $('#cat-ref'), tiManual = $('#ti-manual');
    var inp = $('#loc-q'), mainS = null;
    var tierOf = IBSPRICE.tierOf;
    var fm = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
    var TV = { CL: 'Calle', AV: 'Avenida', PZ: 'Plaza', PS: 'Paseo', CR: 'Carretera', CM: 'Camino', RD: 'Ronda', GV: 'Gran Vía', GT: 'Glorieta', TR: 'Travesía', UR: 'Urbanización', PJ: 'Pasaje', CJ: 'Callejón', CU: 'Cuesta', PQ: 'Parque', PG: 'Polígono', AL: 'Alameda', CO: 'Colonia', SD: 'Senda', VR: 'Vereda' };
    var cmp = function (a, b) { return String(a || '').localeCompare(String(b || ''), 'es', { numeric: true }); };
    var cUso = function (u) { return /residen/i.test(u) ? 'Vivienda' : /comerc/i.test(u) ? 'Local' : /oficin/i.test(u) ? 'Oficina' : /almac|estacion/i.test(u) ? 'Garaje o trastero' : /industr/i.test(u) ? 'Nave' : u ? u.charAt(0) + u.slice(1).toLowerCase() : 'Inmueble'; };
    var cPlanta = function (p) { if (!p) return ''; if (/^-?\d+$/.test(p)) { var n = +p; return n === 0 ? 'Bajo' : n < 0 ? 'Sótano' + (n < -1 ? ' ' + (-n) : '') : n + 'º'; } return { EN: 'Entreplanta', BJ: 'Bajo', SS: 'Semisótano', SM: 'Semisótano', AT: 'Ático', SA: 'Sobreático', PR: 'Principal' }[p] || p; };
    var cOrd = function (p) { if (/^-?\d+$/.test(p)) return +p; return { SS: -0.5, SM: -0.5, BJ: 0, EN: 0.5, PR: 0.7, AT: 90, SA: 91 }[p] || 50; };
    var SIDE = { DR: 'dcha.', IZ: 'izda.', CT: 'centro', CN: 'centro' };
    var cPuerta = function (pu) { return SIDE[pu] ? SIDE[pu].charAt(0).toUpperCase() + SIDE[pu].slice(1) : 'Puerta ' + pu; };
    function cLabel(u) { var a = [], pl = cPlanta(u.pt); if (u.bq) a.push('Bloque ' + u.bq); if (u.es) a.push('Esc. ' + u.es); if (pl) a.push(pl + (u.pu ? (SIDE[u.pu] ? ' ' + SIDE[u.pu] : ' · puerta ' + u.pu) : '')); else if (u.pu) a.push(cPuerta(u.pu)); return a.join(' · ') || 'Inmueble'; }
    function cAddr(u) { var d = u.dir || {}, tv = TV[d.tv] || d.tv || ''; return (tc((tv ? tv + ' ' : '') + (d.nv || '')) + (d.pnp && +d.pnp ? ' ' + (+d.pnp) + (d.plp ? ' ' + String(d.plp).toUpperCase() : '') : '')).trim(); }
    /* Si el navegador no puede leer el Catastro, se pide por nuestro servidor; si el Catastro está caído, queda su aviso en catDown */
    var catDown = null, lastTry = null, esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    function cDown(d) { var t = JSON.stringify(d || ''); if (!/problemas t[eé]cnicos/i.test(t)) return null; var m = /"des":"([^"]+)"/.exec(t); return { aviso: m ? m[1] : '' }; }
    function cget(path, cb) {
      var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
      fetch(CAT + path, ctl ? { signal: ctl.signal } : undefined).then(function (r) { return r.json(); })
        .then(function (d) { clearTimeout(t); catDown = cDown(d); cb(catDown ? null : d); }, function () { clearTimeout(t); cproxy(path, cb); });
    }
    function cproxy(path, cb) {
      fetch('/api/entorno?parte=catastro&p=' + encodeURIComponent(path)).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.data) { catDown = null; cb(j.data); return; }
        catDown = { aviso: (j && j.aviso) || '' }; cb(null);
      }).catch(function () { catDown = { aviso: '' }; cb(null); });
    }
    /* Aviso cuando el Catastro está caído: el fallo es suyo, no de la página; su propio aviso y «Reintentar» */
    function downHtml(extra, wa) {
      var av = catDown && catDown.aviso ? String(catDown.aviso).replace(/\s+/g, ' ').trim() : '';
      if (av) av = av.charAt(0).toUpperCase() + av.slice(1).replace(/[\s.]+$/, '');
      return '<b>El Catastro no está dando servicio en este momento.</b> Es un fallo del propio Catastro (Dirección General del Catastro, Ministerio de Hacienda), no de esta página ni de lo que has escrito. '
        + (av ? 'Su aviso: «' + esc(av) + '». ' : 'Suele deberse a un mantenimiento y se arregla en unas horas. ')
        + (extra || '') + '<span class="cat-acts"><button type="button" class="btn line cat-retry" data-cat-retry>Reintentar</button>'
        + '<a class="cat-wa" target="_blank" rel="noopener" href="' + wa + '">Escríbenos por WhatsApp</a></span>';
    }
    function cUnit(rc, dt, debi) {
      var lu = (dt && dt.locs && dt.locs.lous && dt.locs.lous.lourb) || {}, li = lu.loint || {};
      return { ref: rc.pc1 + rc.pc2 + rc.car + rc.cc1 + rc.cc2, bq: li.bq || '', es: li.es || '', pt: li.pt || '', pu: li.pu || '', uso: (debi && debi.luso) || '',
        sfc: parseFloat(String((debi && debi.sfc) || '0').replace(',', '.')) || 0, dir: lu.dir || {}, muni: (dt && dt.nm) || '' };
    }
    function cUnits(d) {
      var r = d && d.consulta_dnprcResult; if (!r || r.lerr) return null;
      if (r.bico && r.bico.bi) {
        var bi = r.bico.bi, dh = /con varios inmuebles|division horizontal\)/i.test((r.bico.finca && r.bico.finca.ltp) || '') && !/sin divisi/i.test((r.bico.finca && r.bico.finca.ltp) || '');
        /* Edificio sin división horizontal: un solo inmueble con varias plantas y puertas dentro (p. ej., edificio de un solo dueño) */
        var pp = {}, nV = 0, nL = 0, parts = []; [].concat(r.bico.lcons || []).forEach(function (c) { var li = c.dt && c.dt.lourb && c.dt.lourb.loint; if (li && !/comunes/i.test(c.lcd || '')) { pp[(li.pt || '') + '|' + (li.pu || '')] = 1; if (/vivienda/i.test(c.lcd || '')) nV++; else nL++; parts.push({ pt: li.pt || '', pu: li.pu || '', es: li.es || '', lcd: c.lcd || '', m: parseFloat(String((c.dfcons && c.dfcons.stl) || '0').replace(',', '.')) || 0 }); } });
        var kk = { v: 0, l: 0, g: 0, t: 0, o: 0 }; parts.forEach(function (c) { var n = c.lcd; if (/vivienda/i.test(n)) kk.v++; else if (/comercio|oficina|local/i.test(n)) kk.l++; else if (/aparcamiento|garaje|estacion/i.test(n)) kk.g++; else if (/almacen|trastero/i.test(n)) kk.t++; else kk.o++; });
        var da = [[kk.v, 'vivienda', 'viviendas'], [kk.l, 'local', 'locales'], [kk.g, 'garaje', 'garajes'], [kk.t, 'trastero', 'trasteros'], [kk.o, 'otro', 'otros']].filter(function (x) { return x[0]; }).map(function (x) { return x[0] + ' ' + (x[0] === 1 ? x[1] : x[2]); });
        var desc = da.length > 1 ? da.slice(0, -1).join(', ') + ' y ' + da[da.length - 1] : da.join('');
        return { u: [cUnit(bi.idbi.rc, bi.dt, bi.debi)], dh: dh, multi: !dh && Object.keys(pp).length > 1, desc: desc, parts: parts };
      }
      var l = r.lrcdnp && r.lrcdnp.rcdnp; if (!l) return null;
      return { u: [].concat(l).map(function (x) { return cUnit(x.rc, x.dt, x.debi); }), dh: true };
    }
    function catMsg(html, cls) { if (!catRes) return; catRes.className = 'cat-res' + (cls ? ' ' + cls : ''); catRes.innerHTML = html || ''; catRes.hidden = !html; }
    if (catRes) catRes.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-cat-retry]') && lastTry) { e.preventDefault(); lastTry(); } });
    /* Salidas visibles solo cuando hacen falta: referencia catastral y elegir a mano (precio orientativo) */
    function exits(on) { st.manual = on; if (catRefBox) catRefBox.hidden = !on; if (tiManual) tiManual.hidden = !on; }
    function dropCat() { cseq++; st.cat = null; st.whole = null; catUnits = []; catWholeData = null; catWant = null; catAll = null; if (catBox) { catBox.hidden = true; catSel.innerHTML = ''; } catMsg(''); exits(false); }
    function catEscape(why, ref) {
      st.cat = null; st.whole = null; catUnits = []; if (catBox) catBox.hidden = true;
      var dir = (inp && inp.value) || (st.loc && st.loc.label) || '';
      var txt = 'Hola, no encuentro mi inmueble en el Catastro para calcular el precio.' + (dir ? '\n· Dirección: ' + dir : '') + (ref ? '\n· Ref. catastral: ' + ref : '') + '\n· Planta y puerta: ';
      if (catDown) {
        catMsg(downHtml('Cuando vuelva, pulsa «Reintentar». Mientras tanto puedes elegir la superficie a mano aquí abajo: el precio es orientativo y lo confirmamos con el Catastro antes de la sesión. ',
          'https://wa.me/34634323162?text=' + encodeURIComponent(txt.replace('no encuentro mi inmueble en el Catastro', 'el Catastro está caído y quiero el precio de mi inmueble'))), 'esc');
        exits(true); render(); return;
      }
      catMsg((why ? why + ' ' : 'Sin problema. ') + 'Puedes buscarlo con la referencia catastral o elegir la superficie a mano aquí abajo; en ese caso el precio es orientativo y lo confirmamos con el Catastro antes de la sesión.'
        + '<a class="cat-wa" target="_blank" rel="noopener" href="https://wa.me/34634323162?text=' + encodeURIComponent(txt) + '">Escríbenos por WhatsApp</a>', 'esc');
      exits(true); render();
    }
    /* Edificio sin división horizontal: «Es un piso o un local» (lista del edificio) o «Es el edificio completo» (presupuesto a medida) */
    var catWholeData = null;
    function catWhole(u, desc, parts) {
      st.cat = null; st.whole = null; catUnits = []; if (catBox) catBox.hidden = true; exits(false);
      catWholeData = { ref: u.ref, sfc: u.sfc, desc: desc || 'varios pisos', parts: parts || [], muni: u.muni, dir: u.dir };
      catMsg('<b>En el Catastro este edificio figura como un único inmueble, sin pisos separados</b> (' + fm(u.sfc) + ' m², ' + (desc || 'varios pisos') + ').'
        + '<span class="cat-2"><button type="button" class="cat-opt" data-w="piso">Es un piso o un local</button><button type="button" class="cat-opt" data-w="todo">Es el edificio completo</button></span>', 'esc');
      render();
    }
    function catApply(u, casaLike) {
      st.cat = { ref: u.ref, sfc: u.sfc, uso: cUso(u.uso), lbl: cLabel(u) + (u.part ? ' (edificio sin pisos separados)' : ''), cadr: catWant && !u.part && !IBSCAT.same(u, catWant) ? cAddr(u) : '', res: /residen/i.test(u.uso), part: !!u.part, pk: u.part ? [u.es || '', u.pt || '', u.pu || '', String(u.lcd || '').toLowerCase().replace(/[^a-z]/g, '')].join('-') : '' };
      st.whole = null; exits(false); st.extra = 0; st.xOpen = false;
      st.size = tierOf(u.sfc);
      st.tipo = /residen/i.test(u.uso) ? (casaLike ? 'casa' : 'piso') : 'local';
      render();
    }
    /* Qué inmuebles de la parcela son los de la dirección buscada: ver IBSCAT al principio del archivo */
    var catWant = null, catAll = null, catQ = null;
    function catShow(r) {
      if (r.multi) return catWhole(r.u[0], r.desc, r.parts);
      var pr = IBSCAT.pick(r.u, catWant); catAll = pr.hidden ? r : null;
      var fq0 = catQ, how = catList(pr.l, pr.multi, r.dh);
      if (how === 'auto') return;
      var dirs = []; pr.l.forEach(function (u) { var a = cAddr(u); if (dirs.indexOf(a) < 0) dirs.push(a); });
      var nt = [IBSCAT.note(pr, dirs), pr.hidden && IBSCAT.onlyStore(pr.l) ? IBSCAT.STORE_NOTE : '', IBSCAT.dupFloors(catUnits) ? IBSCAT.DUP_NOTE : ''].filter(Boolean).join(' ');
      if (how === 'varios') nt = 'Hay varios inmuebles con ' + IBSCAT.qTxt(fq0) + ' en este portal (por ejemplo, en distintas escaleras): elige el tuyo en la lista. ' + nt;
      if (how === 'ninguno') nt = 'No encontramos ' + IBSCAT.qTxt(fq0) + ' en este portal del Catastro: elige tu piso en la lista. ' + nt;
      if (catUnits.length > 1) catMsg(nt.trim(), nt ? 'warn' : '');
    }
    function catList(all, multi, dh) {
      var keep = all.filter(function (u) { return !/almac|estacion|suelo/i.test(u.uso); });
      if (!keep.length) keep = all;
      var nRes = keep.filter(function (u) { return /residen/i.test(u.uso); }).length;
      keep.sort(function (a, b) { return (multi ? cmp(cAddr(a), cAddr(b)) : 0) || cmp(a.bq, b.bq) || cmp(a.es, b.es) || cOrd(a.pt) - cOrd(b.pt) || cmp(a.pu, b.pu); });
      catUnits = keep; catUnits.casaLike = !dh || nRes === 1;
      if (keep.length === 1 && !catAll) { catBox.hidden = true; catApply(keep[0], catUnits.casaLike); return; }
      var fq = catQ, mm = fq ? IBSCAT.matchUnits(keep, fq) : null; catQ = null;
      fillSel(keep, multi ? ' en esta parcela' : ' en este portal', multi);
      catBox.hidden = false; catMsg('');
      /* Si escribió planta y puerta («5 B») y en el portal hay una sola así, se elige sola; la lista sigue ahí para cambiarla */
      if (mm && mm.length === 1) { catSel.value = String(keep.indexOf(mm[0])); catApply(mm[0], catUnits.casaLike); return 'auto'; }
      if (mm && mm.length > 1) return 'varios';
      if (mm) return 'ninguno';
    }
    /* Lista agrupada por dirección (si hay varias), bloque, escalera y planta: en portales grandes se recorre mucho mejor */
    function fillSel(keep, where, multi) {
      var groups = [], last = null;
      keep.forEach(function (u, i) { var k = [multi ? cAddr(u) : '', u.bq, u.es, u.pt].join('|'); if (k !== last) { groups.push({ l: [multi ? cAddr(u) : '', u.bq ? 'Bloque ' + u.bq : '', u.es ? 'Esc. ' + u.es : '', cPlanta(u.pt) ? 'Planta ' + cPlanta(u.pt) : ''].filter(Boolean).join(' · ') || 'Inmuebles', o: [] }); last = k; } groups[groups.length - 1].o.push(i); });
      var more = '';
      if (catAll) { var ks = {}, oth = []; keep.forEach(function (u) { ks[IBSCAT.key(u)] = 1; }); catAll.u.forEach(function (u) { var a = cAddr(u); if (!ks[IBSCAT.key(u)] && oth.indexOf(a) < 0) oth.push(a); }); more = '<option value="all">Ver también los de ' + oth.slice(0, 3).join(', ') + (oth.length > 3 ? '…' : '') + ' (misma parcela del Catastro)</option>'; }
      catSel.innerHTML = '<option value="">Elige planta y puerta (' + keep.length + where + ')</option>' + groups.map(function (g) {
        return '<optgroup label="' + g.l + '">' + g.o.map(function (i) { var u = keep[i]; return '<option value="' + i + '">' + (u.pu ? cPuerta(u.pu) : cPlanta(u.pt) || 'Inmueble') + ' · ' + cUso(u.uso) + ' · ' + fm(u.sfc) + ' m²</option>'; }).join('') + '</optgroup>';
      }).join('') + more + '<option value="none">Mi inmueble no está en la lista</option>';
    }
    function catFind(it) {
      lastTry = function () { catFind(it); };
      var my = ++cseq; st.cat = null; st.whole = null; catUnits = []; catBox.hidden = true; exits(false);
      catWant = IBSCAT.want(it); catAll = null; catQ = it.pq || null;
      if (it.type && it.type !== 'portal') { catMsg('Añade el número del portal para buscarlo en el Catastro.', 'wait'); render(); return; }
      catMsg('Buscando el inmueble en el Catastro…', 'wait'); render();
      var fail = function () { if (my === cseq) catEscape('No hemos podido encontrarlo en el Catastro.'); };
      var byParcel = function (pc) {
        cget('COVCCallejero.svc/json/Consulta_DNPRC?RefCat=' + pc, function (d) { if (my !== cseq) return; var r = cUnits(d); if (!r || !r.u.length) return fail(); catShow(r); });
      };
      if (it.rc && /^[0-9A-Z]{14}$/i.test(it.rc)) return byParcel(it.rc);
      if (typeof it.lat !== 'number') return fail();
      cget('COVCCoordenadas.svc/json/Consulta_RCCOOR_Distancia?CoorX=' + it.lng + '&CoorY=' + it.lat + '&SRS=EPSG:4326', function (d) {
        if (my !== cseq) return;
        var c = d && d.Consulta_RCCOOR_DistanciaResult && d.Consulta_RCCOOR_DistanciaResult.coordenadas_distancias;
        c = c && c.coordd && [].concat(c.coordd)[0]; var l = c && c.lpcd ? [].concat(c.lpcd) : [];
        if (!l.length) return fail();
        var p = IBSCAT.pickParcel(l, catWant).pc; byParcel(p.pc1 + p.pc2);
      });
    }
    /* «Tu inmueble»: un solo buscador (calle y número) que da la dirección y, con el Catastro, los metros */
    if (inp) mainS = addrSearch(inp, $('#loc-sug'), {
      towns: true, none: 'No encontramos esa dirección. Prueba a escribirla de otra forma.',
      onWait: function (it) { $('#loc-res').textContent = 'Buscando ' + it.t + '…'; },
      onFail: function () { $('#loc-res').textContent = ''; catEscape('No hemos podido situar esa dirección.'); },
      onPick: function (it) {
        dropCat();
        var qi = $('#loc-q'); if (qi && document.activeElement === qi) qi.blur();   /* 21/12: suelta la casilla (cierra el teclado del móvil) para que se vea la barra y la lista de planta y puerta */
        if (it.kind === 'mun') { setLoc(it.m.c[0], it.m.c[1], it.m.n); catEscape('Para sacar los metros del Catastro necesitamos la calle y el número.'); return; }
        var p = toKm(it.lng, it.lat); setLoc(p[0], p[1], it.t);
        catFind(it);
      }
    });
    if (catRes) {
      catRes.addEventListener('click', function (e) {
        if (e.target.closest('.cat-go')) ($('#paso-2') || $('#pk-ctx')).scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (e.target.closest('.cat-xbtn')) { st.xOpen = !st.xOpen; render(); if (st.xOpen) { var xi = $('#cat-x'); if (xi) xi.focus(); } return; }
        var ct = e.target.closest('[data-ctipo]'); if (ct) { st.tipo = ct.dataset.ctipo; render(); return; }
        var w = e.target.closest('[data-w]');
        if (w && catWholeData) {
          if (w.dataset.w === 'piso') {
            var wd = catWholeData;
            if (!wd.parts.length) { catEscape('Este edificio es un único inmueble en el Catastro.', wd.ref); catWholeData = wd; return; }
            st.cat = null; st.whole = null; exits(false);
            var pu = wd.parts.map(function (c) { return { ref: wd.ref, bq: '', es: c.es, pt: c.pt, pu: c.pu, uso: /vivienda/i.test(c.lcd) ? 'Residencial' : /oficin/i.test(c.lcd) ? 'Oficinas' : /aparcamiento|almacen|garaje|trastero|estacion/i.test(c.lcd) ? 'Almacen-Estacionamiento' : /comercio|local/i.test(c.lcd) ? 'Comercial' : c.lcd, lcd: c.lcd, sfc: c.m, dir: wd.dir, muni: wd.muni, part: true }; });
            pu.sort(function (a, b) { return cmp(a.es, b.es) || cOrd(a.pt) - cOrd(b.pt) || cmp(a.pu, b.pu); });
            catUnits = pu; catUnits.casaLike = false; fillSel(pu, ' en este edificio'); catBox.hidden = false;
            catMsg('Elige tu planta y puerta en la lista. Como el edificio es un único inmueble en el Catastro, los metros de cada piso no incluyen zonas comunes.<button type="button" class="cat-opt cat-back" data-w="todo">No, es el edificio completo</button>', 'esc');
            render(); catSel.focus();
          }
          else { st.cat = null; exits(false); if (catBox) catBox.hidden = true; st.whole = catWholeData; st.size = tierOf(catWholeData.sfc); catMsg('<b>Edificio completo</b> · ' + fm(catWholeData.sfc) + ' m² según el Catastro · ' + catWholeData.desc + '. Elige el pack que te interese y te preparamos un presupuesto a medida.<button type="button" class="cat-go">Siguiente: elige tu pack <b>↓</b></button><button type="button" class="cat-opt cat-back" data-w="piso">No, es un piso o un local</button>', 'esc'); render(); }
          return;
        }
        if (e.target.closest('.cat-no')) { var r0 = st.cat && st.cat.ref, keepU = catUnits, hadList = keepU.length > 1; catEscape('', r0); if (hadList) { catUnits = keepU; catBox.hidden = false; catSel.value = ''; } }
      });
      catRes.addEventListener('input', function (e) {
        if (e.target.id !== 'cat-x' || !st.cat) return;
        var v = e.target.value.trim(), ok = /^\d{0,4}$/.test(v), er = $('#cat-xerr'); if (er) er.hidden = ok; if (!ok) return;
        st.extra = +v || 0; st.size = tierOf(m2Tot());
        keepCat = true; try { render(); } finally { keepCat = false; }
        var tt = $('#cat-tramo'); if (tt) tt.innerHTML = tramoTxt();
      });
      catSel.addEventListener('change', function () {
        if (catSel.value === 'none') { var keepU = catUnits; catEscape(''); catUnits = keepU; catBox.hidden = false; return; }
        if (catSel.value === 'all' && catAll) { var ra = catAll; catAll = null; st.cat = null; catList(ra.u, true, ra.dh); catMsg('Todos los inmuebles de la parcela, agrupados por dirección.', 'wait'); render(); catSel.focus(); return; }
        var u = catUnits[+catSel.value];
        if (catSel.value === '' || !u) { st.cat = null; catMsg(''); render(); return; }
        catApply(u, catUnits.casaLike);
      });
      var refBtn = $('#cat-ref-btn'), refF = $('#cat-ref-f'), refQ = $('#cat-ref-q');
      refBtn.addEventListener('click', function () { var o = refF.hidden; refF.hidden = !o; refBtn.setAttribute('aria-expanded', String(o)); if (o) refQ.focus(); });
      /* Desde la ficha: /packs?ref=… busca la referencia y baja a los precios cuando termina (&pack=… deja elegido ese pack) */
      var preRef = (location.search.match(/[?&]ref=([0-9A-Za-z]{20})\b/) || [])[1], prePack = (location.search.match(/[?&]pack=(esencial|visual|integral|elite)\b/) || [])[1];
      var whenShown = function (fn) { if (document.prerendering) document.addEventListener('prerenderingchange', fn, { once: true }); else fn(); };
      if (preRef) afterRef = function (ok) {
        if (ok && prePack && PACKS[prePack]) { st.pack = prePack; render(); }
        whenShown(function () { var t = ok ? $('#pk-ctx') : $('#tu-inmueble'); if (t) t.scrollIntoView({ block: 'start' }); });
      };
      var byRef = function (ref) {
        lastTry = function () { byRef(ref); };
        var my = ++cseq;
        dropCat(); cseq = my; catMsg('Buscando la referencia en el Catastro…', 'wait');
        cget('COVCCallejero.svc/json/Consulta_DNPRC?RefCat=' + ref, function (d) {
          if (my !== cseq) return; var r = cUnits(d);
          if (!r || !r.u.length) { catEscape('No encontramos esa referencia en el Catastro. Revísala en el recibo del IBI.', ref); if (afterRef) { afterRef(false); afterRef = null; } return; }
          var u = r.u[0];
          cget('COVCCoordenadas.svc/json/Consulta_CPMRC?SRS=EPSG:4326&RefCat=' + ref.slice(0, 14), function (c) {
            if (my !== cseq) return;
            var g = c && c.Consulta_CPMRCResult && c.Consulta_CPMRCResult.coordenadas; g = g && g.coord && [].concat(g.coord)[0]; g = g && g.geo;
            var lbl = cAddr(u) || 'Inmueble del Catastro';
            if (mainS) mainS.cancel(); if (inp) inp.value = lbl + (u.muni ? ', ' + tc(u.muni) : '');
            if (g && +g.xcen) { var p = toKm(+g.xcen, +g.ycen); setLoc(p[0], p[1], lbl); }
            if (r.multi) { catWhole(u, r.desc, r.parts); if (afterRef) { afterRef(false); afterRef = null; } return; }
            catApply(u, !r.dh);
            if (afterRef) { afterRef(true); afterRef = null; }
          });
        });
      };
      if (preRef) setTimeout(function () { byRef(preRef.toUpperCase()); }, 0);
      refF.addEventListener('submit', function (e) {
        e.preventDefault();
        var ref = refQ.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
        if (!/^[0-9A-Z]{20}$/.test(ref)) { catMsg('La referencia catastral tiene 20 letras y números. La encontrarás en el recibo del IBI.', 'warn'); return; }
        byRef(ref);
      });
    }
    render();
    var bases = $('#bases');
    if (bases) {
      $$('a[href="#bases"]').forEach(function (a) { a.addEventListener('click', function () { bases.open = true; }); });
      if (location.hash === '#bases') bases.open = true;
    }
  }

  /* ---------- Formulario de contacto ---------- */
  if (document.getElementById('cform')) {
    var fsend = $('#f-send');
    function fupd() {
      var who = ($('input[name="who"]:checked') || {}).value || '';
      var t = 'Hola, soy ' + ($('#f-name').value.trim() || '[tu nombre]') + ' (' + who + ').';
      if ($('#f-pack').value) t += '\nMe interesa: ' + $('#f-pack').value + '.';
      if ($('#f-msg').value.trim()) t += '\n' + $('#f-msg').value.trim();
      fsend.href = 'https://wa.me/34634323162?text=' + encodeURIComponent(t);
    }
    $('#cform').addEventListener('input', fupd); $('#cform').addEventListener('change', fupd);
    $('#cform').addEventListener('submit', function (e) { e.preventDefault(); });
    fupd();
  }

  /* ---------- Tour virtual 3D (Matterport) ----------
     El tour no se carga hasta que se toca el botón: la página no pesa más y, en el móvil, el dedo sigue desplazando la página
     en vez de girar la maqueta. title=0 y brand=0 esconden el nombre del espacio y el panel «Presentado por». */
  var T3D_DEMO = 'https://my.matterport.com/show/?m=Qmcpzduu5Ft&play=1&title=0&brand=0';
  function t3dFrame(src, title) {
    var f = document.createElement('iframe');
    f.src = src; f.title = title || 'Tour virtual 3D';
    f.setAttribute('allow', 'fullscreen; xr-spatial-tracking; web-share');
    f.setAttribute('allowfullscreen', '');
    return f;
  }
  $$('[data-tour3d]').forEach(function (box) {
    var go = $('.t3-go', box);
    if (!go) return;
    go.addEventListener('click', function () {
      if (box.classList.contains('on')) return;
      box.appendChild(t3dFrame(box.dataset.tour3d, box.dataset.title));
      box.classList.add('on');
    });
  });
  /* «Ver ejemplo» (Packs): abre el tour en una ventana encima de la página. Se escucha en captura para que el clic
     no seleccione también el pack de la tarjeta. */
  var tmod = null, tmodBack = null;
  function tmodClose() {
    if (!tmod || tmod.hidden) return;
    tmod.hidden = true; document.body.style.overflow = '';
    var f = $('iframe', tmod); if (f) f.remove();
    if (tmodBack) tmodBack.focus();
  }
  function tmodOpen(from) {
    if (!tmod) {
      tmod = document.createElement('div');
      tmod.className = 'tmod'; tmod.hidden = true;
      tmod.setAttribute('role', 'dialog'); tmod.setAttribute('aria-modal', 'true'); tmod.setAttribute('aria-label', 'Tour virtual 3D de ejemplo');
      tmod.innerHTML = '<div class="tmod-in"><div class="tmod-f"></div><p class="tmod-n">Piso real en Madrid. Con «Ocultar mobiliario», en la barra inferior, lo ves vacío.</p></div><button type="button" class="tmod-x" aria-label="Cerrar">×</button>';
      document.body.appendChild(tmod);
      $('.tmod-x', tmod).addEventListener('click', tmodClose);
      tmod.addEventListener('click', function (e) { if (e.target === tmod) tmodClose(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') tmodClose(); });
    }
    tmodBack = from || null;
    $('.tmod-f', tmod).appendChild(t3dFrame(T3D_DEMO, 'Tour virtual 3D de ejemplo'));
    tmod.hidden = false; document.body.style.overflow = 'hidden';
    $('.tmod-x', tmod).focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tour-ej]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); tmodOpen(b);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var b = e.target.closest && e.target.closest('[data-tour-ej]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); tmodOpen(b);
  }, true);

  /* ---------- Visor de fotos ---------- */
  if (document.getElementById('lb')) {
    var lb = $('#lb'), lbImg = $('#lbImg'), lbC = $('.lb-c', lb), group = [], gi = 0;
    function lbShow(i) { gi = (i + group.length) % group.length; lbImg.src = group[gi].src; lbImg.alt = group[gi].alt; lbC.textContent = (gi + 1) + ' / ' + group.length; }
    function lbClose() { lb.hidden = true; document.body.style.overflow = ''; }
    $$('[data-lb]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        group = $$('[data-lb="' + btn.dataset.lb + '"] img');
        lb.hidden = false; document.body.style.overflow = 'hidden';
        lbShow(group.indexOf(btn.querySelector('img')));
      });
    });
    $('.lb-x', lb).addEventListener('click', lbClose);
    $('.lb-p', lb).addEventListener('click', function () { lbShow(gi - 1); });
    $('.lb-n', lb).addEventListener('click', function () { lbShow(gi + 1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) lbClose(); });
    document.addEventListener('keydown', function (e) { if (lb.hidden) return; if (e.key === 'Escape') lbClose(); if (e.key === 'ArrowLeft') lbShow(gi - 1); if (e.key === 'ArrowRight') lbShow(gi + 1); });
    var lx = null;
    lb.addEventListener('pointerdown', function (e) { lx = e.clientX; });
    lb.addEventListener('pointerup', function (e) { if (lx === null) return; var dx = e.clientX - lx; lx = null; if (Math.abs(dx) > 40) lbShow(gi + (dx < 0 ? 1 : -1)); });
  }

  /* ---------- Arranque y anclas ---------- */
  revealScan(); sync();
  if (location.hash) {
    var tgt = document.getElementById(location.hash.slice(1));
    var toHash = function () {
      requestAnimationFrame(function () { tgt.scrollIntoView({ block: 'start' }); });
      if (document.readyState !== 'complete') window.addEventListener('load', function () { if (Math.abs(tgt.getBoundingClientRect().top) > 4) tgt.scrollIntoView({ block: 'start' }); }, { once: true });
    };
    /* Con precarga (speculationrules) la página se prepara oculta: el desplazamiento se hace al mostrarla */
    if (tgt) { if (document.prerendering) document.addEventListener('prerenderingchange', toHash, { once: true }); else toHash(); }
  }
})();
