import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import App from './App.tsx';
import './index.css';
import { ensureCleanAppDataMigration } from './services/storage/appDataPersistence';

ensureCleanAppDataMigration();

createRoot(document.getElementById('root')!).render(<App />);
