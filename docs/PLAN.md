# Implementation plan

Status: `[x]` done, `[~]` in progress, `[ ]` not started. Updated together with the code.

## Structure

| Path | What it is |
| --- | --- |
| `mobile/` | React Native app (iOS and Android phones) |
| `backend/` | Leaderboard API: Serverless Framework, AWS Lambda, DynamoDB |
| `packages/level-generator/` | Procedural tracks, physics, autopilot and levels. Pure TypeScript |
| `packages/game-native/` | C++ ASCII renderer and motion sensors, as native modules |
| `packages/api-contract/` | Request and response schemas shared by the app and the backend |

Key decisions:

- The renderer is C++: one frame samples the terrain about 30,000 times, too much for Hermes at 60 fps.
  It is a pure function (scene buffer in, character grid out), so it is also testable on a desktop.
- Skia draws the character grid with one shader. All sound is synthesized with Web Audio nodes.
- Settings, records and paths are one versioned JSON document on the device.
- The API URL and key come from environment variables, stored in GitHub Secrets for CI builds.

## 1. Foundation
- [x] npm workspaces, TypeScript, ESLint, Prettier
- [ ] React Native 0.89 app shell for iOS and Android

## 2. Level generator
- [x] Seeded random, track builder (bends, hills, bridges), 15 obstacle kinds, 8 locations
- [x] Physics simulation and autopilot
- [x] 50 levels proven passable by the autopilot, star tasks
- [x] Tracks from drawings, share codes
- [x] Unit tests

## 3. Native module
- [ ] C++ ASCII renderer: road, scenery, sky, ball patterns, particles
- [ ] Desktop test for the renderer
- [ ] Motion sensors for iOS and Android

## 4. App core
- [ ] Translations in separate files: English, Belarusian, Russian, Arabic (right to left)
- [ ] Local JSON storage
- [ ] Scaling for phone sizes
- [ ] Game loop, tilt steering, flick to jump, touch areas and buttons
- [ ] Synthesized effects and music

## 5. Screens
- [ ] Loading, nickname, home
- [ ] Free Roll: new track, daily track, last run
- [ ] Levels: 5 locations, stars, rewards, ranks
- [ ] My Path: draw, scenery, music, save, share, receive
- [ ] HUD, minimap, countdown, pause, results
- [ ] Interactive tutorial
- [ ] Customize, leaderboard, settings, about

## 6. Backend
- [ ] Leaderboard and nickname API with an API key
- [ ] Local run with serverless-offline and end-to-end tests
- [ ] App connected to the API, works offline

## 7. Assets
- [ ] App icons, splash screen, fonts

## 8. Delivery
- [ ] CI on every branch: lint, types, tests, Trivy, Sonar
- [ ] Build and publish workflows for Android, iOS and the backend

## 9. Verification
- [ ] Android emulator
- [ ] iOS simulator
- [ ] End-to-end tests with Maestro
