"use strict";

const EARTH_RADIUS_KM = 6371;
const difficulties = {
  easy: { tries: 12, hint: "upfront", inspectPlaces: true },
  medium: { tries: 10, hint: "optional", inspectPlaces: false },
  hard: { tries: 7, hint: "off", inspectPlaces: false },
};
const wikiTitles = {
  FM: "Federated States of Micronesia",
  GE: "Georgia (country)",
  PS: "State of Palestine",
  TR: "Turkey",
};
const aliases = {
  AE: ["UAE", "Emirates"],
  BA: ["Bosnia"],
  BN: ["Brunei Darussalam"],
  CD: ["DR Congo", "DRC", "Congo Kinshasa", "Democratic Republic of Congo"],
  CF: ["CAR"],
  CG: ["Congo Brazzaville", "Republic of Congo"],
  CI: ["Côte d’Ivoire", "Cote d Ivoire"],
  CV: ["Cape Verde"],
  CZ: ["Czech Republic"],
  DO: ["Dominican Rep"],
  FM: ["Federated States of Micronesia"],
  GB: ["UK", "Great Britain", "Britain", "United Kingdom of Great Britain and Northern Ireland"],
  GQ: ["Equatorial Guinea"],
  KR: ["Republic of Korea", "Korea South"],
  KP: ["DPRK", "Democratic People's Republic of Korea", "Korea North"],
  KN: ["St Kitts and Nevis", "Saint Christopher and Nevis"],
  LC: ["St Lucia"],
  MK: ["Macedonia"],
  MM: ["Burma"],
  NZ: ["Aotearoa"],
  PS: ["State of Palestine", "Palestinian Territories"],
  RU: ["Russian Federation"],
  SB: ["The Solomons"],
  SZ: ["Swaziland"],
  TL: ["East Timor"],
  TR: ["Turkey"],
  TZ: ["United Republic of Tanzania"],
  US: ["USA", "United States of America"],
  VA: ["Vatican", "Holy See", "The Vatican"],
  VC: ["St Vincent and the Grenadines"],
  VN: ["Viet Nam"],
};

const heatScale = [
  { limit: 500, label: "Red hot", css: "--hot" },
  { limit: 1500, label: "Warm", css: "--warm" },
  { limit: 3500, label: "Mild", css: "--mild" },
  { limit: 7000, label: "Cool", css: "--cool" },
  { limit: Infinity, label: "Ice cold", css: "--cold" },
];
const correctHeat = { label: "Correct", css: "--correct" };
const revealHeat = { label: "Answer", css: "--correct" };
const byId = (id) => document.getElementById(id);
const globe = new Globe(byId("globe"), countryShapes);
const form = byId("guess-form");
const input = byId("country");
const suggestions = byId("suggestions");
const message = byId("input-message");
const hintRow = byId("hint-row");
const hintButton = byId("hint-button");
const hintMessage = byId("hint-message");
const historyList = byId("history-list");
const result = byId("result");
const replay = byId("replay");
const difficultySelect = byId("difficulty");
const modeButtons = document.querySelectorAll("[data-mode]");
const helpDialog = byId("help-dialog");
const globeDialog = byId("globe-dialog");
const globePanel = byId("globe-panel");
const globeHome = globePanel.parentNode;
const globeHomeNext = globePanel.nextElementSibling;
const expandButton = byId("map-expand");
const mapSelection = byId("map-selection");
const mapSelectButton = byId("map-select-button");
const countryLink = byId("result-country-link");
const cityLink = byId("result-city-link");
const formatDistance = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const rootStyles = getComputedStyle(document.documentElement);
const colorFor = (heat) => rootStyles.getPropertyValue(heat.css).trim();

function normalize(name) {
  return name.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
}

function countryCenter({ geometry }) {
  if (geometry.type === "Polygon") return d3.geoCentroid(geometry);
  const islands = geometry.coordinates.map((coordinates) => {
    const island = { type: "Polygon", coordinates };
    return { island, area: d3.geoArea(island) };
  });
  const largest = islands.reduce((biggest, current) => current.area > biggest.area ? current : biggest);
  return d3.geoCentroid(largest.island);
}

const countries = countryShapes.filter(({ code }) => code)
  .map((shape) => ({
    ...shape,
    article: wikiTitles[shape.code] || shape.name,
    center: countryCenter(shape),
    terms: [shape.name, ...(aliases[shape.code] || [])].map(normalize),
    flag: String.fromCodePoint(...Array.from(shape.code, (letter) => 127397 + letter.charCodeAt(0))),
  }))
  .sort((first, second) => first.name.localeCompare(second.name, "en"));
