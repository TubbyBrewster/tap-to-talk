// Backup and restore (PIN). A backup is one file with every button, photo and voice setting.
// It never includes the PIN. It only leaves the tablet if a grown-up copies it.
const BACKUP_KIND = 'tap-to-talk-backup';
const BACKUP_FORMAT = 1;

const niceDate = t => new Date(t).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });
function backupStatus() {
  const made = load('backedUp', 0);
  const changed = load('changed', 0);
  if (!made) return changed ? 'Not backed up yet.' : '';
  return changed > made ? `Buttons have changed since the last backup on ${niceDate(made)}.` : `Backed up on ${niceDate(made)}.`;
}
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const buttonCount = l => Object.values(l).reduce((n, s) => n + Object.keys(s.buttons).length, 0);

function backupPage() {
  mount(page('Backup and restore', menu,
    h('p', {}, 'A backup saves every button and photo into one file. Copy that file to a computer, so it is safe if the tablet is lost or broken.'),
    h('p', { className: 'label' }, backupStatus() || 'Nothing has been changed yet.'),
    h('div', { className: 'stack' },
      button('Make a backup', () => makeBackup(), 'main-choice'),
      button('Restore from a backup', chooseBackup))));
}

const toDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});
async function makeBackup(next = backupPage) {
  message('Making the backup', 'Please wait.');
  try {
    if (!layoutSafe) throw new Error('The saved buttons could not be read');
    const now = new Date();
    const photos = {};
    for (const p of await store.getPhotos()) photos[p.id] = await toDataUrl(p.blob);
    const text = JSON.stringify({
      kind: BACKUP_KIND, format: BACKUP_FORMAT, made: now.toISOString(), version: VERSION,
      settings: { voice: load('voice', ''), rate: load('rate', 1), return: load('return', true) }, layout, photos
    });
    const checked = await readBackup(text); // make sure the file could really be restored
    const stamp = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', '-').replace(':', '');
    const name = `tap-to-talk-backup-${stamp}.json`;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = h('a', { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    save('backedUp', now.getTime());
    message('Backup made', `${name} has ${count(buttonCount(checked.layout), 'button')} and ${count(checked.photos.length, 'photo')}. Look for it in the tablet's Downloads folder, then copy it to a computer. It contains your photos, so keep it private.`,
      button('OK', next, 'main-choice'));
  } catch (e) {
    problem('Backup', e);
    message('The backup was not made', 'Nothing has been changed. Please try again. Details are under Version and problems.', button('OK', backupPage));
  }
}

// Reads a backup strictly. Anything unexpected stops the restore before it touches the saved buttons.
async function readBackup(text) {
  const bad = why => { throw new Error(`Backup file: ${why}`); };
  const isObject = x => x && typeof x === 'object' && !Array.isArray(x);
  let data;
  try { data = JSON.parse(text); } catch { bad('it is damaged or is not a backup'); }
  if (!isObject(data) || data.kind !== BACKUP_KIND) bad('it is not a Tap to talk backup');
  if (data.format !== BACKUP_FORMAT) bad('it was made by a newer version of the app');
  if (!isObject(data.layout) || !isObject(data.photos) || !isObject(data.layout.main)) bad('parts are missing');
  const ids = Object.keys(data.layout);
  const clean = {};
  const used = new Set();
  for (const id of ids) {
    const s = data.layout[id];
    if (!/^[\w-]{1,40}$/.test(id) || id === '__proto__' || !isObject(s) || typeof s.name !== 'string' || !isObject(s.buttons)) bad('a screen is damaged');
    const buttons = {};
    for (const [place, b] of Object.entries(s.buttons)) {
      const i = Number(place);
      if (!/^\d+$/.test(place) || i > 14 || (id !== 'main' && i === HOME_PLACE)) bad('a button is in the wrong place');
      if (!isObject(b) || typeof b.word !== 'string' || !b.word.trim() || b.word.length > WORD_LIMIT) bad('a word is damaged');
      const button = { word: b.word };
      if (b.photo) {
        if (typeof b.photo !== 'string' || !Object.hasOwn(data.photos, b.photo)) bad('a photo is missing');
        button.photo = b.photo;
        used.add(b.photo);
      } else if (typeof b.picture === 'string' && b.picture && b.picture.length <= 16) button.picture = b.picture;
      else bad('a picture is missing');
      if (b.opens) {
        if (id !== 'main' || b.opens === 'main' || !ids.includes(b.opens)) bad('a button opens a missing screen');
        button.opens = b.opens;
      }
      buttons[i] = button;
    }
    clean[id] = { name: s.name.slice(0, 40), buttons };
    if (/^#[0-9a-f]{6}$/i.test(s.colour)) clean[id].colour = s.colour;
  }
  const photos = [];
  for (const id of used) {
    const url = data.photos[id];
    if (typeof url !== 'string' || !url.startsWith('data:image/jpeg;base64,')) bad('a photo is damaged');
    try {
      const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      (await createImageBitmap(blob)).close();
      photos.push({ id, blob });
    } catch { bad('a photo is damaged'); }
  }
  const made = Date.parse(data.made);
  const s = isObject(data.settings) ? data.settings : {};
  return {
    layout: clean, photos, made: Number.isNaN(made) ? null : made,
    settings: { voice: typeof s.voice === 'string' ? s.voice : '', rate: [0.8, 1, 1.2].includes(s.rate) ? s.rate : 1, return: s.return !== false }
  };
}

function chooseBackup() {
  const input = h('input', { type: 'file' });
  input.onchange = async () => { if (input.files[0]) await openBackup(input.files[0]); };
  input.click();
}
async function openBackup(file) {
  message('Checking the backup', 'Please wait.');
  try {
    const b = await readBackup(await file.text());
    confirmRestore(b);
  } catch (e) {
    problem('Restore', e);
    message('That file cannot be used', `${e.message}. Nothing has been changed.`, button('OK', backupPage));
  }
}
function confirmRestore(b) {
  message('Restore this backup?',
    `It was made on ${b.made ? niceDate(b.made) : 'an unknown date'} and has ${count(buttonCount(b.layout), 'button')} and ${count(b.photos.length, 'photo')}. Every button and photo in the app now will be replaced. Your PIN stays the same.`,
    button('Back up what is here now first', () => makeBackup(() => confirmRestore(b))),
    button('Yes, replace everything', () => restore(b), 'danger'),
    button('No, go back', backupPage));
}
async function restore(b) {
  if (saving) return;
  saving = true;
  message('Restoring', 'Please wait.');
  try {
    await store.replaceAll(b.layout, b.photos);
    layout = b.layout;
    layoutSafe = true;
    photoUrls.forEach(u => URL.revokeObjectURL(u));
    photoUrls.clear();
    for (const [k, v] of Object.entries(b.settings)) save(k, v);
    save('changed', b.made || Date.now());
    save('backedUp', b.made || 0);
    show('main');
    message('Restored', `${count(buttonCount(layout), 'button')} and ${count(b.photos.length, 'photo')} are back.`, button('Done', closeGrownups, 'main-choice'));
  } catch (e) {
    problem('Restore', e);
    message('The backup was not restored', 'The buttons have been left as they were. Details are under Version and problems.', button('OK', backupPage));
  } finally { saving = false; }
}
