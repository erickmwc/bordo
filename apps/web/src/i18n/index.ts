import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { APP_CONFIG } from '@bordo/core';
import ptBR from './locales/pt-BR.json';

void i18n.use(initReactI18next).init({
  resources: {
    'pt-BR': { translation: ptBR },
  },
  lng: APP_CONFIG.defaultLocale,
  fallbackLng: APP_CONFIG.defaultLocale,
  interpolation: {
    escapeValue: false,
    defaultVariables: {
      appName: APP_CONFIG.name,
    },
  },
});

export default i18n;
