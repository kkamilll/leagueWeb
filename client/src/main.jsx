import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Before the first render, so the page does not flash in the wrong theme
document.documentElement.dataset.theme = localStorage.getItem('vpl_theme') || 'light';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
