# GetaycoApp: spec del MVP

Fuentes: GetaycoApp.docx y las listas de precios, oficinas y control de servicios entregadas por el gerente.
Las marcas **[CONFIRMAR]** son propuestas que el gerente debe aprobar. Mientras no responda, se implementan así.

## 1. Objetivo
El gerente crea casos de obra y los asigna. El trabajador reporta avances con cantidad, fotos y audio de novedad. El gerente consulta el historial y genera un documento por caso.

## 2. Fuera de alcance
Cotizaciones, IA, OCR, voz a texto, modo offline, viáticos, facturación, multiempresa, microservicios, notificaciones.

## 3. Roles
- **admin / gerente**: usuario y contraseña. Mismos permisos, salvo que solo admin crea usuarios.
- **trabajador**: nombre + PIN de 4 dígitos. **[CONFIRMAR]** (el docx pide solo el nombre, que permite suplantar)
- No hay registro público. El primer admin se crea con un script de consola.
- El trabajador nunca recibe precios, ni en la interfaz ni en la API.

## 4. Gerente (/admin)
1. Trabajadores: crear, editar, desactivar, restablecer PIN.
2. Casos: crear, editar, eliminar (borrado lógico).
   - Obligatorios: nombre, código (manual o generado, único), lugar, al menos una actividad, al menos un trabajador.
   - Lugar: texto libre, con ayuda para elegir una oficina de la lista.
   - Opcionales: referencia externa (INM/BDB), fecha de solicitud, fecha límite (por defecto solicitud + 10 días **[CONFIRMAR]**), fecha de cierre, fecha de cierre por gestora.
   - Estado: abierto, cerrado, cancelado.
3. Actividades: se buscan en el catálogo desde el 4.º carácter, sin distinguir tildes ni mayúsculas. La unidad sale de la actividad. El gerente puede crear, editar y desactivar ítems. **[CONFIRMAR]** un caso admite varias actividades.
4. Consulta: por código, nombre o referencia; filtro por estado. El detalle muestra sesiones, fotos y audios.
5. El gerente puede corregir una sesión; queda registrado quién y cuándo.
6. Documento del caso en PNG y JPG: código, lugar y tabla de sesiones (fecha, trabajador, actividad, cantidad, unidad) con total por actividad. **[CONFIRMAR]** plantilla y logo de la empresa.

## 5. Trabajador (/campo), pensado para celular
Una pregunta por pantalla:
1. Nombre y PIN
2. Caso (solo los abiertos y asignados a él)
3. Actividad (se omite si el caso tiene una sola)
4. Cantidad (número > 0, hasta 2 decimales, mostrando la unidad)
5. Fotos (una o varias, mínimo una **[CONFIRMAR]**)
6. ¿Hubo novedad? Si la hubo, grabar audio (máximo 2 minutos)
7. Resumen y enviar. Vuelve a la pantalla del nombre.

El servidor pone la fecha y hora. La zona de visualización es America/Bogota.
Si falla la red, los datos quedan en pantalla para reintentar. Reintentar no duplica la sesión.

## 6. Datos
- users(id, username único, password_hash, rol, activo)
- workers(id, nombre único, pin_hash, activo)
- offices(id, codigo, nombre, ciudad)
- catalog_items(id, lista, fila_origen, capitulo, descripcion, unidad, precio_referencia, activo)
- cases(id, codigo único, nombre, lugar, office_id?, ref_externa?, fecha_solicitud?, fecha_limite?, fecha_cierre?, fecha_cierre_gestora?, estado, created_by, deleted_at?)
- case_activities(case_id, catalog_item_id)
- case_workers(case_id, worker_id)
- work_sessions(id, case_id, worker_id, catalog_item_id, unidad, cantidad, tiene_novedad, client_uuid único, estado[borrador|enviada], created_at, edited_by?, edited_at?, voided_by?, voided_at?)
- files(id, session_id, tipo[foto|audio], storage_key, mime, bytes, subido)

Cantidades y dinero en DECIMAL, nunca float. Se guarda la clave del archivo, nunca una URL.

## 7. Arquitectura
- Un backend monolítico: Node LTS, Express, Sequelize con **migraciones** (sin sync), MySQL 8, validación con Zod. Capas Route, Controller, Service.
- Un frontend: React + Vite + Tailwind, con las áreas /admin y /campo cargadas por separado.
- Sesión en cookie HttpOnly guardada en base de datos; contraseñas y PIN con argon2; límite de intentos.
- Archivos: interfaz de almacenamiento con dos implementaciones: disco local (desarrollo) y Cloudflare R2 (producción, bucket privado, URLs firmadas).
- Fotos comprimidas en el celular. Audio con MediaRecorder (aceptar webm y mp4).
- Despliegue: Docker Compose + Caddy (HTTPS) en una VM gratuita (Oracle Always Free). Respaldo diario con mysqldump cifrado fuera del servidor.
- Cámara y micrófono requieren HTTPS y un dominio.

Cambios frente al docx: monolito en vez de microservicios, un frontend en vez de dos servidores, WAF opcional.

## 8. Seguridad mínima
Autorización en cada endpoint; el trabajador solo accede a sus casos; validar tipo real y tamaño de archivos; sin secretos en el repositorio (.env.example); sin contraseñas ni PIN en logs.

## 9. Datos iniciales
- seed/catalogo.csv: 850 ítems de las listas civil, locativo y eléctrico. En civil se usa la columna "VALOR UNITARIO" (final).
- seed/oficinas.csv: 64 oficinas.
- seed/revisar.csv: ítems sin unidad o precio, o que parecen viáticos o casos puntuales. No bloquea el desarrollo.
- El importador se puede ejecutar varias veces sin duplicar (clave: lista + fila_origen).

## 10. Terminado cuando
El gerente crea un caso, un trabajador reporta dos sesiones desde un celular real con fotos y audio, el gerente las ve y descarga el documento, en producción con HTTPS y un respaldo restaurado con éxito.

## 11. Ajustes
- El gerente puede anular una sesión (no se borra; queda quién y cuándo) y no suma en los totales.
- Admin y gerente pueden cambiar su contraseña; el admin puede restablecerla.
- El importador solo inserta ítems nuevos: nunca sobrescribe cambios hechos en la app.
- Límites: foto 10 MB, audio 5 MB, 10 fotos por sesión.
- Los borradores sin enviar y sus archivos se eliminan tras 7 días.
- Backend organizado por módulos (auth, casos, catálogo, sesiones, archivos).