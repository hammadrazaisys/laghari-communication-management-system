import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';
import { ensureCleanAppDataMigration } from './services/storage/appDataPersistence';

// Run one-time clean handoff migration BEFORE hydrating any application service/auth store
ensureCleanAppDataMigration();

// Dynamically load and mount App strictly after clean handoff migration verification
import('./App.tsx').then(({ default: App }) => {
  createRoot(document.getElementById('root')!).render(<App />);
});
