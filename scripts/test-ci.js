#!/usr/bin/env node
// Runs the unit and integration tests with every service credential removed from the environment,
// so a deploy build (Vercel) can never reach production Supabase, KOPIS or map providers from a test.
import { spawn } from 'node:child_process';

const secret = /^(SAILRO_|SUPABASE_|KOPIS_|CULTURE_|TOUR_|TOURAPI_|SEOUL_|DAYLOG_|NAVER_|SITE_URL$|VERCEL_URL$)/;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !secret.test(key)));
env.NODE_ENV = 'test';
env.DOTENV_CONFIG_PATH = '/dev/null';
const child = spawn(process.execPath, ['--test', 'test/**/*.test.js'], { stdio: 'inherit', env });
child.on('exit', code => { process.exitCode = code ?? 1; });
