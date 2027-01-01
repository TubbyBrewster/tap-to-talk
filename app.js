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
let speaking = null; // { word, started, utterance }
function speak(word) {
  const now = performance.now();
  if (!('speechSynthesis' in window)) return problem('Voice', 'This browser has no voice');
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = 'en-GB'; // no voice is set, so the tablet's own chosen voice is used
  speaking = { word, started: now, utterance };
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
let layout = START_LAYOUT;
let current = 'main';
let ignoreUntil = 0;
let lastTouch = performance.now();

function makeButton(b, kind) {
  const el = document.createElement('button');
  el.type = 'button';
  const picture = document.createElement('span');
  picture.className = 'picture';
  picture.setAttribute('aria-hidden', 'true');
  picture.textContent = b.picture;
  const word = document.createElement('span');
  word.className = 'word';
  word.textContent = b.word;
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
  if ($('grownups').open) { if (idle > 2 * RETURN_AFTER) $('grownups').close(); return; }
  if (current !== 'main' && idle >= RETURN_AFTER && load('return', true)) show('main');
}
setInterval(checkIdle, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if ('speechSynthesis' in window) speechSynthesis.cancel(); } else checkIdle();
});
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
  if ($('grownups').open) $('grownups').close(); else if (current !== 'main') show('main');
});

// Grown-ups: hold the gear
let holdTimer;
function stopHold() { clearTimeout(holdTimer); $('gear').classList.remove('holding'); }
function openGrownups() {
  stopHold();
  $('g-version').textContent = VERSION;
  $('g-screen').textContent = `${innerWidth} by ${innerHeight}`;
  $('g-return').checked = load('return', true);
  const problems = load('problems', []);
  $('g-problems').replaceChildren(...(problems.length ? problems : ['None']).map(t => {
    const li = document.createElement('li');
    li.textContent = t;
    return li;
  }));
  $('grownups').showModal();
}
$('gear').addEventListener('pointerdown', () => {
  stopHold();
  $('gear').classList.add('holding');
  holdTimer = setTimeout(openGrownups, HOLD_GEAR);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach(n => $('gear').addEventListener(n, stopHold));
$('g-close').onclick = () => $('grownups').close();
$('g-return').onchange = e => save('return', e.target.checked);

show('main');

// Offline copy. A new version is picked up straight away only if nobody is using the app.
if ('serviceWorker' in navigator) {
  const hadOld = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadOld && current === 'main' && !backGuard && !$('grownups').open) location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => { $('g-offline').textContent = 'Yes'; })
    .catch(e => { if (navigator.onLine) problem('Offline copy', e); });
}
navigator.storage?.persist?.().catch(() => {});
