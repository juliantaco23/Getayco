# Reglas para el agente

- SPEC.md es la fuente de verdad. No agregues funciones fuera de él. Si algo es ambiguo, pregunta.
- ../archivo/getayco-modernization-spec.md es la primera version del spec para esta reconstruccion, no es la fuente de verdad usalo solo para referencia
- - Referencias de solo lectura: ../ref-back y ../getaycoadmin. No copies código sin revisarlo ni leas sus .env.
- Trabaja solo en la rama reconstruction. Haz push solo cuando yo lo pida.
- Idioma de la interfaz: español (Colombia). Código y nombres de tablas: inglés o como aparecen en SPEC.md.
- JavaScript. Estructura: api/, web/, seed/, deploy/.
- Cambios de base de datos solo con migraciones.
- Cada endpoint nuevo lleva validación, autorización y pruebas (incluida la de acceso denegado).
- No leas ni imprimas archivos .env. No inventes credenciales reales.
- Antes de agregar una dependencia, verifica su fecha de publicación y evita versiones con menos de 14 días.
- Antes de terminar: ejecuta pruebas, lint y build, y muestra el resultado. No digas que algo funciona sin haberlo ejecutado.
- No desactives ni borres pruebas para que pasen.
- Al cerrar una sesión actualiza PROGRESS.md (hecho, pendiente, decisiones, cómo correrlo) y propón el mensaje de commit.

## Comandos
Desde la raíz del repositorio:

- `npm install`: instala las dependencias de `api/` y `web/`.
- Copiar `.env.example` a `.env` y completar las variables (como mínimo las credenciales de MySQL). No versionar `.env`.
- `docker compose up -d db`: inicia MySQL 8.4 en `127.0.0.1`. Con un volumen nuevo crea también `DB_NAME_TEST` y otorga permisos al usuario de la aplicación.
- `npm run dev`: inicia la API en `http://localhost:3000` y la web en `http://localhost:5173`.
- `npm run dev:api` y `npm run dev:web`: inician cada servicio por separado.
- `cloudflared tunnel --url http://localhost:5173`: expone la web de desarrollo mediante una URL HTTPS temporal de `.trycloudflare.com` para probar cámara y micrófono desde el celular. Solo para desarrollo y pruebas.
- `curl.exe http://localhost:3000/health`: consulta el estado de la API y la base.
- `npm run db:migrate`: aplica las migraciones pendientes.
- `npm run db:migrate:undo`: revierte la última migración aplicada.
- `npm run db:seed`: importa `seed/oficinas.csv` y `seed/catalogos/<clave>.csv` de forma transaccional e idempotente; informa insertados, actualizados, desactivados y unidades desconocidas por archivo. `seed/` está en `.gitignore` y no se versiona.
- `npm run admin:create`: crea el primer usuario administrador desde la consola (pide usuario y contraseña).
- `npm run admin:recover`: restablece la contraseña de un admin y limpia sus bloqueos de inicio de sesión.
- `npm run db:cleanup-drafts`: elimina los borradores sin enviar de más de 7 días y sus archivos almacenados. Se programará en la sesión 9.
- `npm run storage:check`: con el driver de almacenamiento configurado, sube un objeto de prueba, lo lee, comprueba su URL firmada si es R2 y lo borra. No muestra credenciales ni URLs firmadas.
- `npm test`: ejecuta las pruebas de API contra `DB_NAME_TEST` y las de web. La base de prueba debe terminar en `_test`.
- `npx playwright install chromium`: instala el navegador de las pruebas de extremo a extremo (una sola vez).
- `npm run test:e2e`: ejecuta las pruebas Playwright de `/campo` con la API en `DB_NAME_TEST`, almacenamiento temporal en `storage/e2e` y Vite en `http://localhost:5174`. Requiere MySQL activo y el navegador de Playwright instalado.
- `npm run lint`: ejecuta ESLint en todo el repositorio.
- `npm run build`: construye la web para producción.
- `docker compose down`: detiene el contenedor de MySQL sin borrar el volumen. No usar `-v` si hay datos que conservar.
