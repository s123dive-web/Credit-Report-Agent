import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { APP_NAME } from './config';

// Phase 1 ships the core logic only. The screens arrive in phase 2.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>{APP_NAME}</h1>
      <p>The checks are built and tested. The screens come next.</p>
    </main>
  </StrictMode>,
);
