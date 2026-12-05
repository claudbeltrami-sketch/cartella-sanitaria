'use strict';
const input = document.getElementById('backup');
const output = document.getElementById('esito');
const signature = 'firma_lavoratore_png';

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}
function sameDocument(left, right) {
  const clean = data => {
    const fields = {...data};
    delete fields[signature];
    return JSON.stringify(ordered(fields));
  };
  return clean(left) === clean(right);
}
async function loadSources(file) {
  const packet = JSON.parse(await file.text());
  const rows = packet?.contenuto?.cartelle;
  if (packet.tipo !== 'BELTRAMI_BACKUP_LEGGERO_V2' || packet.versione !== 2 ||
      packet.lumen_prova || !Array.isArray(rows) || !rows.length) throw Error('Seleziona un backup leggero LUMEN.');
  const sources = new Map(), checked = new Set();
  for (const row of rows) {
    if (!row?.id || !row.data || sources.has(row.id)) throw Error('Cartelle del backup non valide o duplicate.');
    sources.set(row.id, row);
    for (const data of [row.data, ...(row.history || []).map(h => h.data)]) {
      const src = data?.[signature];
      if (!src || checked.has(src)) continue;
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(src)) throw Error('Formato della firma non valido.');
      const image = new Image();
      image.src = src;
      await image.decode();
      checked.add(src);
    }
  }
  return sources;
}
function openArchive() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('beltrami_cartelle_db_v1');
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => reject(Error('Archivio assente in questo browser. Apri questa pagina nel Chrome in cui usi LUMEN.'));
    request.onsuccess = () => resolve(request.result);
  });
}
function reconcile(db, sources, verify) {
  const counts = {checked:0, available:0, restored:0, skipped:0, history:0};
  return new Promise((resolve, reject) => {
    const tx = db.transaction('cartelle', verify ? 'readonly' : 'readwrite');
    const req = tx.objectStore('cartelle').openCursor();
    let failure;
    tx.onabort = () => reject(failure || tx.error || Error('Scrittura interrotta.'));
    tx.oncomplete = () => resolve(counts);
    req.onsuccess = () => {
      try {
        const cursor = req.result;
        if (!cursor) return;
        const row = cursor.value, source = sources.get(row.id);
        counts.checked++;
        let changed = false;
        function match(data, original, historical) {
          if (!original?.[signature]) return;
          const day = original.data_giudizio || original.data_cartella || '';
          if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !original.cognome || !original.nome ||
              !(original.codice_fiscale || original.data_nascita) || !sameDocument(data, original) ||
              (data[signature] && data[signature] !== original[signature])) {
            counts.skipped++;
            return;
          }
          if (data[signature] === original[signature]) {
            if (!historical) counts.available++;
            return;
          }
          if (verify) throw Error('Verifica di rilettura della firma non riuscita.');
          data[signature] = original[signature];
          changed = true;
          if (historical) counts.history++; else counts.restored++;
        }
        if (source) {
          match(row.data, source.data, false);
          for (const h of row.history || []) {
            if (!h.savedAt) continue;
            const versions = (source.history || []).filter(v => v.savedAt === h.savedAt);
            if (versions.length === 1) match(h.data, versions[0].data, true);
          }
        }
        if (changed) cursor.update(row);
        cursor.continue();
      } catch (error) { failure = error; tx.abort(); }
    };
  });
}
input.onchange = async () => {
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  output.textContent = 'Controllo del backup e delle firme in corso…';
  let db;
  try {
    const sources = await loadSources(file);
    db = await openArchive();
    const update = await reconcile(db, sources, false);
    const readback = await reconcile(db, sources, true);
    output.textContent = 'Cartelle locali controllate: ' + readback.checked +
      '\nFirme correnti corrispondenti al backup e rilette: ' + readback.available +
      '\nFirme recuperate adesso: ' + update.restored +
      '\nFirme recuperate nelle revisioni storiche: ' + update.history +
      '\nVersioni con dati o firme differenti: ' + readback.skipped;
  } catch (error) { output.textContent = 'Recupero non verificato. ' + error.message; }
  finally { if (db) db.close(); input.disabled = false; input.value = ''; }
};
