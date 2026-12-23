import { stringify } from 'yaml';
import type { z } from 'zod';
import { createDocument } from 'zod-openapi';
import type { ZodOpenApiResponseObject, ZodOpenApiResponsesObject } from 'zod-openapi';
import {
  API_KEY_HEADER,
  claimNicknameSchema,
  errorSchema,
  healthSchema,
  leaderboardQuerySchema,
  leaderboardSchema,
  nicknameStatusSchema,
  ROUTES,
  submitScoreSchema,
  submittedScoreSchema,
} from './index.ts';

const json = (description: string, schema: z.ZodType): ZodOpenApiResponseObject => ({
  description,
  content: { 'application/json': { schema } },
});

/** Every endpoint except the health check answers with these too. */
const FAILURES = {
  '400': json('The input is wrong. The message says where', errorSchema),
  '401': json('The API key is missing or wrong', errorSchema),
  '429': {
    description:
      'Too many requests, or the API is closed until more money is allowed. Comes from the gateway, so the body is not an Error',
  },
  '500': json('The server broke', errorSchema),
} satisfies ZodOpenApiResponsesObject;

/** The specification of the API, made of the same schemas that check it on both sides. */
const createSpec = () =>
  createDocument(
    {
      openapi: '3.0.3',
      info: {
        title: 'Void Roll API',
        version: '1.0.0',
        description:
          'Nicknames and the leaderboard of the game.\n\nMade by `npm run spec` from packages/api-contract, do not edit.',
        license: { name: 'MIT', url: 'https://opensource.org/license/mit' },
      },
      security: [{ apiKey: [] }],
      components: {
        securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: API_KEY_HEADER } },
      },
      paths: {
        [ROUTES.health]: {
          get: {
            operationId: 'health',
            summary: 'Is the server alive',
            security: [],
            responses: { '200': json('It is', healthSchema) },
          },
        },
        [ROUTES.nickname]: {
          get: {
            operationId: 'checkNickname',
            summary: 'Is a nickname free for this player',
            requestParams: { query: claimNicknameSchema },
            responses: { '200': json('The answer', nicknameStatusSchema), ...FAILURES },
          },
          post: {
            operationId: 'claimNickname',
            summary: 'Take a nickname and let the old one go',
            requestBody: {
              required: true,
              content: { 'application/json': { schema: claimNicknameSchema } },
            },
            responses: {
              '200': json('The nickname belongs to the player', nicknameStatusSchema),
              ...FAILURES,
              '409': json('Somebody has this nickname', errorSchema),
            },
          },
        },
        [ROUTES.scores]: {
          post: {
            operationId: 'submitScore',
            summary: 'Send a run. Only the best one of a player is kept',
            requestBody: {
              required: true,
              content: { 'application/json': { schema: submitScoreSchema } },
            },
            responses: {
              '200': json('The best run of the player', submittedScoreSchema),
              ...FAILURES,
              '409': json('Somebody has this nickname', errorSchema),
              '422': json('Nobody rolls that fast', errorSchema),
            },
          },
        },
        [ROUTES.leaderboard]: {
          get: {
            operationId: 'leaderboard',
            summary: 'The best players and the place of this one',
            requestParams: { query: leaderboardQuerySchema },
            responses: { '200': json('The board', leaderboardSchema), ...FAILURES },
          },
        },
      },
    },
    {
      override: ({ zodSchema, jsonSchema }) => {
        if (zodSchema !== submitScoreSchema) return;
        // JSON Schema cannot be made of a function, so the rule of the daily board is repeated here.
        jsonSchema.oneOf = [
          { properties: { board: { enum: ['free'] } }, not: { required: ['day'] } },
          { properties: { board: { enum: ['daily'] } }, required: ['day'] },
        ];
      },
    },
  );

export const renderSpec = (): string =>
  stringify(createSpec(), { lineWidth: 100, aliasDuplicateObjects: false });
