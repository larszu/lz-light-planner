import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { themaAnwenden } from './lib/thema';
import { nativeVorbereiten } from './native/ios';

// Das Thema VOR dem ersten Rendern setzen: sonst zeigt die App fuer einen
// Wimpernschlag das Vorgabe-Thema und springt dann um.
themaAnwenden();

// iPhone-/iPad-App (ios/, docs/ios.md): sichere Raender und Gesten, ebenfalls
// VOR dem ersten Rendern. Im Browser und in Electron tut der Aufruf nichts.
nativeVorbereiten();

// Standalone build → LightPlanner with the default browser HostAdapter.
// A host app instead does: <LightPlanner adapter={hostAdapter} onEquipmentChange={…} />
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
