# Geography Final Boss

Guess the mystery country or capital, one color-coded clue at a time. Spin an interactive globe, watch your guesses light up, and follow the heat toward the answer.

## Play locally

Clone this repository and open `index.html` in a modern browser. You can also serve the project over HTTP with Python 3.

```sh
git clone https://github.com/siddhardha123/geography-final-boss.git
cd geography-final-boss
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). The game assets are bundled locally. Only the optional Wikipedia and attribution links need internet access.

## How to play

Choose **Countries** or **Capitals**, then pick a difficulty.

| Difficulty | Guesses | Help |
| --- | ---: | --- |
| Easy | 12 | See the continent up front and tap places on the globe to identify them |
| Medium | 10 | Reveal the continent once per round |
| Hard | 7 | Solve the round without a hint |

Type a guess and use the autocomplete list or press Enter. Blue marks a distant guess, yellow and orange indicate that you are getting closer, and green shows the answer. Click a past guess to return to its location. The round ends when you find the answer or run out of guesses, and the result links to Wikipedia.

Drag the globe to rotate it, scroll or pinch to zoom, and use **Expand** for a larger view. With the globe focused, arrow keys rotate it, plus and minus zoom, and Home resets the view. Use the header button to switch between light and dark mode. The game follows your system theme until you choose one.

## Development

The game is plain HTML, CSS, and JavaScript. There is no build step or runtime package installation.

| File | Responsibility |
| --- | --- |
| `index.html` | Game layout and controls |
| `styles.css` | Responsive layout and theme colors |
| `game.js` | Rounds, difficulty, autocomplete, and scoring |
| `globe.js` | Canvas rendering, projection, and map gestures |
| `theme.js` | System theme detection and local preference |
| `assets/countries.js`, `assets/locations.js` | Country boundaries and capital coordinates |

Run the Playwright regression tests with Node.js and Python 3 installed.

```sh
npm ci
npx playwright install chromium
npm test
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a locally installed Chromium or Chrome executable to test with that browser. The suite covers Easy-only map inspection in both modes and theme switching without resetting a round.

Reports and contributions are welcome. For map or gameplay changes, include the mode, difficulty, and the country or capital you used to verify the behavior.

## Data and licensing

Distance clues use great-circle distances between country centers in Countries mode and between city coordinates in Capitals mode. Capitals mode includes some seats of government. Borders and most city coordinates come from [Natural Earth](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/), whose map data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/).

The game source is available under the [MIT License](LICENSE). The bundled D3 libraries and fonts retain their original licenses in [assets](assets/).
