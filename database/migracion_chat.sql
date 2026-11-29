CREATE TABLE IF NOT EXISTS `conversacion` (
  `id_conversacion` int NOT NULL AUTO_INCREMENT,
  `id_cliente` int NOT NULL,
  `id_vendedor` int NOT NULL,
  `leido_cliente_hasta` bigint NOT NULL DEFAULT 0,
  `leido_vendedor_hasta` bigint NOT NULL DEFAULT 0,
  `fecha_creacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_conversacion`),
  UNIQUE KEY `uq_conversacion_par` (`id_cliente`,`id_vendedor`),
  KEY `idx_conversacion_vendedor` (`id_vendedor`),
  CONSTRAINT `fk_conversacion_cliente` FOREIGN KEY (`id_cliente`) REFERENCES `cliente` (`id_cliente`) ON DELETE CASCADE,
  CONSTRAINT `fk_conversacion_vendedor` FOREIGN KEY (`id_vendedor`) REFERENCES `vendedor` (`id_vendedor`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `mensaje` (
  `id_mensaje` bigint NOT NULL AUTO_INCREMENT,
  `id_conversacion` int NOT NULL,
  `id_emisor` int NOT NULL,
  `texto` varchar(500) NOT NULL,
  `fecha` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_mensaje`),
  KEY `idx_mensaje_conversacion` (`id_conversacion`,`id_mensaje`),
  KEY `idx_mensaje_fecha` (`fecha`),
  CONSTRAINT `fk_mensaje_conversacion` FOREIGN KEY (`id_conversacion`) REFERENCES `conversacion` (`id_conversacion`) ON DELETE CASCADE,
  CONSTRAINT `fk_mensaje_emisor` FOREIGN KEY (`id_emisor`) REFERENCES `usuario` (`id_usuario`) ON DELETE CASCADE,
  CONSTRAINT `chk_mensaje_texto` CHECK (CHAR_LENGTH(TRIM(`texto`)) > 0)
) ENGINE=InnoDB;
