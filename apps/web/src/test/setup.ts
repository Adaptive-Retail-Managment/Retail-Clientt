import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Demo services seed real IndexedDB data; under parallel CI load a seed can
// take seconds. Give findBy*/waitFor queries a realistic budget (still under
// the vitest testTimeout configured in vite.config.ts).
configure({ asyncUtilTimeout: 4000 });
