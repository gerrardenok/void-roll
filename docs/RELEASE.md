# Release

The apps are built and sent to the stores by [Expo](https://expo.dev/accounts/mvataleu/projects/void-roll), and only when somebody starts it. A pull request runs the checks, a merge publishes nothing.

1. Write the new version into `mobile/package.json`, `mobile/app.json`, `mobile/android/app/build.gradle`, `MARKETING_VERSION` of the iOS project and the badge in `README.md`. A test checks that they are the same. Expo counts the build numbers.
2. Merge `develop` into `main` and publish:

```sh
gh workflow run publish.yml --ref main -f platform=ios   # or android, all
```

The same from a computer, without GitHub: `npm run publish:store --workspace @void-roll/mobile -- --platform ios`. Expo takes the last commit.

An iPhone build comes to TestFlight, an Android build to the internal track of Google Play. From there it is sent to all players by hand, in App Store Connect and Play Console.

The backend has its own pipeline, [backend.yml](../.github/workflows/backend.yml). It is tested in pull requests that change it and deployed when the change comes to `main`, or by hand: `gh workflow run backend.yml --ref develop`. So the server is always updated before the apps, and it must keep understanding the apps that are already published. What it understands is described in [openapi.yaml](../spec/openapi.yaml).

## Secrets

GitHub → Settings → Secrets and variables → Actions. Better in the `production` environment, so that a release can also wait for an approval.

| Secret         | What it is                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `API_URL`      | Address of the backend, to check it after a deployment. Without a slash at the end                      |
| `API_KEY`      | The key both the app and the backend use. Make one with `openssl rand -hex 32`                          |
| `AWS_ROLE_ARN` | AWS role that GitHub may take, made by [github-access.yml](../backend/infrastructure/github-access.yml) |
| `ALARM_EMAIL`  | Where AWS sends warnings about errors and costs                                                         |
| `EXPO_TOKEN`   | Access token of the Expo account, for publish.yml                                                       |
| `SONAR_TOKEN`  | Optional. Without it the Sonar analysis is skipped                                                      |

Variables, all optional: `AWS_REGION` (`eu-central-1`), `SONAR_HOST_URL`.

Expo keeps the rest, in the environment `production` of the project: the same `API_URL` and `API_KEY`. It also keeps the signing keys of both apps and the access to the stores. `PLAY_GAMES_APP_ID` turns on Play Games.

## The first release

1. Write `API_KEY` and `ALARM_EMAIL` into `backend/.env.prod` (git ignores it) and deploy the backend once from a computer: `npm run deploy --workspace @void-roll/backend -- --stage prod`. Save the address it prints as `API_URL` in GitHub and Expo, and confirm the subscription in the letter from AWS.
2. Create the app `com.gerrardenok.voidroll` in Play Console and App Store Connect. Google wants the first Android build uploaded by hand.
3. Until the app is published in Google Play for the first time, `releaseStatus` in `mobile/eas.json` stays `draft`: Google takes nothing else. Then remove it.
4. Turn on Game Center for the app id in the Apple Developer account, the app asks for it.

## Costs and errors

Everything is in [monitoring.yml](../backend/infrastructure/monitoring.yml): the dashboard `void-roll-prod` in CloudWatch, eight alarms and a monthly budget of $5 for this project alone. Logs are deleted after 14 days.

The budget finds the costs by the tag `project`. A day after the first deployment turn it on once: AWS Billing → Cost allocation tags → `project` → Activate. Until then the budget shows zero, and only the alarms guard the costs.

AWS has no switch that stops all spending, so the backend limits itself:

| When                                   | What happens                    |
| -------------------------------------- | ------------------------------- |
| Over 10 requests a second              | The rest is refused             |
| $3 spent in a month, or unusual errors | A letter                        |
| $4.50 spent, or 100,000 requests a day | The API closes itself, a letter |

A closed API costs almost nothing, and the game works without the leaderboard. It stays closed until you open it: `npm run api:open --workspace @void-roll/backend`. AWS counts the money with a delay of up to a day, so the last sum can be a little higher.

## Remove a player from the leaderboard

There is no admin page. In the DynamoDB console open the table `void-roll-prod`, find the row in the index `byDistance` by the nickname and delete it. Then lower `players` by one in the row `TOTAL` of the same board.

## What the API key protects

The key is in no file of the repository, but it is inside the published app, and somebody determined can take it out of there. It keeps away random traffic, not a skilled attacker. So the server also checks every request, limits the request rate, refuses impossible scores and never shows player ids.

To change the key, publish an app with the new one first: older versions lose the leaderboard as soon as the server changes, the game itself keeps working.
