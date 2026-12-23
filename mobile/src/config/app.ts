import { env } from './env.generated';

export const APP_VERSION = env.version;
export const AUTHOR = 'Mikhail Vataleu';
export const REPOSITORY_URL = 'https://github.com/gerrardenok/void-roll';
export const SUPPORT_URL = 'https://boosty.to/gerrardenok';
export const API = { url: env.apiUrl, key: env.apiKey };
