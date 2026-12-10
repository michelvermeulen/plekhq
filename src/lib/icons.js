// Icônes duotone du design system Plek HQ (trait 2 px arrondi + forme à 20 %).
const P = {
  home: '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="5" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="4" y="4" width="16" height="16" rx="5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  compta: '<rect x="4" y="11" width="4" height="9" rx="1.5" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="10" y="4" width="4" height="16" rx="1.5"/><rect x="16" y="8" width="4" height="12" rx="1.5"/><rect x="4" y="11" width="4" height="9" rx="1.5"/>',
  recipes: '<path d="M12 13C7.5 12 6.8 3.5 12 3c5.2.5 4.5 9 0 10z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M12 13C7.5 12 6.8 3.5 12 3c5.2.5 4.5 9 0 10zM12 13c-1.6-2.2-1.6-7.8 0-10M12 13c1.6-2.2 1.6-7.8 0-10M12 13v8"/>',
  prices: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/>',
  settings: '<circle cx="15" cy="7" r="2.5" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 7h8.5M17.5 7H20M4 17h3.5M12.5 17H20"/><circle cx="15" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="currentColor" fill-opacity=".2" stroke="none"/><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  cart: '<path d="M6 6h15l-1.6 8.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.7z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M3 3h2.2l.8 3m0 0h15l-1.6 8.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.7zM9.5 20h.01M17 20h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="3" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  thermo: '<path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0zM12 10v6.5"/><circle cx="12" cy="17.2" r="1.4" fill="currentColor"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  check: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".2" stroke="none"/><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  tick: '<path d="m6 12 4 4 8-9"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="4" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="4" y="5" width="16" height="15" rx="4"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  alert: '<path d="M10.3 4.3 3 17a2 2 0 0 0 1.7 3h14.6a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M10.3 4.3 3 17a2 2 0 0 0 1.7 3h14.6a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0zM12 9.5v4M12 16.5h.01"/>',
  ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  offline: '<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 9.3 4.5 4.5 0 0 0 7 18z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 9.3 4.5 4.5 0 0 0 7 18zM4 4l16 16"/>',
  trash: '<path d="M6 7h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 7h16M9 7V4h6v3M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/>',
  edit: '<path d="M15.5 4.5l4 4L9 19H5v-4z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M15.5 4.5l4 4L9 19H5v-4zM13 7l4 4"/>',
  leaf: '<path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8"/>',
  clock: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".2" stroke="none"/><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
};

export function icon(name, size = 24, strokeWidth = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] ?? ''}</svg>`;
}
