# Tamalón v2 — Contrato de API e instrucciones para las IA auxiliares

Coordinación: Claude (modelo central) · 28 de noviembre de 2026

Cómo usar este documento: copia la sección 5 completa a la IA de **VS Code** (backend, base de datos y panel web) y la sección 6 completa a la IA de **Android Studio**. Ambas deben leer también las secciones 1 a 4, porque son el contrato común. Cuando terminen, pega aquí su reporte (sección 7) y lo reviso contra este contrato.

## 0. Reglas para ambas IA

- Este documento manda. Si algo del código real choca con el contrato, no improvises: detente y repórtalo.
- No inventes endpoints, campos ni nombres. Si necesitas uno nuevo, pídelo a Claude central.
- Toca solo lo que está en tu alcance. VS Code no edita la app Android; Android Studio no edita el backend.
- Cambios pequeños y verificables. No reescribas archivos completos sin necesidad.
- Seguridad: el archivo `.env` venía dentro del zip con credenciales reales (base de datos, JWT, EmailJS). Hay que rotar esas claves y confirmar que `.env` está en `.gitignore`.
- Al terminar cada fase, entrega el reporte de la sección 7.

## 1. Decisiones de producto (confirmadas)

- El cliente premium desaparece. Solo el vendedor puede ser Premium.
- Premium cuesta 50 MXN, pago único y vitalicio (sin fecha de corte ni renovación).
- Premium da exactamente tres cosas: pantalla de estadísticas, hasta 5 rutas (gratuito: 1) y estadística de qué ruta conviene más.
- Catálogos, productos y favoritos tienen el mismo límite para todos. Valores por defecto propuestos: 3 catálogos, 50 productos y 5 favoritos. Deben vivir en un solo archivo de constantes. Pendiente de confirmar por el usuario.
- Las notificaciones de favoritos son gratuitas para clientes.
- Umbrales de cercanía para estadísticas: «vio» hasta 3 km, «cerca» hasta 300 m, «muy cerca» hasta 100 m. Son acumulativos (muy cerca está dentro de cerca, y cerca dentro de vio) y se guardan en constantes.
- El panel de administrador lista todos los usuarios en orden alfabético y aprovecha las estadísticas de plataforma.
- Zona horaria de negocio para días y horas: America/Mexico\_City. La base trabaja en UTC.

## 2. Base de datos v2 (alcance: VS Code)

Reglas: tercera forma normal, columnas atómicas, sin datos derivados guardados. No se hace DROP de la base en producción: se entrega un script de migración.

Tablas nuevas o modificadas:

