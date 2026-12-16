// Saved far-end sites, kept only on this device.

export const STORAGE_KEY = "antennaBearing.sites";

export function listSites() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(s) ? s : [];
  } catch {
    return [];
  }
}

export function saveSite(name, lat, lon) {
  const sites = listSites().filter((s) => s.name !== name);
  sites.push({ name, lat, lon });
  sites.sort((a, b) => a.name.localeCompare(b.name));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sites));
}

export function deleteSite(name) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(listSites().filter((s) => s.name !== name)));
}
