-- Docker ejecuta este script dentro de la base de datos definida en MYSQL_DATABASE (.env)
CREATE TABLE IF NOT EXISTS RegistrosMood (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    momento_dia VARCHAR(20) NOT NULL,
    estado_animo VARCHAR(30) NOT NULL,
    color_hex VARCHAR(10) NOT NULL,
    motivo VARCHAR(255) NULL DEFAULT NULL,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(fecha, momento_dia)
);

CREATE TABLE IF NOT EXISTS RegistrosSleep (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    horas DECIMAL(4, 2) NOT NULL,
    calidad VARCHAR(20) NOT NULL,
    hora_dormir VARCHAR(5) NULL DEFAULT NULL,
    hora_despertar VARCHAR(5) NULL DEFAULT NULL,
    es_desvelo TINYINT(1) NOT NULL DEFAULT 0,
    tipo_registro VARCHAR(30) NOT NULL DEFAULT 'normal',
    motivo_desvelo VARCHAR(500) NULL DEFAULT NULL,
    sleep_checkin_active TINYINT(1) NOT NULL DEFAULT 0,
    sleep_checkin_next_at DATETIME NULL DEFAULT NULL,
    sleep_checkin_unanswered TINYINT UNSIGNED NOT NULL DEFAULT 0,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sleep_fecha (fecha)
);

CREATE TABLE IF NOT EXISTS RegistrosCrisis (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    hora VARCHAR(5) NOT NULL,
    tipo_crisis VARCHAR(100) NOT NULL,
    intensidad TINYINT NOT NULL DEFAULT 3,
    motivo VARCHAR(1000) NOT NULL,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_crisis_fecha (fecha, hora)
);

CREATE TABLE IF NOT EXISTS RegistrosAgenda (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    bloque VARCHAR(30) NOT NULL,
    hora TIME NULL DEFAULT NULL,
    actividad VARCHAR(255) NOT NULL,
    tipo ENUM('evento', 'tarea') NOT NULL DEFAULT 'evento',
    es_flexible TINYINT(1) NOT NULL DEFAULT 0,
    categoria ENUM('universidad', 'personal') NOT NULL DEFAULT 'personal',
    materia_id VARCHAR(60) NULL DEFAULT NULL,
    materia_nombre VARCHAR(120) NULL DEFAULT NULL,
    estado ENUM('todo', 'in_progress', 'done', 'skipped') NOT NULL DEFAULT 'todo',
    completada TINYINT(1) NOT NULL DEFAULT 0,
    recordatorio_min SMALLINT NULL DEFAULT NULL,
    duracion_min INT NULL DEFAULT NULL,
    en_progreso_desde DATETIME NULL DEFAULT NULL,
    hora_fin_real DATETIME NULL DEFAULT NULL,
    duracion_original_min INT NULL DEFAULT NULL,
    serie_id VARCHAR(64) NULL DEFAULT NULL,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_agenda_fecha (fecha),
    INDEX idx_agenda_categoria_estado (categoria, estado),
    INDEX idx_agenda_materia (materia_id),
    INDEX idx_agenda_serie_fecha (serie_id, fecha)
);

