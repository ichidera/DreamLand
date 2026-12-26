import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ContributionScreen } from './ContributionScreen';

const container = document.getElementById('contribution-root');
if (!container) throw new Error('Missing #contribution-root element');

createRoot(container).render(
  <StrictMode>
    <ContributionScreen />
  </StrictMode>,
);
