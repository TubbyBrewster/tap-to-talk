// The grown-up area. Hold the gear to open it.
// Without the PIN: add a button to any screen except the main page.
// With the PIN: everything else. The PIN has to be entered again each time the area is opened.
const PHOTO_SIZE = 640;
const WORD_LIMIT = 24;
const PIN_TRIES = 5;
const PIN_WAIT = 60000;
const PICTURES = [...new Intl.Segmenter().segment(
  '🥤💧🥛☕🧃🍞🥪🍕🍟🍔🌭🍝🍚🍗🥣🍳🧀🍎🍌🍇🍓🍊🥕🍪🍰🍫🍦🍬🍽️🚽🚿🛁🧼🪥👕👖👟🧥🛏️🛋️📺📱🎵🎮📖🖍️🧸⚽🏊🚶🚗🚌🏫🏠🏞️🛒🌳🐶🐱🐴☀️🌧️👩👨👵👴👧👦👪🙂😀😢😡😴😨🤒🤕❤️👍👎✋❓⭐'
)].map(s => s.segment);

const box = $('grownups');
let unlocked = false;
let stream = null;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') || k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...children.filter(c => c != null));
  return el;
}
const button = (text, onclick, className = '') => h('button', { type: 'button', className, onclick }, text);
function page(title, back, ...children) {
  return h('div', { className: 'page' },
    h('div', { className: 'bar' },
      back ? button('‹ Back', back, 'quiet') : h('span'), h('h2', {}, title), button('Close', closeGrownups, 'quiet')),
    ...children);
}
function mount(node) { stopCamera(); box.replaceChildren(node); box.scrollTop = 0; }
function message(title, text, ...buttons) {
  mount(page(title, null, h('p', {}, text), h('div', { className: 'stack' }, ...buttons)));
}

