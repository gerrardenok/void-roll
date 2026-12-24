import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const read = (path: string): string => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

it('has the same version everywhere', () => {
  const { version } = JSON.parse(read('package.json')) as { version: string };
  const { expo } = JSON.parse(read('app.json')) as { expo: { version: string } };
  const ios = read('ios/VoidRoll.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = (.+);/g);
  const android = /versionName "(.+)"/.exec(read('android/app/build.gradle'));
  const badge = /badge\/version-(.+?)-/.exec(read('../README.md'));

  expect(expo.version).toBe(version);
  expect(android?.[1]).toBe(version);
  expect(badge?.[1]).toBe(version);
  expect(Array.from(ios, ([, found]) => found)).toEqual([version, version]);
});