const countryByCode = new Map(countries.map((country) => [country.code, country]));
const capitalsByCode = new Map(countries.map((country) => [
  country.code,
  capitalLocations[country.code].map((location) => ({
    ...location,
    city: true,
    code: country.code,
    flag: country.flag,
    region: country.region,
    countryName: country.name,
    center: location.point,
    terms: [location.name, location.name.replace(/^Saint\b/, "St"), ...(location.aliases || [])].map(normalize),
  })),
]));
const capitals = [...capitalsByCode.values()].flat().sort((first, second) => first.name.localeCompare(second.name, "en"));
const modes = {
  countries: { places: countries, noun: "country", plural: "countries", distance: "country centers" },
  capitals: { places: capitals, noun: "capital", plural: "capitals", distance: "capital cities" },
};
for (const mode of Object.values(modes)) {
  mode.byTerm = new Map(mode.places.flatMap((place) => place.terms.map((term) => [term, place])));
}

let mode = modes.countries;
let difficulty = difficulties.medium;
let bars = [];
let answer;
let guesses = [];
let roundOver = false;
let matches = [];
let selectedMatch = -1;
let selectedPlace;

function updateScore() {
  const remaining = difficulty.tries - guesses.length;
  byId("guess-count").textContent = remaining;
  byId("guess-count-label").textContent = remaining === 1 ? "try left" : "tries left";
  byId("guess-counter").classList.toggle("is-low", remaining <= 3);
  byId("history-count").textContent = guesses.length + " / " + difficulty.tries;
  byId("history-count").setAttribute("aria-label", guesses.length + " of " + difficulty.tries + " guesses made");
  byId("empty-history").hidden = guesses.length > 0;

  bars.forEach((bar, index) => {
    const guess = guesses[index];
    bar.style.setProperty("--heat", guess ? colorFor(guess.heat) : "");
    bar.setAttribute("aria-label", guess
      ? "Guess " + (index + 1) + ", " + guess.place.name + ", " + guess.heat.label
      : "Guess " + (index + 1) + " available");
  });
}