// Opening and closing
let holdTimer;
function stopHold() { clearTimeout(holdTimer); document.body.classList.remove('holding'); }
$('gear').addEventListener('pointerdown', () => {
  stopHold();
  document.body.classList.add('holding');
  holdTimer = setTimeout(openGrownups, HOLD_GEAR);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach(n => $('gear').addEventListener(n, stopHold));

function openGrownups() {
  stopHold();
  unlocked = false;
  menu();
  if (!box.open) box.showModal();
}
function closeGrownups() { if (box.open) box.close(); }
box.addEventListener('close', () => { stopCamera(); unlocked = false; box.replaceChildren(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });

function menu() {
  mount(page('Grown-ups', null, h('div', { className: 'stack' },
    button('Add a button', () => buttonForm({ screen: current === 'main' ? null : current }), 'main-choice'),
    button('Change or move buttons 🔒', () => withPin(changeScreen)),
    button('Voice and settings 🔒', () => withPin(settings)),
    button('Backup and restore 🔒', () => withPin(backupPage)),
    button('Version and problems', about)), h('p', { className: 'status' }, backupStatus())));
}

// PIN. This stops accidents and curious fingers. It is not strong security.
async function scramble(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 200000 }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function keypad(title, text, back, onPin) {
  let digits = '';
  let busy = false;
  const dots = h('p', { className: 'dots', role: 'status' });
  const note = h('p', { className: 'note', role: 'alert' });
  const draw = () => {
    dots.textContent = '●'.repeat(digits.length) + '○'.repeat(4 - digits.length);
    dots.setAttribute('aria-label', `${digits.length} of 4 numbers entered`);
  };
  const press = async d => {
    if (busy) return;
    note.textContent = '';
    digits = d === '⌫' ? digits.slice(0, -1) : digits + d;
    draw();
    if (digits.length < 4) return;
    busy = true;
    const pin = digits;
    digits = '';
    try { note.textContent = (await onPin(pin)) || ''; } catch (e) { problem('PIN', e); note.textContent = 'That did not work. Please try again.'; }
    busy = false;
    draw();
  };
  draw();
  mount(page(title, back, h('p', {}, text), dots, note, h('div', { className: 'keypad' },
    ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(d =>
      d ? h('button', { type: 'button', 'aria-label': d === '⌫' ? 'Delete' : d, onclick: () => press(d) }, d) : h('span')))));
}
function withPin(next, back = menu) {
  if (unlocked) return next();
  const saved = load('pin', null);
  if (!saved) return newPin(next, back);
  keypad('Enter the PIN', 'This part needs the PIN.', back, async pin => {
    const tries = load('pinTries', { count: 0, until: 0 });
    const wait = Math.min(tries.until - Date.now(), PIN_WAIT);
    if (wait > 0) return `Too many tries. Please wait ${Math.ceil(wait / 1000)} seconds.`;
    if (await scramble(pin, saved.salt) === saved.hash) {
      save('pinTries', { count: 0, until: 0 });
      unlocked = true;
      next();
      return;
    }
    const count = tries.count + 1;
    save('pinTries', count >= PIN_TRIES ? { count: 0, until: Date.now() + PIN_WAIT } : { count, until: 0 });
    return 'That is not the PIN.';
  });
}
function newPin(next, back) {
  keypad('Choose a PIN', 'Choose 4 numbers. Write them down somewhere safe, because the PIN cannot be looked up later.', back, first => {
    keypad('Type it again', 'Type the same 4 numbers again.', () => newPin(next, back), async second => {
      if (second !== first) return 'Those did not match. Try again, or go back to start over.';
      const salt = crypto.randomUUID();
      const pin = { salt, hash: await scramble(first, salt) };
      save('pin', pin);
      if (load('pin', null)?.hash !== pin.hash) return 'The PIN could not be saved.';
      unlocked = true;
      next();
    });
  });
}

// Screens and places
const isFree = (screen, i) => !layout[screen].buttons[i] && !(screen !== 'main' && i === HOME_PLACE);
const firstFree = screen => Array.from({ length: 15 }, (_, i) => i).find(i => isFree(screen, i));
function chooseScreen(title, back, onPick) {
  mount(page(title, back, h('div', { className: 'choices' },
    ...Object.entries(layout).map(([id, s]) => button(s.name, () => onPick(id))))));
}
function choosePlace(title, text, screen, free, back, onPick) {
  const places = Array.from({ length: 15 }, (_, i) => {
    const b = layout[screen].buttons[i];
    const home = screen !== 'main' && i === HOME_PLACE;
    const el = h('button', {
      type: 'button', disabled: free ? !isFree(screen, i) : !b,
      'aria-label': home ? 'Home' : b ? b.word : `Blank space ${i + 1}`, onclick: () => onPick(i)
    });
    if (b) el.append(makePicture(b), h('span', {}, b.word));
    else el.append(home ? 'Home' : free ? '＋' : '');
    return el;
  });
  mount(page(title, back, h('p', {}, text), h('div', { className: 'mini' }, ...places)));
}

// Saving. The screen only changes once the tablet says the change is safely stored.
let saving = false;
async function commit(change, photo, goTo, place) {
  if (saving) return;
  saving = true;
  try {
    if (!layoutSafe) throw new Error('The saved buttons could not be read, so nothing was changed');
    const next = structuredClone(layout);
    change(next);
    await store.saveLayout(next, photo);
    layout = next;
    save('changed', Date.now());
    closeGrownups();
    show(goTo);
    const el = $('grid').children[place]?.firstElementChild;
    if (el) { el.classList.add('tapped'); setTimeout(() => el.classList.remove('tapped'), 1500); }
  } catch (e) {
    problem('Saving', e);
    message('Not saved', 'The change could not be saved, so nothing has changed. Please try again. Details are under Version and problems.', button('OK', menu));
  } finally { saving = false; }
}

// Add a button, or change the word and picture of one
function buttonForm({ screen, edit }) {
  const old = edit && layout[edit.screen].buttons[edit.place];
  const draft = old ? { ...old } : { word: '', picture: '', photo: null };
  let blob = null;
  let blobUrl = null;
  const preview = h('div', { className: 'preview' });
  const note = h('p', { className: 'note', role: 'alert' });
  const word = h('input', { type: 'text', id: 'word', maxLength: WORD_LIMIT, autocomplete: 'off', value: draft.word, enterKeyHint: 'done' });
  word.onkeydown = e => { if (e.key === 'Enter') word.blur(); };
  const cleanWord = () => word.value.trim().replace(/\s+/g, ' ');

  const drawPreview = () => preview.replaceChildren(
    blob ? h('img', { src: blobUrl, alt: 'The photo for this button', className: 'photo' })
      : draft.photo || draft.picture ? makePicture(draft) : h('span', { className: 'hint' }, 'No picture yet'));
  const usePhoto = b => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blob = b; blobUrl = URL.createObjectURL(b);
    draft.photo = null; draft.picture = '';
    note.textContent = '';
    drawPreview();
  };
  const back = () => mount(form);

  const screens = h('div', { className: 'choices' });
  const drawScreens = () => screens.replaceChildren(...Object.entries(layout).map(([id, s]) =>
    h('button', { type: 'button', className: id === screen ? 'chosen' : '', 'aria-pressed': String(id === screen), onclick: () => {
      const pick = () => { screen = id; note.textContent = ''; drawScreens(); back(); };
      if (id === 'main') withPin(pick, back); else pick();
    } }, s.name + (id === 'main' && !unlocked ? ' 🔒' : ''))));

  const finished = () => {
    const b = { ...draft, word: cleanWord() };
    const photo = blob ? { id: crypto.randomUUID(), blob } : null;
    if (photo) b.photo = photo.id;
    if (!b.photo) delete b.photo;
    return [b, photo];
  };
  const onSave = () => {
    if (!blob && !draft.photo && !draft.picture) { note.textContent = 'Please add a picture first.'; return; }
    if (!cleanWord()) { note.textContent = 'Please type the word first.'; word.focus(); return; }
    const [b, photo] = finished();
    if (edit) return commit(l => { l[edit.screen].buttons[edit.place] = b; }, photo, edit.screen, edit.place);
    if (!screen) { note.textContent = 'Please choose a screen first.'; return; }
    const place = firstFree(screen);
    if (place !== undefined) return commit(l => { l[screen].buttons[place] = b; }, photo, screen, place);
    message(`${layout[screen].name} is full`, 'Put it on another screen, or replace a button.',
      button('Put it on another screen', () => { note.textContent = `${layout[screen].name} is full. Choose another screen.`; back(); }),
      button('Replace a button 🔒', () => withPin(() => replace(b, photo), back)));
  };
  const replace = (b, photo) => choosePlace('Replace which button?', `"${b.word}" will take its place.`, screen, false, back, i => {
    const gone = layout[screen].buttons[i];
    if (gone.opens) return message('That one cannot be replaced', `"${gone.word}" opens another screen.`, button('Choose another', () => replace(b, photo)));
    message(`Replace "${gone.word}"?`, `"${gone.word}" will be removed from ${layout[screen].name} and "${b.word}" will be there instead.`,
      button('Yes, replace it', () => commit(l => { l[screen].buttons[i] = b; }, photo, screen, i), 'danger'),
      button('No, go back', () => replace(b, photo)));
  });

  const form = page(edit ? `Change "${old.word}"` : 'Add a button', edit ? () => buttonActions(edit.screen, edit.place) : menu,
    h('div', { className: 'form' },
      h('div', { className: 'stack' }, preview,
        button('Take a photo', () => camera(back, b => { usePhoto(b); back(); })),
        button('Choose a photo', () => pickFile(usePhoto, () => { note.textContent = 'That photo could not be opened.'; })),
        button('Use a drawing', () => choosePicture(back, p => {
          blob = null; draft.photo = null; draft.picture = p; note.textContent = ''; drawPreview(); back();
        }))),
      h('div', { className: 'stack' },
        h('label', { htmlFor: 'word' }, 'Word or short phrase'), word,
        button('Hear it', () => { if (cleanWord()) speak(cleanWord()); }),
        edit ? null : h('p', { className: 'label' }, 'Which screen?'), edit ? null : screens,
        note, button('Save', onSave, 'main-choice'))));
  drawPreview();
  drawScreens();
  mount(form);
}
function choosePicture(back, onPick) {
  mount(page('Choose a drawing', back, h('div', { className: 'pictures' },
    ...PICTURES.map(p => button(p, () => onPick(p))))));
}

// Photos: cut square and made smaller. Redrawing them also drops hidden details such as location.
function square(source, width, height) {
  const side = Math.min(width, height);
  const size = Math.min(side, PHOTO_SIZE);
  const c = h('canvas', { width: size, height: size });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('Photo not made')), 'image/jpeg', 0.85));
}
function stopCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
}
async function camera(back, onPhoto) {
  const video = h('video', { playsInline: true, muted: true });
  const take = h('button', { type: 'button', className: 'main-choice', disabled: true }, 'Take photo');
  const view = page('Take a photo', back, h('div', { className: 'camera' }, video, take));
  mount(view);
  take.onclick = async () => {
    take.disabled = true;
    try { onPhoto(await square(video, video.videoWidth, video.videoHeight)); } catch (e) { problem('Photo', e); take.disabled = false; }
  };
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } });
    if (!view.isConnected) { s.getTracks().forEach(t => t.stop()); return; } // closed while starting
    stream = s;
    video.srcObject = s;
    await video.play();
    take.disabled = false;
  } catch (e) {
    if (!view.isConnected) return;
    problem('Camera', e);
    message('The camera did not start', 'Check that this app is allowed to use the camera in the tablet\'s settings, or choose a photo instead.', button('OK', back));
  }
}
function pickFile(onPhoto, onFail) {
  const input = $('file');
  input.value = '';
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const image = await createImageBitmap(f);
      onPhoto(await square(image, image.width, image.height));
      image.close();
    } catch (e) { problem('Photo', e); onFail(); }
  };
  input.click();
}

