import { test, equal } from "./harness.js";
import { listSites, saveSite, deleteSite, STORAGE_KEY } from "../js/sites.js";

const fresh = () => localStorage.removeItem(STORAGE_KEY);

test("save and list sites, sorted by name", () => {
  fresh();
  saveSite("Ridge Tank", -27.41, 152.9);
  saveSite("Hillview - Pump Station 2", -27.45, 153.01);
  const s = listSites();
  equal(s.length, 2);
  equal(s[0].name, "Hillview - Pump Station 2");
  equal(s[1].lat, -27.41);
});

test("saving the same name replaces it", () => {
  fresh();
  saveSite("Ridge Tank", -27.41, 152.9);
  saveSite("Ridge Tank", -27.42, 152.8);
  const s = listSites();
  equal(s.length, 1);
  equal(s[0].lat, -27.42);
});

test("delete a site", () => {
  fresh();
  saveSite("Ridge Tank", -27.41, 152.9);
  deleteSite("Ridge Tank");
  equal(listSites().length, 0);
});

test("damaged storage gives an empty list", () => {
  localStorage.setItem(STORAGE_KEY, "not json");
  equal(listSites().length, 0);
  fresh();
});