- `tipo_vendedor`: `id_tipo_vendedor` (PK), `clave` (UNIQUE), `nombre`, `icono_vendedor`. Datos iniciales según los íconos que ya tiene la app: afilador, agua y gas, basura, comida, fruta y verdura, limpieza, pan y dulces, plantas, ropavejero, otro.
- `categoria`: `id_categoria` (PK), `id_tipo_vendedor` (FK), `nombre`; UNIQUE(`id_tipo_vendedor`, `nombre`). La IA propone categorías iniciales razonables por tipo (por ejemplo, comida: Tamales, Atole, Quesadillas, Pambazos, Sopes, Champurrado).
- `usuarios`: se conserva. `foto_perfil` pasa de base64 a una URL https (`foto_url`, varchar 500).
- `vendedor`: `id_vendedor` (PK/FK), `id_tipo_vendedor` (FK, por defecto «otro») y `premium_desde` (DATETIME NULL). Se eliminan `plan`, `fecha_corte` y `renovacion`. El plan se deriva: Premium si `premium_desde` no es NULL.
- `cliente`: `id_cliente` (PK/FK) y `notif_favoritos` (tinyint, por defecto 0). Se eliminan `plan`, `fecha_corte` y `renovacion`.
- `suscripcion`: pago único. Columnas: `id_suscripcion`, `id_vendedor` (FK a vendedor), `estado_pago`, `monto`, `codigo_transaccion` (UNIQUE), `fech_pago`. Se elimina `tipo` (ya no hay renovación). Solo puede existir un pago Aprobado por vendedor (se garantiza en la transacción con bloqueo de fila).
- `historial_plan`: se conserva como auditoría del administrador, solo para vendedores.
- `producto`: `categoria` (texto) se reemplaza por `id_categoria` (FK); `imagen` pasa a URL.
- `ruta`: `id_ruta`, `id_vendedor`, `nombre` (varchar 50), `dia_semana`, `hora_inicio` (TIME), `hora_fin` (TIME), `estado`. Se conserva UNIQUE(`id_vendedor`, `dia_semana`): cinco rutas son cinco días distintos. `waypoint` no cambia.
- `jornada` (nueva): `id_jornada`, `id_vendedor` (FK), `id_ruta` (FK, NULL, ON DELETE SET NULL), `inicio`, `fin` (NULL mientras está activa), `km` (DECIMAL 7,2, NULL). Solo una jornada abierta por vendedor.
- `ubicacion_actual` (reemplaza a `ubi_vendedor`): `id_vendedor` (PK), `latitud`, `longitud`, `precision_m`, `ultima_actualizacion`. Se elimina `disponibilidad`: «en ruta» significa que existe jornada abierta y ubicación vigente.
- `punto_recorrido` (nueva): `id_jornada`, `momento`, `latitud`, `longitud`. Sirve para calcular kilómetros y zonas. Retención de 90 días.
- `encuentro_cliente` (nueva): `id_jornada`, `id_cliente`, `distancia_min_m` (SMALLINT UNSIGNED), `primera_vez`, `ultima_vez`; PK(`id_jornada`, `id_cliente`). No se guarda la ubicación del cliente, solo la distancia mínima.
- `evento` (nueva): `id_evento`, `id_vendedor`, `id_cliente` (NULL), `tipo` (perfil, catalogo, producto), `id_referencia`, `fecha`. Retención de 12 meses.
- `favorito`: se agrega `fecha_creacion` para medir favoritos ganados.
- Sin cambios: `control_acceso`, `sesion`, `recuperacion_pass`, `registro_login`, `reporte`, `solicitudes_soporte`, `mensaje_contacto`, `dispositivo`, `notificacion_enviada`.
- La vista `vw_usuario` se actualiza para derivar `plan` y `rol` desde `vendedor.premium_desde`.

Migración desde la base actual:

- Respaldo antes de cualquier cambio. Probar primero en una copia.
- Vendedores Premium existentes: `premium_desde` = fecha actual (quedan como vitalicios). Pendiente de confirmar por el usuario.
- Clientes Premium existentes pasan a gratuitos; no se pierden sus favoritos.
- Fotos en base64: subirlas al almacenamiento y guardar la URL; si no es viable, dejar NULL (son datos de prueba).

## 3. Convenciones de la API

- Autenticación: `Authorization: Bearer <JWT>`, salvo donde se indique «pública».
- Fechas en ISO 8601 UTC. Errores siempre como `{ "mensaje": "..." }`, con `errores` (arreglo) en validaciones y `codigo` opcional.
- Códigos: 400 validación, 401 sesión, 403 sin permiso o falta de Premium, 404 no existe, 409 conflicto, 413 archivo grande, 503 servicio no disponible.
- Los nombres JSON existentes no cambian (por ejemplo `foto_perfil` sigue llamándose así, pero contiene una URL).
- En Express, declarar las rutas fijas (`/mios`, `/productos/:id`) antes que las rutas con parámetro (`/:id`).

## 4. Contrato de endpoints

### Cuentas y perfil

- `POST /api/auth/registro/vendedor` — cuerpo: `nombre_completo`, `correo`, `contrasena`, `confirmar_contrasena`, `id_tipo_vendedor` (opcional; por defecto «otro»). Respuesta 201.
- `POST /api/auth/registro/cliente` — mismo cuerpo sin tipo.
- `POST /api/auth/login` — el objeto `usuario` incluye: `id_usuario`, `nombre_completo`, `correo`, `telefono`, `foto_perfil` (URL), `tipo`, `plan` (Gratuito o Premium; NULL para administrador y para cliente), `rol` (compatibilidad), `id_tipo_vendedor` (solo vendedores) y `notif_favoritos` (solo clientes).
- `GET` y `PUT /api/usuarios/perfil` — el PUT acepta `nombre_completo`, `telefono`, `foto_perfil` (URL de nuestro almacenamiento) e `id_tipo_vendedor`.
- `PUT /api/usuarios/preferencias` — cliente: `{ "notif_favoritos": true|false }`.

### Tipos y categorías

- `GET /api/tipos-vendedor` (pública) — devuelve un arreglo directo: `[{ id_tipo_vendedor, clave, nombre, icono_vendedor }]`.
- `GET /api/tipos-vendedor/:id/categorias` — `{ categorias: [{ id_categoria, nombre }] }`. Android debe verificar los nombres de campo contra `CategoriaDto.java`.

