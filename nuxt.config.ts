import { googleWoff2 } from './config/google-woff2-fonts';

// Web only: shown in search results and link previews. Preview images need an absolute URL.
const WEB_APP_URL = 'https://gabor-app.vercel.app';
const DESCRIPTION = '每天幾分鐘，在一格格條紋中找出角度不同的那一個。難度會依你的表現自動調整，練習剛剛好的專注。';

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  future: {
    compatibilityVersion: 4,
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  app: {
    pageTransition: false,
    layoutTransition: false,
    head: {
      htmlAttrs: { lang: 'zh-Hant-TW' },
      title: '小波',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: DESCRIPTION },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: WEB_APP_URL },
        { property: 'og:title', content: '小波' },
        { property: 'og:description', content: DESCRIPTION },
        { property: 'og:image', content: `${WEB_APP_URL}/share-image.png` },
        { name: 'twitter:card', content: 'summary' },
        { name: 'format-detection', content: 'telephone=no' },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico', sizes: 'any' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
      script: [
        {
          // Pages are prerendered in the light theme; add the dark class before the first paint
          // so a dark-mode user does not see a light flash before the settings plugin runs.
          // Without a saved choice the app follows the system appearance.
          innerHTML: "try{var d=JSON.parse(localStorage.getItem('gabor_settings')||'{}').isDarkMode;if(typeof d!=='boolean')d=matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}",
          tagPosition: 'head',
        },
      ],
    },
  },
  modules: ['@nuxt/icon', '@nuxt/fonts', '@nuxtjs/supabase'],
  icon: {
    // Ship the icons with the app instead of fetching them from api.iconify.design, so they also
    // show offline. A new `material-symbols:<name>` icon needs its `<name>.svg` in this folder.
    customCollections: [
      { prefix: 'material-symbols', dir: './app/assets/icons/material-symbols' }
    ],
    clientBundle: {
      includeCustomCollections: true
    }
  },
  supabase: {
    redirect: false,
    // The module default is 8 hours, which signs users out if they skip a day.
    // 400 days is the longest lifetime browsers accept; the cookie is renewed on every token refresh.
    cookieOptions: {
      maxAge: 60 * 60 * 24 * 400
    }
  },
  fonts: {
    families: [
      // One variable font covers every weight in this range; the app uses 400, 500 and 700.
      { name: 'Noto Sans TC', provider: 'googleWoff2', weights: ['400 700'] }
    ],
    providers: { googleWoff2 },
  },
  css: ['~/assets/css/main.css'],
  postcss: {
    plugins: {
      '@tailwindcss/postcss': {},
      autoprefixer: {},
    },
  },
});
