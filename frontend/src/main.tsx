import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AudioProvider } from './features/audio/AudioProvider';
import { ProductivityProvider } from './features/productivity/ProductivityProvider';
import App from './app/App';
import { AuthProvider } from './app/AuthContext';
import { SettingsProvider } from './app/SettingsContext';
import './styles/theme.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <AuthProvider>
          <AudioProvider>
            <ProductivityProvider>
              <App />
            </ProductivityProvider>
          </AudioProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
);
