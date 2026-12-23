# Release

A tag `vX.Y.Z` on `main` runs [release.yml](../.github/workflows/release.yml): all checks, then both apps are built, then published (Google Play, internal track; TestFlight). The version comes from the tag.

The backend has its own pipeline, [backend.yml](../.github/workflows/backend.yml). It is tested in pull requests that change it and deployed when the change comes to `main`, or by hand: `gh workflow run backend.yml --ref develop`. So the server is always updated before the apps, and it must keep understanding the apps that are already published. What it understands is described in [openapi.yaml](../spec/openapi.yaml).

```sh
git switch main && git pull
git tag v1.0.0 && git push origin v1.0.0
```

Until the values below are set, the release fails at the first step that needs them. CI on branches needs none of them.

## Secrets

GitHub → Settings → Secrets and variables → Actions. Better in the `production` environment, so that a release can also wait for an approval.

| Secret                                                                   | What it is                                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `API_URL`                                                                | Address of the backend, without a slash at the end. `serverless deploy` prints it                       |
| `API_KEY`                                                                | The key both the app and the backend use. Make one with `openssl rand -hex 32`                          |
| `AWS_ROLE_ARN`                                                           | AWS role that GitHub may take, made by [github-access.yml](../backend/infrastructure/github-access.yml) |
| `ALARM_EMAIL`                                                            | Where AWS sends warnings about errors and costs                                                         |
| `ANDROID_KEYSTORE_BASE64`                                                | `base64 -i release.keystore`                                                                            |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Signing of the Android app                                                                              |
| `PLAY_SERVICE_ACCOUNT_JSON`                                              | Google Cloud service account with access to Play Console                                                |
| `APPLE_TEAM_ID`                                                          | Apple Developer team                                                                                    |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_BASE64`                          | App Store Connect API key                                                                               |
| `SONAR_TOKEN`                                                            | Optional. Without it the Sonar analysis is skipped                                                      |

Variables, all optional: `AWS_REGION` (`eu-central-1`), `PLAY_TRACK` (`internal`), `PLAY_STATUS` (`completed`), `PLAY_GAMES_APP_ID`, `BOOSTY_URL`, `SONAR_HOST_URL`.

## The first release

1. Write `API_KEY` and `ALARM_EMAIL` into `backend/.env.prod` (git ignores it) and deploy the backend once from a computer: `npm run deploy --workspace @void-roll/backend -- --stage prod`. Save the address it prints as `API_URL`, and confirm the subscription in the letter from AWS.
2. Create the app `com.voidroll` in Play Console and App Store Connect. Google wants the first Android build uploaded by hand.
3. Until the app is published in Google Play for the first time, set the variable `PLAY_STATUS` to `draft`: Google takes nothing else.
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