// Change, copy, move or remove (PIN)
function changeScreen() {
  chooseScreen('Which screen?', menu, changePlace);
}
function changePlace(screen) {
  choosePlace(layout[screen].name, 'Tap the button you want to change.', screen, false, changeScreen, i => buttonActions(screen, i));
}
function buttonActions(screen, place) {
  const b = layout[screen].buttons[place];
  const back = () => changePlace(screen);
  const change = button('Change the word or picture', () => buttonForm({ edit: { screen, place } }));
  if (b.opens) {
    return mount(page(b.word, back, h('p', {}, 'This button opens another screen, so it stays on the main page and cannot be removed.'),
      h('div', { className: 'stack' }, change, button('Move it on the main page', () => choosePlaceFor(screen, place, 'main', true)))));
  }
  mount(page(b.word, back,
    h('p', {}, 'If this button is already well known, put a copy in the new place first. Remove the old one once the new one has been learned.'),
    h('div', { className: 'stack' }, change,
      button('Put a copy somewhere else', () => toScreen(screen, place, false)),
      button('Move it', () => toScreen(screen, place, true)),
      button('Remove it', () => message(`Remove "${b.word}"?`, `It will be taken off ${layout[screen].name} and its space left blank. This cannot be undone.`,
        button('Yes, remove it', () => commit(l => { delete l[screen].buttons[place]; }, null, screen, place), 'danger'),
        button('No, keep it', () => buttonActions(screen, place))), 'danger'))));
}
function toScreen(screen, place, move) {
  chooseScreen(move ? 'Move it to which screen?' : 'Copy it to which screen?', () => buttonActions(screen, place), id => choosePlaceFor(screen, place, id, move));
}
function choosePlaceFor(screen, place, to, move) {
  const back = () => buttonActions(screen, place);
  if (firstFree(to) === undefined) {
    return message(`${layout[to].name} is full`, 'Remove a button there first, or choose another screen.', button('OK', back));
  }
  choosePlace(layout[to].name, 'Tap a blank space.', to, true, back, i => commit(l => {
    l[to].buttons[i] = { ...l[screen].buttons[place] };
    if (move) delete l[screen].buttons[place];
  }, null, to, i));
}