### Imágenes

- `POST /api/imagenes` — multipart con `imagen` (JPEG o PNG, máximo 5 MB) y `destino` (`perfiles` o `productos`). Respuesta 201: `{ "url": "https://..." }`. Errores: 400 formato inválido, 413 muy grande, 503 almacenamiento no disponible (Android ya interpreta estos tres códigos).
- Almacenamiento externo (Render borra su disco): Cloudinary o Supabase Storage. Validar el tipo real del archivo, no solo la extensión.

### Catálogos y productos (mismos límites para todos)

- `GET /api/catalogos/mios`, `GET /api/catalogos/vendedor/:id`, `POST /api/catalogos`, `PUT /api/catalogos/:id`, `DELETE /api/catalogos/:id`.
- `GET /api/catalogos/:id/productos`, `POST /api/catalogos/:id/productos`, `PUT /api/catalogos/productos/:id`, `DELETE /api/catalogos/productos/:id`.
- Producto: `nombre`, `descripcion`, `precio`, `imagen` (URL o null), `estado`, `id_categoria`. La respuesta incluye `id_categoria` y `categoria` (nombre).

### Rutas (nuevo, solo vendedores)

- `GET /api/rutas` — `{ rutas: [{ id_ruta, nombre, dia_semana, hora_inicio, hora_fin, horario, estado, waypoints: [{ id_waypoint, orden, latitud, longitud }] }] }`. `horario` es el texto derivado «08:00 a 13:00» por compatibilidad.
- `GET /api/rutas/vendedor/:id` — solo rutas Activas, visible para clientes.
- `POST /api/rutas` y `PUT /api/rutas/:id` — cuerpo: `nombre`, `dia_semana`, `hora_inicio` y `hora_fin` (formato HH:mm; durante la transición se acepta también `horario`), `estado`, `waypoints` (de 2 a 50, con `orden`, `latitud`, `longitud`). El vendedor sale del token; se ignora cualquier `id_vendedor` del cuerpo.
- Límite: 1 ruta gratuito, 5 Premium. Al excederlo: 403 con mensaje claro. Día repetido: 409. Ruta y waypoints se guardan en una sola transacción; el PUT reemplaza los waypoints.
- `DELETE /api/rutas/:id`.
- Si el administrador baja a un vendedor a Gratuito, se conserva Activa solo la ruta más antigua y las demás pasan a Inactiva (no se borran).

### Jornada y ubicación

- `POST /api/ubicacion/jornada/iniciar` — cuerpo opcional `{ id_ruta }`. Si no viene y hoy hay una ruta Activa, se usa esa. Respuesta 201: `{ id_jornada, inicio }`. Si ya hay una abierta: 409.
- `POST /api/ubicacion/jornada/finalizar` — respuesta `{ minutos, kilometros, mensaje }`. Es idempotente: sin jornada abierta responde 200 con ceros.
- `PUT /api/ubicacion/mia` — cuerpo: `latitud`, `longitud`, y opcionales `precision_m`, `velocidad_ms`. Exige jornada abierta (si no, 409). El servidor ignora puntos con precisión mayor a 100 m o saltos imposibles (más de 120 km/h), y guarda un `punto_recorrido` si hay al menos 30 m o 60 s desde el último.
- `PUT /api/ubicacion/mia/fuera-de-ruta` — obsoleto; se comporta como finalizar.
- `GET /api/ubicacion/cercanos?lat&lng&radio_km&id_tipo_vendedor&buscar` — radio por defecto 3 km, máximo 10. Devuelve `{ vendedores: [{ id_usuario, nombre_completo, foto_perfil, plan, id_tipo_vendedor, latitud, longitud, distancia_m, ultima_actualizacion }] }`, sin imágenes en base64. Efecto secundario: si quien consulta es cliente, se hace upsert en `encuentro_cliente` por cada vendedor en jornada con `distancia_m` menor o igual a 3000, conservando la distancia mínima.
- `GET /api/ubicacion/vendedores/:id` — `{ en_ruta, latitud, longitud, ultima_actualizacion }`.
- La ubicación se considera vigente 90 segundos (antes 60). Un job cierra jornadas sin latidos por más de 10 minutos, usando la última ubicación como fin.

### Eventos (cliente)

