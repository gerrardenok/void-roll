# Implementation plan

Status: `[x]` done, `[~]` in progress, `[ ]` not started. Updated together with the code.

## Structure

| Path                        | What it is                                                        |
| --------------------------- | ----------------------------------------------------------------- |
| `mobile/`                   | React Native app (iOS and Android phones)                         |
| `backend/`                  | Leaderboard API: Serverless Framework, AWS Lambda, DynamoDB       |
| `packages/level-generator/` | Procedural tracks, physics, autopilot and levels. Pure TypeScript |
| `packages/game-native/`     | C++ ASCII renderer and motion sensors, as native modules          |
| `packages/api-contract/`    | Request and response schemas shared by the app and the backend    |

Key decisions:

- The renderer is C++: one frame samples the terrain about 30,000 times, too much for Hermes at 60 fps.
  It is a pure function (scene buffer in, character grid out), so it is also testable on a desktop.
- Skia draws the character grid with one shader. All sound is synthesized with Web Audio nodes.
- Settings, records and paths are one versioned JSON document on the device.
- The API URL and key come from environment variables, stored in GitHub Secrets for CI builds.

## 1. Foundation

- [x] npm workspaces, TypeScript, ESLint, Prettier
- [x] React Native 0.89 app shell for iOS and Android

## 2. Level generator

- [x] Seeded random, track builder (bends, hills, bridges), 15 obstacle kinds, 8 locations
- [x] Physics simulation and autopilot
- [x] 50 levels proven passable by the autopilot, star tasks
- [x] Tracks from drawings, share codes
- [x] Unit tests

## 3. Native module

- [x] C++ ASCII renderer: road, scenery, sky, ball patterns, particles
- [x] Calm road at speed: no patterns that flicker, checked by a test
- [x] Fine points in the upper part of the screen that turn into large characters at the bottom
- [x] Thin lines and stripes far away do not blink, checked by a test
- [x] The exit button closes the app on iOS too
- [ ] Frame rate of the detailed picture on a cheap Android phone
- [ ] Calmer scenery at speed
- [x] Desktop tests for the renderer: pictures compared with the rules, unit tests in C++
- [x] Motion sensors for iOS and Android
- [~] Trial of a real 3D scene on the video chip (`cpp/gpu`, sokol_gfx, Metal and OpenGL ES 3): characters lie on the surfaces and grow from points. To decide after a measurement on real phones
- [x] Scenery of all eight locations in the 3D scene, with borders between them: shores, waterfalls, the torn edge of the void
- [x] New Year look from December 24 to January 7: snow, dressed trees, a toy ball. Only in the 3D scene

## 4. App core

- [x] Translations in separate files: English, Belarusian, Russian, Ukrainian, Polish, German, Italian, Georgian, Arabic (right to left)
- [x] Local JSON storage
- [x] Scaling for phone sizes
- [x] Game loop, tilt steering, tap to jump, touch areas for phones without the sensor
- [x] Synthesized effects and music
- [x] Unit tests for the state, the rules and the engine

## 5. Screens

- [x] Loading, nickname, home
- [x] Free Roll: new track, daily track, last run
- [x] Levels: 5 locations as chapters, stars, rewards, ranks
- [x] My Path: draw, scenery, music, save, share, receive
- [x] HUD, minimap, countdown, pause, results
- [x] Interactive tutorial
- [x] Choice of the language on the first start
- [x] Congratulations for a record, with the place in the world
- [x] Customize, leaderboard, settings, about
- [x] Colors for every location, the classic single color as a theme
- [x] New Year logo and a letter with a greeting on the home screen; a choice between the look of special events and the usual one
- [ ] Setting for calm graphics

## 6. Backend

- [x] Leaderboard and nickname API with an API key
- [x] Local run with serverless-offline and end-to-end tests
- [x] App connected to the API, works offline
- [x] Unit tests for the rules, the transactions and the contract
- [x] OpenAPI specification, compared with the real server in tests

## 7. Assets

- [x] App icons, splash screen, fonts

## 8. Delivery

- [x] CI on every pull request: lint, types, tests, Trivy. App builds are started by hand
- [~] CodeQL waits for the repository to be public, Sonar for its token
- [x] Build and publish workflows for Android, iOS and the backend
- [x] Own pipeline of the backend, starts only when its files change
- [x] Backend in AWS (eu-central-1): alarms, dashboard, logs for 14 days, closes itself at the monthly limit

## 9. Verification

- [x] Android emulator (Android 14, debug build)
- [x] Review of the whole code, findings fixed
- [x] Android release build on the emulator
- [x] iOS simulator (iPhone, release build, Maestro in CI)
- [ ] Real phones: tilt, sound, vibration
- [x] End-to-end tests with Maestro: pass on Android and iOS
