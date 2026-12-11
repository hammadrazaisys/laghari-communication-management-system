import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';
import { ensureCleanAppDataMigration } from './services/storage/appDataPersistence';
import { ensureQaTestDataV2Seeded } from './seed/qaTestDataV2';

// 1. Run clean migration / stale QA cleanup first
ensureCleanAppDataMigration();

// 2. If QA mode is enabled and sentinel integrity check is false, seed/repair QA_TEST_DATA_V2 once
ensureQaTestDataV2Seeded();

// 3. Dynamically load and mount App strictly AFTER bootstrap storage & QA verification complete
import('./App.tsx').then(({ default: App }) => {
  createRoot(document.getElementById('root')!).render(<App />);
});
