import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { CallPage } from './CallPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CallPage />
  </StrictMode>,
);
