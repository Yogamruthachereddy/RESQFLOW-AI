import { seedOperationBlueHorizon } from './seed.js';

const force = process.argv.includes('--force');
const result = seedOperationBlueHorizon(force);
console.log(result.seeded ? 'Operation Blue Horizon seed data initialized.' : 'Database already seeded. Use --force to reset.');
