/**
 * Точка входа попапа
 * Оригинал: DUsI-l_A.js
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import styles from './popup.module.css';

function bootstrap() {
  const rootElement = document.querySelector('#__root');
  if (!rootElement) throw new Error("Can't find Popup root element");
  rootElement.className = styles.root;
  createRoot(rootElement).render(<App />);
}

bootstrap();