- `POST /api/eventos` — `{ tipo: perfil|catalogo|producto, id_referencia }`. `perfil` referencia un vendedor, `catalogo` un catálogo y `producto` un producto; el servidor resuelve el vendedor. Respuesta 204. Se ignoran duplicados del mismo cliente, tipo y referencia en 10 minutos, y los eventos del propio vendedor.

### Estadísticas

- `GET /api/estadisticas/vendedor?dias=30` (máximo 90) — solo Premium; si no, 403 con `codigo: premium_requerido`. Respuesta: `periodo`, `total_aperturas`, `total_favoritos`, `visitas_por_dia` (se conservan los tres campos que Android ya lee), y además `favoritos_ganados`, `horas_pico` (día de la semana, hora, clientes), `productos_mas_vistos` (top 5), `jornadas` (total, minutos, km), `comparativo` (porcentaje contra el periodo anterior y promedio de su tipo de vendedor), `mejor_ruta_id` y `rutas`.
- Cada elemento de `rutas`: `id_ruta`, `nombre`, `dia_semana`, `jornadas`, `clientes_vio`, `clientes_cerca`, `clientes_muy_cerca`, `promedio_cerca_por_jornada`, `distancia_promedio_m`, `mejor_franja` (`hora_inicio`, `hora_fin`), `posicion`.
- Regla del ranking de rutas: se ordena por `promedio_cerca_por_jornada` (clientes registrados a 300 m o menos por jornada), desempate por menor distancia promedio. Una ruta necesita al menos 2 jornadas para entrar al ranking; si no, se marca «datos insuficientes». La mejor franja es la hora con más clientes «cerca» en las jornadas de esa ruta, en zona horaria de negocio.
- `GET /api/estadisticas/vendedor/resumen` — cualquier vendedor: `{ aperturas_7d, clientes_cerca_7d }`. Es el anzuelo de la pantalla bloqueada; los detalles siguen siendo Premium.
- Limitación a mostrar en pantalla: solo cuenta clientes que tenían la app abierta.

### Suscripción Premium (vitalicia, 50 MXN)

- `GET /api/suscripciones/mia` — `{ tipo, plan, es_premium, premium_desde, precio: 50.00, moneda: MXN, pago_simulado_habilitado, pagos }`.
- `POST /api/suscripciones/pagar` — `{ resultado: aprobado|rechazado }` en modo demo. Aprobado: 201 con `plan: Premium`, `premium_desde`, `codigo_transaccion`. Si ya es Premium: 409 con `codigo: ya_premium`. Cliente o administrador: 403. El monto sale de una constante fija de 50.00.
- Las rutas viejas `/mi-plan` y `/procesar-pago` se mantienen como alias durante una iteración y luego se eliminan.

### Notificaciones (gratuitas para clientes)

- `POST /api/dispositivos` — `{ token_push, plataforma: android }` (upsert). `DELETE /api/dispositivos/:token` al cerrar sesión.
- Push de «inicio»: al iniciar jornada, se avisa a los clientes que tienen a ese vendedor como favorito y `notif_favoritos` = 1. Máximo 1 por cliente, vendedor y tipo cada 30 minutos (tabla `notificacion_enviada`).
- Aviso de «cerca»: se genera en la app del cliente, de forma local, mientras está abierta (no se guarda la ubicación del cliente en el servidor para enviar push en segundo plano).
- Envío con Firebase Cloud Messaging usando una cuenta de servicio en variable de entorno.

### Administrador

- `GET /api/admin/usuarios?q&tipo&plan&estado&pagina&limite` — sin filtros devuelve todos, ordenados por `nombre_completo` ascendente y luego `id_usuario` (el collation `utf8mb4_unicode_ci` maneja acentos). Paginado (por defecto 20, máximo 100). Respuesta: `{ usuarios: [{ id_usuario, nombre_completo, correo, tipo, plan, estado_cuenta, tipo_vendedor, fecha_creacion, ultimo_login }], total, pagina, limite }`.
- `PUT /api/admin/usuarios/:id/plan` — `{ plan: Premium|Gratuito }`, solo vendedores; registra en `historial_plan`. La ruta anterior `/rol` queda como alias.
- `GET /api/admin/suscripciones` — vendedores Premium, vendedores totales y porcentaje de conversión (se elimina clientes Premium).
- `GET /api/admin/ingresos` y exportaciones: adaptar a pago único (cantidad de pagos × 50).
- `GET /api/admin/estadisticas/plataforma?dias=30` — `vendedores_por_tipo` (total y Premium), `jornadas_por_dia` (jornadas y vendedores únicos), `horas_pico` de la plataforma, `zonas_calientes` (cuadrícula de 0.01 grados con número de encuentros), `clientes_activos_por_dia`, `conversion` (registrados, Premium, porcentaje), `oportunidades_premium` (vendedores gratuitos con más aperturas y clientes cerca) y `reportes_por_usuario` (top).

