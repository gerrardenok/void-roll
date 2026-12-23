import { ApiGatewayV2Client, UpdateStageCommand } from '@aws-sdk/client-apigatewayv2';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import type { SNSEvent } from 'aws-lambda';
import { requireEnv } from '../lib/env';

/** Sent by hand when the reason is gone: npm run api:open. */
export interface OpenRequest {
  open: true;
}

const gateway = new ApiGatewayV2Client();
const notifications = new SNSClient();

/**
 * Closes the API when the money or the requests of the day run out. The gateway then refuses
 * everything itself: no function runs, no table is read, and the app goes on without the server.
 */
export async function handler(event: SNSEvent | OpenRequest): Promise<void> {
  const open = 'open' in event;
  await gateway.send(
    new UpdateStageCommand({
      ApiId: requireEnv('API_ID'),
      StageName: '$default',
      DefaultRouteSettings: {
        ThrottlingRateLimit: open ? Number(requireEnv('RATE_LIMIT')) : 0,
        ThrottlingBurstLimit: open ? Number(requireEnv('BURST_LIMIT')) : 0,
      },
    }),
  );
  const reason = open ? 'by hand' : (event.Records[0]?.Sns.Subject ?? 'for an unknown reason');
  await notifications.send(
    new PublishCommand({
      TopicArn: requireEnv('ALERTS_TOPIC'),
      Subject: open ? 'Void Roll: the API is open' : 'Void Roll: the API is CLOSED',
      Message: open
        ? 'The leaderboard works again.'
        : `Closed because: ${reason}\n\nThe game works without the leaderboard. To open the API again:\nnpm run api:open --workspace @void-roll/backend`,
    }),
  );
}
