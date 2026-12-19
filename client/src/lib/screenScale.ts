/**
 * Laptop screens (13" to 16") are shown as the same layout: the page is designed for 1536 CSS
 * pixels wide (a 15.6" laptop) and scaled with CSS zoom to the window's width, so a 13" screen
 * sees exactly what a 16" screen sees, only smaller. Phones and tablets (under 1024 px, and touch
 * screens of any width such as a landscape iPad) keep their own responsive layout at normal size,
 * and big desktop monitors grow only a little so text does not get oversized.
 */
const DESIGN_WIDTH = 1536;
const MIN_ZOOM = 0.8;
const MAX_ZOOM = 1.1;

/** Manual page zoom the user picks (see the top-right ZoomControl); step between the +/- buttons. */
export const ZOOM_STEP = 0.05;
export const USER_MIN_ZOOM = 0.6;
export const USER_MAX_ZOOM = 1.6;

const isTouchScreen = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

export function screenZoom(width = window.innerWidth): number {
  if (width < 1024 || isTouchScreen()) return 1;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, width / DESIGN_WIDTH)) * 1000) / 1000;
}

/** Round to a tenth, keeping the stored value clean (0.7 not 0.7000000000000001). */
const roundStep = (value: number) => Math.round(value * 100) / 100;

export const clampUserZoom = (value: number) => roundStep(Math.min(USER_MAX_ZOOM, Math.max(USER_MIN_ZOOM, value)));

/**
 * Manual zoom the user chose, or null to follow the screen. Kept in localStorage (not the UI
 * store) so it is applied before React mounts, with no flash of the automatic size.
 */
const STORE_KEY = 'pageZoom';

export function getUserZoom(): number | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? clampUserZoom(value) : null;
  } catch {
    return null;
  }
}

/** Current page zoom: pointer positions (clientX/Y) are divided by it to get layout pixels. */
export function pageZoom(): number {
  return Number(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
}

/** Write the CSS custom property that drives the page scale (see index.css). */
function setCssZoom(value: number) {
  document.documentElement.style.setProperty('--zoom', String(value));
}

/** The zoom actually shown now: the user's choice if set, otherwise the automatic screen fit. */
export function currentZoom(): number {
  return getUserZoom() ?? screenZoom();
}

export function applyScreenScale() {
  const update = () => setCssZoom(currentZoom());
  update();
  window.addEventListener('resize', update);
}

/**
 * Set (or clear with null) the manual page zoom, remember it and apply it at once. The next
 * resize keeps the choice, because applyScreenScale reads it back from storage.
 */
export function setUserZoom(value: number | null) {
  try {
    if (value == null) localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, String(clampUserZoom(value)));
  } catch {
    // ignore storage errors (private mode, quota) and still apply to this session
  }
  setCssZoom(currentZoom());
}
