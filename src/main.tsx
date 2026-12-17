import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { registerOffline } from './app/pwa';
import { inClaude, initClaudeHost } from './app/claudeHost';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './styles/tokens.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// inside claude.ai the page is sandboxed (no service worker); there it uses the Claude account instead
if (inClaude()) initClaudeHost();
else registerOffline();
