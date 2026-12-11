/* Ficha del inmueble: abre en el navegador el PDF «Consulta descriptiva y gráfica» de la Sede del Catastro.
   El Catastro lo sirve como descarga (Content-Disposition: attachment); aquí se reenvía igual pero «inline», para verlo
   antes de descargarlo (con &dl=1 se fuerza la descarga). Son datos catastrales no protegidos (sin titular ni valor). Si algo falla, redirige al enlace original. */
module.exports = async function (req, res) {
  var q = req.query || {};
  var ref = String(q.ref || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  var del = String(q.del || '').replace(/\D/g, '').slice(0, 2);
  var mun = String(q.mun || '').replace(/\D/g, '').slice(0, 3);
  if (!/^[0-9A-Z]{20}$/.test(ref) || !del || !mun) { res.statusCode = 400; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Referencia catastral no válida'); return; }
  var url = 'https://www1.sedecatastro.gob.es/CYCBienInmueble/SECImprimirCroquisYDatos.aspx?del=' + del + '&mun=' + mun + '&refcat=' + ref;
  try {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 12000);
    var r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; IberSeeker-ficha)' } });
    clearTimeout(t);
    var type = r.headers.get('content-type') || '';
    if (!r.ok || type.indexOf('pdf') < 0) throw new Error('Respuesta sin PDF: ' + r.status + ' ' + type);
    var buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', (q.dl === '1' ? 'attachment' : 'inline') + '; filename="Catastro_' + ref + '.pdf"');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(buf);
  } catch (e) {
    res.statusCode = 302; res.setHeader('Location', url); res.end();
  }
};
