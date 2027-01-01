const $ = id => document.getElementById(id);

const ANY_TAP_GAP = 400;      // ignore any tap this soon after the last one
const SAME_WORD_GAP = 1500;   // ignore the same word again this soon after it started
const SCREEN_CHANGE_GAP = 600; // ignore taps while a new screen settles
const SPEECH_LIMIT = 6000;    // stop waiting for a word that never reports finishing
const RETURN_AFTER = 60000;
const HOLD_GEAR = 1500;

// Settings and the problem list stay on this tablet. Words tapped are never recorded.
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}
function problem(where, e) {
  const text = [e?.name, e?.message || (typeof e === 'string' ? e : '')].filter(Boolean).join(': ') || 'Unknown';
  const when = new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
  save('problems', [...load('problems', []), `${when}, version ${VERSION}, ${where}: ${text}`].slice(-20));
}
addEventListener('error', e => problem('App', e.error || e.message));
addEventListener('unhandledrejection', e => problem('App', e.reason));

// Speaking
function chosenVoice() {
  const name = load('voice', '');
  return name ? speechSynthesis.getVoices().find(v => v.voiceURI === name) : null;
}
// The tablet takes a few seconds to start its voice, so start it on opening rather than on the first tap.
// Asking for the voices starts it, and a silent word makes it load the voice itself.
let firstWordDelay = null; // seconds, shown under Version and problems
let silent = null;
function warmVoice() {
  if (!('speechSynthesis' in window) || speechSynthesis.speaking || speechSynthesis.pending) return;
  speechSynthesis.getVoices();
  const voice = chosenVoice();
  silent = new SpeechSynthesisUtterance('.');
  silent.volume = 0;
  silent.lang = voice?.lang || 'en-GB';
  if (voice) silent.voice = voice;
  silent.onerror = () => {}; // some tablets refuse to speak before the first tap, which does no harm
  speechSynthesis.speak(silent);
}
let speaking = null; // { word, started, utterance }
function speak(word) {
  const now = performance.now();
  if (!('speechSynthesis' in window)) return problem('Voice', 'This browser has no voice');
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  const voice = chosenVoice();
  utterance.lang = voice?.lang || 'en-GB';
  if (voice) utterance.voice = voice; // otherwise the tablet uses its own chosen voice
  utterance.rate = load('rate', 1);
  speaking = { word, started: now, utterance };
  utterance.onstart = () => { firstWordDelay ??= (performance.now() - now) / 1000; };
  utterance.onend = () => { if (speaking?.utterance === utterance) speaking.done = true; };
  utterance.onerror = e => {
    if (speaking?.utterance === utterance) speaking.done = true;
    if (!['interrupted', 'canceled'].includes(e.error)) problem('Voice', e.error);
  };
  speechSynthesis.speak(utterance);
}
function sameWordTooSoon(word, now) {
  if (speaking?.word !== word) return false;
  const age = now - speaking.started;
  return age < SAME_WORD_GAP || (!speaking.done && age < SPEECH_LIMIT);
}

// Screens
let layout = structuredClone(START_LAYOUT);
let layoutSafe = false; // true once the saved buttons have been read, so they are never written over by mistake
let current = 'main';
let ignoreUntil = 0;
let lastTouch = performance.now();

// Long words are made smaller so they always fit
function shrink(word) {
  const longest = Math.max(...word.split(/\s+/).map(w => w.length));
  return Math.min(1, 9 / longest, word.length > 16 ? 0.8 : 1).toFixed(2);
}
const photoUrls = new Map();
function makePicture(b) {
  if (!b.photo) {
    const span = document.createElement('span');
    span.className = 'picture';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = b.picture || '';
    return span;
  }
  const img = document.createElement('img');
  img.className = 'photo';
  img.alt = '';
  img.draggable = false;
  const url = photoUrls.get(b.photo);
  if (url) img.src = url;
  else store.getPhoto(b.photo).then(blob => {
    if (!blob) throw new Error('A photo is missing');
    photoUrls.set(b.photo, URL.createObjectURL(blob));
    img.src = photoUrls.get(b.photo);
  }).catch(e => problem('Photo', e));
  return img;
}

