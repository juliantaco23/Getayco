# Sesiones con opencode

Uso: copia SPEC.md, AGENTS.md y seed/ a un repositorio nuevo y privado, con `git init`.
En cada sesión: abre una sesión nueva (/new), pega el prompt en modo Plan, revisa el plan, cambia a Build, prueba tú mismo y haz commit.
No copies al repositorio el docx, los Excel ni el .env anterior.

Cierre común (ya está en AGENTS.md): pruebas, lint, build y PROGRESS.md.

## 0. Tú, sin agente
Rotar credenciales, enviar al gerente los puntos [CONFIRMAR], crear cuentas (Oracle, Cloudflare) y conseguir un dominio y el logo.

## 1. Base del proyecto
> Lee SPEC.md y AGENTS.md. Crea la estructura api/ y web/, Docker Compose con MySQL 8, Express, React+Vite+Tailwind, lint, pruebas contra una base MySQL de prueba, .env.example y un endpoint /health. Completa la sección Comandos de AGENTS.md. No implementes funciones de negocio.

Revisa: levanta desde cero con los comandos documentados.

## 2. Datos y catálogo
> Lee SPEC.md (secciones 6 y 9) y PROGRESS.md. Crea los modelos y migraciones de todas las tablas, y un importador idempotente de seed/catalogo.csv y seed/oficinas.csv. Prueba que ejecutarlo dos veces no duplica y que las migraciones se pueden revertir.

Revisa: 850 ítems y 64 oficinas; compara 10 precios al azar con los Excel.

## 3. Autenticación y permisos
> Lee SPEC.md (secciones 3 y 8) y PROGRESS.md. Implementa login de gerente, login de trabajador con PIN, sesiones en base de datos, roles, límite de intentos, script para crear el primer admin y la gestión de usuarios y trabajadores (solo API). Escribe pruebas de 401, 403 y bloqueo por intentos.

Revisa con especial cuidado (buen punto para un segundo modelo).

## 4. API de casos
> Lee SPEC.md (secciones 4 y 6) y PROGRESS.md. Implementa la API de búsqueda de catálogo, oficinas y casos con actividades y trabajadores. Prueba que un trabajador solo ve sus casos abiertos y que ninguna respuesta para él contiene precios.

## 5. Interfaz del gerente
> Lee SPEC.md (sección 4) y PROGRESS.md. Construye /admin: login, trabajadores, casos (lista, formulario con búsqueda de actividad desde 4 caracteres, detalle) y catálogo. Solo datos reales de la API, con estados de carga, vacío y error.

Revisa: crea tres casos a mano.

## 6. Sesiones y archivos (API)
> Lee SPEC.md (secciones 5 a 8) y PROGRESS.md. Implementa las sesiones de trabajo idempotentes por client_uuid y la subida de archivos con la interfaz de almacenamiento (disco local y R2). Una sesión pasa a "enviada" solo cuando sus archivos están completos. Prueba archivos inválidos, casos ajenos y reintentos.

## 7. Formulario del trabajador
> Lee SPEC.md (sección 5) y PROGRESS.md. Construye /campo para celular: una pregunta por pantalla, compresión de fotos, grabación de audio, resumen, reintento sin duplicados y regreso al inicio. Agrega una prueba de extremo a extremo.

Revisa en un Android y un iPhone reales (necesita HTTPS: usa un túnel temporal).

## 8. Historial y documento
> Lee SPEC.md (sección 4, puntos 4 a 6) y PROGRESS.md. En el detalle del caso muestra sesiones con fotos y audios, permite corregirlas dejando registro y genera el documento PNG y JPG en el navegador. Pon la plantilla en un solo componente para cambiarla fácil.

## 9. Despliegue y respaldos
> Lee SPEC.md (sección 7) y PROGRESS.md. Prepara en deploy/ el Compose de producción para una VM ARM, Caddy con HTTPS, R2, respaldo diario cifrado, script de restauración y una guía paso a paso. MySQL no debe quedar expuesto.

Revisa: restaura un respaldo de verdad.

## 10. Revisión final
> Sin cambiar código, audita el repositorio contra SPEC.md. Entrega una tabla requisito / cumple / evidencia, y los fallos de seguridad ordenados por gravedad.

Hazla en sesión nueva y, si puedes, con otro modelo. Luego corrige en sesiones pequeñas.

## Si algo falla
> La prueba X falla con este error: [pegar]. Explica la causa antes de cambiar código. No modifiques la prueba.

Si falla dos veces, vuelve al último commit, divide la tarea o cambia de modelo.
