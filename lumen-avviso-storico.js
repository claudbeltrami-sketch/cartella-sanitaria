(() => {
  'use strict';

  const bar = document.getElementById('lumenWorkerIdentity');
  if (!bar) return;

  // Keep the private index outside the clinical storage and backup namespace.
  const storageKey = 'private-lumen-visit-index-v1';
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '')
    .toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
  let index = new Map();
  let currentKey = '';

  function buildIndex(payload) {
    if (payload?.tipo !== 'lumen-indice-storico-v1' || !Array.isArray(payload.visite)) {
      throw new Error('Seleziona un indice storico LUMEN in formato JSON.');
    }
    const result = new Map();
    for (const row of payload.visite) {
      if (!['nominativo', 'data', 'committente', 'datore', 'sede', 'nota'].every(
        field => typeof row?.[field] === 'string'
      ) || !normalize(row.nominativo) || (row.data && !/^\d{4}-\d{2}-\d{2}$/.test(row.data))) {
        throw new Error('Il file contiene una riga non valida.');
      }
      const key = normalize(row.nominativo);
      if (!result.has(key)) result.set(key, []);
      result.get(key).push(row);
    }
    for (const rows of result.values()) rows.sort((a, b) => b.data.localeCompare(a.data));
    return result;
  }

  const badge = document.createElement('button');
  badge.type = 'button';
  badge.hidden = true;
  badge.setAttribute('aria-haspopup', 'dialog');
  bar.append(badge);

  const dialog = document.createElement('dialog');
  dialog.id = 'lumenHistoryDialog';
  dialog.setAttribute('aria-label', 'Storico visite');
  dialog.innerHTML = '<h2>Storico visite</h2><p data-summary></p><ul></ul>'
    + '<p data-status role="status"></p><button type="button" data-import>Carica indice storico</button> '
    + '<button type="button" data-close>Chiudi</button>';
  document.body.append(dialog);
  const summary = dialog.querySelector('[data-summary]');
  const status = dialog.querySelector('[data-status]');
  const list = dialog.querySelector('ul');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  dialog.append(input);

  function markListMatches() {
    for (const row of document.querySelectorAll('#workersBody > tr')) {
      const [, state, surname, given] = row.cells;
      if (!state || !surname || !given) continue;
      state.querySelector('[data-history-count]')?.remove();
      if (!surname.textContent.trim() || !given.textContent.trim()) continue;
      const count = index.get(normalize(surname.textContent + given.textContent))?.length;
      if (!count) continue;
      const marker = document.createElement('strong');
      marker.dataset.historyCount = String(count);
      marker.style.display = 'block';
      marker.style.color = '#16487a';
      marker.textContent = 'Storico · ' + count + (count === 1 ? ' riscontro' : ' riscontri');
      marker.title = 'Possibili visite precedenti. Apri la cartella per verificare.';
      state.append(marker);
    }
  }

  function refresh() {
    const surname = document.getElementById('cognome').value.trim();
    const givenName = document.getElementById('nome').value.trim();
    const key = surname && givenName ? normalize(surname + givenName) : '';
    if (key !== currentKey && dialog.open) dialog.close();
    currentKey = key;
    const matches = index.get(key) ?? [];
    badge.hidden = index.size > 0 && matches.length === 0;
    badge.textContent = index.size ? `Storico · ${matches.length} riscontri` : 'Carica indice storico';
  }

  function showMatches() {
    const matches = index.get(currentKey) ?? [];
    summary.textContent = index.size
      ? 'Possibili visite precedenti · Identità da verificare'
      : 'Carica il file JSON dell’indice storico su questo dispositivo.';
    list.replaceChildren();
    for (const row of matches) {
      const item = document.createElement('li');
      const date = row.data ? row.data.split('-').reverse().join('/') : 'Data da verificare';
      let note = row.nota;
      const reference = /^Giudizio storico: (?:Non idoneo|Idoneo con )/i.test(note)
        && note.match(/ · Certificato originale \(Gmail\): (.+)$/u);
      let certificate;
      let gmailSearch;
      if (reference) {
        const parts = reference[1].split(' — ');
        const address = parts[1]?.split(' · ')[0];
        try {
          const url = new URL(address);
          if (url.origin === 'https://mail.google.com' && url.pathname.startsWith('/mail/') &&
              /^#all\/[0-9a-f]+$/i.test(url.hash) && !url.username && !url.password) {
            certificate = url.href;
            const sent = parts[0].match(/^(\d{2})\/(\d{2})\/(\d{4}), pag\./);
            if (sent && row.committente.toLowerCase() === 'sermolab') {
              const [, day, month, year] = sent;
              const start = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
              const end = new Date(start.getTime() + 86400000);
              const format = date => date.toISOString().slice(0, 10).replaceAll('-', '/');
              gmailSearch = `in:sent to:sermolab.medicinadellavoro@gmail.com has:attachment after:${format(start)} before:${format(end)}`;
            }
            note = note.slice(0, reference.index) + ' · Certificato originale: ' + parts[0];
          }
        } catch {
          // Keep the original note readable if the reference cannot be opened.
        }
      }
      item.textContent = [date, row.committente, row.datore, row.sede, note].filter(Boolean).join(' · ');
      if (certificate) {
        const link = document.createElement('a');
        link.href = certificate;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Apri certificato in Gmail';
        item.append(document.createElement('br'), link);
        if (gmailSearch && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
          const search = document.createElement('button');
          search.type = 'button';
          search.textContent = 'Copia ricerca Gmail';
          search.addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(gmailSearch);
              status.textContent = 'Ricerca copiata. Incollala nella barra Cerca dell’app Gmail.';
            } catch {
              status.textContent = 'Copia questa ricerca in Gmail: ' + gmailSearch;
            }
          });
          item.append(document.createElement('br'), search);
        }
      }
      list.append(item);
    }
  }

  badge.addEventListener('click', () => {
    status.textContent = '';
    showMatches();
    dialog.showModal();
  });
  dialog.querySelector('[data-import]').addEventListener('click', () => input.click());
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      const replacement = buildIndex(payload);
      localStorage.setItem(storageKey, JSON.stringify(payload));
      index = replacement;
      markListMatches();
      refresh();
      showMatches();
      status.textContent = 'Indice caricato su questo dispositivo.';
    } catch (error) {
      status.textContent = 'Caricamento non riuscito. ' + error.message;
    } finally {
      input.value = '';
    }
  });

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) index = buildIndex(JSON.parse(saved));
  } catch {
    // An unavailable or invalid local index can be loaded again from the dialog.
  }
  document.addEventListener('lumen:lista-rendered', markListMatches);
  markListMatches();
  bar.addEventListener('lumen:worker-name', refresh);
  refresh();
})();
