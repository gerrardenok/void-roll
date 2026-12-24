# VOID//ROLL

[![CI](https://github.com/gerrardenok/void-roll/actions/workflows/ci.yml/badge.svg?event=pull_request)](https://github.com/gerrardenok/void-roll/actions/workflows/ci.yml)
[![Backend](https://github.com/gerrardenok/void-roll/actions/workflows/backend.yml/badge.svg)](https://github.com/gerrardenok/void-roll/actions/workflows/backend.yml)
[![Version](https://img.shields.io/badge/version-1.0.0-4f9dff)](docs/RELEASE.md)
![Platforms](https://img.shields.io/badge/platforms-iOS%20%7C%20Android-lightgrey)
[![React Native](https://img.shields.io/badge/React%20Native-0.89-61dafb?logo=react&logoColor=white)](https://reactnative.dev)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

A single-player mobile game about a ball, a road and the void below it. Roll as far as you can, keep your balance and don't fall off. The whole world is drawn in ASCII characters.

![Four locations of the game: forest, canyon, city and void](docs/images/locations.webp)

- **Platforms**: iOS and Android, built with React Native
- **Free**: the whole game, with nothing to buy
- **No ads**: none, ever
- **Open source**: under the MIT license

The game is in early development.

## Support the project

The game is free and will stay that way. If you like it, you can support its development with a donation, entirely by choice:

[![Support on Boosty](https://img.shields.io/badge/Boosty-support-F15F2C?style=for-the-badge&logo=boosty&logoColor=white)](https://boosty.to/gerrardenok)
[![Support on Patreon](https://img.shields.io/badge/Patreon-support-000000?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/cw/gerrardenok)

It also helps to star the repository, share the game with a friend or contribute.

## How it is built

A cross-platform React Native app with its own game engine. The engine generates the roads, moves the ball and draws every frame as a grid of characters; React Native is there for the menus and the phone.

| Component           | What it does                                                          | Where                       |
| ------------------- | --------------------------------------------------------------------- | --------------------------- |
| **App**             | Screens, controls, sound and the game loop, in TypeScript             | `mobile/`                   |
| **Level generator** | Endless roads, levels and the physics of the ball, in pure TypeScript | `packages/level-generator/` |
| **Renderer**        | Turns the 3D scene into ASCII, in C++. Also reads the motion sensors  | `packages/game-native/`     |
| **Backend**         | Nicknames and the leaderboard, on AWS Lambda and DynamoDB             | `backend/`                  |
| **API contract**    | Requests and responses, shared by the app and the backend             | `packages/api-contract/`    |

The API is described in OpenAPI in `spec/`, made from the contract.

## Run it

You need Node.js 24, and the [React Native environment](https://reactnative.dev/docs/set-up-your-environment) for the app. The local backend also needs Java 17 or newer.

```sh
npm install
cp mobile/.env.example mobile/.env
cp backend/.env.example backend/.env

npm run dev --workspace @void-roll/backend      # the API on port 3000

npm run start --workspace @void-roll/mobile     # Metro
npm run android --workspace @void-roll/mobile   # first: adb reverse tcp:3000 tcp:3000
npm run ios --workspace @void-roll/mobile       # first: cd mobile/ios && pod install
```

The game works without the backend, only the leaderboard is empty.

Checks: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run test:cpp --workspace @void-roll/game-native` for the renderer. See also the [plan](docs/PLAN.md) and [how to release](docs/RELEASE.md).

## Contributing

Ideas, fixes and new content are welcome. All changes go through pull requests, and branch names follow a strict format. Read the [contribution guide](CONTRIBUTING.md) before you start.

## License

[MIT](LICENSE) © 2026 Mikhail Vataleu

You may use, change, distribute and sell this code, including in commercial products. Keep the author's name and the license text with every copy or substantial portion of it.
