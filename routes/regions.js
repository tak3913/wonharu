import { Router } from 'express';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registry = require('../data/metropolitan-legal-dong-20260630.json');
export const regionsRouter = Router();
regionsRouter.get('/', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json({ regions: registry.regions.map(({ code, sido, name }) => ({ code, sido, name })) });
});
