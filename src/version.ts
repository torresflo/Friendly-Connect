/**
 * The app's version, from `package.json` - the number a release tag must match
 * (`.github/workflows/release.yml` checks). A named import, so the bundle gets
 * this one string and not the whole manifest.
 */
export { version as APP_VERSION } from '../package.json'