CREATE TABLE IF NOT EXISTS Usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol ENUM('admin', 'psiquiatra') NOT NULL DEFAULT 'psiquiatra',
    estado ENUM('activo', 'inactivo', 'suspendido') NOT NULL DEFAULT 'activo',
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS SesionesAuth (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expira_en DATETIME NOT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sesion_token (token_hash),
    INDEX idx_sesion_expira (expira_en),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS CodigosSeguridad (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(150) NOT NULL,
    tipo ENUM('registro', 'reset', 'mfa') NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expira_en DATETIME NOT NULL,
    usado TINYINT(1) NOT NULL DEFAULT 0,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_codigo_email_tipo (email, tipo)
);

CREATE TABLE IF NOT EXISTS ConfiguracionUsuario (
    usuario_id INT PRIMARY KEY,
    config_json LONGTEXT NOT NULL,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS RecordatoriosEstado (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    clave_unica VARCHAR(120) NOT NULL,
    tipo VARCHAR(30) NOT NULL,
    ref_id INT NULL,
    titulo VARCHAR(140) NOT NULL,
    mensaje VARCHAR(320) NOT NULL,
    estado ENUM('active', 'snoozed', 'sent', 'dismissed') NOT NULL DEFAULT 'active',
    snooze_hasta DATETIME NULL,
    enviado_push_en DATETIME NULL,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_usuario_clave (usuario_id, clave_unica),
    INDEX idx_rec_estado (usuario_id, estado),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE
);

-- =========================================================================
-- MÓDULO DE APRENDIZAJE DE INGLÉS CON MÚSICA (SÓLO METADATOS, SIN LETRAS)
-- Las letras largas y notas detalladas se cifran E2EE hacia Word en tu PC.
-- =========================================================================

CREATE TABLE IF NOT EXISTS MusicaArtistas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    nombre VARCHAR(140) NOT NULL,
    nombre_normalizado VARCHAR(140) NOT NULL,
    tipo_artista ENUM('solo','group','duo','collab_project') NOT NULL DEFAULT 'solo',
    notas_cortas VARCHAR(255) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_usuario_artista (usuario_id, nombre_normalizado),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS MusicaAlbumes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    artista_principal_id INT NULL,
    titulo VARCHAR(180) NOT NULL,
    titulo_normalizado VARCHAR(180) NOT NULL,
    tipo_lanzamiento ENUM('album','mini_album','ep','single','ost','collab_single') NOT NULL DEFAULT 'album',
    anio SMALLINT NULL,
    fecha_lanzamiento DATE NULL DEFAULT NULL,
    notas_cortas VARCHAR(255) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_album_usuario (usuario_id, artista_principal_id),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (artista_principal_id) REFERENCES MusicaArtistas(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS MusicaCanciones (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    album_id INT NULL,
    titulo VARCHAR(180) NOT NULL,
    numero_pista SMALLINT NULL,
    idioma VARCHAR(40) NOT NULL DEFAULT 'English',
    anio SMALLINT NULL,
    yt_music_url VARCHAR(500) NULL,
    yt_video_id VARCHAR(32) NULL,
    thumbnail_url VARCHAR(500) NULL,
    estado_estudio ENUM('to_study','in_progress','mastered') NOT NULL DEFAULT 'to_study',
    enfoque_corto VARCHAR(255) NULL,
    word_sincronizado BOOLEAN NOT NULL DEFAULT FALSE,
    ultimo_estudio_en DATETIME NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cancion_usuario (usuario_id, album_id, estado_estudio),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (album_id) REFERENCES MusicaAlbumes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS MusicaCancionArtistas (
    cancion_id INT NOT NULL,
    artista_id INT NOT NULL,
    rol ENUM('main','feat','collab','producer') NOT NULL DEFAULT 'main',
    orden SMALLINT NOT NULL DEFAULT 1,
    PRIMARY KEY (cancion_id, artista_id),
    INDEX idx_mca_artista (artista_id, rol),
    FOREIGN KEY (cancion_id) REFERENCES MusicaCanciones(id) ON DELETE CASCADE,
    FOREIGN KEY (artista_id) REFERENCES MusicaArtistas(id) ON DELETE CASCADE
);

-- =========================================================================
-- PROGRESO DE LECCIONES Y PRÁCTICAS (ZERO-BLOAT: SÓLO ID, NOMBRE Y ESTADO)
-- El contenido de las prácticas y cuestionarios se guarda en el Word local.
-- =========================================================================
CREATE TABLE IF NOT EXISTS EstudioLecciones (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    idioma ENUM('en', 'ko') NOT NULL DEFAULT 'en',
    codigo_leccion VARCHAR(60) NOT NULL,
    nombre_practica VARCHAR(180) NOT NULL,
    orden_secuencia SMALLINT NOT NULL DEFAULT 1,
    completada TINYINT(1) NOT NULL DEFAULT 0,
    word_leido_en DATETIME NULL DEFAULT NULL,
    completada_en DATETIME NULL DEFAULT NULL,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_usuario_leccion (usuario_id, codigo_leccion),
    INDEX idx_leccion_orden (usuario_id, idioma, orden_secuencia),
    FOREIGN KEY (usuario_id) REFERENCES Usuarios(id) ON DELETE CASCADE
);

-- =========================================================================
-- MÓDULO DE ENTRENAMIENTO (WORKOUT) — SOLO ADMIN
-- =========================================================================
CREATE TABLE IF NOT EXISTS RegistrosWorkout (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    fecha DATE NOT NULL,
    titulo VARCHAR(120) NOT NULL DEFAULT 'Entrenamiento',
    hora_programada TIME NOT NULL,
    duracion_programada_min INT NOT NULL DEFAULT 60,
    duracion_original_min INT NULL DEFAULT NULL,
    estado ENUM('programado','en_progreso','pausado','completado','omitido') NOT NULL DEFAULT 'programado',
    hora_inicio_real DATETIME NULL,
    hora_fin_real DATETIME NULL,
    en_progreso_desde DATETIME NULL,
    pausado_desde DATETIME NULL,
    segundos_pausados INT NOT NULL DEFAULT 0,
    duracion_real_min INT NULL,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_workout_user_fecha (usuario_id, fecha),
    INDEX idx_workout_estado (usuario_id, estado)
);

-- =========================================================================
-- MÓDULO DE COMER, BREAKS Y SIESTAS (MEALS, BREAKS & NAPS) — SOLO ADMIN
-- =========================================================================
CREATE TABLE IF NOT EXISTS RegistrosMealBreak (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    fecha DATE NOT NULL,
    tipo ENUM('meal','break','nap') NOT NULL,
    slot_clave VARCHAR(48) NULL,
    titulo VARCHAR(120) NOT NULL,
    hora_programada TIME NOT NULL,
    duracion_min INT NOT NULL DEFAULT 45,
    duracion_original_min INT NULL DEFAULT NULL,
    estado ENUM('programado','en_progreso','completado','omitido') NOT NULL DEFAULT 'programado',
    hora_inicio_real DATETIME NULL,
    hora_fin_real DATETIME NULL,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_meal_break_user_fecha (usuario_id, fecha),
    INDEX idx_meal_break_tipo (usuario_id, tipo, estado)
);

-- =========================================================================
-- MÓDULO DE HÁBITOS A LARGO PLAZO (HABITS) — SOLO ADMIN
-- =========================================================================
CREATE TABLE IF NOT EXISTS HabitosConfig (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    titulo VARCHAR(120) NOT NULL,
    icono VARCHAR(16) NULL DEFAULT '🌱',
    categoria VARCHAR(40) NOT NULL DEFAULT 'general',
    dias_semana VARCHAR(32) NOT NULL DEFAULT '0,1,2,3,4,5,6',
    hora_programada TIME NULL DEFAULT NULL,
    duracion_min INT NOT NULL DEFAULT 20,
    meta_dias INT NULL DEFAULT NULL,
    fecha_inicio DATE NOT NULL,
    recordatorios_pausados TINYINT(1) NOT NULL DEFAULT 0,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_habitos_cfg_user (usuario_id, activo)
);

CREATE TABLE IF NOT EXISTS RegistrosHabitos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    habito_id INT NOT NULL,
    fecha DATE NOT NULL,
    hora_programada TIME NULL DEFAULT NULL,
    duracion_min INT NOT NULL DEFAULT 20,
    duracion_original_min INT NULL DEFAULT NULL,
    estado ENUM('programado','en_progreso','completado','omitido') NOT NULL DEFAULT 'programado',
    hora_inicio_real DATETIME NULL,
    hora_fin_real DATETIME NULL,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_habito_fecha (usuario_id, habito_id, fecha),
    INDEX idx_habito_user_fecha (usuario_id, fecha),
    FOREIGN KEY (habito_id) REFERENCES HabitosConfig(id) ON DELETE CASCADE
);

-- =========================================================================
-- MÓDULO PRIVADO DE FINANZAS E INVERSIONES (FINANCE) — SOLO ADMIN
-- Precisión estricta DECIMAL (nunca FLOAT/DOUBLE).
-- =========================================================================
CREATE TABLE IF NOT EXISTS FinanzasCuentas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    clave VARCHAR(40) NULL,
    nombre VARCHAR(100) NOT NULL,
    plataforma ENUM('efectivo','banco','nu','mercadopago','gbm','otra') NOT NULL DEFAULT 'efectivo',
    saldo DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    tasa_anual DECIMAL(6, 3) NOT NULL DEFAULT 0.000,
    tasa_preferencial DECIMAL(6, 3) NULL DEFAULT NULL,
    tope_preferencial DECIMAL(14, 2) NULL DEFAULT NULL,
    moneda VARCHAR(10) NOT NULL DEFAULT 'MXN',
    notas VARCHAR(250) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_fin_cuentas_user (usuario_id, plataforma, activo)
);

CREATE TABLE IF NOT EXISTS FinanzasCajitasCongeladas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    plataforma ENUM('nu','mercadopago','gbm','otra') NOT NULL DEFAULT 'nu',
    nombre VARCHAR(120) NOT NULL,
    monto DECIMAL(14, 2) NOT NULL,
    tasa_anual DECIMAL(6, 3) NOT NULL,
    plazo_dias INT NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    estado ENUM('activa','vencida','retirada') NOT NULL DEFAULT 'activa',
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_fin_congeladas_user (usuario_id, plataforma, estado)
);

CREATE TABLE IF NOT EXISTS FinanzasGbmActivos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    ticker VARCHAR(24) NOT NULL,
    nombre VARCHAR(120) NULL,
    mercado ENUM('MX','USA','ETF','FIBRA','OTRO') NOT NULL DEFAULT 'MX',
    moneda ENUM('MXN','USD') NOT NULL DEFAULT 'MXN',
    precio_actual DECIMAL(16, 6) NOT NULL DEFAULT 0.000000,
    tipo_cambio_usd DECIMAL(12, 4) NOT NULL DEFAULT 1.0000,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_fin_gbm_user_ticker (usuario_id, ticker)
);