## 5. Instrucciones para la IA de VS Code (backend, base de datos y panel web)

Alcance: carpeta del backend Node (`js/`, `database/`, `html/`, `server.js`, `docs/`). No tocar `Tamalon_mobil`.

Orden de trabajo (entrega un reporte al terminar cada paso):

1. **Base de datos.** Crear `database/schema_v2.sql` y `database/migracion_v1_a_v2.sql` según la sección 2, con datos iniciales de `tipo_vendedor` y `categoria`. Probar la migración en una copia con datos. Actualizar `ER_Tamalon_Completo.drawio`.
2. **Constantes** (`js/config/constantes.js`): precio 50.00, límites de rutas {1, 5}, vigencia de ubicación 90 s, umbrales de cercanía {100, 300, 3000}, límites de catálogos, productos y favoritos. Eliminar `PREMIUM_DIAS` y la lógica de fecha de corte.
3. **Cuentas, planes y pago.** Adaptar `cuentasService`, `suscripcionService` y `suscripcionController`: sin cliente Premium, pago único e idempotente con bloqueo de fila, y la regla de rutas al bajar de plan. Adaptar `vw_usuario`.
4. **Endpoints nuevos y modificados** exactamente como en la sección 4: tipos y categorías, imágenes (multer con límite de 5 MB, verificación del tipo real, almacenamiento externo), rutas, jornada y ubicación, encuentros, eventos, estadísticas, dispositivos. Montarlos en `server.js`.
5. **Jobs** (`js/jobs/index.js`): cerrar jornadas colgadas, limpiar `punto_recorrido` (90 días) y `evento` (12 meses), expirar ubicaciones con la nueva vigencia.
6. **Panel de administrador** (`html/admin.html`, ya carga Chart.js): sección Usuarios (tabla A–Z con búsqueda y filtros de tipo, plan y estado, paginada), sección Estadísticas de plataforma (gráficas) y sección Oportunidades Premium. Quitar toda referencia a clientes Premium.
7. **Pruebas** con `node --test`: límite de rutas (1 y 5), día repetido, pago doble, encuentros (distancia mínima y deduplicación), ranking de rutas con datos insuficientes y acceso 403 a estadísticas para vendedores gratuitos.

Criterios de aceptación: los ejemplos de la sección 4 funcionan tal cual; ninguna respuesta incluye imágenes en base64; el registro de cuenta funciona sobre la base migrada; el panel muestra todos los usuarios en orden alfabético sin escribir nada en la búsqueda.

Nota de hosting: Render en plan gratuito se duerme. Documentar la recomendación de un monitor externo que consulte `GET /api/salud` cada 5 minutos.

## 6. Instrucciones para la IA de Android Studio (app móvil)

Alcance: carpeta `Tamalon_mobil`. No tocar el backend.

