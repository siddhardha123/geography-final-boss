"use strict";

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
const globe = new Globe(byId("globe"), countryShapes, byId("map-scale"));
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
const atlasSearch = byId("atlas-search");
const atlasList = byId("atlas-list");
const lockPin = byId("lock-pin");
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
  spot: {
    places: countries, noun: "country", tries: 3, distance: "each pin and the target country’s center",
    title: ["Spot the ", "country"], intro: "Find the named country and pin it on the globe.",
  },
  explore: {
    title: ["Explore the ", "globe"], intro: "Follow the country labels or use the atlas to jump anywhere.",
  },
};
for (const mode of [modes.countries, modes.capitals]) {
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
let spotPin;

function roundTries() {
  return mode.tries ?? difficulty.tries;
}

function updateScore() {
  const tries = roundTries();
  const remaining = tries - guesses.length;
  byId("guess-count").textContent = remaining;
  byId("guess-count-label").textContent = remaining === 1 ? "try left" : "tries left";
  byId("guess-counter").classList.toggle("is-low", remaining <= (mode === modes.spot ? 1 : 3));
  byId("history-count").textContent = guesses.length + " / " + tries;
  byId("history-count").setAttribute("aria-label", guesses.length + " of " + tries + " guesses made");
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

function openMode(announce = true) {
  const exploring = mode === modes.explore;
  const spotting = mode === modes.spot;
  const [prefix, subject] = mode.title || ["Find the ", "mystery " + mode.noun];
  byId("title-prefix").textContent = prefix;
  byId("mystery-kind").textContent = subject;
  byId("mode-intro").textContent = mode.intro || "Spin the globe, make a guess, and follow the heat.";
  byId("new-game").hidden = exploring;
  byId("atlas-card").hidden = !exploring;
  byId("guess-card").hidden = exploring;
  byId("history-card").hidden = exploring;
  byId("round-settings").hidden = spotting;
  byId("distance-legend").hidden = exploring || spotting;
  byId("pin-controls").hidden = !spotting;
  byId("globe-reticle").hidden = !spotting;
  byId("distance-method").hidden = exploring;
  globe.showCountryLabels = exploring;
  globe.showSmallTargets = exploring || spotting;
  globe.keyboardPin = spotting;
  globe.canvas.setAttribute("aria-label", spotting
    ? "Interactive world globe. Use arrows to aim, Shift with arrows for fine movement, plus or minus to zoom, and Enter to place a pin at the center."
    : "Interactive world globe. Use arrow keys to rotate, plus or minus to zoom, and Home to reset.");

  if (exploring) {
    byId("globe-heading").textContent = "The globe";
    byId("globe-instructions").textContent = "Tap a country · Zoom for more labels";
    atlasSearch.value = "";
    showAtlasCountry();
    renderAtlas();
    globe.onPick = (code) => showAtlasCountry(code);
    globe.clear();
  } else {
    newRound({ focus: false, announce });
  }
}

function newRound({ focus = true, announce = true } = {}) {
  const spotting = mode === modes.spot;
  const tries = roundTries();
  const previous = mode.places.indexOf(answer);
  let next = Math.floor(Math.random() * (mode.places.length - Number(previous >= 0)));
  if (previous >= 0 && next >= previous) next += 1;
  answer = mode.places[next];
  guesses = [];
  roundOver = false;
  spotPin = undefined;
  bars = Array.from({ length: tries }, () => document.createElement("li"));
  byId("attempts").replaceChildren(...bars);
  historyList.replaceChildren();
  byId("guess-heading").textContent = spotting ? answer.name : "Make a guess";
  byId("country-count").textContent = spotting ? "Find this country on the globe" : mode.places.length + " " + mode.plural + " in the game";
  byId("distance-method").textContent = "Distances measured between " + mode.distance;
  byId("globe-heading").textContent = spotting ? "Find " + answer.name : "The globe";
  const guessingInstructions = canInspectPlaces()
    ? "Drag to spin · Tap a place to inspect"
    : "Drag to spin · Scroll or pinch to zoom";
  byId("globe-instructions").textContent = spotting ? "Drag to spin · Tap to place a pin" : guessingInstructions;
  globe.onPick = spotting ? selectSpotPin : canInspectPlaces() ? inspectPlace : undefined;
  byId("location-label").textContent = mode.noun === "capital" ? "Capital city name" : "Country name";
  input.placeholder = mode.noun === "capital" ? "Enter a capital city…" : "Enter a country…";
  if (!spotting) suggestions.setAttribute("aria-label", "Matching " + mode.plural);
  form.hidden = spotting;
  byId("pin-instructions").hidden = !spotting;
  hintRow.hidden = spotting || difficulty.hint === "off";
  hintButton.hidden = difficulty.hint !== "optional";
  hintMessage.hidden = true;
  if (!spotting && difficulty.hint === "upfront") showHint();
  result.hidden = true;
  countryLink.removeAttribute("href");
  cityLink.removeAttribute("href");
  input.value = "";
  closeSuggestions();
  showMessage("");
  showMapSelection();
  updateScore();
  globe.clear();
  if (spotting) updatePinControls("Tap a country to place a pin.");
  const prompt = spotting ? "Find " + answer.name + "." : "New " + mode.noun + " game.";
  byId("turn-announcement").textContent = announce ? prompt + " " + tries + " tries left." : "";
  if (focus) (spotting ? globe.canvas : input).focus({ preventScroll: true });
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
  const { place, distance, heat, point } = guess;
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
    showMapSelection();
    if (mode === modes.spot && !roundOver) setSpotPin(undefined, "Tap a country to place a pin.");
    globe.focus({ name: place.name, point: point ?? place.point }, colorFor(heat));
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
  byId("pin-instructions").hidden = true;
  result.hidden = false;
  result.dataset.outcome = won ? "win" : "loss";
  byId("result-icon").textContent = won ? "✦" : "↻";
  byId("result-title").textContent = won ? "You found it!" : "Out of guesses";
  const location = answer.city ? answer.name + ", " + answer.countryName : answer.name;
  byId("result-detail").textContent = won
    ? location + " in " + guesses.length + (guesses.length === 1 ? " try." : " tries.")
    : mode === modes.spot ? location + " is marked in green on the globe." : "The mystery " + mode.noun + " was " + location + ".";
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
  if (!(mode === modes.spot && globeDialog.open)) replay.focus({ preventScroll: true });
}

function wikipediaArticle(title) {
  return "https://en.wikipedia.org/wiki/" + encodeURIComponent(title.replaceAll(" ", "_"));
}

function submitPlace(place, point) {
  if (roundOver) return;
  const spotting = mode === modes.spot;
  const won = place === answer;
  const distance = won ? 0 : Math.max(1, Math.round(d3.geoDistance(point ?? place.center, answer.center) * EARTH_RADIUS_KM));
  const heat = won ? correctHeat : heatFor(distance);
  const guess = { place, distance, heat, point };
  guesses.push(guess);
  input.value = "";
  closeSuggestions();
  showMessage("");
  showMapSelection();
  appendHistory(guess);
  updateScore();
  const remaining = roundTries() - guesses.length;
  globe.mark(place, colorFor(heat), point);
  const announcement = place.name + ", " + formatDistance.format(distance) + " kilometers, " + heat.label + ".";
  if (won || !remaining) {
    finishRound(won);
    byId("turn-announcement").textContent = announcement + " " + byId("result-detail").textContent;
    if (spotting) updatePinControls(won ? "Correct! You pinned " + answer.name + "." : answer.name + " is marked in green.");
  } else {
    const remainingText = remaining + (remaining === 1 ? " try left." : " tries left.");
    byId("turn-announcement").textContent = announcement + " " + remainingText;
    if (spotting) updatePinControls("You pinned " + place.name + ". " + remainingText);
    else input.focus({ preventScroll: true });
  }
}

function submitGuess(event) {
  event.preventDefault();
  if (roundOver || mode === modes.spot || mode === modes.explore) return;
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
  return (mode === modes.countries || mode === modes.capitals) &&
    difficulty.inspectPlaces && difficultySelect.value === "easy";
}

function inspectPlace(code, point, pin) {
  let place = canInspectPlaces() ? countryByCode.get(code) : undefined;
  if (place && mode === modes.capitals) {
    const cities = capitalsByCode.get(code);
    place = pin || cities.reduce((nearest, city) =>
      d3.geoDistance(point, city.point) < d3.geoDistance(point, nearest.point) ? city : nearest);
  }
  showMapSelection(place);
}

function showMapSelection(place, detail = "") {
  selectedPlace = place;
  mapSelection.hidden = !place;
  globe.inspect(place);
  const description = byId("map-selection-description");
  description.hidden = !detail;
  description.textContent = detail;
  byId("map-selection-title").replaceChildren(...(place ? [flagFor(place), placeName(place, "selected-location-name")] : []));
  mapSelectButton.hidden = !place || mode === modes.explore || roundOver || guesses.some((guess) => guess.place === place);
}

function renderAtlas() {
  const query = normalize(atlasSearch.value);
  const matches = query
    ? countries.filter((country) => Number.isFinite(matchScore(country, query)))
    : countries;
  byId("atlas-count").textContent = query ? matches.length + " matches" : countries.length + " countries";
  byId("atlas-empty").hidden = matches.length > 0;
  atlasList.replaceChildren(...matches.map((country) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const title = document.createElement("span");
    const arrow = document.createElement("span");
    button.type = "button";
    button.className = "history-entry";
    button.dataset.country = country.code;
    if (country === selectedPlace) button.setAttribute("aria-current", "true");
    title.className = "country-label";
    title.textContent = country.name;
    arrow.className = "atlas-entry-arrow";
    arrow.textContent = "→";
    arrow.setAttribute("aria-hidden", "true");
    button.append(flagFor(country), title, arrow);
    item.append(button);
    return item;
  }));
  atlasList.scrollTop = 0;
}

function showAtlasCountry(code, center = false) {
  const country = countryByCode.get(code);
  const cities = country && capitalsByCode.get(code);
  const description = cities
    ? (cities.length === 1 ? "Capital · " : "Capitals · ") + cities.map(({ name }) => name).join(", ")
    : "";
  showMapSelection(country, description);
  atlasList.querySelector('[aria-current="true"]')?.removeAttribute("aria-current");
  if (!country) return;
  atlasList.querySelector('[data-country="' + code + '"]')?.setAttribute("aria-current", "true");
  if (center) {
    globe.flyTo(country.point);
    globePanel.scrollIntoView({ block: "nearest" });
  }
}

function updatePinControls(text) {
  byId("pin-status").textContent = text;
  lockPin.textContent = roundOver ? "Next country" : "Lock in pin";
  lockPin.disabled = !roundOver && !spotPin;
}

function setSpotPin(pin, prompt) {
  spotPin = pin;
  globe.aimAt(pin?.point);
  updatePinControls(prompt);
}

function selectSpotPin(code, point) {
  if (roundOver) return;
  const place = countryByCode.get(code);
  if (!place) {
    setSpotPin(undefined, "Tap inside a country or on a small-country dot.");
  } else if (guesses.some((guess) => guess.place === place)) {
    setSpotPin(undefined, "You already pinned this country. Pick another.");
  } else {
    setSpotPin({ place, point }, "Pin placed. Lock it in or move it.");
  }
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
  openMode();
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
  if (mode === modes.explore) showAtlasCountry();
  else showMapSelection();
  globe.canvas.focus({ preventScroll: true });
});
mapSelectButton.addEventListener("click", () => {
  if (!canInspectPlaces() || !selectedPlace || roundOver) return;
  if (guesses.some((guess) => guess.place === selectedPlace)) return;
  if (globeDialog.open) expandGlobe(false);
  submitPlace(selectedPlace);
});
byId("result-map-button").addEventListener("click", () => {
  showMapSelection();
  markActiveGuess(null);
  globe.focus(answer, colorFor(revealHeat));
  globe.canvas.focus({ preventScroll: true });
  globePanel.scrollIntoView({ block: "nearest" });
});
atlasSearch.addEventListener("input", renderAtlas);
atlasList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-country]");
  if (button) showAtlasCountry(button.dataset.country, true);
});
lockPin.addEventListener("click", () => {
  if (mode !== modes.spot) return;
  if (roundOver) {
    newRound();
  } else if (spotPin) {
    const { place, point } = spotPin;
    spotPin = undefined;
    globe.aimAt();
    submitPlace(place, point);
    if (!roundOver) globe.canvas.focus({ preventScroll: true });
    else if (globeDialog.open) lockPin.focus({ preventScroll: true });
  }
});
document.querySelectorAll("[data-map-action]").forEach((button) =>
  button.addEventListener("click", () => globe.apply(button.dataset.mapAction)));

openMode(false);
