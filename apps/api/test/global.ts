import type { TestProject } from 'vitest/node';
import { startLocalPostgres } from '../src/local-postgres.ts';
declare module 'vitest' { export interface ProvidedContext { pgUrl: string } }
export default async function setup(project: TestProject) {
  const db = await startLocalPostgres('test');
  project.provide('pgUrl', db.url);
  return () => db.stop();
}
