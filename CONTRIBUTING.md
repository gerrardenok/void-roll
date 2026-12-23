# Contribution guide

Thank you for helping with Void Roll. These rules apply to every change.

## Pull requests only

Nobody pushes directly to `main` or `develop`. Every change, however small, goes through a pull request.

1. For a large change, open an issue first and agree on the idea.
2. Fork the repository, or create a branch in it if you have write access.
3. Create a branch from the latest `develop` and name it by the rules below.
4. Make your change and check it on iOS and Android. If you could test only one platform, say so in the pull request.
5. Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e`. After a change of the API run `npm run spec`: it updates `spec/openapi.yaml`, and the tests compare the server with it. After a change in C++ also run `npm run test:cpp --workspace @void-roll/game-native`, it needs CMake. The same checks run on every pull request. The apps are built in CI only by hand.
6. Open a pull request to `develop`. Describe what changed, why, and how you tested it. Add a screenshot or video for visual changes.
7. The pull request is merged after the maintainer approves it.

Keep each pull request to one topic. `develop` goes to `main` only for a release.

## Branch names

Format: `<type>/<short-description>`, or `<type>/<issue>-<short-description>` if there is an issue.

| Type       | Use it for                               |
| ---------- | ---------------------------------------- |
| `feature`  | New functionality or content             |
| `fix`      | Bug fixes                                |
| `refactor` | Code changes that do not affect behavior |
| `docs`     | Documentation                            |
| `test`     | Tests                                    |
| `chore`    | Dependencies, build and configuration    |

- Use only lowercase Latin letters, digits and single hyphens in the description.
- Keep the description to 2–5 words.
- Do not use other types.

Good: `feature/42-new-ball-pattern`, `fix/jump-on-slopes`, `docs/update-readme`

Bad: `my-branch`, `Feature/NewBall`, `fix/jump_bug`, `feature/new`

A pull request from a branch with a wrong name will not be merged until the branch is renamed.

## What does not fit

The game is free and has no ads. Pull requests that add advertising, paid content or purchases will not be accepted.

## License

By contributing, you agree that your work is released under the project's [MIT license](LICENSE). Submit only code and assets that you have the right to share, and name the source and license of any third-party material.
