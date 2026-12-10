import './styles.css';
import { supabase, isMember } from './lib/api.js';
import { esc } from './lib/dom.js';
import { icon } from './lib/icons.js';
import { closeAllSheets } from './lib/sheet.js';
import { renderLogin, renderNotAllowed } from './views/login.js';
import { renderHome } from './views/home.js';
import { renderTasks } from './views/tasks.js';
import { renderShopping } from './views/shopping.js';
import { renderTemps, renderTempsReport } from './views/temps.js';
import { renderDeliveries, renderDelivery } from './views/deliveries.js';
import { renderCompta } from './views/compta.js';
import { renderRecipes } from './views/recipes.js';
import { renderRecipe } from './views/recipe.js';
import { renderRecipeEdit } from './views/recipe-edit.js';
import { renderCatalog } from './views/catalog.js';
import { renderSettings } from './views/settings.js';

const app = document.getElementById('app');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
// Toucher l'onglet déjà ouvert remonte en haut de la page.
app.addEventListener('click', (e) => {
  if (e.target.closest('.tabbar a[aria-current="page"]')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
});

const ROUTES = [
  { re: /^\/?$/, tab: 'home', view: renderHome },
  { re: /^\/taches$/, tab: 'tasks', view: renderTasks },
  { re: /^\/courses$/, tab: 'tasks', view: renderShopping },
  { re: /^\/releves(?:\/(matin|soir))?$/, tab: 'tasks', view: renderTemps },
  { re: /^\/livraisons$/, tab: 'tasks', view: renderDeliveries },
  { re: /^\/livraisons\/(nouvelle|[0-9a-f-]{36})$/, tab: 'tasks', view: renderDelivery },
  { re: /^\/releves\/rapport\/(\d{4})-(\d{2})$/, tab: 'tasks', view: renderTempsReport, noTabs: true },
  { re: /^\/compta(?:\/(\d{4})-(\d{2}))?$/, tab: 'compta', view: renderCompta },
  { re: /^\/recettes$/, tab: 'recipes', view: renderRecipes },
  { re: /^\/recettes\/([0-9a-f-]{36})$/, tab: 'recipes', view: renderRecipe, noTabs: true },
  { re: /^\/recettes\/([0-9a-f-]{36})\/modifier$/, tab: 'recipes', view: renderRecipeEdit, noTabs: true },
  { re: /^\/prix$/, tab: 'prices', view: renderCatalog },
  { re: /^\/reglages$/, tab: null, view: renderSettings, noTabs: true },
];

const TABS = [
  ['home', '#/', 'Accueil', 'home'],
  ['tasks', '#/taches', 'Tâches', 'tasks'],
  ['compta', '#/compta', 'Compta', 'compta'],
  ['recipes', '#/recettes', 'Recettes', 'recipes'],
  ['prices', '#/prix', 'Prix', 'prices'],
];

let cleanup = null;
let currentPath = null;
let member = null;

function tabbar(active) {
  return `<nav class="tabbar" aria-label="Navigation principale">${TABS.map(([key, href, label, ic]) =>
    `<a href="${href}" data-tab="${key}" ${key === active ? 'aria-current="page"' : ''}><span>${icon(ic)}</span>${label}</a>`).join('')}</nav>`;
}

// ——— Chargement : écran d'ouverture, puis fine barre en haut pour les pages suivantes ———
const splash = document.getElementById('splash');
function hideSplash() {
  if (!splash || splash.classList.contains('out')) return;
  splash.classList.add('out');
  setTimeout(() => splash.remove(), 400);
}
setTimeout(hideSplash, 12_000); // filet de sécurité si le réseau ne répond pas
const loadBar = document.createElement('div');
loadBar.className = 'load-bar';
loadBar.hidden = true;
document.body.append(loadBar);
let loading = 0;
let barTimer = null;
function startLoading() {
  loading++;
  clearTimeout(barTimer);
  barTimer = setTimeout(() => { if (loading) loadBar.hidden = false; }, 250); // rien pour les chargements rapides
}
function stopLoading() {
  loading = Math.max(0, loading - 1);
  if (!loading) { clearTimeout(barTimer); loadBar.hidden = true; }
}

async function route() {
  startLoading();
  try { await renderRoute(); } finally { stopLoading(); hideSplash(); }
}

async function renderRoute() {
  const path = location.hash.replace(/^#/, '') || '/';
  const samePage = path === currentPath; // simple rafraîchissement (changement de jour…) : on garde la position
  const keepY = window.scrollY;
  closeAllSheets();
  cleanup?.();
  cleanup = null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { member = null; currentPath = path; app.innerHTML = ''; renderLogin(app); return; }
  if (member === null) {
    try { member = await isMember(session.user.id); } catch { member = undefined; }
  }
  if (member === false) { currentPath = path; renderNotAllowed(app, session.user.email); return; }

  const match = ROUTES.map((r) => ({ r, m: path.match(r.re) })).find((x) => x.m);
  if (!match) { location.hash = '#/'; return; }
  currentPath = path;
  // Même page (retour dans l'app, changement de jour) : on garde l'affichage actuel jusqu'à ce que le nouveau soit prêt.
  const old = samePage ? app.querySelector('#view') : null;
  let view;
  if (old) {
    old.removeAttribute('id');
    view = document.createElement('div');
    view.id = 'view';
    view.hidden = true;
    old.after(view);
  } else {
    app.innerHTML = `<div id="view"></div>${match.r.noTabs ? '' : tabbar(match.r.tab)}`;
    view = app.querySelector('#view');
  }
  try {
    cleanup = (await match.r.view(view, match.m.slice(1))) ?? null;
    if (old) { old.remove(); view.hidden = false; }
  } catch (err) {
    if (old) { old.remove(); view.hidden = false; }
    console.error(err);
    view.innerHTML = `<main class="screen"><p class="notice notice-alert">${icon('alert', 18)}<span>Impossible d’afficher cette page. ${esc(navigator.onLine ? 'Rechargez pour réessayer.' : 'Vous êtes hors ligne.')}</span></p></main>`;
  }
  // Nouvelle page ou nouvel onglet : on repart toujours du haut.
  window.scrollTo(0, samePage ? keepY : 0);
  if (!samePage) requestAnimationFrame(() => window.scrollTo(0, 0));
}

function offlineBanner() {
  let el = document.getElementById('offline');
  if (!el) {
    el = document.createElement('div');
    el.id = 'offline';
    el.className = 'offline-banner';
    el.setAttribute('role', 'status');
    el.innerHTML = `${icon('offline', 18)}<span>Hors ligne : enregistrement, analyse IA et prix indisponibles. Vos brouillons restent sur cet appareil.</span>`;
    document.body.prepend(el);
  }
  el.hidden = navigator.onLine;
}

window.addEventListener('hashchange', route);
window.addEventListener('online', offlineBanner);
window.addEventListener('offline', offlineBanner);
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') { member = null; route(); }
});
// Changement de jour : rafraîchit les vues qui dépendent de la date.
let lastDay = new Date().toDateString();
setInterval(() => {
  const d = new Date().toDateString();
  if (d !== lastDay) { lastDay = d; route(); }
}, 60_000);

// Retour dans l'app après un moment : on recharge les données de la page.
// Pas sur les écrans de saisie, pour ne pas perdre ce qui est en cours.
const REFRESH_ON_RETURN = [/^\/?$/, /^\/taches$/, /^\/courses$/, /^\/livraisons$/, /^\/compta$/, /^\/recettes$/, /^\/recettes\/[0-9a-f-]{36}$/, /^\/prix$/];
let hiddenAt = null;
function refreshIfStale(minAway) {
  const path = location.hash.replace(/^#/, '') || '/';
  if (!REFRESH_ON_RETURN.some((re) => re.test(path))) return;
  if (document.querySelector('.sheet, dialog[open]') || document.activeElement?.matches('input, textarea, select')) return;
  if (hiddenAt !== null && Date.now() - hiddenAt < minAway) return;
  route();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  refreshIfStale(30_000);
  hiddenAt = null;
});
window.addEventListener('pageshow', (e) => { if (e.persisted) refreshIfStale(0); });

offlineBanner();
route();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
}

export function signOut() { return supabase.auth.signOut(); }
