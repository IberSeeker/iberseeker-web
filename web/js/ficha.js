/* Ficha del inmueble (prueba, 10/12/2026): datos públicos del Catastro a partir de la dirección o de la referencia catastral.
   Fuentes: CartoCiudad (IGN) para direcciones y servicios web libres de la Dirección General del Catastro (datos no protegidos:
   sin titular ni valor catastral). No se guarda nada; la referencia buscada se pone en la dirección de la página (?ref=) para poder compartirla. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  if (!document.getElementById('fx')) return;

  var CAT = 'https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/';
  var SEDE = 'https://www1.sedecatastro.gob.es/';
  var box = $('#fx'), msg = $('#fx-msg'), sel = $('#fx-sel'), selBox = $('#fx-cat');
  var units = [], cseq = 0, cur = null, preP = '';

  var norm = function (t) { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };
  var tc = function (t) { return t.toLowerCase().replace(/(^|[\s,(\/-])([a-záéíóúüñ])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Del|La|Las|Los|Y|E)(?= )/g, function (w) { return w.toLowerCase(); }); };
  var fm = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var num = function (v) { return parseFloat(String(v || '0').replace(',', '.')) || 0; };
  var cmp = function (a, b) { return String(a || '').localeCompare(String(b || ''), 'es', { numeric: true }); };
  var TV = { CL: 'Calle', AV: 'Avenida', PZ: 'Plaza', PS: 'Paseo', CR: 'Carretera', CM: 'Camino', RD: 'Ronda', GV: 'Gran Vía', GT: 'Glorieta', TR: 'Travesía', UR: 'Urbanización', PJ: 'Pasaje', CJ: 'Callejón', CU: 'Cuesta', PQ: 'Parque', PG: 'Polígono', AL: 'Alameda', CO: 'Colonia', SD: 'Senda', VR: 'Vereda' };
  var cUso = function (u) { return /residen/i.test(u) ? 'Vivienda' : /comerc/i.test(u) ? 'Local' : /oficin/i.test(u) ? 'Oficina' : /almac|estacion/i.test(u) ? 'Garaje o trastero' : /industr/i.test(u) ? 'Nave' : u ? u.charAt(0) + u.slice(1).toLowerCase() : 'Inmueble'; };
  var cPlanta = function (p) { if (!p) return ''; if (/^-?\d+$/.test(p)) { var n = +p; return n === 0 ? 'Bajo' : n < 0 ? 'Sótano' + (n < -1 ? ' ' + (-n) : '') : n + 'º'; } return { EN: 'Entreplanta', BJ: 'Bajo', SS: 'Semisótano', SM: 'Semisótano', AT: 'Ático', SA: 'Sobreático', PR: 'Principal' }[p] || p; };
  var cOrd = function (p) { if (/^-?\d+$/.test(p)) return +p; return { SS: -0.5, SM: -0.5, BJ: 0, EN: 0.5, PR: 0.7, AT: 90, SA: 91 }[p] || 50; };
  var SIDE = { DR: 'dcha.', IZ: 'izda.', CT: 'centro', CN: 'centro' };
  var cPuerta = function (pu) { return SIDE[pu] ? SIDE[pu].charAt(0).toUpperCase() + SIDE[pu].slice(1) : 'Puerta ' + pu; };
  var cWhere = function (pt, pu) { var pl = cPlanta(pt); return pl ? pl + (pu ? (SIDE[pu] ? ' ' + SIDE[pu] : ' · puerta ' + pu) : '') : (pu ? cPuerta(pu) : ''); };
  function cLabel(u) { if (u.multi) return 'Edificio completo, sin división horizontal'; var a = []; if (u.bq) a.push('Bloque ' + u.bq); if (u.es) a.push('Esc. ' + u.es); var w = cWhere(u.pt, u.pu); if (w) a.push(w); return a.join(' · '); }
  /* Resumen de un edificio sin división horizontal: viviendas, locales, garajes, trasteros y otros */
  function descCount(names) {
    var k = { v: 0, l: 0, g: 0, t: 0, o: 0 };
    names.forEach(function (n) { if (/comunes/i.test(n)) return; if (/vivienda/i.test(n)) k.v++; else if (/comercio|oficina|local/i.test(n)) k.l++; else if (/aparcamiento|garaje|estacion/i.test(n)) k.g++; else if (/almacen|trastero/i.test(n)) k.t++; else k.o++; });
    var a = [[k.v, 'vivienda', 'viviendas'], [k.l, 'local', 'locales'], [k.g, 'garaje', 'garajes'], [k.t, 'trastero', 'trasteros'], [k.o, 'otro', 'otros']].filter(function (x) { return x[0]; }).map(function (x) { return x[0] + ' ' + (x[0] === 1 ? x[1] : x[2]); });
    return a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a.join('');
  }
  function wholeDesc(parts) { return descCount(parts.map(function (c) { return c.n; })); }
  var consName = function (n) { return /elementos comunes/i.test(n) ? 'Zonas comunes' : /comercio/i.test(n) ? 'Local' : /aparcamiento/i.test(n) ? 'Garaje' : /almacen/i.test(n) ? 'Trastero o almacén' : n.charAt(0) + n.slice(1).toLowerCase(); };
  function cAddr(u) { var d = u.dir || {}, tv = TV[d.tv] || d.tv || ''; return (tc((tv ? tv + ' ' : '') + (d.nv || '')) + (d.pnp && +d.pnp ? ' ' + (+d.pnp) + (d.plp ? ' ' + String(d.plp).toUpperCase() : '') : '')).trim(); }

  function jsonpGet(url, cb) {
    var name = '__fx' + Math.random().toString(36).slice(2), s = document.createElement('script'), done = false;
    function end(d) { if (done) return; done = true; window[name] = function () {}; s.remove(); cb(d); }
    window[name] = end; s.onerror = function () { end(null); }; setTimeout(function () { end(null); }, 7000);
    s.src = url + (url.indexOf('?') < 0 ? '?' : '&') + 'callback=' + name; document.head.appendChild(s);
  }
  /* Si el navegador no puede leer el Catastro, se pide por nuestro servidor; si el Catastro está caído, queda su aviso en catDown */
  var catDown = null, lastTry = null;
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
      sfc: num(debi && debi.sfc), cpt: num(debi && debi.cpt), ant: (debi && debi.ant) || '', dir: lu.dir || {}, cp: lu.dp || '',
      muni: (dt && dt.nm) || '', del: (dt && dt.loine && dt.loine.cp) || '', mun: (dt && dt.cmc) || '' };
  }
  function cParse(d) {
    var r = d && d.consulta_dnprcResult; if (!r || r.lerr) return null;
    if (r.bico && r.bico.bi) {
      var bi = r.bico.bi, u = cUnit(bi.idbi.rc, bi.dt, bi.debi), f = r.bico.finca || {};
      u.cons = [].concat(r.bico.lcons || []).map(function (c) { var li = (c.dt && c.dt.lourb && c.dt.lourb.loint) || {}; return { n: c.lcd || '', m: num(c.dfcons && c.dfcons.stl), es: li.es || '', pt: li.pt || '', pu: li.pu || '' }; }).filter(function (c) { return c.m; });
      u.parcela = num(f.dff && f.dff.ss); u.ltp = f.ltp || ''; u.ldt = bi.ldt || '';
      u.dh = /con varios inmuebles|division horizontal\)/i.test(u.ltp) && !/sin divisi/i.test(u.ltp);
      var pp = {}; u.cons.forEach(function (c) { if ((c.pt || c.pu) && !/comunes/i.test(c.n)) pp[c.pt + '|' + c.pu] = 1; });
      u.multi = !u.dh && Object.keys(pp).length > 1;   /* edificio de un solo inmueble con varios pisos dentro */
      return { u: [u], one: true };
    }
    var l = r.lrcdnp && r.lrcdnp.rcdnp; if (!l) return null;
    return { u: [].concat(l).map(function (x) { return cUnit(x.rc, x.dt, x.debi); }), one: false };
  }
  function say(t, cls) { msg.className = 'cat-res' + (cls ? ' ' + cls : ' wait'); msg.innerHTML = t || ''; msg.hidden = !t; }
  msg.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-cat-retry]') && lastTry) { e.preventDefault(); lastTry(); } });

  /* Buscador de direcciones (portales) */
  var inp = $('#fx-q'), sug = $('#fx-sug'), items = [], act = -1, sseq = 0, tmr = 0, smsg = '', lastPQ = null, fxQ = null;
  function show() {
    sug.innerHTML = items.map(function (it, i) { return '<li role="option" id="fx-sug-' + i + '" aria-selected="' + (i === act) + '">' + esc(it.t) + '<small>' + esc(it.s) + '</small></li>'; }).join('') + (smsg ? '<li class="msg" aria-disabled="true">' + smsg + '</li>' : '');
    sug.hidden = !items.length && !smsg; inp.setAttribute('aria-expanded', String(!sug.hidden));
    $$('li[role="option"]', sug).forEach(function (li, i) { li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(i); }); });
  }
  function pick(i) {
    var it = items[i]; if (!it) return; items = []; smsg = ''; show(); inp.value = it.t;
    if (it.type !== 'portal') { say('Añade el número del portal para buscarlo en el Catastro.'); return; }
    fxQ = lastPQ && (lastPQ.pt || lastPQ.pu) && (!it.pn || +it.pn === lastPQ.n) ? lastPQ : null;
    findParcel(it);
  }
  inp.addEventListener('input', function () {
    var q = inp.value.trim(), my = ++sseq; act = -1; items = []; smsg = q.length >= 4 ? 'Buscando direcciones…' : ''; show();
    clearTimeout(tmr); if (q.length < 4) return;
    tmr = setTimeout(function () {
      /* Solo calle + número (+ letra) al buscador oficial; planta, puerta y escalera se guardan para ir directo al inmueble */
      var pq = window.IBSCAT ? IBSCAT.parseQ(q) : { q: q, tail: norm(q), n: 0 }; lastPQ = pq;
      var got = [], left = 3, nq = norm(pq.n ? pq.tail : '');   /* el municipio cuenta solo si va detrás del número («Ronda de Segovia» no es Segovia) */
      var named = function (c) { return window.IBSCAT ? IBSCAT.town(c, pq) : c.muni && nq && nq.indexOf(norm(c.muni)) >= 0 ? 1 : 0; };
      var retried = false;
      var add = function (k) { return function (d) {
        left--; (d || []).forEach(function (c, i) { if (!got.some(function (g) { return g.id === c.id; })) { c._r = k * 100 + i; got.push(c); } });
        /* Ningún portal con ese número: se repite sin el tipo de vía («C/ Albufera» es Avenida) */
        if (!left && !retried && window.IBSCAT && IBSCAT.needAlt(got, pq)) { retried = true; left = 3; fire(pq.alt, 3); }
        if (my !== sseq) return;
        if (!got.length) { smsg = left ? 'Buscando direcciones…' : 'No encontramos esa dirección. Prueba solo con la calle y el número, o con la referencia catastral del recibo del IBI.'; show(); return; }
        items = got.slice().sort(function (a, b) { return window.IBSCAT ? IBSCAT.rank(a, b, pq) : named(b) - named(a) || (b.muni === 'Madrid') - (a.muni === 'Madrid') || a._r - b._r; }).slice(0, 6)
          .map(function (c) { return { t: tc(c.address), s: (c.postalCode ? c.postalCode + ' · ' : '') + (c.province && c.province !== 'Madrid' ? c.province + ' · ' : '') + (c.type === 'portal' ? 'Dirección' : 'Calle'), type: c.type, lat: c.lat, lng: c.lng, rc: c.refCatastral, pn: c.portalNumber, ext: c.extension || '' }; });
        smsg = ''; show();
      }; };
      var fire = function (qq, k0) {
        var b = 'https://www.cartociudad.es/geocoder/api/geocoder/candidatesJsonp?q=' + encodeURIComponent(qq) + '&no_process=municipio,provincia,comunidad%20autonoma,poblacion,toponimo,expendeduria,punto_recarga_electrica,ngbe,carretera';
        jsonpGet(b + '&limit=6&provincia_filter=Madrid', add(k0));
        jsonpGet(b + '&limit=6&provincia_filter=Toledo', add(k0 + 1));
        jsonpGet(b + '&limit=6&provincia_filter=Guadalajara,Segovia,Avila,Cuenca', add(k0 + 2));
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
  inp.addEventListener('blur', function () { setTimeout(function () { items = []; smsg = ''; show(); }, 150); });

  /* Catastro: portal → inmuebles → ficha */
  function findParcel(it) {
    lastTry = function () { findParcel(it); };
    var my = ++cseq; box.hidden = true; selBox.hidden = true; say('Buscando el portal en el Catastro…'); fxWant = window.IBSCAT ? IBSCAT.want(it) : null; fxAll = null;
    var fail = function () { if (my === cseq) escape('No hemos podido encontrarlo en el Catastro. Prueba con la referencia catastral.'); };
    var byParcel = function (pc) { cget('COVCCallejero.svc/json/Consulta_DNPRC?RefCat=' + pc, function (d) { if (my !== cseq) return; var r = cParse(d); if (!r || !r.u.length) return fail(); listUnits(r); }); };
    if (it.rc && /^[0-9A-Z]{14}$/i.test(it.rc)) return byParcel(it.rc);
    if (typeof it.lat !== 'number') return fail();
    cget('COVCCoordenadas.svc/json/Consulta_RCCOOR_Distancia?CoorX=' + it.lng + '&CoorY=' + it.lat + '&SRS=EPSG:4326', function (d) {
      if (my !== cseq) return;
      var c = d && d.Consulta_RCCOOR_DistanciaResult && d.Consulta_RCCOOR_DistanciaResult.coordenadas_distancias;
      c = c && c.coordd && [].concat(c.coordd)[0]; var l = c && c.lpcd ? [].concat(c.lpcd) : [];
      if (!l.length) return fail();
      var p = (window.IBSCAT ? IBSCAT.pickParcel(l, fxWant) : l[0]).pc; byParcel(p.pc1 + p.pc2);
    });
  }
  /* Qué inmuebles de la parcela son los de la dirección buscada: lógica común con Packs (IBSCAT, en site.js) */
  var fxWant = null, fxAll = null;
  function listUnits(r) {
    if (r.one) { selBox.hidden = true; var u0 = r.u[0], pp = preP && u0.multi ? (u0.cons || []).filter(function (c) { return pKey(c) === preP; })[0] : null; preP = ''; return render(u0, pp || null); }
    var pr = window.IBSCAT ? IBSCAT.pick(r.u, fxWant) : { l: r.u, multi: false, other: false, hidden: 0 };
    fxAll = pr.hidden ? r : null;
    if (pr.l.length === 1 && !fxAll) { selBox.hidden = true; return byRef(pr.l[0].ref); }
    var fq = fxQ, mm = fq && window.IBSCAT ? IBSCAT.matchUnits(pr.l, fq) : null; fxQ = null;
    if (mm && mm.length === 1) { fillUnits(pr.l, pr.multi); var ix = units.indexOf(mm[0]); if (ix >= 0) sel.value = String(ix); return byRef(mm[0].ref); }
    if (mm && mm.length > 1) { fillUnits(mm, pr.multi, { subset: pr.l }); say('Hay ' + mm.length + ' inmuebles con ' + esc(fqTxt(fq)) + ' en este portal (por ejemplo, en distintas escaleras): elige el tuyo.', 'warn'); return; }
    fillUnits(pr.l, pr.multi);
    if (mm) { say('No encontramos ' + esc(fqTxt(fq)) + ' en este portal del Catastro: elige tu piso en la lista.', 'warn'); return; }
    if (preB) { preB = false; var bl = preBP ? unitsAll.filter(function (u) { return cAddr(u) === preBP; }) : []; renderBuilding(bl.length ? bl : unitsAll); }
    var dirs = []; unitsAll.forEach(function (u) { var a = cAddr(u); if (dirs.indexOf(a) < 0) dirs.push(a); });
    var nt = window.IBSCAT ? [IBSCAT.note(pr, dirs.map(esc)), pr.hidden && IBSCAT.onlyStore(pr.l) ? IBSCAT.STORE_NOTE : '', IBSCAT.dupFloors(unitsAll) ? IBSCAT.DUP_NOTE : ''].filter(Boolean).join(' ') : '';
    if (nt) say(nt, 'warn');
  }
  /* Lista agrupada por dirección (si hay varias), bloque, escalera y planta */
  /* Garajes y trasteros, plegados al final («Ver garajes y trasteros (N)»): en los portales grandes tapaban las viviendas */
  var fxList = null, unitsAll = [];
  function fqTxt(q) { var pl = q.pt === '0' ? 'bajo' : q.pt === 'AT' ? 'ático' : q.pt === 'EN' ? 'entreplanta' : q.pt === 'PR' ? 'principal' : /^-?\d+$/.test(q.pt) ? q.pt + 'º' : '';
    var pu = { IZ: 'izda.', DR: 'dcha.', CN: 'centro' }[q.pu] || q.pu; return [q.es ? 'esc. ' + q.es : '', [pl, pu].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'esa planta y puerta'; }
  function fillUnits(list, multi, opt) {
    opt = opt || {}; fxList = { list: list, multi: multi, opt: opt };
    var srt = function (a, b) { return (multi ? cmp(cAddr(a), cAddr(b)) : 0) || cmp(a.bq, b.bq) || cmp(a.es, b.es) || cOrd(a.pt) - cOrd(b.pt) || cmp(a.pu, b.pu); };
    var isSt = window.IBSCAT ? IBSCAT.isStore : function () { return false; };
    var main = list.filter(function (u) { return !isSt(u); }).sort(srt), store = list.filter(isSt).sort(srt);
    var showSt = opt.store || !main.length || store.length <= 3;
    units = showSt ? main.concat(store) : main; unitsAll = main.concat(store);
    var groups = [], last = null;
    units.forEach(function (u, i) { var k = [multi ? cAddr(u) : '', u.bq, u.es, u.pt].join('|'); if (k !== last) { groups.push({ l: [multi ? cAddr(u) : '', u.bq ? 'Bloque ' + u.bq : '', u.es ? 'Esc. ' + u.es : '', cPlanta(u.pt) ? 'Planta ' + cPlanta(u.pt) : ''].filter(Boolean).join(' · ') || 'Inmuebles', o: [] }); last = k; } groups[groups.length - 1].o.push(i); });
    var more = '';
    if (fxAll) { var ks = {}, oth = []; units.forEach(function (u) { ks[IBSCAT.key(u)] = 1; }); fxAll.u.forEach(function (u) { var a = cAddr(u); if (!ks[IBSCAT.key(u)] && oth.indexOf(a) < 0) oth.push(a); }); more = '<option value="all">' + esc('Ver también los de ' + oth.slice(0, 3).join(', ') + (oth.length > 3 ? '…' : '') + ' (misma parcela del Catastro)') + '</option>'; }
    if (!showSt) more += '<option value="store">Ver garajes y trasteros (' + store.length + ')</option>';
    if (opt.subset) more += '<option value="allp">Ver todos los inmuebles de este portal (' + opt.subset.length + ')</option>';
    sel.innerHTML = '<option value="">Elige planta y puerta (' + units.length + (opt.subset ? ' con esa planta y puerta' : multi ? ' en esta parcela' : ' en este portal') + ')</option>' + groups.map(function (g) {
      return '<optgroup label="' + esc(g.l) + '">' + g.o.map(function (i) { var u = units[i]; return '<option value="' + i + '">' + esc((u.pu ? cPuerta(u.pu) : cPlanta(u.pt) || 'Inmueble') + ' · ' + cUso(u.uso) + ' · ' + fm(u.sfc) + ' m²') + '</option>'; }).join('') + '</optgroup>';
    }).join('') + more + '<option value="none">Mi inmueble no está en la lista</option>';
    selBox.hidden = false; say('');
    sel.focus();
  }
  sel.addEventListener('change', function () { if (sel.value === 'none') { box.hidden = true; return escape(''); }
    if (sel.value === 'store' && fxList) { var fl = fxList; fillUnits(fl.list, fl.multi, { store: true, subset: fl.opt.subset }); return; }
    if (sel.value === 'allp' && fxList && fxList.opt.subset) { box.hidden = true; say(''); fillUnits(fxList.opt.subset, fxList.multi); return; }
    if (sel.value === 'all' && fxAll) { var ra = fxAll; fxAll = null; box.hidden = true; fillUnits(ra.u, true); say('Todos los inmuebles de la parcela, agrupados por dirección.'); return; } var u = units[+sel.value]; if (sel.value === '' || !u) return; byRef(u.ref); });
  /* Salida cuando el Catastro no da un resultado útil: escribirnos con lo que tenga */
  function waLink(txt) { return 'https://wa.me/34634323162?text=' + encodeURIComponent(txt); }
  function escape(why, ref) {
    var dir = inp.value.trim();
    var txt = 'Hola, no encuentro mi inmueble en el Catastro.' + (dir ? '\n· Dirección: ' + dir : '') + (ref ? '\n· Ref. catastral: ' + ref : '') + '\n· Planta y puerta: ';
    if (catDown) { say(downHtml('Cuando vuelva, pulsa «Reintentar» y tendrás la ficha al momento; si tienes prisa, escríbenos y te la preparamos nosotros. ', waLink(txt.replace('no encuentro mi inmueble en el Catastro', 'el Catastro está caído y quiero la ficha de mi inmueble'))), 'esc'); return; }
    say((why ? why + ' ' : '') + '¿No aparece tu inmueble? Escríbenos y lo buscamos contigo. <a class="cat-wa" target="_blank" rel="noopener" href="' + waLink(txt) + '">Escríbenos por WhatsApp</a>', 'esc');
  }
  function byRef(ref) {
    lastTry = function () { byRef(ref); };
    var my = ++cseq; say('Preparando la ficha…');
    cget('COVCCallejero.svc/json/Consulta_DNPRC?RefCat=' + ref, function (d) {
      if (my !== cseq) return; var r = cParse(d);
      if (!r || !r.u.length) { escape('No encontramos esa referencia en el Catastro. Revísala en el recibo del IBI.', ref); return; }
      if (!r.one) { listUnits(r); return; }
      selBox.hidden = selBox.hidden || !units.some(function (u) { return u.ref === r.u[0].ref; });
      var u0 = r.u[0], pp = preP && u0.multi ? (u0.cons || []).filter(function (c) { return pKey(c) === preP; })[0] : null; preP = '';
      render(u0, pp || null);
    });
  }
  $('#fx-ref-f').addEventListener('submit', function (e) {
    e.preventDefault();
    var ref = $('#fx-ref').value.toUpperCase().replace(/[^0-9A-Z]/g, ''); fxWant = null; fxAll = null;
    if (/^[0-9A-Z]{14}$/.test(ref)) { lastTry = function () { $('#fx-ref').value = ref; $('#fx-ref-f').dispatchEvent(new Event('submit', { cancelable: true })); }; units = []; selBox.hidden = true; box.hidden = true; var my = ++cseq; say('Buscando la parcela…'); cget('COVCCallejero.svc/json/Consulta_DNPRC?RefCat=' + ref, function (d) { if (my !== cseq) return; var r = cParse(d); if (!r) { escape('No encontramos esa referencia en el Catastro.', ref); return; } listUnits(r); }); return; }
    if (!/^[0-9A-Z]{20}$/.test(ref)) { say('La referencia catastral tiene 20 letras y números. La encontrarás en el recibo del IBI.', 'warn'); return; }
    units = []; selBox.hidden = true; byRef(ref);
  });

  /* «¿No sabes el piso? Mira el edificio y su barrio» (13/12): para quien busca casa y no sabe el piso.
     Con la lista del portal (sin elegir piso) se resume el edificio y se carga el mismo entorno que en la ficha. */
  var preB = /[?&]ver=edificio\b/.test(location.search), preBP = '';
  try { preBP = decodeURIComponent((location.search.match(/[?&]portal=([^&#]*)/) || [])[1] || '').replace(/\+/g, ' '); } catch (e) { preBP = ''; }
  function bStats(list) {
    var res = list.filter(function (u) { return /residen/i.test(u.uso); }), st = list.filter(function (u) { return /almac|estacion/i.test(u.uso); });
    var ants = {}; list.forEach(function (u) { if (u.ant) ants[u.ant] = (ants[u.ant] || 0) + 1; });
    var ant = Object.keys(ants).sort(function (a, b) { return ants[b] - ants[a]; })[0] || '';
    var m = res.map(function (u) { return u.sfc; }).filter(Boolean).sort(function (a, b) { return a - b; });
    var top = 0, sot = 0; list.forEach(function (u) { var n = parseInt(u.pt, 10); if (!isNaN(n)) { if (n > top) top = n; if (n < 0 && -n > sot) sot = -n; } });
    /* Viviendas por planta (lo más habitual, sin contar la baja) */
    var pp = {}, fr = {}; res.forEach(function (u) { var n = parseInt(u.pt, 10); if (!isNaN(n) && n >= 1) { var k = cAddr(u) + '|' + u.bq + '|' + u.es + '|' + n; pp[k] = (pp[k] || 0) + 1; } });
    Object.keys(pp).forEach(function (k) { fr[pp[k]] = (fr[pp[k]] || 0) + 1; });
    var ks = Object.keys(fr), pf = ks.slice().sort(function (a, b) { return fr[b] - fr[a] || b - a; })[0];
    var esc = {}; Object.keys(pp).forEach(function (k) { esc[k.split('|').slice(0, 3).join('|')] = 1; });
    var nums = ks.map(Number);
    return { res: res.length, loc: list.length - res.length - st.length, st: st.length, ant: ant, mMin: m[0] || 0, mMax: m[m.length - 1] || 0, top: top, sot: sot,
      pf: +pf || 0, pfAll: ks.length === 1, nEsc: Object.keys(esc).length, pMin: nums.length ? Math.min.apply(null, nums) : 0, pMax: nums.length ? Math.max.apply(null, nums) : 0 };
  }
  function renderBuilding(list) {
    if (!list || !list.length) return;
    var u0 = list[0], pc = u0.ref.slice(0, 14), s = bStats(list), addrs = [];
    list.forEach(function (u) { var a = cAddr(u); if (a && addrs.indexOf(a) < 0) addrs.push(a); });
    /* Varios portales de la misma calle: «Calle X 37 y 39» */
    var stOf = function (a) { return a.replace(/\s+\d+(\s+[A-Z])?$/, ''); }, same = addrs.every(function (a) { return stOf(a) === stOf(addrs[0]); });
    var nums = addrs.map(function (a) { return a.slice(stOf(a).length).trim(); });
    var addr = addrs.length < 2 ? (addrs[0] || '') : same && addrs.length <= 4 ? stOf(addrs[0]) + ' ' + nums.slice(0, -1).join(', ') + ' y ' + nums[nums.length - 1] : addrs.length > 2 ? addrs[0] + ' y otras' : addrs.join(' y ');
    var cpm = [u0.cp, tc(u0.muni || '')].filter(Boolean).join(' ');
    cur = { ref: pc, del: u0.del, mun: u0.mun, ant: s.ant, parcela: 0, bldg: true, addr: addr, portal: addrs.length === 1 ? addrs[0] : '' }; curPart = null;
    sel.value = '';
    var otros = [s.loc ? s.loc + (s.loc === 1 ? ' local u oficina' : ' locales u oficinas') : '', s.st ? s.st + (s.st === 1 ? ' garaje o trastero' : ' garajes o trasteros') : ''].filter(Boolean).join(' · ');
    var cards = [
      ['Año de construcción', esc(s.ant) || '—', 'Según el Catastro'],
      ['Tamaño de las viviendas', s.res ? (s.mMin === s.mMax ? fm(s.mMin) + ' m²' : 'De ' + fm(s.mMin) + ' a ' + fm(s.mMax) + ' m²') : '—', 'Construidos, según el Catastro'],
      ['Plantas', s.top ? 'Bajo + ' + s.top : 'Planta baja', s.sot ? s.sot + (s.sot === 1 ? ' sótano' : ' sótanos') : ''],
      /* Con varias escaleras, «por planta» engaña (Francos Rodríguez 47: 4 escaleras, de 1 a 4 por rellano) */
      s.nEsc > 1 ? ['Escaleras', String(s.nEsc), (s.pMin === s.pMax ? s.pMin : 'De ' + s.pMin + ' a ' + s.pMax) + ' viviendas por rellano']
        : ['Viviendas por planta', s.pf ? String(s.pf) : '—', s.pf ? (s.pfAll ? 'En todas las plantas' : 'Lo más habitual en el portal') : ''],
      ['Referencia de la parcela', '<span class="fx-ref">' + pc + '</span> <button type="button" class="fx-copy" data-copy="' + pc + '">Copiar</button>', 'Común a todo el edificio', 'fx-rc']
    ];
    box.innerHTML = '<header class="fx-top">'
      + '<div class="fx-h"><span class="eyebrow">El edificio y su barrio · datos públicos</span>'
      + '<h2>' + esc(addr || 'Edificio') + '</h2><p>' + esc(['Todo el portal', cpm].filter(Boolean).join(' · ')) + '</p>'
      + (fxWant && window.IBSCAT && !list.some(function (u) { return IBSCAT.same(u, fxWant); }) ? '<p class="fx-alt">Buscaste <b>' + esc(fxWant.t) + '</b>: en el Catastro, este edificio figura con la dirección de arriba.</p>' : '')
      + '<img class="fx-logo" src="img/logo_header.png" alt="" width="440" height="322"></div>'
      + '<figure class="fx-map" hidden><div class="fx-map-i"></div><div class="fx-map-tg" role="group" aria-label="Vista del mapa"><button type="button" data-mv="orto" aria-pressed="true">Foto aérea</button><button type="button" data-mv="plano" aria-pressed="false">Plano del Catastro</button></div><figcaption>Parcela marcada en azul · Ortofoto PNOA © IGN · Cartografía © Catastro</figcaption></figure>'
      + '</header>'
      + '<h3 class="fx-sec">El edificio</h3>'
      + '<div class="fx-key"><div class="fx-m2"><span>Viviendas</span><b>' + fm(s.res) + '</b>' + (otros ? '<small>' + esc(otros) + '</small>' : '') + '</div>'
      + '<dl class="fx-grid">' + cards.map(function (r) { return '<div' + (r[3] ? ' class="' + r[3] + '"' : '') + '><dt>' + r[0] + '</dt><dd>' + r[1] + (r[2] ? '<small>' + esc(r[2]) + '</small>' : '') + '</dd></div>'; }).join('') + '</dl></div>'
      + '<p class="fx-more">¿Sabes el piso? <button type="button" class="fx-lk" data-fx="pick">Elígelo arriba</button> y verás sus metros exactos y su ficha completa.</p>'
      + iteSec(cur) + '<section class="fx-ent" id="fx-ent" aria-live="polite"><h3 class="fx-sec">El entorno</h3><p class="fx-ent-load">Buscando lo que hay cerca…</p></section>'
      + '<div class="fx-act"><button type="button" class="btn line" data-fx="share">Compartir</button></div>'
      + '<div class="fx-offer fx-offer-b"><div class="fx-offer-t"><small>¿Vendes un piso en este edificio?</small><b>Que lo recorran antes de visitarlo</b><span>Fotos HDR, vídeo, tour virtual 3D y plano con medidas. Elige tu piso y te damos el precio cerrado.</span></div><button type="button" class="btn gold" data-fx="pick">Elegir mi piso</button></div>'
      + '<details class="fx-src" id="fx-src" hidden><summary>Fuentes de los datos</summary><p></p></details>'
      + '<p class="fx-print">Datos públicos de la Dirección General del Catastro, sin validez legal · Generado en iberseeker.com/ficha</p>';
    box.hidden = false; say('');
    loadMap(cur); loadIte(cur, u0.dir);
  }
  $('#fx-bldg-go').addEventListener('click', function () { renderBuilding(fxList && !fxList.opt.subset ? unitsAll : fxList && fxList.opt.subset ? fxList.opt.subset : units); var h = $('.fx-top', box); if (h && h.getBoundingClientRect().top > innerHeight * .6) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  /* Ficha */
  var curPart = null, curMap = null, mapSeq = 0, coordCache = {};
  /* Clave legible de un piso dentro de un edificio sin división horizontal (va en el enlace: &p=…). Misma fórmula en Packs (site.js). */
  var pKey = function (c) { return [c.es || '', c.pt || '', c.pu || '', String(c.n || '').toLowerCase().replace(/[^a-z]/g, '')].join('-'); };
  var isCommon = function (c) { return /comunes/i.test(c.n); };
  var refUrl = function (u, p) { return '/ficha?ref=' + u.ref + (p ? '&p=' + encodeURIComponent(pKey(p)) : ''); };
  function sortParts(l) { return l.slice().sort(function (a, b) { return cmp(a.es, b.es) || cOrd(a.pt) - cOrd(b.pt) || cmp(a.pu, b.pu); }); }
  function partWhere(p) { return [p.es ? 'Esc. ' + p.es : '', cWhere(p.pt, p.pu)].filter(Boolean).join(' · '); }

  function render(u, part) {
    cur = u; curPart = part || null; say('');
    var addr = cAddr(u), muni = tc(u.muni || ''), cpm = [u.cp, muni].filter(Boolean).join(' ');
    var parts = u.multi ? sortParts(u.cons) : [], own = parts.filter(function (c) { return !isCommon(c); });
    var where = part ? partWhere(part) : cLabel(u);
    var cons = u.multi ? '' : (u.cons || []).map(function (c) { return consName(c.n) + ' ' + fm(c.m) + ' m²'; }).join(' · ');
    var q = 'del=' + u.del + '&mun=' + u.mun;
    var pdfOff = '/api/catastro-pdf?ref=' + u.ref + '&' + q;
    var map = SEDE + 'Cartografia/mapa.aspx?' + q + '&refcat=' + u.ref + '&final=&ZV=NO&anyoZV=';
    var bldg = fm(u.sfc) + ' m² · ' + own.length + ' elementos' + (wholeDesc(parts) ? ' (' + wholeDesc(parts) + ')' : '');
    var m2 = part ? part.m : u.sfc;
    var m2note = part ? 'Según el Catastro, sin zonas comunes' : u.multi ? 'Edificio completo' : cons;
    var ltp = u.ltp ? u.ltp.replace(/\(division horizontal\)/i, '(división horizontal)').replace(/^Parcela /i, '') : '';
    var cards = [
      ['Uso', part ? consName(part.n) : u.multi ? 'Edificio' : cUso(u.uso), !part && !u.multi && cUso(u.uso) !== u.uso && u.uso ? u.uso + ' en el Catastro' : ''],
      ['Planta y puerta', part ? esc(partWhere(part)) : u.multi ? 'Todo el edificio' : esc(cWhere(u.pt, u.pu) || '—'), ''],
      ['Año de construcción', esc(u.ant) || '—', ''],
      ['Parcela', u.parcela ? fm(u.parcela) + ' m²' : '—', ltp ? ltp.charAt(0).toUpperCase() + ltp.slice(1) : ''],
      ['Referencia catastral', '<span class="fx-ref">' + u.ref + '</span> <button type="button" class="fx-copy" data-copy="' + u.ref + '">Copiar</button>', u.multi ? 'Común a todo el edificio' : '', 'fx-rc']
    ];
    var more = u.multi ? (part ? 'Edificio completo: ' + bldg : own.length + ' elementos: ' + (wholeDesc(parts) || 'varios')) : 'Cuota de participación: ' + (u.cpt ? String(u.cpt).replace('.', ',') + ' %' : '—');
    var opts = '';
    if (u.multi) {
      var groups = [], last = null;
      own.forEach(function (c) { var k = (c.es ? 'Esc. ' + c.es + ' · ' : '') + (cPlanta(c.pt) ? 'Planta ' + cPlanta(c.pt) : 'Otros'); if (k !== last) { groups.push({ l: k, o: [] }); last = k; } groups[groups.length - 1].o.push(c); });
      opts = '<option value="">Todo el edificio</option>' + groups.map(function (g) {
        return '<optgroup label="' + esc(g.l) + '">' + g.o.map(function (c) { var k = pKey(c); return '<option value="' + esc(k) + '"' + (part && pKey(part) === k ? ' selected' : '') + '>' + esc((c.pu ? cPuerta(c.pu) : cPlanta(c.pt) || 'Inmueble') + ' · ' + consName(c.n) + ' · ' + fm(c.m) + ' m²') + '</option>'; }).join('') + '</optgroup>';
      }).join('');
    }
    box.innerHTML = '<header class="fx-top">'
      + '<div class="fx-h"><span class="eyebrow">Ficha del inmueble · datos del Catastro</span>'
      + '<h2>' + esc(addr || 'Inmueble') + '</h2><p>' + esc([where, cpm].filter(Boolean).join(' · ')) + '</p>'
      + (fxWant && window.IBSCAT && !IBSCAT.same(u, fxWant) ? '<p class="fx-alt">Buscaste <b>' + esc(fxWant.t) + '</b>: en el Catastro, este inmueble figura con la dirección de arriba.</p>' : '')
      + '<img class="fx-logo" src="img/logo_header.png" alt="" width="440" height="322"></div>'
      + '<figure class="fx-map" hidden><div class="fx-map-i"></div><div class="fx-map-tg" role="group" aria-label="Vista del mapa"><button type="button" data-mv="orto" aria-pressed="true">Foto aérea</button><button type="button" data-mv="plano" aria-pressed="false">Plano del Catastro</button></div><figcaption>Parcela marcada en azul · Ortofoto PNOA © IGN · Cartografía © Catastro</figcaption></figure>'
      + '</header>'
      + (u.multi ? '<div class="fx-multi"><p><b>En el Catastro este edificio es un único inmueble</b>: sus ' + own.length + ' elementos comparten la misma referencia. ¿Cuál es el tuyo?</p>'
        + '<label class="loc-k" for="fx-part">Planta y puerta</label><select id="fx-part">' + opts + '</select></div>' : '')
      + '<h3 class="fx-sec">El inmueble</h3>'
      + '<div class="fx-key"><div class="fx-m2"><span>Superficie construida</span><b>' + fm(m2) + ' m²</b>' + (m2note ? '<small>' + esc(m2note) + '</small>' : '') + '</div>'
      + '<dl class="fx-grid">' + cards.map(function (r) { return '<div' + (r[3] ? ' class="' + r[3] + '"' : '') + '><dt>' + r[0] + '</dt><dd>' + r[1] + (r[2] ? '<small>' + esc(r[2]) + '</small>' : '') + '</dd></div>'; }).join('') + '</dl></div>'
      + '<p class="fx-more">' + esc(more) + '</p>'
      + '<p class="fx-no">¿No es tu inmueble o los datos no cuadran? <a target="_blank" rel="noopener" href="' + waLink('Hola, la ficha del Catastro no me cuadra.\n· Ref. catastral: ' + u.ref + '\n· Dirección: ' + [addr, where].filter(Boolean).join(', ') + '\n· Lo que no cuadra: ') + '">Escríbenos</a></p>'
      + (u.multi ? '<details class="fx-all"><summary>Ver los ' + own.length + ' elementos del edificio</summary>'
        + '<ul class="fx-parts">' + parts.map(function (c) { return '<li><span>' + esc(partWhere(c) || consName(c.n)) + '</span><span>' + esc(isCommon(c) ? 'Zonas comunes' : consName(c.n)) + '</span><b>' + fm(c.m) + ' m²</b></li>'; }).join('') + '</ul></details>'
        + '<div class="fx-whole"><p><b>¿Es tuyo el edificio completo?</b> Te preparamos un presupuesto a medida: fotos de cada vivienda, fachada con dron, tour y certificados.</p><a class="btn gold" target="_blank" rel="noopener" href="' + waLink('Hola, quiero un presupuesto para el edificio completo:\n· ' + addr + ' · ' + cpm + '\n· Ref. catastral: ' + u.ref + '\n· ' + fm(u.sfc) + ' m² según el Catastro (' + wholeDesc(parts) + ')\n· Me interesa: ') + '">Pedir presupuesto del edificio</a></div>' : '')
      + iteSec(u) + '<section class="fx-ent" id="fx-ent" aria-live="polite"><h3 class="fx-sec">El entorno</h3><p class="fx-ent-load">Buscando lo que hay cerca…</p></section>'
      + (/^[0-9A-Z]{20}$/.test(u.ref) ? '<section class="fx-off" id="fx-off"><h3 class="fx-sec">Documento oficial del Catastro</h3>'
        + '<p class="fx-off-lead">Consulta descriptiva y gráfica: los datos del inmueble y de la parcela, con su plano. Es la misma página que va al final del PDF.</p>'
        + '<a class="fx-off-doc" id="fx-off-doc" href="' + pdfOff + '" target="_blank" rel="noopener" aria-label="Abrir el documento oficial del Catastro en grande"><span class="fx-ent-load">Cargando el documento del Catastro…</span></a>'
        + '<p class="fx-off-cap">Dirección General del Catastro · <a href="' + pdfOff + '" target="_blank" rel="noopener">Verlo en grande</a></p></section>' : '')
      + '<div class="fx-act"><button type="button" class="btn" data-fx="pdf">Descargar ficha (PDF)</button><button type="button" class="btn line" data-fx="share">Compartir</button></div>'
      + '<p class="fx-sep">El PDF lleva esta ficha y, detrás, el documento oficial del Catastro, con su plano. O por separado: <button type="button" class="fx-lk" data-fx="pdf1">solo la ficha</button> · <a href="' + pdfOff + '&dl=1">solo el PDF oficial del Catastro</a></p>'
      + sellHtml(u, part)
      + '<div class="fx-docs"><h3>En la Sede del Catastro</h3><ul>'
      + '<li><a href="' + map + '" target="_blank" rel="noopener">Ver la parcela en el mapa del Catastro</a><small>Desde ahí se descargan el croquis por plantas y la foto de fachada, si existen.</small></li>'
      + '<li><a href="' + SEDE + 'Accesos/SECAccvr.aspx" target="_blank" rel="noopener">Consultar el valor de referencia</a><small>El comprador paga el impuesto de la compra (ITP) sobre este valor si es mayor que el precio. Se consulta con Cl@ve, DNI electrónico o certificado.</small></li>'
      + '</ul></div>'
      + '<section class="fx-cee"><h3>Certificado energético: obligatorio para anunciar</h3>'
      + '<p>Sin él no se puede publicar la letra ni firmar ante notario. Vale 10 años (5 si la letra es G). <b>¿No lo tienes, no lo encuentras o está caducado?</b> Lo hacemos: técnico colegiado, visita y registro en la Comunidad de Madrid.</p>'
      + '<div class="fx-row"><span class="fx-price"' + (u.multi ? '>Para un piso de este edificio o el edificio completo: <b>consúltanos</b>' : ' id="fx-cee-p">' + certPrice(u, null)) + '</span>'
      + '<a class="btn" target="_blank" rel="noopener" href="https://wa.me/34634323162?text=' + encodeURIComponent(certText(u, part)) + '">Pedirlo por WhatsApp</a></div>'
      + '<small class="fx-note">También va incluido en los packs Integral y Élite.</small></section>'
      + '<details class="fx-src" id="fx-src" hidden><summary>Fuentes de los datos</summary><p></p></details>'
      + '<p class="fx-print">Datos públicos de la Dirección General del Catastro, sin validez legal · Ficha generada en iberseeker.com' + refUrl(u, part) + '</p>';
    box.hidden = false;
    loadMap(u); loadOff(u); loadIte(u, u.dir);
    try { history.replaceState(null, '', location.pathname + '?ref=' + u.ref + (part ? '&p=' + encodeURIComponent(pKey(part)) : '')); } catch (e) {}
    if (box.getBoundingClientRect().top > innerHeight * 0.6) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  /* Bloque de venta (12/12): el Catastro da un contorno; nosotros, tour virtual 3D y plano con medidas.
     Lleva el precio cerrado del pack para este inmueble con las tarifas comunes de Packs (IBSPRICE, en site.js):
     Integral en pisos y locales; Élite en casas y chalés (lo mismo que recomienda Packs). */
  function sellPack(u, part) { var casa = !part && /residen/i.test(u.uso) && !u.dh && !u.multi; return { id: casa ? 'elite' : 'integral', casa: casa, m2: part ? part.m : u.sfc }; }
  function sellHtml(u, part) {
    var sp = sellPack(u, part), href = '/packs?ref=' + u.ref + (u.multi && !part ? '' : '&pack=' + sp.id);
    return '<section class="fx-sell" id="fx-sell"><span class="eyebrow">Para venderlo</span><h3>Que la recorran antes de visitarla</h3>'
      + '<p class="fx-sell-lead">El Catastro solo dibuja el contorno. Con el tour virtual 3D y el plano con medidas, el comprador entiende la casa antes de llamar.</p>'
      + '<div class="fx-sell-g"><figure class="fx-s-cat"><div class="plan-panel fx-cat-plan">' + PLAN_CAT + '</div><figcaption>Lo que da el Catastro</figcaption></figure>'
      + '<figure class="fx-s-we"><div class="fx-s-tour"><img src="img/tour_maqueta.jpg" alt="Tour virtual 3D de una vivienda, vista de maqueta" loading="lazy" width="1440" height="1080"></div><figcaption>Tour virtual 3D</figcaption></figure>'
      + '<figure class="fx-s-we"><div class="plan-panel">' + PLAN_REAL + '</div><figcaption>Plano con medidas</figcaption></figure></div>'
      + '<ul class="fx-sell-b"><li><b>Se recorre desde el móvil</b>, a cualquier hora, como si estuvieras dentro.</li><li><b>Plano con las medidas</b> de cada habitación, listo para el portal.</li><li><b>Menos visitas de curiosos:</b> las que llegan ya saben lo que vienen a ver.</li></ul>'
      + '<div class="fx-offer" id="fx-offer"><div class="fx-offer-t">' + offerText(u, part, null) + '</div><a class="btn gold" href="' + href + '">' + (u.multi && !part ? 'Pedir presupuesto' : 'Pedir el Pack ' + IBSPRICE.PACKS[sp.id].n) + '</a></div></section>';
  }
  /* c: posición de la parcela (x = longitud, y = latitud); sin ella, «Calculando…» */
  function offerText(u, part, c) {
    if (!window.IBSPRICE) return '';
    var sp = sellPack(u, part), P = IBSPRICE.PACKS[sp.id];
    var inc = sp.id === 'elite' ? 'fotos HDR, vídeo de 90 s con dron*, tour virtual 3D, plano y certificado energético' : 'fotos HDR, vídeo, tour virtual 3D, plano y certificado energético';
    if (u.multi && !part) return '<small>Edificio completo</small><b>Te preparamos un presupuesto a medida</b><span>Fotos, vídeo, tour virtual 3D, plano y certificado para todo el edificio.</span>';
    if (!c) return '<small>Para este inmueble</small><b>Pack ' + P.n + ' · <span class="fx-offer-wait">calculando el precio…</span></b><span>' + inc + '.</span>';
    var q = IBSPRICE.quote(sp.id, sp.m2, sp.casa, c.x, c.y, String(u.del) === '28' && String(u.mun) === '900');
    if (q.consult) return '<small>Para este inmueble</small><b>Pack ' + P.n + ' · presupuesto a medida</b><span>' + (sp.m2 > IBSPRICE.MAX_M2 ? 'Más de ' + fm(IBSPRICE.MAX_M2) + ' m²' : 'Fuera de nuestra zona habitual') + ': cuéntanos y te respondemos.</span>';
    return '<small>Para este inmueble · ' + fm(sp.m2) + ' m²</small><b>Pack ' + P.n + ' · ' + (c.est ? 'desde ' : '') + fm(q.price) + ' € <i>+ IVA</i></b><span>' + q.fotos + ' ' + inc + '.' + (c.est ? ' El precio cerrado con desplazamiento, en Packs.' : ' Desplazamiento incluido.') + (sp.id === 'elite' ? ' *Dron sujeto a revisión de la zona de vuelo.' : '') + '</span>';
  }
  function fillOffer(u, part, c) {
    var o = $('#fx-offer .fx-offer-t', box); if (o && cur === u) o.innerHTML = offerText(u, part, c || null);
    var e = $('#fx-cee-p', box); if (e && cur === u) e.innerHTML = certPrice(u, c || null);
  }
  /* Mapa: ortofoto del IGN con la parcela resaltada por el Catastro (WMS libres; se usan también para el PDF) */
  function mapUrls(c, u, w, h) {
    w = w || 960; h = h || 600;
    var r = Math.max(40, Math.min(350, Math.sqrt(u.parcela || 900) * 1.4)) * (h / w < .55 ? .85 : 1);
    var dy = r / 111320, dx = r * (w / h) / (111320 * Math.cos(c.y * Math.PI / 180));
    var bb = (c.x - dx) + ',' + (c.y - dy) + ',' + (c.x + dx) + ',' + (c.y + dy), sz = '&SRS=EPSG:4326&BBOX=' + bb + '&WIDTH=' + w + '&HEIGHT=' + h;
    return { orto: 'https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=OI.OrthoimageCoverage&STYLES=&FORMAT=image/jpeg' + sz,
      cat: 'https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=PARCELA&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&REFCAT=' + u.ref.slice(0, 14) + sz,
      plano: 'https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Catastro&STYLES=&FORMAT=image/png&TRANSPARENT=FALSE' + sz };
  }
  function loadMap(u) {
    var my = ++mapSeq, pc = u.ref.slice(0, 14); curMap = null;
    var show = function (c) {
      if (my !== mapSeq) return;
      loadEntorno(u, c, my); fillOffer(u, curPart, c || { x: -3.7038, y: 40.4168, est: 1 }); if (!c) return;
      var m = mapUrls(c, u); m.c = c; var fig = $('.fx-map', box); if (!fig) return;
      var a = new Image(), b = new Image(), n = 0, ok = function () { if (++n === 2 && my === mapSeq) { curMap = m; fig.hidden = false; } };
      a.alt = 'Vista aérea de la parcela'; b.alt = ''; a.onload = b.onload = ok; a.onerror = function () { if (my === mapSeq) fig.hidden = true; };
      a.className = 'orto'; b.className = 'parc'; a.src = m.orto; b.src = m.cat; var i = $('.fx-map-i', fig); i.innerHTML = ''; i.className = 'fx-map-i'; i.appendChild(a); i.appendChild(b);
      $$('[data-mv]', fig).forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.mv === 'orto')); });
      var cap = $('figcaption', fig); if (cap) cap.textContent = 'Parcela marcada en azul · Ortofoto PNOA © IGN · Cartografía © Catastro';
    };
    if (coordCache[pc]) return show(coordCache[pc]);
    cget('COVCCoordenadas.svc/json/Consulta_CPMRC?SRS=EPSG:4326&RefCat=' + pc, function (d) {
      var g = d && d.Consulta_CPMRCResult && d.Consulta_CPMRCResult.coordenadas; g = g && g.coord && [].concat(g.coord)[0]; g = g && g.geo;
      var c = g && +g.xcen && +g.ycen ? { x: +g.xcen, y: +g.ycen } : null; if (c) coordCache[pc] = c; show(c);
    });
  }
  /* El entorno: /api/entorno reúne INE, Consorcio de Transportes, Ayuntamiento de Madrid y OpenStreetMap; la antigüedad de los
     edificios (Catastro) va aparte porque tarda más. Se guarda por punto para no repetir consultas al cambiar de piso. */
  var entCache = {}, curEnt = null;
  /* Zona inundable desde el navegador (la IDEE a veces rechaza al servidor con un 503); si falla, vale lo que traiga /api/entorno */
  function inuQ(c, capa) {
    var d = .0005;
    return fetch('https://servicios.idee.es/wms-inspire/riesgos-naturales/inundaciones?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=' + capa + '&QUERY_LAYERS=' + capa
      + '&STYLES=&SRS=EPSG:4326&BBOX=' + (c.x - d) + ',' + (c.y - d) + ',' + (c.x + d) + ',' + (c.y + d) + '&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text/plain&FEATURE_COUNT=1')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) { var m = t.match(/GRAY_INDEX = (\S+)/); if (!m) throw new Error('idee'); var v = parseFloat(m[1]); return v > 0 && v < 100 ? Math.round(v * 10) / 10 : 0; });
  }
  function inuTry(c, capa, n) { // la IDEE falla a ratos (503): hasta dos reintentos
    return inuQ(c, capa).catch(function (e) { if (!n) throw e; return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return inuTry(c, capa, n - 1); }); });
  }
  function inuFetch(c) {
    var q = inuTry(c, 'NZ.Flood.FluvialT500', 2).then(function (v) {
      return v ? inuTry(c, 'NZ.Flood.FluvialT100', 1).then(function (w) { return { t500: v, t100: w }; }, function () { return { t500: v, t100: 0 }; }) : { t500: 0, t100: 0 };
    });
    return Promise.race([q, new Promise(function (r) { setTimeout(function () { r(null); }, 8000); })]).catch(function () { return null; });
  }
  function entFetch(c, u) {
    var k = c.y.toFixed(5) + ',' + c.x.toFixed(5);
    if (!entCache[k]) {
      var q = '/api/entorno?lat=' + c.y.toFixed(5) + '&lon=' + c.x.toFixed(5) + (String(u.del) === '28' && String(u.mun) === '900' ? '&madrid=1' : '') + '&rc=' + String(u.ref || '').slice(0, 14);
      var j = function (url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
      var main = Promise.all([j(q).catch(function () { return null; }), inuFetch(c)]).then(function (x) { if (x[0] && x[1]) x[0].inundable = x[1]; return x[0]; });
      /* Los edificios salen del Catastro, que a veces tarda en la primera consulta: si falla, un segundo intento */
      var edJ = function () { return j(q + '&parte=edificios').then(function (d) { return d && d.edificios; }).catch(function () { return null; }); };
      entCache[k] = { main: main, ed: edJ().then(function (b) { return b || new Promise(function (r) { setTimeout(r, 1500); }).then(edJ); }) };
    }
    return entCache[k];
  }
  var pctS = function (v) { return v == null ? '—' : (v < 1 ? String(Math.round(v * 10) / 10).replace('.', ',') : String(Math.round(v))) + '\u00a0%'; };
  var nb = function (s) { return String(s).replace(/ /g, '\u00a0'); };
  var linesS = function (o) { var l = String(o.lineas || '').split(',').filter(Boolean); return (o.modo === 'Metro' ? l.map(function (x) { return 'L' + x; }) : l).join(' · '); };
  function entRows(d) {
    var tr = d.transporte ? d.transporte.map(function (o) { return [o.nombre, o.modo + (linesS(o) ? ' · ' + linesS(o) : '') + (o.accesible ? ' · accesible' : ''), o.min]; }) : null;
    var co = d.colegios ? d.colegios.lista.map(function (o) { return [o.nombre, o.tipo, o.min]; })
      .concat(d.colegios.instituto ? [[d.colegios.instituto.nombre, 'Instituto', d.colegios.instituto.min]] : [])
      .concat(d.colegios.infantil ? [[d.colegios.infantil.nombre, d.colegios.infantil.tipo, d.colegios.infantil.min]] : []) : null;
    var sa = d.salud ? d.salud.map(function (o) { return [o.nombre, o.tipo, o.min]; }) : null;
    var su = d.super ? d.super.map(function (o) { return [o.nombre, '', o.min]; }) : null;
    return [['Transporte', tr, 'Sin Metro a menos de 1,5 km ni Cercanías a menos de 2,5 km'], ['Colegios', co, 'Sin colegios a menos de 1,5 km'], ['Salud', sa, 'Sin centros sanitarios cerca'], ['Supermercados', su, 'Sin supermercados a menos de 800 m']];
  }
  function zonaRows(z) {
    var mun = z.municipio || 'Municipio';
    return [
      ['Renta media por hogar', z.renta && z.renta.hogar ? nb(fm(z.renta.hogar) + ' € al año') : '—', z.rentaMun && z.rentaMun.hogar ? mun + ': ' + fm(z.rentaMun.hogar) + ' €' : ''],
      ['Perfil de edad', z.edad ? nb(pctS(z.edad.menores18) + ' menores de 18') + ' · ' + nb(pctS(z.edad.mayores65) + ' mayores de 65') : '—', z.edadMun ? mun + ': ' + pctS(z.edadMun.menores18) + ' · ' + pctS(z.edadMun.mayores65) : ''],
      ['Vecinos', z.vecinos ? fm(z.vecinos) + ' personas' : '—', 'En su sección censal'],
      ['Pisos turísticos', z.turisticas ? pctS(z.turisticas.pct) + ' de las viviendas' : '—', z.turisticasMun ? mun + ': ' + pctS(z.turisticasMun.pct) : '']
    ];
  }
  /* Zona inundable (mapa oficial, en el punto de la parcela) y fibra (cifra oficial de España + enlace al mapa por parcela) */
  function extraRows(d, u) {
    var i = d && d.inundable, m = function (v) { return String(v).replace('.', ',') + ' m'; };
    var inu = !i ? ['Zona inundable', '—', 'No disponible ahora']
      : !i.t500 ? ['Zona inundable', 'No', 'Según el mapa oficial de zonas inundables (crecida excepcional, cada 500 años)']
      : ['Zona inundable', 'Sí', 'En una crecida excepcional (cada 500 años) el agua llegaría a unos ' + m(i.t500) + (i.t100 ? '; también en crecidas de cada 100 años' : '')];
    var f = d && d.fibra, gb = function (v) { return v >= 1000 ? String(Math.round(v / 100) / 10).replace('.', ',') + ' Gbps' : v + ' Mbps'; };
    var fib = !f ? ['Fibra óptica', '—', 'No disponible ahora']
      : f.si ? ['Fibra óptica', 'Sí' + (f.mbps ? ', hasta ' + gb(f.mbps) : ''), (f.companias === 1 ? 'Una compañía la ofrece' : f.companias + ' compañías la ofrecen') + ' en este edificio']
      : ['Fibra óptica', 'No', f.otra ? 'Hay internet por cable o por radio, pero no fibra' : 'No consta fibra en esta parcela'];
    return [inu, fib];
  }
  function edRows(b, u) {
    return [['Año típico de construcción', String(b.mediana), 'Mediana de ' + fm(b.n) + ' edificios a unos ' + b.radio + ' m'],
      ['Anteriores a 1980', b.antes1980 + ' %', 'Solo edificios con viviendas'],
      ['Este edificio', u.ant ? String(u.ant) : '—', 'Según el Catastro']];
  }
  function entSrc(d) {
    var f = d.fuentes || {}, osm = f.colegios === 'osm' || f.salud === 'osm';
    return 'Fuentes: INE (renta 2024, censo 2026 y viviendas turísticas de mayo de 2026) · Transporte: Consorcio Regional de Transportes de Madrid · '
      + (f.colegios === 'ayto' || f.salud === 'ayto' ? 'Colegios y salud: Ayuntamiento de Madrid, datos abiertos (CC BY 4.0) · ' : '')
      + 'Zonas inundables: Sistema Nacional de Cartografía de Zonas Inundables (MITECO), vía IDEE · Fibra: Mapa de Servicios de Banda Ancha Fija 2024 (Ministerio para la Transformación Digital) · Sol: cálculo propio con la forma del edificio en el Catastro · '
      + 'Supermercados' + (osm ? ', colegios y salud' : '') + ': © colaboradores de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> (Nominatim) · Edificios: Dirección General del Catastro'
      + (isMad(cur) ? ' · Inspección del edificio: Registro de Edificios y Construcciones y Callejero oficial del Ayuntamiento de Madrid (datos abiertos, CC BY 4.0)' : '')
      + '. Minutos andando aproximados (distancia en línea recta más un 25 %).';
  }
  var dlRows = function (rows) { return '<dl class="fx-e-z">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + (r[2] ? '<small>' + esc(r[2]) + '</small>' : '') + (r[3] || '') + '</dd></div>'; }).join('') + '</dl>'; };
  /* Sol y orientación (14/12). Las fachadas salen del contorno del edificio en el Catastro (api/entorno, parte=edificios) y la
     posición del sol se calcula aquí (fórmula astronómica estándar), en el navegador de quien mira: sin coste ni datos propios.
     Es el sol teórico sobre cada fachada: no cuenta sombras de edificios de enfrente, árboles ni balcones. */
  var SOL = (function () {
    var D = Math.PI / 180;
    function pos(ms, lat, lon) {
      var n = ms / 864e5 + 2440587.5 - 2451545, L = (280.46 + .9856474 * n) % 360, g = ((357.528 + .9856003 * n) % 360) * D;
      var lam = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D, eps = (23.439 - 4e-7 * n) * D;
      var ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
      var H = (((18.697374558 + 24.06570982441908 * n) % 24) * 15 + lon) * D - ra, la = lat * D;
      var alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
      var az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
      return [((az / D) % 360 + 360) % 360, alt / D];
    }
    /* Un día cada 2 minutos, en hora oficial (península: +1 en invierno, +2 en verano; Canarias, una hora menos) */
    function dia(m, d, verano, lat, lon) {
      var y = new Date().getFullYear(), off = (verano ? 2 : 1) - (lon < -12 ? 1 : 0), pts = [];
      for (var t = 0; t <= 1440; t += 2) { var p = pos(Date.UTC(y, m, d, 0, t) - off * 36e5, lat, lon); pts.push({ t: t, az: p[0], alt: p[1] }); }
      var up = pts.filter(function (q) { return q.alt > -.833; });
      return { pts: pts, sale: up.length ? up[0] : null, pone: up.length ? up[up.length - 1] : null, alto: Math.max.apply(null, pts.map(function (q) { return q.alt; })) };
    }
    /* Tramos con sol directo en una fachada que mira a "az": sol sobre el horizonte y por delante de la fachada */
    function tramos(dd, az) {
      var out = [], cur = null;
      dd.pts.forEach(function (q) {
        var on = q.alt > -.833 && Math.cos((q.az - az) * D) > 0;
        if (on && !cur) cur = [q.t, q.t]; else if (on) cur[1] = q.t; else if (cur) { out.push(cur); cur = null; }
      });
      if (cur) out.push(cur);
      return out.filter(function (r) { return r[1] - r[0] >= 10; });
    }
    return { dia: dia, tramos: tramos };
  })();
  var hhmm = function (t) { t = Math.round(t / 5) * 5; return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); };
  var durS = function (m) { m = Math.round(m / 5) * 5; var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min'; };
  var ORIM = { Norte: 'casi sin sol directo (solo a primera y última hora en verano); la más fresca.', Noreste: 'sol solo a primera hora de la mañana.',
    Este: 'sol por la mañana.', Sureste: 'sol desde que sale hasta media tarde.', Sur: 'sol casi todo el día en invierno y menos en verano, cuando el sol va alto; la más valorada.',
    Suroeste: 'sol desde mediodía hasta que se pone.', Oeste: 'sol por la tarde; más calurosa en verano.', Noroeste: 'sol solo al final de la tarde, sobre todo en verano.' };
  var DIRL = { Norte: 'norte', Noreste: 'noreste', Este: 'este', Sureste: 'sureste', Sur: 'sur', Suroeste: 'suroeste', Oeste: 'oeste', Noroeste: 'noroeste' };
  function solDias(c) {
    return [{ k: 'ver', n: 'Verano', f: '21 de junio', d: SOL.dia(5, 21, true, c.y, c.x), col: '#c8902e', r: 122 },
      { k: 'equ', n: 'Primavera y otoño', f: '20 de marzo', d: SOL.dia(2, 20, false, c.y, c.x), col: '#8d9b86', r: 106 },
      { k: 'inv', n: 'Invierno', f: '21 de diciembre', d: SOL.dia(11, 21, false, c.y, c.x), col: '#5b7c98', r: 90 }];
  }
  /* Sol en cada fachada, en texto (también para el PDF) */
  function solRows(sol, c) {
    var ds = solDias(c), inv = ds[2], ver = ds[0];
    var txtT = function (tr) { return tr.length ? tr.map(function (r) { return hhmm(r[0]) + ' a ' + hhmm(r[1]); }).join(' y ') : 'Sin sol directo'; };
    var tot = function (tr) { return tr.reduce(function (s, r) { return s + r[1] - r[0]; }, 0); };
    return sol.fachadas.map(function (f) {
      var ti = SOL.tramos(inv.d, f.az), tv = SOL.tramos(ver.d, f.az);
      return { f: f, inv: ti, ver: tv, row: ['Fachada ' + DIRL[f.dir], 'Invierno: ' + txtT(ti) + (ti.length ? ' (' + durS(tot(ti)) + ')' : ''), 'Verano: ' + txtT(tv) + (tv.length ? ' (' + durS(tot(tv)) + ')' : '')] };
    });
  }
  function solSvg(sol, ds) {
    var cx = 200, cy = 170, pt = function (az, r) { return [cx + r * Math.sin(az * Math.PI / 180), cy - r * Math.cos(az * Math.PI / 180)]; };
    var f1 = function (v) { return Math.round(v * 10) / 10; }, P = function (q) { return f1(q[0]) + ' ' + f1(q[1]); };
    var all = [].concat.apply([], sol.contorno), xs = all.map(function (q) { return q[0]; }), ys = all.map(function (q) { return q[1]; });
    var mx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, my = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
    var ext = Math.max.apply(null, all.map(function (q) { return Math.hypot(q[0] - mx, q[1] - my); })) || 1, k = 50 / ext;
    var B = function (x, y) { return [cx + (x - mx) * k, cy - (y - my) * k]; };
    var o = '<svg class="fx-sol-svg" viewBox="0 0 400 340" role="img" aria-label="Recorrido del sol alrededor del edificio, visto desde arriba con el norte arriba">';
    o += '<circle cx="' + cx + '" cy="' + cy + '" r="134" class="fx-sol-bg"/>';
    o += '<text x="' + cx + '" y="24" class="fx-sol-c">Norte</text><text x="' + cx + '" y="327" class="fx-sol-c">Sur</text>'
      + '<text x="368" y="166" class="fx-sol-c">Este</text><text x="368" y="181" class="fx-sol-s">sale el sol</text>'
      + '<text x="32" y="166" class="fx-sol-c">Oeste</text><text x="32" y="181" class="fx-sol-s">se pone</text>';
    ds.forEach(function (d) {
      if (!d.d.sale) return;
      var a1 = d.d.sale.az, a2 = d.d.pone.az, s = pt(a1, d.r), e = pt(a2, d.r);
      o += '<path d="M' + P(s) + ' A' + d.r + ' ' + d.r + ' 0 ' + (a2 - a1 > 180 ? 1 : 0) + ' 1 ' + P(e) + '" class="fx-sol-arc' + (d.k === 'equ' ? ' fx-sol-dash' : '') + '" stroke="' + d.col + '"/>';
      [(a1 + 180) / 2, 180, (180 + a2) / 2].forEach(function (a) { // flechas: el sol avanza en el sentido de las agujas del reloj
        var q = pt(a, d.r), r = a * Math.PI / 180, tx = Math.cos(r), ty = Math.sin(r), nx = -ty, ny = tx;
        o += '<path d="M' + P([q[0] + tx * 6, q[1] + ty * 6]) + ' L' + P([q[0] - tx * 3 + nx * 4.5, q[1] - ty * 3 + ny * 4.5]) + ' L' + P([q[0] - tx * 3 - nx * 4.5, q[1] - ty * 3 - ny * 4.5]) + 'Z" fill="' + d.col + '"/>';
      });
      for (var ri = 0; ri < 8; ri++) { var ra = ri * Math.PI / 4; o += '<path d="M' + P([s[0] + Math.cos(ra) * 9, s[1] + Math.sin(ra) * 9]) + ' L' + P([s[0] + Math.cos(ra) * 12.5, s[1] + Math.sin(ra) * 12.5]) + '" stroke="' + d.col + '" stroke-width="1.6" stroke-linecap="round"/>'; }
      o += '<circle cx="' + f1(s[0]) + '" cy="' + f1(s[1]) + '" r="6.5" fill="' + d.col + '" class="fx-sol-sun"/><circle cx="' + f1(e[0]) + '" cy="' + f1(e[1]) + '" r="5" fill="#fff" stroke="' + d.col + '" stroke-width="2"/>';
    });
    sol.contorno.forEach(function (r) { o += '<path d="M' + r.map(function (q) { return P(B(q[0], q[1])); }).join(' L') + 'Z" class="fx-sol-b"/>'; });
    (sol.libres || []).forEach(function (l) { var a = B(l[0], l[1]), b = B(l[2], l[3]); o += '<path d="M' + P(a) + ' L' + P(b) + '" class="fx-sol-f"/>'; });
    sol.fachadas.forEach(function (f) { var q = pt(f.az, 70); o += '<text x="' + f1(q[0]) + '" y="' + f1(q[1] + 4) + '" class="fx-sol-l">' + esc(f.dir) + '</text>'; });
    return o + '</svg>';
  }
  function solBars(tr, day) {
    var x = function (t) { return Math.max(0, Math.min(100, (t - 300) / 1080 * 100)); }, seg = function (a, b, cl) { return '<i class="' + cl + '" style="left:' + f2(x(a)) + '%;width:' + f2(x(b) - x(a)) + '%"></i>'; };
    var f2 = function (v) { return Math.round(v * 10) / 10; };
    return '<span class="fx-sol-bar">' + (day.sale ? seg(day.sale.t, day.pone.t, 'd') : '') + tr.map(function (r) { return seg(r[0], r[1], 's'); }).join('') + '</span>';
  }
  function solHtml(sol, c, u) {
    sol = { fachadas: sol.fachadas.slice().sort(function (a, b) { return a.az - b.az; }), contorno: sol.contorno, libres: sol.libres }; // norte → este → sur → oeste
    var ds = solDias(c), rows = solRows(sol, c), multi = sol.fachadas.length > 1;
    var ori = sol.fachadas.map(function (f) { return DIRL[f.dir]; }), oriT = ori.length > 1 ? ori.slice(0, -1).join(', ') + ' y ' + ori[ori.length - 1] : ori[0];
    var o = '<h4 class="fx-e-h">Sol y orientación</h4><div class="fx-sol">'
      + '<div class="fx-sol-or"><span class="fx-sol-or-k">Orientación del edificio</span><b class="fx-sol-or-v">' + esc(oriT.charAt(0).toUpperCase() + oriT.slice(1)) + '</b>'
      + '<ul>' + sol.fachadas.map(function (f) { return '<li><b>' + esc(f.dir) + ':</b> ' + ORIM[f.dir] + '</li>'; }).join('') + '</ul>'
      + '<p>La orientación es hacia dónde miran las ventanas que dan al exterior (a la calle o al patio de manzana).</p></div>';
    o += '<p class="fx-sol-lead">El sol sale por el <b>este</b> (derecha), pasa por el <b>sur</b> (abajo) y se pone por el <b>oeste</b> (izquierda). '
      + 'En verano hace un recorrido más largo y más alto; en invierno, más corto y bajo. En verde, ' + (multi ? 'las fachadas del edificio que dan al exterior.' : 'la fachada del edificio que da al exterior.') + '</p>';
    o += '<div class="fx-sol-g"><figure class="fx-sol-fig">' + solSvg(sol, ds) + '<figcaption>' + ds.map(function (d) {
      return '<span><i style="background:' + d.col + '"></i><b>' + d.n + '</b> (' + d.f + ')' + (d.d.sale ? ': sale a las ' + hhmm(d.d.sale.t) + ' y se pone a las ' + hhmm(d.d.pone.t) : '') + '</span>'; }).join('') + '</figcaption></figure>';
    o += '<div class="fx-sol-list"><p class="fx-sol-q">¿Cuándo le da el sol a cada fachada?</p>' + rows.map(function (r) {
      return '<div class="fx-sol-row"><h5>' + r.row[0] + '</h5>'
        + '<div class="fx-sol-line"><span class="fx-sol-k">Invierno</span><span class="fx-sol-t">' + esc(r.row[1].replace(/^Invierno: /, '')) + '</span>' + solBars(r.inv, ds[2].d) + '</div>'
        + '<div class="fx-sol-line"><span class="fx-sol-k">Verano</span><span class="fx-sol-t">' + esc(r.row[2].replace(/^Verano: /, '')) + '</span>' + solBars(r.ver, ds[0].d) + '</div></div>';
    }).join('') + '<div class="fx-sol-ticks"><b style="left:16.7%">8 h</b><b style="left:38.9%">12 h</b><b style="left:61.1%">16 h</b><b style="left:83.3%">20 h</b></div>'
      + '<p class="fx-sol-key"><span><i class="s"></i> Sol directo en la fachada</span><span><i class="d"></i> De día, sin sol directo</span></p></div></div>';
    o += '<p class="fx-sol-note">' + (u && !u.bldg && !u.multi ? 'Tu vivienda puede dar a una o a varias de estas fachadas, o solo a un patio. ' : 'Cada vivienda da a una o a varias de estas fachadas, o solo a un patio. ')
      + 'Es el sol teórico, calculado con la forma del edificio en el Catastro: no tiene en cuenta la sombra de los edificios de enfrente, los árboles ni los balcones. Los patios de luces no aparecen. Horas oficiales aproximadas.</p></div>';
    return o;
  }
  function entHtml(d, u) {
    return '<p class="fx-ent-intro">Lo que hay cerca y cómo es la zona, con datos oficiales.</p><div class="fx-e-grid">'
      + entRows(d).map(function (c) {
        return '<div class="fx-e-card"><h4>' + c[0] + '</h4>' + (c[1] === null ? '<p class="fx-e-na">No disponible ahora</p>' : c[1].length ? '<ul>' + c[1].map(function (r) {
          return '<li><span class="fx-e-n">' + esc(r[0]) + (r[1] ? '<small>' + esc(r[1]) + '</small>' : '') + '</span><b>' + r[2] + ' min</b></li>'; }).join('') + '</ul>' : '<p class="fx-e-na">' + c[2] + '</p>') + '</div>';
      }).join('') + '</div>'
      + '<h4 class="fx-e-h">La zona</h4>' + dlRows((d.zona ? zonaRows(d.zona) : []).concat(extraRows(d, u)))
      + '<h4 class="fx-e-h">Los edificios de alrededor</h4><div id="fx-ent-b"><p class="fx-ent-load">Calculando con el Catastro… tarda unos segundos.</p></div>'
      + '<div id="fx-sol" hidden></div>'
;
  }
  function loadEntorno(u, c, my) {
    var sec = $('#fx-ent', box); curEnt = null; if (!sec) return;
    if (!c) { sec.hidden = true; return; }
    var e = entFetch(c, u); curEnt = e;
    e.main.then(function (d) {
      var s = $('#fx-ent', box); if (my !== mapSeq || !s) return;
      if (!d) { s.innerHTML = '<h3 class="fx-sec">El entorno</h3><p class="fx-ent-load">Ahora mismo no podemos consultar los datos del entorno. Vuelve a intentarlo en unos minutos.</p>'; return; }
      s.innerHTML = '<h3 class="fx-sec">El entorno</h3>' + entHtml(d, u);
      var fs = $('#fx-src', box); if (fs) { $('p', fs).innerHTML = entSrc(d); fs.hidden = false; }
      e.ed.then(function (b) {
        var t = $('#fx-ent-b', box); if (my !== mapSeq || !t) return;
        t.innerHTML = !b ? '<p class="fx-e-na">No disponible ahora</p>' : !b.n ? '<p class="fx-e-na">El Catastro no tiene edificios con viviendas a unos ' + b.radio + ' m.</p>' : dlRows(edRows(b, u));
        var so = $('#fx-sol', box), h = b && b.sol && b.sol.fachadas && b.sol.fachadas.length ? solHtml(b.sol, c, u) : '';
        if (so) { so.innerHTML = h; so.hidden = !h; }
      });
    });
  }
  /* Certificado: misma tabla que el extra de Packs (site.js): 99 / 119 / 139 / 159 / 179 € por tramo; casas y chalés +50 €.
     En la ficha, precio cerrado: se suma el desplazamiento del técnico según dónde está el inmueble (14/12, sin «desde»). */
  function certPrice(u, c) {
    if (!c) return 'Para este inmueble: <span class="fx-offer-wait">calculando el precio…</span>';
    var k = window.IBSPRICE ? IBSPRICE.toKm(c.x, c.y) : [0, 0], d = Math.hypot(k[0], k[1]);
    if (c.est || !window.IBSPRICE || d > IBSPRICE.MAX_KM) return 'Para este inmueble: <b>consúltanos</b>';
    return 'Para este inmueble: <b>' + fm(IBSPRICE.r9(certFrom(u) + IBSPRICE.tech(d))) + ' €</b> + IVA';
  }
  var CERT = [99, 119, 139, 159, 179], tierOf = function (m) { return m <= 90 ? 0 : m <= 150 ? 1 : m <= 300 ? 2 : m <= 500 ? 3 : 4; };
  function certFrom(u) { var casa = /residen/i.test(u.uso) && !u.dh && !u.multi; var v = CERT[tierOf(u.sfc)] + (casa ? 50 : 0); return Math.ceil((v + 1) / 10) * 10 - 1; }
  function certText(u, p) { return 'Hola, quiero el certificado energético para:\n· ' + [cAddr(u), p ? partWhere(p) : cLabel(u)].filter(Boolean).join(', ') + ' · ' + [u.cp, tc(u.muni || '')].filter(Boolean).join(' ') + '\n· Ref. catastral: ' + u.ref + '\n· ' + (p ? fm(p.m) + ' m² según el Catastro (' + consName(p.n).toLowerCase() + ', edificio sin división horizontal)' : fm(u.sfc) + ' m² construidos según el Catastro (' + cUso(u.uso).toLowerCase() + ')'); }
  var PLAN_REAL = '<svg viewBox="0 0 400 250" role="img" aria-label="Plano real con habitaciones y medidas"><g fill="none" stroke="currentColor" stroke-linecap="square"><path stroke-width="6" d="M20 20 H380 V230 H20 Z"/><path stroke-width="3.5" d="M200 20 V96 M200 130 V230 M20 130 H110 M146 130 H200 M200 150 H262 M298 150 H380 M290 20 V76 M290 108 V150"/><path stroke-width="1.2" d="M110 130 A36 36 0 0 1 146 166 M262 150 A36 36 0 0 0 298 186 M200 96 A34 34 0 0 1 234 130 M290 76 A32 32 0 0 0 322 108"/><path stroke-width="1" stroke-dasharray="3 4" d="M20 242 H380 M392 20 V230"/></g><g class="lbl"><text x="110" y="78">Salón</text><text x="245" y="66">Cocina</text><text x="336" y="90">Baño</text><text x="110" y="186">Dormitorio</text><text x="290" y="196">Dormitorio</text></g><g class="dim"><text x="200" y="248">12,40 m</text><text x="397" y="128" transform="rotate(90 397 128)">7,10 m</text></g></svg>';
  var PLAN_CAT = '<svg viewBox="0 0 400 250" role="img" aria-label="Plano del Catastro: solo el contorno"><path fill="none" stroke="currentColor" stroke-width="4" d="M20 20 H380 V230 H20 Z"/><g class="lbl"><text x="200" y="120">Sin habitaciones</text><text x="200" y="150">ni medidas</text></g></svg>';
  /* PDF descargable: una página IberSeeker (datos + mapa) y, detrás, el PDF oficial del Catastro (vía /api/catastro-pdf).
     Se genera en el navegador con pdf-lib (js/vendor, MIT), que solo se carga al pulsar el botón. */
  var libP = null;
  function loadLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!libP) libP = new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = '/js/vendor/pdf-lib.min.js'; s.onload = function () { ok(window.PDFLib); }; s.onerror = function () { libP = null; ko(new Error('lib')); }; document.head.appendChild(s); });
    return libP;
  }
  var getBytes = function (url, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 15000);
    return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }, function (e) { clearTimeout(t); throw e; });
  };
  /* Solo caracteres que admiten las fuentes estándar del PDF (WinAnsi) */
  var san = function (t) { return String(t == null ? '' : t).normalize('NFC').replace(/[  ]/g, ' ').replace(/[^\x20-\x7E -ÿ€–—‘’“”•…]/g, ''); };
  var slug = function (t) { return norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); };
  function fileName(u, p, only) {
    var a = [slug(cAddr(u) || 'inmueble')]; if (p) a.push(slug(partWhere(p))); else if (!u.multi && cWhere(u.pt, u.pu)) a.push(slug(cWhere(u.pt, u.pu)));
    return 'Ficha_' + a.filter(Boolean).join('_') + (only ? '' : '_con_Catastro') + '_IberSeeker.pdf';
  }
  function saveBlob(bytes, name) {
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  /* Inspección del edificio, ITE / IEE (15/12). El resultado lo publica el Registro de Edificios del Ayuntamiento de Madrid, que no
     deja consultarlo de forma automática: se enlaza a la página oficial de ese portal. Su código («número de policía») sale del
     Callejero oficial del Ayuntamiento (datos abiertos, CC BY 4.0), buscando por la parcela catastral. Solo Madrid capital. */
  var ITE_URL = 'https://servpub.madrid.es/GITEP_WBFICHA/SGiteCons', iteCache = {};
  var isMad = function (u) { return !!u && String(u.del) === '28' && String(u.mun) === '900'; };
  var itNorm = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  var ITE_WHAT = 'La ITE (Inspección Técnica de Edificios) es la revisión obligatoria del estado del edificio (estructura, fachadas, cubiertas y tuberías) que hace un arquitecto o arquitecto técnico cada 10 años. '
    + 'El IEE (Informe de Evaluación del Edificio) incluye la ITE y además revisa la accesibilidad y la eficiencia energética; en Madrid se pide a los edificios de pisos de más de 50 años.';
  var ITE_RES = 'Favorable: el edificio está en buen estado de conservación. Desfavorable: el técnico encontró deficiencias que la comunidad tiene que arreglar.';
  function iteSec(u) {
    if (!isMad(u)) return '';
    return '<section class="fx-ite" id="fx-ite"><h3 class="fx-sec">Inspección del edificio (ITE / IEE)</h3>'
      + '<p class="fx-ite-what">' + esc(ITE_WHAT).replace('La ITE (Inspección Técnica de Edificios)', '<b>ITE</b> (Inspección Técnica de Edificios):').replace(' es la revisión', ' la revisión').replace('El IEE (Informe de Evaluación del Edificio) incluye', '<br><b>IEE</b> (Informe de Evaluación del Edificio): incluye') + '</p>'
      + '<p class="fx-ite-what">' + esc(ITE_RES).replace('Favorable:', '<b>Favorable:</b>').replace('Desfavorable:', '<b>Desfavorable:</b>') + '</p>'
      + '<a class="btn line fx-ite-go" id="fx-ite-go" href="' + ITE_URL + '" target="_blank" rel="noopener">Ver el resultado de este edificio en el Ayuntamiento</a>'
      + '<p class="fx-ite-note" id="fx-ite-note">Abre el Registro de Edificios del Ayuntamiento de Madrid: resultado, fecha y cuándo toca el próximo. No es un certificado.</p></section>';
  }
  function iteFind(u, dir) {
    var pc = String(u.ref || '').slice(0, 14); dir = dir || {};
    if (!isMad(u) || !/^[0-9A-Z]{14}$/.test(pc)) return Promise.resolve(null);
    var k = pc + '|' + (dir.pnp || '') + (dir.plp || '');
    if (!iteCache[k]) {
      var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
      var url = 'https://datos.madrid.es/api/3/action/datastore_search?resource_id=200075-1-callejero-csv&limit=60&fields='
        + encodeURIComponent('Codigo de numero,Clase de la via,Particula de la via,Nombre de la via,Literal de numeracion,Tipologia del numero')
        + '&filters=' + encodeURIComponent(JSON.stringify({ 'Parcela catastral del numero': pc }));
      iteCache[k] = fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
        var recs = (j && j.result && j.result.records || []).map(function (x) {
          var m = /NUM0*(\d+)\s*([A-Z]*)/.exec(String(x['Literal de numeracion'] || ''));
          return { ndp: x['Codigo de numero'], clase: x['Clase de la via'] || '', part: x['Particula de la via'] || '', nom: x['Nombre de la via'] || '', n: m ? +m[1] : 0, l: m ? m[2] : '', tip: x['Tipologia del numero'] || '' };
        }).filter(function (x) { return /^\d+$/.test(String(x.ndp)); });
        var pool = recs.filter(function (x) { return /portal/i.test(x.tip); }); if (!pool.length) pool = recs;
        if (!pool.length) return null;
        var n = +dir.pnp || 0, l = String(dir.plp || '').trim().toUpperCase(), nv = itNorm(dir.nv);
        var sc = function (x) { return (x.n === n ? 4 : 0) + (x.l === l ? 2 : 0) + (nv && (itNorm(x.nom) === nv || itNorm(x.part + ' ' + x.nom) === nv) ? 3 : 0); };
        var b = pool.slice().sort(function (a, c) { return sc(c) - sc(a); })[0];
        return { ndp: String(b.ndp), url: ITE_URL + '?opcion=6&origen=I&ndp=' + b.ndp, same: b.n === n && b.l === l, portal: tc([b.clase, b.part, b.nom].filter(Boolean).join(' ')) + ' ' + b.n + (b.l ? ' ' + b.l : '') };
      }).catch(function () { clearTimeout(t); delete iteCache[k]; return null; });
    }
    return iteCache[k];
  }
  function loadIte(u, dir) {
    var sec = $('#fx-ite', box); if (!sec) return; var my = mapSeq;
    iteFind(u, dir).then(function (r) {
      var a = $('#fx-ite-go', box), nt = $('#fx-ite-note', box); if (my !== mapSeq || !a || !nt) return;
      if (r) { a.href = r.url; nt.textContent = 'Abre la página oficial ' + (r.same ? 'de este portal' : 'del portal ' + r.portal) + ' en el Registro de Edificios del Ayuntamiento de Madrid: resultado, fecha y cuándo toca el próximo. No es un certificado.'; }
      else { a.textContent = 'Consultarlo en el Ayuntamiento'; nt.textContent = 'En el Registro de Edificios del Ayuntamiento de Madrid, busca la calle y el número. No es un certificado.'; }
    });
  }
  /* Documento oficial del Catastro (15/12): se pide una vez por inmueble y sirve para verlo en la ficha y para el PDF */
  var offCache = {};
  function offBytes(u) {
    var k = u.ref; if (!offCache[k]) offCache[k] = getBytes('/api/catastro-pdf?ref=' + u.ref + '&del=' + u.del + '&mun=' + u.mun, 20000)
      .then(function (b) { if (!b || b.byteLength < 1000 || String.fromCharCode.apply(null, new Uint8Array(b.slice(0, 5))) !== '%PDF-') throw new Error('sin PDF'); return b; })
      .catch(function (e) { delete offCache[k]; throw e; });
    return offCache[k];
  }
  /* Se ve en la página con pdf.js (Mozilla, Apache 2.0, js/vendor), que solo se carga cuando el bloque se acerca a la pantalla */
  var pjsP = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pjsP) pjsP = new Promise(function (ok, ko) {
      var s = document.createElement('script'); s.src = '/js/vendor/pdf.min.js';
      s.onload = function () { var l = window.pdfjsLib; if (!l) return ko(new Error('pdf.js')); l.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js'; ok(l); };
      s.onerror = function () { pjsP = null; ko(new Error('pdf.js')); }; document.head.appendChild(s);
    });
    return pjsP;
  }
  function loadOff(u) {
    var sec = $('#fx-off', box), doc = $('#fx-off-doc', box); if (!sec || !doc) return;
    var my = mapSeq, done = false;
    var fail = function () { if (!doc.isConnected) return; doc.innerHTML = '<span class="fx-e-na">Ahora mismo el Catastro no responde. Toca aquí para abrir el documento oficial.</span>'; doc.classList.add('is-err'); };
    var go = function () {
      if (done) return; done = true;
      Promise.all([offBytes(u), loadPdfJs()]).then(function (r) {
        if (!doc.isConnected || my !== mapSeq) return;
        return r[1].getDocument({ data: new Uint8Array(r[0].slice(0)), standardFontDataUrl: '/js/vendor/pdfjs-fonts/', isEvalSupported: false }).promise.then(function (pdf) {
          var n = Math.min(pdf.numPages, 4), seq = Promise.resolve(), cvs = [];
          for (var i = 1; i <= n; i++) (function (i) {
            seq = seq.then(function () { return pdf.getPage(i); }).then(function (pg) {
              var v1 = pg.getViewport({ scale: 1 }), want = Math.min(2400, Math.max(1400, (doc.clientWidth || 800) * Math.min(2, window.devicePixelRatio || 1)));
              var vp = pg.getViewport({ scale: want / v1.width }), c = document.createElement('canvas');
              c.width = Math.round(vp.width); c.height = Math.round(vp.height); c.setAttribute('role', 'img');
              c.setAttribute('aria-label', 'Consulta descriptiva y gráfica de datos catastrales, página ' + i);
              cvs.push(c); return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
            });
          })(i);
          return seq.then(function () { if (!doc.isConnected) return; doc.innerHTML = ''; cvs.forEach(function (c) { doc.appendChild(c); }); doc.classList.add('is-ok'); });
        });
      }).catch(fail);
    };
    offBytes(u).catch(function () {});   /* se pide ya, así el PDF de descarga lo tiene listo */
    if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); go(); } }, { rootMargin: '900px 0px' }); io.observe(sec); }
    else go();
  }
  async function buildPdf(u, p, withOfficial) {
    var L = await loadLib(), soft = function (pr) { return pr.catch(function () { return null; }); };
    var offP = withOfficial ? soft(offBytes(u).then(function (b) { return b.slice(0); })) : Promise.resolve(null);
    var logoP = soft(getBytes('/img/logo_header.png', 8000));
    var addr = cAddr(u) || 'Inmueble', muni = tc(u.muni || ''), cpm = [u.cp, muni].filter(Boolean).join(' ');
    var parts = u.multi ? u.cons : [], own = parts.filter(function (c) { return !isCommon(c); });
    var link = location.origin + refUrl(u, p), packs = location.origin + '/packs?ref=' + u.ref;
    var doc = await L.PDFDocument.create();
    doc.setTitle(san('Ficha del inmueble · ' + addr + (p ? ', ' + partWhere(p) : ''))); doc.setAuthor('IberSeeker Visual'); doc.setCreator('iberseeker.com/ficha'); doc.setProducer('IberSeeker Visual'); doc.setLanguage('es-ES');
    var H = await doc.embedFont(L.StandardFonts.Helvetica), HB = await doc.embedFont(L.StandardFonts.HelveticaBold), TR = await doc.embedFont(L.StandardFonts.TimesRoman);
    var C = { green: L.rgb(18 / 255, 63 / 255, 53 / 255), gold: L.rgb(168 / 255, 137 / 255, 95 / 255), ink: L.rgb(19 / 255, 36 / 255, 30 / 255), muted: L.rgb(.42, .42, .40), line: L.rgb(.87, .85, .81), ivory: L.rgb(250 / 255, 248 / 255, 243 / 255), white: L.rgb(1, 1, 1) };
    var W = 595.28, Hh = 841.89, M = 44, CW = W - 2 * M, pg = doc.addPage([W, Hh]), y = Hh - M;
    var txt = function (t, x, yy, font, size, color, maxW) { t = san(t); if (maxW) while (t.length > 3 && font.widthOfTextAtSize(t, size) > maxW) t = t.slice(0, -2).trim() + '…'; pg.drawText(t, { x: x, y: yy, size: size, font: font, color: color || C.ink }); return font.widthOfTextAtSize(t, size); };
    var wrap = function (t, font, size, maxW) { var out = [], line = ''; san(t).split(/\s+/).forEach(function (w) { var tr = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(tr, size) > maxW && line) { out.push(line); line = w; } else line = tr; }); if (line) out.push(line); return out; };
    var spaced = function (t) { return san(t).toUpperCase().split('').join(' ').replace(/   /g, '  '); };
    var linkAt = function (x, yy, w, h, url) {
      var ctx = doc.context, an = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, yy, x + w, yy + h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: L.PDFString.of(url) } }));
      var arr = pg.node.lookup(L.PDFName.of('Annots')); if (arr) arr.push(an); else pg.node.set(L.PDFName.of('Annots'), ctx.obj([an]));
    };
    var hr = function (yy, t) { pg.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness: t || .7, color: C.line }); };
    /* Página «Sol y orientación»: lo mismo que en la web (recuadro, dibujo y barras), en su propia página para que nada se monte */
    var hex = function (h) { return L.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255); };
    var pdfSol = function (sol0, c) {
      var sol = { fachadas: sol0.fachadas.slice().sort(function (a, b) { return a.az - b.az; }), contorno: sol0.contorno, libres: sol0.libres };
      var ds = solDias(c), rows = solRows(sol, c), ori = sol.fachadas.map(function (f) { return DIRL[f.dir]; });
      var oriT = ori.length > 1 ? ori.slice(0, -1).join(', ') + ' y ' + ori[ori.length - 1] : ori[0];
      pageHead('Sol y orientación');
      txt('Sol y orientación', M, y, TR, 24, C.green); y -= 18;
      /* Recuadro de orientación */
      var ml = sol.fachadas.map(function (f) { return [f.dir + ':', ORIM[f.dir]]; });
      var bh2 = 26 + 34 + ml.length * 13 + 22;
      pg.drawRectangle({ x: M, y: y - bh2, width: CW, height: bh2, color: C.green });
      var yy = y - 20; txt(spaced('Orientación del edificio'), M + 18, yy, HB, 6.5, hex('#d9c39a')); yy -= 30;
      txt(oriT.charAt(0).toUpperCase() + oriT.slice(1), M + 18, yy, TR, 26, C.white, CW - 36); yy -= 20;
      ml.forEach(function (r) { var w = txt(r[0], M + 18, yy, HB, 9, hex('#d9c39a')); txt(r[1], M + 18 + w + 4, yy, H, 9, C.white, CW - 40 - w); yy -= 13; });
      txt('La orientación es hacia dónde miran las ventanas que dan al exterior (a la calle o al patio de manzana).', M + 18, yy - 2, H, 7.5, hex('#c9d1cc'), CW - 36);
      y -= bh2 + 16;
      wrap('El sol sale por el este (derecha), pasa por el sur (abajo) y se pone por el oeste (izquierda). En verano hace un recorrido más largo y más alto; en invierno, más corto y bajo. En verde, las fachadas del edificio que dan al exterior.', H, 9, CW)
        .forEach(function (l) { txt(l, M, y, H, 9, C.ink); y -= 12; });
      y -= 10;
      /* Dibujo (mismas medidas que el SVG de la web: 400 × 340, escalado) */
      var dW = 238, s = dW / 400, left = M - 6, topY = y, P = function (vx, vy) { return [left + vx * s, topY - vy * s]; };
      var cx = 200, cy = 170, pt = function (az, r) { return [cx + r * Math.sin(az * Math.PI / 180), cy - r * Math.cos(az * Math.PI / 180)]; };
      var line = function (a, b, col, w) { var A = P(a[0], a[1]), B = P(b[0], b[1]); pg.drawLine({ start: { x: A[0], y: A[1] }, end: { x: B[0], y: B[1] }, thickness: w, color: col, lineCap: L.LineCapStyle ? L.LineCapStyle.Round : undefined }); };
      var poly = function (pts, opt) { pg.drawSvgPath('M' + pts.map(function (q) { return (q[0] * s).toFixed(2) + ' ' + (q[1] * s).toFixed(2); }).join(' L') + (opt.close ? ' Z' : ''), { x: left, y: topY, color: opt.fill, borderColor: opt.stroke, borderWidth: opt.w || 0, borderDashArray: opt.dash }); };
      var c0 = P(cx, cy); pg.drawCircle({ x: c0[0], y: c0[1], size: 134 * s, color: hex('#f5f1e8'), borderColor: C.line, borderWidth: .6 });
      var lab = function (t, vx, vy, font, size, col) { var q = P(vx, vy), w = font.widthOfTextAtSize(san(t), size); txt(t, q[0] - w / 2, q[1], font, size, col); };
      lab('NORTE', 200, 26, HB, 6.5, C.ink); lab('SUR', 200, 327, HB, 6.5, C.ink);
      lab('ESTE', 368, 166, HB, 6.5, C.ink); lab('sale el sol', 368, 181, H, 6, C.muted); lab('OESTE', 32, 166, HB, 6.5, C.ink); lab('se pone', 32, 181, H, 6, C.muted);
      ds.forEach(function (d) {
        if (!d.d.sale) return; var a1 = d.d.sale.az, a2 = d.d.pone.az, pts = [], col = hex(d.col);
        for (var a = a1; a < a2; a += 3) pts.push(pt(a, d.r)); pts.push(pt(a2, d.r));
        poly(pts, { stroke: col, w: (d.k === 'equ' ? 2.4 : 3) * s * 1.6, dash: d.k === 'equ' ? [1.2, 3] : undefined });
        [(a1 + 180) / 2, 180, (180 + a2) / 2].forEach(function (a) { var q = pt(a, d.r), rr = a * Math.PI / 180, tx = Math.cos(rr), ty = Math.sin(rr), nx = -ty, ny = tx;
          poly([[q[0] + tx * 6, q[1] + ty * 6], [q[0] - tx * 3 + nx * 4.5, q[1] - ty * 3 + ny * 4.5], [q[0] - tx * 3 - nx * 4.5, q[1] - ty * 3 - ny * 4.5]], { fill: col, close: true }); });
        var S0 = pt(a1, d.r), E0 = pt(a2, d.r), Sp = P(S0[0], S0[1]), Ep = P(E0[0], E0[1]);
        for (var ri = 0; ri < 8; ri++) { var ra = ri * Math.PI / 4; line([S0[0] + Math.cos(ra) * 9, S0[1] + Math.sin(ra) * 9], [S0[0] + Math.cos(ra) * 12.5, S0[1] + Math.sin(ra) * 12.5], col, .9); }
        pg.drawCircle({ x: Sp[0], y: Sp[1], size: 6.5 * s, color: col, borderColor: C.white, borderWidth: .8 });
        pg.drawCircle({ x: Ep[0], y: Ep[1], size: 5 * s, color: C.white, borderColor: col, borderWidth: 1.1 });
      });
      var all = [].concat.apply([], sol.contorno), xs = all.map(function (q) { return q[0]; }), ys = all.map(function (q) { return q[1]; });
      var mx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, my = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
      var ext = Math.max.apply(null, all.map(function (q) { return Math.hypot(q[0] - mx, q[1] - my); })) || 1, k = 50 / ext;
      var B = function (x, yv) { return [cx + (x - mx) * k, cy - (yv - my) * k]; };
      sol.contorno.forEach(function (r) { poly(r.map(function (q) { return B(q[0], q[1]); }), { fill: hex('#e3e9e5'), stroke: hex('#8aa39a'), w: .5, close: true }); });
      (sol.libres || []).forEach(function (l) { line(B(l[0], l[1]), B(l[2], l[3]), C.green, 2.2); });
      sol.fachadas.forEach(function (f) { var q = pt(f.az, 70); lab(f.dir, q[0], q[1] + 3, HB, 6.5, C.green); });
      /* Leyenda bajo el dibujo */
      var ly = topY - 340 * s - 10;
      ds.forEach(function (d) { var col = hex(d.col); pg.drawCircle({ x: M + 4, y: ly + 3, size: 3, color: col });
        var t1 = d.n + ' (' + d.f + ')', w1 = txt(t1, M + 12, ly, HB, 7.5, C.ink); ly -= 10;
        if (d.d.sale) txt('Sale a las ' + hhmm(d.d.sale.t) + ' y se pone a las ' + hhmm(d.d.pone.t), M + 12, ly, H, 7.5, C.muted, dW - 12); ly -= 13; });
      /* Barras por fachada, a la derecha */
      var bx0 = M + dW + 14, bw0 = W - M - bx0, by0 = topY - 4, X = function (t) { return bx0 + Math.max(0, Math.min(1, (t - 300) / 1080)) * bw0; };
      txt('¿Cuándo le da el sol a cada fachada?', bx0, by0, HB, 9.5, C.ink); by0 -= 16;
      rows.forEach(function (r) {
        txt(spaced(r.row[0]), bx0, by0, HB, 6.5, C.green); by0 -= 13;
        [['Invierno', r.inv, ds[2].d, r.row[1].replace(/^Invierno: /, '')], ['Verano', r.ver, ds[0].d, r.row[2].replace(/^Verano: /, '')]].forEach(function (q) {
          var w1 = txt(q[0], bx0, by0, H, 7.5, C.muted); txt(q[3], bx0 + Math.max(w1 + 6, 42), by0, H, 7.5, C.ink, bw0 - 42); by0 -= 8;
          pg.drawRectangle({ x: bx0, y: by0 - 5, width: bw0, height: 5, color: hex('#e6e8e4') });
          if (q[2].sale) pg.drawRectangle({ x: X(q[2].sale.t), y: by0 - 5, width: X(q[2].pone.t) - X(q[2].sale.t), height: 5, color: hex('#efe4cc') });
          q[1].forEach(function (tr) { pg.drawRectangle({ x: X(tr[0]), y: by0 - 5, width: Math.max(.5, X(tr[1]) - X(tr[0])), height: 5, color: hex('#d49c3a') }); });
          by0 -= 13;
        });
        by0 -= 4;
      });
      [['8 h', 480], ['12 h', 720], ['16 h', 960], ['20 h', 1200]].forEach(function (tk) { var w = H.widthOfTextAtSize(tk[0], 6.5); txt(tk[0], X(tk[1]) - w / 2, by0 + 6, H, 6.5, C.muted); });
      by0 -= 8;
      pg.drawRectangle({ x: bx0, y: by0 - 1, width: 14, height: 5, color: hex('#d49c3a') }); var kw = txt('Sol directo en la fachada', bx0 + 18, by0 - 1, H, 7, C.muted);
      pg.drawRectangle({ x: bx0 + 30 + kw, y: by0 - 1, width: 14, height: 5, color: hex('#efe4cc') }); txt('De día, sin sol directo', bx0 + 48 + kw, by0 - 1, H, 7, C.muted);
      y = Math.min(ly, by0 - 10) - 14;
      var nt = (u && !u.multi ? 'Tu vivienda puede dar a una o a varias de estas fachadas, o solo a un patio. ' : 'Cada vivienda da a una o a varias de estas fachadas, o solo a un patio. ')
        + 'Es el sol teórico, calculado con la forma del edificio en el Catastro: no tiene en cuenta la sombra de los edificios de enfrente, los árboles ni los balcones. Los patios de luces no aparecen. Horas oficiales aproximadas.';
      wrap(nt, H, 7.5, CW).forEach(function (l) { txt(l, M, y, H, 7.5, C.muted); y -= 10; });
    };
    /* Reparto vertical: lo de abajo tiene alto fijo; el mapa ocupa lo que quede (máx. proporción 16:10) */
    var titleL = wrap(addr, TR, 26, CW).slice(0, 2), sub = [p ? partWhere(p) : cLabel(u), cpm].filter(Boolean).join(' · ');
    var below = 20 + 60 + 3 * 34 + 24 + 64 + 40;            /* pie de mapa, superficie, 3 filas de datos, hueco, recuadro, pie de página */
    var top = y - 64 - 34 - titleL.length * 29 - (sub ? 16 : 0) - 14;
    var mh = Math.max(150, Math.min(CW * 0.625, top - M - below)), mw = CW;
    var mapP = Promise.resolve([null, null]);
    if (curMap && curMap.c) { var pw = 1100, ph = Math.round(pw * mh / mw), mu = mapUrls(curMap.c, u, pw, ph); mapP = Promise.all([soft(getBytes(mu.orto, 12000)), soft(getBytes(mu.cat, 12000))]); }
    var got = await Promise.all([logoP, mapP, offP]), lb = got[0], mb = got[1], off = got[2];
    var logo = lb ? await doc.embedPng(lb).catch(function () { return null; }) : null;
    var orto = mb[0] && mb[1] ? await doc.embedJpg(mb[0]).catch(function () { return null; }) : null, over = orto ? await doc.embedPng(mb[1]).catch(function () { return null; }) : null;
    /* Cabecera */
    if (logo) { var lh = 44; pg.drawImage(logo, { x: M, y: y - lh, width: lh * logo.width / logo.height, height: lh }); }
    var e1 = spaced('Ficha del inmueble'), d = new Date(), fecha = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
    txt(e1, W - M - HB.widthOfTextAtSize(e1, 7.5), y - 14, HB, 7.5, C.gold);
    var e2 = san('Datos del Catastro · ' + fecha); txt(e2, W - M - H.widthOfTextAtSize(e2, 8.5), y - 28, H, 8.5, C.muted);
    y -= 64; hr(y, .8); y -= 34;
    /* Dirección */
    titleL.forEach(function (l) { txt(l, M, y, TR, 26, C.green); y -= 29; });
    if (sub) { txt(sub, M, y + 6, H, 11, C.muted, CW); y -= 16; }
    y -= 14;
    /* Mapa */
    if (orto && over) {
      y -= mh; pg.drawImage(orto, { x: M, y: y, width: mw, height: mh }); pg.drawImage(over, { x: M, y: y, width: mw, height: mh });
      pg.drawRectangle({ x: M, y: y, width: mw, height: mh, borderColor: C.line, borderWidth: .8 });
      txt('Parcela marcada en azul · Ortofoto PNOA © Instituto Geográfico Nacional · Cartografía © Dirección General del Catastro', M, y - 11, H, 7, C.muted, CW); y -= 20;
    }
    /* Superficie */
    y -= 16; txt(spaced('Superficie construida'), M, y, HB, 7.5, C.muted); y -= 34;
    var bw = txt(fm(p ? p.m : u.sfc) + ' m²', M, y, TR, 36, C.green);
    var note = p ? 'según el Catastro, sin zonas comunes' : u.multi ? 'edificio completo' : (u.cons || []).map(function (c) { return consName(c.n).toLowerCase() + ' ' + fm(c.m) + ' m²'; }).join(' + ');
    if (note) txt(note, M + bw + 12, y + 4, H, 10, C.muted, CW - bw - 12);
    y -= 22;
    /* Datos (2 columnas) */
    var rows = [
      ['Uso', p ? consName(p.n) : u.multi ? 'Edificio (' + (wholeDesc(parts) || own.length + ' elementos') + ')' : cUso(u.uso)],
      ['Año de construcción', u.ant || '—'],
      ['Planta y puerta', p ? partWhere(p) : u.multi ? 'Todo el edificio' : cWhere(u.pt, u.pu) || '—'],
      ['Referencia catastral', u.ref + (u.multi ? '  (común a todo el edificio)' : '')],
      u.multi ? ['Edificio completo', fm(u.sfc) + ' m² · ' + own.length + ' elementos'] : ['Cuota de participación', u.cpt ? String(u.cpt).replace('.', ',') + ' %' : '—'],
      ['Parcela', (u.parcela ? fm(u.parcela) + ' m²' : '—') + (u.ltp ? ' · ' + u.ltp.replace(/\(division horizontal\)/i, '(división horizontal)').replace(/^Parcela /, '') : '')]
    ];
    var colW = (CW - 24) / 2; hr(y);
    for (var i = 0; i < rows.length; i += 2) {
      [rows[i], rows[i + 1]].forEach(function (r, k) { if (!r) return; var x = M + k * (colW + 24); txt(spaced(r[0]), x, y - 12, HB, 6.5, C.muted); txt(r[1], x, y - 26, H, 10.5, C.ink, colW); });
      y -= 34; hr(y, .5);
    }
    /* Recuadro: ¿Lo vas a anunciar? */
    var bh = 64, by = Math.min(y - 24, M + 40 + 60) - bh; if (by < M + 34) by = M + 34;
    pg.drawRectangle({ x: M, y: by, width: CW, height: bh, color: C.green });
    var cta = san('Ver packs y precios'), cw = HB.widthOfTextAtSize(cta, 10), bx = W - M - cw - 46;
    txt('¿Lo vas a anunciar?', M + 18, by + bh - 25, TR, 16, C.white);
    wrap('Fotos, vídeo, tour 3D, plano y certificado energético, con precio cerrado para este inmueble.', H, 9, bx - M - 36).slice(0, 2).forEach(function (l, k) { txt(l, M + 18, by + bh - 42 - k * 11, H, 9, C.ivory); });
    pg.drawRectangle({ x: bx, y: by + 19, width: cw + 28, height: 26, color: C.gold });
    txt(cta, bx + 14, by + 28, HB, 10, C.white); linkAt(M, by, CW, bh, packs);
    /* Pie */
    var f1 = san('Ficha online: ' + link.replace(/^https?:\/\//, '')); txt(f1, M, M + 14, H, 8, C.green, CW); linkAt(M, M + 11, Math.min(CW, H.widthOfTextAtSize(f1, 8)), 11, link);
    txt('Datos públicos de la Dirección General del Catastro (no protegidos), sin validez legal · IberSeeker Visual · Fotografía, vídeo y dron inmobiliario en Madrid', M, M, H, 6.5, C.muted, CW);
    /* Página 2: El entorno (si ya están los datos; se esperan unos segundos como mucho) */
    var wait = function (pr, ms) { return Promise.race([pr, new Promise(function (r) { setTimeout(function () { r(null); }, ms); })]); };
    var ent = curEnt ? await wait(curEnt.main, 12000) : null, edi = ent && curEnt ? await wait(curEnt.ed, 15000) : null;
    var pageHead = function (label) {
      pg = doc.addPage([W, Hh]); y = Hh - M;
      if (logo) { var lh2 = 30; pg.drawImage(logo, { x: M, y: y - lh2, width: lh2 * logo.width / logo.height, height: lh2 }); }
      var e3 = spaced(label); txt(e3, W - M - HB.widthOfTextAtSize(e3, 7.5), y - 12, HB, 7.5, C.gold);
      var e4 = san([addr, p ? partWhere(p) : ''].filter(Boolean).join(', ')); txt(e4, W - M - Math.min(CW - 120, H.widthOfTextAtSize(e4, 8.5)), y - 25, H, 8.5, C.muted, CW - 120);
      y -= 46; hr(y, .8); y -= 30;
    };
    var foot = function () {
      var src = entSrc(ent).replace(/<[^>]+>/g, '');
      var sl = wrap(src, H, 6.5, CW).slice(0, 5); sl.forEach(function (l, i) { txt(l, M, M + 22 + (sl.length - 1 - i) * 8.5, H, 6.5, C.muted); });
      txt('Datos públicos, sin validez legal · IberSeeker Visual · Fotografía, vídeo y dron inmobiliario en Madrid', M, M, H, 6.5, C.muted, CW);
    };
    if (ent) {
      pageHead('El entorno');
      txt('El entorno', M, y, TR, 24, C.green); y -= 18;
      txt('Lo que hay cerca y cómo es la zona, con datos oficiales. Minutos andando aproximados.', M, y, H, 9.5, C.muted, CW); y -= 24;
      var cw2 = (CW - 24) / 2, rowsE = entRows(ent);
      for (var ci = 0; ci < rowsE.length; ci += 2) {
        var top2 = y, low = y;
        [rowsE[ci], rowsE[ci + 1]].forEach(function (c, k) {
          if (!c) return; var x = M + k * (cw2 + 24), yy = top2;
          txt(spaced(c[0]), x, yy, HB, 6.5, C.muted); yy -= 6; pg.drawLine({ start: { x: x, y: yy }, end: { x: x + cw2, y: yy }, thickness: .6, color: C.line }); yy -= 14;
          if (c[1] === null) { txt('No disponible ahora', x, yy, H, 9.5, C.muted); yy -= 16; }
          else if (!c[1].length) { txt(c[2], x, yy, H, 9.5, C.muted, cw2); yy -= 16; }
          else c[1].forEach(function (r) {
            var mi = r[2] + ' min', mw = HB.widthOfTextAtSize(mi, 9.5);
            txt(r[0], x, yy, H, 10, C.ink, cw2 - mw - 10); txt(mi, x + cw2 - mw, yy, HB, 9.5, C.green);
            if (r[1]) { txt(r[1], x, yy - 11, H, 7.5, C.muted, cw2 - mw - 10); yy -= 25; } else yy -= 16;
          });
          low = Math.min(low, yy);
        });
        y = low - 14;
      }
      var stat = function (title, rows3, cols) {
        txt(spaced(title), M, y, HB, 6.5, C.muted); y -= 6; hr(y, .6); y -= 16;
        var cwS = (CW - (cols - 1) * 16) / cols, yy0 = y, lowS = y;
        rows3.forEach(function (r, i) {
          var x = M + (i % cols) * (cwS + 16), yy = yy0 - Math.floor(i / cols) * 52;
          txt(r[0], x, yy, HB, 7.5, C.muted, cwS); txt(r[1], x, yy - 15, H, 11, C.ink, cwS);
          var nl = r[2] ? wrap(r[2], H, 7.5, cwS).slice(0, 2) : []; nl.forEach(function (l, j) { txt(l, x, yy - 27 - j * 9, H, 7.5, C.muted, cwS); });
          lowS = Math.min(lowS, yy - 34 - Math.max(0, nl.length - 1) * 9);
        });
        y = lowS - 12;
      };
      stat('La zona', (ent.zona ? zonaRows(ent.zona) : []).concat(extraRows(ent, u)), 2);
      if (edi && edi.n) stat('Los edificios de alrededor', edRows(edi, u), 3);
      if (isMad(u)) {   /* Inspección del edificio (ITE / IEE): la explicación y el enlace a la página oficial del portal */
        var itr = await wait(iteFind(u, u.dir), 6000), iw = wrap(ITE_WHAT, H, 7.5, CW), ir = wrap(ITE_RES, H, 7.5, CW), need = 22 + (iw.length + ir.length) * 9.5 + 30;
        /* Si detrás va la página del sol, las fuentes van allí y aquí cabe hasta el margen */
        var solNext = edi && edi.sol && edi.sol.fachadas && edi.sol.fachadas.length && coordCache[String(u.ref || '').slice(0, 14)];
        if (y - need < M + (solNext ? 6 : 76)) pageHead('El entorno');
        txt(spaced('Inspección del edificio (ITE / IEE)'), M, y, HB, 6.5, C.muted); y -= 6; hr(y, .6); y -= 14;
        iw.forEach(function (l) { txt(l, M, y, H, 7.5, C.ink); y -= 9.5; }); y -= 2;
        ir.forEach(function (l) { txt(l, M, y, H, 7.5, C.muted); y -= 9.5; }); y -= 8;
        var lt = itr ? 'Ver el resultado de ' + (itr.same ? 'este edificio' : itr.portal) + ' en el Registro de Edificios del Ayuntamiento de Madrid' : 'Consultarlo en el Registro de Edificios del Ayuntamiento de Madrid (buscar por calle y número)';
        lt = san(lt); var lw = Math.min(CW, HB.widthOfTextAtSize(lt, 8.5));
        txt(lt, M, y, HB, 8.5, C.green, CW); pg.drawLine({ start: { x: M, y: y - 2 }, end: { x: M + lw, y: y - 2 }, thickness: .5, color: C.green });
        linkAt(M, y - 3, lw, 12, itr ? itr.url : ITE_URL); y -= 22;
      }
      var cc = coordCache[String(u.ref || '').slice(0, 14)];
      if (false) stat('Orientación: ' + edi.sol.fachadas.slice().sort(function (a, b) { return a.az - b.az; }).map(function (f) { return DIRL[f.dir]; }).join(', ') + ' · sol en cada fachada (teórico, sin sombras de edificios vecinos)', solRows(edi.sol, cc).map(function (r) { return r.row; }), 2);
      var solOk = edi && edi.sol && edi.sol.fachadas && edi.sol.fachadas.length && cc;
      if (!solOk) foot();
      else { pdfSol(edi.sol, cc); foot(); }
    }
    /* Detrás, el PDF oficial del Catastro */
    var official = false;
    if (off && off.byteLength > 1000 && String.fromCharCode.apply(null, new Uint8Array(off.slice(0, 5))) === '%PDF-') {
      try { var o = await L.PDFDocument.load(off, { ignoreEncryption: true }); (await doc.copyPages(o, o.getPageIndices())).forEach(function (x) { doc.addPage(x); }); official = true; } catch (e) {}
    }
    return { bytes: await doc.save(), official: official };
  }
  function doPdf(btn, withOfficial) {
    var u = cur, p = curPart; if (!u || btn.disabled) return;
    var o = btn.textContent; btn.disabled = true; btn.textContent = 'Preparando el PDF…';
    buildPdf(u, p, withOfficial).then(function (r) {
      saveBlob(r.bytes, fileName(u, p, !r.official));
      btn.textContent = 'PDF descargado';
      if (withOfficial && !r.official) say('El Catastro no ha respondido y el PDF lleva solo nuestra ficha. El oficial lo puedes descargar aparte con «solo el PDF oficial del Catastro».', 'esc');
    }, function () { btn.textContent = 'No se pudo generar'; })
      .then(function () { setTimeout(function () { btn.disabled = false; btn.textContent = o; }, 2200); });
  }
  function copy(t, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = 'Copiado'; setTimeout(function () { btn.textContent = o; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { window.prompt('Copia el texto:', t); });
    else window.prompt('Copia el texto:', t);
  }
  box.addEventListener('click', function (e) {
    /* Mapa: foto aérea o plano del Catastro (el mismo plano que trae el documento oficial del PDF) */
    var mv = e.target.closest('[data-mv]');
    if (mv) {
      var fig = mv.closest('.fx-map'), i = fig && $('.fx-map-i', fig), pl = mv.dataset.mv === 'plano'; if (!i || !curMap) return;
      if (pl && !$('img.plano', i)) { var im = new Image(); im.className = 'plano'; im.alt = 'Plano del Catastro de la parcela'; im.src = curMap.plano; i.insertBefore(im, $('img.parc', i)); }
      i.classList.toggle('is-plano', pl);
      $$('[data-mv]', fig).forEach(function (x) { x.setAttribute('aria-pressed', String(x === mv)); });
      var cap = $('figcaption', fig); if (cap) cap.textContent = pl ? 'Plano del Catastro · parcela marcada en azul · Cartografía © Dirección General del Catastro' : 'Parcela marcada en azul · Ortofoto PNOA © IGN · Cartografía © Catastro';
      return;
    }
    var b = e.target.closest('[data-fx],[data-copy]'); if (!b) return;
    if (b.dataset.copy) return copy(b.dataset.copy, b);
    if (b.dataset.fx === 'pdf') doPdf(b, true);
    else if (b.dataset.fx === 'pdf1') doPdf(b, false);
    else if (b.dataset.fx === 'pick') { selBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); sel.focus({ preventScroll: true }); }
    else if (b.dataset.fx === 'share') {
      /* Móvil: menú de compartir del teléfono; ordenador: copia el enlace */
      var url = location.origin + (cur.bldg ? '/ficha?ref=' + cur.ref + '&ver=edificio' + (cur.portal ? '&portal=' + encodeURIComponent(cur.portal) : '') : refUrl(cur, curPart));
      var title = cur.bldg ? 'El edificio y su barrio: ' + cur.addr : 'Ficha del inmueble: ' + ([cAddr(cur), curPart ? partWhere(curPart) : cLabel(cur)].filter(Boolean).join(', '));
      if (navigator.share && matchMedia('(pointer: coarse)').matches) navigator.share({ title: title, text: title, url: url }).catch(function () {});
      else { var o = b.textContent; var ok = function () { b.textContent = 'Enlace copiado'; setTimeout(function () { b.textContent = o; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { window.prompt('Copia el enlace:', url); }); else window.prompt('Copia el enlace:', url); }
    }
  });
  /* Edificio sin división horizontal: elegir el piso */
  box.addEventListener('change', function (e) {
    if (e.target.id !== 'fx-part' || !cur) return;
    var k = e.target.value, p = k ? (cur.cons || []).filter(function (c) { return pKey(c) === k; })[0] : null;
    var y0 = scrollY; render(cur, p || null); scrollTo(0, y0); var s = $('#fx-part'); if (s) s.focus({ preventScroll: true });
  });

  /* Enlace compartido: /ficha?ref=… */
  var pre = (location.search.match(/[?&]ref=([0-9A-Za-z]{14}(?:[0-9A-Za-z]{6})?)\b/) || [])[1];
  preP = (location.search.match(/[?&]p=([^&#]*)/) || [])[1] || ''; try { preP = decodeURIComponent(preP); } catch (e) { preP = ''; }
  if (pre) { $('#fx-ref').value = pre.toUpperCase(); $('#fx-ref-f').dispatchEvent(new Event('submit', { cancelable: true })); }
  /* Desde la franja de Inicio: /ficha?q=… (referencia → ficha directa; dirección → sugerencias para elegir el portal) */
  var qq = (location.search.match(/[?&]q=([^&#]*)/) || [])[1];
  if (qq && !pre) {
    qq = decodeURIComponent(qq.replace(/\+/g, ' ')).trim();
    var asRef = qq.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (/^[0-9A-Z]{20}$/.test(asRef) || (/^[0-9A-Z]{14}$/.test(asRef) && !/\s/.test(qq))) { $('#fx-ref').value = asRef; $('#fx-ref-f').dispatchEvent(new Event('submit', { cancelable: true })); }
    else if (qq) { inp.value = qq; inp.focus(); inp.dispatchEvent(new Event('input', { bubbles: true })); }
  }
})();
