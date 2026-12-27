# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

VOID//ROLL is a single-player mobile game (React Native, iOS and Android): a ball rolls along a procedurally generated road, and the whole world is drawn in ASCII characters. npm workspaces, Node.js 24.

## Commands

From the root:

```sh
npm run format:check      # npm run format fixes it
npm run lint
npm run typecheck         # all workspaces; also generates mobile/src/config/env.generated.ts
npm test                  # unit tests of all workspaces; game-native needs a C++20 compiler
npm run test:e2e          # backend with serverless-offline and DynamoDB Local, needs Java 17+
npm run spec              # rewrites spec/openapi.yaml after a change of the API contract
npm run test:cpp --workspace @void-roll/game-native   # C++ unit tests, needs CMake
```

Lint uses type information and imports the generated `env.generated.ts`, so in a fresh checkout run `npm run env --workspace @void-roll/mobile` first.

One test (Vitest everywhere):

```sh
npm test --workspace @void-roll/level-generator -- test/track.test.ts -t "part of the name"
npm run test:e2e --workspace @void-roll/backend -- -t "part of the name"
```

Run it (first copy `mobile/.env.example` and `backend/.env.example` to `.env`):

```sh
npm run dev --workspace @void-roll/backend      # API on port 3000
npm run start --workspace @void-roll/mobile     # Metro
npm run android --workspace @void-roll/mobile   # first: adb reverse tcp:3000 tcp:3000
npm run ios --workspace @void-roll/mobile       # first: cd mobile/ios && pod install
npm run test:e2e --workspace @void-roll/mobile  # Maestro flows on a running device, found by testID
```

To see a change of the renderer without a phone: `npm run preview --workspace @void-roll/game-native` writes a PNG of every location to `packages/game-native/build/preview`. A still picture hides flicker: a pattern that repeats along the road must fade with speed (`fast_`) or be smeared over the way of a few frames (`stripes`, `Slice::smear`), and a line thinner than a row of the screen must still fill one (`band`, `border`), or it blinks far away. Tests in `world_test.cpp` and `detail_test.cpp` count what changes and flashes.

## Prototypes

New ideas for the picture are tried in a browser first and move to the app after the user has approved them. `prototypes/` has a folder for every idea; `npm run prototype -- decorations` builds it into one HTML file and opens it. `prototypes/engine` compiles the same C++ and shaders as in the app to WebAssembly and WebGL 2, so an approved picture needs no second version. See `prototypes/README.md`.

## Architecture

The path of one frame crosses four places:

1. `mobile/src/game/engine.ts`: the `game` singleton owns the only loop. It steps the `Simulation` at a fixed 1/120 s and drives the picture, sound and haptics. The menu shows the same scene, rolled by the autopilot.
2. `packages/level-generator`: pure TypeScript without React Native. `Track` generates the road lazily, one array item per metre; `Simulation` is the physics and knows nothing about the screen.
3. `packages/game-native`: `SceneWriter` (`src/scene.ts`) packs the simulation into a flat `Float64Array`; the C++ TurboModule turns it into two grids: the characters, and the detail, the same view in points three times smaller with their depth. C++ because a frame samples the terrain about 100,000 times. Everything in `cpp/` except `AsciiRendererModule.cpp` builds without a JavaScript engine, which is how the tests and the preview run it on a computer.
4. `mobile/src/render/GridView.ts`: draws both grids with one Skia shader (`gridSource.ts`) straight into the native view: points in the upper part of the screen, characters that grow towards the bottom, and a ball always made of characters. The numbers of this look are in `gridLook.ts`. `tools/picture.ts` of game-native repeats the shader for the preview, so change both. The colors come from `theme/scenePalette.ts`: one pair for every location and part of the scene. Frames never go through React.

