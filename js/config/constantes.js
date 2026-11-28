// Valores de negocio tomados de los requerimientos. Se centralizan para ajustarlos en un solo lugar.
const TIPOS = {
  VENDEDOR: 'Vendedor',
  CLIENTE: 'Cliente',
  ADMIN: 'Administrador',
};

const ESTADOS_CUENTA = {
  ACTIVA: 'Activa',
  SUSPENDIDA_INDEF: 'Suspendida indefinidamente',
  SUSPENDIDA_TEMP: 'Suspendida temporalmente',
};

module.exports = {
  TIPOS,
  ESTADOS_CUENTA,
  ZONA_NEGOCIO: 'America/Mexico_City',       // ZH-N
  OFFSET_ZHN: '-06:00',                        // sin horario de verano
  SESION_DIAS: 7,                              // RF2.1
  MAX_INTENTOS_LOGIN: 5,                       // RF2.3b
  VENTANA_INTENTOS_MIN: 15,                    // RF2.3b
  BLOQUEO_MIN: 15,                             // RF2.3b
  RECUPERACION_MAX_SOLICITUDES: 3,             // RF3.1b
  RECUPERACION_VENTANA_MIN: 60,                // RF3.1b
  RECUPERACION_VIGENCIA_MIN: 30,               // RF3.3
  PRECIO_PREMIUM: 50.00,
  LIMITE_RUTAS_GRATUITO: 1,
  LIMITE_RUTAS_PREMIUM: 5,
  LIMITE_CATALOGO_REGULAR: 3,
  LIMITE_PRODUCTOS_REGULAR: 50,
  LIMITE_FAVORITOS: 5,
  MIN_GPS_METROS: 30,
  MIN_GPS_SEG: 60,
  LIMITE_CATALOGOS_PREMIUM: 3,
  LIMITE_PRODUCTOS_GRATIS: 50,
  LIMITE_PRODUCTOS_PREMIUM: 50,
  LIMITE_CATALOGOS: 3,
  LIMITE_PRODUCTOS: 50,
  CERCA_VIO_M: 3000,
  CERCA_M: 300,
  MUY_CERCA_M: 100,
  POR_PAGINA: 20,                              // RF21.1 / RF24
  RETENCION_LOGIN_MESES: 12,                   // RF20a
  UBICACION_VIGENCIA_SEG: 90,
  JORNADA_SIN_LATIDOS_MIN: 10,
  RETENCION_PUNTOS_DIAS: 90,
  RETENCION_EVENTOS_MESES: 12,
};
