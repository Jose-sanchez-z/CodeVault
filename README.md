# CodeVault

Biblioteca personal de snippets, comandos y links para web y Android. Los datos se guardan en IndexedDB en cada dispositivo. Respaldo y ajustes permite trasladar una biblioteca completa mediante JSON.

## Desarrollo

Con Node 20 y npm, ejecuta `npm ci` y `npm run dev`. Para probar la versión web sin conexión, ejecuta `npm run build` y `npm run preview`, y abre la aplicación una vez con conexión. El almacenamiento, el portapapeles y el service worker requieren HTTPS o localhost.

## Pruebas

Ejecuta `npm run build`, instala Chromium con `npx playwright install chromium` y lanza `npm test`. Para usar una instalación existente, define `CHROMIUM_PATH` con la ruta del ejecutable.

## Android

Usa JDK 21 y Android SDK 35. Ejecuta `npm run build`, `npx cap sync android` y, desde `android/`, `./gradlew assembleDebug`. El workflow de GitHub Actions realiza la compilación en cada push o al ejecutarlo manualmente y entrega el artefacto **CodeVault-APK**.
