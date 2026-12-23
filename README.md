# VOID//ROLL

A single-player mobile game about a ball, a road and the void below it. Roll as far as you can, keep your balance and don't fall off. The whole world is drawn in ASCII characters.

- **Platforms**: iOS and Android, built with React Native
- **Free**: the whole game, with nothing to buy
- **No ads**: none, ever
- **Open source**: under the MIT license

The game is in early development.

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

| Path                        | What it is                                                 |
| --------------------------- | ---------------------------------------------------------- |
| `mobile/`                   | The app                                                    |
| `backend/`                  | Nicknames and the leaderboard: AWS Lambda and DynamoDB     |
| `packages/level-generator/` | Tracks, physics and levels                                 |
| `packages/game-native/`     | The ASCII renderer in C++ and the motion sensors           |
| `packages/api-contract/`    | Requests and responses, shared by the app and the backend  |
| `spec/`                     | The API in OpenAPI, made from the contract: `npm run spec` |

Checks: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run test:cpp --workspace @void-roll/game-native` for the renderer. See also the [plan](docs/PLAN.md) and [how to release](docs/RELEASE.md).

## Contributing

Ideas, fixes and new content are welcome. All changes go through pull requests, and branch names follow a strict format. Read the [contribution guide](CONTRIBUTING.md) before you start.

## Support the author

The game is free and will stay that way. If you like it, you can support the author, entirely by choice: donate on [Boosty](https://boosty.to/gerrardenok), contribute to the project, share the game with a friend or star the [repository](https://github.com/gerrardenok/void-roll).

## License

[MIT](LICENSE) © 2026 Mikhail Vataleu

You may use, change, distribute and sell this code, including in commercial products. Keep the author's name and the license text with every copy or substantial portion of it.
