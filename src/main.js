import './style.css';
import { createApp } from './app.js';
import { registerSW } from 'virtual:pwa-register';

const root = document.querySelector('#app');
createApp(root).start();

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}