CREATE TABLE IF NOT EXISTS FinanzasGbmMovimientos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    activo_id INT NOT NULL,
    tipo ENUM('compra','venta','dividendo') NOT NULL,
    fecha DATE NOT NULL,
    cantidad DECIMAL(16, 6) NOT NULL DEFAULT 0.000000,
    precio_unitario DECIMAL(16, 6) NOT NULL DEFAULT 0.000000,
    comision DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    monto_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_fin_gbm_mov_user (usuario_id, activo_id, fecha)
);

CREATE TABLE IF NOT EXISTS FinanzasMovimientos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    cuenta_id INT NOT NULL,
    cuenta_destino_id INT NULL DEFAULT NULL,
    tipo ENUM('ingreso','gasto','deposito','retiro','transferencia','rendimiento','ajuste') NOT NULL,
    monto DECIMAL(14, 2) NOT NULL,
    fecha DATE NOT NULL,
    categoria VARCHAR(60) NULL,
    descripcion VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_fin_mov_user_fecha (usuario_id, fecha)
);

CREATE TABLE IF NOT EXISTS FinanzasIngresosPeriodicos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL DEFAULT 1,
    cuenta_id INT NOT NULL,
    titulo VARCHAR(120) NOT NULL,
    monto DECIMAL(14, 2) NOT NULL,
    frecuencia ENUM('diario','semanal','quincenal','mensual','cada_n_dias') NOT NULL DEFAULT 'diario',
    intervalo_dias INT NULL DEFAULT NULL,
    categoria VARCHAR(60) NOT NULL DEFAULT 'Rendimiento',
    fecha_inicio DATE NOT NULL,
    proxima_fecha DATE NOT NULL,
    ultima_fecha_aplicada DATE NULL DEFAULT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    notas VARCHAR(250) NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_fin_rec_user_next (usuario_id, activo, proxima_fecha)
);

-- =========================================================================
-- CONTROL DE REVISIONES EN TIEMPO REAL ENTRE SESIONES Y RÉPLICAS (SSE)
-- =========================================================================
CREATE TABLE IF NOT EXISTS SyncRevisions (
    scope VARCHAR(40) PRIMARY KEY,
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