function makeButton(b, kind) {
  const el = document.createElement('button');
  el.type = 'button';
  const picture = makePicture(b);
  const word = document.createElement('span');
  word.className = 'word';
  word.textContent = b.word;
  word.style.setProperty('--shrink', shrink(b.word));
  el.append(picture, word);
  if (kind) el.classList.add(kind);
  if (kind === 'opens') el.style.setProperty('--colour', layout[b.opens].colour);
  el.addEventListener('pointerdown', e => { if (e.button === 0) tap(b, el); });
  el.addEventListener('click', e => { if (e.detail === 0) tap(b, el); }); // keyboard and switch access
  return el;
}
function show(id) {
  current = id;
  const screen = layout[id];
  $('title').textContent = id === 'main' ? '' : screen.name;
  document.body.style.setProperty('--screen', screen.colour || '#f4f1ea');
  const places = [];
  for (let i = 0; i < 15; i++) {
    const place = document.createElement('div');
    place.className = 'place';
    if (id !== 'main' && i === HOME_PLACE) place.append(makeButton({ word: 'Home', picture: '🏠', opens: 'main' }, 'home'));
    else if (screen.buttons[i]) place.append(makeButton(screen.buttons[i], screen.buttons[i].opens && 'opens'));
    places.push(place);
  }
  $('grid').replaceChildren(...places);
}
function tap(b, el) {
  const now = performance.now();
  lastTouch = now;
  if (now < ignoreUntil || sameWordTooSoon(b.word, now)) return;
  ignoreUntil = now + ANY_TAP_GAP;
  speak(b.word);
  if (b.opens) {
    ignoreUntil = now + SCREEN_CHANGE_GAP;
    show(b.opens);
  } else {
    el.classList.add('tapped');
    setTimeout(() => el.classList.remove('tapped'), 500);
  }
}

// Return to the main page when nobody is using it
function checkIdle() {
  const idle = performance.now() - lastTouch;
  if ($('grownups').open) { if (idle > 3 * RETURN_AFTER) closeGrownups(); return; }
  if (current !== 'main' && idle >= RETURN_AFTER && load('return', true)) show('main');
}
setInterval(checkIdle, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if ('speechSynthesis' in window) speechSynthesis.cancel(); } else { checkIdle(); warmVoice(); }
});
addEventListener('input', () => { lastTouch = performance.now(); }, true);
addEventListener('pointerdown', () => { lastTouch = performance.now(); }, true);

// Stop accidental exits, menus and zooming
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('dragstart', e => e.preventDefault());
let backGuard = false;
addEventListener('pointerup', () => {
  if (!backGuard) { history.pushState('app', ''); backGuard = true; }
});
addEventListener('popstate', () => {
  backGuard = false;
  if ($('grownups').open) closeGrownups(); else if (current !== 'main') show('main');
});


warmVoice();

// Start with the saved buttons, or the starting ones if nothing has been changed yet
const slowStart = setTimeout(() => { // never leave a blank screen if the tablet is slow to answer
  problem('Saved buttons', 'Slow to load, so the starting buttons were shown');
  show('main');
}, 3000);
store.getLayout()
  .then(saved => { if (saved) layout = saved; layoutSafe = true; })
  .catch(e => problem('Saved buttons', e))
  .then(() => { clearTimeout(slowStart); show('main'); });

// Offline copy. A new version is picked up straight away only if nobody is using the app.
let offlineReady = false;
if ('serviceWorker' in navigator) {
  const hadOld = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadOld && current === 'main' && !backGuard && !$('grownups').open) location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(async () => {
      // Check every file really is stored, and fetch any that have gone missing
      const cache = await caches.open(CACHE);
      const found = await Promise.all(FILES.map(f => cache.match(f)));
      const missing = FILES.filter((f, i) => !found[i]);
      if (missing.length) await cache.addAll(missing);
      offlineReady = true;
    })
    .catch(e => { if (navigator.onLine) problem('Offline copy', e); });
}
navigator.storage?.persist?.().catch(() => {});