1. **Aplicar el parche ya entregado** (`Tamalon_mobil_fix_room_rutas.zip`): Room versión 7 sin `es_premium`, límites de rutas 1 y 5, aviso de Premium solo al llegar al límite. Compilar y confirmar que la app abre en un celular con la versión anterior instalada.
2. **`ApiService` y DTOs** alineados con la sección 4. Cambios concretos: `CrearRutaRequest` y `RutaDto` con `hora_inicio` y `hora_fin`; `iniciarJornada` con cuerpo opcional `id_ruta`; `UbicacionMiaRequest` con `precision_m`; respuesta de estadísticas ampliada; endpoints de dispositivos y preferencias; `obtenerMiPlan` con `precio`.
3. **Registro:** selector de tipo de vendedor (cargado de `GET /api/tipos-vendedor`) para cuentas de vendedor. Mostrar el mensaje real que devuelve el servidor, no uno genérico.
4. **Pantalla de pago:** decidir primero por plan. Si ya es Premium, mostrar «Premium activo» sin botones de pago. Si no, mostrar el precio que llega del servidor (50.00), con el texto «pago único, de por vida», y los beneficios reales: estadísticas y 5 rutas. Quitar el 49.00 fijo y el texto de 30 días.
5. **Rutas:** dos campos de hora (inicio y fin) en lugar del texto libre. Si el servidor falla al crear o editar, mostrar el error: no guardar en silencio solo en Room con `remoteId` 0. Room queda como caché de lo que el servidor ya confirmó.
6. **Inicio de recorrido:** selector de ruta (opcional) al iniciar la jornada.
7. **`UbicacionService` (GPS nativo):**
   - Pedir permisos en orden: ubicación precisa, luego notificaciones (Android 13+), y solo después `startForegroundService`. Capturar `SecurityException` y `ForegroundServiceStartNotAllowedException`.
   - Proveedor GPS con intervalo de 5 s y distancia mínima de 5 m. Red solo como respaldo.
   - Filtro de calidad: aceptar GPS con precisión de 30 m o menos (red: 100 m o menos), medir la antigüedad con `getElapsedRealtimeNanos()` y descartar ubicaciones simuladas. Hoy el filtro de 50 m descarta todos los puntos de red y el vendedor nunca aparece.
   - Enviar `precision_m` junto con las coordenadas.
   - Seguridad de hilos: `offlineQueue` y `batchBuffer` deben ser estructuras concurrentes o estar sincronizadas, porque los callbacks de OkHttp corren en otros hilos.
   - Una sola fuente de envío: eliminar el listener y el envío duplicado de `MapaActivity`, que solo debe mostrar.
   - Si el servicio se reinicia con intent nulo y no hay jornada abierta, detenerse.
8. **Subida de imágenes (`ImagenUploader`):** ejecutar todo el procesamiento fuera del hilo principal; borrar el archivo temporal de `cacheDir` en un bloque `finally`; manejar el caso de `openInputStream` nulo; mostrar progreso. Tras la migración todas las fotos son URL, así que Glide cubre la carga.
9. **Notificaciones:** quitar la condición de Premium en `PerfilSeccionActivity` (debe depender de ser cliente). Integrar Firebase Messaging (`google-services.json`, servicio de mensajes, canal de notificaciones), pedir `POST_NOTIFICATIONS` al activar el interruptor, registrar el token en `/api/dispositivos` y guardar la preferencia en el servidor con `/api/usuarios/preferencias`. Aviso de «cerca» local mientras la app está abierta.
10. **Estadísticas (`EstadisticasActivity`):** ampliar con horas pico, productos más vistos, comparativo y el ranking de rutas con la mejor ruta destacada (usando `BarChartCustomView`). La vista bloqueada muestra el resumen gratuito (`/estadisticas/vendedor/resumen`) y el botón «Hazte Premium por $50». Indicar que solo cuenta clientes con la app abierta.
11. **Eventos:** llamar a `registrarEvento` al abrir el detalle de un vendedor, un catálogo o un producto, en segundo plano y sin mostrar errores al usuario.
12. **Estabilidad y rendimiento:** activar StrictMode en debug; mostrar un indicador de carga y permitir reintento cuando el servidor tarda (arranque en frío); refrescar vendedores cercanos solo con la pantalla visible (`onResume` y `onPause`); cancelar llamadas pendientes en `onDestroy`.

Criterios de aceptación: la app abre sin cerrarse en un celular con la versión anterior; se puede crear la ruta (1 en gratuito, 5 en Premium) y queda guardada en el servidor; subir una foto de producto y de perfil funciona sin congelar la pantalla; el vendedor aparece en el mapa de un cliente al iniciar recorrido; el interruptor de notificaciones funciona para un cliente gratuito.

## 7. Formato de reporte (ambas IA)

Al terminar cada paso, responder con:

- Archivos creados y modificados (ruta completa).
- Endpoints o pantallas afectadas, con ejemplo de petición y respuesta real.
- Pruebas ejecutadas y su resultado (si no se pudo ejecutar algo, decirlo explícitamente).
- Diferencias respecto al contrato y el motivo.
- Pendientes o dudas para Claude central.

## 8. Decisiones que debe confirmar el usuario

- Límites iguales para todos: 3 catálogos, 50 productos y 5 favoritos (valores por defecto propuestos).
- Vendedores Premium actuales: ¿quedan como vitalicios sin pagar?
- Servicio de imágenes: Cloudinary o Supabase Storage.
- Crear el proyecto de Firebase y entregar `google-services.json` (app) y la cuenta de servicio (backend).
- Si seguirá en Render plan gratuito o se contratará uno que no se duerma.
