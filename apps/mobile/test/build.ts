import type { TestProject } from 'vitest/node';
// @ts-expect-error A plain script, so that it also runs without any install.
import { buildForTests, check, prepare } from '../prepare.mjs';

declare module 'vitest' { export interface ProvidedContext { phoneDist: string } }
/** Checks the phone app's types and builds its own code for a browser, so that the real screens can be tested without a phone. */
export default function setup(project: TestProject) { prepare(); check(); project.provide('phoneDist', buildForTests() as string); }