function showMessage(text) {
  message.textContent = text;
  message.hidden = !text;
  if (text) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function closeSuggestions() {
  matches = [];
  selectedMatch = -1;
  suggestions.hidden = true;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

function matchScore(place, query) {
  if (place.terms.includes(query)) return 0;
  if (place.terms.some((term) => term.startsWith(query))) return 1;
  if (place.terms.some((term) => term.includes(query))) return 2;
  return Infinity;
}

function flagFor(place) {
  const flag = document.createElement("span");
  flag.className = "flag";
  flag.setAttribute("aria-hidden", "true");
  flag.textContent = place.flag;
  return flag;
}

function placeName(place, className) {
  const label = document.createElement("span");
  label.className = className;
  label.textContent = place.name;
  if (place.city) {
    const country = document.createElement("small");
    country.className = "location-country";
    country.textContent = place.countryName;
    label.append(country);
  }
  return label;
}

function showSuggestions() {
  const query = normalize(input.value.trim());
  if (!query) {
    closeSuggestions();
    return;
  }
  matches = mode.places
    .filter((place) => !guesses.some((guess) => guess.place === place))
    .map((place) => ({ place, score: matchScore(place, query) }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((first, second) => first.score - second.score)
    .slice(0, 6)
    .map(({ place }) => place);
  selectedMatch = -1;
  input.removeAttribute("aria-activedescendant");
  suggestions.replaceChildren(...matches.map((place, index) => {
    const option = document.createElement("li");
    option.id = "country-option-" + index;
    option.dataset.index = index;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.append(flagFor(place), placeName(place, "suggestion-name"));
    return option;
  }));
  suggestions.hidden = matches.length === 0;
  input.setAttribute("aria-expanded", String(matches.length > 0));
}

function moveSelection(direction) {
  if (suggestions.hidden) showSuggestions();
  if (!matches.length) return;
  const current = selectedMatch < 0 && direction < 0 ? 0 : selectedMatch;
  selectedMatch = (current + direction + matches.length) % matches.length;
  Array.from(suggestions.children).forEach((option, index) =>
    option.setAttribute("aria-selected", String(index === selectedMatch)));
  const active = suggestions.children[selectedMatch];
  input.setAttribute("aria-activedescendant", active.id);
  active.scrollIntoView({ block: "nearest" });
}

function newRound({ focus = true, announce = true } = {}) {
  const previous = mode.places.indexOf(answer);
  let next = Math.floor(Math.random() * (mode.places.length - Number(previous >= 0)));
  if (previous >= 0 && next >= previous) next += 1;
  answer = mode.places[next];
  guesses = [];
  roundOver = false;
  bars = Array.from({ length: difficulty.tries }, () => document.createElement("li"));
  byId("attempts").replaceChildren(...bars);
  historyList.replaceChildren();
  byId("mystery-kind").textContent = "mystery " + mode.noun;
  byId("country-count").textContent = mode.places.length + " " + mode.plural + " in the game";
  byId("distance-method").textContent = "Distances measured between " + mode.distance;
  byId("globe-instructions").textContent = canInspectPlaces()
    ? "Drag to spin · Tap a place to inspect"
    : "Drag to spin · Scroll or pinch to zoom";
  globe.onPick = canInspectPlaces() ? inspectPlace : undefined;
  byId("location-label").textContent = mode.noun === "capital" ? "Capital city name" : "Country name";
  input.placeholder = mode.noun === "capital" ? "Enter a capital city…" : "Enter a country…";
  suggestions.setAttribute("aria-label", "Matching " + mode.plural);
  form.hidden = false;
  hintRow.hidden = difficulty.hint === "off";
  hintButton.hidden = difficulty.hint !== "optional";
  hintMessage.hidden = true;
  if (difficulty.hint === "upfront") showHint();
  result.hidden = true;
  countryLink.removeAttribute("href");
  cityLink.removeAttribute("href");
  input.value = "";
  closeSuggestions();
  showMessage("");
  inspectPlace();
  updateScore();
  globe.clear();
  byId("turn-announcement").textContent = announce
    ? "New " + mode.noun + " game. " + difficulty.tries + " tries left."
    : "";
  if (focus) input.focus({ preventScroll: true });
}

function showHint() {
  if (roundOver) return;
  hintButton.hidden = true;
  const region = document.createElement("strong");
  region.className = "hint-clue";
  region.textContent = answer.region + ".";
  hintMessage.replaceChildren(document.createTextNode("Look in "), region);
  hintMessage.hidden = false;
}

function heatFor(distance) {
  return heatScale.find(({ limit }) => distance < limit);
}

function markActiveGuess(button) {
  historyList.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  button?.setAttribute("aria-pressed", "true");
}

function appendHistory(guess) {
  const { place, distance, heat } = guess;
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "history-entry";
  button.style.setProperty("--heat", colorFor(heat));
  const metric = document.createElement("span");
  metric.className = "history-metric";
  const kilometers = document.createElement("strong");
  kilometers.textContent = formatDistance.format(distance) + " km";
  const temperature = document.createElement("small");
  const dot = document.createElement("i");
  dot.className = "heat-dot";
  dot.setAttribute("aria-hidden", "true");
  temperature.append(dot, document.createTextNode(heat.label));
  metric.append(kilometers, temperature);
  button.append(flagFor(place), placeName(place, "country-label"), metric);
  button.title = "Show " + place.name + " on the globe";
  button.addEventListener("click", () => {
    markActiveGuess(button);
    inspectPlace();
    globe.focus(place, colorFor(heat));
  });
  item.append(button);
  historyList.prepend(item);
  historyList.scrollTop = 0;
  markActiveGuess(button);
}

function finishRound(won) {
  roundOver = true;
  form.hidden = true;
  hintRow.hidden = true;
  result.hidden = false;
  result.dataset.outcome = won ? "win" : "loss";
  byId("result-icon").textContent = won ? "✦" : "↻";
  byId("result-title").textContent = won ? "You found it!" : "Out of guesses";
  const location = answer.city ? answer.name + ", " + answer.countryName : answer.name;
  byId("result-detail").textContent = won
    ? location + " in " + guesses.length + (guesses.length === 1 ? " try." : " tries.")
    : "The mystery " + mode.noun + " was " + location + ".";
  countryLink.href = wikipediaArticle(countryByCode.get(answer.code).article);
  cityLink.hidden = !answer.city;
  if (answer.city) {
    cityLink.href = answer.wiki
      ? "https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/" + answer.wiki
      : wikipediaArticle(answer.article);
  }
  if (won) {
    byId("guess-count").textContent = guesses.length;
    byId("guess-count-label").textContent = guesses.length === 1 ? "try used" : "tries used";
    byId("guess-counter").classList.remove("is-low");
  } else {
    markActiveGuess(null);
    globe.mark(answer, colorFor(revealHeat));
  }
  replay.focus({ preventScroll: true });
}

function wikipediaArticle(title) {
  return "https://en.wikipedia.org/wiki/" + encodeURIComponent(title.replaceAll(" ", "_"));
}

function submitPlace(place) {
  if (roundOver) return;
  const won = place === answer;
  const distance = won ? 0 : Math.max(1, Math.round(d3.geoDistance(place.center, answer.center) * EARTH_RADIUS_KM));
  const heat = won ? correctHeat : heatFor(distance);
  const guess = { place, distance, heat };
  guesses.push(guess);
  input.value = "";
  closeSuggestions();
  showMessage("");
  inspectPlace();
  appendHistory(guess);
  updateScore();
  const remaining = difficulty.tries - guesses.length;
  globe.mark(place, colorFor(heat));
  const announcement = place.name + ", " + formatDistance.format(distance) + " kilometers, " + heat.label + ".";
  if (won || !remaining) {
    finishRound(won);
    byId("turn-announcement").textContent = announcement + " " + byId("result-detail").textContent;
  } else {
    byId("turn-announcement").textContent = announcement + " " + remaining + (remaining === 1 ? " try left." : " tries left.");
    input.focus({ preventScroll: true });
  }
}

function submitGuess(event) {
  event.preventDefault();
  if (roundOver) return;
  const place = matches[selectedMatch] || mode.byTerm.get(normalize(input.value));
  closeSuggestions();
  if (!place) {
    showMessage(input.value.trim() ? "Choose a " + mode.noun + " from the suggestions." : "Enter a " + mode.noun + " to make a guess.");
    input.focus({ preventScroll: true });
    return;
  }
  if (guesses.some((guess) => guess.place === place)) {
    showMessage("You already guessed " + place.name + ".");
    input.select();
    return;
  }
  submitPlace(place);
}

function canInspectPlaces() {
  return difficulty.inspectPlaces && difficultySelect.value === "easy";
}

function inspectPlace(code, point, pin) {
  let place = canInspectPlaces() ? countryByCode.get(code) : undefined;
  if (place && mode === modes.capitals) {
    const cities = capitalsByCode.get(code);
    place = pin || cities.reduce((nearest, city) =>
      d3.geoDistance(point, city.point) < d3.geoDistance(point, nearest.point) ? city : nearest);
  }
  selectedPlace = place;
  mapSelection.hidden = !place;
  globe.inspect(place);
  byId("map-selection-title").replaceChildren(...(place ? [flagFor(place), placeName(place, "selected-location-name")] : []));
  mapSelectButton.hidden = !place || roundOver || guesses.some((guess) => guess.place === place);
}

function expandGlobe(expanded) {
  if (expanded) {
    globeDialog.append(globePanel);
    globeDialog.showModal();
  } else {
    globeDialog.close();
    globeHome.insertBefore(globePanel, globeHomeNext);
  }
  expandButton.setAttribute("aria-expanded", String(expanded));
  byId("map-expand-label").textContent = expanded ? "Exit expanded view" : "Expand";
  expandButton.focus({ preventScroll: true });
}

input.addEventListener("input", () => {
  showMessage("");
  showSuggestions();
});
input.addEventListener("focus", () => {
  if (input.value && !message.textContent) showSuggestions();
});
input.addEventListener("blur", (event) => {
  if (event.relatedTarget?.type !== "submit") closeSuggestions();
});
input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Escape" && !suggestions.hidden) {
    event.preventDefault();
    closeSuggestions();
  }
});
suggestions.addEventListener("pointerdown", (event) => event.preventDefault());
suggestions.addEventListener("click", (event) => {
  const option = event.target.closest('[role="option"]');
  if (option) {
    input.value = matches[Number(option.dataset.index)].name;
    closeSuggestions();
    input.focus({ preventScroll: true });
  }
});
form.addEventListener("submit", submitGuess);
hintButton.addEventListener("click", showHint);
byId("new-game").addEventListener("click", () => newRound());
replay.addEventListener("click", () => newRound());
byId("how-to").addEventListener("click", () => helpDialog.showModal());
modeButtons.forEach((button) => button.addEventListener("click", () => {
  if (mode === modes[button.dataset.mode]) return;
  mode = modes[button.dataset.mode];
  modeButtons.forEach((option) => option.setAttribute("aria-pressed", String(option === button)));
  newRound({ focus: false });
}));
difficultySelect.addEventListener("change", () => {
  difficulty = difficulties[difficultySelect.value];
  newRound({ focus: false });
});
expandButton.addEventListener("click", () => expandGlobe(!globeDialog.open));
globeDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  expandGlobe(false);
});
byId("map-dismiss").addEventListener("click", () => {
  inspectPlace();
  globe.canvas.focus({ preventScroll: true });
});
mapSelectButton.addEventListener("click", () => {
  if (!canInspectPlaces() || !selectedPlace || roundOver) return;
  if (guesses.some((guess) => guess.place === selectedPlace)) return;
  if (globeDialog.open) expandGlobe(false);
  submitPlace(selectedPlace);
});
byId("result-map-button").addEventListener("click", () => {
  inspectPlace();
  markActiveGuess(null);
  globe.focus(answer, colorFor(revealHeat));
  globe.canvas.focus({ preventScroll: true });
  globePanel.scrollIntoView({ block: "nearest" });
});
document.querySelectorAll("[data-map-action]").forEach((button) =>
  button.addEventListener("click", () => globe.apply(button.dataset.mapAction)));

newRound({ focus: false, announce: false });
