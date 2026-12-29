import { stopLocalPostgres } from './local-postgres.ts';
for (const name of ['dev', 'test']) console.log(`${name}: ${await stopLocalPostgres(name) ? 'stopped' : 'was not running'}`);
