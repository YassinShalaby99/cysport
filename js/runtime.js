// Where CySport runs: false when the PC server sends these files; scripts/build-mobile.js sets it to true for the phone app.
export const STANDALONE = true;
// The phone app's files on a website (the iPhone version, on GitHub Pages) rather than inside the Android app:
// set to true by scripts/build-mobile.js (buildWeb). It turns on the service worker that lets it open offline.
export const HOSTED = true;
