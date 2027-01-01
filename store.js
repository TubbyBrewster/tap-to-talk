// Buttons and photos are kept on this tablet only, in the browser's own database.
const store = (() => {
  let opening;
  const open = () => opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('tap-to-talk', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('photos'); };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); opening = null; }; // step aside if another copy of the app needs it
      resolve(r.result);
    };
    r.onerror = () => { opening = null; reject(r.error); };
  });
  // Runs everything in one go: either all of it is saved or none of it is.
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(['data', 'photos'], mode, { durability: 'strict' });
      const request = work(t.objectStore('data'), t.objectStore('photos'));
      t.oncomplete = () => resolve(request?.result);
      t.onerror = t.onabort = () => reject(t.error || new Error('Not saved'));
    });
  }
  return {
    getLayout: () => run('readonly', d => d.get('layout')),
    getPhoto: id => run('readonly', (d, p) => p.get(id)),
    // photo: { id, blob } to add. Photos no button uses any more are cleared out.
    getPhotos: async () => {
      const ids = await run('readonly', (d, p) => p.getAllKeys());
      return Promise.all(ids.map(async id => ({ id, blob: await run('readonly', (d, p) => p.get(id)) })));
    },
    replaceAll: (layout, photos) => run('readwrite', (d, p) => {
      p.clear();
      photos.forEach(x => p.put(x.blob, x.id));
      d.put(layout, 'layout');
    }),
    saveLayout: (layout, photo) => run('readwrite', (d, p) => {
      d.put(layout, 'layout');
      if (photo) p.put(photo.blob, photo.id);
      const used = new Set(Object.values(layout).flatMap(s => Object.values(s.buttons)).map(b => b.photo).filter(Boolean));
      const keys = p.getAllKeys();
      keys.onsuccess = () => keys.result.filter(k => !used.has(k)).forEach(k => p.delete(k));
    })
  };
})();
