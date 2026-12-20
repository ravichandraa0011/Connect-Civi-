import 'dotenv/config';
import { ensureDemoDataSeeded } from '../src/lib/seed.ts';

ensureDemoDataSeeded()
  .then(() => {
    console.log('Seed completed.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
