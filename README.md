# Geography Final Boss

A hot-and-cold geography game for guessing countries and capital cities on an interactive globe.

[**Play online**](https://siddhardha123.github.io/geography-final-boss/) · [Run locally](#run-locally) · [MIT license](LICENSE)

![Geography Final Boss in dark mode, with four guesses on the globe and Slovenia marked red hot at 165 km.](docs/gameplay.png)

## How to play

1. Choose **Countries** or **Capitals**, then pick a difficulty.
2. Enter a guess and use its distance and color to narrow down the answer. Blue means far away, orange means close, and green marks the answer.
3. Select any past guess to jump to its location. After a win or loss, follow the Wikipedia link to read about the answer.

| Difficulty | Guesses | Help |
| --- | ---: | --- |
| **Easy** | 12 | See the continent up front and identify places by tapping the globe |
| **Medium** | 10 | Reveal the continent once per round |
| **Hard** | 7 | Use the distance clues from your guesses |

Drag to spin the globe. Scroll, pinch, or double-click to zoom into the area you’re pointing at. Shift-double-click zooms back out. Use **Expand** for a larger view and check the scale bar for distances at the center of the map. With the globe focused, use the arrow keys to rotate, plus and minus to zoom, and Home to reset the view. The header theme switch saves your light or dark mode preference.

**Explore** adds country labels to the globe. Rotate and zoom to see more names, tap a country for its capital, or use the searchable atlas to jump to any of the 197 countries in the game.

**Spot the Country** gives you a country name and three tries to pin its location. Tap inside its border or use a dot for a small country. You can move your pin before you lock it in. With the globe focused, press Enter to pin the center or hold Shift with the arrow keys to aim more precisely.

## Run locally

Clone the repo and open [`index.html`](index.html) in a modern browser. To serve it over HTTP with Python 3, run these commands and open [localhost:8000](http://localhost:8000/).

```sh
git clone https://github.com/siddhardha123/geography-final-boss.git
cd geography-final-boss
python3 -m http.server 8000 --bind 127.0.0.1
```

The game assets are bundled locally for offline play. GitHub Pages serves the same static files from the root of `main`.

## Development

The game uses plain HTML, CSS, and JavaScript with D3 for the globe projection. It runs directly in the browser without a build step.

| File | Responsibility |
| --- | --- |
| `index.html` | Game layout and controls |
| `styles.css` | Responsive layout and theme colors |
| `game.js` | Rounds, difficulty, autocomplete, and distance clues |
| `globe.js` | Canvas rendering, projection, and map gestures |
| `theme.js` | System theme detection and local preference |
| `assets/countries.js`, `assets/locations.js` | Country boundaries and capital coordinates |

### Tests

Run the Playwright regression tests with Node.js and Python 3 installed.

```sh
npm ci
npx playwright install chromium
npm test
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a locally installed Chromium or Chrome executable to test with that browser. The suite covers zoom and touch gestures, difficulty-based inspection, theme switching, the country atlas, and scoring confirmed pins.

Reports and contributions are welcome. For map or gameplay changes, include the mode, difficulty, and the country or capital you used to verify the behavior.

## Data and licensing

Distance clues use great-circle distances between country centers in Countries mode and between city coordinates in Capitals mode. Capitals mode includes some seats of government. Borders and most city coordinates come from [Natural Earth](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/), whose map data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/).

The game source is available under the [MIT License](LICENSE). The bundled D3 libraries and fonts retain their original licenses in [assets](assets/).
