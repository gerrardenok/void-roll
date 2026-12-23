import { env } from './env.generated';

export const APP_VERSION = env.version;
export const AUTHOR = 'Mikhail Vataleu';
export const REPOSITORY_URL = 'https://github.com/gerrardenok/void-roll';
/** Empty until the page exists. */
export const SUPPORT_URL = env.boostyUrl;
export const API = { url: env.apiUrl, key: env.apiKey };
