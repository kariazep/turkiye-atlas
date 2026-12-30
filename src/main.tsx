import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import { App } from './App';
import { RootErrorBoundary } from './components/ErrorBoundary';
import { bindAppearance, platformAppearanceDeps } from './lib/appearance';
import { watchBackgroundErrors } from './lib/backgroundError';
import { boot } from './lib/boot';
import { createPlatformPrefsController } from './lib/prefs/react';
import { applyTextZoom, platformTextZoomDeps } from './lib/textZoom';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Kök öğe bulunamadı');
}

// Çizim dışı hatalar açılıştan itibaren bellekte tutulur.
watchBackgroundErrors(window);

// Ayar denetleyicisi bir kez kurulur; açılış, görünüm ve ekranlar aynısını kullanır.
const prefsController = createPlatformPrefsController();

void boot({
  controller: prefsController,
  measureTextZoom: () => applyTextZoom(platformTextZoomDeps()),
  bindAppearance: () => void bindAppearance(prefsController, platformAppearanceDeps()),
  render: () =>
    createRoot(rootElement).render(
      <StrictMode>
        <RootErrorBoundary prefsController={prefsController}>
          <App prefsController={prefsController} />
        </RootErrorBoundary>
      </StrictMode>,
    ),
});
