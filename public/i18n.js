/* ==========================================================================
   public/i18n.js — Full Bilingual Engine (English <-> Español)
   Synchronizes UI language across index.html, translator-popup.html,
   dynamic JS renderers, widgets, and server/AI feedback while keeping
   database keys & user-entered notes 100% untouched.
   ========================================================================== */
(function (root) {
    'use strict';

    var STORAGE_KEY = 'pdh_ui_lang_v1';

    function normalizeLang(raw) {
        return String(raw || '').trim().toLowerCase() === 'es' ? 'es' : 'en';
    }

    var currentLang = 'en';
    try {
        currentLang = normalizeLang(root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : 'en');
    } catch (_) {
        currentLang = 'en';
    }

    var listeners = new Set();
    var nodeOriginals = typeof WeakMap === 'function' ? new WeakMap() : null;
    var attrPrefix = 'i18nOrig_';
    var isApplyingDom = false;
    var pendingRoots = new Set();
    var rafScheduled = false;
    var observerStarted = false;

    function normKey(str) {
        return String(str || '').replace(/\s+/g, ' ').trim();
    }

    /* ------------------------------------------------------------------
       Canonical [English, Español] Dictionary Pairs
       Every entry is bidirectional and normalizes legacy mixed-language
       strings cleanly in both directions.
       ------------------------------------------------------------------ */
    var PAIRS = [
        // --- App Title, Auth, Boot & Security Pills ---
        ['Personal Daily Hub', 'Personal Daily Hub'],
        ['Checking session...', 'Verificando sesión...'],
        ['🔐 Wire Tunnel: Connecting...', '🔐 Privacidad: Conectando...'],
        ['Encryption: Connecting...', 'Cifrado: Conectando...'],
        ['Encryption: Active', 'Cifrado: Activo'],
        ['Privacy: Standard', 'Privacidad: Estándar'],
        ['🔐 Secure', '🔐 Seguro'],
        ['Your connection is protected with end-to-end encryption', 'Tu conexión viaja protegida y cifrada de extremo a extremo'],
        ['Open quick visual guide in a new tab', 'Abrir guía visual rápida en una pestaña nueva'],
        ['Switch the language for the whole app (English / Español)', 'Cambiar el idioma de toda la aplicación (Inglés / Español)'],
        ['Open navigation menu', 'Abrir menú de navegación'],
        ['Quick return to Home screen', 'Volver rápido a la pantalla de Inicio'],
        ['Go to Home', 'Ir a Inicio'],
        ['Open Quick Translator (Alt+T)', 'Abrir el Traductor rápido (Alt+T)'],
        ['View privacy & connection status in Settings', 'Ver estado de privacidad y conexión en Configuración'],
        ['Switch language (English / Español)', 'Cambiar idioma (English / Español)'],
        ['Current time of day', 'Momento actual del día'],
        ['Private end-to-end encrypted connection', 'Conexión privada protegida de extremo a extremo'],
        ['View version history and recent changes', 'Ver historial de versiones y cambios recientes'],
        ['Write private entries in your journal', 'Escribir notas privadas en tu diario'],
        ['Practice English, Korean, Japanese & study song lyrics', 'Practicar inglés, coreano, japonés y estudiar letras de canciones'],
        ['Organize weekly activities and tasks', 'Organizar actividades y tareas semanales'],
        ['Sign in to access your workspace', 'Inicia sesión para acceder a tu espacio'],
        ['Sign in to continue', 'Inicia sesión para continuar'],
        ['Verified account registration', 'Registro de cuenta verificada'],
        ['Email address:', 'Correo electrónico:'],
        ['Password:', 'Contraseña:'],
        ['Sign In', 'Iniciar Sesión'],
        ['Forgot your password?', '¿Olvidaste tu contraseña?'],
        ['First-time registration', 'Registro por primera vez'],
        ['First-time registration and verification', 'Registro y verificación por primera vez'],
        ['Full name:', 'Nombre completo:'],
        ['Create password (8–128 chars, letters & numbers):', 'Crea una contraseña (8–128 caracteres, letras y números):'],
        ['Identity verification (owner):', 'Verificación de identidad (propietario):'],
        ['📧 Send code to owner email', '📧 Enviar código al correo del propietario'],
        ['Verify & Create Account', 'Verificar y Crear Cuenta'],
        ['⬅ Back to Sign In', '⬅ Volver a Iniciar Sesión'],
        ['Your registered email:', 'Tu correo registrado:'],
        ['Email password recovery', 'Recuperación de contraseña por correo'],
        ['We will email you a password reset link', 'Te enviaremos un enlace de restablecimiento a tu correo'],
        ['We will send a secure link valid for 30 minutes to reset your password.', 'Enviaremos un enlace seguro válido por 30 minutos para restablecer tu contraseña.'],
        ['Send reset link to my email', 'Enviar enlace a mi correo'],
        ['Email:', 'Correo:'],
        ['New password (8–128 chars, letters & numbers):', 'Nueva contraseña (8–128 caracteres, letras y números):'],
        ['Confirm new password:', 'Confirmar nueva contraseña:'],
        ['Save New Password', 'Guardar Nueva Contraseña'],
        ['⬅ Cancel', '⬅ Cancelar'],
        ['Two-step email verification', 'Verificación en dos pasos por correo'],
        ['your email', 'tu correo'],
        ['Enter the 6-digit security code valid for 10 minutes.', 'Ingresa el código de seguridad de 6 dígitos (válido 10 minutos).'],
        ['Verify & Sign In', 'Verificar e Iniciar Sesión'],
        ['Signing out...', 'Cerrando sesión...'],

        // --- Placeholders & ARIA (Auth) ---
        ['example@email.com', 'ejemplo@correo.com'],
        ['Your password', 'Tu contraseña'],
        ['Show password', 'Mostrar contraseña'],
        ['Hide password', 'Ocultar contraseña'],
        ['e.g. Flavio / Dr. Smith', 'ej. Flavio / Dr. García'],
        ['email@gmail.com', 'correo@gmail.com'],
        ['At least 8 characters with letters and numbers', 'Al menos 8 caracteres con letras y números'],
        ['6-digit email code or your personal secret key', 'Código de 6 dígitos o tu clave secreta personal'],
        ['your_email@gmail.com', 'tu_correo@gmail.com'],
        ['New password', 'Nueva contraseña'],
        ['Repeat password', 'Repetir contraseña'],
        ['6-digit code', 'Código de 6 dígitos'],
        ['Show code', 'Mostrar código'],
        ['Simulated HTTPS X25519 + AES-256-CTR + HMAC-SHA256', 'Conexión segura y cifrada de extremo a extremo'],
        ['Simulated HTTPS: X25519 + AES-256-CTR + HMAC-SHA256', 'Protección de privacidad y cifrado de extremo a extremo'],
        ['Open menu', 'Abrir menú'],
        ['Close menu', 'Cerrar menú'],
        ['Main menu', 'Menú principal'],
        ['Collapse or expand sidebar', 'Colapsar o expandir barra lateral'],
        ['View Encrypted HTTP Transport Diagnostics', 'Ver estado de seguridad y conexión'],
        ['Switch UI language (English / Español)', 'Cambiar idioma de interfaz (English / Español)'],

        // --- Sidebar & Navigation ---
        ['Home', 'Inicio'],
        ['🔐 E2E', '🔐 E2E'],
        ['Daily Hub', 'Daily Hub'],
        ['Personal Control', 'Control Personal'],
        ['Personal Control Hub', 'Centro de Control Personal'],
        ['Daily Logs', 'Registros Diarios'],
        ['Mood Tracker', 'Estado de Ánimo'],
        ['Crisis Log', 'Bitácora de Crisis'],
        ['Sleep Tracker', 'Registro de Sueño'],
        ['Journal Notes', 'Notas de Diario'],
        ['English Notebook', 'Cuaderno de Idiomas'],
        ['Language Studio', 'Estudio de Idiomas'],
        ['Quick Translator', 'Traductor Rápido'],
        ['Floating Translator Extension (Alt+T)', 'Extensión de Traductor Flotante (Alt+T)'],
        ['Open Quick Bilingual Translator (Alt+T)', 'Abrir Traductor Bilingüe Rápido (Alt+T)'],
        ['Open translator', 'Abrir traductor'],
        ['Planning & Reports', 'Agenda y Reportes'],
        ['Weekly Agenda', 'Agenda Semanal'],
        ['ITS, Residencias & Work', 'ITS, Residencias y Trabajo'],
        ['Weekly Summary', 'Resumen Semanal'],
        ['Psychiatrist Access', 'Acceso Psiquiatra'],
        ['Settings', 'Ajustes'],
        ['Settings & Reminders', 'Ajustes y Recordatorios'],
        ['Visual Guide', 'Guía Visual'],
        ['📖 Visual Guide', '📖 Guía Visual'],
        ['Visual User Guide — Personal Daily Hub', 'Guía Visual de Usuario — Personal Daily Hub'],
        ['User', 'Usuario'],
        ['Moment: --', 'Momento: --'],
        ['Wire: Connecting...', 'Cifrado: Conectando...'],
        ['Sign Out', 'Cerrar Sesión'],
        ['Owner (Admin)', 'Propietario (Admin)'],
        ['Psychiatrist Mode (Read-Only)', 'Modo Psiquiatra (Solo Lectura)'],
        ['Admin / Owner', 'Admin / Propietario'],
        ['Psychiatrist (read-only)', 'Psiquiatra (solo lectura)'],

        // --- Home View ---
        ['Current moment', 'Momento actual'],
        ['Welcome!', '¡Bienvenido!'],
        ['+ Log Mood', '+ Registrar Ánimo'],
        ['🗓️ View Agenda', '🗓️ Ver Agenda'],
        ['⚙️ Settings', '⚙️ Ajustes'],
        ["Today's Summary", 'Resumen de Hoy'],
        ["Loading today's records...", 'Cargando registros de hoy...'],
        ['Go to Mood Tracker →', 'Ir a Estado de Ánimo →'],
        ['Sleep', 'Sueño'],
        ["Loading today's sleep log...", 'Cargando registro de sueño de hoy...'],
        ['Go to Sleep Tracker →', 'Ir a Registro de Sueño →'],
        ["Today's Agenda", 'Agenda de Hoy'],
        ["Loading today's activities...", 'Cargando actividades de hoy...'],
        ['Go to Weekly Agenda →', 'Ir a Agenda Semanal →'],
        ['All Features', 'Todas las Funciones'],
        ['Log how you feel at each time of day (including late night).', 'Registra cómo te sientes en cada bloque del día (incluida la madrugada).'],
        ['Record stress, anger, or panic episodes with time & Spanish reason for your psychiatrist.', 'Registra episodios de estrés, ira o pánico con hora exacta y motivo en español para tu psiquiatra.'],
        ['Calculate your sleep duration and rest quality upon waking.', 'Calcula la duración de tu sueño y la calidad de tu descanso al despertar.'],
        ['Send your E2EE encrypted thoughts directly to Word on your PC.', 'Envía tus pensamientos cifrados E2EE directo al documento Word en tu PC.'],
        ['Save new vocabulary, grammar notes, and phrasal verbs to your Word notebook.', 'Guarda vocabulario, gramática, phrasal verbs y análisis de canciones en tu Word.'],
        ['Manage University & Personal events and Jira-style tasks (To Do, In Progress, Done).', 'Administra eventos de Universidad y Personales y tareas por estado (Por hacer, En progreso, Hecho).'],
        ['Manage University & Personal events, recurring routines, and tasks (To Do, In Progress, Done).', 'Administra eventos de Universidad y Personales, rutinas repetitivas y tareas (Por hacer, En progreso, Hecho).'],
        ['ITS Schedule, Residencias & Work', 'Horario ITS, Residencias y Trabajo'],
        ['Track Tec de Saltillo semesters, classrooms (R02, R11, N21), vacations, residencias, work shifts, and Maps traffic alerts.', 'Gestiona semestres del Tec de Saltillo, salones (R02, R11, N21), vacaciones, residencias, turnos de trabajo y alertas de tráfico en Maps.'],
        ['View your weekly mood color grid and sleep overview.', 'Consulta tu matriz semanal de emociones, sueño y crisis.'],
        ['Manage read-only accounts for your doctor or clinician.', 'Administra cuentas de solo lectura para tu médico o psicóloga.'],
        ['Configure phone notifications, automatic reminders, English study alerts, and theme.', 'Configura notificaciones al celular, recordatorios, estudio de idiomas y preferencias (modo oscuro permanente).'],
        ['Configure phone notifications, automatic reminders, English study alerts, and language.', 'Configura notificaciones al celular, recordatorios automáticos, alertas de estudio e idioma.'],

        // --- Mood Tracker ---
        ['My Mood Tracker', 'Mi Estado de Ánimo'],
        ["Pick your time block and current emotion. You can update today's current entry while its edit window stays open.", 'Elige el bloque del día y tu emoción actual. Puedes actualizar el registro actual mientras siga abierta su ventana de edición.'],
        ['📈 Weekly Summary', '📈 Resumen Semanal'],
        ['Date:', 'Fecha:'],
        ['Time of day:', 'Momento del día:'],
        ['Select a time of day...', 'Selecciona un momento del día...'],
        ['Late Night (00:00 - 05:59)', 'Madrugada (00:00 - 05:59)'],
        ['Morning (06:00 - 11:59)', 'Mañana (06:00 - 11:59)'],
        ['Noon (12:00 - 13:59)', 'Mediodía (12:00 - 13:59)'],
        ['Afternoon (14:00 - 19:59)', 'Tarde (14:00 - 19:59)'],
        ['Night (20:00 - 23:59)', 'Noche (20:00 - 23:59)'],
        ['How are you feeling right now? *', '¿Cómo te sientes en este momento? *'],
        ['No mood selected yet', 'Aún no seleccionas una emoción'],
        ['Happy', 'Feliz'],
        ['Calm', 'Tranquilo/a'],
        ['Excited', 'Emocionado/a'],
        ['Tired', 'Cansado/a'],
        ['Sad', 'Triste'],
        ['Angry', 'Enojado/a'],
        ['Worried', 'Preocupado/a'],
        ['Scared', 'Asustado/a'],
        ['Focused', 'Concentrado/a'],
        ['Motivated', 'Motivado/a'],
        ['Stressed', 'Estresado/a'],
        ['Frustrated', 'Frustrado/a'],
        ['Bored', 'Aburrido/a'],
        ['Anxious', 'Ansioso/a'],
        ['Distracted', 'Distraído/a'],
        ['Desperate', 'Desesperado/a'],
        ['HAPPY', 'FELIZ'],
        ['CALM', 'TRANQUILO/A'],
        ['EXCITED', 'EMOCIONADO/A'],
        ['TIRED', 'CANSADO/A'],
        ['SAD', 'TRISTE'],
        ['ANGRY', 'ENOJADO/A'],
        ['WORRIED', 'PREOCUPADO/A'],
        ['SCARED', 'ASUSTADO/A'],
        ['FOCUSED', 'CONCENTRADO/A'],
        ['MOTIVATED', 'MOTIVADO/A'],
        ['STRESSED', 'ESTRESADO/A'],
        ['FRUSTRATED', 'FRUSTRADO/A'],
        ['BORED', 'ABURRIDO/A'],
        ['ANXIOUS', 'ANSIOSO/A'],
        ['DISTRACTED', 'DISTRAÍDO/A'],
        ['DESPERATE', 'DESESPERADO/A'],
        ['Save Mood Entry', 'Guardar Estado de Ánimo'],
        ["Today's Check-ins", 'Registros de Hoy'],
        ['Tap any block below to select that time of day in the form.', 'Toca cualquier bloque abajo para seleccionarlo en el formulario.'],
        ["Loading today's mood entries...", 'Cargando registros de ánimo de hoy...'],
        ['Not logged', 'Sin registrar'],

        // --- Crisis Log ---
        ['Crisis & Episode Log (Clinical Journal)', 'Bitácora de Crisis y Episodios'],
        ['Crisis & Episode Log (Clinical View)', 'Bitácora de Crisis y Episodios (Clínica)'],
        ['Log date, exact time, intensity, and trigger context if you experienced stress, anger, rage, or anxiety. Your psychiatrist or psychologist can review it in read-only mode.', 'Registra fecha, hora exacta y motivo en español si tuviste una crisis de estrés, ira, rabia o ansiedad. Tu psiquiatra o psicóloga podrá consultarlo en modo solo lectura en el Resumen Semanal.'],
        ['📈 Weekly Clinician View', '📈 Vista Semanal Clínica'],
        ['Date (Fecha):', 'Fecha (Date):'],
        ['Exact Time:', 'Hora exacta:'],
        ['⏱️ Now', '⏱️ Ahora'],
        ['Episode Type:', 'Tipo de episodio:'],
        ['Crisis type', 'Tipo de crisis'],
        ['Crisis intensity', 'Intensidad de la crisis'],
        ['😣 Stress', '😣 Estrés'],
        ['😠 Anger / Rage', '😠 Ira / Rabia'],
        ['😰 Anxiety', '😰 Ansiedad'],
        ['🫨 Panic', '🫨 Pánico'],
        ['😢 Crying / Overload', '😢 Llanto / Sobrecarga'],
        ['🧱 Shutdown / Overwhelmed', '🧱 Bloqueo / Saturación'],
        ['🌘 Insomnia / Restlessness', '🌘 Insomnio / Agitación'],
        ['😔 Sadness / Low Mood', '😔 Tristeza / Desánimo'],
        ['😤 Frustration / Helplessness', '😤 Frustración / Impotencia'],
        ['🪫 Mental Exhaustion', '🪫 Agotamiento Mental'],
        ['😤 Frustration', '😤 Frustración'],
        ['🪫 Exhaustion', '🪫 Agotamiento'],
        ['📝 Other', '📝 Otro'],
        ['Acute stress or overload episode', 'Episodio de estrés agudo o sobrecarga'],
        ['Intense anger or rage episode', 'Episodio de enojo intenso, ira o rabia'],
        ['High anxiety or nervousness episode', 'Episodio de ansiedad o nerviosismo elevado'],
        ['Panic attack or sudden fear', 'Ataque de pánico o miedo súbito'],
        ['Crying or emotional overload', 'Llanto o saturación emocional'],
        ['Mental shutdown or overstimulation', 'Bloqueo mental o sobreestimulación'],
        ['Severe trouble sleeping or nighttime restlessness', 'Dificultad severa para dormir o agitación nocturna'],
        ['Low mood, deep sadness, or lack of motivation', 'Bajón anímico, tristeza profunda o desmotivación'],
        ['Feeling of frustration or helplessness', 'Sensación de frustración o impotencia'],
        ['Cognitive fatigue or extreme exhaustion', 'Fatiga cognitiva o agotamiento extremo'],
        ['Specify another emotion or situation', 'Especificar otra emoción o situación'],
        ['What emotion did you feel or what happened? (When choosing Other):', '¿Qué emoción sentiste o qué pasó? (Al elegir Otro):'],
        ['e.g. Despair, confusion, social discomfort...', 'Ej. Desesperación, confusión, incomodidad social...'],
        ['Optional short description (Reason & trigger):', 'Descripción breve opcional (Motivo y detonante):'],
        ['0 / 250 max', '0 / 250 máx.'],
        ['Optional (max 250 chars to keep database light): briefly describe what triggered the episode or how you felt...', 'Opcional (máx. 250 caracteres para cuidar la base de datos): describe brevemente qué detonó el episodio o cómo te sentiste...'],
        ['Intensity Level (1–5):', 'Nivel de intensidad (1–5):'],
        ['1 · Mild', '1 · Leve'],
        ['2 · Moderate', '2 · Moderada'],
        ['3 · Strong', '3 · Fuerte'],
        ['4 · Very Strong', '4 · Muy Fuerte'],
        ['5 · Severe', '5 · Severa'],
        ['Reason & Trigger Context:', 'Motivo y detonante (en español):'],
        ['Describe what triggered the episode, how it felt, and anything that helped calm it (Ctrl + Enter to save)...', 'Describe en español qué detonó la crisis, cómo se sintió y si algo ayudó a calmarla (Ctrl + Enter para guardar)...'],
        ['Save Crisis Entry', 'Guardar Crisis'],
        ['Recent Crisis Log', 'Registros Recientes de Crisis'],
        ['Entries appear automatically in Weekly Summary for your psychiatrist/psychologist in read-only mode.', 'Los registros aparecen automáticamente en el Resumen Semanal para tu psiquiatra/psicóloga en modo solo lectura.'],
        ['Loading recent crisis logs...', 'Cargando registros recientes de crisis...'],

        // --- Sleep & Desvelo Tracker ---
        ['Sleep & Desvelo Tracker', 'Registro de Sueño y Desvelos'],
        ['⚙️ Sleep Rules & Alert', '⚙️ Reglas de Sueño y Aviso'],
        ['Log bedtime, wake-up time, late-night bedtimes (e.g. 3:00 AM), or all-nighters (Desvelo). Late-night patterns and notes are shared with your psychiatrist.', 'Registra hora de dormir, despertar, desvelos de madrugada (ej. 3:00 AM) o noches sin dormir. Los patrones de desvelo se comparten con tu psiquiatra.'],
        ['Entry Type:', 'Tipo de registro:'],
        ['Sleep or desvelo entry type', 'Tipo de registro de sueño o desvelo'],
        ['🌙 Sleep Session', '🌙 Sesión de Sueño'],
        ['🛋️ Nap / Siesta', '🛋️ Siesta'],
        ['🦉 Desvelo / Late Bedtime (e.g. 3 AM)', '🦉 Desvelo / Dormido tarde (ej. 3 AM)'],
        ['⚡ All-Nighter / No Sleep (0 hrs)', '⚡ Desvelo Total / Sin dormir (0 hrs)'],
        ['Date of rest / wake-up:', 'Fecha de descanso / despertar:'],
        ['Yesterday', 'Ayer'],
        ['Today', 'Hoy'],
        ['Fell asleep at:', 'Me dormí a las:'],
        ['Nap started at:', 'Inicio de la siesta:'],
        ['Stayed awake / Desvelo time (optional):', 'Hora aproximada de desvelo (opcional):'],
        ['Use current time', 'Usar hora actual'],
        ['Woke up at:', 'Desperté a las:'],
        ['⏳ Going to sleep just now (e.g. 3:00 AM) — log bedtime immediately and add wake-up time later', '⏳ Me voy durmiendo ahorita (ej. 3:00 AM) — guardar hora de dormir y completar al despertar'],
        ['⏳ Going to sleep now (e.g. 10:30 PM or 2:00 AM) — log bedtime now and get a morning reminder to add your wake-up time', '⏳ Me voy durmiendo ahorita (ej. 10:30 PM o 2:00 AM) — guardar hora de dormir y recibir aviso matutino para completar despertar'],
        ['Calculated sleep duration', 'Duración total de sueño'],
        ['Total hours of sleep', 'Horas totales de sueño'],
        ['-- hrs -- min', '-- hrs -- min'],
        ['How did this rest feel? *', '¿Cómo se sintió el descanso? *'],
        ['Sleep quality quick choices', 'Calidad del descanso'],
        ['🟢 Restorative', '🟢 Reparador'],
        ['🟡 Fair / Light', '🟡 Regular / Ligero'],
        ['🔴 Poor / Heavy', '🔴 Malo / Pesado'],
        ['Select an option...', 'Selecciona una opción...'],
        ['🟢 Good / Restorative', '🟢 Bueno / Reparador'],
        ['Desvelo Note / Reason (optional · visible to psychiatrist):', 'Motivo / Nota del desvelo (opcional · visible para el psiquiatra):'],
        ['e.g. Fell asleep at 3:00 AM due to insomnia, anxiety, or project work; or stayed awake all night...', 'Ej: Me dormí hasta las 3:00 AM por insomnio, ansiedad o proyecto; o pasé la noche en vela...'],
        ['Log Sleep Session', 'Guardar Sesión de Sueño'],
        ['🛋️ Log Nap / Siesta', '🛋️ Guardar Siesta'],
        ['Log Sleep & Desvelo', 'Guardar Sueño / Desvelo'],
        ['Save Late Bedtime Now', 'Guardar Desvelo Ahora'],
        ['Save Bedtime (Remind in Morning)', 'Guardar Hora de Dormir (Aviso Matutino)'],
        ['Log All-Nighter (0 hrs Desvelo)', 'Registrar Desvelo Total (0 hrs)'],
        ['Complete Sleep Wake-Up', 'Completar Hora de Despertar'],
        ["Today's Sleep Summary", 'Resumen de Sueño de Hoy'],
        ['Desvelo & Intermittent', 'Desvelos e Intermitente'],
        ['Late bedtime cutoff for auto-Desvelo:', 'Hora límite para desvelo automático:'],
        ['Late bedtime cutoff time', 'Hora límite de desvelo automático'],
        ['Min. hours for Normal Sleep:', 'Mínimo de horas para Sueño Normal:'],
        ['Minimum hours for normal sleep', 'Mínimo de horas para sueño normal'],

        // --- Journal Notes ---
        ['Write private thoughts in English and save them encrypted into your personal Word journal.', 'Escribe tus pensamientos privados en inglés y guárdalos cifrados en tu diario personal de Word.'],
        ['Configure or change your private encryption key', 'Configurar o cambiar tu llave privada de cifrado'],
        ['Encrypt and save this note in your Word personal journal', 'Cifrar y guardar esta nota en tu diario personal de Word'],
        ['Write freely in English. Your note is protected privately in this browser before saving into your Word journal.', 'Escribe libremente en inglés. Tu nota se protege localmente en este navegador antes de guardarse en tu diario de Word.'],
        ['🔑 Private Key', '🔑 Llave Privada'],
        ['💾 Save to Journal (Word)', '💾 Guardar en Diario (Word)'],
        ['Write freely in English. Your note is encrypted end-to-end (E2EE) in this browser before queuing for Word on your PC.', 'Escribe libremente en inglés. Tu nota se cifra de extremo a extremo (E2EE) en el navegador antes de enviarse a Word en tu PC.'],
        ['🔑 E2EE Key', '🔑 Llave E2EE'],
        ['0 words · 0 chars', '0 palabras · 0 caracteres'],
        ['Clear draft', 'Limpiar borrador'],
        ['Title / Label (optional):', 'Título / Etiqueta (opcional):'],
        ['Daily Reflection', 'Reflexión Diaria'],
        ['ITS University', 'Universidad ITS'],
        ['Residencias', 'Residencias'],
        ['Work Log', 'Bitácora de Trabajo'],
        ['e.g. Daily Reflection, ITS Project Progress, Work Notes...', 'ej. Reflexión diaria, Avance proyecto ITS, Notas de trabajo...'],
        ['Description / Journal Entry (English):', 'Descripción / Entrada de Diario (Inglés):'],
        ['Write your thoughts here in English... Your unfinished draft stays safe in this browser until you send it.', 'Escribe tus pensamientos aquí en inglés... Tu borrador permanece guardado localmente en este navegador hasta enviarlo.'],
        ['✓ English Spelling & Grammar: Ready', '✓ Ortografía y Gramática en Inglés: Listo'],
        ['✨ Apply All Fixes', '✨ Aplicar Correcciones'],
        ['Encrypt E2EE & Send to Word (PC)', 'Cifrar E2EE y Enviar a Word (PC)'],
        ['📅 Daily Journal Verification', '📅 Verificación Diaria del Diario'],
        ['🔍 Verify & Fill Missing Days', '🔍 Verificar y Rellenar Días Faltantes'],
        ['Verifying that every day has an entry or "Nothing to report."...', 'Verificando que cada día tenga una nota o "Nothing to report."...'],
        ['Check all past days and fill any empty or missing day with Nothing to report.', 'Revisar todos los días anteriores y llenar cualquier día vacío o faltante con Nothing to report.'],
        ['Mark today in your journal as Nothing to report.', 'Marcar el día de hoy en tu diario como Nothing to report.'],
        ['📝 Nothing to report.', '📝 Nothing to report.'],

        // --- Language & Music Studio ---
        ['Language & Music Studio', 'Estudio de Idiomas y Música'],
        ['Practice English, Korean & Japanese vocabulary, pronunciation, and song lyrics saved to your Word notebook.', 'Practica vocabulario de inglés, coreano y japonés, pronunciación y letras guardadas en tu cuaderno Word.'],
        ['Language Learning Studio (EN · 한국어 · 日本語 · K-Pop)', 'Estudio de Idiomas (EN · 한국어 · 日本語 · K-Pop)'],
        ['Study English (EN → ES), Korean (KO → EN), Japanese (JP), or K-Pop/J-Pop song lyrics with active practice and private sync to your Word notebook.', 'Estudia Inglés (EN → ES), Coreano (KO → EN), Japonés (JP) o letras de canciones K-Pop/J-Pop con práctica activa y sincronización privada en tu cuaderno de Word.'],
        ['Open read-only study viewer from your Word notebook', 'Abrir visor de estudio en modo solo lectura desde tu cuaderno Word'],
        ['📚 Read Word Notebook (Read-Only)', '📚 Ver Cuaderno (Solo Lectura)'],
        ['Configure or unlock your private encryption key', 'Configurar o desbloquear tu llave privada de cifrado'],
        ['Language Priority:', 'Prioridad de Idioma:'],
        ['1st English (EN → ES) · 2nd Korean (KO → EN) · K-Pop Mixed / Japanese (JP · JP-EN)', '1° Inglés (EN → ES) · 2° Coreano (KO → EN) · Mixto K-Pop / Japonés (JP · JP-EN)'],
        ['🇺🇸 1st English (EN → ES)', '🇺🇸 1° Inglés (EN → ES)'],
        ['🇰🇷 2nd Korean (KO → EN)', '🇰🇷 2° Coreano (KO → EN)'],
        ['🇯🇵 Japanese (JP)', '🇯🇵 Japonés (JP)'],
        ['🎌 J-Pop (JP + EN)', '🎌 J-Pop (JP + EN)'],
        ['Priority 1: Study English with explanations and English-to-Spanish translation', 'Prioridad 1: Estudiar Inglés con explicaciones y traducción de Inglés a Español'],
        ['Priority 2: Study Korean (Hangul alphabet & vocabulary) translated from Korean to English', 'Prioridad 2: Estudiar Coreano (Alfabeto Hangul y vocabulario) traducido de Coreano a Inglés'],
        ['K-Pop songs mode mixing English and Korean', 'Modo canciones K-Pop que mezclan Inglés y Coreano'],
        ['Study Japanese (Kanji, Hiragana, Katakana) with Romaji reading', 'Estudiar Japonés (Kanji, Hiragana, Katakana) con lectura en Romaji'],
        ['Hybrid J-Pop mode (Japanese + English) with Romaji', 'Modo J-Pop híbrido Japonés + Inglés con Romaji'],
        ['Study Language:', 'Idioma de estudio:'],
        ['Select target language', 'Seleccionar idioma de estudio'],
        ['Notebook section', 'Sección del cuaderno'],
        ['English + Korean (Auto Hangul Romanization & K-Pop Code-Switching)', 'Inglés + Coreano (Romanización Hangul automática y K-Pop)'],
        ['🇺🇸 English', '🇺🇸 Inglés'],
        ['🇺🇸 English Only', '🇺🇸 Solo Inglés'],
        ['🇰🇷 Korean (한국어)', '🇰🇷 Coreano (한국어)'],
        ['🇰🇷 Korean', '🇰🇷 Coreano'],
        ['🇰🇷 Korean (한국어 + Romanization)', '🇰🇷 Coreano (한국어 + Romanización)'],
        ['🇯🇵 Japanese (日本語)', '🇯🇵 Japonés (日本語)'],
        ['🎌 English + Japanese (JP-EN)', '🎌 Inglés + Japonés (JP-EN)'],
        ['🎌 J-Pop (JP-EN)', '🎌 J-Pop (JP-EN)'],
        ['🎵 K-Pop (EN + KR)', '🎵 K-Pop (EN + KR)'],
        ['🎵 K-Pop (EN + 한국어)', '🎵 K-Pop (EN + 한국어)'],
        ['🎵 K-Pop (EN+KR)', '🎵 K-Pop (EN+KR)'],
        ['🎵 English + Korean (K-Pop)', '🎵 Inglés + Coreano (K-Pop)'],
        ['🌐 Other', '🌐 Otro'],
        ['📖 Glossary / New Word', '📖 Glosario / Nueva Palabra'],
        ['✍️ Grammar & Usage Note', '✍️ Nota de Gramática y Uso'],
        ['🔗 Phrasal Verbs & Expressions', '🔗 Phrasal Verbs y Expresiones'],
        ['📝 My Notes & Learnings', '📝 Mis Notas y Aprendizajes'],
        ['🎵 Learn with Music + AI', '🎵 Aprender con Música + IA'],
        ['Word / Expression (EN or 한국어) *', 'Palabra / Expresión (EN o 한국어) *'],
        ['e.g. Resilience / 마음 (maeum)', 'ej. Resilience / 마음 (maeum)'],
        ['Part of speech (optional)', 'Categoría gramatical (opcional)'],
        ['Optional...', 'Opcional...'],
        ['Noun (명사)', 'Sustantivo (명사)'],
        ['Verb (동사)', 'Verbo (동사)'],
        ['Adjective (형용사)', 'Adjetivo (형용사)'],
        ['Adverb (부사)', 'Adverbio (부사)'],
        ['Particle / Ending (조사/어미)', 'Partícula / Terminación (조사/어미)'],
        ['Expression / K-Pop Hook', 'Expresión / Estribillo K-Pop'],
        ['Idiom / Slang', 'Modismo / Jerga'],
        ['Connector / Preposition', 'Conector / Preposición'],
        ['Korean Romanization / Pronunciation Guide (auto-generated for Hangul)', 'Romanización coreana / Guía de pronunciación (auto-generada para Hangul)'],
        ['Auto-fills when you type Hangul (e.g. 사랑해 -> saranghae)', 'Se completa al escribir Hangul (ej. 사랑해 -> saranghae)'],
        ['Meaning / Translation (ES / EN) *', 'Significado / Traducción (ES / EN) *'],
        ['e.g. Resiliencia / Te quiero / Corazón y sentimientos', 'ej. Resiliencia / Te quiero / Corazón y sentimientos'],
        ['Example sentence (optional)', 'Oración de ejemplo (opcional)'],
        ['e.g. She showed great resilience during the project.', 'ej. She showed great resilience during the project.'],
        ['Context / Usage notes (optional)', 'Contexto / Notas de uso (opcional)'],
        ["e.g. Often used with 'build resilience' or 'show resilience'.", "ej. Se usa seguido con 'build resilience' o 'show resilience'."],
        ['Topic / Rule Title *', 'Tema / Título de Regla *'],
        ["e.g. When to use 'Make' vs 'Do'", "ej. Cuándo usar 'Make' vs 'Do'"],
        ['Grammar / Usage Notes *', 'Notas de Gramática / Uso *'],
        ['Explain the rule, when to use certain words, or nuances...', 'Explica la regla, cuándo usar ciertas palabras o matices...'],
        ['Examples (optional)', 'Ejemplos (opcional)'],
        ['e.g. Make a decision / Do homework / Make progress', 'ej. Make a decision / Do homework / Make progress'],
        ['Phrasal Verb *', 'Verbo Compuesto (Phrasal Verb) *'],
        ['e.g. work out', 'ej. work out'],
        ['Grammar pattern (optional)', 'Patrón gramatical (opcional)'],
        ['Separable (work it out)', 'Separable (ej. work it out)'],
        ['Inseparable', 'Inseparable'],
        ['Intransitive (no object)', 'Intransitivo (sin objeto)'],
        ['Three-part (e.g. look forward to)', 'Tres partes (ej. look forward to)'],
        ['Spanish Meaning *', 'Significado en Español *'],
        ['e.g. Hacer ejercicio / resolver un problema / salir bien', 'ej. Hacer ejercicio / resolver un problema / salir bien'],
        ['English Explanation (optional)', 'Explicación en Inglés (opcional)'],
        ['e.g. To exercise, find a solution, or turn out well', 'ej. To exercise, find a solution, or turn out well'],
        ["e.g. Don't worry, everything will work out in the end.", "ej. Don't worry, everything will work out in the end."],
        ['Additional notes (optional)', 'Notas adicionales (opcional)'],
        ['e.g. Has multiple meanings depending on context.', 'ej. Tiene múltiples significados según el contexto.'],
        ['Topic / Note Title *', 'Tema / Título del Apunte *'],
        ["e.g. Difference between 'actually' and 'currently' / Pronunciation tip", "ej. Diferencia entre 'actually' y 'currently' / Tip de pronunciación"],
        ['Personal Notes, Reflections or Learning Rules *', 'Apuntes Personales, Reflexiones o Reglas de Aprendizaje *'],
        ['Write your personal notes, reflections, own rules, or memory tricks... They will be saved in their own section of your Word notebook without mixing with lyrics.', 'Escribe tus apuntes personales, reflexiones, reglas propias o trucos de memoria... Se guardarán en su propia sección en tu cuaderno Word sin mezclarse con las letras.'],
        ['Examples / Context (optional)', 'Ejemplos / Contexto (opcional)'],
        ["e.g. Actually, I meant... (In reality, I meant...)", "e.g. Actually, I meant... (En realidad, quise decir...)"],
        ['Save privately in your Word notebook', 'Guardar de forma privada en tu cuaderno de Word'],
        ['💾 Save to Language Notebook', '💾 Guardar en Cuaderno de Idiomas'],
        ['Practical Study Plan and Pronunciation', 'Plan de Estudio Práctico y Pronunciación'],
        ['🎯 Practical Study Plan (15 min) & Voice Pronunciation', '🎯 Plan de Estudio Práctico (15 min) & Pronunciación por Voz'],
        ['Active practice learning: complete your current lesson in Word to unlock the next one.', 'Aprendizaje activo por práctica constante: completa la lección actual en tu Word para desbloquear la siguiente.'],
        ['Turn 10–15 minute daily study reminders on or off anytime (no deadline)', 'Activa o pausa cuando quieras las notificaciones de estudio de 10-15 minutos (sin fecha límite)'],
        ['▶️ Start / Pause Course (15 min)', '▶️ Iniciar / Pausar Curso (15 min)'],
        ['Use your microphone to pronounce the current word or verse and get AI phonetic feedback', 'Usa tu micrófono para pronunciar la palabra o verso actual y que la IA evalúe tu fonética'],
        ['🎤 Practice Pronunciation', '🎤 Practicar Pronunciación'],
        ['Expand your sequential lesson path (English -> Korean)', 'Despliega tu ruta de lecciones en orden (Inglés -> Coreano)'],
        ['📚 View Sequential Lessons & Quick Quiz (Auto-saved to Word)', '📚 Ver Lecciones Secuenciales y Cuestionario Rápido (Guardado automático en Word)'],
        ['Encrypt E2EE & Save to Word Notebook (PC)', 'Cifrar E2EE y Guardar en Cuaderno Word (PC)'],
        ['✨ AI Language Tutor & Song Analysis', '✨ Tutor de Idiomas IA & Análisis de Canciones'],
        ['✨ AI Language Tutor & Lyrics Breakdown', '✨ Tutor de Idiomas IA y Desglose de Letras'],
        ['AI Language Tutor', 'Tutor de Idiomas IA'],
        ['Use Google Gemini or the instant local analyzer for pronunciation and vocabulary (English & Korean) with continuous learning memory.', 'Usa Google Gemini o el analizador instantáneo de pronunciación y vocabulario (Inglés y Coreano) con memoria continua de aprendizaje.'],
        ['Uses Google Gemini (0 MB server RAM) or built-in instant Korean Romanization & EN/KR analyzer when offline, with persistent learning memory.', 'Usa Google Gemini o el analizador instantáneo local de Romanización Coreana y EN/KR con memoria continua.'],
        ['🎵 Repertoire: 0 songs', '🎵 Repertorio: 0 canciones'],
        ['🧠 Memory: 0 learned', '🧠 Memoria: 0 aprendidos'],
        ['Your assistant knows your saved artists, albums, and songs', 'Tu asistente conoce tus artistas, álbumes y canciones guardadas'],
        ['AI automatically reads your registered Artists, Albums, and Songs', 'Tu asistente conoce tus Artistas, Álbumes y Canciones guardadas'],
        ['Vocabulary and rules the tutor remembers for your reviews', 'Vocabulario y reglas que el tutor recuerda para tus repasos'],
        ['Persistent vocabulary & grammar memory stored in your account', 'Memoria continua de vocabulario y gramática en tu cuenta'],
        ['Auto Engine', 'Modo Automático'],
        ['Choose between Google Gemini AI or instant local response', 'Elige si deseas usar Gemini IA o respuesta instantánea local'],
        ['AI Engine mode', 'Modo de análisis'],
        ['View words, Korean phrases, and grammar rules your AI remembers', 'Ver palabras, frases en coreano y reglas gramaticales aprendidas'],
        ['Ask about a phrase, K-Pop expression, pronunciation, or any song in your repertoire:', 'Pregunta por una frase, expresión K-Pop, pronunciación o canción de tu repertorio:'],
        ["e.g. Explain 'DRIP by BABYMONSTER', pronounce '너의 마음에 닿기를', or how to use 'would rather'... (Enter to ask)", "Ej. Explica 'DRIP de BABYMONSTER', pronuncia '너의 마음에 닿기를' o dime cómo usar 'would rather'... (Enter para consultar)"],
        ['Ask about a phrase, lyric meaning, grammar particle, or K-Pop expression (or ask about any song in your repertoire):', 'Pregunta por una frase, significado de letra, partícula gramatical o expresión K-Pop (o cualquier canción de tu repertorio):'],
        ['Auto (Gemini if configured, else Instant Local)', 'Automático (Gemini IA o Local)'],
        ['Google Gemini API', 'Google Gemini IA'],
        ['Instant Local Engine (Hangul + EN, 0 RAM)', 'Modo Instantáneo Local (Sin conexión)'],
        ['Analyze phrase, meaning, and pronunciation', 'Analizar frase, significado y pronunciación'],
        ['✨ Explain & Romanize', '✨ Explicar y Pronunciar'],
        ['View learned vocabulary and grammar rules', 'Consultar palabras y reglas que has aprendido'],
        ['🧠 Learned Vocabulary', '🧠 Ver Vocabulario Aprendido'],
        ['🧠 Memory Bank', '🧠 Vocabulario Aprendido'],
        ['Copy this example into the study form to save in Word', 'Pasar este ejemplo al formulario para guardarlo en Word'],
        ['↘ Fill Study Form', '↘ Pasar al Formulario'],
        ['Automatically save explanations in your Word notebook when your PC is online', 'Guarda automáticamente las explicaciones en tu cuaderno Word cuando tu computadora esté encendida'],
        ['☁️ Auto-save AI responses to PC Word (stays E2EE encrypted in EC2 RAM if offline)', '☁️ Guardar explicaciones automáticamente en tu documento Word'],
        ['Sent in this session', 'Enviado en esta sesión'],
        ['No entries queued in this session yet.', 'Aún no hay entradas enviadas en esta sesión.'],
        ['Playback Platform:', 'Plataforma de reproducción:'],
        ['Preferred YouTube platform', 'Plataforma preferida de YouTube'],
        ['Detecting device...', 'Detectando dispositivo...'],
        ['🛡️ Playlist-Safe (Read-Only Single Links)', '🛡️ Seguro para Playlists (Solo enlaces individuales)'],
        ['Auto (PC / Mobile)', 'Auto (PC / Celular)'],
        ['📺 YouTube (PC)', '📺 YouTube (PC)'],
        ['🎵 YT Music (Mobile)', '🎵 YT Music (Celular)'],
        ['Song Finder (Auto: Standard YouTube / YT Music)', 'Buscador de Canciones (Auto: YouTube / YT Music)'],
        ['Search cleanly in a new tab without altering your account playlists, then paste the track link below to auto-fill title and artist.', 'Busca limpiamente en una pestaña nueva sin modificar tus playlists, luego pega abajo el enlace para autocompletar título y artista.'],
        ['e.g. BABYMONSTER DRIP, BLACKPINK Tally, ROSÉ & Bruno Mars APT.', 'ej. BABYMONSTER DRIP, BLACKPINK Tally, ROSÉ & Bruno Mars APT.'],
        ['Open YouTube Home', 'Abrir Inicio de YouTube'],
        ['My YT Music Library', 'Mi Biblioteca YT Music'],
        ['Find Song', 'Buscar Canción'],
        ['Find on YouTube', 'Buscar en YouTube'],
        ['Find on YT Music', 'Buscar en YT Music'],
        ['➕ Register New Song', '➕ Registrar Nueva Canción'],
        ['Register or Link Song', 'Registrar o Vincular Canción'],
        ['Cancel Edit', 'Cancelar Edición'],
        ['YouTube Music / YouTube URL or 11-char ID (optional)', 'URL de YouTube / YouTube Music o ID de 11 caracteres (opcional)'],
        ['Auto-fill', 'Autocompletar'],
        ['Song Title *', 'Título de la Canción *'],
        ['Track #', 'Pista #'],
        ['Language', 'Idioma'],
        ['Main Artist / Group *', 'Artista Principal / Grupo *'],
        ['Artist Format', 'Formato del Artista'],
        ['Group', 'Grupo'],
        ['Solo Artist', 'Solista'],
        ['Duo', 'Dúo'],
        ['Collab Unit', 'Unidad / Subunidad'],
        ['Collaborators / Featured Artists (optional)', 'Colaboradores / Artistas Invitados (opcional)'],
        ['Songs appear under every collaborating artist too.', 'Las canciones también aparecen bajo cada artista colaborador.'],
        ['Album / Mini Album Title (optional)', 'Título del Álbum / Mini Álbum (opcional)'],
        ['+ New Album', '+ Nuevo Álbum'],
        ['Release Type', 'Tipo de Lanzamiento'],
        ['Album', 'Álbum'],
        ['Mini Album', 'Mini Álbum'],
        ['Full Album', 'Álbum Completo'],
        ['Single', 'Sencillo'],
        ['Collab Single', 'Sencillo Colaborativo'],
        ['OST / Soundtrack', 'OST / Banda Sonora'],
        ['Year', 'Año'],
        ['Study Progress', 'Progreso de Estudio'],
        ['To Study', 'Por Estudiar'],
        ['Mastered', 'Dominada'],
        ['Short Study Focus (max 255 chars, no lyrics)', 'Enfoque corto de estudio (máx. 255 caracteres, sin letra)'],
        ['Save Song Metadata', 'Guardar Metadatos de Canción'],
        ['Artists, Collaborations & Albums', 'Artistas, Colaboraciones y Álbumes'],
        ['Interactive Artist, Album and Song Selector', 'Selector interactivo de Artistas, Álbumes y Canciones'],
        ['💿 + New Album / Mini Album', '💿 + Nuevo Álbum / Mini Álbum'],
        ['Refresh', 'Actualizar'],
        ['Search by artist, album, song, or year', 'Buscar por artista, álbum, canción o año'],
        ['Search artist, album, song, or year (e.g. 2024)...', 'Buscar artista, álbum, canción o año (ej. 2024)...'],
        ['Sort catalog', 'Ordenar catálogo'],
        ['Sort albums and songs alphabetically or by release date', 'Ordenar álbumes y canciones alfabéticamente o por fecha exacta de lanzamiento'],
        ['Sort: A → Z (Alphabetical)', 'Ordenar: A → Z (Alfabético)'],
        ['Release: Newest First', 'Lanzamiento: Más reciente primero'],
        ['Release: Oldest First', 'Lanzamiento: Más antiguo primero'],
        ['Filter by artist or group', 'Filtrar por artista o grupo'],
        ['Filter between albums, mini albums, or singles', 'Filtrar entre álbumes, mini álbumes o sencillos'],
        ['Filter songs by language', 'Filtrar canciones por idioma'],
        ['Filter by study progress', 'Filtrar por progreso de estudio'],
        ['Filter song, album, or artist...', 'Filtrar canción, álbum o artista...'],
        ['All Artists', 'Todos los Artistas'],
        ['All Releases', 'Todos los Álbumes'],
        ['All Languages', 'Todos los Idiomas'],
        ['All Statuses', 'Todos los Estados'],
        ['Filter by artist', 'Filtrar por artista'],
        ['Filter by release type', 'Filtrar por tipo de lanzamiento'],
        ['Filter by language', 'Filtrar por idioma'],
        ['Filter by status', 'Filtrar por estado'],
        ['🎤 Artists', '🎤 Artistas'],
        ['Artists', 'Artistas'],
        ['💿 Albums / Releases', '💿 Álbumes / Lanzamientos'],
        ['Albums', 'Álbumes'],
        ['🎵 Songs (Click to Study / Ask AI)', '🎵 Canciones (Clic para Estudiar / IA)'],
        ['Songs', 'Canciones'],
        ['Loading music catalog...', 'Cargando catálogo musical...'],
        ['Song Study & Word Notes', 'Estudio de Canción y Notas en Word'],
        ['Choose a song from your catalog to view lyrics, listen, and save meanings or pronunciation in your notebook.', 'Elige una canción de tu catálogo para ver su letra, escucharla y guardar significados o pronunciación en tu cuaderno.'],
        ['Song Study Notes -> Encrypted Word (PC)', 'Notas de Canción -> Word Cifrado (PC)'],
        ['Select a song from the catalog (or fill song details above) to record meanings, expressions, and pronunciation privately in Word.', 'Selecciona una canción del catálogo (o llena sus datos arriba) para registrar significados, expresiones y pronunciación en tu Word privado.'],
        ['Open read-only Word viewer filtered to Songs', 'Abrir el visor de solo lectura del cuaderno Word filtrado en Canciones'],
        ['📖 View Notebook', '📖 Ver Cuaderno'],
        ['Edit song title, album, or official link', 'Editar título, álbum o enlace oficial de la canción'],
        ['✏️ Edit Song', '✏️ Editar Canción'],
        ['✏️ Edit Song / Link', '✏️ Editar Canción / Link'],
        ['Open this song in YouTube Music or YouTube', 'Abrir esta canción en YouTube Music o YouTube'],
        ['Open in YT Music', 'Abrir en YT Music'],
        ['Open on YouTube (PC)', 'Abrir en YouTube'],
        ['Open in YT Music (Mobile)', 'Abrir en YouTube Music'],
        ['Open on YouTube', 'Abrir en YouTube'],
        ['Play on PC', 'Reproducir en PC'],
        ['Show or hide embedded YouTube player', 'Mostrar u ocultar el reproductor de YouTube integrado'],
        ['Mini Player', 'Reproductor'],
        ['Hide Mini Player', 'Ocultar Reproductor'],
        ['📄 Song Lyrics (Study Mode)', '📄 Letra de la Canción (Modo Estudio)'],
        ['Word Notebook', 'Cuaderno Word'],
        ['Indicates if your computer is online for fallback extraction or Word sync', 'Indica si tu computadora está encendida para extraer letras o guardar en Word'],
        ['⚪ Checking PC...', '⚪ Verificando computadora...'],
        ['🟢 PC online · Word sync', '🟢 Computadora en línea · Sincronización activa'],
        ['Switch between All, Original, Korean, English, Japanese, Hybrid JP-EN, or Spanish', 'Alterna entre Todos, Original, Coreano, Inglés, Japonés, Híbrido JP-EN o Español'],
        ['🌐 All Sections', '🌐 Todos los Apartados'],
        ['🌐 All', '🌐 Todos'],
        ['🎵 Original (Native Mix)', '🎵 Original (Mezcla Nativa)'],
        ['🇰🇷 Korean (Korean Only)', '🇰🇷 Coreano (Solo Coreano)'],
        ['🇰🇷 Korean (Korean + Romanization)', '🇰🇷 Coreano (Solo Coreano + Romanización)'],
        ['🇺🇸 English (English)', '🇺🇸 Inglés (English)'],
        ['🇯🇵 Japanese (日本語 + Romaji)', '🇯🇵 Japonés (日本語 + Romaji)'],
        ['🎌 Japanese + English (JP-EN)', '🎌 Japonés + Inglés (JP-EN)'],
        ['🇪🇸 Spanish', '🇪🇸 Español'],
        ['🇪🇸 Spanish (Translation)', '🇪🇸 Español (Traducción)'],
        ['Extract lyrics from your Word notebook or cloud / computer automatically', 'Extraer la letra desde tu cuaderno Word o automáticamente desde tu computadora'],
        ['📄 Extract lyrics', '📄 Extraer letra'],
        ['Verify the lyrics stored in Word against the real source and replace them if mismatched', 'Verifica la letra guardada en Word contra la fuente real y la reemplaza si no coincide'],
        ['🔄 Verify & update lyrics', '🔄 Verificar y actualizar letra'],
        ['Verifying lyrics...', 'Verificando letra...'],
        ['The saved lyrics already match and are verified.', 'La letra guardada ya coincide y está verificada.'],
        ['Verified lyrics replaced cleanly in Word.', 'Letra verificada y reemplazada correctamente en Word.'],
        ['Send only lines from the selected language to the stanza analyzer', 'Enviar únicamente los versos del idioma seleccionado al analizador por estrofas'],
        ['✨ Analyze Stanzas', '✨ Analizar Estrofas'],
        ['Translate the full song to Spanish and save it in your notebook', 'Traducir toda la canción al español y guardarla en tu cuaderno'],
        ['🇪🇸 Translate to Spanish', '🇪🇸 Traducir a Español'],
        ['Translating lyrics to Spanish...', 'Traduciendo letra a español...'],
        ["Click 'Extract lyrics' to load the full lyrics...", "Presiona 'Extraer letra' para cargar la letra completa..."],
        ['Select any text anywhere in the app to translate it instantly, or open the floating translator with Alt+T.', 'Selecciona cualquier texto en la aplicación para traducirlo al instante, o abre el traductor flotante con Alt+T.'],
        ['Stanza Breakdown, Meanings & Notes (Saved privately in Word)', 'Desglose por Estrofas, Significados y Notas (Guardado privado en Word)'],
        ['Remove timestamps if you pasted lyrics manually', 'Limpiar marcas de tiempo si pegaste una letra manualmente'],
        ['🧹 Clean Text', '🧹 Limpiar Texto'],
        ['Split song into sections (Intro, Pre-Chorus, Chorus, Rap) and explain vocabulary and pronunciation', 'Dividir la canción en estrofas (Intro, Pre-Coro, Coro, Rap) y explicar vocabulario y pronunciación'],
        ['✨ Break Down by Stanzas', '✨ Desglosar por Estrofas'],
        ["Lyrics will appear here when you click 'Extract lyrics' or 'Break Down by Stanzas' to generate your line-by-line guide...", "La letra aparecerá aquí al presionar 'Extraer letra' o 'Desglosar por Estrofas' para generar tu guía frase por frase..."],
        ['Save analysis directly to your Word notebook organized by album and track', 'Guarda el análisis directamente en tu cuaderno de Word organizado por álbum y pista'],
        ['☁️ Auto-save analysis to your Word notebook by Album/Track', '☁️ Guardar análisis automáticamente en tu cuaderno Word por Álbum/Pista'],
        ['↘ Append Romanization & Vocabulary into Study Fields Below', '↘ Agregar Romanización y Vocabulario a los Campos de Abajo'],
        ['Vocabulary & Expressions (optional)', 'Vocabulario y Expresiones (opcional)'],
        ['Pronunciation & Connected Speech (optional)', 'Pronunciación y Enlaces Sonoros (opcional)'],
        ['Additional Personal Notes (optional)', 'Notas Personales Adicionales (opcional)'],
        ['Save your notes, pronunciation, and vocabulary in your Word notebook', 'Guardar tus notas, pronunciación y vocabulario en tu cuaderno Word'],
        ['💾 Save Study to Word Notebook', '💾 Guardar Estudio en Cuaderno Word'],
        ['🇰🇷🇺🇸 English-Korean (Mixed K-Pop)', '🇰🇷🇺🇸 Inglés-Coreano (Mixto K-Pop)'],
        ['Standalone Singles & Tracks', 'Sencillos y Pistas Sueltas'],

        // --- Weekly Agenda ---
        ['Loading activities...', 'Cargando actividades...'],
        ['Loading agenda...', 'Cargando agenda...'],
        ['🎓 ITS Schedule & Commute', '🎓 Horario ITS y Traslados'],
        ['+ New Activity', '+ Nueva Actividad'],
        ['Previous week', 'Semana anterior'],
        ['Next week', 'Semana siguiente'],
        ['Category filter', 'Filtro de categoría'],
        ['Type filter', 'Filtro de tipo'],
        ['Mon - Fri Only', 'Solo Lun - Vie'],
        ['Show Mon - Sun', 'Mostrar Lun - Dom'],
        ['Day View', 'Vista por Día'],
        ['Grid View', 'Vista Cuadrícula'],
        ['All', 'Todo'],
        ['🎓 University', '🎓 Universidad'],
        ['🎓 Uni', '🎓 Univ'],
        ['👤 Personal', '👤 Personal'],
        ['Events & Tasks', 'Eventos y Tareas'],
        ['📌 Events', '📌 Eventos'],
        ['☑ Tasks', '☑ Tareas'],
        ['☑ Tasks (Jira)', '☑ Tareas (Jira)'],
        ['Block / Day', 'Bloque / Día'],
        ['+ Add', '+ Agregar'],
        ['New Activity', 'Nueva Actividad'],
        ['Edit Activity', 'Editar Actividad'],
        ['Edit activity', 'Editar actividad'],
        ['Activity type:', 'Tipo de actividad:'],
        ['📌 Event (Class / Appointment / Meeting)', '📌 Evento (Clase / Cita / Reunión)'],
        ['☑ Task (To Do / In Progress / Done)', '☑ Tarea (Por hacer / En progreso / Completado)'],
        ['Category:', 'Categoría:'],
        ['Time:', 'Hora:'],
        ['Time block (part of day):', 'Bloque del día:'],
        ['⚡ Auto-selected from Time', '⚡ Seleccionado automáticamente por hora'],
        ['☕ Morning', '☕ Mañana'],
        ['🎓 School / University', '🎓 Escuela / Universidad'],
        ['☀️ Afternoon', '☀️ Tarde'],
        ['🌙 Night', '🌙 Noche'],
        ['At School / Classes', 'En Escuela / Clases'],
        ['Progress status:', 'Estado de avance:'],
        ['To Do', 'Por hacer'],
        ['In Progress', 'En progreso'],
        ['Completed', 'Completado'],
        ['Done', 'Hecho'],
        ['Skipped', 'Omitida (Skip)'],
        ['⏭️ Skipped (Skip)', '⏭️ Omitida (Skip)'],
        ['Calendar', 'Calendario'],
        ['📅 Calendar', '📅 Calendario'],
        ['Open monthly calendar to browse weeks', 'Abrir calendario mensual para navegar semanas'],
        ['Monthly agenda calendar', 'Calendario mensual de agenda'],
        ['Previous month', 'Mes anterior'],
        ['Next month', 'Mes siguiente'],
        ['Click a day to jump to that week', 'Clic en un día para ir a esa semana'],
        ['University', 'Universidad'],
        ['Completed / Skipped', 'Completada / Omitida'],
        ['Su', 'Do'],
        ['Mo', 'Lu'],
        ['Tu', 'Ma'],
        ['We', 'Mi'],
        ['Th', 'Ju'],
        ['Fr', 'Vi'],
        ['Sa', 'Sá'],
        ['⏳ Move / Postpone:', '⏳ Mover / Posponer:'],
        ['+1 day (Tomorrow)', '+1 día (Mañana)'],
        ['+2 days', '+2 días'],
        ['+3 days', '+3 días'],
        ['+7 days', '+7 días'],
        ['+7 days (Next wk)', '+7 días (Próx. sem)'],
        ['+1 hour', '+1 hora'],
        ['+2 hours', '+2 horas'],
        ['minutes', 'minutos'],
        ['hours', 'horas'],
        ['Time unit to postpone', 'Unidad de tiempo para posponer'],
        ['Enter valid minutes (1-720).', 'Ingresa minutos válidos (1-720).'],
        ['Enter valid hours (1-72).', 'Ingresa horas válidas (1-72).'],
        ['📅 View Calendar', '📅 Ver Calendario'],
        ['Selected date', 'Fecha elegida'],
        ['Repeat days', 'Días de repetición'],
        ['Classification / Scope:', 'Clasificación / Alcance:'],
        ['📌 Standard Activity / Task', '📌 Actividad / Tarea Estándar'],
        ['📚 Complex Project / Long Task (University)', '📚 Proyecto / Tarea Larga Compleja (Universidad)'],
        ['🗣️ Language Lesson (Personal · 15 min)', '🗣️ Lección de Idiomas (Personal · 15 min)'],
        ['Phone reminder buffer:', 'Margen de recordatorio en celular:'],
        ['At exact time (0 min)', 'A la hora exacta (0 min)'],
        ['15 minutes before (Ideal Languages)', '15 minutos antes (Ideal Idiomas)'],
        ['6 hours before (Long Task)', '6 horas antes (Tarea Larga)'],
        ['1 day before (24h · Project / Long Task)', '1 día antes (24h · Proyecto / Tarea Larga)'],
        ['3 days before (72h · Complex Project)', '3 días antes (72h · Proyecto Complejo)'],
        ['7 days before (1 week · Major Delivery)', '7 días antes (1 semana · Entrega Grande)'],
        ['No reminder', 'Sin recordatorio'],
        ['🔁 Repeat frequency:', '🔁 Frecuencia de repetición:'],
        ['Do not repeat (Once only)', 'No repetir (Solo una vez)'],
        ['Repeat for X days (every day)', 'Repetir por X días (todos los días)'],
        ['Repeat for X days (Mon–Fri)', 'Repetir por X días (Lun–Vie)'],
        ['Repeat for (days):', 'Repetir durante (días):'],
        ['How many days this activity will repeat (2 to 90)', 'Durante cuántos días se repetirá esta actividad (2 a 90)'],
        ['Every day (Daily)', 'Todos los días (Diario)'],
        ['Every X days', 'Cada X días'],
        ['Specific days of week', 'Días específicos de la semana'],
        ['Weekly (same day every week)', 'Semanal (mismo día cada semana)'],
        ['Delete recurring activity', 'Eliminar actividad repetitiva'],
        ["🛡️ Previous days' occurrences are never deleted.", '🛡️ Las actividades de días anteriores nunca se eliminan.'],
        ["Previous days' occurrences are never deleted.", 'Las actividades de días anteriores nunca se eliminan.'],
        ['Only this activity', 'Solo esta actividad'],
        ['Past recurring occurrences cannot be deleted.', 'Las actividades repetitivas de días anteriores no se pueden eliminar.'],
        ['Invalid delete scope (allowed: single, following).', 'Alcance de eliminación inválido (permitidos: single, following).'],
        ['repeatDays must be between 2 and 90.', 'La cantidad de días de repetición debe estar entre 2 y 90.'],
        ['Recurring activities deleted successfully.', 'Actividades repetitivas eliminadas correctamente.'],
        ['Edit recurring activity', 'Editar actividad repetitiva'],
        ["🛡️ Previous days' occurrences are never modified.", '🛡️ Las actividades de días anteriores nunca se modifican.'],
        ["Previous days' occurrences are never modified.", 'Las actividades de días anteriores nunca se modifican.'],
        ['Past recurring occurrences cannot be edited.', 'Las actividades repetitivas de días anteriores no se pueden editar.'],
        ['Invalid edit scope (allowed: single, following).', 'Alcance de edición inválido (permitidos: single, following).'],
        ['Recurring activities updated successfully.', 'Actividades repetitivas actualizadas correctamente.'],
        ['Recurring activity series', 'Serie de actividad repetitiva'],
        ['Repeat every how many days:', 'Cada cuántos días repetir:'],
        ['Every', 'Cada'],
        ['days', 'días'],
        ['Days of the week:', 'Días de la semana:'],
        ['Range:', 'Alcance:'],
        ['Repeat N more times', 'Repetir N veces más'],
        ['Until date (Calendar)', 'Hasta la fecha (Calendario)'],
        ['Additional repetitions:', 'Repeticiones adicionales:'],
        ['Until day:', 'Hasta el día:'],
        ['📅 View dates on calendar', '📅 Ver fechas en el calendario'],
        ['⏳ Postpone activity', '⏳ Posponer actividad'],
        ['Postpone activity', 'Posponer actividad'],
        ['Close postpone menu', 'Cerrar menú posponer'],
        ['Pick target date', 'Elegir fecha destino'],
        ['Postpone', 'Posponer'],
        ['Apply', 'Aplicar'],
        ['Move', 'Mover'],
        ['Phone reminder timing:', 'Aviso previo al celular:'],
        ['Use Settings default', 'Usar predeterminado de Ajustes'],
        ['At scheduled time (0 min before)', 'A la hora programada (0 min antes)'],
        ['5 minutes before', '5 minutos antes'],
        ['15 minutes before', '15 minutos antes'],
        ['30 minutes before', '30 minutos antes'],
        ['1 hour before', '1 hora antes'],
        ['No reminder for this item', 'Sin recordatorio para esta actividad'],
        ['Title / Label *', 'Título / Actividad *'],
        ['University Class', 'Clase de Universidad'],
        ['Complete Assignment', 'Entregar Tarea'],
        ['Study for Exam', 'Estudiar para Examen'],
        ['Work Shift', 'Turno de Trabajo'],
        ['Description / Classroom / Details (optional):', 'Descripción / Salón / Detalles (opcional):'],
        ['Cancel', 'Cancelar'],
        ['Save Activity', 'Guardar Actividad'],
        ['Class filter', 'Filtro de clase'],
        ['Filter by current class', 'Filtrar por clase actual'],
        ['🎓 All Classes', '🎓 Todas las clases'],
        ['📌 General University (no class)', '📌 Universidad general (sin clase)'],
        ['Linked university class (active semester):', 'Clase universitaria vinculada (semestre activo):'],
        ['🎓 Manage classes', '🎓 Gestionar clases'],
        ['General University (no specific class)', 'Universidad general (sin clase específica)'],
        ['Links university tasks to a current class so the card badge shows the class name.', 'Vincula tareas universitarias a una clase actual para que la etiqueta muestre el nombre de la clase.'],
        ['Delete activity', 'Eliminar actividad'],
        ['Selected class was not found in your semester schedule.', 'La clase seleccionada no se encontró en tu horario semestral.'],

        // --- ITS Schedule, Residencias, Work & Commute ---
        ['Tec de Saltillo (ITS) · Residencias · Work & Maps Commute', 'Tec de Saltillo (ITS) · Residencias · Trabajo y Tráfico Maps'],
        ['Manage your semester class schedule by classroom (R02, R11, N21, etc.), vacation breaks, Residencias Profesionales, full/part-time work shifts, and smart traffic notifications.', 'Administra tu horario semestral por salón (R02, R11, N21, etc.), periodos vacacionales, Residencias Profesionales, turnos de trabajo y notificaciones inteligentes de tráfico.'],
        ['📍 Update My GPS', '📍 Actualizar mi GPS'],
        ['Academic and Work Planner Tabs', 'Pestañas de Horario Académico y Trabajo'],
        ['🎓 ITS Semester & Croquis', '🎓 Semestre ITS y Croquis'],
        ['🏖️ Vacations & Breaks', '🏖️ Vacaciones y Descansos'],
        ['💼 Work (Full / Part-Time)', '💼 Trabajo (Tiempo Completo / Medio)'],
        ['📍 Maps, GPS & Traffic Alerts', '📍 Maps, GPS y Alertas de Tráfico'],
        ['Active Semester Control (Instituto Tecnológico de Saltillo)', 'Control de Semestre Activo (Instituto Tecnológico de Saltillo)'],
        ['Track courses per semester. Class alerts pause automatically outside semester dates or during registered vacations.', 'Controla tus materias por semestre. Las alertas de clase se pausan automáticamente fuera del semestre o en vacaciones registradas.'],
        ['+ Add Semester', '+ Agregar Semestre'],
        ['🗑️ Delete Semester', '🗑️ Eliminar Semestre'],
        ['Delete the selected semester', 'Eliminar el semestre seleccionado'],
        ['At least one semester must remain', 'Debe permanecer al menos un semestre'],
        ['Selected Semester:', 'Semestre seleccionado:'],
        ['Semester Name:', 'Nombre del semestre:'],
        ['Term Code:', 'Clave del periodo:'],
        ['Semester Start:', 'Inicio de semestre:'],
        ['Semester End:', 'Fin de semestre:'],
        ['Add / Edit ITS Class', 'Agregar / Editar Clase ITS'],
        ['Subject Key (MindBox):', 'Clave de materia (MindBox):'],
        ['Group:', 'Grupo:'],
        ['Subject / Course Name *', 'Materia / Curso *'],
        ['Professor / Teacher:', 'Docente / Profesor:'],
        ['ITS Classroom *', 'Salón ITS *'],
        ['ITS Classroom (Salón) *', 'Salón ITS *'],
        ['Type a room (R02, R11, N21, A10, S15) to detect ITS Campus & Croquis building.', 'Escribe un salón (R02, R11, N21, A10, S15) para detectar el Campus y edificio en el Croquis ITS.'],
        ['ITS Campus (Croquis):', 'Campus ITS (Croquis):'],
        ['Boillot Campus (CTO-004 · Systems R1-R14 / Mechatronics S13-S20)', 'Campus Boillot (CTO-004 · Sistemas R1-R14 / Mecatrónica S13-S20)'],
        ['Miravalle Campus (CTO-003 · Classrooms N1-N42 / Electrical & CS Labs)', 'Campus Miravalle (CTO-003 · Aulas N1-N42 / Labs Eléctrica/Cómputo)'],
        ['Main Campus (CTO-002 · Classrooms A, B, C, CR, AM, TM)', 'Campus Principal (CTO-002 · Aulas A, B, C, CR, AM, TM)'],
        ['Main Campus (Blvd. V. Carranza #2400 · Classrooms A, B, C, CR, AM, TM)', 'Campus Principal (Blvd. V. Carranza #2400 · Aulas A, B, C, CR, AM, TM)'],
        ['Blvd / Glorieta Campus (Blvd. V. Carranza at Av. Universidad · Systems R/S)', 'Campus Blvd / Glorieta (Blvd. V. Carranza esq. Av. Universidad · Sistemas R/S)'],
        ['Miravalle Campus (Blvd. Vito Alessio Robles · Classrooms N / Labs)', 'Campus Miravalle (Blvd. Vito Alessio Robles · Aulas N / Labs)'],
        ['Main Campus Latitude (TecNM Saltillo):', 'Latitud Campus Principal (TecNM Saltillo):'],
        ['Main Campus Longitude (TecNM Saltillo):', 'Longitud Campus Principal (TecNM Saltillo):'],
        ['Start Time *', 'Hora de inicio *'],
        ['End Time *', 'Hora de fin *'],
        ['Class Days:', 'Días de clase:'],
        ['Mon', 'Lun'],
        ['Tue', 'Mar'],
        ['Wed', 'Mié'],
        ['Thu', 'Jue'],
        ['Fri', 'Vie'],
        ['Sat', 'Sáb'],
        ['Sun', 'Dom'],
        ['Save Class to Semester', 'Guardar Clase al Semestre'],
        ['Registered Classes & ITS Croquis Guide', 'Clases Registradas y Guía de Croquis ITS'],
        ['0 classes', '0 clases'],
        ['🗺️ Official Tec de Saltillo Croquis (CTO-001 to CTO-004)', '🗺️ Croquis Oficial Tec de Saltillo (CTO-001 a CTO-004)'],
        ['Add Vacation / Academic Break', 'Agregar Vacaciones / Periodo Sin Clases'],
        ['During these dates, automatic class notifications are paused and Agenda sync skips class generation.', 'Durante estas fechas, se pausan las alertas de clases y la sincronización con Agenda omite esas fechas.'],
        ['Period Name *', 'Nombre del periodo *'],
        ['Start Date *', 'Fecha de inicio *'],
        ['End Date *', 'Fecha de fin *'],
        ['Add Vacation Period', 'Agregar Periodo Vacacional'],
        ['Registered Vacation Periods', 'Periodos Vacacionales Registrados'],
        ['🏢 Residencias Profesionales (TecNM · 500 Hours Tracker & Commute)', '🏢 Residencias Profesionales (TecNM · Control de 500 Horas y Ruta)'],
        ['Configure your professional residency project, company location on Google Maps, schedule, and accumulated hours. Commute notifications calculate driving time with traffic automatically.', 'Configura tu proyecto de residencias profesionales, ubicación de la empresa en Google Maps, horario y horas acumuladas. Las alertas calculan automáticamente el trayecto en auto con tráfico.'],
        ['Enable Residencias Profesionales schedule & commute notifications', 'Activar horario y alertas de traslado para Residencias Profesionales'],
        ['Project Name:', 'Nombre del proyecto:'],
        ['Company / Institution:', 'Empresa / Institución:'],
        ['Internal / External Advisor:', 'Asesor Interno / Externo:'],
        ['Modality:', 'Modalidad:'],
        ['In-Person (Car commute + traffic alert)', 'Presencial (Trayecto en auto + tráfico)'],
        ['Hybrid (Car commute + traffic alert)', 'Híbrido (Trayecto en auto + tráfico)'],
        ['Remote (10 min before login alert)', 'Remoto (Aviso 10 min antes)'],
        ['Logged Hours:', 'Horas registradas:'],
        ['Target Hours Goal (TecNM):', 'Meta de horas (TecNM):'],
        ['Progress: 0 / 500 hrs (0%)', 'Progreso: 0 / 500 hrs (0%)'],
        ['Entry Time:', 'Hora de entrada:'],
        ['Exit Time:', 'Hora de salida:'],
        ['Attendance Days:', 'Días de asistencia:'],
        ['📍 Company Location (Google Maps / Coordinates for Driving Traffic Route)', '📍 Ubicación de la Empresa (Google Maps / Coordenadas para Tráfico)'],
        ['Address / Zone:', 'Dirección / Zona:'],
        ['Google Maps Link (paste URL or coordinates):', 'Enlace de Google Maps (pega URL o coordenadas):'],
        ['Latitude:', 'Latitud:'],
        ['Longitude:', 'Longitud:'],
        ['📍 Set Company Location from My Current GPS', '📍 Fijar Ubicación de Empresa desde mi GPS Actual'],
        ['💼 Work Schedule (Full-Time / Part-Time) & Car Commute Alerts', '💼 Horario Laboral (Tiempo Completo / Medio) y Alertas de Traslado'],
        ['Register your work shifts and workplace location. You will receive phone notifications before your shift based on driving time and traffic.', 'Registra tus turnos de trabajo y la ubicación laboral. Recibirás alertas al celular antes de tu turno según tiempo de manejo y tráfico.'],
        ['Enable Work Schedule & driving commute notifications', 'Activar horario laboral y alertas de manejo con tráfico'],
        ['Employment / Shift Type:', 'Tipo de turno / empleo:'],
        ['Part-Time', 'Medio Tiempo (Part-Time)'],
        ['Full-Time', 'Tiempo Completo (Full-Time)'],
        ['Shift-Based / Flexible', 'Por Turnos / Flexible'],
        ['Remote / Home Office (10 min before)', 'Remoto / Home Office (10 min antes)'],
        ['Company / Organization:', 'Empresa / Organización:'],
        ['Role / Position:', 'Puesto / Rol:'],
        ['Shift Start Time:', 'Hora de entrada:'],
        ['Shift End Time:', 'Hora de salida:'],
        ['Work Days:', 'Días laborales:'],
        ['📍 Workplace Location (Google Maps / Coordinates for Driving Traffic Route)', '📍 Ubicación del Trabajo (Google Maps / Coordenadas para Tráfico)'],
        ['Workplace Address:', 'Dirección del trabajo:'],
        ['📍 Set Workplace from My Current GPS', '📍 Fijar Ubicación Laboral desde mi GPS Actual'],
        ['📍 Saved Locations & Commute Notification Rules', '📍 Ubicaciones Guardadas y Reglas de Aviso de Traslado'],
        ['Enable smart class commute notifications on my phone', 'Activar alertas inteligentes de traslado a clases en mi celular'],
        ['Minimum alert when far / at Home (min):', 'Aviso mínimo cuando estás lejos / en Casa (min):'],
        ['Minimum 30 min; increases automatically if driving + traffic takes longer.', 'Mínimo 30 min; aumenta automáticamente si el trayecto + tráfico tarda más.'],
        ['Alert when inside / near ITS campus (min):', 'Aviso dentro / cerca del campus ITS (min):'],
        ['Default 10 min before class when already on campus.', 'Predeterminado: 10 min antes de clase si ya estás en el campus.'],
        ['Default 20 & 15 min before class when already on or near campus.', 'Predeterminado: 20 y 15 min antes de clase si ya estás en o cerca del campus.'],
        ['Campus proximity radius (km):', 'Radio de cercanía al campus (km):'],
        ['Home & Campus/Destination proximity radius (km):', 'Radio de cercanía para Casa y Campus/Destino (km):'],
        ['✓ OK (Got it)', '✓ OK (Enterado)'],
        ['Got it (OK). No further alerts will be sent for this class/shift today.', 'Entendido (OK). No se enviarán más avisos para esta clase/turno hoy.'],
        ['🏠 Home / Base Location (for 1st Class & Morning Commute)', '🏠 Casa / Ubicación Base (para 1ra Clase y Mañana)'],
        ['Home Label:', 'Etiqueta de Casa:'],
        ['Street Address / Neighborhood (auto-locates in Saltillo):', 'Calle, Número y Colonia (ubica automáticamente en Saltillo):'],
        ['Google Maps Link or Coordinates (optional — auto-fills Lat/Lng):', 'Enlace de Google Maps o Coordenadas (opcional — autocompleta Lat/Lng):'],
        ['Home Latitude:', 'Latitud de Casa:'],
        ['Home Longitude:', 'Longitud de Casa:'],
        ['💾 Save & 🔍 Find Home Location', '💾 Guardar y 🔍 Ubicar Casa'],
        ['📍 Set Home from Phone/GPS', '📍 Fijar Casa desde GPS/Celular'],
        ['🗺️ Verify Home in Maps', '🗺️ Verificar Casa en Maps'],
        ['🎓 University Main Location (Instituto Tecnológico de Saltillo)', '🎓 Ubicación Principal Universidad (Instituto Tecnológico de Saltillo)'],
        ['ITS Main Latitude (Croquis CTO-001):', 'Latitud Principal ITS (Croquis CTO-001):'],
        ['ITS Main Longitude (Croquis CTO-001):', 'Longitud Principal ITS (Croquis CTO-001):'],
        ['🚗 Live Route, Distance & Traffic Estimator', '🚗 Estimador de Ruta en Vivo, Distancia y Tráfico'],
        ['📍 Refresh GPS', '📍 Actualizar GPS'],
        ['📲 Ping Phone GPS (ntfy)', '📲 Pedir GPS al Celular (ntfy)'],
        ['🏠 Use Saved Home', '🏠 Usar Casa Guardada'],
        ['Origin: Detecting your saved Home or live GPS location...', 'Origen: Detectando tu Casa guardada o ubicación GPS en vivo...'],
        ['🤖 Automatic Phone GPS over Plain HTTP (no HTTPS / domain needed)', '🤖 GPS Automático del Celular sobre HTTP (sin dominio / HTTPS)'],
        ['🔑 Show Phone HTTP Webhook', '🔑 Ver Webhook HTTP del Celular'],
        ['🔄 Rotate Token', '🔄 Rotar Token'],
        ['Android HTTP GET / POST Webhook URL (keep secret):', 'URL Webhook HTTP GET / POST Android (mantener secreta):'],
        ['📋 Copy URL', '📋 Copiar URL'],
        ['💾 Save All ITS Schedule, Residencias, Work & Locations', '💾 Guardar Todo: Horario ITS, Residencias, Trabajo y Ubicaciones'],

        // --- Weekly Summary & Psychiatrist ---
        ['Weekly Summary sections', 'Secciones del Resumen Semanal'],
        ['Mood States', 'Estados de Ánimo'],
        ['Crises', 'Crisis'],
        ['Late Nights & Sleep', 'Desvelos y Sueño'],
        ['Weekly Mood & Sleep Summary', 'Resumen Semanal de Ánimo y Sueño'],
        ['Review emotional patterns across all five daily time blocks alongside restorative sleep metrics.', 'Revisa patrones emocionales en los cinco bloques diarios junto con métricas de descanso, desvelos y crisis.'],
        ['Select a week:', 'Selecciona una semana:'],
        ['Sunday', 'Domingo'],
        ['Monday', 'Lunes'],
        ['Tuesday', 'Martes'],
        ['Wednesday', 'Miércoles'],
        ['Thursday', 'Jueves'],
        ['Friday', 'Viernes'],
        ['Saturday', 'Sábado'],
        ['Late Night', 'Madrugada'],
        ['Morning', 'Mañana'],
        ['Noon', 'Mediodía'],
        ['Afternoon', 'Tarde'],
        ['Night', 'Noche'],
        ['MY MOOD STATES', 'MIS ESTADOS DE ÁNIMO'],
        ['🌙 Sleep & Desvelo Summary', '🌙 Resumen de Sueño y Desvelos'],
        ['🦉 Bedtimes, Desvelos & Late-Night Details (Visible to Patient & Psychiatrist Read-Only)', '🦉 Horarios de Sueño y Desvelos (Visible para Paciente y Psiquiatra Solo Lectura)'],
        ['Loading sleep & desvelo details for this week...', 'Cargando detalles de sueño y desvelos de esta semana...'],
        ['⚠️ Crisis & Episode Log (Visible to Patient & Psychiatrist Read-Only)', '⚠️ Bitácora de Crisis y Episodios (Visible para Paciente y Psiquiatra Solo Lectura)'],
        ['Loading crisis records for this week...', 'Cargando registros de crisis de esta semana...'],
        ["Doctor's name:", 'Nombre del médico / especialista:'],
        ["Doctor's email address:", 'Correo del médico / especialista:'],
        ['Assigned password (8–128 chars, letters & numbers):', 'Contraseña asignada (8–128 caracteres, letras y números):'],
        ['Save Psychiatrist Account', 'Guardar Cuenta de Psiquiatra'],
        ['Psychiatrist accounts', 'Cuentas de Psiquiatra'],
        ['Loading...', 'Cargando...'],

        // --- Settings & Security ---
        ['Manage mobile notification bar alerts, automated reminders, workspace defaults, YouTube playback mode, appearance, and your local E2EE key.', 'Configura alertas a la barra de notificaciones de tu celular, recordatorios, estudio de idiomas, modo YouTube, idioma y tu llave E2EE local (modo oscuro permanente).'],
        ['Manage mobile notification bar alerts, automated reminders, workspace defaults, YouTube playback mode, language (Always Dark), and your local E2EE key.', 'Configura alertas en la barra de tu celular, recordatorios automáticos, modo YouTube, idioma (Modo Oscuro Permanente) y tu llave E2EE local.'],
        ['📱 Phone Notification Bar (ntfy)', '📱 Barra de Notificaciones del Celular (ntfy)'],
        ['Receive reminders directly in your phone\'s Android / iOS notification shade even when the browser is closed (desktop alerts stay off by default).', 'Recibe recordatorios directo en las notificaciones de tu celular Android / iOS incluso con el navegador cerrado.'],
        ['Quick Setup (OPPO A79 / Android / iOS):', 'Configuración Rápida (OPPO A79 / Android / iOS):'],
        ['Enable notifications on my phone\'s notification bar', 'Activar notificaciones en la barra de notificaciones del celular'],
        ['Private phone topic (min. 8 characters):', 'Tema (topic) privado del celular (mín. 8 caracteres):'],
        ['Generate', 'Generar'],
        ['Copy', 'Copiar'],
        ['Push server (HTTPS):', 'Servidor Push (HTTPS):'],
        ['Phone alert priority:', 'Prioridad de alerta en celular:'],
        ['5 — Urgent', '5 — Urgente'],
        ['4 — High (Pop-up + sound)', '4 — Alta (Pop-up + sonido)'],
        ['3 — Normal', '3 — Normal'],
        ['2 — Low (Silent tray)', '2 — Baja (Silenciosa)'],
        ['Public server URL (for Open / Snooze phone buttons):', 'URL pública del servidor (para botones Abrir / Posponer en celular):'],
        ['Also show desktop browser notifications', 'Mostrar también notificaciones en el navegador de PC'],
        ["(Optional — off by default since PC alerts aren't needed)", '(Opcional — desactivado por defecto si usas alertas en celular)'],
        ['🔔 Send Test to Phone', '🔔 Enviar Prueba al Celular'],
        ['⏰ Agenda Pre-Reminder, Post-Reminder & Repeat Interval', '⏰ Pre-recordatorio, Pos-recordatorio e Intervalo de Agenda'],
        ['Choose whether ntfy sends Agenda alerts, how often they repeat, and how long before and after each event/task they keep notifying until you tap OK or mark it Done.', 'Elige si ntfy envía recordatorios de Agenda, cada cuántos minutos se repiten y durante cuánto tiempo antes y después de cada evento/tarea siguen avisando hasta presionar OK o marcarla como completada.'],
        ['Enable automatic Agenda reminders on ntfy', 'Activar recordatorios automáticos de Agenda en ntfy'],
        ['Repeat interval between reminders (min):', 'Intervalo entre cada recordatorio (min):'],
        ['Quick interval presets', 'Opciones rápidas de intervalo'],
        ['Repeat interval between reminders in minutes', 'Intervalo entre cada recordatorio en minutos'],
        ['5 min', '5 min'],
        ['10 min', '10 min'],
        ['15 min', '15 min'],
        ['30 min', '30 min'],
        ['Single alert', 'Aviso único'],
        ['Enable pre-reminder (before event/task)', 'Activar pre-recordatorio (antes del evento/tarea)'],
        ['Duration before (min):', 'Duración antes (min):'],
        ['Pre-reminder duration in minutes', 'Duración del pre-recordatorio en minutos'],
        ['Enable post-reminder (after event/task)', 'Activar pos-recordatorio (después del evento/tarea)'],
        ['Duration after (min):', 'Duración después (min):'],
        ['Post-reminder duration in minutes', 'Duración del pos-recordatorio en minutos'],
        ['15m', '15m'],
        ['30m', '30m'],
        ['60m', '60m'],
        ['Agenda repeat interval must be an integer between 0 and 60 minutes.', 'El intervalo entre recordatorios de Agenda debe ser un entero entre 0 y 60 minutos.'],
        ['Pre-reminder duration must be an integer between 1 and 240 minutes.', 'La duración del pre-recordatorio debe ser un entero entre 1 y 240 minutos.'],
        ['Post-reminder duration must be an integer between 1 and 240 minutes.', 'La duración del pos-recordatorio debe ser un entero entre 1 y 240 minutos.'],
        ['In-progress reminder interval must be an integer between 5 and 240 minutes.', 'El intervalo de seguimiento en progreso debe ser un entero entre 5 y 240 minutos.'],
        ['Got it (OK). Reminders stopped for this activity.', 'Entendido (OK). Recordatorios detenidos para esta actividad.'],
        ['Duration preset:', 'Duración rápida:'],
        ['Duration preset', 'Duración rápida'],
        ['No duration', 'Sin duración'],
        ['45 min', '45 min'],
        ['1 h (60 min)', '1 h (60 min)'],
        ['1.5 h (90 min)', '1.5 h (90 min)'],
        ['2 h (120 min)', '2 h (120 min)'],
        ['Custom (minutes)', 'Personalizado (minutos)'],
        ['Duration (optional):', 'Duración (opcional):'],
        ['Duration in minutes (optional)', 'Duración en minutos (opcional)'],
        ['Min (5–720)', 'Min (5–720)'],
        ['Duration must be empty or an integer between 5 and 720 minutes.', 'La duración debe estar vacía o ser un entero entre 5 y 720 minutos.'],
        ['🔔 Reminder Schedule & Rules', '🔔 Horarios y Reglas de Recordatorios'],
        ["Notifies automatically at Morning (09:00), Noon (13:00), Afternoon (17:00), and Night (22:00) only if you haven't logged that block yet.", 'Notifica automáticamente en Mañana (09:00), Mediodía (13:00), Tarde (17:00) y Noche (22:00) solo si aún no registras ese bloque.'],
        ['Also notify if an earlier Mood block today is still pending', 'Notificar también si un bloque anterior de Ánimo de hoy sigue pendiente'],
        ['Optional: include Late Night reminder (03:00 AM)', 'Opcional: incluir recordatorio de Madrugada (03:00 AM)'],
        ['Morning sleep reminder time', 'Hora recordatorio sueño matutino'],
        ['Word check reminder time', 'Hora revisión Word al final del día'],
        ['English study reminder time', 'Hora recordatorio estudio de idiomas'],
        ['English study days', 'Días de estudio de idiomas'],
        ['Events', 'Eventos'],
        ['Tasks', 'Tareas'],
        ['Pending / Overdue Tasks', 'Tareas Pendientes / Vencidas'],
        ['Remind', 'Avisar'],
        ['At start time', 'A la hora de inicio'],
        ['5 min before', '5 min antes'],
        ['10 min before', '10 min antes'],
        ['15 min before', '15 min antes'],
        ['30 min before', '30 min antes'],
        ['60 min before', '60 min antes'],
        ['English Study Reminder', 'Recordatorio de Estudio de Idiomas'],
        ['(Configurable — off by default)', '(Configurable — desactivado por defecto)'],
        ['🤖 Language AI & Multilingual Study (English · 한국어 · K-Pop)', '🤖 IA de Idiomas y Estudio Multilingüe (English · 한국어 · K-Pop)'],
        ['Default Study Language:', 'Idioma de estudio predeterminado:'],
        ['Gemini Model Preset:', 'Modelo Gemini preseleccionado:'],
        ['gemini-2.5-flash (Recommended · Fast & Optimal)', 'gemini-2.5-flash (Recomendado · Rápido y Óptimo)'],
        ['gemini-3-flash-preview (Latest Flash · Active on New Keys)', 'gemini-3-flash-preview (Último Flash · Activo en llaves nuevas)'],
        ['gemini-flash-latest (Always Latest Flash)', 'gemini-flash-latest (Siempre último Flash)'],
        ['gemini-2.5-flash-lite (Ultra Fast · High Free Quota)', 'gemini-2.5-flash-lite (Ultra rápido · Alta cuota gratuita)'],
        ['gemini-2.5-pro (Deep Grammar & Lyrics Poetry)', 'gemini-2.5-pro (Gramática profunda y poesía en letras)'],
        ['gemini-3.1-pro-preview (Gemini 3.1 Pro Preview)', 'gemini-3.1-pro-preview (Gemini 3.1 Pro Preview)'],
        ['🧪 Test AI Connection', '🧪 Probar Conexión IA'],
        ['Clear Key', 'Borrar Clave'],
        ['Checking Gemini key status...', 'Verificando estado de clave Gemini...'],
        ['🤖 AI Language Assistant (English · 한국어 · K-Pop)', '🤖 Asistente de Idiomas con IA (Inglés · 한국어 · K-Pop)'],
        ['Main Study Language:', 'Idioma de Estudio Principal:'],
        ['🎵 English + Korean (K-Pop Mix)', '🎵 Inglés + Coreano (Mixto K-Pop)'],
        ['🇺🇸 Priority 1: English (English → Spanish)', '🇺🇸 Prioridad 1: Inglés (Inglés → Español)'],
        ['🇰🇷 Priority 2: Korean (Korean → English)', '🇰🇷 Prioridad 2: Coreano (Coreano → Inglés)'],
        ['AI Work Mode:', 'Modo de Trabajo de la IA:'],
        ['⚡ Fast Mode (Instant questions & translations)', '⚡ Modo Rápido (Consultas y traducciones al instante)'],
        ['🧠 Detailed Reasoning Mode (Songs & lessons)', '🧠 Modo Razonamiento Detallado (Canciones y lecciones)'],
        ['Active Available Model (Detected on Your Key):', 'Modelo Activo Disponible (Detectado en tu Clave):'],
        ['Configure or test your key to list active models...', 'Configura o prueba tu clave para listar modelos activos...'],
        ['Only active models verified with your current key are shown.', 'Solo se muestran modelos activos verificados con tu clave actual.'],
        ['Custom Model ID:', 'ID de Modelo Personalizado:'],
        ['Google Gemini API Key (optional · stored encrypted):', 'Clave API de Google Gemini (opcional · guardada de forma cifrada):'],
        ['Define your primary practice language in the notebook', 'Define tu idioma principal de práctica en el cuaderno'],
        ['Choose fast responses for translations or detailed reasoning for song breakdowns and lessons', 'Elige respuestas rápidas para traducciones o razonamiento detallado para desglosar canciones y crear lecciones'],
        ['Shows only active models available on your current key', 'Muestra únicamente los modelos activos disponibles para tu clave actual'],
        ['e.g. gemini-2.5-flash', 'Ej. gemini-2.5-flash'],
        ['Leave blank to keep your current key or paste AIzaSy...', 'Deja vacío para conservar tu clave actual o pega AIzaSy...'],
        ['Verify Gemini connection and load your active models', 'Verificar conexión con Gemini y cargar tus modelos activos disponibles'],
        ['Remove the key saved in your account', 'Quitar la clave guardada en tu cuenta'],
        ['🎛️ Workspace Defaults & Security', '🎛️ Preferencias del Espacio y Seguridad'],
        ['Interface Language (English / Español):', 'Idioma de la Interfaz (English / Español):'],
        ['🌐 Switch to Español', '🌐 Cambiar a Inglés'],
        ['Language: English', 'Idioma: Español'],
        ['Crisis Type:', 'Tipo de episodio:'],
        ['Indicates whether your computer is online for local fallback or saving to Word', 'Indica si tu computadora está encendida como respaldo local o para guardar en Word'],
        ['🏢 Professional Internships', '🏢 Residencias Profesionales'],
        ['TecNM Saltillo campus where this course takes place', 'Campus de TecNM Saltillo donde se imparte la materia'],
        ['Open Google Maps centered on TecNM Saltillo', 'Abrir Google Maps centrado en TecNM Saltillo'],
        ['Click the calendar to pick a specific date or view its full week', 'Haz clic en el calendario para elegir un día exacto o consultar toda su semana'],
        ['Go back one full week', 'Retroceder una semana completa'],
        ['Return to today and the current week', 'Volver al día y semana actual'],
        ['Advance one full week', 'Avanzar una semana completa'],
        ['Toggle weekly range between Mon–Sun or Sun–Sat', 'Alternar el rango semanal entre Lunes a Domingo o Domingo a Sábado'],
        ['Days of the selected week', 'Días de la semana seleccionada'],
        ['Show all 7 days of the week again', 'Mostrar de nuevo los 7 días completos de la semana'],
        ['Choose between a calendar event or a trackable task', 'Elige entre evento de calendario o tarea con seguimiento'],
        ['Mark the current progress of this activity', 'Marca el progreso actual de esta actividad'],
        ['Choose Long Project/Task for extended reminders or Language Lesson for your Personal agenda', 'Elige Proyecto/Tarea Larga para recordatorios amplios o Lección de Idiomas para tu agenda Personal'],
        ['Choose how this activity repeats', 'Elige cómo se repetirá esta actividad'],
        ['Repeat every how many days (minimum 1 when active)', 'Cada cuántos días repetir (mínimo 1 cuando está activo)'],
        ['How many additional times to repeat after the start date', 'Cuántas veces adicionales se repetirá después de la fecha inicial'],
        ['Private Encryption Key (Journal & Language Notebook):', 'Llave Privada de Cifrado (Diario y Cuaderno de Idiomas):'],
        ['Change Private Key', 'Cambiar Llave Privada'],
        ['Remove from this Browser', 'Quitar de este Navegador'],
        ['Update your 32-character private key', 'Actualizar tu llave privada de 32 caracteres'],
        ['Remove saved key from this browser', 'Quitar la llave guardada en este navegador'],
        ['Application Version & Recent Changes:', 'Versión de la Aplicación y Cambios Recientes:'],
        ['View version history and improvements', 'Ver historial de mejoras y versiones'],
        ['Default Agenda Category:', 'Categoría predeterminada de Agenda:'],
        ['All (University + Personal)', 'Todo (Universidad + Personal)'],
        ['🎓 University Only', '🎓 Solo Universidad'],
        ['👤 Personal Only', '👤 Solo Personal'],
        ['Default Agenda View:', 'Vista predeterminada de Agenda:'],
        ['Auto (Grid PC / Day Mobile)', 'Auto (Cuadrícula PC / Día Celular)'],
        ['Weekly Grid View', 'Vista Cuadrícula Semanal'],
        ['Day Focus View', 'Vista Enfocada por Día'],
        ['Learn with Music YouTube Platform:', 'Plataforma YouTube para Aprender con Música:'],
        ['Auto (YouTube on PC · YT Music on Mobile)', 'Auto (YouTube en PC · YT Music en Celular)'],
        ['Always Standard YouTube (youtube.com)', 'Siempre YouTube Estándar (youtube.com)'],
        ['Always YouTube Music (music.youtube.com)', 'Siempre YouTube Music (music.youtube.com)'],
        ['Auto keeps normal YouTube on PC and read-only single-track YouTube Music on mobile without altering playlists.', 'Auto mantiene YouTube normal en PC y YouTube Music individual en celular sin alterar tus playlists.'],
        ['Timezone (IANA):', 'Zona horaria (IANA):'],
        ['Include Saturday & Sunday in Weekly Agenda by default', 'Incluir Sábado y Domingo en Agenda Semanal por defecto'],
        ['Local E2EE Secret Key (Journal & English Word):', 'Llave Secreta E2EE Local (Diario y Word de Idiomas):'],
        ['Checking...', 'Verificando...'],
        ['Update 32-char Key', 'Actualizar Llave de 32 caracteres'],
        ['Clear from Browser', 'Borrar del Navegador'],
        ['💾 Save All Settings', '💾 Guardar Todos los Ajustes'],

        // --- Settings Placeholders & Hints ---
        ['Leave blank to keep existing key or paste AQ.A... / AIzaSy...', 'Dejar vacío para conservar la llave actual o pegar AQ.A... / AIzaSy...'],
        ['e.g. Review 5 phrasal verbs and practice speaking', 'ej. Repasar 5 phrasal verbs y practicar pronunciación'],
        ['Exact 32 characters matching your PC sync key', 'Exactamente 32 caracteres igual que tu llave de sincronización en PC'],
        ['e.g. Margarita Maza de Juárez 924, Saltillo  OR  https://maps.app.goo.gl/...  OR  25.4437, -100.9938', 'ej. Margarita Maza de Juárez 924, Saltillo  O  https://maps.app.goo.gl/...  O  25.4437, -100.9938'],
        ['Verification code sent to', 'Código de verificación enviado a'],
        ['Late-night bedtime detected (', 'Horario de desvelo detectado ('],
        ["automatically marked as Desvelo for your psychiatrist's weekly report.", 'marcado automáticamente como Desvelo para el reporte semanal de tu psiquiatra.'],

        // --- Modals ---
        ['🔐 Local E2EE Secret Key', '🔐 Llave Secreta E2EE Local'],
        ['32-character secret key:', 'Llave secreta de 32 caracteres:'],
        ['Save Key', 'Guardar Llave'],
        ['Confirm Action', 'Confirmar Acción'],
        ['Are you sure you want to proceed?', '¿Estás seguro de que deseas continuar?'],
        ['Confirm', 'Confirmar'],
        ['💿 Create Album / Mini Album', '💿 Crear Álbum / Mini Álbum'],
        ['Release Format', 'Formato de Lanzamiento'],
        ['Album / Mini Album Title *', 'Título del Álbum / Mini Álbum *'],
        ['Release Year (optional)', 'Año de Lanzamiento (opcional)'],
        ['Release Year', 'Año de Lanzamiento'],
        ['Short Notes (optional)', 'Notas Cortas (opcional)'],
        ['Save Album Only', 'Solo Guardar Álbum'],
        ['Save & Add Song', 'Guardar y Agregar Canción'],
        ['Edit Artist', 'Editar Artista'],
        ['Artist / Group Name *', 'Nombre del Artista / Grupo *'],
        ['Delete Album', 'Eliminar Álbum'],
        ['Save Changes', 'Guardar Cambios'],
        ['📍 Set Location & Recalculate Commute', '📍 Fijar Ubicación y Recalcular Traslado'],
        ['1-Tap Quick Locations & Phone Actions:', 'Ubicaciones Rápidas en 1 Toque y Acciones del Celular:'],
        ['📲 Ping My Phone for GPS (ntfy)', '📲 Pedir GPS al Celular (ntfy)'],
        ['🏠 Use Saved Home as Origin', '🏠 Usar Casa Guardada como Origen'],
        ['Or paste street address, Google Maps link, or coordinates (lat, lng):', 'O pega una dirección, enlace de Google Maps o coordenadas (lat, lng):'],
        ['In Google Maps (OPPO A79): tap blue dot / place → Share → Copy link → paste here, OR type your Saltillo street address.', 'En Google Maps (OPPO A79): toca el punto azul / lugar → Compartir → Copiar vínculo → pega aquí, o escribe tu dirección en Saltillo.'],
        ['🗺️ Open Google Maps', '🗺️ Abrir Google Maps'],
        ['Apply Location', 'Aplicar Ubicación'],
        ['⚙️ Enable 1-Tap Phone Hardware GPS on Chrome (OPPO A79) / Edge HTTP', '⚙️ Activar GPS de Hardware en 1 Toque en Chrome (OPPO A79) / Edge HTTP'],
        ['📋 Copy', '📋 Copiar'],
        ['🛰️ Retry Phone / Browser Hardware GPS', '🛰️ Reintentar GPS de Hardware del Celular / Navegador'],
        ['Close', 'Cerrar'],
        ['Close modal', 'Cerrar ventana'],
        ['Close dialog', 'Cerrar diálogo'],
        ['Show key', 'Mostrar llave'],

        // --- Floating Translator & Standalone Popup ---
        ['Translator', 'Traductor'],
        ['Quick Extension Translator', 'Extensión de Traductor Rápido'],
        ['Floating Extension Translator', 'Extensión de Traductor Flotante'],
        ['Drag Header · Alt+T', 'Arrastra Barra · Alt+T'],
        ['Drag to move window', 'Arrastra para mover la ventana'],
        ['Reset window position to bottom-right', 'Restablecer posición abajo a la derecha'],
        ['Open in separate mini browser window alongside YouTube / PDFs', 'Abrir en mini ventana separada junto a YouTube / PDFs'],
        ['Open Quick Translator anywhere (Alt+T)', 'Abrir Traductor Rápido donde sea (Alt+T)'],
        ['Open Quick Translator', 'Abrir Traductor Rápido'],
        ['Close translator', 'Cerrar traductor'],
        ['Minimize or compact translator window', 'Minimizar o compactar ventana del traductor'],
        ['Minimize / Compact floating translator', 'Minimizar / Compactar traductor flotante'],
        ['Translate selected text in floating translator (draggable)', 'Traducir el texto seleccionado en el traductor flotante (arrastrable)'],
        ['🌐 Translate selection', '🌐 Traducir selección'],
        ['Translate selection', 'Traducir selección'],
        ['🪟 Window', '🪟 Ventana'],
        ['Quick Translation Direction', 'Dirección rápida de traducción'],
        ['Quick translation direction', 'Dirección rápida de traducción'],
        ['Quick translator engine', 'Motor del traductor rápido'],
        ['Choose translation mode', 'Elige el modo de traducción'],
        ['Translate text and show pronunciation', 'Traducir texto y mostrar pronunciación'],
        ['Translation Direction', 'Dirección de traducción'],
        ['Translation direction', 'Dirección de traducción'],
        ['Translator engine', 'Motor traductor'],
        ['🇺🇸 → 🇪🇸 EN → ES', '🇺🇸 → 🇪🇸 EN → ES'],
        ['🇰🇷 → 🇺🇸 KO → EN', '🇰🇷 → 🇺🇸 KO → EN'],
        ['🇰🇷 → 🇪🇸 KO → ES', '🇰🇷 → 🇪🇸 KO → ES'],
        ['🇯🇵 → 🇪🇸 JP → ES', '🇯🇵 → 🇪🇸 JP → ES'],
        ['🇯🇵 → 🇺🇸 JP → EN', '🇯🇵 → 🇺🇸 JP → EN'],
        ['🎌 JP-EN → ES', '🎌 JP-EN → ES'],
        ['🌐 Auto', '🌐 Auto'],
        ['🇪🇸 → 🇺🇸 ES → EN', '🇪🇸 → 🇺🇸 ES → EN'],
        ['🇪🇸 → 🇰🇷 ES → KO', '🇪🇸 → 🇰🇷 ES → KO'],
        ['🇪🇸 → 🇯🇵 ES → JP', '🇪🇸 → 🇯🇵 ES → JP'],
        ['English → Spanish', 'Inglés → Español'],
        ['Korean → English', 'Coreano → Inglés'],
        ['Korean → Spanish', 'Coreano → Español'],
        ['Japanese → Spanish', 'Japonés → Español'],
        ['Japanese → English', 'Japonés → Inglés'],
        ['Japanese + English (JP-EN) → Spanish', 'Japonés + Inglés (JP-EN) → Español'],
        ['Auto Detect (EN/KO)', 'Detección Auto (EN/KO)'],
        ['Auto Detect (EN/KO/JP)', 'Detección Auto (EN/KO/JP)'],
        ['Spanish → English', 'Español → Inglés'],
        ['Spanish → Korean', 'Español → Coreano'],
        ['Spanish → Japanese', 'Español → Japonés'],
        ['Auto (Gemini / Local)', 'Automático (Gemini / Local)'],
        ['Google Gemini AI', 'Google Gemini IA'],
        ['Instant Local Mode', 'Modo Instantáneo Local'],
        ['Auto (EN/KR/JP → English + Spanish)', 'Auto (EN/KR/JP → Español + English)'],
        ['Korean (한국어) → English', 'Coreano (한국어) → Inglés'],
        ['Korean (한국어) → Spanish', 'Coreano (한국어) → Español'],
        ['Japanese (日本語) → Spanish', 'Japonés (日本語) → Español'],
        ['Japanese (日本語) → English', 'Japonés (日本語) → Inglés'],
        ['Hybrid JP-EN → Spanish', 'Híbrido JP-EN → Español'],
        ['Spanish → Korean (한국어)', 'Español → Coreano (한국어)'],
        ['Spanish → Japanese (日本語)', 'Español → Japonés (日本語)'],
        ['📋 Paste & Translate', '📋 Pegar y Traducir'],
        ['🧹 Clear', '🧹 Limpiar'],
        ['Translate', 'Traducir'],
        ['Translating...', 'Traduciendo...'],
        ['Type or select text + Alt+T... Enter to translate (Shift+Enter for new line)', 'Escribe o selecciona texto + Alt+T... Enter para traducir (Shift+Enter nueva línea)'],
        ['Type or paste any word, phrase, or lyric (Enter to translate · Shift+Enter for new line)...', 'Escribe o pega cualquier palabra, frase o letra (Enter para traducir · Shift+Enter nueva línea)...'],
        ['Optional context (song, PDF, sentence)...', 'Contexto opcional (canción, PDF, oración)...'],
        ['Daily Hub Translator (Mini Window)', 'Traductor Daily Hub (Mini Ventana)'],
        ['Daily Hub Translator', 'Traductor Daily Hub'],
        ['EN ↔ ES · 한국어 · 日本語 (Instant Study Mode)', 'EN ↔ ES · 한국어 · 日本語 (Modo Estudio Instantáneo)'],
        ['🏠 Main Hub', '🏠 Hub Principal'],
        ['Session not started or expired', 'Sesión no iniciada o expirada'],
        ['🔒 Session not started or expired', '🔒 Sesión no iniciada o expirada'],
        ['Sign in on the main Personal Daily Hub tab first to enable Gemini and your smart dictionary.', 'Inicia sesión primero en la pestaña principal de Personal Daily Hub para habilitar Gemini y tu diccionario inteligente.'],
        ['Open Daily Hub to sign in', 'Abrir Daily Hub para iniciar sesión'],
        ['🔄 Check session', '🔄 Verificar sesión'],
        ['Instant Ready', 'Listo al Instante'],
        ['Connected · Gemini + Instant', 'Conectado · Gemini + Local'],
        ['Admin account required', 'Requiere cuenta Admin'],
        ['Sign in required', 'Requiere iniciar sesión'],

        // --- Translator Result Card & Widget ---
        ['⚡ Instant Local Dictionary', '⚡ Diccionario Local Instantáneo'],
        ['Meaning & Explanation', 'Significado y Explicación'],
        ['Meaning & Spanish Explanation', 'Significado y explicación en Español'],
        ['⚙️ Configure / Test AI in Settings', '⚙️ Configurar / Probar IA en Ajustes'],
        ['📝 Send to Vocabulary Study Form', '📝 Enviar al Formulario de Estudio'],
        ['📋 Copy Translation', '📋 Copiar Traducción'],
        ['Translation copied to clipboard.', 'Traducción copiada al portapapeles.'],
        ['🔤 Copy Romanization', '🔤 Copiar Romanización'],
        ['Romanization copied.', 'Romanización copiada.'],
        ['🔄 Retry', '🔄 Reintentar'],
        ['Could not complete translation.', 'No se pudo completar la traducción.'],
        ['Temporary connection error', 'Error temporal de conexión'],
        ['Type a word, phrase, or lyric line to translate.', 'Escribe una palabra, frase o verso para traducir.'],
        ['Session required. Sign in on Daily Hub.', 'Se requiere sesión. Inicia sesión en Daily Hub.'],
        ['No stable connection to complete the translation.', 'Sin conexión estable para completar la traducción.'],
        ['Could not complete translation over the network', 'No se pudo completar la traducción por red'],
        ['Clipboard is empty — paste with Ctrl+V.', 'Portapapeles vacío — pega manualmente con Ctrl+V.'],
        ['Browser denied clipboard read — paste with Ctrl+V here.', 'El navegador denegó leer el portapapeles — pega con Ctrl+V aquí.'],
        ['Press Ctrl+V in the text box to paste (plain HTTP blocks automatic clipboard reads).', 'Presiona Ctrl+V en el cuadro de texto para pegar (HTTP restringe lectura automática del portapapeles).'],
        ['Your browser blocked the popup window. Please allow popups for this site.', 'Tu navegador bloqueó la ventana emergente. Permite popups para este sitio.'],
        ['Sent to Glossary Study Form in your Main Hub tab!', '¡Enviado al formulario de estudio en tu pestaña principal de Daily Hub!'],
        ['Saved for Glossary! Open your Main Hub tab and it will load automatically.', '¡Guardado para Glosario! Abre tu pestaña principal de Daily Hub y se cargará automáticamente.'],

        // --- Music, Notebook Viewer, Single-Tab Guard & Visual Summary ---
        ['▶️ Open on YouTube', '▶️ Abrir en YouTube'],
        ['🎵 Open in YouTube Music', '🎵 Abrir en YouTube Music'],
        ['💻 Play on PC', '💻 Reproducir en PC'],
        ['📺 Floating Window', '📺 Ventana flotante'],
        ['🔄 Try alternative player', '🔄 Probar reproductor alternativo'],
        ['This video cannot be embedded by the copyright owner.', 'El propietario restringió la reproducción incrustada en este sitio.'],
        ['This video is unavailable.', 'Este video no está disponible.'],
        ['Add Song to Album', 'Agregar Canción al Álbum'],
        ['Edit', 'Editar'],
        ['Delete', 'Eliminar'],
        ['Study → Word', 'Estudiar → Word'],
        ['Word Notes Queued', 'Notas Enviadas a Word'],
        ['Word notes synced', 'Notas de Word sincronizadas'],
        ['🔒 Active Tab Detected', '🔒 Pestaña Activa Detectada'],
        ['You already have Personal Daily Hub open in another tab. To keep your device fast and prevent duplicate sessions, this tab has been paused.', 'Ya tienes Personal Daily Hub abierto en otra pestaña. Para mantener todo rápido en tu dispositivo y evitar sesiones duplicadas, esta pestaña quedó en pausa.'],
        ['Close this tab', 'Cerrar esta pestaña'],
        ['Use here (pause the other)', 'Usar aquí (pausar la otra)'],
        ['📚 Study Notebook (Read-Only)', '📚 Cuaderno de Estudio (Solo Lectura)'],
        ['Review your Vocabulary, Grammar, Phrasal Verbs, Lyrics, and Personal Notes stored in Word without modifying anything.', 'Repasa tu Vocabulario, Gramática, Phrasal Verbs, Letras y Notas Personales guardadas en tu Word sin modificar nada.'],
        ['Section filter', 'Filtro de sección'],
        ['All sections', 'Todas las secciones'],
        ['1. Vocabulary', '1. Vocabulario'],
        ['2. Grammar', '2. Gramática'],
        ['3. Phrasal Verbs', '3. Phrasal Verbs'],
        ['4. Songs & Lyrics', '4. Canciones y Letras'],
        ['5. Manual Notes', '5. Notas Manuales'],
        ['Artist filter', 'Filtro de artista'],
        ['All artists', 'Todos los artistas'],
        ['Album filter', 'Filtro de álbum'],
        ['All albums', 'Todos los álbumes'],
        ['Song filter', 'Filtro de canción'],
        ['All songs', 'Todas las canciones'],
        ['Language filter', 'Filtro de idioma'],
        ['🌐 All Languages', '🌐 Todos los Idiomas'],
        ['Search word, song, lyric, or note...', 'Buscar palabra, canción, letra o nota...'],
        ['Reload notebook', 'Recargar cuaderno'],
        ['Reload from Word PC', 'Recargar desde Word PC'],
        ['🔄 Reload', '🔄 Recargar'],
        ['Use the filter or search your study notebook (read-only).', 'Usa el filtro o busca en tu cuaderno de estudio (solo lectura).'],
        ['Click "Reload" or open this viewer while your PC is online to read your notebook.', 'Haz clic en "Recargar" o abre el visor con tu PC encendida para leer tu cuaderno.'],
        ['← Previous', '← Anterior'],
        ['Next →', 'Siguiente →'],
        ['📅 Visual Calendar (Day or Week):', '📅 Calendario Visual (Día o Semana):'],
        ['◀ Previous', '◀ Anterior'],
        ['Next ▶', 'Siguiente ▶'],
        ['📆 Range: Sun–Sat', '📆 Rango: Dom–Sáb'],
        ['Current week', 'Semana actual'],
        ['Show full week (7 days)', 'Ver semana completa (7 días)'],
        ['Weekly Summary - Daily Hub', 'Resumen Semanal - Daily Hub'],
        ['Redirecting to', 'Redirigiendo a'],

        // --- Server Common Responses ---
        ['Session not started or expired.', 'Sesión no iniciada o expirada.'],
        ['Your session has expired. Please sign in again.', 'Tu sesión expiró. Por favor inicia sesión de nuevo.'],
        ['Signed in successfully.', 'Sesión iniciada correctamente.'],
        ['Signed out successfully.', 'Sesión cerrada correctamente.'],
        ['Signed out.', 'Sesión cerrada.'],
        ['Settings saved successfully.', 'Ajustes guardados correctamente.'],
        ['Password updated successfully. You can now sign in.', 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.'],
        ['Account verified and created successfully.', 'Cuenta verificada y creada correctamente.'],
        ['Enter the 6-digit verification code sent to your email.', 'Ingresa el código de verificación de 6 dígitos enviado a tu correo.'],
        ['Psychiatrist account (read-only) saved successfully.', 'Cuenta de psiquiatra (solo lectura) guardada correctamente.'],
        ['Psychiatrist account status updated.', 'Estado de cuenta de psiquiatra actualizado.'],
        ['Psychiatrist access revoked successfully.', 'Acceso de psiquiatra revocado correctamente.'],
        ['Sleep session updated successfully.', 'Sesión de sueño actualizada correctamente.'],
        ['Sleep record removed.', 'Registro de sueño eliminado.'],
        ['Activity saved successfully.', 'Actividad guardada correctamente.'],
        ['Activity updated successfully.', 'Actividad actualizada correctamente.'],
        ['Status updated.', 'Estado actualizado.'],
        ['Activity deleted successfully.', 'Actividad eliminada correctamente.'],
        ['Agenda item marked as Done.', 'Actividad marcada como Hecha.'],
        ['Academic, Residencias & Work schedule saved.', 'Horario académico, Residencias y Trabajo guardados.'],
        ['Live GPS cleared. Commutes now use your Saved Home as origin.', 'GPS en vivo limpiado. Los traslados ahora usan tu Casa guardada como origen.'],
        ['Phone GPS webhook token rotated. Previous token revoked.', 'Token de webhook GPS del celular rotado. El anterior fue revocado.'],
        ['Test notification sent to your phone notification channel.', 'Notificación de prueba enviada a tu canal del celular.'],
        ['Song registered in your English Music catalog.', 'Canción registrada en tu catálogo musical.'],
        ['Song metadata updated.', 'Metadatos de canción actualizados.'],
        ['Song study state updated.', 'Estado de estudio de la canción actualizado.'],
        ['Song deleted from music catalog.', 'Canción eliminada del catálogo musical.'],
        ['Artist updated successfully.', 'Artista actualizado correctamente.'],
        ['Album updated successfully.', 'Álbum actualizado correctamente.'],
        ['Album / Mini Album saved to catalog.', 'Álbum / Mini Álbum guardado en el catálogo.'],
        ['Album deleted successfully (its songs were preserved as standalone tracks).', 'Álbum eliminado correctamente (sus canciones se conservaron como sencillos).'],
        ['AI Learning Memory updated.', 'Memoria de aprendizaje de IA actualizada.'],
        ['Incorrect email or password.', 'Correo o contraseña incorrectos.'],
        ['Not authenticated', 'No autenticado'],
        ['Standard route', 'Ruta estándar'],
        ['Light traffic', 'Tráfico despejado'],
        ['Moderate traffic', 'Tráfico moderado'],
        ['Heavy traffic', 'Tráfico pesado'],

        // --- Automatic SemVer 2.0.0 Version History UI ---
        ['Version', 'Versión'],
        ['View version history & SemVer 2.0.0 changelog', 'Ver historial de versiones y cambios SemVer 2.0.0'],
        ['Application Version & Release History (SemVer 2.0.0):', 'Versión de la Aplicación e Historial (SemVer 2.0.0):'],
        ['v1.0.0 · Checking deployment history...', 'v1.0.0 · Verificando historial de despliegues...'],
        ['📜 View Version History', '📜 Ver Historial de Versiones'],
        ['🏷️ Version History', '🏷️ Historial de Versiones'],
        ['Automatic deployment releases using Semantic Versioning (SemVer 2.0.0) & Conventional Commits.', 'Versiones generadas automáticamente en cada despliegue con Versionado Semántico (SemVer 2.0.0) y Conventional Commits.'],
        ['MAJOR +1.0.0', 'MAYOR +1.0.0'],
        ['MINOR +0.1.0', 'MENOR +0.1.0'],
        ['PATCH +0.0.1', 'PARCHE +0.0.1'],
        ['Loading version history...', 'Cargando historial de versiones...'],
        ['Quick visual cards, shortcuts, and step-by-step diagrams with minimal text.', 'Tarjetas visuales rápidas, atajos y diagramas paso a paso sin saturación de texto.'],
        ['Save All Settings', 'Guardar Todos los Ajustes'],
        ['Generate or enter a private topic below and subscribe to that same topic inside the phone app.', 'Genera o escribe un tema privado abajo y suscríbete a ese mismo tema dentro de la app del celular.'],
        ['10 minutes before', '10 minutos antes'],
        ['Auto-detected from current address', 'Auto-detectado desde tu dirección actual'],
        ['BREAKING CHANGE / !:', 'CAMBIO INCOMPATIBLE / !:'],
        ['Context, cultural references, or things to review next time...', 'Contexto, referencias culturales o puntos a repasar después...'],
        ["Paste English, Korean (한국어), or mixed K-Pop lyrics here (or import .srt/.vtt/.lrc from yt-dlp) -> click 'Explain Lyrics & Romanize (AI)' (encrypted E2EE before leaving your browser)...", "Pega letras en inglés, coreano (한국어) o K-Pop mixto aquí (o importa .srt/.vtt/.lrc de yt-dlp) -> clic en 'Explicar Letra y Romanizar (IA)' (cifrado E2EE antes de salir de tu navegador)..."],
        ['Paste Google Maps link (maps.app.goo.gl / google.com/maps) or 25.43..., -100.99...', 'Pega un enlace de Google Maps (maps.app.goo.gl / google.com/maps) o 25.43..., -100.99...'],
        // --- Complete Server Validation, Rate Limits, Reminders & UI Feedback ---
        ['E2EE secret key saved in this browser.', 'Llave secreta E2EE guardada en este navegador.'],
        ['Local E2EE key removed from this browser.', 'Llave E2EE local eliminada de este navegador.'],
        ['Unlock & Save to Word', 'Desbloquear y guardar en Word'],
        ['Sleep log removed.', 'Registro de sueño eliminado.'],
        ['Could not delete sleep log.', 'No se pudo eliminar el registro de sueño.'],
        ['All-nighter / No sleep logged', 'Desvelo total / Sin horas de sueño'],
        ['Pending wake-up (Bedtime saved)', 'Pendiente despertar (hora de dormir guardada)'],
        ['Draft saved locally', 'Borrador guardado localmente'],
        ['Restored unsent draft', 'Se restauró tu borrador pendiente'],
        ['English note queued for Word (PC) & saved to AI Memory!', '¡Nota de idiomas encolada para Word (PC) y guardada en Memoria IA!'],
        ['Key Vocabulary, Particles & Expressions:', 'Vocabulario Clave, Partículas y Expresiones:'],
        ['Your AI memory bank will populate automatically as you analyze lyrics/phrases or save entries to your Word notebook.', 'Tu banco de memoria IA se llenará automáticamente cuando analices letras/frases o guardes entradas en tu Word.'],
        ['Type a phrase, Korean lyric, or question for the AI tutor.', 'Escribe una frase, letra en coreano o pregunta para el tutor IA.'],
        ['Filled Glossary study form from AI breakdown!', '¡Formulario de Glosario completado desde el análisis de la IA!'],
        ['Extract or paste the song lyrics first (above in yt-dlp Lyrics or in Lyrics Breakdown).', 'Extrae o pega primero la letra de la canción (arriba en Letra yt-dlp o en Desglose de Letra).'],
        ['Local romanization added to your pronunciation notes.', 'Romanización local agregada a tus notas de pronunciación.'],
        ['Added Romanization, Vocabulary & AI Notes below—ready to encrypt & save to Word!', '¡Romanización, Vocabulario y Notas IA agregadas abajo — listas para cifrar y guardar en Word!'],
        ['Copied translation into Glossary Study Form!', '¡Traducción copiada al formulario de estudio del Glosario!'],
        ['Translator window position reset.', 'Posición de la ventana del traductor restablecida.'],
        ['Select any registered song from the catalog (or fill Song Title + Main Artist above) to save private notes encrypted into Word.', 'Selecciona cualquier canción del catálogo (o llena Título + Artista arriba) para guardar notas privadas cifradas en Word.'],
        ['Update Song Metadata', 'Actualizar Metadatos de Canción'],
        ['Type a song or artist name first (e.g. BABYMONSTER DRIP).', 'Escribe primero el nombre de una canción o artista (ej. BABYMONSTER DRIP).'],
        ['Select Song', 'Seleccionar Canción'],
        ['Select a song from the catalog first ("Study → Word").', 'Selecciona primero una canción del catálogo ("Estudiar → Word").'],
        ['Select a song from the catalog first.', 'Selecciona primero una canción del catálogo.'],
        ['Session viewer cleared (0 KB in DB; Word untouched).', 'Visor en sesión limpiado (0 KB en BD; Word intacto).'],
        ['Extract or paste the lyrics above first.', 'Primero extrae o pega la letra arriba.'],
        ['Lyrics copied to Breakdown / AI. Now you can explain/romanize or save to Word.', 'Letra copiada a Desglose / IA. Ahora puedes explicar/romanizar o guardar a Word.'],
        ['Lyrics breakdown ready in your Word notebook.', 'Desglose de letra guardado en tu cuaderno de Word.'],
        ['Could not save study notes right now.', 'No se pudieron guardar las notas en este momento.'],
        ['Select "Copy" on the highlighted topic field.', 'Selecciona "Copiar" en el campo del tema resaltado.'],
        ['Test notification sent to your phone!', '¡Notificación de prueba enviada a tu celular!'],
        ['New Gemini key entered — click "🧪 Test AI Connection" or "Save All Settings" to save it.', 'Nueva clave Gemini ingresada — clic en "🧪 Probar Conexión IA" o "Guardar Todos los Ajustes" para guardarla.'],
        ['Key marked for removal—click "Save All Settings" to confirm.', 'Clave marcada para eliminarse — clic en "Guardar Todos los Ajustes" para confirmar.'],
        ['Testing Google Gemini API connection & verifying live models...', 'Probando conexión con Google Gemini API y verificando modelos disponibles...'],
        ['Key verified live — click "Save All Settings" below to store it encrypted.', 'Clave verificada en vivo — haz clic en "Guardar Todos los Ajustes" abajo para guardarla cifrada.'],
        ['Too many requests to the server. Please wait a moment and try again.', 'Demasiadas peticiones al servidor. Espera un momento e intenta de nuevo.'],
        ['Too many login attempts from this IP. Please wait 15 minutes.', 'Demasiados intentos de inicio de sesión desde esta IP. Espera 15 minutos.'],
        ['Too many failed attempts. Please wait 15 minutes.', 'Demasiados intentos fallidos. Espera 15 minutos.'],
        ['Too many verification code requests. Please wait a few minutes.', 'Demasiadas solicitudes de código de verificación. Espera unos minutos.'],
        ['Too many registration attempts. Please wait 15 minutes.', 'Demasiados intentos de registro. Espera 15 minutos.'],
        ['Too many password recovery requests. Please wait 15 minutes.', 'Demasiadas solicitudes de recuperación. Espera 15 minutos.'],
        ['Too many password reset attempts. Please wait 15 minutes.', 'Demasiados intentos de restablecimiento. Espera 15 minutos.'],
        ['Too many verification attempts. Please wait 15 minutes.', 'Demasiados intentos de verificación. Espera 15 minutos.'],
        ['Too many read requests. Please slow down briefly.', 'Demasiadas consultas seguidas. Reduce el ritmo brevemente.'],
        ['Too many write requests. Please slow down briefly.', 'Demasiados envíos seguidos. Reduce el ritmo brevemente.'],
        ['Too many PC sync enqueue requests. Please wait a moment.', 'Demasiados envíos hacia Word PC seguidos. Espera un momento.'],
        ['Too many PC sync polling requests. Please wait a moment.', 'Demasiadas consultas de sincronización PC. Espera un momento.'],
        ['Too many reminder actions. Please wait a moment.', 'Demasiadas acciones de recordatorio. Espera un momento.'],
        ['Too many transport handshake attempts. Please wait a moment.', 'Demasiados handshakes de cifrado seguidos. Espera un momento.'],
        ['Verification code sent to the owner email configured on the server.', 'Código de verificación enviado al correo del propietario configurado en el servidor.'],
        ['Class ID cannot exceed 60 characters.', 'El ID de la clase no puede exceder 60 caracteres.'],
        ['Class name cannot exceed 120 characters.', 'El nombre de la clase no puede exceder 120 caracteres.'],
        ['Notification server URL must be a valid HTTPS URL (e.g. https://ntfy.sh).', 'La URL del servidor de notificaciones debe ser HTTPS válido (ej. https://ntfy.sh).'],
        ['Notification server URL must use HTTPS.', 'La URL del servidor de notificaciones debe usar HTTPS.'],
        ['Notification server URL cannot include credentials, query strings, or fragments.', 'La URL de notificaciones no puede contener credenciales, query strings ni fragmentos.'],
        ['Private or local network hosts are not allowed for notification relays.', 'No se permiten hosts locales o de red privada para notificaciones.'],
        ['Invalid default agenda category.', 'Categoría predeterminada de agenda inválida.'],
        ['Invalid default agenda layout.', 'Diseño predeterminado de agenda inválido.'],
        ['Invalid YouTube platform mode.', 'Modo de plataforma YouTube inválido.'],
        ['Invalid IANA timezone (e.g. America/Monterrey).', 'Zona horaria IANA inválida (ej. America/Monterrey).'],
        ['App public URL must look like http://host:3000 or https://example.com.', 'La URL pública de la app debe tener formato http://host:3000 o https://ejemplo.com.'],
        ['Phone notification topic must be 8–80 characters (letters, numbers, "_" or "-").', 'El tema de notificaciones móvil debe medir 8–80 caracteres (letras, números, "_" o "-").'],
        ['Enter or generate a private ntfy topic before enabling phone notifications.', 'Ingresa o genera primero un tema privado ntfy antes de activar avisos en tu celular.'],
        ['Notification priority must be an integer between 1 and 5.', 'La prioridad de notificación debe ser un entero entre 1 y 5.'],
        ['Agenda lead minutes must be between 0 and 120.', 'Los minutos de anticipación de agenda deben estar entre 0 y 120.'],
        ['English study days must be an array of weekday numbers (0-6).', 'Los días de estudio deben enviarse como arreglo numérico (0-6).'],
        ['English study days must contain integers from 0 (Sun) to 6 (Sat).', 'Los días de estudio deben contener enteros de 0 (Dom) a 6 (Sáb).'],
        ['English study reminder note cannot exceed 200 characters.', 'La nota del recordatorio de idiomas no puede exceder 200 caracteres.'],
        ['Gemini API key exceeds maximum allowed length (180 characters).', 'La clave Gemini API excede el límite permitido (180 caracteres).'],
        ['Finish Morning Sleep Log', 'Completar Registro de Sueño Matutino'],
        ['Remember to log last night’s bedtime, wake-up time, and rest quality. You can snooze if needed.', 'Recuerda registrar a qué hora te dormiste anoche, cuándo despertaste y cómo descansaste. Puedes posponer si lo necesitas.'],
        ["Remember to log last night's bedtime, wake-up time, and rest quality. You can snooze if needed.", 'Recuerda registrar a qué hora te dormiste anoche, cuándo despertaste y cómo descansaste. Puedes posponer si lo necesitas.'],
        ['Test alert delivered! Reminders for Mood, Sleep, Agenda, Word Notes, and English Study will appear here.', '¡Alerta de prueba enviada! Aquí aparecerán los recordatorios de Ánimo, Sueño, Agenda, Notas Word y Estudio de Idiomas.'],
        ['Phone GPS location updated over HTTP webhook.', 'Ubicación GPS del teléfono actualizada por webhook HTTP.'],
        ['Tap to capture your OPPO A79 location (or paste a Maps link) and update campus commute times.', 'Toca para capturar la ubicación de tu OPPO A79 (o pega un link de Maps) y actualizar tiempos de traslado.'],
        ['GPS request sent to your phone via ntfy! Tap the notification on your phone to send its location.', '¡Solicitud GPS enviada a tu celular vía ntfy! Toca la notificación en tu teléfono para mandar su ubicación.'],
        ['Invalid YouTube / YouTube Music URL.', 'URL de YouTube / YouTube Music inválida.'],
        ['YouTube Music URL must use HTTPS.', 'La URL de YouTube Music debe usar HTTPS.'],
        ['URLs cannot contain embedded credentials.', 'Las URLs no pueden contener credenciales incrustadas.'],
        ['Only youtube.com, music.youtube.com, or youtu.be URLs are allowed.', 'Solo se permiten URLs de youtube.com, music.youtube.com o youtu.be.'],
        ['Could not extract a valid YouTube Music track, video, or playlist link.', 'No se pudo extraer un enlace válido de canción, video o playlist de YouTube Music.'],
        ['Song title is required (max 180 characters).', 'El título de la canción es obligatorio (máx. 180 caracteres).'],
        ['Main artist or group name is required (max 140 characters).', 'El artista o grupo principal es obligatorio (máx. 140 caracteres).'],
        ['Short study focus must be <= 255 chars. Keep long lyrics & translations encrypted to Word on your PC.', 'El enfoque corto debe medir <= 255 caracteres. Deja letras largas cifradas hacia tu Word PC.'],
        ['Album / Mini Album title must be <= 180 characters.', 'El título del Álbum / Mini Álbum debe medir <= 180 caracteres.'],
        ['Album release year must be between 1900 and 2100.', 'El año del álbum debe estar entre 1900 y 2100.'],
        ['Track number must be between 1 and 999.', 'El número de pista debe estar entre 1 y 999.'],
        ['Upstream media stream rejected playback or returned no body.', 'El stream multimedia externo rechazó la reproducción o no devolvió contenido.'],
        ['Failed to stream track through server.', 'No se pudo transmitir la canción desde el servidor.'],

        // --- HTML Tooltips, Select Labels & Placeholders ---
        ['Extract lyrics from your Word notebook or automatically from the server', 'Extraer la letra desde tu cuaderno Word o automáticamente desde el servidor'],
        ['Analyze the verses of the selected language directly by stanza', 'Analizar directamente por estrofas los versos del idioma seleccionado'],
        ['🇪🇸 Spanish (Español)', '🇪🇸 Español'],
        ['e.g. wanna = want to, gotta = got to, linking sounds...', 'ej. wanna = want to, gotta = got to, sonidos enlazados...'],
        ['e.g. 9th Semester · Systems Eng.', 'ej. 9no Semestre · Ing. Sistemas'],
        ['e.g. 2026-2 (Aug-Dec)', 'ej. 2026-2 (Ago-Dic)'],
        ['e.g. TecNM Winter Break, Spring Break...', 'ej. Vacaciones de Invierno TecNM, Semana Santa...'],
        ['e.g. Software Company / Tech Lab', 'ej. Empresa de Software / Laboratorio Tech'],
        ['e.g. Software Engineer / Intern', 'ej. Ingeniero de Software / Practicante'],
        ['e.g. SCG1009 Project Management, Finish Lab Report...', 'ej. SCG1009 Gestión de Proyectos, Terminar Reporte de Lab...'],
        ['e.g. Room R11 (Campus Blvd / Glorieta) · Bring sprint backlog and architecture diagram...', 'ej. Aula R11 (Campus Blvd / Glorieta) · Llevar sprint backlog y diagrama de arquitectura...'],
        ['Comma-separated, e.g. Bruno Mars, feat. Cardi B', 'Separados por coma, ej. Bruno Mars, feat. Cardi B'],
        ['e.g. Connected speech & slang idioms in chorus', 'ej. Habla conectada y modismos en el coro'],
        ['e.g. K-Pop + English lyrics practice', 'ej. Práctica de letras K-Pop + Inglés'],
        ['e.g. K-Pop group · pronunciation practice focus', 'ej. Grupo K-Pop · enfoque en pronunciación'],
        ['e.g. Blvd. Venustiano Carranza 2400, Saltillo OR https://maps.app.goo.gl/... OR 25.4414, -100.9922', 'ej. Blvd. Venustiano Carranza 2400, Saltillo O https://maps.app.goo.gl/... O 25.4414, -100.9922'],

        // --- Frontend Toasts, Banners, Loading States & Fallbacks ---
        ['Song study notes encrypted & queued for Word!', '¡Notas de estudio de la canción cifradas y enviadas a Word!'],
        ['Enter or generate a topic first.', 'Ingresa o genera primero un tema.'],
        ['Private ntfy topic copied to clipboard.', 'Tema privado ntfy copiado al portapapeles.'],
        ['Encrypted transport tunnel is unavailable.', 'El túnel de transporte cifrado no está disponible.'],
        ['Encrypted session is inactive.', 'La sesión cifrada está inactiva.'],
        ['Rejected invalid (0, 0) coordinates.', 'Coordenadas inválidas (0, 0) rechazadas.'],
        ['Live GPS captured & commute routes recalculated!', '¡GPS en vivo capturado y rutas de traslado recalculadas!'],
        ['Geolocation API not supported in this browser.', 'La API de geolocalización no es compatible con este navegador.'],
        ['Browser GPS worked & routes recalculated!', '¡GPS del navegador capturado y rutas recalculadas!'],
        ['Enter subject name, ITS classroom, and at least one class day.', 'Ingresa nombre de la materia, salón del ITS y al menos un día de clase.'],
        ['Enter vacation name, start date, and end date.', 'Ingresa nombre del periodo vacacional, fecha de inicio y fecha de fin.'],
        ['Phone HTTP webhook URL ready.', 'URL webhook HTTP del celular lista.'],
        ['Updated to current date & time.', 'Actualizado a fecha y hora actual.'],
        ['Crisis episode saved.', 'Episodio de crisis guardado.'],
        ['Name/title is required.', 'El nombre o título es obligatorio.'],
        ['Main artist and Album / Mini Album title are required.', 'El artista principal y el título del Álbum / Mini Álbum son obligatorios.'],
        ['Paste a YouTube or YouTube Music song link first.', 'Pega primero un enlace de YouTube o YouTube Music.'],
        ['Song title and main artist are required.', 'El título de la canción y el artista principal son obligatorios.'],
        ['Extract lyrics or write vocabulary, pronunciation, or notes first.', 'Extrae la letra o escribe vocabulario, pronunciación o notas primero.'],
        ['Select a song from the catalog (click "Study → Word") or fill Song Title + Main Artist above.', 'Selecciona una canción del catálogo (clic en "Estudiar → Word") o llena Título y Artista arriba.'],
        ['Encrypted E2EE & queued! Your PC sync will add this song study breakdown under Section 4 in English_Learning_Notebook.docx.', '¡Cifrado E2EE y guardado! El cuaderno agregará este desglose bajo la Sección 4 de English_Learning_Notebook.docx.'],
        ['Failed to send encrypted notes:', 'No se pudieron enviar las notas cifradas:'],
        ['Analyzing Lyrics...', 'Analizando letra...'],
        ['Verifying code...', 'Verificando código...'],
        ['Validating & creating...', 'Validando y creando...'],
        ['Sending link...', 'Enviando enlace...'],
        ['Testing Gemini...', 'Probando Gemini...'],
        ['Saving...', 'Guardando...'],
        ['Sending...', 'Enviando...'],
        ['Analyzing...', 'Analizando...'],
        ['Searching...', 'Buscando...'],
        ['Encrypting...', 'Cifrando...'],
        ['Verifying...', 'Validando...'],
        ['Updating...', 'Actualizando...'],
        ['Benchmarking...', 'Midiendo rendimiento...'],
        ['Switching...', 'Cambiando...'],
        ['Applying...', 'Aplicando...'],
        ['Rotating...', 'Rotando...'],
        ['Secret key must be exactly 32 characters long.', 'La llave secreta debe medir exactamente 32 caracteres.'],
        ['Please select a mood tile before saving.', 'Selecciona una emoción antes de guardar.'],
        ['Please select both date and time of day.', 'Selecciona tanto la fecha como el bloque del día.'],
        ['This exact mood is already saved for this date and time block.', 'Este mismo estado de ánimo ya fue guardado para esta fecha y bloque.'],
        ['Please select the date for this sleep or desvelo entry.', 'Selecciona la fecha de este registro de sueño o desvelo.'],
        ['Please fill in bedtime, wake-up time (or check "Going to sleep just now"), and rest quality.', 'Completa la hora de dormir, despertar (o marca "Me voy durmiendo ahorita") y la calidad de descanso.'],
        ['Please select how you feel (quality) for this all-nighter log.', 'Selecciona cómo te sientes (calidad) para este registro de desvelo.'],
        ['Bedtime and wake-up time cannot result in 0 hours of sleep.', 'La hora de dormir y despertar no pueden sumar 0 horas de sueño.'],
        ['This exact sleep session was already logged.', 'Esta misma sesión de sueño ya había sido registrada.'],
        ['Failed to send note:', 'No se pudo enviar la nota:'],
        ['Your weekly session closed automatically (Sunday 00:00). Please sign in again.', 'Tu sesión semanal cerró automáticamente (domingo 00:00). Inicia sesión de nuevo.'],
        ['Please enter a valid email and password.', 'Ingresa un correo y contraseña válidos.'],
        ['Verification code sent! Check your inbox.', '¡Código de verificación enviado! Revisa tu correo.'],
        ['Your sign-in verification session expired. Please sign in again.', 'Tu sesión de verificación expiró. Inicia sesión nuevamente.'],
        ['Enter the 6-digit verification code from your email.', 'Ingresa el código de 6 dígitos enviado a tu correo.'],
        ['Name must be between 2 and 80 characters.', 'El nombre debe medir entre 2 y 80 caracteres.'],
        ['Please enter a valid email address.', 'Por favor ingresa un correo electrónico válido.'],
        ['Please enter the verification code or your personal secret key.', 'Ingresa el código de verificación o tu clave secreta personal.'],
        ['Passwords do not match.', 'Las contraseñas no coinciden.'],
        ['Sign in with your new password', 'Inicia sesión con tu nueva contraseña'],
        ['Doctor name must be between 2 and 80 characters.', 'El nombre del médico debe medir entre 2 y 80 caracteres.'],
        ['Please enter a valid doctor email address.', 'Ingresa un correo válido para el médico.'],
        ['These exact psychiatrist credentials were already saved.', 'Estas mismas credenciales de psiquiatra ya habían sido guardadas.'],
        ['Complete the date and time of the crisis episode.', 'Completa la fecha y la hora del episodio.'],
        ['When selecting "Other", briefly describe what emotion you felt or what happened.', 'Al elegir "Otro", especifica brevemente qué emoción sentiste o qué ocurrió.'],
        ['Description cannot exceed 250 characters.', 'La descripción no puede superar los 250 caracteres.'],
        ['Episode saved successfully (visible to your psychiatrist in Weekly Summary).', 'Episodio guardado correctamente (visible para tu psiquiatra/psicóloga en Resumen Semanal).'],
        ['Please enter both the English word and its Spanish meaning.', 'Ingresa tanto la palabra en inglés como su significado en español.'],
        ['Please enter a topic title and your grammar/usage notes.', 'Ingresa un título de tema y tus notas de gramática o uso.'],
        ['Please enter a note title and your personal learning notes.', 'Ingresa un título de nota y tus apuntes personales de aprendizaje.'],
        ['Please enter the phrasal verb and its Spanish meaning.', 'Ingresa el phrasal verb y su significado en español.'],
        ['This exact entry was already queued for your English Word notebook in this session.', 'Esta misma entrada ya fue enviada a tu cuaderno de inglés en esta sesión.'],
        ['Failed to send entry:', 'No se pudo enviar la entrada:'],
        ['0 hrs 0 min (Total All-Nighter)', '0 hrs 0 min (Desvelo Total)'],
        ['📖 Practice (15 min -> Word)', '📖 Practicar (15 min -> Word)'],
        ['Could not load music catalog:', 'No se pudo cargar el catálogo musical:'],
        ['▲ Close Folder', '▲ Cerrar Carpeta'],
        ['Copied!', '¡Copiado!'],
        ['Paste a street address, coordinates (e.g. 25.4414, -100.9922), or a Google Maps link first.', 'Pega primero una dirección, coordenadas (ej. 25.4414, -100.9922) o un enlace de Google Maps.'],
        ['network error', 'error de red'],
        ['permission denied', 'permiso denegado'],
        ['Mood saved!', '¡Ánimo guardado!'],
        ['Sleep session completed!', '¡Sesión de sueño completada!'],
        ['Untitled Song', 'Canción sin título'],
        ['Unknown Artist', 'Artista desconocido'],
        ['Independent Releases', 'Lanzamientos independientes'],
        ['Failed to load music catalog.', 'No se pudo cargar el catálogo musical.'],
        ['this album', 'este álbum'],
        ['Could not update metadata.', 'No se pudieron actualizar los metadatos.'],
        ['Could not create album.', 'No se pudo crear el álbum.'],
        ['Could not resolve link.', 'No se pudo resolver el enlace.'],
        ['Song metadata saved.', 'Metadatos de canción guardados.'],
        ['Failed to save song.', 'No se pudo guardar la canción.'],
        ['Test push notification sent to your phone!', '¡Notificación push de prueba enviada a tu celular!'],
        ['Could not reach Gemini test endpoint.', 'No se pudo conectar con la prueba de Gemini.'],
        ['Gemini test failed.', 'Falló la prueba de conexión Gemini.'],
        ['Benchmark failed', 'Falló la prueba de rendimiento'],
        ['Benchmark error.', 'Error en la prueba de rendimiento.'],
        ['Commutes now use your Saved Home as origin.', 'Los traslados ahora parten de tu Casa guardada.'],
        ['Could not switch origin to Home.', 'No se pudo cambiar el origen a Casa.'],
        ['GPS request sent to your phone via ntfy! Tap the notification on your phone.', '¡Solicitud GPS enviada a tu celular vía ntfy! Toca la notificación en tu teléfono.'],
        ['Could not ping phone via ntfy.', 'No se pudo enviar ping GPS al celular vía ntfy.'],
        ['Current Location', 'Ubicación Actual'],
        ['Saved Home', 'Casa Guardada'],
        ['Could not apply location.', 'No se pudo aplicar la ubicación.'],
        ['Could not update location.', 'No se pudo actualizar la ubicación.'],
        ['Could not read GPS.', 'No se pudo leer el GPS.'],
        ['Could not extract coordinates from that link.', 'No se pudieron extraer coordenadas de ese enlace.'],
        ['Could not load phone GPS webhook.', 'No se pudo cargar el webhook GPS del celular.'],
        ['Phone webhook token rotated.', 'Token del webhook del celular rotado.'],
        ['Could not rotate token.', 'No se pudo rotar el token.'],
        ['Error saving crisis log.', 'Error al guardar la bitácora de crisis.'],
        ['Could not generate practice.', 'No se pudo generar la práctica.'],
        ['Breaking down lyrics, vocabulary, and romanization...', 'Desglosando letra, vocabulario y romanización...'],
        ['Explain the lyrics meanings, romanization, grammar particles, idioms, and song code-switching.', 'Explica significados de la letra, romanización, partículas gramaticales, modismos y cambio de idioma.'],

        // --- Complete Server Responses & Error Translations ---
        ['HTTPS is required for all API requests.', 'Se requiere HTTPS para todas las peticiones a la API.'],
        ['HTTPS is required.', 'Se requiere conexión HTTPS.'],
        ['Invalid JSON payload.', 'Carga JSON inválida.'],
        ['Request payload exceeds maximum allowed size.', 'La carga de la petición excede el tamaño máximo permitido.'],
        ['Request body must be a valid JSON object.', 'El cuerpo de la petición debe ser un objeto JSON válido.'],
        ['Request body cannot be empty.', 'El cuerpo de la petición no puede estar vacío.'],
        ['Error verifying session.', 'Error al verificar la sesión.'],
        ['Your account is inactive or suspended. Contact the administrator.', 'Tu cuenta está inactiva o suspendida. Contacta al administrador.'],
        ['Read-only access: this account can only view the weekly summary.', 'Acceso de solo lectura: esta cuenta únicamente puede ver el resumen semanal.'],
        ['Invalid X-Idempotency-Key header.', 'Encabezado X-Idempotency-Key inválido.'],
        ['Idempotency key cannot be reused with different data.', 'No se puede reutilizar una llave de idempotencia con datos distintos.'],
        ['Request is already being processed. Please wait.', 'La petición ya se está procesando. Espera un momento.'],
        ['Duplicate submission detected. Avoid sending identical data repeatedly.', 'Envío duplicado detectado. Evita reenviar datos idénticos de forma repetida.'],
        ['Error generating verification code.', 'Error al generar el código de verificación.'],
        ['Could not send the verification email. You can register using your personal secret key in the validation field.', 'No se pudo enviar el correo de verificación. Puedes registrarte usando tu clave secreta personal en el campo de validación.'],
        ['Invalid email address.', 'Dirección de correo electrónico inválida.'],
        ['Enter the verification code or your personal secret key.', 'Ingresa el código de verificación o tu clave secreta personal.'],
        ['Error querying users.', 'Error al consultar usuarios en la base de datos.'],
        ['This email is already registered. Sign in or reset your password.', 'Este correo ya está registrado. Inicia sesión o restablece tu contraseña.'],
        ['Error registering user.', 'Error al registrar el usuario.'],
        ['Error processing password.', 'Error al procesar la contraseña.'],
        ['Error validating security code.', 'Error al validar el código de seguridad.'],
        ['Incorrect or expired verification code / secret key.', 'Código de verificación o clave secreta incorrectos o vencidos.'],
        ['Enter a valid email and password.', 'Ingresa un correo y contraseña válidos.'],
        ['Database query error.', 'Error al consultar la base de datos.'],
        ['Error generating verification challenge.', 'Error al generar el reto de verificación.'],
        ['Verification email service is temporarily unavailable.', 'El servicio de correo de verificación no está disponible temporalmente.'],
        ['Invalid or expired verification code.', 'Código de verificación inválido o vencido.'],
        ['Error validating verification code.', 'Error al validar el código de verificación.'],
        ['Account could not be verified.', 'No se pudo verificar la cuenta.'],
        ['Error processing request.', 'Error al procesar la solicitud.'],
        ['Error generating recovery link.', 'Error al generar el enlace de recuperación.'],
        ['Recovery email service is temporarily unavailable.', 'El servicio de correo de recuperación no está disponible temporalmente.'],
        ['Invalid recovery link.', 'Enlace de recuperación inválido.'],
        ['Error verifying recovery link.', 'Error al verificar el enlace de recuperación.'],
        ['The recovery link is invalid or has expired.', 'El enlace de recuperación es inválido o ha expirado.'],
        ['Could not update password.', 'No se pudo actualizar la contraseña.'],
        ['Error hashing the new password.', 'Error al cifrar la nueva contraseña.'],
        ['Error loading psychiatrist accounts.', 'Error al cargar las cuentas de psiquiatra.'],
        ['Enter a valid psychiatrist email (different from owner email).', 'Ingresa un correo de psiquiatra válido (distinto al del propietario).'],
        ['Error saving psychiatrist account.', 'Error al guardar la cuenta de psiquiatra.'],
        ['Error hashing password.', 'Error al cifrar la contraseña.'],
        ['Invalid ID.', 'ID inválido.'],
        ['Invalid account status. Allowed: activo, inactivo, suspendido.', 'Estado de cuenta inválido. Permitidos: activo, inactivo, suspendido.'],
        ['Error updating account status.', 'Error al actualizar el estado de la cuenta.'],
        ['Account not found.', 'Cuenta no encontrada.'],
        ['Error deleting account.', 'Error al eliminar la cuenta.'],
        ['Invalid date (expected YYYY-MM-DD).', 'Fecha inválida (se esperaba YYYY-MM-DD).'],
        ['Invalid time of day.', 'Bloque del día inválido.'],
        ['Invalid mood value.', 'Valor de estado de ánimo inválido.'],
        ['Invalid hex color.', 'Código de color hexadecimal inválido.'],
        ['Error updating record.', 'Error al actualizar el registro.'],
        ['Record updated successfully You were still within the edit window.', 'Registro actualizado correctamente. Aún estabas dentro de la ventana de edición.'],
        ['The time window to edit this time of day has already expired.', 'La ventana de tiempo para editar este bloque ya expiró.'],
        ['Error saving to database.', 'Error al guardar en la base de datos.'],
        ['Mood saved successfully.', 'Estado de ánimo guardado correctamente.'],
        ['Invalid sleep entry type.', 'Tipo de registro de sueño inválido.'],
        ['Invalid bedtime format (expected HH:MM).', 'Formato de hora de dormir inválido (se esperaba HH:MM).'],
        ['Invalid wake-up time format (expected HH:MM).', 'Formato de hora de despertar inválido (se esperaba HH:MM).'],
        ['Desvelo reason note cannot exceed 500 characters.', 'La nota del motivo de desvelo no puede exceder 500 caracteres.'],
        ['Invalid sleep quality.', 'Calidad de sueño inválida.'],
        ['Sleep hours must be between 0 and 24 for an all-nighter.', 'Las horas de sueño deben estar entre 0 y 24 para un desvelo total.'],
        ['Sleep hours must be a number between 0.1 and 24.', 'Las horas de sueño deben ser un número entre 0.1 y 24.'],
        ['Error saving sleep record.', 'Error al guardar el registro de sueño.'],
        ['All-nighter / desvelo log saved successfully (0 hrs · visible to psychiatrist).', 'Desvelo total guardado correctamente (0 hrs · visible para tu psiquiatra).'],
        ['Nap / siesta saved successfully.', 'Siesta guardada correctamente.'],
        ['Sleep & desvelo record saved successfully (visible to psychiatrist).', 'Registro de sueño y desvelo guardado (visible para tu psiquiatra).'],
        ['Sleep record saved successfully.', 'Registro de sueño guardado correctamente.'],
        ['Minimum normal sleep hours must be between 3 and 12.', 'El mínimo de horas para sueño normal debe estar entre 3 y 12.'],
        ['Invalid sleep record ID.', 'ID de registro de sueño inválido.'],
        ['Sleep record not found.', 'Registro de sueño no encontrado.'],
        ['Invalid sleep quality or entry type.', 'Calidad o tipo de registro de sueño inválido.'],
        ['Error updating sleep record.', 'Error al actualizar el registro de sueño.'],
        ['Error deleting sleep record.', 'Error al eliminar el registro de sueño.'],
        ['Parameters begin and end are required (YYYY-MM-DD).', 'Los parámetros begin y end son obligatorios (YYYY-MM-DD).'],
        ['Invalid date format (expected YYYY-MM-DD).', 'Fecha inválida (formato esperado YYYY-MM-DD).'],
        ['Invalid time format (expected 24h HH:MM).', 'Hora inválida (formato HH:MM 24h).'],
        ['Invalid crisis type.', 'Tipo de crisis inválido.'],
        ['Intensity must be an integer between 1 and 5.', 'La intensidad debe ser un entero entre 1 y 5.'],
        ['Error saving crisis record.', 'Error al guardar el registro de crisis.'],
        ['Parameters begin and end must both be YYYY-MM-DD.', 'Los parámetros begin y end deben tener formato YYYY-MM-DD.'],
        ['Invalid date range.', 'Rango de fechas inválido.'],
        ['Error loading historical range from Google Drive.', 'Error al cargar el historial desde Google Drive.'],
        ['Invalid crisis record ID.', 'ID de registro de crisis inválido.'],
        ['Error deleting crisis record.', 'Error al eliminar el registro de crisis.'],
        ['Crisis record not found.', 'Registro de crisis no encontrado.'],
        ['Encrypted payload exceeds maximum allowed length.', 'La carga cifrada excede la longitud máxima permitida.'],
        ['This encrypted entry is already queued for your PC.', 'Esta entrada cifrada ya está en cola para tu PC.'],
        ['Text cannot be empty.', 'El texto no puede estar vacío.'],
        ['E2EE key mismatch: server JOURNAL_SECRET_KEY could not decrypt entry.', 'La llave E2EE no coincide: JOURNAL_SECRET_KEY del servidor no pudo descifrar la entrada.'],
        ['WORD_PASSWORD rejected by existing local Diario.docx; note was not written.', 'WORD_PASSWORD fue rechazada por el Diario.docx local; la nota no se escribió.'],
        ['Concurrent journal file write busy; please retry shortly.', 'Escritura concurrente de Diario.docx ocupada; reintenta en un momento.'],
        ['Error saving encrypted local Journal.', 'Error al guardar el Journal local cifrado.'],
        ['Local encrypted Diario.docx has not been created yet.', 'El archivo local cifrado Diario.docx aún no ha sido creado.'],
        ['Refusing to download unencrypted Journal file.', 'Descarga bloqueada: el archivo de Journal no está cifrado.'],
        ['Cannot mark a future journal date.', 'No se puede marcar una fecha futura en el diario.'],
        ['Error inspecting local Journal daily status.', 'Error al inspeccionar el estado diario del Diario local.'],
        ['Error verifying local Journal days.', 'Error al verificar los días del Diario local.'],
        ['Autonomous local journal is not active on this server.', 'El diario local autónomo no está activo en este servidor.'],
        ['Autonomous local journal is not active; use encrypted PC sync queue.', 'El diario local autónomo no está activo; usa la cola cifrada de sincronización con PC.'],
        ['All past days are already filled.', 'Todos los días anteriores ya están llenos.'],
        ['No journal file exists yet. Save your first entry or mark today as "Nothing to report." to start tracking.', 'Aún no existe un archivo de diario. Guarda tu primera nota o marca hoy como "Nothing to report." para iniciar el seguimiento.'],
        ['Entry payload cannot be empty.', 'El contenido de la entrada no puede estar vacío.'],
        ['Saved to local mirror; Google Drive upload scheduled for retry.', 'Guardado en copia local; subida a Google Drive programada para reintento.'],
        ['Concurrent English Notebook file write busy; please retry shortly.', 'Escritura concurrente del cuaderno de idiomas ocupada; reintenta en un momento.'],
        ['Error saving English Notebook entry on server.', 'Error al guardar la entrada del Cuaderno de Idiomas en el servidor.'],
        ['Error querying agenda from database.', 'Error al consultar la agenda en la base de datos.'],
        ['Error saving agenda activity.', 'Error al guardar la actividad en la agenda.'],
        ['Invalid activity ID.', 'ID de actividad inválido.'],
        ['Activity not found.', 'Actividad no encontrada.'],
        ['Error updating activity.', 'Error al actualizar la actividad.'],
        ['Invalid status (allowed: todo, in_progress, done, skipped).', 'Estado inválido (permitidos: todo, in_progress, done, skipped).'],
        ['Error updating activity status.', 'Error al actualizar el estado de la actividad.'],
        ['targetDate must use YYYY-MM-DD format.', 'targetDate debe usar formato YYYY-MM-DD.'],
        ['Invalid calendar targetDate.', 'Fecha targetDate del calendario inválida.'],
        ['Specify postponement days (non-zero integer -365..365) or targetDate (YYYY-MM-DD).', 'Especifica días a posponer (entero distinto de cero -365..365) o targetDate (YYYY-MM-DD).'],
        ['Error postponing activity.', 'Error al posponer la actividad.'],
        ['Error deleting activity.', 'Error al eliminar la actividad.'],
        ['Error loading settings.', 'Error al cargar la configuración.'],
        ['Error saving settings.', 'Error al guardar la configuración.'],
        ['Error loading academic & work planner.', 'Error al cargar el planificador académico y laboral.'],
        ['Error saving academic & work planner.', 'Error al guardar el planificador académico y laboral.'],
        ['Valid non-zero latitude/longitude, a Google Maps link with coordinates, or a street address (e.g. Margarita Maza de Juárez 924, Saltillo) is required.', 'Se requiere latitud/longitud válida no nula, un enlace de Google Maps con coordenadas o una dirección (ej. Margarita Maza de Juárez 924, Saltillo).'],
        ['Error updating location.', 'Error al actualizar la ubicación.'],
        ['Error generating phone GPS webhook token.', 'Error al generar el token webhook GPS del celular.'],
        ['Error rotating phone GPS webhook token.', 'Error al rotar el token webhook GPS del celular.'],
        ['Signed phone GPS token is required.', 'Se requiere un token GPS firmado del celular.'],
        ['Invalid or expired phone GPS token.', 'Token GPS del celular inválido o vencido.'],
        ['Phone GPS webhook token has been revoked or rotated.', 'El token webhook GPS del celular fue revocado o rotado.'],
        ['Valid non-zero lat and lng parameters are required (0, 0 is rejected).', 'Se requieren parámetros lat y lng válidos distintos de cero (0, 0 se rechaza).'],
        ['Error processing phone GPS webhook.', 'Error al procesar el webhook GPS del celular.'],
        ['Configure Phone Notifications (ntfy topic) in Settings first so Daily Hub can ping your phone.', 'Configura primero Notificaciones Móviles (tema ntfy) en Ajustes para enviar ping GPS al celular.'],
        ['Public Server URL could not be determined. Set it in Settings first.', 'No se pudo determinar la URL pública del servidor. Configúrala primero en Ajustes.'],
        ['Error syncing schedule to agenda.', 'Error al sincronizar el horario con la agenda.'],
        ['Error checking active reminders.', 'Error al comprobar los recordatorios activos.'],
        ['Invalid reminder key.', 'Clave de recordatorio inválida.'],
        ['Snooze minutes must be an integer between 1 and 240.', 'Los minutos de posposición deben ser un entero entre 1 y 240.'],
        ['Error updating reminder state.', 'Error al actualizar el estado del recordatorio.'],
        ['Invalid or expired reminder action token.', 'Token de acción de recordatorio inválido o vencido.'],
        ['Account not authorized for this action.', 'Cuenta no autorizada para esta acción.'],
        ['Error applying reminder action.', 'Error al aplicar la acción del recordatorio.'],
        ['Error loading English music catalog.', 'Error al cargar el catálogo musical.'],
        ['Error saving song to music catalog.', 'Error al guardar la canción en el catálogo musical.'],
        ['Invalid song ID.', 'ID de canción inválido.'],
        ['Song not found.', 'Canción no encontrada.'],
        ['Error updating song metadata.', 'Error al actualizar los metadatos de la canción.'],
        ['Unsupported study status.', 'Estado de estudio no compatible.'],
        ['Nothing to update.', 'No hay campos para actualizar.'],
        ['Error updating song study state.', 'Error al actualizar el estado de estudio de la canción.'],
        ['Error syncing song metadata.', 'Error al sincronizar los metadatos de la canción.'],
        ['Error deleting song.', 'Error al eliminar la canción.'],
        ['PC bridge authentication secret is not configured.', 'El secreto de autenticación del puente PC no está configurado.'],
        ['Invalid or expired PC bridge signature.', 'Firma del puente PC inválida o vencida.'],
        ['PC bridge HMAC verification failed.', 'Falló la verificación HMAC del puente PC.'],
        ['Invalid E2EE encryptedRequest payload.', 'Carga cifrada encryptedRequest inválida.'],
        ['Invalid job ID.', 'ID de tarea inválido.'],
        ['PC job expired or not found.', 'Tarea PC expirada o no encontrada.'],
        ['Invalid encryptedResult payload.', 'Carga cifrada encryptedResult inválida.'],
        ['PC job expired.', 'La tarea PC ha expirado.'],
        ['Error resolving song lyrics autonomously.', 'Error al resolver la letra de forma autónoma.'],
        ['This song does not have a valid YouTube or YouTube Music link yet.', 'Esta canción aún no tiene un enlace válido de YouTube o YouTube Music.'],
        ['Error extracting song lyrics.', 'Error al extraer la letra de la canción.'],
        ['Invalid artist ID.', 'ID de artista inválido.'],
        ['Artist name is required.', 'El nombre del artista es obligatorio.'],
        ['Artist not found.', 'Artista no encontrado.'],
        ['Another artist with that name already exists in your catalog.', 'Ya existe otro artista con ese nombre en tu catálogo.'],
        ['Error updating artist.', 'Error al actualizar el artista.'],
        ['Invalid album ID.', 'ID de álbum inválido.'],
        ['Album title is required.', 'El título del álbum es obligatorio.'],
        ['Album not found.', 'Álbum no encontrado.'],
        ['Error updating album.', 'Error al actualizar el álbum.'],
        ['Album / Mini Album title is required (max 180 characters).', 'El título del Álbum / Mini Álbum es obligatorio (máx. 180 caracteres).'],
        ['Error saving album to catalog.', 'Error al guardar el álbum en el catálogo.'],
        ['Error deleting album.', 'Error al eliminar el álbum.'],
        ['Error loading language registry.', 'Error al cargar el catálogo de idiomas.'],
        ['Error loading AI language learning memory.', 'Error al cargar la memoria de aprendizaje IA.'],
        ['Error updating AI language learning memory.', 'Error al actualizar la memoria de aprendizaje IA.'],
        ['Provide Korean or Japanese text or mixed lyrics to romanize.', 'Proporciona texto en coreano, japonés o letra mixta para romanizar.'],
        ['Paste lyrics, a phrase, or a language question to analyze.', 'Pega una letra, frase o pregunta de idioma para analizar.'],
        ['Lyrics text cannot exceed 10,000 characters.', 'El texto no puede exceder 10,000 caracteres.'],
        ['Error running language & lyrics analysis.', 'Error al ejecutar el análisis de idioma y letra.'],
        ['Error testing Gemini connection.', 'Error al probar la conexión con Gemini.'],
        ['Enter a word, phrase, or lyric line to translate.', 'Ingresa una palabra, frase o verso para traducir.'],
        ['Translation text cannot exceed 4,000 characters.', 'El texto a traducir no puede exceder 4,000 caracteres.'],
        ['Error running translator.', 'Error al ejecutar el traductor.'],
        ['Provide song lyrics to translate to Spanish.', 'Proporciona la letra de la canción para traducir al español.'],
        ['Lyrics cannot exceed 12,000 characters.', 'La letra no puede exceder 12,000 caracteres.'],
        ['Error translating song lyrics.', 'Error al traducir la letra de la canción.'],
        ['Error loading study lessons.', 'Error al cargar las lecciones de estudio.'],
        ['Error toggling language learning state.', 'Error al cambiar el estado del curso de idiomas.'],
        ['Error recording Word study activity.', 'Error al registrar la actividad de estudio Word.'],
        ['Invalid lesson ID.', 'ID de lección inválido.'],
        ['Lesson not found.', 'Lección no encontrada.'],
        ['Error generating practical lesson.', 'Error al generar la lección práctica.'],
        ['You have not opened or practiced this lesson content in your Word document yet (minimum 10-15 min).', 'Aún no has abierto ni practicado el contenido de esta lección en tu documento Word (mínimo 10-15 min).'],
        ['Error updating lesson completion.', 'Error al actualizar el progreso de la lección.'],
        ['Provide both target phrase and microphone spoken transcript.', 'Proporciona tanto la frase objetivo como la transcripción del micrófono.'],
        ['Error evaluating pronunciation.', 'Error al evaluar la pronunciación.'],
        ['Failed to load version history.', 'No se pudo cargar el historial de versiones.'],
        ['API endpoint not found.', 'Endpoint de API no encontrado.'],
        ['An internal server error occurred.', 'Ocurrió un error interno en el servidor.'],
        ['Too many requests. Please slow down and try again later.', 'Demasiadas peticiones. Reduce el ritmo e intenta de nuevo más tarde.'],
        ['Too many requests to the server. Please slow down briefly.', 'Demasiadas peticiones al servidor. Reduce el ritmo brevemente.'],
        ['Activity postponed successfully.', 'Actividad pospuesta correctamente.'],
        ['Error reading study notebook.', 'Error al leer el cuaderno de estudio.'],
        ['Personal journal files cannot be synced to the isolated Study Word Drive (Drive 2).', 'Los archivos del diario personal no pueden sincronizarse al Drive aislado de Estudio (Drive 2).'],
        ['Invalid or oversized Word payload.', 'Carga de Word inválida o demasiado grande.'],
        ['Payload is not a valid .docx ZIP container.', 'La carga no es un contenedor ZIP .docx válido.'],
        ['rclone.conf not found on local host; on server it uploads automatically via RCLONE_CONF_B64.', 'rclone.conf no encontrado en entorno local; en servidor se sube automáticamente con RCLONE_CONF_B64.'],
        ['Google Drive upload could not be verified with matching byte size.', 'La subida a Google Drive no pudo verificarse con el mismo tamaño en bytes.'],
        ['rclone.conf not available on this server.', 'rclone.conf no disponible en este servidor.'],
        ['Remote notebook exceeds the 12 MB sync limit.', 'El cuaderno remoto excede el límite de sincronización de 12 MB.'],
        ['Downloaded file is not a valid .docx container.', 'El archivo descargado no es un contenedor .docx válido.'],
        ['Could not read the language notebook from Google Drive.', 'No se pudo leer el cuaderno de idiomas desde Google Drive.'],
        ['Cloud lyrics lookup timed out.', 'Se agotó el tiempo al buscar la letra en la nube.'],
        ['This song does not have a valid YouTube / YouTube Music link and was not found in the Drive Word notebook.', 'Esta canción no tiene un enlace válido de YouTube / YouTube Music y tampoco se encontró en el cuaderno Word de Drive.'],
        ['🇰🇷 Korean Symbols Practice', '🇰🇷 Práctica Símbolos Coreano'],
        ['🔤 Alphabets & Rules + AI', '🔤 Alfabetos y Reglas + IA'],
        ['Practice Korean vowels, consonants, Batchim, and syllable blocks', 'Practica vocales, consonantes, batchim y armado de bloques en coreano'],
        ['Generate each language alphabet, sounds, and composition rules with AI and save to your notebook', 'Genera con IA el alfabeto, sonidos y reglas de composición de cada idioma y guárdalo en tu cuaderno'],
        ['🇰🇷 Korean Symbols Practice (Hangul Jamo, Batchim & Syllable Builder)', '🇰🇷 Práctica de Símbolos Coreanos (Hangul Jamo, Batchim y Armado de Sílabas)'],
        ['Open the Word notebook viewer filtered to the Korean section', 'Abrir el visor del cuaderno Word filtrado en el apartado de Coreano'],
        ['Save full Korean alphabet and composition rules into Notes and Word Notebook', 'Guardar el alfabeto coreano completo y reglas de composición en Notas y Cuaderno Word'],
        ['Listen to Korean pronunciation (ko-KR)', 'Escuchar pronunciación coreana (ko-KR)'],
        ['Send this syllable or word to the form to save it in your glossary', 'Pasar esta sílaba o palabra al formulario para guardarla en tu glosario'],
        ['View alphabets and notes for this language in the Word notebook', 'Ver los alfabetos y notas de este idioma en el cuaderno Word'],
        ['Generate sound table and composition rules with AI', 'Generar tabla de sonidos y reglas de composición con IA'],
        ['Save the current guide into the Notes and Alphabets section in Word', 'Guardar la guía actual en el apartado de Notas y Alfabetos del Word'],
        ['Automatically save to your Word notebook when generated with AI', 'Guardar automáticamente en tu cuaderno Word al generar con IA'],
        ['Filter the entire notebook by language section', 'Filtrar todo el cuaderno por apartado de idioma'],
        ['Language displayed inside song lyrics', 'Idioma mostrado dentro de la letra de las canciones'],
        ['6. Alphabets & Rules', '6. Alfabetos y Reglas'],
        ['🌍 All Language Sections', '🌍 Todos los Apartados por Idioma'],
        ['🇯🇵 Japanese', '🇯🇵 Japonés'],
        ['🎵 Lyrics: All Languages', '🎵 Letra: Todos los Idiomas'],
        ['🌍 All', '🌍 Todos'],
        ['✨ Generate Alphabet & Rules', '✨ Generar Alfabeto y Reglas'],
        ['💾 Save to Notes & Word Notebook', '💾 Guardar en Notas y Cuaderno Word'],
        ['☁️ Auto-save when generated', '☁️ Auto-guardar al generar'],
        ['📖 View Korean Section', '📖 Ver Apartado Coreano'],
        ['💾 Save Alphabet to Notes & Word', '💾 Guardar Alfabeto en Notas y Word'],
        ['📖 View in Word Notebook', '📖 Ver en Cuaderno Word'],
        ['Error loading alphabet & composition guide.', 'Error al cargar la guía de alfabeto y composición.'],
        ['Error generating AI alphabet & composition guide.', 'Error al generar la guía IA de alfabeto y composición.'],
        ['🌐 Detect', '🌐 Detectar'],
        ['Detect source language automatically', 'Detectar idioma origen automáticamente'],
        ['Translate from Korean', 'Traducir desde Coreano'],
        ['Translate from Japanese', 'Traducir desde Japonés'],
        ['Translate from English (always to Spanish)', 'Traducir desde Inglés (siempre al español)'],
        ['Translate to Spanish', 'Traducir a Español'],
        ['Translate to English', 'Traducir a Inglés'],
        ['⚡ Instant Local', '⚡ Local Instantáneo'],
        ['📜 Korean Alphabet (Read-Only · Drive)', '📜 Alfabeto Coreano (Solo Vista · Drive)'],
        ['🔍 Symbol Comparator (No Save)', '🔍 Comparador de Símbolos (Sin Guardar)'],
        ['View Korean alphabet and rules in read-only mode matching your Google Drive Korean Practice notes', 'Ver el alfabeto coreano y sus reglas en modo solo lectura como tus notas de Korean Practice en Google Drive'],
        ['Compare Korean symbols you type to identify which symbol it is and how it sounds without saving anything', 'Comparar símbolos coreanos que escribas para saber cuál es y cómo suena sin guardar nada'],
        ['📜 Korean Alphabet Guide (Read-Only · Drive Korean Practice)', '📜 Guía del Alfabeto Coreano (Solo Vista · Drive Korean Practice)'],
        ['👁️ Read-Only · No Save', '👁️ Solo Vista · Sin Guardar'],
        ['📂 Open Korean Practice (Drive)', '📂 Abrir Korean Practice (Drive)'],
        ['Open Korean Practice folder in Google Drive (backup account)', 'Abrir carpeta Korean Practice en Google Drive (cuenta de respaldos)'],
        ['🔄 Sync Drive', '🔄 Sincronizar Drive'],
        ['Check updates in read-only mode from your Korean Practice Google Drive folder', 'Consultar cambios en modo solo lectura desde tu carpeta Korean Practice de Google Drive'],
        ['🔍 Compare Symbols', '🔍 Comparar Símbolos'],
        ['Open interactive symbol comparator without saving anything', 'Abrir comparador interactivo de símbolos sin guardar nada'],
        ['Search Korean symbol, romanization, sound, or rule', 'Buscar símbolo coreano, romanización, sonido o regla'],
        ['🔍 Korean Symbol Comparator (No Save · Linked to Drive)', '🔍 Comparador de Símbolos Coreanos (Sin Guardar · Vinculado a Drive)'],
        ['🔒 No Save (0 writes)', '🔒 Sin Guardar (0 escrituras)'],
        ['Open Korean Practice notes in Google Drive', 'Abrir notas de Korean Practice en Google Drive'],
        ['📜 View Alphabet (Read-Only)', '📜 Ver Alfabeto (Solo Vista)'],
        ['Return to full Korean alphabet read-only view', 'Volver a la vista completa del alfabeto coreano'],
        ['Symbol, syllable, or word to identify *', 'Símbolo, sílaba o palabra a identificar *'],
        ['Clear comparator inputs', 'Limpiar campos del comparador'],
        ['Compare against another symbol (optional)', 'Comparar contra otro símbolo (opcional)'],
        ['Listen to second symbol pronunciation (ko-KR)', 'Escuchar pronunciación del segundo símbolo (ko-KR)'],
        ['Frequent confusable pairs to compare:', 'Pares frecuentes para comparar:'],
        ['⌨️ Virtual Hangul Keypad (tap symbols if on PC without Korean keyboard)', '⌨️ Teclado Virtual Hangul (toca símbolos si estás en PC sin teclado coreano)'],
        ['Compare this symbol in zero-save comparator', 'Comparar este símbolo sin guardar nada'],
        ['Click to hear and inspect in comparator (no save)', 'Haz clic para escuchar y comparar sin guardar nada'],

        // --- ITS Course Modal, Custom Campuses & Interactive Mini-Map Picker ---
        ['+ Add Class', '+ Agregar Clase'],
        ['Add a new ITS class to this semester', 'Agregar una nueva materia ITS a este semestre'],
        ['Click 📍 Pin on Map on any ITS campus to adjust its exact coordinates interactively on the map without typing latitude or longitude.', 'Presiona 📍 Fijar en Mapa en cualquier campus ITS para ajustar su ubicación exacta de forma interactiva sin escribir latitud ni longitud.'],
        ['📍 Company Location (Map Pin for Driving Traffic Route)', '📍 Ubicación de la Empresa (Pin en Mapa para Ruta y Tráfico)'],
        ['⚠️ Pin not set yet', '⚠️ Pin sin fijar aún'],
        ['🗺️ Choose on Map', '🗺️ Elegir en el Mapa'],
        ['Choose Residencias company location on interactive map', 'Elegir ubicación de la empresa de Residencias en el mapa interactivo'],
        ['🗺️ Open Maps', '🗺️ Abrir Mapa'],
        ['📍 Workplace Location (Map Pin for Driving Traffic Route)', '📍 Ubicación del Trabajo (Pin en Mapa para Ruta y Tráfico)'],
        ['Choose workplace location on interactive map', 'Elegir ubicación del trabajo en el mapa interactivo'],
        ['Pick your Home on the interactive map or enter your Saltillo street address, without typing latitude or longitude.', 'Elige tu Casa en el mapa interactivo o ingresa tu dirección en Saltillo, sin escribir latitud ni longitud.'],
        ['🗺️ Choose Home on Map', '🗺️ Elegir Casa en el Mapa'],
        ['Choose Home location on interactive map', 'Elegir ubicación de Casa en el mapa interactivo'],
        ['Drag card to move', 'Arrastra la tarjeta para moverla'],
        ['🗺️ Choose on Interactive Map', '🗺️ Elegir en Mapa Interactivo'],
        ['Open interactive mini map to pick exact pin', 'Abrir mini mapa interactivo para fijar el pin exacto'],
        ['🗺️ Select Location on Map', '🗺️ Seleccionar Ubicación en el Mapa'],
        ['📍 Location', '📍 Ubicación'],
        ['Search street, neighborhood, company, or ITS campus in Saltillo...', 'Buscar calle, colonia, empresa o campus ITS en Saltillo...'],
        ['🔍 Search', '🔍 Buscar'],
        ['Search address or place in Saltillo', 'Buscar dirección o lugar en Saltillo'],
        ['📍 Use My GPS', '📍 Usar mi GPS'],
        ['Center map on my current device GPS', 'Centrar el mapa en el GPS actual de mi dispositivo'],
        ['Quick map landmarks', 'Accesos rápidos del mapa'],
        ['Interactive street map to click or drag and place location pin', 'Mapa interactivo para arrastrar o tocar y colocar el pin exacto'],
        ['Selected location pin', 'Pin de ubicación seleccionada'],
        ['Zoom in', 'Acercar mapa'],
        ['Zoom out', 'Alejar mapa'],
        ['Center map on pin', 'Centrar mapa en el pin'],
        ['Center map on selected pin', 'Centrar el mapa en el pin seleccionado'],
        ['Drag the map or tap any spot to move the pin', 'Arrastra el mapa o toca cualquier punto para mover el pin'],
        ['Move or tap on the map to choose a location.', 'Mueve o toca en el mapa para elegir una ubicación.'],
        ['Reference / Place Name (optional):', 'Referencia / Nombre del lugar (opcional):'],
        ['e.g. Mi Casa, Edif. Sistemas R, Planta Norte...', 'ej. Mi Casa, Edif. Sistemas R, Planta Norte...'],
        ['↺ Restore Official Croquis', '↺ Restaurar Croquis Oficial'],
        ['Restore official TecNM Saltillo croquis coordinates', 'Restaurar coordenadas oficiales del croquis TecNM Saltillo'],
        ['✅ Confirm This Location', '✅ Confirmar esta Ubicación'],
        ['📍 Pin on Map', '📍 Fijar en Mapa'],
        ['↺ Restore', '↺ Restaurar'],
        ['📐 Official Croquis', '📐 Croquis Oficial'],
        ['📍 Custom Pin', '📍 Pin Personalizado'],
        ['Map layer', 'Capa del mapa'],
        ['🗺️ Streets', '🗺️ Calles'],
        ['Show street map view', 'Mostrar vista de calles'],
        ['🛰️ Satellite', '🛰️ Satélite'],
        ['Show satellite imagery view', 'Mostrar vista satelital'],
        ['🏫 Campuses, Buildings & Classrooms', '🏫 Campus, Edificios y Salones'],
        ['Add, rename, remove, or pin your campuses/buildings on the map and assign custom classrooms to each location.', 'Agrega, renombra, elimina o fija tus campus/edificios en el mapa y asigna salones personalizados a cada lugar.'],
        ['+ Add Campus / Building', '+ Agregar Campus / Edificio'],
        ['Add a new campus or building with custom map location and classrooms', 'Agregar un nuevo campus o edificio con ubicación en el mapa y salones personalizados'],
        ['🏫 Add / Edit Campus or Building', '🏫 Agregar / Editar Campus o Edificio'],
        ['Place Name *', 'Nombre del lugar *'],
        ['e.g. ITS Campus Miravalle, Building 78 Systems', 'ej. ITS Campus Miravalle, Edificio 78 Sistemas'],
        ['Code / Building (optional)', 'Código / Edificio (opcional)'],
        ['e.g. CTO-003, Bldg. 78', 'ej. CTO-003, Edif. 78'],
        ['Map Location:', 'Ubicación en el mapa:'],
        ['No location selected yet.', 'Aún no hay ubicación seleccionada.'],
        ['📍 Pick Location on Map', '📍 Fijar ubicación en el mapa'],
        ['Pick this place exact pin on the interactive map', 'Fijar el pin exacto de este lugar en el mapa interactivo'],
        ['Classrooms at this location:', 'Salones del lugar:'],
        ['Type a room e.g. N11, R14, LC3 and press Enter or + Add', 'Escribe un salón ej. N11, R14, LC3 y presiona Enter o + Agregar'],
        ['+ Add Room', '+ Agregar Salón'],
        ['Add classroom tag to this location', 'Agregar etiqueta de salón a este lugar'],
        ['Save Location', 'Guardar Lugar'],
        ['✏️ Edit', '✏️ Editar'],
        ['🗺️ View on Map', '🗺️ Ver en Mapa'],
        ['🗑️ Delete', '🗑️ Borrar'],
        ['Sleep Rules & Alert', 'Reglas y Alerta de Sueño'],
        ['ITS Schedule & Commute', 'Horario ITS y Traslado'],
        ['View Notebook (Read-Only)', 'Ver Cuaderno (Solo Lectura)'],
        ['Private Key', 'Llave Privada'],
        ['Secure', 'Seguro'],
        ['Previous', 'Anterior'],
        ['Next', 'Siguiente'],
        ['View on Map', 'Ver en Mapa'],
        ['Configure sleep rules and morning reminder', 'Configurar reglas de sueño y recordatorio matutino'],
        ['Open Weekly Summary', 'Abrir Resumen Semanal'],
        ['Open ITS Schedule & Commute', 'Abrir Horario ITS y Traslado'],
        ['Open Visual Guide', 'Abrir Guía Visual'],
        ['Edit campus or building', 'Editar campus o edificio'],
        ['View location on Google Maps', 'Ver ubicación en Google Maps'],
        ['Delete campus or building', 'Borrar campus o edificio'],

        // --- Configurable Crisis Episode Types Modal ---
        ['⚙️ Edit Types', '⚙️ Editar tipos'],
        ['Manage crisis episode types', 'Administrar tipos de episodio de crisis'],
        ['⚙️ Manage Crisis Episode Types', '⚙️ Administrar Tipos de Episodio de Crisis'],
        ['Add, rename, or remove episode types. "Other" always stays available at the end (max 25 types).', 'Agrega, edita o elimina tipos de episodio. "Otro" siempre se mantiene disponible al final (máx. 25 tipos).'],
        ['New episode type (e.g. Sensory Overload)', 'Nuevo tipo de episodio (ej. Sobrecarga sensorial)'],
        ['Emoji or icon (optional)', 'Emoji o ícono (opcional)'],
        ['Episode type name', 'Nombre del tipo de episodio'],
        ['Crisis episode types updated.', 'Tipos de episodio de crisis actualizados.'],
        ['At least 1 crisis episode type is required.', 'Se requiere al menos 1 tipo de episodio de crisis.'],
        ['An episode type with that name already exists.', 'Ya existe un tipo de episodio con ese nombre.'],
        ['Episode type name must be 2 to 60 characters.', 'El nombre del tipo de episodio debe tener entre 2 y 60 caracteres.'],
        ['"Other" is already reserved at the end of the list.', '"Otro" ya está reservado al final de la lista.'],
        ['Maximum 25 crisis episode types allowed.', 'Se permiten máximo 25 tipos de episodio de crisis.'],
        ['At least 1 valid crisis episode type (2-60 chars) is required.', 'Se requiere al menos 1 tipo de episodio válido (2 a 60 caracteres).'],
        ['Crisis episode types must be an array.', 'Los tipos de episodio de crisis deben ser una lista.'],
        ['Could not update crisis episode types.', 'No se pudieron actualizar los tipos de episodio de crisis.'],
        ['Auto-translated on save', 'Traducción automática al guardar'],
        ['Optional translation in the other language', 'Traducción opcional en el otro idioma'],
        ['E2EE key mismatch or integrity check failed for journal entry.', 'La llave E2EE no coincide o falló la verificación de integridad de la nota del diario.'],

        // --- Journal Encrypted Download (.docx) ---
        ['Download Journal (.docx)', 'Descargar Diario (.docx)'],
        ['📥 Download Journal (.docx)', '📥 Descargar Diario (.docx)'],
        ['Download your encrypted Journal and decrypt it on this device as Word (.docx)', 'Descargar tu Diario cifrado y descifrarlo en este dispositivo como Word (.docx)'],
        ['Journal download password (.docx salted E2EE):', 'Contraseña de descarga del Diario (.docx cifrado con salt):'],
        ['Password (8–128 characters)', 'Contraseña (8–128 caracteres)'],
        ['Save password', 'Guardar contraseña'],
        ['Save encrypted download password on the server', 'Guardar contraseña de descarga cifrada en el servidor'],
        ['Clear password', 'Borrar contraseña'],
        ['Remove configured download password', 'Quitar contraseña de descarga configurada'],
        ['Protects Diario.docx downloads with an extra salted E2EE layer (8–128 chars) and decrypts only on your device.', 'Protege las descargas de Diario.docx con capa E2EE adicional con salt (8–128 caracteres) y se descifra solo en tu dispositivo.'],
        ['Configured', 'Configurada'],
        ['Not configured', 'Sin configurar'],
        ['Enter your download password to receive your salted-E2EE Journal and decrypt it locally on this device as Word (.docx).', 'Ingresa tu contraseña de descarga para recibir tu Diario cifrado con salt y descifrarlo localmente en este dispositivo como Word (.docx).'],
        ['Download password (8–128 chars):', 'Contraseña de descarga (8–128 caracteres):'],
        ['Change configured password', 'Cambiar contraseña configurada'],
        ['← Use current password', '← Usar contraseña actual'],
        ['8–128 characters', '8–128 caracteres'],
        ['Confirm password:', 'Confirmar contraseña:'],
        ['Repeat the password', 'Repite la contraseña'],
        ['Save this password for future downloads', 'Guardar esta contraseña para futuras descargas'],
        ['📥 Decrypt & Download (.docx)', '📥 Descifrar y Descargar (.docx)'],
        ['Enter your configured download password:', 'Ingresa tu contraseña configurada:'],
        ['Your password stays in this browser to decrypt Diario.docx locally after receiving it salted-E2EE encrypted from the server.', 'Tu contraseña permanece en este navegador para descifrar Diario.docx localmente tras recibirlo cifrado con salt desde el servidor.'],
        ['New configured password (8–128 characters):', 'Nueva contraseña configurada (8–128 caracteres):'],
        ['Enter and confirm your new download password. It will update your saved setting and decrypt the downloaded Diario.docx.', 'Ingresa y confirma tu nueva contraseña de descarga. Se actualizará en tus ajustes y descifrará el Diario.docx descargado.'],
        ['New download password (8–128 characters):', 'Nueva contraseña de descarga (8–128 caracteres):'],
        ['Choose a password (8–128 characters) to encrypt Diario.docx with salt in transit and decrypt it on this device.', 'Elige una contraseña (8–128 caracteres) para cifrar Diario.docx con salt en tránsito y descifrarlo en este dispositivo.'],
        ['Journal download password must be 8–128 characters without control characters.', 'La contraseña de descarga del Diario debe tener entre 8 y 128 caracteres sin caracteres de control.'],
        ['Journal download password saved securely.', 'Contraseña de descarga del Diario guardada de forma segura.'],
        ['Error saving download password.', 'Error al guardar la contraseña de descarga.'],
        ['Remove Download Password?', '¿Borrar contraseña de descarga?'],
        ['Remove the saved journal download password from your account? Next time you download Diario.docx you will be asked to enter one.', '¿Quitar la contraseña de descarga del Diario guardada en tu cuenta? La próxima vez que descargues Diario.docx se te pedirá una.'],
        ['Journal download password removed.', 'Contraseña de descarga del Diario eliminada.'],
        ['Error removing download password.', 'Error al eliminar la contraseña de descarga.'],
        ['Clearing...', 'Borrando...'],
        ['Update Download Password?', '¿Actualizar contraseña de descarga?'],
        ['Replace your saved journal download password with this new one and download Diario.docx?', '¿Reemplazar tu contraseña de descarga guardada por esta nueva y descargar Diario.docx?'],
        ['Update & Download', 'Actualizar y Descargar'],
        ['No download password saved yet. Enter a new password below.', 'Aún no hay contraseña guardada. Ingresa una nueva abajo.'],
        ['Could not download encrypted journal.', 'No se pudo descargar el diario cifrado.'],
        ['Decrypting...', 'Descifrando...'],
        ['Incorrect password: HMAC verification failed and no file was downloaded.', 'Contraseña incorrecta: la verificación HMAC falló y no se descargó ningún archivo.'],
        ['Could not decrypt journal file with that password.', 'No se pudo descifrar el archivo del diario con esa contraseña.'],
        ['Decrypted file is not a valid Word (.docx) document.', 'El archivo descifrado no es un documento Word (.docx) válido.'],
        ['Configure or enter a download password first.', 'Configura o ingresa primero una contraseña de descarga.'],
        ['Download password must be between 8 and 128 characters.', 'La contraseña de descarga debe tener entre 8 y 128 caracteres.'],
        ['👤 Personal Agenda', '👤 Agenda Personal'],
        ['School / University', 'Escuela / Universidad'],
        ['Morning · Afternoon · Night', 'Mañana · Tarde · Noche'],
        ['Classes, exams & academic tasks', 'Clases, exámenes y tareas académicas'],
        ['No personal activities in this block', 'Sin actividades personales en este bloque'],
        ['No university activities for this day', 'Sin actividades escolares para este día'],
        ['Add school activity', 'Agregar actividad escolar'],
        ['Drag to another day', 'Arrastrar a otro día'],
        ['Drag to reorder or move to another day', 'Arrastrar para reordenar o mover a otro día'],
        ['Same day', 'Mismo día'],
        ['Neighbor tasks have no free minute between them; inclusive range allowed.', 'Las tareas vecinas no tienen minuto libre intermedio; se permite rango inclusivo.'],
        ['🕒 Confirm New Time', '🕒 Confirmar nueva hora'],
        ['New time:', 'Nueva hora:'],
        ['Personal time block:', 'Bloque personal:'],
        ['Confirm Change', 'Confirmar cambio'],
        ['Cannot move an activity to an earlier date.', 'No puedes mover una actividad hacia una fecha anterior.'],
        ['Drop this activity inside its matching section or on the calendar.', 'Suelta esta actividad dentro de su sección correspondiente o en el calendario.'],
        ['Choose a valid time (HH:MM).', 'Elige una hora válida (HH:MM).'],
        ['Activity rescheduled!', '¡Actividad reagendada!'],
        ['Failed to reschedule activity', 'No se pudo reagendar la actividad'],

        // --- Course Pause/Average, 1h In-Progress & Smart Commute Settings ---
        ['Pause reminders for this class', 'Pausar recordatorios de esta clase'],
        ['Course completed / passed', 'Materia completada / aprobada'],
        ['Final Average / Grade (0–100):', 'Promedio / Calificación final (0–100):'],
        ['Optional, e.g. 95 or 98.5', 'Opcional, ej. 95 o 98.5'],
        ['🔕 Reminders paused', '🔕 Avisos pausados'],
        ['✅ Completed / Passed', '✅ Completada / Aprobada'],
        ['🔔 Resume alerts', '🔔 Reanudar avisos'],
        ['🔕 Pause alerts', '🔕 Pausar avisos'],
        ['OK / Dismiss', 'OK / Ocultar'],
        ['⚙️ Configure smart alerts in Settings', '⚙️ Configurar alertas inteligentes en Ajustes'],
        ['Open Smart Commute Notification rules in Settings', 'Abrir reglas de Notificaciones Inteligentes de Traslado en Ajustes'],
        ['📍 Smart Commute Notifications (Google Maps / GPS)', '📍 Notificaciones Inteligentes de Traslado (Google Maps / GPS)'],
        ['Extra minutes added to Google Maps drive time (At Home or Away):', 'Minutos extra sumados al trayecto de Google Maps (En Casa o Lejos):'],
        ['Default 30 min. First alert fires at (Maps drive time + extra minutes) before class.', 'Predeterminado 30 min. El primer aviso se envía a (tiempo de Maps + minutos extra) antes de clase.'],
        ['Repeat alert every (min) when At Home or Away:', 'Repetir aviso cada (min) cuando estás en Casa o Lejos:'],
        ['Default 5 min (e.g. 41, 36, 31, 26, 21, 16, 11, 6, 1) until you tap OK.', 'Predeterminado 5 min (ej. 41, 36, 31, 26, 21, 16, 11, 6, 1) hasta que presiones OK.'],
        ['Alerts when near / inside class radius (min before):', 'Avisos cuando estás cerca / dentro del radio de la clase (min antes):'],
        ['Comma-separated minutes before class (default: 20, 15, 10) until you tap OK.', 'Minutos antes de clase separados por coma (predeterminado: 20, 15, 10) hasta presionar OK.'],
        ['Default 0.5 km around your Home or Campus/Workplace pin.', 'Predeterminado 0.5 km alrededor de tu pin de Casa o Campus/Trabajo.'],
        ['Smart commute extra buffer minutes must be an integer between 5 and 120.', 'Los minutos extra de traslado deben ser un entero entre 5 y 120.'],
        ['Smart commute repeat interval must be an integer between 1 and 30 minutes.', 'El intervalo de repetición de traslado debe ser un entero entre 1 y 30 minutos.'],
        ['Near-campus alert minutes must be a list of positive integers between 1 and 180 (e.g. 20, 15, 10).', 'Los avisos cerca del campus deben ser una lista de enteros positivos entre 1 y 180 (ej. 20, 15, 10).'],
        ['Proximity radius must be between 0.05 and 10 km.', 'El radio de cercanía debe estar entre 0.05 y 10 km.'],

        // --- Language Studios: Hangul, Alphabet (+AI), Korean Read-Only & Comparator ---
        ['🇰🇷 Korean Symbol Practice (Hangul Jamo, Batchim & Syllable Builder)', '🇰🇷 Práctica de Símbolos Coreanos (Hangul Jamo, Batchim y Armado de Sílabas)'],
        ['Explore all 40 Hangul letters and the 7 final consonant (Batchim) rules, combine Unicode blocks (초성 + 중성 + 종성), listen to their pronunciation, and save the full alphabet to your Word notes.', 'Explora las 40 letras del Hangul y las 7 reglas de consonante final (Batchim), combina bloques Unicode (초성 + 중성 + 종성), escucha su pronunciación y guarda el alfabeto completo en tus notas Word.'],
        ['Open the Word notebook viewer filtered on the Korean section', 'Abrir el visor del cuaderno Word filtrado en el apartado de Coreano'],
        ['Save the full Korean alphabet and composition rules to Notes and Word Notebook', 'Guardar el alfabeto coreano completo y reglas de composición en Notas y Cuaderno Word'],
        ['Filter Korean symbols', 'Filtrar símbolos coreanos'],
        ['All (40 Jamo + Batchim)', 'Todos (40 Jamo + Batchim)'],
        ['Basic Vowels (10)', 'Vocales Básicas (10)'],
        ['Compound Vowels (11)', 'Vocales Compuestas (11)'],
        ['Consonants (14)', 'Consonantes (14)'],
        ['Double / Tense (5)', 'Dobles / Tensas (5)'],
        ['Batchim Rules (7 finals)', 'Reglas Batchim (7 finales)'],
        ['Select a Korean symbol to practice', 'Selecciona un símbolo coreano para practicar'],
        ['🔊 Listen', '🔊 Escuchar'],
        ['✍️ Practice trace', '✍️ Practicar trazo'],
        ['Load this symbol as a guide on the tracing pad (no save)', 'Cargar este símbolo como guía en la pizarra de trazo (sin guardar)'],
        ['✍️ Hangul Tracing Pad (No Save)', '✍️ Pizarra de Trazo Hangul (Sin Guardar)'],
        ['Draw any Korean vowel or consonant with your finger on phone/tablet or with your mouse on PC to identify the symbol and hear its pronunciation. 100% ephemeral practice: never saved to your Word notebook or database.', 'Dibuja cualquier vocal o consonante coreana con tu dedo en celular/tablet o con el ratón en PC para identificar el símbolo y escuchar su pronunciación. Práctica 100% efímera: nunca se guarda en tu cuaderno Word ni en la base de datos.'],
        ['Optional guide symbol', 'Símbolo guía opcional'],
        ['Choose free tracing or a Korean symbol to trace over a guide', 'Elige trazo libre o un símbolo coreano para calcar con guía'],
        ['✏️ Free trace (no target symbol)', '✏️ Trazo libre (sin símbolo objetivo)'],
        ['Automatically identify the symbol after lifting your finger or mouse', 'Identificar automáticamente el símbolo al levantar el dedo o el ratón'],
        ['⚡ Auto-identify', '⚡ Auto-identificar'],
        ['Practice canvas for drawing Korean Hangul symbols', 'Lienzo de práctica para dibujar símbolos coreanos Hangul'],
        ['🔍 Identify', '🔍 Identificar'],
        ['Identify the symbol drawn on the pad', 'Identificar el símbolo dibujado en la pizarra'],
        ['↩️ Undo', '↩️ Deshacer'],
        ['Undo the last drawn stroke', 'Borrar el último trazo dibujado'],
        ['Clear the entire pad and reset the result', 'Limpiar toda la pizarra y reiniciar el resultado'],
        ['👁️ Guide', '👁️ Guía'],
        ['Show or hide the guide silhouette on the canvas', 'Mostrar u ocultar la silueta guía en el lienzo'],
        ['🎲 Random', '🎲 Aleatorio'],
        ['Pick a random Hangul symbol to practice tracing', 'Elegir un símbolo Hangul al azar para practicar su trazo'],
        ['Did you mean to trace...?', '¿Quisiste trazar...?'],
        ['Draw a Hangul symbol on the pad first to identify it.', 'Traza primero un símbolo Hangul en el lienzo para identificarlo.'],
        ['🧱 Korean Syllable Builder (초성 + 중성 + 종성)', '🧱 Constructor de Sílabas Coreanas (초성 + 중성 + 종성)'],
        ['Vertical vowels (ㅏ, ㅓ, ㅣ) go to the right of the consonant; horizontal vowels (ㅗ, ㅜ, ㅡ) go underneath. Final Batchim (종성) always closes the block at the bottom.', 'Las vocales verticales (ㅏ, ㅓ, ㅣ) se colocan a la derecha de la consonante; las horizontales (ㅗ, ㅜ, ㅡ) van debajo. El Batchim (종성) siempre cierra el bloque abajo.'],
        ['1. Initial Consonant (초성)', '1. Consonante Inicial (초성)'],
        ['2. Medial Vowel (중성)', '2. Vocal Medial (중성)'],
        ['3. Final Batchim (종성 · optional)', '3. Batchim Final (종성 · opcional)'],
        ['Horizontal Block + bottom Batchim (C + V above / F below)', 'Bloque Horizontal + Batchim inferior (C + V arriba / F abajo)'],
        ['🔊 Listen to Block', '🔊 Escuchar Bloque'],
        ['🎲 Random Combine', '🎲 Combinar Aleatorio'],
        ['Pass this syllable or word into the glossary form to save it', 'Pasar esta sílaba o palabra al formulario para guardarla en tu glosario'],
        ['↘ Use in Glossary', '↘ Usar en Glosario'],
        ['🎯 Hangul Recognition Mini Quiz', '🎯 Mini Quiz de Reconocimiento Hangul'],
        ['What sound does this symbol have?', '¿Qué sonido tiene este símbolo?'],
        ['Next Question →', 'Siguiente Pregunta →'],
        ['🔤 Alphabets, Phonetics & Composition Rules by Language (+ AI)', '🔤 Alfabetos, Fonética y Reglas de Composición por Idioma (+ IA)'],
        ['Generate with Gemini AI (or local structured guide) how each symbol sounds and how vowels, consonants, or characters combine into syllables and words. Save it in Notes and your Word Alphabets section.', 'Genera con Gemini IA (o guía estructurada local) cómo suena cada símbolo y cómo se combinan vocales, consonantes o caracteres para formar sílabas y palabras. Guárdalo en Notas y en el apartado de Alfabetos de tu Word.'],
        ['View this language’s alphabets and notes in the Word notebook', 'Ver los alfabetos y notas de este idioma en el cuaderno Word'],
        ['Alphabet Language', 'Idioma del Alfabeto'],
        ['🇰🇷 Korean (Hangul · 자모 & Composition)', '🇰🇷 Coreano (Hangul · 자모 y Composición)'],
        ['🇺🇸 English (26 Letters, Vowels & Digraphs)', '🇺🇸 Inglés (26 Letras, Vocales y Dígrafos)'],
        ['🇯🇵 Japanese (Hiragana, Katakana & Kanji)', '🇯🇵 Japonés (Hiragana, Katakana y Kanji)'],
        ['🎵 Hybrid K-Pop (Korean + English)', '🎵 K-Pop Híbrido (Coreano + Inglés)'],
        ['🎌 Hybrid J-Pop (Japanese + English)', '🎌 J-Pop Híbrido (Japonés + Inglés)'],
        ['Generation Engine', 'Motor de Generación'],
        ['Automatic (Gemini AI or Local Guide)', 'Automático (Gemini IA o Guía Local)'],
        ['Google Gemini AI (Deep)', 'Google Gemini IA (Profundo)'],
        ['Local Structured Guide (Instant)', 'Guía Estructurada Local (Instantánea)'],
        ['Focus or specific AI question (optional)', 'Enfoque o duda específica para la IA (opcional)'],
        ['e.g. Explain how Batchim linking (연음) or silent English letters work...', 'Ej. Explica cómo se enlazan los Batchim (연음) o las letras mudas del inglés...'],
        ['Save current guide to the Notes & Alphabets section in Word', 'Guardar la guía actual en el apartado de Notas y Alfabetos del Word'],
        ['☁️ Auto-save on generate', '☁️ Auto-guardar al generar'],
        ['Read-only view matching your Google Drive document (Basic Vowels, Compound Vowels, Consonants, Double/Tense, Batchim, Sound Linking 연음 & Examples). Does not modify or save anything.', 'Vista de solo lectura idéntica a tu documento de Google Drive (Vocales Básicas, Compuestas, Consonantes, Dobles/Tensas, Batchim, Enlace Sonoro 연음 y Ejemplos). No modifica ni guarda nada.'],
        ['👁️ Read-Only · No Saving', '👁️ Solo Vista · Sin Guardar'],
        ['Check read-only changes from your Korean Practice Google Drive folder', 'Consultar cambios en modo solo lectura desde tu carpeta Korean Practice de Google Drive'],
        ['Search symbol, sound, or rule (e.g. ㅓ, Batchim, 연음, 사랑)...', 'Buscar símbolo, sonido o regla (ej. ㅓ, Batchim, 연음, 사랑)...'],
        ['📁 Linked to Google Drive: Korean Alphabet (Hangul) & Word Formation Logic.docx', '📁 Vinculado a Google Drive: Alfabeto Coreano (Hangul) y Lógica de Formación de Palabras.docx'],
        ['Type or paste any Korean symbol, syllable, or word to identify it, see how it sounds according to your Drive Korean Practice notes, and compare side by side. Never saves to Word or the database.', 'Escribe o pega cualquier símbolo, sílaba o palabra en coreano para identificar cuál es, cómo suena según tus notas de Korean Practice en Drive y compararlo lado a lado. No guarda nada en Word ni en la base de datos.'],
        ['Return to the full Korean alphabet view', 'Volver a la vista completa del alfabeto coreano'],
        ['e.g. ㅓ, ㅋ, 한국어, 사랑해...', 'Ej. ㅓ, ㅋ, 한국어, 사랑해...'],
        ['Clear comparator fields', 'Limpiar campos del comparador'],
        ['e.g. ㅗ, ㄱ, ㄲ, ㅔ...', 'Ej. ㅗ, ㄱ, ㄲ, ㅔ...'],
        ['Frequent pairs to compare:', 'Pares frecuentes para comparar:'],
        ['⌨️ Hangul Virtual Keyboard (tap symbols on PC without a Korean keyboard)', '⌨️ Teclado Virtual Hangul (toca símbolos si estás en PC sin teclado coreano)'],
        ['Weekly Clinician View', 'Vista Semanal Clínica'],
        ['Source language', 'Idioma origen'],
        ['Target language (English or Spanish)', 'Idioma destino (Inglés o Español)'],
        ['✓ Mark done', '✓ Marcar hecha'],
        ['⏳ 1 hour in progress', '⏳ 1 hora en progreso'],
        ['Pending', 'Pendiente'],
        ['No Gemini key saved yet (Instant built-in 0-RAM Korean Romanization & EN/KR analyzer active).', 'Aún no hay clave de Gemini guardada (romanizador coreano instantáneo 0-RAM y analizador EN/KR activos).'],

        // --- Workout Tracker Module (#view-workout & #workoutConflictModal) ---
        ['Workout', 'Entrenamiento'],
        ['Workout Tracker', 'Entrenamiento'],
        ["Track today's workout with a persistent live timer, configure variable weekly training days, and resolve schedule overlaps with your Weekly Agenda.", 'Lleva tu entrenamiento de hoy con cronómetro en vivo persistente, configura horarios variables por día de la semana y resuelve empalmes con tu Agenda Semanal.'],
        ['Open Weekly Agenda', 'Abrir Agenda Semanal'],
        ['Reload workout sessions', 'Recargar sesiones de entrenamiento'],
        ["Today's Workout Session", 'Sesión de Hoy'],
        ['Scheduled', 'Programado'],
        ['Paused', 'Pausado'],
        ['Ready to start when you begin training.', 'Listo para iniciar cuando comiences a entrenar.'],
        ['Day Skipped — Agenda slot is free today.', 'Día omitido — El horario queda libre en Agenda hoy.'],
        ['Day Skipped', 'Día omitido'],
        ['▶ Start (In Progress)', '▶ Iniciar (En progreso)'],
        ['⏳ Postpone', '⏳ Posponer'],
        ['⏭ Skip Today', '⏭ Skipear hoy'],
        ['✏️ Edit Time / Duration Today', '✏️ Editar hora/duración hoy'],
        ['⏸ Pause', '⏸ Pausar'],
        ['✅ Finish Session', '✅ Terminar sesión'],
        ['⏭ Cancel / Skip', '⏭ Cancelar / Skipear'],
        ['▶ Resume', '▶ Reanudar'],
        ['✅ Finish & Save Time', '✅ Terminar y guardar tiempo'],
        ['+ Log Another Session Today', '+ Registrar otra sesión hoy'],
        ['↩️ Reschedule Today', '↩️ Reprogramar hoy'],
        ["+ Schedule Today's Workout", '+ Programar entrenamiento hoy'],
        ["⏳ Postpone Today's Workout", '⏳ Posponer entrenamiento de hoy'],
        ['Close postpone controls', 'Cerrar controles para posponer'],
        ['Custom postpone amount', 'Cantidad personalizada para posponer'],
        ['Custom postpone unit', 'Unidad personalizada para posponer'],
        ['Session Title:', 'Título de la sesión:'],
        ['e.g. Weights / Boxing / Heavy Bag / Cardio', 'ej. Pesas / Box / Saco / Cardio'],
        ['Scheduled Time:', 'Hora programada:'],
        ['Duration (10–300 min):', 'Duración (10–300 min):'],
        ['Session Notes (optional):', 'Notas de la sesión (opcional):'],
        ['e.g. Upper body + 20 min heavy bag', 'ej. Tren superior + 20 min de saco'],
        ["Save Today's Session", 'Guardar sesión de hoy'],
        ['Variable Weekly Workout Schedule', 'Horario Variable de Entrenamiento'],
        ['+ Add Workout Schedule', '+ Agregar horario de entrenamiento'],
        ['🔕 Pause workout reminders', '🔕 Pausar recordatorios de entrenamiento'],
        ['🔔 Enable workout reminders', '🔔 Activar recordatorios de entrenamiento'],
        ['Routine / Session Name:', 'Nombre de rutina / sesión:'],
        ['Weights', 'Pesas'],
        ['Boxing', 'Box'],
        ['Heavy Bag', 'Saco'],
        ['Cardio', 'Cardio'],
        ['Functional', 'Funcional'],
        ['Days of the Week:', 'Días de la semana:'],
        ['Workout days of the week', 'Días de entrenamiento en la semana'],
        ['Start Time:', 'Hora de inicio:'],
        ['Save Workout Schedule', 'Guardar horario'],
        ['No workout schedule configured yet. Add variable days and times above.', 'Aún no hay horarios de entrenamiento configurados. Agrega días y horas arriba.'],
        ['Daily Workout History', 'Historial Diario de Entrenamientos'],
        ['Workout history range', 'Rango del historial de entrenamiento'],
        ['Last 14 days', 'Últimos 14 días'],
        ['Selected week', 'Semana seleccionada'],
        ['Last 30 days', 'Últimos 30 días'],
        ['Current Week', 'Semana actual'],
        ['Loading workout history...', 'Cargando historial de entrenamientos...'],
        ['No workout sessions recorded in this period.', 'No hay sesiones de entrenamiento registradas en este periodo.'],
        ['⚠️ Schedule Conflict with Agenda', '⚠️ Empalme de Entrenamiento con Agenda'],
        ['The selected workout time overlaps with scheduled activities in your Weekly Agenda.', 'El horario elegido para entrenar choca con actividades programadas en tu Agenda Semanal.'],
        ['Conflicting Agenda Activities:', 'Actividades de Agenda en conflicto:'],
        ['Or pick a free time slot today:', 'O elige un horario libre hoy:'],
        ["Also mark today's workout as Skipped", 'Marcar también el entrenamiento de hoy como Omitido'],
        ['📅 Do Scheduled Agenda Activity', '📅 Hacer la actividad de la agenda'],
        ['⏩ Shift Activities in This Block', '⏩ Recorrer actividades de este bloque'],
        ['Reminds you at this time exclusively to review or write in your Personal Journal.', 'Te recuerda a esta hora exclusivamente revisar o escribir en tu Diario Personal.'],
        ['🔕 Pause workout reminders temporarily', '🔕 Pausar recordatorios de entrenamiento temporalmente'],
        ['Alerts 15 min before · At exact start time · 10 min before finishing (in real active time).', 'Avisa 15 min antes · A la hora exacta · 10 min antes de terminar (en tiempo real activo).'],
        ['🏋️ Configure Workout Schedule', '🏋️ Configurar horarios de entrenamiento'],
        ['Open Workout', 'Abrir Entrenamiento'],
        ['▶ Start', '▶ Iniciar'],
        ['✅ Finish now', '✅ Terminar ahora'],
        ['Meals & Breaks', 'Comidas y Breaks'],
        ['Meals, Breaks & Naps', 'Comer, Breaks y Siestas'],
        ['Go to Workout Tracker →', 'Ir a Entrenamiento →'],
        ['Go to Meals & Breaks →', 'Ir a Comer y Breaks →'],
        ["Loading today's workout...", 'Cargando entrenamiento de hoy...'],
        ["Loading today's meals & breaks...", 'Cargando comidas y breaks de hoy...'],
        ['Run your live training timer, configure weekly workout days, and avoid Agenda overlaps.', 'Controla tu cronómetro en vivo, configura días de entrenamiento y evita empalmes con Agenda.'],
        ['Protect your 3 daily mandatory meals, recharge breaks, and nap laps against schedule overlaps.', 'Protege tus 3 comidas diarias obligatorias, breaks de despeje y siestas contra empalmes de horario.'],
        ['Schedule Naps (Breaks)', 'Programar siestas (Breaks)'],
        ['Keep your 3 mandatory daily meals protected, schedule recharge breaks or naps (which count as breaks), and block overlaps across Agenda and Workout.', 'Protege tus 3 comidas obligatorias al día, programa breaks de despeje o siestas (que cuentan como break) y evita empalmes con Agenda y Entrenamiento.'],
        ['Reload meals and breaks', 'Recargar comidas y breaks'],
        ['Today — 3 Mandatory Meals & Breaks', 'Hoy — 3 Comidas Obligatorias y Breaks'],
        ['+ Add Break or Nap Today', '+ Agregar Break o Siesta hoy'],
        ['🍽️ 3 Daily Mandatory Meals', '🍽️ 3 Comidas Obligatorias del Día'],
        ["Loading today's mandatory meals...", 'Cargando comidas obligatorias de hoy...'],
        ['☕ Breaks & Scheduled Naps (Count as Break)', '☕ Breaks y Siestas Programadas (Cuentan como Break)'],
        ["Loading today's breaks and naps...", 'Cargando breaks y siestas de hoy...'],
        ['⏳ Postpone Meal / Break', '⏳ Posponer Comida / Break'],
        ['Block Type:', 'Tipo de bloque:'],
        ['☕ Break / Recharge (e.g. YouTube, Snack)', '☕ Break / Despeje (ej. YouTube, Snack)'],
        ['💤 Nap (Counts as Break)', '💤 Siesta (Cuenta como Break)'],
        ['Title:', 'Título:'],
        ['e.g. Watch YouTube / Recharge / Afternoon Nap', 'ej. Ver YouTube / Despeje / Siesta breve'],
        ['Duration (min):', 'Duración (min):'],
        ['Notes (optional):', 'Notas (opcional):'],
        ['e.g. Rest away from screen or watch 1 episode', 'ej. Descansar de la pantalla o ver 1 episodio'],
        ['Save Block Today', 'Guardar bloque hoy'],
        ['Schedule Configuration', 'Configuración de Horarios'],
        ['🔕 Pause meal & break reminders', '🔕 Pausar recordatorios de comidas y breaks'],
        ['🔔 Enable meal & break reminders', '🔔 Activar recordatorios de comidas y breaks'],
        ['💤 Naps scheduled here count strictly as break time and never modify your Night Sleep or Desvelo Tracker.', '💤 Las siestas aquí cuentan estrictamente como lapso de break y nunca modifican tu Control de Sueño nocturno ni desvelos.'],
        ['🍽️ 3 Daily Mandatory Meals (Cannot Be Deleted)', '🍽️ 3 Comidas Obligatorias Diarias (No se pueden eliminar)'],
        ['1. Breakfast', '1. Desayuno'],
        ['2. Lunch', '2. Comida'],
        ['3. Dinner', '3. Cena'],
        ['Mandatory', 'Obligatoria'],
        ['Save 3 Mandatory Meals', 'Guardar 3 comidas'],
        ['☕ Variable Breaks & Nap Schedule', '☕ Horario Variable de Breaks y Siestas'],
        ['+ Add Break / Nap', '+ Agregar Break / Siesta'],
        ['Type:', 'Tipo:'],
        ['☕ Break / Recharge (e.g. YouTube)', '☕ Break / Despeje (ej. YouTube)'],
        ['Name:', 'Nombre:'],
        ['e.g. Watch YouTube / Power Nap', 'ej. Ver YouTube / Siesta breve'],
        ['Break and nap days of the week', 'Días de breaks y siestas en la semana'],
        ['Save Break / Nap Schedule', 'Guardar horario de Break / Siesta'],
        ['No recurring breaks or naps configured yet.', 'Aún no hay breaks o siestas recurrentes configurados.'],
        ['⚠️ Meal / Break Conflict with Agenda', '⚠️ Empalme de Comida / Break con Agenda'],
        ['The selected meal, break, or nap time overlaps with scheduled activities in your Weekly Agenda.', 'El horario elegido para comida, break o siesta choca con actividades programadas en tu Agenda Semanal.'],
        ["Also mark today's break/nap as Skipped", 'Marcar también el break/siesta de hoy como Omitido'],
        ['📅 Keep Scheduled Agenda', '📅 Mantener Agenda programada'],
        ['🔕 Pause meal & break reminders temporarily', '🔕 Pausar recordatorios de comidas y breaks temporalmente'],
        ['Reminds you for your 3 daily mandatory meals, optional breaks, and scheduled naps (counted as breaks, separate from night sleep).', 'Te recuerda tus 3 comidas obligatorias diarias, breaks opcionales y siestas programadas (cuentan como break, aparte del sueño nocturno).'],
        ['🍽️ Configure Meals & Breaks', '🍽️ Configurar Comidas y Breaks'],
        ['Open Meals & Breaks', 'Abrir Comidas y Breaks'],
        ['✅ Complete', '✅ Listo'],
        ['End Time:', 'Hora de fin:'],
        ['🕒 Now', '🕒 Ahora'],
        ['Set start time to current time', 'Usar la hora actual como hora de inicio'],
        ['Alert before block ends:', 'Aviso antes de terminar el bloque:'],
        ['Alert before block ends', 'Aviso antes de terminar el bloque'],
        ['Ending alert margin (0–60 min):', 'Margen de aviso al terminar (0–60 min):'],
        ['Minutes before meal or break ends', 'Minutos antes de terminar comida o break'],
        ['5 min before ending', '5 min antes de terminar'],
        ['10 min before ending', '10 min antes de terminar'],
        ['15 min before ending', '15 min antes de terminar'],
        ['Disabled (0 min)', 'Desactivado (0 min)'],
        ['Custom (1–60 min)', 'Personalizado (1–60 min)'],
        ['Breakfast end time', 'Hora de fin de desayuno'],
        ['Lunch end time', 'Hora de fin de comida'],
        ['Dinner end time', 'Hora de fin de cena'],
        ['Open reminder settings', 'Abrir ajustes de recordatorios'],
        ['End time (hora_fin) must use HH:MM format (00:00 - 23:59).', 'La hora de fin (hora_fin) debe usar formato HH:MM (00:00 - 23:59).'],
        ['End time (hora_fin) must be after start time within the same day.', 'La hora de fin (hora_fin) debe ser posterior a la hora de inicio dentro del mismo día.'],
        ['Meal/break ending alert margin (mealBreakEndingLeadMinutes) must be an integer between 0 and 60 minutes.', 'El margen de aviso antes de terminar (mealBreakEndingLeadMinutes) debe ser un entero entre 0 y 60 minutos.'],
        ['In progress (from yesterday)', 'En progreso (desde ayer)'],
        ['Routine (Meals, Breaks, Workout)', 'Rutina fija (Comidas, Breaks, Entreno)'],
        ['Show or hide Meals, Breaks, Naps, and Workouts in Agenda', 'Mostrar u ocultar Comidas, Breaks, Siestas y Entrenamientos en Agenda'],
        ['Day View (Split)', 'Vista Día (Separada)'],
        ['Unified View (All Together)', 'Vista Unificada (Todo junto)'],
        ['Unified View', 'Vista Unificada'],
        ['Grid View (Week)', 'Vista Rejilla (Semana)'],
        ['🍽️ Meal · Mandatory', '🍽️ Comida · Obligatoria'],
        ['Meal · Mandatory', 'Comida · Obligatoria'],
        ['Open module →', 'Abrir módulo →'],
        ['Switch agenda layout view', 'Cambiar modo de vista de Agenda'],
        ['Agenda view mode', 'Modo de vista de Agenda'],
        ['Routine overlay filter', 'Filtro de rutina fija'],
        ['No activities or routine blocks scheduled for this day.', 'Sin actividades ni bloques de rutina programados para este día.'],
        ['Original date:', 'Fecha original:'],
        ['🗓️ Unified Day Timeline (00:00 – 23:59)', '🗓️ Línea de Tiempo Unificada (00:00 – 23:59)'],

        // --- Single Active Session Lock, Extend Controls & Overrun Domino ---
        ['Go to active session →', 'Ir a terminarla →'],
        ['+ Extend…', '+ Extender…'],
        ['Extra minutes', 'Minutos extra'],
        ['Add min', 'Sumar min'],
        ['Until', 'Hasta las'],
        ['New end time', 'Nueva hora de término'],
        ['Apply time', 'Aplicar hora'],
        ['Enter integer minutes (1–240).', 'Ingresa minutos enteros (1–240).'],
        ['Choose a target end time.', 'Elige una hora de término.'],
        ['Could not extend block.', 'No se pudo extender el bloque.'],
        ['Extend +5 minutes', 'Extender +5 minutos'],
        ['Extend +10 minutes', 'Extender +10 minutos'],
        ['↩️ To Do', '↩️ Por hacer'],
        ['Resume in progress', 'Reanudar en progreso'],
        ['Return to To Do', 'Volver a Por hacer'],
        ['Could not reopen block.', 'No se pudo reabrir el bloque.'],
        ['🍽️ Meal (Mandatory or Extra)', '🍽️ Comida (Obligatoria o Extra)'],
        ['🏋️ Workout (Training)', '🏋️ Entrenamiento (Workout)'],
        ['🌱 Habit (Fixed or Flexible)', '🌱 Hábito (Fijo o Flexible)'],
        ['Meal slot:', 'Ranura de comida:'],
        ['🍳 Breakfast (Mandatory)', '🍳 Desayuno (Obligatoria)'],
        ['🍲 Lunch (Mandatory)', '🍲 Comida (Obligatoria)'],
        ['🍽️ Dinner (Mandatory)', '🍽️ Cena (Obligatoria)'],
        ['🥪 Extra Meal / Snack', '🥪 Comida extra / Colación'],
        ['Breakfast', 'Desayuno'],
        ['Lunch', 'Comida'],
        ['Dinner', 'Cena'],
        ['Extra Meal / Snack', 'Colación / Snack'],
        ['Strength / Weights', 'Fuerza / Pesas'],
        ['Core & Back', 'Core y Espalda'],
        ['Full Body', 'Cuerpo completo'],
        ['Read a Book', 'Leer'],
        ['Study Duolingo', 'Estudiar Duolingo'],
        ['Meditate', 'Meditar'],
        ['Practice Languages', 'Practicar Idiomas'],
        ['Stretch', 'Estirar'],
        ['🕒 Flexible schedule (no fixed time)', '🕒 Horario flexible (sin hora fija)'],
        ['Save Meal', 'Guardar Comida'],
        ['Save Workout', 'Guardar Entrenamiento'],
        ['Meal saved to your day!', '¡Comida guardada en tu día!'],
        ['Extra meal / snack added to your day!', '¡Comida extra / colación agregada a tu día!'],
        ['Workout added to your day!', '¡Entrenamiento agregado a tu día!'],
        ['🥪 Extra / Snack', '🥪 Extra / Colación'],
        ['🥪 Meal · Extra', '🥪 Comida · Extra'],
        ['🕒 Flexible Today (Anytime)', '🕒 Flexibles del día (Sin hora fija)'],
        ['🕒 Flexible', '🕒 Flexible'],
        ['+ Flexible', '+ Flexible'],
        ['🕒 Flex', '🕒 Flex'],
        ['Skipped for today.', 'Omitido por hoy.'],
        ['Please fill in habit title and start date.', 'Por favor completa el nombre y la fecha de inicio del hábito.'],
        ['Please enter a valid start time or enable flexible schedule.', 'Ingresa una hora de inicio válida o activa el horario flexible.'],
        ['Habit duration must be between 5 and 360 minutes.', 'La duración del hábito debe ser entre 5 y 360 minutos.'],
        ['Goal days must be between 1 and 3650.', 'La meta en días debe ser entre 1 y 3650.'],
        ['🌱 Plant', '🌱 Planta'],
        ['📚 Books', '📚 Libros'],
        ['☕ Break / Recharge (Rest / YouTube)', '☕ Break / Despeje (Descanso / YouTube)'],
        ['💤 Scheduled Nap (Counts as Break)', '💤 Siesta programada (Cuenta como Break)'],
        ['Chilling / Rest', 'Descanso / Chilling'],
        ['Watch YouTube', 'Ver YouTube'],
        ['Snack', 'Snack'],
        ['Power Nap', 'Siesta rápida'],
        ['Save Break', 'Guardar Break'],
        ['Save Nap', 'Guardar Siesta'],
        ['Break added to your day!', '¡Break agregado a tu día!'],
        ['Scheduled nap added to your day!', '¡Siesta programada agregada a tu día!'],
        ['Please fill in title, date, and start time.', 'Por favor completa título, fecha y hora de inicio.'],
        ["🕒 Today's Chronological Timeline (Meals, Breaks & Naps)", '🕒 Línea de Tiempo Cronológica de Hoy (Comidas, Breaks y Siestas)'],
        ["Loading today's meals, breaks, and naps...", 'Cargando comidas, breaks y siestas de hoy...'],
        ['No meals, breaks, or naps loaded for today.', 'No se cargaron comidas, breaks ni siestas para hoy.'],
        ['Alert before activity with duration ends:', 'Aviso antes de terminar actividad con duración:'],
        ['Activity ending alert margin (0–60 min):', 'Margen de aviso al terminar actividad (0–60 min):'],
        ['Minutes before agenda activity ends', 'Minutos antes de terminar actividad de Agenda'],
        ['Agenda ending alert margin (agendaEndingLeadMinutes) must be an integer between 0 and 60 minutes.', 'El margen de aviso antes de terminar en Agenda (agendaEndingLeadMinutes) debe ser un entero entre 0 y 60 minutos.'],

        // --- Mood Reason ("Why?") Modal & Auto-Postpone Settings ---
        ['💬 Why do you feel this way?', '💬 ¿Por qué te sientes así?'],
        ['New check-in', 'Nuevo registro'],
        ['Editing current check-in', 'Editando registro actual'],
        ['Short reason (1 per time block):', 'Motivo breve (1 por etapa del día):'],
        ['Why do you feel this way? (optional, max 255 chars)', '¿Por qué te sientes así? (opcional, máx. 255 caracteres)'],
        ['Save without note', 'Guardar sin texto'],
        ['Save', 'Guardar'],
        ['Reason / Why:', 'Porqué / Motivo:'],
        ['This exact mood and reason are already saved for this date and time block.', 'Este mismo estado de ánimo y motivo ya están guardados para esta fecha y etapa del día.'],
        ['Auto-postpone overdue "To Do" activities (+15 min every 10 min overdue, shifting collisions with a 5 min buffer)', 'Reprogramar automáticamente actividades "Por hacer" atrasadas (+15 min cada 10 min de atraso, recorriendo choques con 5 min de margen)'],

        // --- Long-Term Habits, PC Notifications & Unified Reminder Actions ---
        ['Habits', 'Hábitos'],
        ['Long-Term Habits', 'Hábitos a Largo Plazo'],
        ["Loading today's habits...", 'Cargando hábitos de hoy...'],
        ['Go to Habits →', 'Ir a Hábitos →'],
        ['Build streaks for reading, Duolingo, meditation & study goals with independent reminder controls.', 'Construye rachas para leer, estudiar Duolingo, meditar o metas diarias con recordatorios independientes.'],
        ['Track daily streaks and long-term consistency goals (Reading, Duolingo, Meditation, Study), with optional fixed times or flexible daily habits.', 'Da seguimiento a rachas diarias y metas de largo plazo (Leer, Duolingo, Meditar, Estudiar), con horario fijo opcional o modo flexible.'],
        ["Today's Habits", 'Hábitos de Hoy'],
        ['My Long-Term Habits', 'Mis Hábitos a Largo Plazo'],
        ['Configure streaks, fixed schedule or flexible mode, and per-habit reminders.', 'Configura rachas, horario fijo o modo flexible y recordatorios por hábito.'],
        ['Quick ideas:', 'Ideas rápidas:'],
        ['Habit Title:', 'Nombre del hábito:'],
        ['Icon (emoji):', 'Ícono (emoji):'],
        ['📖 Reading', '📖 Lectura'],
        ['🗣️ Languages', '🗣️ Idiomas'],
        ['💪 Health', '💪 Salud'],
        ['📚 Study', '📚 Estudio'],
        ['🧘 Mind', '🧘 Mente'],
        ['🌱 General', '🌱 General'],
        ['Duration (5–360 min):', 'Duración (5–360 min):'],
        ['Fixed Time (optional — empty = flexible):', 'Hora fija (opcional — vacío = flexible):'],
        ['Flexible', 'Flexible'],
        ['Goal Days (optional, e.g. 30 / 90 / 365):', 'Meta en días (opcional, ej. 30 / 90 / 365):'],
        ['Indefinite if empty', 'Indefinido si está vacío'],
        ['Active Days:', 'Días activos:'],
        ['Start Date:', 'Fecha de inicio:'],
        ['🔕 Pause reminders for this habit', '🔕 Pausar recordatorios de este hábito'],
        ['Save Habit', 'Guardar Hábito'],
        ['+ New Habit', '+ Nuevo Hábito'],
        ['No long-term habits configured yet.', 'Aún no tienes hábitos a largo plazo configurados.'],
        ['Native PC notifications (Chrome / Edge)', 'Notificaciones nativas en PC (Chrome / Edge)'],
        ['🔔 Request permission in Chrome / Edge', '🔔 Solicitar permiso en Chrome / Edge'],
        ['🧪 Test PC notification', '🧪 Probar notificación en PC'],
        ['Default Snooze button duration (Pending alerts):', 'Duración predeterminada del botón Posponer (avisos pendientes):'],
        ['Default Extend button duration (In-progress alerts):', 'Duración predeterminada del botón Extender (bloques en progreso):'],
        ['🔕 Pause all habit reminders temporarily', '🔕 Pausar todos los recordatorios de hábitos temporalmente'],
        ['Alert before habit ends:', 'Aviso antes de terminar hábito:'],
        ['Independent from Daily Journal, Languages, Workout, and Meals. You can also pause individual habits from the Habits tab.', 'Independiente de Diario, Idiomas, Entrenamiento y Comidas. También puedes pausar cada hábito desde Hábitos.'],
        ['🌱 Configure Long-Term Habits', '🌱 Configurar Hábitos a Largo Plazo'],
        ['Open Habits', 'Abrir Hábitos'],
        ['Open Languages', 'Abrir Idiomas'],
        ['Open Long-Term Habits', 'Abrir Hábitos a Largo Plazo'],
        ['⏭ Skip', '⏭ Skipear'],
        ['🔔 Enable reminders', '🔔 Activar avisos'],
        ['🔕 Pause reminders', '🔕 Pausar avisos'],
        ['Habit', 'Hábito'],
        ['No habits scheduled for this day. Click "+ New Habit" to create one.', 'No hay hábitos para este día. Pulsa "+ Nuevo Hábito" para crear uno.'],
        ['Habit reminders updated.', 'Recordatorios del hábito actualizados.'],
        ['Habit created!', '¡Hábito creado!'],
        ['Habit updated!', '¡Hábito actualizado!'],
        ['Habit deleted.', 'Hábito eliminado.'],
        ['Could not postpone habit.', 'No se pudo posponer el hábito.'],
        ['Could not update habit.', 'No se pudo actualizar el hábito.'],
        ['Error saving habit.', 'Error al guardar el hábito.'],
        ['Error deleting habit.', 'Error al eliminar el hábito.'],
        ['Extend Habit', 'Extender Hábito'],
        ['Additional minutes (1–240):', 'Minutos adicionales (1–240):'],
        ["Could not load today's habits.", 'No se pudieron cargar los hábitos de hoy.'],
        ['Minutes before habit ends', 'Minutos antes de terminar hábito'],
        ['Updated.', 'Actualizado.'],
        ['Unavailable in this browser', 'No disponible en este navegador'],
        ['📱 Mobile: uses ntfy only (no duplicates)', '📱 Celular: solo ntfy (sin duplicados)'],
        ['✅ Enabled in Chrome / Edge', '✅ Activado en Chrome / Edge'],
        ['⛔ Blocked in browser settings', '⛔ Bloqueado en el navegador'],
        ['🟡 Pending permission', '🟡 Permiso pendiente'],
        ['Delete Habit?', '¿Eliminar hábito?'],
        ['Postpone Habit', 'Posponer Hábito'],
        ['Best', 'Mejor'],
        ['days completed', 'días completados'],
        ['⏳ Going to sleep now (e.g. 10:30 PM or 2:00 AM) — log bedtime now, check every 5 min if you are asleep yet, and get a morning wake-up reminder', '⏳ Me voy durmiendo ahorita (ej. 10:30 PM o 2:00 AM) — guardar hora de dormir, preguntar cada 5 min si ya me dormí y recibir aviso matutino para despertar'],
        ['Check-in every (min, "Going to sleep now"):', 'Preguntar cada (min, "Me voy durmiendo"):'],
        ['Auto-stop check-ins after N unanswered (0 = until wake-up):', 'Auto-detener tras N avisos sin respuesta (0 = hasta despertar):'],
        ['No (Still awake)', 'No (Sigo despierto)'],
        ['Stop alerts', 'Detener avisos'],
        ['No, still awake (+5 min)', 'No, sigo despierto (+5 min)'],
        ['Could not update bedtime.', 'No se pudo actualizar la hora de dormir.'],
        ['Bedtime updated +5 min.', 'Hora de dormir actualizada +5 min.'],
        ['Could not stop check-in alerts.', 'No se pudieron detener los avisos.'],
        ['Sleep check-ins stopped.', 'Avisos de sueño detenidos.'],
        ['👁️‍🗨️ Hide Completed', '👁️‍🗨️ Ocultar completadas'],
        ['Hide Completed', 'Ocultar completadas'],
        ['👁️ Show Completed', '👁️ Mostrar completadas'],
        ['Show Completed', 'Mostrar completadas'],
        ['Hide or show completed activities in Weekly Agenda', 'Ocultar o mostrar actividades completadas en Agenda Semanal'],
        ['Hide completed activities in Agenda by default', 'Ocultar actividades completadas en Agenda por defecto'],
        ['Could not save Agenda completed filter preference.', 'No se pudo guardar la preferencia de filtro de completadas en Agenda.'],
        ['👁️‍🗨️ Hide Completed / Skipped', '👁️‍🗨️ Ocultar completadas / omitidas'],
        ['👁️ Show Completed / Skipped', '👁️ Mostrar completadas / omitidas'],
        ['Hide or show completed and skipped activities in Weekly Agenda', 'Ocultar o mostrar actividades completadas y omitidas en Agenda Semanal'],
        ['⚠️ Overdue', '⚠️ Retrasada'],
        ['📅 Reschedule', '📅 Reagendar'],
        ['📅 Reschedule Activity', '📅 Reagendar actividad'],
        ['Move only this activity to a free slot — other activities, meals, workouts, and habits stay untouched.', 'Mueve solo esta actividad a un horario libre — las demás actividades, comidas, entrenamientos y hábitos permanecen intactos.'],
        ['Move only this activity to a free slot without affecting other items', 'Mover solo esta actividad a un horario libre sin afectar a las demás'],
        ['⚡ Next free slot today', '⚡ Siguiente hueco libre hoy'],
        ['+15 min (keep others)', '+15 min (sin mover otras)'],
        ['+30 min (keep others)', '+30 min (sin mover otras)'],
        ['+1 hour (keep others)', '+1 hora (sin mover otras)'],
        ['🌅 Tomorrow same time', '🌅 Mañana misma hora'],
        ['New Date:', 'Nueva fecha:'],
        ['New Time:', 'Nueva hora:'],
        ['Free slots available:', 'Horarios libres disponibles:'],
        ['Finance & Investments', 'Finanzas e Inversiones'],
        ['Go to Finance & Investments →', 'Ir a Finanzas e Inversiones →'],
        ['Loading finance summary...', 'Cargando resumen financiero...'],
        ['Could not load finance summary.', 'No se pudo cargar el resumen financiero.'],
        ['Private net worth tracker covering Cash/Bank, GBM (Variable), Nu (13% / 6.25% / Frozen Boxes), and Mercado Pago (12%).', 'Control privado de patrimonio en Efectivo/Banco, GBM (variable), Nu (13% / 6.25% / cajitas congeladas) y Mercado Pago (12%).'],
        ['Track total net worth and investments across GBM, Nu (13% / 6.25% / Frozen Boxes), and Mercado Pago (12%).', 'Controla tu patrimonio total e inversiones en GBM, Nu (13% / 6.25% / congeladas) y Mercado Pago (12%).'],
        ['Save FX', 'Guardar TC'],
        ['👁️ Hide Amounts', '👁️ Ocultar montos'],
        ['🙈 Show Amounts', '🙈 Mostrar montos'],
        ['↻ Refresh', '↻ Actualizar'],
        ['Total Net Worth', 'Patrimonio Total'],
        ['Cash & Bank', 'Efectivo y Banco'],
        ['Total Invested', 'Total Invertido'],
        ['Estimated Yield (Day / Mo / Yr)', 'Rendimiento Estimado (Día / Mes / Año)'],
        ['GBM P&L ($ / %)', 'P&L GBM ($ / %)'],
        ['Portfolio Distribution', 'Distribución del Portafolio'],
        ['MXN equivalent', 'Equivalente en MXN'],
        ['Overview & Cash', 'Resumen y Efectivo'],
        ['GBM (Variable)', 'GBM (Variable)'],
        ['Nu (13% / 6.25% / Frozen)', 'Nu (13% / 6.25% / Congeladas)'],
        ['Mercado Pago (12%)', 'Mercado Pago (12%)'],
        ['Accounts', 'Cuentas'],
        ['+ New Account', '+ Nueva Cuenta'],
        ['Account Name:', 'Nombre de cuenta:'],
        ['Platform:', 'Plataforma:'],
        ['Balance:', 'Saldo:'],
        ['Currency:', 'Moneda:'],
        ['Annual Rate (%):', 'Tasa anual (%):'],
        ['Save Account', 'Guardar Cuenta'],
        ['Loading accounts...', 'Cargando cuentas...'],
        ['Log Movement / Transfer', 'Registrar Movimiento / Transferencia'],
        ['Destination Account:', 'Cuenta destino:'],
        ['Save Movement', 'Guardar Movimiento'],
        ['Recent Movements', 'Movimientos Recientes'],
        ['No movements recorded yet.', 'Aún no hay movimientos registrados.'],
        ['GBM Positions (Manual Prices)', 'Posiciones GBM (Precios manuales)'],
        ['Weighted average cost, unrealized/realized P&L, and dividends converted to MXN.', 'Costo promedio ponderado, P&L no realizado/realizado y dividendos en MXN.'],
        ['No GBM assets yet. Record a Buy transaction to add your first ticker.', 'Aún no hay activos GBM. Registra una compra para agregar tu primer ticker.'],
        ['Record GBM Transaction', 'Registrar Movimiento GBM'],
        ['Transaction Type:', 'Tipo de operación:'],
        ['Buy', 'Compra'],
        ['Sell', 'Venta'],
        ['Dividend', 'Dividendo'],
        ['Ticker (UPPERCASE):', 'Ticker (MAYÚSCULAS):'],
        ['Asset Name (optional):', 'Nombre del activo (opcional):'],
        ['Market:', 'Mercado:'],
        ['Shares / Quantity:', 'Títulos / Cantidad:'],
        ['Unit Price (or Dividend):', 'Precio unitario (o dividendo):'],
        ['Commission:', 'Comisión:'],
        ['Also update current ticker price with this unit price', 'Actualizar también el precio actual del ticker con este precio'],
        ['Save GBM Transaction', 'Guardar Movimiento GBM'],
        ['GBM Transaction History', 'Historial de Movimientos GBM'],
        ['No GBM transactions yet.', 'Aún no hay movimientos GBM.'],
        ['Nu Yield Breakdown (Turbo + Base + Frozen)', 'Desglose de Rendimiento Nu (Turbo + Base + Congeladas)'],
        ['Loading Nu breakdown...', 'Cargando desglose de Nu...'],
        ['Add Frozen Box (Cajita Congelada)', 'Agregar Cajita Congelada'],
        ['Quick term:', 'Plazo rápido:'],
        ['Box Name:', 'Nombre de cajita:'],
        ['Amount (MXN):', 'Monto (MXN):'],
        ['Term (days, 1–1825):', 'Plazo (días, 1–1825):'],
        ['Debit amount from Nu liquid balance', 'Descontar monto del saldo disponible de Nu'],
        ['Create Frozen Box', 'Crear Cajita Congelada'],
        ['Frozen Boxes', 'Cajitas Congeladas'],
        ['No frozen boxes recorded yet.', 'Aún no hay cajitas congeladas registradas.'],
        ['Mercado Pago (12% Static Annual Yield)', 'Mercado Pago (12% anual estático)'],
        ['Loading Mercado Pago summary...', 'Cargando resumen de Mercado Pago...'],
        ['Update Rate', 'Actualizar Tasa'],
        ['Quick Deposit / Withdrawal', 'Depósito / Retiro rápido'],
        ['Deposit', 'Depósito'],
        ['Withdrawal', 'Retiro'],
        ['Log Yield', 'Registrar Rendimiento'],
        ['Mercado Pago Movements', 'Movimientos de Mercado Pago'],
        ['No Mercado Pago movements yet.', 'Aún no hay movimientos de Mercado Pago.'],
        ['Mature & Credit to Liquid', 'Vencer y abonar a disponible'],
        ['Update Price', 'Actualizar Precio'],
        ['Delete & revert movement', 'Eliminar y revertir movimiento'],
        ['Account saved.', 'Cuenta guardada.'],
        ['Account deleted.', 'Cuenta eliminada.'],
        ['Movement recorded.', 'Movimiento registrado.'],
        ['Movement deleted and balance reverted.', 'Movimiento eliminado y saldo revertido.'],
        ['GBM transaction saved.', 'Movimiento GBM guardado.'],
        ['GBM transaction deleted.', 'Movimiento GBM eliminado.'],
        ['Frozen box created.', 'Cajita congelada creada.'],
        ['Frozen box deleted.', 'Cajita congelada eliminada.'],
        ['Frozen box matured and credited to Nu liquid.', 'Cajita vencida y acreditada a Nu disponible.'],
        ['Mercado Pago rate updated.', 'Tasa de Mercado Pago actualizada.'],
        ['Mercado Pago movement saved.', 'Movimiento de Mercado Pago guardado.'],
        ['USD/MXN exchange rate updated.', 'Tipo de cambio USD/MXN actualizado.'],
        ['USD/MXN rate must be between 1 and 200.', 'El tipo de cambio USD/MXN debe estar entre 1 y 200.'],
        ['Finance', 'Finanzas'],
        ['Go to Finance →', 'Ir a Finanzas →'],
        ['Your real total money, simple buckets per account, income & expenses, recurring income, and balance reconciliation.', 'Tu dinero total real, apartados simples por cuenta, ingresos y egresos, ingresos periódicos y comparador de saldo.'],
        ['Track your total money across buckets, income, expenses, recurring income, and real balance checks.', 'Controla tu dinero total por apartados, ingresos, egresos, ingresos periódicos y comparador de saldo real.'],
        ['My Total Money', 'Mi Dinero Total'],
        ['Income (This Month)', 'Ingresos (este mes)'],
        ['Expenses (This Month)', 'Egresos (este mes)'],
        ['Account Buckets', 'Apartados por Cuenta'],
        ['Track real balances per bucket with zero automatic percentages.', 'Controla el saldo real por apartado sin porcentajes automáticos.'],
        ['+ New Bucket', '+ Nuevo Apartado'],
        ['Bucket Name:', 'Nombre del apartado:'],
        ['Account / Platform:', 'Cuenta / Plataforma:'],
        ['Current Balance ($):', 'Saldo actual ($):'],
        ['Save Bucket', 'Guardar Apartado'],
        ['Loading buckets...', 'Cargando apartados...'],
        ['Bucket saved.', 'Apartado guardado.'],
        ['Bucket deleted.', 'Apartado eliminado.'],
        ['Log Movement', 'Registrar Movimiento'],
        ['➕ Income', '➕ Ingreso'],
        ['➖ Expense', '➖ Egreso'],
        ['⇄ Transfer between buckets', '⇄ Transferir entre apartados'],
        ['Origin Bucket:', 'Apartado origen:'],
        ['Bucket:', 'Apartado:'],
        ['Destination Bucket:', 'Apartado destino:'],
        ['Amount ($):', 'Monto ($):'],
        ['Work', 'Trabajo'],
        ['Bills', 'Servicios'],
        ['Balance Comparator (How much yield did I get?)', 'Comparador de Saldo (¿Cuánto me dieron de rendimiento?)'],
        ['Compare your registered balance against the real amount in your app right now and save the exact difference in 1 click.', 'Compara el saldo registrado contra tu saldo real actual y guarda la diferencia exacta en 1 clic.'],
        ['Registered balance:', 'Tenías registrado:'],
        ['How much do you have right now? ($):', '¿Cuánto tienes ahorita? ($):'],
        ['Save exact difference', 'Guardar diferencia exacta'],
        ['No difference to save', 'Sin diferencia por guardar'],
        ['Recurring Income', 'Ingresos Periódicos'],
        ['Auto-credit fixed payouts like work pay or a fixed daily yield (e.g. $9.03/day).', 'Abona automáticamente pagos fijos como tu trabajo o un rendimiento diario fijo (ej. $9.03/día).'],
        ['+ New Recurring', '+ Nuevo Periódico'],
        ['Daily', 'Diario'],
        ['Weekly (7 days)', 'Semanal (7 días)'],
        ['Biweekly (15 days)', 'Quincenal (15 días)'],
        ['Monthly', 'Mensual'],
        ['Every N days', 'Cada N días'],
        ['Every how many days?:', '¿Cada cuántos días?:'],
        ['Save Recurring Income', 'Guardar Ingreso Periódico'],
        ['No recurring incomes configured yet.', 'Aún no hay ingresos periódicos configurados.'],
        ['Recurring income saved.', 'Ingreso periódico guardado.'],
        ['Recurring income deleted.', 'Ingreso periódico eliminado.'],
        ['Recurring income paused.', 'Ingreso periódico pausado.'],
        ['Recurring income activated.', 'Ingreso periódico activado.'],
        ['Income, Expense & Transfer History', 'Historial de Ingresos, Egresos y Transferencias'],
        ['All buckets', 'Todos los apartados'],
        ['+ Income', '+ Ingreso'],
        ['- Expense', '- Egreso'],
        ['⇄ Transfer', '⇄ Transferir'],
        ['⚖️ Compare', '⚖️ Comparar saldo'],
        ['▶ Activate', '▶ Activar'],
        ['Yield saved as income!', '¡Rendimiento guardado como ingreso!'],
        ['Difference saved as expense/adjustment!', '¡Diferencia guardada como egreso/ajuste!'],
        ['Balance matches exactly.', 'El saldo coincide exactamente.'],
        ['Apply schedule change only to this day', 'Aplicar cambio de horario solo a este día'],
        ['Edit Workout', 'Editar Entrenamiento'],
        ['Edit Habit', 'Editar Hábito'],
        ['Edit Extra Meal', 'Editar Comida Extra'],
        ['Edit Meal', 'Editar Comida'],
        ['Edit Nap', 'Editar Siesta'],
        ['Edit Break', 'Editar Break'],
        ['Block rescheduled!', '¡Bloque reagendado!'],
        ['Workout rescheduled!', '¡Entrenamiento reagendado!'],
        ['Habit rescheduled!', '¡Hábito reagendado!'],
        ['Workout updated.', 'Entrenamiento actualizado.'],
        ['Habit updated.', 'Hábito actualizado.'],
        ['Archive bucket', 'Archivar apartado'],
        ['e.g. Monthly yield check', 'ej. Revisión de rendimiento del mes'],
        ['e.g. Daily Nu yield, Work pay', 'ej. Rendimiento diario Nu, Pago trabajo'],
        ['e.g. Work, Yield, Food', 'ej. Trabajo, Rendimiento, Comida']
    ];

    var EN_FROM_KEY = new Map();
    var ES_FROM_KEY = new Map();

    PAIRS.forEach(function (pair) {
        var en = pair[0];
        var es = pair[1];
        var nkEn = normKey(en);
        var nkEs = normKey(es);
        if (!EN_FROM_KEY.has(nkEn)) EN_FROM_KEY.set(nkEn, en);
        if (!ES_FROM_KEY.has(nkEn)) ES_FROM_KEY.set(nkEn, es);
        if (!EN_FROM_KEY.has(nkEs)) EN_FROM_KEY.set(nkEs, en);
        if (!ES_FROM_KEY.has(nkEs)) ES_FROM_KEY.set(nkEs, es);
    });

    /* ------------------------------------------------------------------
       Trusted Static Compound HTML Blocks (data-i18n-html="key")
       Strictly static curated fragments (never fed with user data).
       ------------------------------------------------------------------ */
    var HTML_BLOCKS = {
        auth_admin_hint: {
            en: 'The email configured as owner (<strong>ADMIN_EMAIL</strong>) gets full access. Any other authorized email is registered as <strong>Psychiatrist (read-only)</strong>.',
            es: 'El correo configurado como propietario (<strong>ADMIN_EMAIL</strong>) obtiene acceso completo. Cualquier otro correo autorizado se registra como <strong>Psiquiatra (solo lectura)</strong>.'
        },
        auth_verify_hint: {
            en: 'Enter the code sent to your owner email (<strong>ADMIN_EMAIL</strong>) or your personal secret key (<strong>ADMIN_SECRET</strong> / Word key).',
            es: 'Ingresa el código enviado al correo del propietario (<strong>ADMIN_EMAIL</strong>) o tu clave secreta personal (<strong>ADMIN_SECRET</strong> / clave Word).'
        },
        crisis_ctrl_enter_hint: {
            en: 'Tip: Press <code>Ctrl + Enter</code> inside this box to save right away.',
            es: 'Tip: Presiona <code>Ctrl + Enter</code> dentro de este cuadro para guardar al instante.'
        },
        music_privacy_callout: {
            en: '<strong>Private Study &amp; Copyright:</strong> Only artist names, albums, and official YouTube study links are stored here. Your lyrics, notes, and practices remain private inside your Word notebook on your PC.',
            es: '<strong>Uso Privado y Derechos de Autor:</strong> Aquí solo guardas nombres de artistas, álbumes y enlaces oficiales de YouTube para estudiar. Tus letras, notas y prácticas viven únicamente dentro de tu cuaderno privado de Word en tu computadora.'
        },
        sleep_desvelo_checkbox_label: {
            en: '🦉 Mark as <strong>Desvelo / Late Bedtime</strong> (highlighted in Psychiatrist Weekly Summary)',
            es: '🦉 Marcar como <strong>Desvelo / Dormido tarde</strong> (se resalta en Resumen Semanal para el psiquiatra)'
        },
        sleep_side_tip: {
            en: '<strong>Tip:</strong> Bedtimes between <strong>1:00 AM and 5:59 AM</strong> (like 3:00 AM) are automatically flagged as <strong>Desvelo</strong> for your psychiatrist. If you are just going to bed at 3:00 AM, check <em>"Going to sleep just now"</em> to save your bedtime right away and complete your wake-up time in the morning!',
            es: '<strong>Tip:</strong> Horarios de dormir entre <strong>1:00 AM y 5:59 AM</strong> (como 3:00 AM) se marcan automáticamente como <strong>Desvelo</strong> para tu psiquiatra. Si te vas durmiendo a esa hora, marca <em>"Me voy durmiendo ahorita"</em> para guardar la hora al instante y completar al despertar.'
        },
        yt_platform_safety_hint: {
            en: 'Auto mode uses <strong>standard YouTube</strong> on PC and <strong>YouTube Music</strong> on mobile, opening individual tracks without altering your personal playlists.',
            es: 'El modo Auto usa <strong>YouTube estándar</strong> en PC y <strong>YouTube Music</strong> en celular, abriendo pistas individuales sin alterar jamás tus playlists personales.'
        },
        commute_rules_hint: {
            en: 'Smart Maps-based alerts by zone: <strong>At Home or Away</strong> (starts at <strong>Google Maps drive time + extra buffer</strong> and repeats every few minutes, e.g. 11 min drive + 30 min → <strong>41, 36, 31, ... 1 min before</strong>), and <strong>Near class/campus</strong> (at <strong>20, 15, 10 min before</strong>). Tap <strong>OK</strong> in ntfy or in the app to stop remaining alerts for that class/shift.',
            es: 'Avisos inteligentes basados en Maps por zona: <strong>En Casa o Lejos</strong> (inicia en <strong>tiempo de Google Maps + minutos extra</strong> y se repite cada cierto tiempo, ej. 11 min + 30 min → <strong>41, 36, 31, ... 1 min antes</strong>) y <strong>Cerca del lugar</strong> (a los <strong>20, 15, 10 min antes</strong>). Pulsa <strong>OK</strong> en ntfy o en la app para detener los avisos restantes de esa clase/turno.'
        },
        hangul_trace_empty_hint: {
            en: 'Trace any Hangul symbol on the pad on the left and press <strong>🔍 Identify</strong> (or lift your stroke with Auto-identify enabled) to see what symbol it is and hear how it sounds.',
            es: 'Traza cualquier símbolo Hangul en el cuadro de la izquierda y pulsa <strong>🔍 Identificar</strong> (o suelta el trazo con auto-identificar activo) para ver cuál es y cómo suena.'
        },
        home_loc_hint: {
            en: 'Pick your Home on the interactive map or enter your Saltillo street address, then click <strong>Save &amp; Find Home Location</strong>.',
            es: 'Elige tu Casa en el mapa interactivo o ingresa tu dirección en Saltillo y presiona <strong>💾 Guardar y 🔍 Ubicar Casa</strong>.'
        },
        phone_gps_http_hint: {
            en: 'Because this server uses plain <code>http://</code> without a domain, Chrome/OPPO A79 blocks silent background browser GPS unless you either: (1) tap <strong>📲 Ping Phone GPS (ntfy)</strong>, (2) whitelist this HTTP origin once in Chrome flags, or (3) paste this signed webhook URL into Android <strong>MacroDroid / Automate</strong> to send real phone GPS automatically.',
            es: 'Como este servidor usa <code>http://</code> sin dominio, Chrome/OPPO A79 bloquea el GPS silencioso del navegador a menos que: (1) toques <strong>📲 Pedir GPS al Celular (ntfy)</strong>, (2) habilites este origen HTTP una vez en Chrome flags, o (3) pegues esta URL webhook firmada en Android <strong>MacroDroid / Automate</strong> para enviar GPS real automáticamente.'
        },
        phone_webhook_syntax: {
            en: 'Send <code>GET</code> with <code>&amp;lat=25.44&amp;lng=-100.99</code> OR <code>POST JSON</code>:',
            es: 'Envía <code>GET</code> con <code>&amp;lat=25.44&amp;lng=-100.99</code> O <code>POST JSON</code>:'
        },
        chrome_flags_step1: {
            en: '1. On your phone Chrome open <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code> (Edge PC: <code>edge://flags/#unsafely-treat-insecure-origin-as-secure</code>).',
            es: '1. En Chrome de tu celular abre <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code> (en Edge PC: <code>edge://flags/#unsafely-treat-insecure-origin-as-secure</code>).'
        },
        chrome_flags_step2_pre: {
            en: '2. Add ',
            es: '2. Agrega '
        },
        chrome_flags_step2_post: {
            en: ', select <strong>Enabled</strong>, tap <strong>Relaunch</strong>.',
            es: ', selecciona <strong>Enabled</strong> y presiona <strong>Relaunch</strong>.'
        },
        medico_readonly_banner: {
            en: '🩺 <strong>Clinical View (Read-Only):</strong> Authorized view of Mood Tracker, Sleep &amp; Desvelo Log &amp; Crisis Log.',
            es: '🩺 <strong>Vista Clínica (Solo Lectura):</strong> Acceso autorizado al historial semanal de Ánimo, Sueño, Desvelos y Crisis.'
        },
        psychiatrist_privacy_hint: {
            en: 'Create or manage a <strong>read-only</strong> clinician account. Doctors can view Weekly Mood, Sleep &amp; Crisis Summary only — never personal journal notes, agenda, or editing.',
            es: 'Crea o administra una cuenta médica de <strong>solo lectura</strong>. Los médicos únicamente pueden ver el Resumen Semanal de Ánimo, Sueño y Crisis — nunca notas del diario, agenda ni edición.'
        },
        ntfy_step_1: {
            en: 'Install the free <strong>ntfy</strong> app on your phone.',
            es: 'Instala la app gratuita <strong>ntfy</strong> en tu celular.'
        },
        ntfy_step_3: {
            en: 'Save Settings and click <strong>Send Test Notification</strong> below.',
            es: 'Guarda los ajustes y presiona <strong>Enviar Prueba al Celular</strong> abajo.'
        },
        rem_mood_title: {
            en: '<strong>Mood Tracker</strong> — Automatic mid-window check-ins',
            es: '<strong>Estado de Ánimo</strong> — Recordatorios automáticos a mitad de bloque'
        },
        rem_sleep_title: {
            en: '<strong>Morning Sleep Log</strong> (supports Snooze / Postpone)',
            es: '<strong>Registro Matutino de Sueño</strong> (con opción Posponer / Snooze)'
        },
        sleep_rules_settings_hint: {
            en: 'Going to bed at/after this cutoff or sleeping fewer than these hours marks Desvelo automatically (Naps / Siestas are never marked as Desvelo).',
            es: 'Dormir desde esta hora o dormir menos de estas horas marca automáticamente Desvelo (las Siestas nunca se marcan como desvelo).'
        },
        rem_agenda_title: {
            en: '<strong>Weekly Agenda</strong> — Events &amp; Tasks alerts',
            es: '<strong>Agenda Semanal</strong> — Alertas de Eventos y Tareas'
        },
        rem_word_title: {
            en: '<strong>📓 Daily Journal Check</strong> — Personal Journal notes',
            es: '<strong>📓 Checar Diario (Journal)</strong> — Notas de tu Diario Personal'
        },
        rem_english_title: {
            en: '<strong>📚 Language Study</strong> (English / Korean / Japanese)',
            es: '<strong>📚 Estudiar Idiomas</strong> (Inglés / Coreano / Japonés)'
        },
        rem_workout_title: {
            en: '<strong>🏋️ Workout Reminders</strong> — Automatic training alerts',
            es: '<strong>🏋️ Entrenamiento (Workout)</strong> — Avisos automáticos de sesión'
        },
        rem_meals_title: {
            en: '<strong>🍽️ Meals, Breaks &amp; Naps</strong> — Daily meal &amp; recharge alerts',
            es: '<strong>🍽️ Comer, Breaks y Siestas</strong> — Alertas de comidas y descanso'
        },
        rem_habits_title: {
            en: '<strong>🌱 Long-Term Habits</strong> — Independent habit reminders',
            es: '<strong>🌱 Hábitos a Largo Plazo</strong> — Recordatorios independientes de hábitos'
        },
        gemini_perf_desc: {
            en: 'Connect your <strong>Google Gemini</strong> API key for contextual explanations, stanza-by-stanza song study, and interactive lessons (only active verified models appear in your selector), alongside an instant local pronunciation mode.',
            es: 'Conecta tu clave de <strong>Google Gemini</strong> para explicaciones contextuales, análisis por estrofas y lecciones interactivas (solo verás aquí los modelos activos disponibles en tu clave), junto con un modo local instantáneo de pronunciación.'
        },
        gemini_step_1: {
            en: 'Create a free key in <strong>Google AI Studio</strong> (<code>https://aistudio.google.com/apikey</code> → <em>Create API key</em>).',
            es: 'Obtén tu clave gratuita en <strong>Google AI Studio</strong> (<code>https://aistudio.google.com/apikey</code> → <em>Create API key</em>).'
        },
        gemini_step_2: {
            en: 'Paste it below and click <strong>🧪 Test AI Connection</strong> to detect your active available models automatically.',
            es: 'Pégala abajo y presiona <strong>🧪 Probar Conexión IA</strong> para detectar automáticamente los modelos activos autorizados en tu cuenta.'
        },
        gemini_step_3: {
            en: 'Click <strong>Save All Settings</strong> at the bottom to store it securely encrypted.',
            es: 'Presiona <strong>Guardar Todos los Ajustes</strong> al final de la página para guardarla de forma cifrada.'
        },
        e2ee_modal_subtitle: {
            en: 'Your Journal and English Notebook entries are encrypted in your browser before leaving this device. Enter your exact <strong>32-character AES key</strong> (stored only in this browser, never sent to the server).',
            es: 'Tus notas de Diario y Cuaderno de Idiomas se cifran en tu navegador antes de salir de este dispositivo. Ingresa exactamente tu <strong>llave AES de 32 caracteres</strong> (guardada solo localmente, nunca se envía al servidor).'
        },
        quick_loc_http_notice: {
            en: '<strong>📱 Phone GPS over Plain HTTP (No Domain Needed):</strong> Browsers (Chrome on OPPO A79, Edge on PC) block <code>navigator.geolocation</code> on plain <code>http://</code> unless enabled in flags below. Use <strong>📲 Ping My Phone (ntfy)</strong>, pick <strong>Saved Home / 1-Tap Presets</strong>, or paste your <strong>street address or Google Maps Share link</strong>:',
            es: '<strong>📱 GPS del Celular sobre HTTP (Sin Dominio):</strong> Los navegadores (Chrome en OPPO A79, Edge en PC) bloquean <code>navigator.geolocation</code> en <code>http://</code> a menos que lo actives abajo. Usa <strong>📲 Pedir GPS al Celular (ntfy)</strong>, elige <strong>Casa Guardada / Atajos en 1 Toque</strong> o pega tu <strong>dirección o enlace de Google Maps</strong>:'
        },
        popup_chrome_tip: {
            en: '💡 Chrome / Edge Tip: open menu <strong>⋮ → Save and share → Create shortcut (Open as window)</strong> to pin this translator to your Windows taskbar like a standalone extension.',
            es: '💡 Tip Chrome / Edge: abre el menú <strong>⋮ → Guardar y compartir → Crear acceso directo (Abrir como ventana)</strong> para fijar este traductor en tu barra de Windows como si fuera una app/extensión propia.'
        }
    };

    /* ------------------------------------------------------------------
       Domain Enum & Label Translators (Preserves MySQL keys!)
       ------------------------------------------------------------------ */
    var MOMENT_NAMES = {
        Madrugada: { en: 'Late Night', es: 'Madrugada' },
        Morning: { en: 'Morning', es: 'Mañana' },
        Noon: { en: 'Noon', es: 'Mediodía' },
        Afternoon: { en: 'Afternoon', es: 'Tarde' },
        Night: { en: 'Night', es: 'Noche' }
    };

    var MOOD_NAMES = {
        Happy: { en: 'Happy', es: 'Feliz' },
        Calm: { en: 'Calm', es: 'Tranquilo/a' },
        Excited: { en: 'Excited', es: 'Emocionado/a' },
        Tired: { en: 'Tired', es: 'Cansado/a' },
        Sad: { en: 'Sad', es: 'Triste' },
        Angry: { en: 'Angry', es: 'Enojado/a' },
        Worried: { en: 'Worried', es: 'Preocupado/a' },
        Scared: { en: 'Scared', es: 'Asustado/a' },
        Focused: { en: 'Focused', es: 'Concentrado/a' },
        Motivated: { en: 'Motivated', es: 'Motivado/a' },
        Stressed: { en: 'Stressed', es: 'Estresado/a' },
        Frustrated: { en: 'Frustrated', es: 'Frustrado/a' },
        Bored: { en: 'Bored', es: 'Aburrido/a' },
        Anxious: { en: 'Anxious', es: 'Ansioso/a' },
        Distracted: { en: 'Distracted', es: 'Distraído/a' },
        Desperate: { en: 'Desperate', es: 'Desesperado/a' }
    };

    var DAY_NAMES = {
        dom: { en: 'Sunday', es: 'Domingo', shortEn: 'Sun', shortEs: 'Dom' },
        lun: { en: 'Monday', es: 'Lunes', shortEn: 'Mon', shortEs: 'Lun' },
        mar: { en: 'Tuesday', es: 'Martes', shortEn: 'Tue', shortEs: 'Mar' },
        mie: { en: 'Wednesday', es: 'Miércoles', shortEn: 'Wed', shortEs: 'Mié' },
        jue: { en: 'Thursday', es: 'Jueves', shortEn: 'Thu', shortEs: 'Jue' },
        vie: { en: 'Friday', es: 'Viernes', shortEn: 'Fri', shortEs: 'Vie' },
        sab: { en: 'Saturday', es: 'Sábado', shortEn: 'Sat', shortEs: 'Sáb' },
        Sunday: { en: 'Sunday', es: 'Domingo', shortEn: 'Sun', shortEs: 'Dom' },
        Monday: { en: 'Monday', es: 'Lunes', shortEn: 'Mon', shortEs: 'Lun' },
        Tuesday: { en: 'Tuesday', es: 'Martes', shortEn: 'Tue', shortEs: 'Mar' },
        Wednesday: { en: 'Wednesday', es: 'Miércoles', shortEn: 'Wed', shortEs: 'Mié' },
        Thursday: { en: 'Thursday', es: 'Jueves', shortEn: 'Thu', shortEs: 'Jue' },
        Friday: { en: 'Friday', es: 'Viernes', shortEn: 'Fri', shortEs: 'Vie' },
        Saturday: { en: 'Saturday', es: 'Sábado', shortEn: 'Sat', shortEs: 'Sáb' }
    };

    var CRISIS_TYPES = {
        'Estrés': { en: '😣 Stress', es: '😣 Estrés', plainEn: 'Stress', plainEs: 'Estrés' },
        'Ira / Rabia': { en: '😠 Anger / Rage', es: '😠 Ira / Rabia', plainEn: 'Anger / Rage', plainEs: 'Ira / Rabia' },
        'Ansiedad': { en: '😰 Anxiety', es: '😰 Ansiedad', plainEn: 'Anxiety', plainEs: 'Ansiedad' },
        'Pánico': { en: '🫨 Panic', es: '🫨 Pánico', plainEn: 'Panic', plainEs: 'Pánico' },
        'Llanto / Sobrecarga': { en: '😢 Crying / Overload', es: '😢 Llanto / Sobrecarga', plainEn: 'Crying / Overload', plainEs: 'Llanto / Sobrecarga' },
        'Bloqueo / Saturación': { en: '🧱 Shutdown / Overwhelmed', es: '🧱 Bloqueo / Saturación', plainEn: 'Shutdown / Overwhelmed', plainEs: 'Bloqueo / Saturación' },
        'Insomnio / Agitación': { en: '🌘 Insomnia / Restlessness', es: '🌘 Insomnio / Agitación', plainEn: 'Insomnia / Restlessness', plainEs: 'Insomnio / Agitación' },
        'Tristeza / Desánimo': { en: '😔 Sadness / Low Mood', es: '😔 Tristeza / Desánimo', plainEn: 'Sadness / Low Mood', plainEs: 'Tristeza / Desánimo' },
        'Frustración / Impotencia': { en: '😤 Frustration / Helplessness', es: '😤 Frustración / Impotencia', plainEn: 'Frustration / Helplessness', plainEs: 'Frustración / Impotencia' },
        'Agotamiento Mental': { en: '🪫 Mental Exhaustion', es: '🪫 Agotamiento Mental', plainEn: 'Mental Exhaustion', plainEs: 'Agotamiento Mental' },
        'Otro': { en: '📝 Other', es: '📝 Otro', plainEn: 'Other', plainEs: 'Otro' }
    };

    var CRISIS_TYPES_LOOKUP = {};
    Object.keys(CRISIS_TYPES).forEach(function (k) {
        var entry = CRISIS_TYPES[k];
        CRISIS_TYPES_LOOKUP[k.toLowerCase()] = entry;
        if (entry.plainEn) CRISIS_TYPES_LOOKUP[entry.plainEn.toLowerCase()] = entry;
        if (entry.plainEs) CRISIS_TYPES_LOOKUP[entry.plainEs.toLowerCase()] = entry;
    });
    CRISIS_TYPES_LOOKUP['frustration'] = CRISIS_TYPES['Frustración / Impotencia'];
    CRISIS_TYPES_LOOKUP['frustración'] = CRISIS_TYPES['Frustración / Impotencia'];
    CRISIS_TYPES_LOOKUP['exhaustion'] = CRISIS_TYPES['Agotamiento Mental'];
    CRISIS_TYPES_LOOKUP['agotamiento'] = CRISIS_TYPES['Agotamiento Mental'];

    function getLang() {
        return currentLang;
    }

    function pick(en, es) {
        return currentLang === 'es' ? es : en;
    }

    function locale() {
        return currentLang === 'es' ? 'es-MX' : 'en-US';
    }

    function formatDate(dateVal, opts) {
        var d = dateVal instanceof Date ? dateVal : new Date(dateVal);
        if (Number.isNaN(d.getTime())) return String(dateVal || '');
        return d.toLocaleDateString(locale(), opts || {});
    }

    function momentLabel(momentKey) {
        var entry = MOMENT_NAMES[momentKey];
        if (!entry) return String(momentKey || '');
        return currentLang === 'es' ? entry.es : entry.en;
    }

    function moodLabel(moodKey) {
        var entry = MOOD_NAMES[moodKey];
        if (!entry) return String(moodKey || '');
        return currentLang === 'es' ? entry.es : entry.en;
    }

    function sleepQualityLabel(q) {
        if (q === 'Good') return pick('🟢 Good / Restorative', '🟢 Bueno / Reparador');
        if (q === 'Bad') return pick('🔴 Poor / Heavy', '🔴 Malo / Pesado');
        return pick('🟡 Fair / Light', '🟡 Regular / Ligero');
    }

    function agendaStatusLabel(status) {
        if (status === 'done') return pick('Done', 'Completado');
        if (status === 'in_progress') return pick('In Progress', 'En progreso');
        if (status === 'skipped') return pick('Skipped', 'Omitida (Skip)');
        return pick('To Do', 'Por hacer');
    }

    function workoutStatusLabel(status) {
        var clean = String(status || '').trim().toLowerCase();
        if (clean === 'en_progreso') return pick('In Progress', 'En progreso');
        if (clean === 'pausado') return pick('Paused', 'Pausado');
        if (clean === 'completado') return pick('Completed', 'Completado');
        if (clean === 'omitido' || clean === 'omitida' || clean === 'skipped') return pick('Skipped', 'Omitido');
        return pick('Scheduled', 'Programado');
    }

    function agendaBlockLabel(blockKey) {
        if (blockKey === 'manana') return pick('Morning', 'Mañana');
        if (blockKey === 'cole' || blockKey === 'escuela') return pick('At School / Classes', 'En Escuela / Clases');
        if (blockKey === 'tarde') return pick('Afternoon', 'Tarde');
        if (blockKey === 'noche') return pick('Night', 'Noche');
        return String(blockKey || '');
    }

    function agendaDayName(dayKeyOrEn, shortForm) {
        var d = DAY_NAMES[dayKeyOrEn];
        if (!d) return String(dayKeyOrEn || '');
        if (shortForm) return currentLang === 'es' ? d.shortEs : d.shortEn;
        return currentLang === 'es' ? d.es : d.en;
    }

    function crisisTypeLabel(val, plain, explicitLang) {
        var raw = String(val || '').trim();
        var c = CRISIS_TYPES[raw] || CRISIS_TYPES_LOOKUP[raw.toLowerCase()];
        if (!c) return raw;
        var targetLang = (explicitLang === 'es' || explicitLang === 'en') ? explicitLang : currentLang;
        if (plain) return targetLang === 'es' ? c.plainEs : c.plainEn;
        return targetLang === 'es' ? c.es : c.en;
    }

    function crisisIntensityLabel(lvl) {
        var n = Math.min(5, Math.max(1, Number(lvl) || 3));
        var map = {
            1: ['1 · Mild', '1 · Leve'],
            2: ['2 · Moderate', '2 · Moderada'],
            3: ['3 · Strong', '3 · Fuerte'],
            4: ['4 · Very Strong', '4 · Muy Fuerte'],
            5: ['5 · Severe', '5 · Severa']
        };
        return currentLang === 'es' ? map[n][1] : map[n][0];
    }

    function musicStatusLabel(statusKey) {
        if (statusKey === 'dominada') return pick('Mastered', 'Dominada');
        if (statusKey === 'en_progreso') return pick('In Progress', 'En Progreso');
        return pick('To Study', 'Por Estudiar');
    }

    function musicLanguageLabel(langKey) {
        if (langKey === 'en') return pick('English', 'Inglés');
        if (langKey === 'kr') return pick('Korean (한국어)', 'Coreano (한국어)');
        if (langKey === 'other') return pick('Other', 'Otro');
        return pick('English + Korean (K-Pop)', 'Inglés + Coreano (K-Pop)');
    }

    function translatePattern(text) {
        var s = String(text || '');
        var trim = s.trim();
        if (!trim) return s;

        var m;
        // 0 / 32 characters <-> 0 / 32 caracteres
        if ((m = trim.match(/^(\d+)\s*\/\s*32\s*(characters|caracteres)$/i))) {
            return m[1] + ' / 32 ' + pick('characters', 'caracteres');
        }
        // Intensity 3/5 <-> Intensidad 3/5
        if ((m = trim.match(/^(Intensity|Intensidad)\s*(\d+)\s*\/\s*5$/i))) {
            return pick('Intensity', 'Intensidad') + ' ' + m[2] + '/5';
        }
        // 0 words · 0 chars <-> 0 palabras · 0 caracteres
        if ((m = trim.match(/^(\d+)\s*(word|words|palabra|palabras)\s*·\s*(\d+)\s*(char|chars|carácter|caracteres)$/i))) {
            var w = Number(m[1]);
            var wLbl = w === 1 ? pick('word', 'palabra') : pick('words', 'palabras');
            return w + ' ' + wLbl + ' · ' + m[3] + ' ' + pick('chars', 'caracteres');
        }
        // Translation (Noun) <-> Traducción (Noun)
        if ((m = trim.match(/^(Translation|Traducción)\s*\(([^)]+)\)$/i))) {
            return pick('Translation', 'Traducción') + ' (' + m[2] + ')';
        }
        // Pronunciación / Romanization: xxx <-> Pronunciation / Romanization: xxx
        if ((m = trim.match(/^(Pronunciation|Pronunciación)\s*\/\s*Romanization:\s*(.+)$/i))) {
            return pick('Pronunciation / Romanization', 'Pronunciación / Romanización') + ': ' + m[2];
        }
        // Otras formas / matices: xxx <-> Other forms / nuances: xxx
        if ((m = trim.match(/^(Other forms \/ nuances|Otras formas \/ matices):\s*(.+)$/i))) {
            return pick('Other forms / nuances', 'Otras formas / matices') + ': ' + m[2];
        }
        // Ejemplo: xxx <-> Example: xxx
        if ((m = trim.match(/^(Example|Ejemplo):\s*(.+)$/i))) {
            return pick('Example', 'Ejemplo') + ': ' + m[2];
        }
        // Moment: Late Night <-> Momento: Madrugada
        if ((m = trim.match(/^(Moment|Momento):\s*(.+)$/i))) {
            var rawMom = m[2].trim();
            var key = rawMom === 'Late Night' || rawMom === 'Madrugada' ? 'Madrugada'
                : (rawMom === 'Morning' || rawMom === 'Mañana' ? 'Morning'
                    : (rawMom === 'Noon' || rawMom === 'Mediodía' ? 'Noon'
                        : (rawMom === 'Afternoon' || rawMom === 'Tarde' ? 'Afternoon'
                            : (rawMom === 'Night' || rawMom === 'Noche' ? 'Night' : rawMom))));
            return pick('Moment: ', 'Momento: ') + momentLabel(key);
        }
        if ((m = trim.match(/^(Current moment|Momento actual):\s*(.+)$/i))) {
            var rm = m[2].trim();
            var mk = rm === 'Late Night' || rm === 'Madrugada' ? 'Madrugada'
                : (rm === 'Morning' || rm === 'Mañana' ? 'Morning'
                    : (rm === 'Noon' || rm === 'Mediodía' ? 'Noon'
                        : (rm === 'Afternoon' || rm === 'Tarde' ? 'Afternoon'
                            : (rm === 'Night' || rm === 'Noche' ? 'Night' : rm))));
            return pick('Current moment: ', 'Momento actual: ') + momentLabel(mk);
        }
        // 0 classes <-> 0 clases
        if ((m = trim.match(/^(\d+)\s*(classes|class\(es\)|clases|clase\(s\))$/i))) {
            return m[1] + ' ' + (Number(m[1]) === 1 ? pick('class', 'clase') : pick('classes', 'clases'));
        }
        // 0 / 250 max <-> 0 / 250 máx.
        if ((m = trim.match(/^(\d+)\s*\/\s*(\d+)\s*(max|máx\.?)$/i))) {
            return m[1] + ' / ' + m[2] + ' ' + pick('max', 'máx.');
        }
        // Page N <-> Página N
        if ((m = trim.match(/^(Page|Página)\s+(\d+)$/i))) {
            return pick('Page', 'Página') + ' ' + m[2];
        }
        // N lines · Read-only <-> N líneas · Solo lectura (or bare N lines <-> N líneas)
        if ((m = trim.match(/^(\d+)\s*(lines|líneas)(?:\s*·\s*(Read-only|Solo lectura))?$/i))) {
            var lineUnit = Number(m[1]) === 1 ? pick('line', 'línea') : pick('lines', 'líneas');
            return m[3] ? (m[1] + ' ' + lineUnit + ' · ' + pick('Read-only', 'Solo lectura')) : (m[1] + ' ' + lineUnit);
        }
        // ⏳ Postpone: <detail> <-> ⏳ Posponer: <detail>
        if ((m = trim.match(/^⏳\s*(Postpone|Posponer)\s*:\s*(.+)$/i))) {
            return '⏳ ' + pick('Postpone', 'Posponer') + ': ' + translateText(m[2]);
        }
        // Lyrics language section titles / tabs (optionally followed by "(N lines)" / "(N líneas)")
        if ((m = trim.match(/^(🎵\s*Original(?:\s*\((?:Native Mix|Mezcla Nativa)\))?|🇰🇷\s*(?:Korean|Coreano)(?:\s*\((?:Korean\s*\+\s*Romanization|Solo Coreano\s*\+\s*Romanización)\))?|🇺🇸\s*(?:English|Inglés)(?:\s*\((?:English|Lyrics)\))?|🇯🇵\s*(?:Japanese|Japonés)(?:\s*\(日本語\s*\+\s*Romaji\))?|🇪🇸\s*(?:Spanish|Español)(?:\s*\((?:Translation|Traducción)\))?)(?:\s*\((\d+)\s*(lines|líneas)\))?$/i))) {
            var rawHead = m[1].trim();
            var headMap = [
                [/^🎵\s*Original\s*\(/i, ['🎵 Original (Native Mix)', '🎵 Original (Mezcla Nativa)']],
                [/^🎵\s*Original$/i, ['🎵 Original', '🎵 Original']],
                [/^🇰🇷\s*(?:Korean|Coreano)\s*\(/i, ['🇰🇷 Korean (Korean + Romanization)', '🇰🇷 Coreano (Solo Coreano + Romanización)']],
                [/^🇰🇷\s*(?:Korean|Coreano)$/i, ['🇰🇷 Korean', '🇰🇷 Coreano']],
                [/^🇺🇸\s*(?:English|Inglés)\s*\(/i, ['🇺🇸 English (Lyrics)', '🇺🇸 Inglés (English)']],
                [/^🇺🇸\s*(?:English|Inglés)$/i, ['🇺🇸 English', '🇺🇸 Inglés']],
                [/^🇯🇵\s*(?:Japanese|Japonés)\s*\(/i, ['🇯🇵 Japanese (日本語 + Romaji)', '🇯🇵 Japonés (日本語 + Romaji)']],
                [/^🇯🇵\s*(?:Japanese|Japonés)$/i, ['🇯🇵 Japanese', '🇯🇵 Japonés']],
                [/^🇪🇸\s*(?:Spanish|Español)\s*\(/i, ['🇪🇸 Spanish (Translation)', '🇪🇸 Español (Traducción)']],
                [/^🇪🇸\s*(?:Spanish|Español)$/i, ['🇪🇸 Spanish', '🇪🇸 Español']]
            ];
            var mappedHead = rawHead;
            for (var hi = 0; hi < headMap.length; hi++) {
                if (headMap[hi][0].test(rawHead)) {
                    mappedHead = pick(headMap[hi][1][0], headMap[hi][1][1]);
                    break;
                }
            }
            if (m[2]) {
                var secUnit = Number(m[2]) === 1 ? pick('line', 'línea') : pick('lines', 'líneas');
                return mappedHead + ' (' + m[2] + ' ' + secUnit + ')';
            }
            return mappedHead;
        }
        // Modal titles with dynamic song/artist/album names
        if ((m = trim.match(/^(?:Edit Song|Editar canción):\s*(.+)$/i))) {
            return pick('Edit Song: ', 'Editar canción: ') + m[1];
        }
        if ((m = trim.match(/^(?:Edit Artist|Editar artista):\s*(.+)$/i))) {
            return pick('Edit Artist: ', 'Editar artista: ') + m[1];
        }
        if ((m = trim.match(/^(?:Edit Album|Editar álbum):\s*(.+)$/i))) {
            return pick('Edit Album: ', 'Editar álbum: ') + m[1];
        }
        if ((m = trim.match(/^(?:Studying|Estudiando):\s*(.+)$/i))) {
            return pick('Studying: ', 'Estudiando: ') + m[1];
        }
        // Prefixed error messages with appended server/system error
        if ((m = trim.match(/^(?:Failed to send encrypted notes|No se pudieron enviar las notas cifradas):\s*(.+)$/i))) {
            return pick('Failed to send encrypted notes: ', 'No se pudieron enviar las notas cifradas: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^(?:Failed to send entry|No se pudo enviar la entrada):\s*(.+)$/i))) {
            return pick('Failed to send entry: ', 'No se pudo enviar la entrada: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^(?:Failed to send note|No se pudo enviar la nota):\s*(.+)$/i))) {
            return pick('Failed to send note: ', 'No se pudo enviar la nota: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^(?:Could not load music catalog|No se pudo cargar el catálogo musical):\s*(.+)$/i))) {
            return pick('Could not load music catalog: ', 'No se pudo cargar el catálogo musical: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^(?:Could not read file|No se pudo leer el archivo):\s*(.+)$/i))) {
            return pick('Could not read file: ', 'No se pudo leer el archivo: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^(?:Playback link mode set to|Modo de enlace configurado a):\s*(.+)$/i))) {
            return pick('Playback link mode set to: ', 'Modo de enlace configurado a: ') + m[1];
        }
        // Welcome & Session
        if ((m = trim.match(/^(?:Welcome,|¡Bienvenido\(a\),)\s*(.+)!\s*(?:Your session stays active until Sunday at 00:00\.?|Tu sesión permanece activa hasta el domingo a las 00:00\.?)$/i))) {
            return pick(
                'Welcome, ' + m[1] + '! Your session stays active until Sunday at 00:00.',
                '¡Bienvenido(a), ' + m[1] + '! Tu sesión permanece activa hasta el domingo a las 00:00.'
            );
        }
        // Dynamic server responses with IDs, counts, timestamps, or headings
        if ((m = trim.match(/^Late bedtime \(([^)]+)\) saved! Complete your wake-up time when you get up\.$/i))
            || (m = trim.match(/^¡Hora de dormir tardía \(([^)]+)\) guardada! Completa tu hora de despertar cuando te levantes\.$/i))) {
            return pick(
                'Late bedtime (' + m[1] + ') saved! Complete your wake-up time when you get up.',
                '¡Hora de dormir tardía (' + m[1] + ') guardada! Completa tu hora de despertar cuando te levantes.'
            );
        }
        if ((m = trim.match(/^Late bedtime \(([^)]+)\) saved! We will remind you at ([^\s]+) to log your wake-up time\.$/i))
            || (m = trim.match(/^¡Hora de dormir tardía \(([^)]+)\) guardada! Te recordaremos a las ([^\s]+) para registrar tu despertar\.$/i))) {
            return pick(
                'Late bedtime (' + m[1] + ') saved! We will remind you at ' + m[2] + ' to log your wake-up time.',
                '¡Hora de dormir tardía (' + m[1] + ') guardada! Te recordaremos a las ' + m[2] + ' para registrar tu despertar.'
            );
        }
        if ((m = trim.match(/^Bedtime \(([^)]+)\) saved! We will remind you at ([^\s]+) to log your wake-up time\.$/i))
            || (m = trim.match(/^¡Hora de dormir \(([^)]+)\) guardada! Te recordaremos a las ([^\s]+) para registrar tu despertar\.$/i))) {
            return pick(
                'Bedtime (' + m[1] + ') saved! We will remind you at ' + m[2] + ' to log your wake-up time.',
                '¡Hora de dormir (' + m[1] + ') guardada! Te recordaremos a las ' + m[2] + ' para registrar tu despertar.'
            );
        }
        if ((m = trim.match(/^You logged bedtime at ([^\s]+)\. Tap to record when you woke up\.$/i))
            || (m = trim.match(/^Registraste tu hora de dormir a las ([^\s]+)\. Toca para registrar a qué hora despertaste\.$/i))) {
            return pick(
                'You logged bedtime at ' + m[1] + '. Tap to record when you woke up.',
                'Registraste tu hora de dormir a las ' + m[1] + '. Toca para registrar a qué hora despertaste.'
            );
        }
        if ((m = trim.match(/^(?:Note encrypted with password and saved locally|Nota cifrada con contraseña y guardada localmente)\s*\(([^)]+)\)\.?$/i))) {
            return pick(
                'Note encrypted with password and saved locally (' + m[1] + ').',
                'Nota cifrada con contraseña y guardada localmente (' + m[1] + ').'
            );
        }
        if ((m = trim.match(/^Today already has a journal entry \(([^)]+)\);\s*"Nothing to report\." was skipped\.?$/i))
            || (m = trim.match(/^Hoy ya tiene una entrada en el diario \(([^)]+)\);\s*se omitió "Nothing to report\."\.?$/i))) {
            return pick(
                'Today already has a journal entry (' + m[1] + '); "Nothing to report." was skipped.',
                'Hoy ya tiene una entrada en el diario (' + m[1] + '); se omitió "Nothing to report.".'
            );
        }
        if ((m = trim.match(/^(?:Marked|Se marcó)\s*"([^"]+)"\s*(?:as|como)\s*"Nothing to report\."\.?$/i))) {
            return pick(
                'Marked "' + m[1] + '" as "Nothing to report.".',
                'Se marcó "' + m[1] + '" como "Nothing to report.".'
            );
        }
        if ((m = trim.match(/^Filled (\d+) missing day\(s\) with "Nothing to report\."\.?$/i))
            || (m = trim.match(/^Se llenaron (\d+) día\(s\) faltante\(s\) con "Nothing to report\."\.?$/i))) {
            return pick(
                'Filled ' + m[1] + ' missing day(s) with "Nothing to report.".',
                'Se llenaron ' + m[1] + ' día(s) faltante(s) con "Nothing to report.".'
            );
        }
        if ((m = trim.match(/^(?:Field|El campo)\s+([a-zA-Z0-9_]+)\s+(?:must be a boolean|debe ser booleano \(sí\/no\))\.?$/i))) {
            return pick('Field ' + m[1] + ' must be a boolean.', 'El campo ' + m[1] + ' debe ser booleano (sí/no).');
        }
        if ((m = trim.match(/^(?:Field|El campo)\s+([a-zA-Z0-9_]+)\s+(?:must use HH:MM format|debe usar formato HH:MM)\s*\(00:00 - 23:59\)\.?$/i))) {
            return pick(
                'Field ' + m[1] + ' must use HH:MM format (00:00 - 23:59).',
                'El campo ' + m[1] + ' debe usar formato HH:MM (00:00 - 23:59).'
            );
        }
        if ((m = trim.match(/^(?:Write the crisis reason or trigger \(max|Escribe el motivo o detonante de la crisis \(máx\.)\s*(\d+)\s*(?:characters|caracteres)\)\.?$/i))) {
            return pick(
                'Write the crisis reason or trigger (max ' + m[1] + ' characters).',
                'Escribe el motivo o detonante de la crisis (máx. ' + m[1] + ' caracteres).'
            );
        }
        if ((m = trim.match(/^(?:You must complete the previous lesson first:|Debes completar primero la lección previa:)\s*"([^"]+)"\.?$/i))) {
            return pick(
                'You must complete the previous lesson first: "' + m[1] + '".',
                'Debes completar primero la lección previa: "' + m[1] + '".'
            );
        }
        if ((m = trim.match(/^(?:You cannot advance before finishing:|No puedes avanzar sin terminar antes:)\s*"([^"]+)"\.?$/i))) {
            return pick(
                'You cannot advance before finishing: "' + m[1] + '".',
                'No puedes avanzar sin terminar antes: "' + m[1] + '".'
            );
        }
        if ((m = trim.match(/^Synced (\d+) schedule item\(s\) to Weekly Agenda(.*)$/i))) {
            var tailEs = m[2] ? m[2].replace(/\((\d+) vacation day\(s\) skipped\)/i, '($1 día(s) de vacaciones omitidos)') : '';
            return pick(
                'Synced ' + m[1] + ' schedule item(s) to Weekly Agenda' + (m[2] || ''),
                'Se sincronizaron ' + m[1] + ' actividades a tu Agenda Semanal' + tailEs
            );
        }
        if ((m = trim.match(/^Se sincronizaron (\d+) actividades a tu Agenda Semanal(.*)$/i))) {
            var tailEn = m[2] ? m[2].replace(/\((\d+) día\(s\) de vacaciones omitidos\)/i, '($1 vacation day(s) skipped)') : '';
            return pick(
                'Synced ' + m[1] + ' schedule item(s) to Weekly Agenda' + tailEn,
                'Se sincronizaron ' + m[1] + ' actividades a tu Agenda Semanal' + (m[2] || '')
            );
        }
        if ((m = trim.match(/^(?:Journal decrypted and downloaded|Diario descifrado y descargado)\s*\(([^)]+)\)\.?$/i))) {
            return pick(
                'Journal decrypted and downloaded (' + m[1] + ').',
                'Diario descifrado y descargado (' + m[1] + ').'
            );
        }
        if ((m = trim.match(/^(\d+)\s+(activity|activities|actividad|actividades)$/i))) {
            var actCount = Number(m[1]);
            return m[1] + ' ' + (actCount === 1 ? pick('activity', 'actividad') : pick('activities', 'actividades'));
        }
        if ((m = trim.match(/^(?:Failed to reschedule activity|No se pudo reagendar la actividad):\s*(.+)$/i))) {
            return pick('Failed to reschedule activity: ', 'No se pudo reagendar la actividad: ') + translateText(m[1]);
        }
        if ((m = trim.match(/^🎓\s*(?:Recorded average|Promedio capturado):\s*([0-9.]+)\s*\((\d+)\/(\d+)\s*(?:classes|materias)\)$/i))) {
            return pick(
                '🎓 Recorded average: ' + m[1] + ' (' + m[2] + '/' + m[3] + ' classes)',
                '🎓 Promedio capturado: ' + m[1] + ' (' + m[2] + '/' + m[3] + ' materias)'
            );
        }
        if ((m = trim.match(/^🎓\s*(?:Average|Promedio):\s*([0-9.]+)$/i))) {
            return pick('🎓 Average: ', '🎓 Promedio: ') + m[1];
        }
        if ((m = trim.match(/^⏳\s*(?:1 hour in progress|Llevas 1 hora en progreso):\s*(.+)$/i))) {
            return pick('⏳ 1 hour in progress: ', '⏳ Llevas 1 hora en progreso: ') + m[1];
        }
        if ((m = trim.match(/^(?:In|En)\s+(\d+)\s*min:\s*(.+)$/i))) {
            return pick('In ' + m[1] + ' min: ', 'En ' + m[1] + ' min: ') + m[2];
        }
        if ((m = trim.match(/^(?:Starting now:|¡Es hora!)\s*(.+)$/i))) {
            return pick('Starting now: ', '¡Es hora! ') + m[1];
        }
        if ((m = trim.match(/^(\d+)\s*min overdue:\s*(.+)$/i))
            || (m = trim.match(/^Hace\s+(\d+)\s*min\s*\(pendiente\):\s*(.+)$/i))) {
            return pick(m[1] + ' min overdue: ', 'Hace ' + m[1] + ' min (pendiente): ') + m[2];
        }
        if ((m = trim.match(/^⏱️\s*(?:Time's up|Tiempo terminado):\s*(.+)$/i))) {
            return pick("⏱️ Time's up: ", '⏱️ Tiempo terminado: ') + m[1];
        }
        if ((m = trim.match(/^⏱️\s*(?:(\d+)\s*min left|Quedan\s*(\d+)\s*min):\s*(.+)$/i))) {
            var leadM = m[1] || m[2];
            var actM = m[3];
            return pick('⏱️ ' + leadM + ' min left: ', '⏱️ Quedan ' + leadM + ' min: ') + actM;
        }
        if ((m = trim.match(/^Your activity ends at\s+(\d{2}:\d{2})\.$/i))
            || (m = trim.match(/^Tu actividad termina a las\s+(\d{2}:\d{2})\.$/i))) {
            return pick('Your activity ends at ' + m[1] + '.', 'Tu actividad termina a las ' + m[1] + '.');
        }
        if ((m = trim.match(/^Started at\s+(\d{2}:\d{2})\s*·\s*(\d+)\s*(?:item|items)\s*shifted\.$/i))
            || (m = trim.match(/^Iniciada a las\s+(\d{2}:\d{2})\s*·\s*(\d+)\s*(?:elemento recorrido|elementos recorridos)\.$/i))) {
            var sCount = Number(m[2]);
            return pick(
                'Started at ' + m[1] + ' · ' + m[2] + ' ' + (sCount === 1 ? 'item' : 'items') + ' shifted.',
                'Iniciada a las ' + m[1] + ' · ' + m[2] + ' ' + (sCount === 1 ? 'elemento recorrido' : 'elementos recorridos') + '.'
            );
        }
        if ((m = trim.match(/^Started at\s+(\d{2}:\d{2})\.$/i))
            || (m = trim.match(/^Iniciada a las\s+(\d{2}:\d{2})\.$/i))) {
            return pick('Started at ' + m[1] + '.', 'Iniciada a las ' + m[1] + '.');
        }
        if ((m = trim.match(/^Your\s+(\d{2}:\d{2})–(\d{2}:\d{2})\s*\((\d+)\s*min\)\s*block has ended\.\s*Did you finish this activity\?$/i))
            || (m = trim.match(/^Terminó el bloque de\s+(\d{2}:\d{2})–(\d{2}:\d{2})\s*\((\d+)\s*min\)\.\s*¿Ya terminaste esta actividad\?$/i))) {
            return pick(
                'Your ' + m[1] + '–' + m[2] + ' (' + m[3] + ' min) block has ended. Did you finish this activity?',
                'Terminó el bloque de ' + m[1] + '–' + m[2] + ' (' + m[3] + ' min). ¿Ya terminaste esta actividad?'
            );
        }
        if ((m = trim.match(/^(?:Conflicts with|Choca con)\s+"(.+?)"\s*\((University|Universidad|Personal)\s*·\s*([^)]+)\)$/i))) {
            var cCat = /^uni/i.test(m[2]) ? pick('University', 'Universidad') : 'Personal';
            return pick(
                'Conflicts with "' + m[1] + '" (' + cCat + ' · ' + m[3] + ')',
                'Choca con "' + m[1] + '" (' + cCat + ' · ' + m[3] + ')'
            );
        }
        if ((m = trim.match(/^Task postponed to\s+(\d{2}:\d{2})\s+and\s+(\d+)\s+upcoming activit(?:y|ies) shifted\.?$/i))
            || (m = trim.match(/^Tarea pospuesta a\s+(\d{2}:\d{2})\s+y\s+(\d+)\s+actividad(?:es)? siguientes? recorridas?\.?$/i))) {
            var nShift = Number(m[2]);
            return pick(
                'Task postponed to ' + m[1] + ' and ' + nShift + ' ' + (nShift === 1 ? 'upcoming activity' : 'upcoming activities') + ' shifted.',
                'Tarea pospuesta a ' + m[1] + ' y ' + nShift + ' ' + (nShift === 1 ? 'actividad siguiente recorrida' : 'actividades siguientes recorridas') + '.'
            );
        }
        if ((m = trim.match(/^(?:Score|Aciertos):\s*(\d+)\s*\/\s*(\d+)$/i))) {
            return pick('Score: ', 'Aciertos: ') + m[1] + ' / ' + m[2];
        }
        if ((m = trim.match(/^(\d+)\s+(?:record|records|registro|registros)$/i))) {
            var recCount = Number(m[1]);
            return m[1] + ' ' + (recCount === 1 ? pick('record', 'registro') : pick('records', 'registros'));
        }
        if ((m = trim.match(/^(?:Active key|Clave activa):\s*(.+)$/i))) {
            return pick('Active key: ', 'Clave activa: ') + m[1];
        }
        if ((m = trim.match(/^(?:Match|Coincidencia):\s*(\d+)%$/i))) {
            return pick('Match: ' + m[1] + '%', 'Coincidencia: ' + m[1] + '%');
        }
        if ((m = trim.match(/^(?:This and following|Esta y las siguientes)\s*\(\+(\d+)\)$/i))) {
            return pick('This and following (+' + m[1] + ')', 'Esta y las siguientes (+' + m[1] + ')');
        }
        if ((m = trim.match(/^📅\s*Will be created across (\d+) days:\s*(.+?)\s*[–-]\s*(.+)$/i))
            || (m = trim.match(/^📅\s*Se creará en (\d+) días:\s*del\s+(.+?)\s+al\s+(.+)$/i))) {
            return pick(
                '📅 Will be created across ' + m[1] + ' days: ' + m[2] + ' – ' + m[3],
                '📅 Se creará en ' + m[1] + ' días: del ' + m[2] + ' al ' + m[3]
            );
        }
        if ((m = trim.match(/^Removed (\d+) occurrences from this recurring series\.?$/i))
            || (m = trim.match(/^Se eliminaron (\d+) ocurrencias de la serie repetitiva\.?$/i))) {
            return pick(
                'Removed ' + m[1] + ' occurrences from this recurring series.',
                'Se eliminaron ' + m[1] + ' ocurrencias de la serie repetitiva.'
            );
        }
        if ((m = trim.match(/^Updated this activity and (\d+) following\.?$/i))
            || (m = trim.match(/^Actividad y (\d+) siguientes? actualizadas?\.?$/i))) {
            var updN = Number(m[1]);
            return pick(
                'Updated this activity and ' + updN + ' following.',
                'Actividad y ' + updN + ' ' + (updN === 1 ? 'siguiente actualizada' : 'siguientes actualizadas') + '.'
            );
        }
        if ((m = trim.match(/^(?:Smart commute alerts|Alertas inteligentes(?:\s+de\s+traslado)?)\s+(active|activas)\s*·\s*\+(\d+)\s*min\s*(?:buffer|margen|extra)\s*·\s*(?:repeat every|repetir cada)\s*(\d+)\s*min\s*·\s*(?:Near|Cerca):\s*([0-9,\s]+)\s*min\s*·\s*(?:Radius|Radio):\s*([0-9.]+)\s*km$/i))) {
            return pick(
                'Smart commute alerts active · +' + m[2] + ' min buffer · repeat every ' + m[3] + ' min · Near: ' + m[4].trim() + ' min · Radius: ' + m[5] + ' km',
                'Alertas inteligentes activas · +' + m[2] + ' min extra · repetir cada ' + m[3] + ' min · Cerca: ' + m[4].trim() + ' min · Radio: ' + m[5] + ' km'
            );
        }
        if ((m = trim.match(/^(?:Smart commute alerts|Alertas inteligentes(?:\s+de\s+traslado)?)\s+(paused|pausadas)\s*·\s*(?:(?:Configured|Configurado):\s*)?\+(\d+)\s*min\s*(?:buffer|margen|extra)\s*·\s*(?:repeat every|every|repetir cada|cada)\s*(\d+)\s*min\s*·\s*(?:Near|Cerca):\s*([0-9,\s]+)\s*min\s*·\s*(?:Radius|Radio):\s*([0-9.]+)\s*km$/i))) {
            return pick(
                'Smart commute alerts paused · Configured: +' + m[2] + ' min buffer · every ' + m[3] + ' min · Near: ' + m[4].trim() + ' min · Radius: ' + m[5] + ' km',
                'Alertas inteligentes pausadas · Configurado: +' + m[2] + ' min extra · cada ' + m[3] + ' min · Cerca: ' + m[4].trim() + ' min · Radio: ' + m[5] + ' km'
            );
        }
        if ((m = trim.match(/^(?:On site \/ Near|En sitio \/ Cerca)\s*\(([^)]+)\)\s*→\s*(?:Alerts|Avisos)\s+(.+?)\s+(?:before|antes)$/i))) {
            return pick(
                'On site / Near (' + m[1] + ') → Alerts ' + m[2] + ' before',
                'En sitio / Cerca (' + m[1] + ') → Avisos ' + m[2] + ' antes'
            );
        }
        if ((m = trim.match(/^(?:Estimated drive|Trayecto estimado):\s*(\d+)\s*min\s*\(([^·)]+)·\s*([^)]+)\)\s*→\s*(?:Alerts from|Avisos desde)\s*(\d+)\s*min\s*(?:before every|antes cada)\s*(\d+)\s*min\s*\(([^)]+)\)\s*(?:until tapping OK|hasta presionar OK)$/i))) {
            var trLabel = translateText(m[3].trim());
            return pick(
                'Estimated drive: ' + m[1] + ' min (' + m[2].trim() + ' · ' + trLabel + ') → Alerts from ' + m[4] + ' min before every ' + m[5] + ' min (' + m[6] + ') until tapping OK',
                'Trayecto estimado: ' + m[1] + ' min (' + m[2].trim() + ' · ' + trLabel + ') → Avisos desde ' + m[4] + ' min antes cada ' + m[5] + ' min (' + m[6] + ') hasta presionar OK'
            );
        }
        if ((m = trim.match(/^(?:Paused reminders for|Avisos pausados para)\s+"(.+)"\.?$/i))) {
            return pick('Paused reminders for "' + m[1] + '".', 'Avisos pausados para "' + m[1] + '".');
        }
        if ((m = trim.match(/^(?:Resumed reminders for|Avisos reanudados para)\s+"(.+)"\.?$/i))) {
            return pick('Resumed reminders for "' + m[1] + '".', 'Avisos reanudados para "' + m[1] + '".');
        }
        if ((m = trim.match(/^Duration for (meal|break|nap) must be an integer between (\d+) and (\d+) minutes\.?$/i))
            || (m = trim.match(/^La duración para (meal|break|nap) debe ser un entero entre (\d+) y (\d+) minutos\.?$/i))) {
            return pick(
                'Duration for ' + m[1] + ' must be an integer between ' + m[2] + ' and ' + m[3] + ' minutes.',
                'La duración para ' + m[1] + ' debe ser un entero entre ' + m[2] + ' y ' + m[3] + ' minutos.'
            );
        }
        if ((m = trim.match(/^⏱️ (\d+) min left in (meal|break|nap):\s*(.+)$/i))
            || (m = trim.match(/^⏱️ Quedan (\d+) min de (comida|break|siesta):\s*(.+)$/i))) {
            var kindMap = {
                meal: ['meal', 'comida'],
                comida: ['meal', 'comida'],
                break: ['break', 'break'],
                nap: ['nap', 'siesta'],
                siesta: ['nap', 'siesta']
            };
            var kPair = kindMap[String(m[2]).toLowerCase()] || ['break', 'break'];
            return pick(
                '⏱️ ' + m[1] + ' min left in ' + kPair[0] + ': ' + m[3],
                '⏱️ Quedan ' + m[1] + ' min de ' + kPair[1] + ': ' + m[3]
            );
        }
        if ((m = trim.match(/^Your (.+) block ends at (\d{2}:\d{2})\.\s*Get ready to resume your schedule\.?$/i))
            || (m = trim.match(/^Tu bloque de (.+) termina a las (\d{2}:\d{2})\.\s*Prepárate para retomar tus actividades\.?$/i))) {
            return pick(
                'Your ' + m[1] + ' block ends at ' + m[2] + '. Get ready to resume your schedule.',
                'Tu bloque de ' + m[1] + ' termina a las ' + m[2] + '. Prepárate para retomar tus actividades.'
            );
        }
        if ((m = trim.match(/^Postponed to tomorrow \((\d{4}-\d{2}-\d{2})\) at (\d{2}:\d{2})\.?$/i))
            || (m = trim.match(/^Pospuesto para mañana \((\d{4}-\d{2}-\d{2})\) a las (\d{2}:\d{2})\.?$/i))) {
            return pick(
                'Postponed to tomorrow (' + m[1] + ') at ' + m[2] + '.',
                'Pospuesto para mañana (' + m[1] + ') a las ' + m[2] + '.'
            );
        }
        if ((m = trim.match(/^Postponed to (\d{4}-\d{2}-\d{2}) at (\d{2}:\d{2})\.?$/i))
            || (m = trim.match(/^Pospuesto para el (\d{4}-\d{2}-\d{2}) a las (\d{2}:\d{2})\.?$/i))) {
            return pick(
                'Postponed to ' + m[1] + ' at ' + m[2] + '.',
                'Pospuesto para el ' + m[1] + ' a las ' + m[2] + '.'
            );
        }
        if ((m = trim.match(/^☕ Break in 15 min:\s*(.+?)\s*\((\d{2}:\d{2})\)$/i))
            || (m = trim.match(/^☕ Break en 15 min:\s*(.+?)\s*\((\d{2}:\d{2})\)$/i))) {
            return pick(
                '☕ Break in 15 min: ' + m[1] + ' (' + m[2] + ')',
                '☕ Break en 15 min: ' + m[1] + ' (' + m[2] + ')'
            );
        }
        if ((m = trim.match(/^☕ Upcoming break in 15 min:\s*(.+?)\s*\((\d{2}:\d{2})\s*·\s*(\d+)\s*min\)$/i))
            || (m = trim.match(/^☕ Próximo bloque de break en 15 min:\s*(.+?)\s*\((\d{2}:\d{2})\s*·\s*(\d+)\s*min\)$/i))) {
            return pick(
                '☕ Upcoming break in 15 min: ' + m[1] + ' (' + m[2] + ' · ' + m[3] + ' min)',
                '☕ Próximo bloque de break en 15 min: ' + m[1] + ' (' + m[2] + ' · ' + m[3] + ' min)'
            );
        }
        if ((m = trim.match(/^⏱️ Time's up \((meal|break|nap)\):\s*(.+)$/i))
            || (m = trim.match(/^⏱️ Tiempo terminado \((comida|break|siesta)\):\s*(.+)$/i))) {
            var endedKindMap = {
                meal: ['meal', 'comida'],
                comida: ['meal', 'comida'],
                break: ['break', 'break'],
                nap: ['nap', 'siesta'],
                siesta: ['nap', 'siesta']
            };
            var ekPair = endedKindMap[String(m[1]).toLowerCase()] || ['break', 'break'];
            return pick(
                "⏱️ Time's up (" + ekPair[0] + '): ' + m[2],
                '⏱️ Tiempo terminado (' + ekPair[1] + '): ' + m[2]
            );
        }
        if ((m = trim.match(/^Your (.+) block ended at (\d{2}:\d{2}) \((\d+) min\)\.\s*Did you finish\?$/i))
            || (m = trim.match(/^Tu bloque de (.+) terminó a las (\d{2}:\d{2}) \((\d+) min\)\.\s*¿Ya terminaste\?$/i))) {
            return pick(
                'Your ' + m[1] + ' block ended at ' + m[2] + ' (' + m[3] + ' min). Did you finish?',
                'Tu bloque de ' + m[1] + ' terminó a las ' + m[2] + ' (' + m[3] + ' min). ¿Ya terminaste?'
            );
        }
        if ((m = trim.match(/^⏱️ Workout time's up:\s*(.+)$/i))
            || (m = trim.match(/^⏱️ Tiempo de entrenamiento terminado:\s*(.+)$/i))) {
            return pick(
                "⏱️ Workout time's up: " + m[1],
                '⏱️ Tiempo de entrenamiento terminado: ' + m[1]
            );
        }
        if ((m = trim.match(/^Your (.+) session ended at (\d{2}:\d{2}) \((\d+) min\)\.\s*Did you finish\?$/i))
            || (m = trim.match(/^Tu sesión de (.+) terminó a las (\d{2}:\d{2}) \((\d+) min\)\.\s*¿Ya terminaste\?$/i))) {
            return pick(
                'Your ' + m[1] + ' session ended at ' + m[2] + ' (' + m[3] + ' min). Did you finish?',
                'Tu sesión de ' + m[1] + ' terminó a las ' + m[2] + ' (' + m[3] + ' min). ¿Ya terminaste?'
            );
        }
        return null;
    }

    function translateText(raw) {
        if (typeof raw !== 'string') return raw;
        var norm = normKey(raw);
        if (!norm) return raw;

        var targetMap = currentLang === 'es' ? ES_FROM_KEY : EN_FROM_KEY;
        var exact = targetMap.get(norm);
        if (exact) {
            var lead = (raw.match(/^\s*/) || [''])[0];
            var trail = (raw.match(/\s*$/) || [''])[0];
            return lead + exact + trail;
        }

        var pat = translatePattern(raw);
        if (pat !== null) {
            var pLead = (raw.match(/^\s*/) || [''])[0];
            var pTrail = (raw.match(/\s*$/) || [''])[0];
            return pLead + pat + pTrail;
        }
        return raw;
    }

    function translateServerMessage(msg) {
        if (!msg) return '';
        var str = String(msg).trim();
        var mapped = translateText(str);
        if (mapped !== str) return mapped;

        if (currentLang === 'es') {
            var rulesEs = [
                [/^Too many (login|failed|registration|password recovery|password reset|verification) attempts/i, 'Demasiados intentos recientes. Por favor espera unos minutos.'],
                [/^Model "([^"]+)" returned HTTP 404.*$/i, 'El modelo "$1" devolvió HTTP 404 en Google Gemini API. Prueba "Probar Conexión IA" en Ajustes.'],
                [/^Gemini rate limit \/ quota exceeded.*$/i, 'Límite / cuota de Gemini excedida (429). Intenta gemini-flash-latest o gemini-2.5-flash-lite en 1 minuto.'],
                [/^Timed out contacting Google Gemini API.*$/i, 'Tiempo agotado al contactar Google Gemini API. Verifica tu conexión HTTPS saliente.'],
                [/^Synced (\d+) schedule item\(s\) to Weekly Agenda(.*)$/i, 'Se sincronizaron $1 actividades a tu Agenda Semanal$2'],
                [/^Selected class was not found in your semester schedule\.?$/i, 'La clase seleccionada no se encontró en tu horario semestral.'],
                [/^Mood Check-in \((.+)\)$/i, 'Registro de Ánimo ($1)'],
                [/^Mid-(.+) check-in:\s*log how you feel right now in Daily Hub\.?$/i, 'Recordatorio de $1: registra cómo te sientes ahora en Daily Hub.'],
                [/^Pending Mood Check-in \((.+)\)$/i, 'Ánimo pendiente por registrar ($1)'],
                [/^You still have unlogged mood block\(s\) for today \((.+)\)\.\s*Tap to record your mood in Daily Hub\.?$/i, 'Aún tienes bloque(s) sin registrar hoy ($1). Toca aquí para registrar tu ánimo en Daily Hub.'],
                [/^You logged bedtime at ([^\s]+) \(Desvelo\)\.\s*Tap to record when you woke up\.?$/i, 'Registraste tu hora de dormir a las $1 (Desvelo). Toca para registrar a qué hora despertaste.'],
                [/^You logged bedtime at ([^\s]+)\.\s*Tap to record when you woke up\.?$/i, 'Registraste tu hora de dormir a las $1. Toca para registrar a qué hora despertaste.'],
                [/^Welcome,\s*(.+)!\s*Your session stays active until Sunday at 00:00\.?$/i, '¡Bienvenido(a), $1! Tu sesión permanece activa hasta el domingo a las 00:00.'],
                [/^Imported (\d+) lyric lines cleanly \(E2EE local only\)\.?$/i, 'Se importaron $1 líneas limpias de letra (solo cifrado local E2EE).'],
                [/^Cleaned timestamps \((\d+) lines ready\)\.?$/i, 'Marcas de tiempo limpiadas ($1 líneas listas).'],
                [/^Playback link mode set to:\s*(.+)$/i, 'Modo de enlace configurado a: $1'],
                [/^Could not load music catalog:\s*(.+)$/i, 'No se pudo cargar el catálogo musical: $1'],
                [/^Could not read file:\s*(.+)$/i, 'No se pudo leer el archivo: $1'],
                [/^Workout postponement cannot cross midnight \(23:59\)\.?$/i, 'Posponer el entrenamiento no puede cruzar la medianoche (23:59).'],
                [/^Completed workout cannot be (restarted|skipped|postponed)\.?$/i, 'Un entrenamiento completado no se puede modificar.'],
                [/^The selected time overlaps another workout session\.?$/i, 'El horario seleccionado se empalma con otro entrenamiento.'],
                [/^Conflicting agenda activities are already completed and cannot be shifted\.?$/i, 'Las actividades de Agenda en conflicto ya están completadas y no se pueden recorrer.'],
                [/^No scheduled workout found for the specified date\.?$/i, 'No hay entrenamiento programado para esa fecha.']
            ];
            for (var i = 0; i < rulesEs.length; i++) {
                if (rulesEs[i][0].test(str)) return str.replace(rulesEs[i][0], rulesEs[i][1]);
            }
        } else {
            var rulesEn = [
                [/^Modelo "([^"]+)" devolvió 404;\s*se usó "([^"]+)"\.(.*)$/i, 'Model "$1" returned 404; auto-switched to "$2".$3'],
                [/^Sin traducción exacta en diccionario local \((.+)\)$/i, 'No exact match in local dictionary ($1)'],
                [/^Activa Google Gemini API en Settings.*$/i, 'Enable your Google Gemini key in Settings for contextual translations, song breakdowns, and interactive examples.'],
                [/^¡Letra guardada automáticamente en tu cuaderno Word!$/i, 'Lyrics saved automatically in your Word notebook!'],
                [/^Letra cargada y lista para estudiar\.$/i, 'Lyrics loaded and ready to study.']
            ];
            for (var j = 0; j < rulesEn.length; j++) {
                if (rulesEn[j][0].test(str)) return str.replace(rulesEn[j][0], rulesEn[j][1]);
            }
        }
        return str;
    }

    function isProtectedElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.closest('[data-no-i18n="true"]')) return true;
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') {
            return true;
        }
        return false;
    }

    function translateAttributes(el) {
        if (!el || el.nodeType !== 1) return;
        if (el.hasAttribute('data-no-i18n-attrs')) return;
        var attrs = ['placeholder', 'title', 'aria-label', 'data-title'];
        for (var i = 0; i < attrs.length; i++) {
            var attr = attrs[i];
            if (!el.hasAttribute(attr)) continue;
            var cur = el.getAttribute(attr);
            var dsKey = attrPrefix + attr.replace(/[^a-zA-Z0-9]/g, '_');
            var orig = el.dataset ? el.dataset[dsKey] : undefined;
            if (orig === undefined) {
                orig = cur;
                if (el.dataset) el.dataset[dsKey] = orig;
            } else {
                // If app code deliberately updated the attribute to a new non-translated value, refresh origin
                var curNorm = normKey(cur);
                var prevEn = EN_FROM_KEY.get(normKey(orig));
                var prevEs = ES_FROM_KEY.get(normKey(orig));
                if (cur !== orig && curNorm !== normKey(prevEn) && curNorm !== normKey(prevEs)) {
                    orig = cur;
                    if (el.dataset) el.dataset[dsKey] = orig;
                }
            }
            var nextVal = translateText(orig);
            if (nextVal !== cur) {
                el.setAttribute(attr, nextVal);
            }
        }
    }

    function translateTextNode(node) {
        if (!node || node.nodeType !== 3) return;
        var parent = node.parentElement;
        if (!parent || isProtectedElement(parent)) return;
        if (parent.closest('[data-i18n-html]')) return;

        var cur = node.nodeValue || '';
        if (!/[a-zA-ZáéíóúñÁÉÍÓÚÑ]/.test(cur)) return;

        var orig = nodeOriginals ? nodeOriginals.get(node) : undefined;
        if (orig === undefined) {
            orig = cur;
            if (nodeOriginals) nodeOriginals.set(node, orig);
        } else {
            var curNorm = normKey(cur);
            var origNorm = normKey(orig);
            var prevEn = EN_FROM_KEY.get(origNorm);
            var prevEs = ES_FROM_KEY.get(origNorm);
            if (cur !== orig && curNorm !== normKey(prevEn) && curNorm !== normKey(prevEs)) {
                orig = cur;
                if (nodeOriginals) nodeOriginals.set(node, orig);
            }
        }

        var next = translateText(orig);
        if (next !== cur) {
            node.nodeValue = next;
        }
    }

    function translateHtmlBlocks(rootEl) {
        if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
        var blocks = rootEl.querySelectorAll('[data-i18n-html]');
        for (var i = 0; i < blocks.length; i++) {
            var el = blocks[i];
            if (el.closest('[data-no-i18n="true"]')) continue;
            var key = el.getAttribute('data-i18n-html');
            var entry = HTML_BLOCKS[key];
            if (!entry) continue;
            var desired = currentLang === 'es' ? entry.es : entry.en;
            if (el.innerHTML !== desired) {
                el.innerHTML = desired;
            }
        }
    }

    function applyTranslations(targetRoot) {
        if (typeof document === 'undefined') return;
        var rootEl = targetRoot || document.body || document.documentElement;
        if (!rootEl) return;

        isApplyingDom = true;
        try {
            translateHtmlBlocks(rootEl);
            if (rootEl.nodeType === 1) translateAttributes(rootEl);

            if (typeof rootEl.querySelectorAll === 'function') {
                var allEls = rootEl.querySelectorAll('*');
                for (var i = 0; i < allEls.length; i++) {
                    var el = allEls[i];
                    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
                    translateAttributes(el);
                }
            }

            if (typeof document.createTreeWalker === 'function') {
                var walker = document.createTreeWalker(rootEl, 4 /* NodeFilter.SHOW_TEXT */);
                var n;
                while ((n = walker.nextNode())) {
                    translateTextNode(n);
                }
            }

            if (typeof rootEl.querySelectorAll === 'function') {
                var calWeekHeaders = rootEl.querySelectorAll('.agenda-cal-weekdays');
                var wdEn = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
                var wdEs = ['L', 'M', 'Mi', 'J', 'V', 'S', 'D'];
                var wdList = currentLang === 'es' ? wdEs : wdEn;
                for (var cIdx = 0; cIdx < calWeekHeaders.length; cIdx++) {
                    var spans = calWeekHeaders[cIdx].querySelectorAll('span');
                    for (var sIdx = 0; sIdx < spans.length && sIdx < 7; sIdx++) {
                        if (spans[sIdx].textContent !== wdList[sIdx]) {
                            spans[sIdx].textContent = wdList[sIdx];
                        }
                    }
                }
                var plannerWdBtns = rootEl.querySelectorAll('.agenda-weekday-btn[data-weekday], .agenda-weekday-btn[data-habit-weekday]');
                for (var pIdx = 0; pIdx < plannerWdBtns.length; pIdx++) {
                    var pBtn = plannerWdBtns[pIdx];
                    var rawWd = pBtn.hasAttribute('data-habit-weekday')
                        ? pBtn.getAttribute('data-habit-weekday')
                        : pBtn.getAttribute('data-weekday');
                    var wdNum = Number(rawWd);
                    var wdIdx = wdNum === 0 ? 6 : (wdNum >= 1 && wdNum <= 7 ? wdNum - 1 : -1);
                    if (wdIdx >= 0 && wdIdx < 7 && pBtn.textContent !== wdList[wdIdx]) {
                        pBtn.textContent = wdList[wdIdx];
                    }
                }
            }

            syncToggleButtons();
            syncDocumentMeta();
        } finally {
            isApplyingDom = false;
        }
    }

    function syncDocumentMeta() {
        if (typeof document === 'undefined') return;
        document.documentElement.setAttribute('lang', currentLang);
        document.documentElement.setAttribute('data-lang', currentLang);
        document.documentElement.setAttribute('data-theme', 'dark');
        document.documentElement.style.colorScheme = 'dark';

        if (document.body && document.body.classList && document.body.classList.contains('translator-popup-body')) {
            document.title = pick('Daily Hub Translator (Mini Window)', 'Traductor Daily Hub (Mini Ventana)');
        }
    }

    function syncToggleButtons() {
        if (typeof document === 'undefined') return;
        var isEs = currentLang === 'es';
        var pillText = isEs ? '🌐 ES · Español' : '🌐 EN · English';
        var nextTitle = isEs ? 'Cambiar a Inglés (Switch to English)' : 'Switch to Spanish (Cambiar a Español)';

        var authBtn = document.getElementById('btnLangToggleAuth');
        if (authBtn) {
            authBtn.textContent = pillText;
            authBtn.title = nextTitle;
            authBtn.setAttribute('aria-label', nextTitle);
        }

        var mobBtn = document.getElementById('btnLangToggleMobile');
        if (mobBtn) {
            mobBtn.textContent = isEs ? 'ES' : 'EN';
            mobBtn.title = nextTitle;
            mobBtn.setAttribute('aria-label', nextTitle);
        }

        var sideBtn = document.getElementById('btnLangToggleSidebar');
        if (sideBtn) {
            var sideLbl = sideBtn.querySelector('.lang-label');
            if (sideLbl) sideLbl.textContent = isEs ? 'Idioma: Español' : 'Language: English';
            sideBtn.title = nextTitle;
            sideBtn.setAttribute('aria-label', nextTitle);
        }

        var settingsBtn = document.getElementById('btnSettingsLangToggle');
        if (settingsBtn) {
            settingsBtn.textContent = isEs ? '🌐 Cambiar a Inglés' : '🌐 Switch to Español';
            settingsBtn.title = nextTitle;
        }

        var settingsSelect = document.getElementById('setUiLanguage');
        if (settingsSelect && settingsSelect.value !== currentLang) {
            settingsSelect.value = currentLang;
        }

        var popupBtn = document.getElementById('btnPopupLangToggle');
        if (popupBtn) {
            popupBtn.textContent = isEs ? 'ES' : 'EN';
            popupBtn.title = nextTitle;
            popupBtn.setAttribute('aria-label', nextTitle);
        }
    }

    function flushMutationQueue() {
        rafScheduled = false;
        if (pendingRoots.size === 0) return;
        var roots = Array.from(pendingRoots);
        pendingRoots.clear();
        for (var i = 0; i < roots.length; i++) {
            var r = roots[i];
            if (r && r.isConnected !== false) {
                applyTranslations(r);
            }
        }
    }

    function scheduleTranslation(node) {
        if (!node) return;
        if (node.nodeType === 3) {
            if (node.parentElement) pendingRoots.add(node.parentElement);
        } else if (node.nodeType === 1) {
            pendingRoots.add(node);
        }
        if (!rafScheduled) {
            rafScheduled = true;
            if (typeof root.requestAnimationFrame === 'function') {
                root.requestAnimationFrame(flushMutationQueue);
            } else {
                setTimeout(flushMutationQueue, 16);
            }
        }
    }

    function startObserver() {
        if (observerStarted || typeof MutationObserver !== 'function' || typeof document === 'undefined' || !document.body) {
            return;
        }
        observerStarted = true;
        var mo = new MutationObserver(function (mutations) {
            if (isApplyingDom) return;
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                if (m.type === 'childList') {
                    for (var j = 0; j < m.addedNodes.length; j++) {
                        var an = m.addedNodes[j];
                        if (an.nodeType === 1 || an.nodeType === 3) scheduleTranslation(an);
                    }
                } else if (m.type === 'characterData') {
                    scheduleTranslation(m.target);
                } else if (m.type === 'attributes') {
                    if (m.attributeName !== 'lang' && m.attributeName !== 'data-lang' && !String(m.attributeName || '').startsWith('data-i18n')) {
                        scheduleTranslation(m.target);
                    }
                }
            }
        });
        mo.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['placeholder', 'title', 'aria-label', 'data-title']
        });
    }

    function setLang(nextLang, options) {
        var opts = options || {};
        var source = opts.source || 'user';
        var resolved = normalizeLang(nextLang);
        var changed = resolved !== currentLang;
        currentLang = resolved;

        if (opts.persist !== false) {
            try {
                if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, resolved);
                if (source !== 'server' && root.sessionStorage) {
                    root.sessionStorage.setItem('pdh_ui_lang_explicit', '1');
                }
            } catch (_) {}
        }

        if (typeof document !== 'undefined') {
            applyTranslations(document.body || document.documentElement);
        }

        if (changed || opts.forceNotify) {
            listeners.forEach(function (fn) {
                try {
                    fn(resolved, { source: source, changed: changed });
                } catch (_) {}
            });
        }
        return resolved;
    }

    function toggleLang() {
        return setLang(currentLang === 'es' ? 'en' : 'es');
    }

    function onChange(fn) {
        if (typeof fn === 'function') listeners.add(fn);
        return function () {
            listeners.delete(fn);
        };
    }

    function initDomBindings() {
        if (typeof document === 'undefined') return;
        applyTranslations(document.body || document.documentElement);
        startObserver();

        ['btnLangToggleAuth', 'btnLangToggleMobile', 'btnLangToggleSidebar', 'btnSettingsLangToggle', 'btnPopupLangToggle'].forEach(function (id) {
            var btn = document.getElementById(id);
            if (btn && !btn.dataset.i18nBound) {
                btn.dataset.i18nBound = '1';
                btn.addEventListener('click', function () {
                    toggleLang();
                });
            }
        });

        var sel = document.getElementById('setUiLanguage');
        if (sel && !sel.dataset.i18nBound) {
            sel.dataset.i18nBound = '1';
            sel.value = currentLang;
            sel.addEventListener('change', function () {
                setLang(sel.value);
            });
        }
    }

    if (typeof root.addEventListener === 'function') {
        root.addEventListener('storage', function (ev) {
            if (ev && ev.key === STORAGE_KEY) {
                var next = normalizeLang(ev.newValue);
                if (next !== currentLang) {
                    setLang(next, { persist: false });
                }
            }
        });
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initDomBindings);
        } else {
            initDomBindings();
        }
    }

    var DailyHubI18n = {
        STORAGE_KEY: STORAGE_KEY,
        PAIRS: PAIRS,
        HTML_BLOCKS: HTML_BLOCKS,
        getLang: getLang,
        setLang: setLang,
        toggleLang: toggleLang,
        onChange: onChange,
        pick: pick,
        locale: locale,
        formatDate: formatDate,
        momentLabel: momentLabel,
        moodLabel: moodLabel,
        sleepQualityLabel: sleepQualityLabel,
        agendaStatusLabel: agendaStatusLabel,
        workoutStatusLabel: workoutStatusLabel,
        agendaBlockLabel: agendaBlockLabel,
        agendaDayName: agendaDayName,
        crisisTypeLabel: crisisTypeLabel,
        crisisIntensityLabel: crisisIntensityLabel,
        musicStatusLabel: musicStatusLabel,
        musicLanguageLabel: musicLanguageLabel,
        translateText: translateText,
        translateServerMessage: translateServerMessage,
        applyTranslations: applyTranslations,
        syncToggleButtons: syncToggleButtons,
        initDomBindings: initDomBindings
    };

    root.DailyHubI18n = DailyHubI18n;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = DailyHubI18n;
    }
})(typeof window !== 'undefined' ? window : globalThis);
