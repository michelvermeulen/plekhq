// Brouillons locaux des recettes : rien n'est perdu si l'analyse ou l'enregistrement échoue.
const KEY = 'plekhq.drafts.v1';

function readAll() {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
}
function writeAll(all) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* stockage plein ou indisponible */ }
}

/** draft = { id, attemptId, baseVersion, recipe, ingredients, rawText, stage, savedAt } */
export const drafts = {
  all: () => Object.values(readAll()).sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? '')),
  get: (id) => readAll()[id] ?? null,
  put(draft) {
    const all = readAll();
    all[draft.id] = { ...draft, savedAt: new Date().toISOString() };
    writeAll(all);
    return all[draft.id];
  },
  remove(id) {
    const all = readAll();
    delete all[id];
    writeAll(all);
  },
};