The 3D scene (`packages/game-native/cpp/gpu`, on trial) replaces steps 3 and 4 where the phone has Metal or OpenGL ES 3; otherwise the app falls back to the grids. `FrameBuilder` turns the same packed scene into plain numbers, `SceneRenderer` draws them with `sokol_gfx`, `SceneHost` owns the drawing thread. What stands beside the road is in `Scenery.cpp`, together with the dressed trees of the New Year and its greeting; `SceneHeader.Holiday` turns them on. The app sets it when `isFestive()`: the day is one of `game/holiday.ts` and the player left the special events on in Customize. The same call dresses the logo and brings the letter to the home screen. Three passes: the lit picture, the characters in the full size of the screen, both together. A character belongs to a place on a surface (`letters` in `scene.glsl`), so it never changes or trembles, it only grows on the way to the player. After a change of `scene.glsl` run `npm run shaders` (needs `sokol-shdc`); `npm run preview:gpu` draws pictures and `npm run test:gpu` looks for leaks, both on a Mac. `third_party/sokol/sokol_gfx.h` has a small patch, marked `VOID//ROLL`: keep it when updating.

React is only the layer above. `App.tsx` picks what to show by `phase` from the session store, and screens call methods of `game` or functions of `game/flow.ts` (navigation, sign-in, links, back button). There is no navigation library.

State is in Zustand stores in `mobile/src/state/`:

- `session.ts`: what is on the screen now, never saved.
- `profile.ts`: settings, records and paths, saved as one versioned JSON document. A new field needs a default in `createDefaults`; a change of the meaning of an old one needs a new `VERSION` and a step in `migrateProfile`.
- `leaderboard.ts`: offline first. Records wait in `profile.unsent` until the server takes them, and the game must work with no server at all.

`packages/api-contract` holds the Zod schemas for both the app and the backend, and the source of `spec/openapi.yaml`. Backend handlers are wrapped in `endpoint()` (`backend/src/lib/http.ts`), which checks the API key, the input and the output. All data is in one DynamoDB table; its keys are described in `backend/src/storage/table.ts`.

## What breaks silently

- **Track generation is deterministic.** Everybody gets the same daily track from the seed of the day, so any change in the numbers or in the order of random calls splits the leaderboard. The snapshots in `level-generator/test/numbers.test.ts` guard this: do not simply update them.
- **TypeScript and C++ share numbers**: the scene header, `Biome`, `ObstacleType`, `Burst`, `Part`, the list of glyphs, `DETAIL` and the size of the ball preview. Change both sides together; `game-native/test/layout.test.ts` compares them. Never reorder the enums.
- **Share codes and saved paths** outlive versions of the app: the order of `TUNE_NAMES` is saved data, and `decodeTrack` trusts nothing in a link.
- **The backend is deployed before the apps** and must keep understanding the versions already published.
- **`playerId` works like a password**: it must never appear in an answer about other players.
- **The version** is written in `mobile/package.json`, `mobile/app.json`, `mobile/android/app/build.gradle` and twice as `MARKETING_VERSION` in the Xcode project. A test compares them.
- **`mobile/ios` and `mobile/android` are edited by hand** and committed. Expo is used only to build and publish (EAS), there is no prebuild.

A new language needs an entry in `i18n/languages.ts`, a file in `i18n/locales/`, a line in `i18n/translate.ts`, `CFBundleLocalizations` in `Info.plist`, and a font if JetBrains Mono lacks its letters. `en.json` defines the keys, and every other language must have all of them. Arabic is right to left: use `start`/`end` in styles, and `left`/`right` only where the side is physical (touch controls) or both are equal.

Unit tests in `mobile/` cover logic only and mock the native modules in `test/setup.ts`. Screens and drawing are checked by the Maestro flows.

## Workflow

- Branch from `develop` and open pull requests to `develop`; never push to `main` or `develop` directly. `develop` goes to `main` only for a release.
- Branch names: `<type>/<short-description>` or `<type>/<issue>-<short-description>`, where the type is `feature`, `fix`, `refactor`, `docs`, `test` or `chore`, and the description is 2–5 lowercase words with hyphens.
- A merge into `main` deploys the backend if its files changed. The apps are published only by hand, see `docs/RELEASE.md`.
- `docs/PLAN.md` holds the status of the work and is updated together with the code.
- No ads, paid content or purchases: such changes are not accepted.
