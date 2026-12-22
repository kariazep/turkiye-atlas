import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import { App } from './App';
import { bindAppearance, platformAppearanceDeps } from './lib/appearance';
import { boot } from './lib/boot';
import { createPlatformPrefsController } from './lib/prefs/react';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Kök öğe bulunamadı');
}

// Ayar denetleyicisi bir kez kurulur; açılış, görünüm ve ekranlar aynısını kullanır.
const prefsController = createPlatformPrefsController();

void boot({
  controller: prefsController,
  bindAppearance: () => void bindAppearance(prefsController, platformAppearanceDeps()),
  render: () =>
    createRoot(rootElement).render(
      <StrictMode>
        <App prefsController={prefsController} />
      </StrictMode>,
    ),
});