// Settings (PIN)
function settings() {
  const voices = speechSynthesis.getVoices().filter(v => /^en[-_]GB/i.test(v.lang) && v.localService);
  const pick = h('select', { id: 'voice', onchange: () => { save('voice', pick.value); speak('Hot chocolate'); } },
    h('option', { value: '' }, 'The tablet\'s chosen voice'), ...voices.map((v, i) => h('option', { value: v.voiceURI }, `${i + 1}. ${v.name}`)));
  pick.value = load('voice', '');
  if (pick.selectedIndex < 0) pick.value = '';
  const speeds = h('div', { className: 'choices' });
  const drawSpeeds = () => speeds.replaceChildren(...[['Slower', 0.8], ['Normal', 1], ['Faster', 1.2]].map(([name, rate]) =>
    h('button', { type: 'button', className: load('rate', 1) === rate ? 'chosen' : '', 'aria-pressed': String(load('rate', 1) === rate),
      onclick: () => { save('rate', rate); drawSpeeds(); speak('Hot chocolate'); } }, name)));
  drawSpeeds();
  mount(page('Voice and settings', menu, h('div', { className: 'stack' },
    h('label', { htmlFor: 'voice' }, 'Voice'), pick,
    h('p', { className: 'label' }, 'Speed'), speeds,
    h('label', { className: 'tick' }, h('input', { type: 'checkbox', checked: load('return', true), onchange: e => save('return', e.target.checked) }),
      'Go back to the main page after one minute without a tap'),
    button('Change the PIN', () => newPin(settings, settings)))));
}

function about() {
  const problems = load('problems', []);
  mount(page('Version and problems', menu,
    h('dl', {}, h('dt', {}, 'Version'), h('dd', {}, VERSION), h('dt', {}, 'Ready offline'), h('dd', {}, offlineReady ? 'Yes' : 'Not yet'),
      h('dt', {}, 'Screen'), h('dd', {}, `${innerWidth} by ${innerHeight}`),
      h('dt', {}, 'First word took'), h('dd', {}, firstWordDelay === null ? 'Not measured yet' : `${firstWordDelay.toFixed(1)} seconds`)),
    h('p', { className: 'label' }, 'Problems'), h('ul', {}, ...(problems.length ? problems : ['None']).map(t => h('li', {}, t)))));
}
