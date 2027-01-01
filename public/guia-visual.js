/* ==========================================================================
   public/guia-visual.js — Visual-First Interactive Guide (EN <-> ES · Dark)
   Renders scannable diagrams, color keys, shortcut chips, and 3-step cards
   inside #view-guia (SPA) OR standalone public/guia-visual.html.
   ========================================================================== */
(function (root) {
    'use strict';

    var activeCategory = 'all';

    function tr(en, es) {
        if (root.DailyHubI18n && typeof root.DailyHubI18n.pick === 'function') {
            return root.DailyHubI18n.pick(en, es);
        }
        return en;
    }

    var SECTIONS = [
        {
            id: 'agenda_schedule',
            badgeEn: 'Unified Agenda & ITS Schedule',
            badgeEs: 'Agenda Unificada y Horario ITS',
            icon: '🗓️',
            color: '#a78bfa',
            cards: [
                {
                    icon: '📅',
                    titleEn: '3 Agenda Views & Fixed Routine Overlay',
                    titleEs: '3 Vistas de Agenda y Rutina Fija Integrada',
                    flowEn: [
                        '1. Switch between Day View (Split), Unified View (00:00–23:59 all together), or Grid View (Week).',
                        '2. Toggle Routine (Meals, Breaks, Workout) chip to show/hide daily routine cards alongside Personal and University items.',
                        '3. On phone/tablet, swipe left/right in Day View or Unified View to step across days (disabled on PC mouse).'
                    ],
                    flowEs: [
                        '1. Alterna entre Vista Día (Separada), Vista Unificada (00:00–23:59 todo junto) o Vista Rejilla (Semana).',
                        '2. Usa el filtro Rutina fija para mostrar u ocultar Comidas, Breaks, Siestas y Entrenamientos junto a Agenda.',
                        '3. En celular o tablet, desliza a izquierda/derecha en Vista Día o Vista Unificada para cambiar de día (desactivado en PC).'
                    ],
                    keyRuleEn: 'Key rule: All Agenda tasks, Meals, Breaks, Naps, Workouts, and Habits (fixed or flexible) can be started, extended, completed, postponed, skipped, edited, deleted, and dragged — mandatory meals keep skip/delete locked.',
                    keyRuleEs: 'Regla clave: Todas las tareas, Comidas, Breaks, Siestas, Entrenamientos y Hábitos (fijos o flexibles) se pueden empezar, extender, completar, posponer, skipear, editar, eliminar y arrastrar; las 3 comidas obligatorias siguen protegidas.',
                    targetView: 'agenda',
                    tagEn: 'Personal + Uni + Routine in 1 timeline',
                    tagEs: 'Personal + Univ + Rutina en 1 línea'
                },
                {
                    icon: '⚡',
                    titleEn: 'Collision-Only Domino Postpone & Freed Slots',
                    titleEs: 'Posponer Dominó solo por Colisión y Horarios Libres',
                    flowEn: [
                        '1. Postpone an Agenda task (+15m/30m/hours or ntfy Snooze) within the day.',
                        '2. Only upcoming active tasks whose time actually overlaps the new slot (or overlaps a shifted predecessor) move forward in domino order.',
                        '3. Any Done or Skipped task immediately frees its time slot so new tasks or postponed items never collide with it.'
                    ],
                    flowEs: [
                        '1. Pospón una tarea de Agenda (+min/horas o Snooze desde ntfy) dentro del mismo día.',
                        '2. Solo se recorren las actividades activas siguientes que realmente chocan (efecto dominó); si hay espacio libre, permanecen intactas.',
                        '3. Si una actividad está Completada (Done) o Skipeada (Skipped), su horario queda libre al instante.'
                    ],
                    keyRuleEn: 'Key rule: If A moves to 09:30–09:45 and B is at 10:00, B stays at 10:00 (0 cascaded moves).',
                    keyRuleEs: 'Regla clave: Si A pasa a 09:30–09:45 y B está a las 10:00, B no se mueve (cascada = 0).',
                    targetView: 'agenda',
                    tagEn: 'Same-period domino · Frees Done/Skipped',
                    tagEs: 'Dominó por choque · Done/Skipped libres'
                },
                {
                    icon: '🔁',
                    titleEn: 'Jira Full-Card Drag & Google Calendar Series',
                    titleEs: 'Drag & Drop Jira y Series estilo Google Calendar',
                    flowEn: [
                        '1. Drag any Agenda card (desktop mouse or 220ms touch / ⋮⋮ handle on mobile) to reorder or move onto future days.',
                        '2. Create recurring tasks for X daily/weekday dates or custom intervals linked by serie_id.',
                        '3. When editing or deleting a recurring card, choose Only this activity or This and following (+N) — past days never change.'
                    ],
                    flowEs: [
                        '1. Arrastra cualquier tarjeta desde casi toda su superficie (en móvil usa ⋮⋮ o mantén 220ms sin bloquear scroll).',
                        '2. Programa series repetitivas por X días seguidos, entre semana o intervalos ligados por serie_id.',
                        '3. Al editar o borrar, elige Solo esta actividad o Esta y las siguientes (+N); días pasados jamás se borran.'
                    ],
                    keyRuleEn: 'Key rule: Backdating via drag is blocked, and Setting In Progress silences normal alerts for 1 hour.',
                    keyRuleEs: 'Regla clave: No se puede arrastrar al pasado, y pasar a En progreso silencia avisos normales 1 hora.',
                    targetView: 'agenda',
                    tagEn: '1h In-Progress grace window',
                    tagEs: 'Ventana silenciosa 1h En Progreso'
                },
                {
                    icon: '🏫',
                    titleEn: 'ITS Classes, Campus CRUD & Smart GPS Commute',
                    titleEs: 'Clases ITS, CRUD Campus y Alertas GPS de Traslado',
                    flowEn: [
                        '1. Register custom campuses, rooms, class hours, Pause Reminders, Completed status, and Final Grade (0–100) for GPA.',
                        '2. Save Home origin and send phone GPS via ntfy webhook or route link.',
                        '3. Far/Home alerts start at (driveMinutes + 30m) every 5m; Near campus (<= 0.5 km) alerts trigger at 20, 15, 10m; tap OK to mute.'
                    ],
                    flowEs: [
                        '1. Administra campus, salones, pausa de avisos por materia y calificación final (0–100) para calcular promedio.',
                        '2. Guarda tu ubicación origen/casa y comparte GPS móvil vía enlace o webhook HMAC.',
                        '3. Lejos avisa desde (ruta + 30 min) cada 5 min; cerca (<= 0.5 km) a 20, 15, 10 min; toca OK para silenciar el turno.'
                    ],
                    keyRuleEn: 'Key rule: Coordinates reject (0,0) Null-Island and Sync Week skips configured vacation dates.',
                    keyRuleEs: 'Regla clave: Rechaza coordenadas (0,0) y al sincronizar semana omite automáticamente días de vacaciones.',
                    targetView: 'horario',
                    tagEn: '1-click Sync Week -> Agenda',
                    tagEs: 'Sincroniza Semana -> Agenda'
                }
            ]
        },
        {
            id: 'workout',
            badgeEn: 'Workout & Stopwatch',
            badgeEs: 'Entrenamiento y Cronómetro',
            icon: '🏋️',
            color: '#fb7185',
            cards: [
                {
                    icon: '⏱️',
                    titleEn: 'Live Stopwatch, Pause & Finish Early',
                    titleEs: 'Cronómetro en Vivo, Pausa y Terminar Antes',
                    flowEn: [
                        '1. Tap Start on your scheduled workout to launch the active timer (persisted in MySQL elapsed_seconds).',
                        '2. Use Pause / Resume anytime without losing accumulated workout seconds across devices.',
                        '3. Tap Finish Early or Complete to save exact real active minutes (no post-end ntfy spam).'
                    ],
                    flowEs: [
                        '1. Pulsa Empezar para iniciar el cronómetro real persistido en BD (RegistrosWorkout).',
                        '2. Usa Pausar y Reanudar en cualquier momento conservando el tiempo exacto acumulado entre dispositivos.',
                        '3. Pulsa Terminar antes o Completar para guardar los minutos reales trabajados sin avisos extra.'
                    ],
                    keyRuleEn: 'Key rule: ntfy notifies 15 min before, at exact start time, and 10 min before planned active finish.',
                    keyRuleEs: 'Regla clave: ntfy avisa 15 min antes, a la hora exacta y 10 min antes de terminar en tiempo real activo.',
                    targetView: 'workout',
                    tagEn: 'Real active elapsed timer',
                    tagEs: 'Guarda tiempo real activo'
                },
                {
                    icon: '🔀',
                    titleEn: 'Variable Days, Skip & 3-Way Anti-Overlap',
                    titleEs: 'Días Variables, Skip y Anti-Empalmes 3 Vías',
                    flowEn: [
                        '1. Configure distinct workout start times and durations per weekday inside Workout Schedule.',
                        '2. Use Skip today or Postpone on any single day without altering the rest of your weekly template.',
                        '3. On Agenda collision (409), choose Suggested Free Slot, Keep Agenda, or Shift Agenda Block (collision-only domino).'
                    ],
                    flowEs: [
                        '1. Configura horarios distintos por cada día de la semana (lunes a domingo) según tu rutina real.',
                        '2. Omite (Skip hoy) o pospón un día específico sin modificar la plantilla semanal base.',
                        '3. Si choca con Agenda (409), elige horario libre sugerido, Mantener Agenda o Recorrer bloque en dominó.'
                    ],
                    keyRuleEn: 'Key rule: 3-way check prevents overlaps across Agenda ↔ Workout ↔ Meals/Breaks/Naps.',
                    keyRuleEs: 'Regla clave: Validación cruzada de 3 vías evita choques entre Agenda ↔ Entrenamiento ↔ Comidas/Breaks.',
                    targetView: 'workout',
                    tagEn: 'Zero overlaps across modules',
                    tagEs: 'Anti-empalme de 3 vías'
                }
            ]
        },
        {
            id: 'meals',
            badgeEn: 'Meals, Breaks & Naps',
            badgeEs: 'Comidas, Breaks y Siestas',
            icon: '🍽️',
            color: '#f59e0b',
            cards: [
                {
                    icon: '🥗',
                    titleEn: '3 Mandatory Daily Meals & Naps as Break',
                    titleEs: '3 Comidas Obligatorias y Siestas como Break',
                    flowEn: [
                        '1. Breakfast, Lunch, and Dinner always appear every day (15–180 min) and can be edited or postponed, never skipped or deleted.',
                        '2. Add daily or recurring Recharge Breaks (e.g., YouTube, rest) and Scheduled Naps (10–120 min).',
                        '3. Naps count strictly inside Breaks / Naps summaries without touching #view-sueno night sleep or desvelo tracking.'
                    ],
                    flowEs: [
                        '1. Desayuno, Comida y Cena son obligatorias (15–180 min): pueden ajustarse o posponerse, jamás omitirse ni eliminarse.',
                        '2. Agrega Breaks de despeje (ej. YouTube) o Siestas programadas (10–120 min) para hoy o recurrentes.',
                        '3. Las siestas cuentan como Break y jamás alteran ni contaminan tus registros nocturnos de #view-sueno.'
                    ],
                    keyRuleEn: 'Key rule: 3 mandatory meals are protected in both UI and API (HTTP 403/400 on skip or delete).',
                    keyRuleEs: 'Regla clave: Las 3 comidas diarias tienen protección total en UI y API para asegurar tu alimentación.',
                    targetView: 'meals',
                    tagEn: '3/3 daily meals · Naps != Night Sleep',
                    tagEs: '3/3 obligatorias · Siesta != Sueño'
                },
                {
                    icon: '🕒',
                    titleEn: 'Start/End Time, 🕒 Now, Carry-Over & Pre-End Alert',
                    titleEs: 'Inicio/Fin, 🕒 Ahora, Carry-Over y Alerta Pre-Fin',
                    flowEn: [
                        '1. Pick Start Time + End Time (or tap 🕒 Now to set local HH:MM and auto-shift End Time while calculating live duration).',
                        '2. If a meal/break/nap started before midnight stays en_progreso past 00:00, it stays visible today as In progress (from yesterday).',
                        '3. Choose 5 min, 10 min, or custom margin (0–60 min) in Quick Settings to get warned before the block finishes.'
                    ],
                    flowEs: [
                        '1. Elige Hora de inicio + Hora de fin (o toca 🕒 Ahora para fijar la hora actual y recalcular la duración en vivo).',
                        '2. Si un bloque iniciado antes de medianoche sigue En progreso tras las 00:00, sigue visible hoy hasta que presiones Listo.',
                        '3. Configura aviso previo al terminar (5 min, 10 min o personalizado 0–60 min) en #view-meals o Ajustes.'
                    ],
                    keyRuleEn: 'Key rule: Completing an overnight In progress (from yesterday) block hides it from today and preserves its original date.',
                    keyRuleEs: 'Regla clave: Al marcar Listo en un bloque de ayer, desaparece de hoy pero queda guardado en su fecha original.',
                    targetView: 'meals',
                    tagEn: 'Carry-over across midnight + Pre-end alert',
                    tagEs: 'Sigue tras 00:00 + Aviso pre-fin'
                },
                {
                    icon: '🌱',
                    titleEn: 'Long-Term Habits & Daily Streaks',
                    titleEs: 'Hábitos a Largo Plazo y Rachas Diarias',
                    flowEn: [
                        '1. Create ongoing habits (Reading, Duolingo, Meditation, Study) with optional fixed time or flexible daily mode.',
                        '2. Start, extend (+5/+10 min domino shift), complete at exact clock time, postpone across midnight, or skip today.',
                        '3. Pause reminders globally in Settings or per habit without losing your 🔥 streak or goal progress bar.'
                    ],
                    flowEs: [
                        '1. Crea hábitos continuos (Leer, Duolingo, Meditar, Estudiar) con horario fijo opcional o modo flexible.',
                        '2. Inicia, extiende (+5/+10 min sin choques), completa al minuto exacto, pospón o skipea solo hoy.',
                        '3. Pausa recordatorios de forma global en Ajustes o por hábito sin perder tu racha 🔥 ni tu barra de meta.'
                    ],
                    keyRuleEn: 'Key rule: Fixed-time habits block Agenda overlaps and trigger unified alerts; flexible habits run anytime without blocking slots.',
                    keyRuleEs: 'Regla clave: Los hábitos con hora participan en anti-empalmes; los flexibles no bloquean tu agenda hasta iniciar.',
                    targetView: 'habits',
                    tagEn: 'Streaks 🔥 + Independent Alerts',
                    tagEs: 'Rachas 🔥 + Avisos Independientes'
                },
                {
                    icon: '💻',
                    titleEn: 'Native PC Notifications (Chrome / Edge) & Unified Actions',
                    titleEs: 'Notificaciones Nativas en PC (Chrome / Edge) y Acciones Unificadas',
                    flowEn: [
                        '1. Enable Chrome/Edge desktop notifications via our dedicated Service Worker (/sw-notifications.js) while mobile stays exclusively on ntfy (zero duplicates).',
                        '2. Pending alerts offer Start · Snooze Xm · Skip (mandatory meals protected); in-progress blocks offer Extend Xm · Complete.',
                        '3. Daily Journal & Language Study alerts now include an instant OK (Got it) button to silence the rest of the day.'
                    ],
                    flowEs: [
                        '1. Activa alertas nativas en Chrome/Edge mediante Service Worker (/sw-notifications.js) sin duplicar alertas en tu celular (ntfy).',
                        '2. Avisos pendientes muestran Empezar · Posponer Xm · Skipear (comidas protegidas); en curso muestran Extender Xm · Completar.',
                        '3. Diario e Idiomas ahora tienen botón OK (Enterado) para confirmar y silenciar el resto del día.'
                    ],
                    keyRuleEn: 'Key rule: Customize your X-minute Snooze (15m default) & Extend (10m default) buttons in Settings.',
                    keyRuleEs: 'Regla clave: Personaliza los minutos X de Posponer (15m) y Extender (10m) directo en Ajustes.',
                    targetView: 'settings',
                    tagEn: 'Desktop SW · ntfy Mobile · Xm Sync',
                    tagEs: 'SW en PC · ntfy Celular · Xm Unificado'
                }
            ]
        },
        {
            id: 'health',
            badgeEn: 'Mood, Crisis, Sleep & Summary',
            badgeEs: 'Ánimo, Crisis, Sueño y Resumen',
            icon: '🧠',
            color: '#60a5fa',
            cards: [
                {
                    icon: '🎭',
                    titleEn: 'Mood Tracker (5 Blocks) & Night Sleep / Desvelo',
                    titleEs: 'Ánimo (5 Bloques) y Sueño Nocturno / Desvelos',
                    flowEn: [
                        '1. Log mood by daily block (Late Night, Morning, Noon, Afternoon, Night) using 16 visual emotion colors.',
                        '2. Record bedtime ("Sleeping now") and complete wake time later via edit; bedtimes 01:00–05:59 or <7h auto-flag Desvelo 🦉.',
                        '3. Total sleepless nights (0 hrs) and sleep intervals sum automatically per date.'
                    ],
                    flowEs: [
                        '1. Registra emociones por franja (Madrugada, Morning, Noon, Afternoon, Night) eligiendo entre 16 colores.',
                        '2. Registra al dormir ("Durmiendo ahora") y cierra al despertar; dormir >= 01:00 o <7h marca Desvelo 🦉 automático.',
                        '3. Soporta Desvelo Total (0 hrs) y suma intervalos sin mezclarse con los breaks/siestas diurnos.'
                    ],
                    keyRuleEn: 'Key rule: Mood check-in alerts pause after logging the active block or 11:59 PM cutoff.',
                    keyRuleEs: 'Regla clave: Los avisos de Ánimo se detienen en cuanto registras la franja activa.',
                    targetView: 'mood',
                    tagEn: 'Pending wake completion supported',
                    tagEs: 'Soporta despertar pendiente'
                },
                {
                    icon: '⚠️',
                    titleEn: 'Bilingual Crisis Log & Modal Editing',
                    titleEs: 'Bitácora de Crisis Bilingüe y Edición',
                    flowEn: [
                        '1. Tap ⏱️ Now, select Episode Type (or custom clean "Other" without brackets) and Intensity (1–5).',
                        '2. Crisis type labels translate dynamically EN ↔ ES without losing original DB keys.',
                        '3. Edit timestamp, type, intensity, or trigger anytime via the Crisis Edit Modal (Ctrl+Enter quick saves).'
                    ],
                    flowEs: [
                        '1. Toca ⏱️ Ahora, elige Tipo de crisis ("Otro" se guarda limpio sin corchetes) e Intensidad (1–5).',
                        '2. Todas las etiquetas clínicas de crisis se muestran traducidas automáticamente en EN ↔ ES.',
                        '3. Edita fecha, hora, tipo, intensidad o detonante en cualquier momento mediante el modal de edición.'
                    ],
                    keyRuleEn: 'Key rule: Psychiatrist accounts see Crisis logs in strict read-only mode (never able to edit or delete).',
                    keyRuleEs: 'Regla clave: El psiquiatra consulta las crisis en solo lectura estricta sin poder editarlas.',
                    targetView: 'crisis',
                    tagEn: 'Auto EN/ES clinical labels + Edit',
                    tagEs: 'Etiquetas bilingües + Edición'
                },
                {
                    icon: '📈',
                    titleEn: '3-Tab Weekly Summary & Psychiatrist Access',
                    titleEs: 'Resumen Semanal en 3 Pestañas y Psiquiatra',
                    flowEn: [
                        '1. Pick any day or Monday–Sunday week on the visual calendar (supports 3/6/12-month Drive archive merge in RAM).',
                        '2. Navigate clean clinical sub-tabs: Mood States, Crises, and Late Nights & Sleep.',
                        '3. Share read-only clinical access via #view-medico; Agenda, Journal, Workout, Meals, and Settings return HTTP 403.'
                    ],
                    flowEs: [
                        '1. Elige cualquier día o semana fija Lunes–Domingo (con fusión opcional en RAM de histórico Drive 3/6/12 meses).',
                        '2. Cambia entre 3 pestañas limpias: Estados de Ánimo, Crisis, y Desvelos y Sueño.',
                        '3. Las cuentas Psiquiatra tienen acceso clínico de solo lectura; Agenda, Diario, Rutina y Ajustes devuelven HTTP 403.'
                    ],
                    keyRuleEn: 'Key rule: Psychiatrist SSE sync streams only clinical scopes (mood, sleep, crisis).',
                    keyRuleEs: 'Regla clave: El stream SSE para psiquiatra filtra únicamente scopes clínicos.',
                    targetView: 'resumen',
                    tagEn: '3 Tabs: Moods · Crisis · Sleep',
                    tagEs: '3 Pestañas: Ánimo · Crisis · Sueño'
                }
            ]
        },
        {
            id: 'journal_lang',
            badgeEn: 'Language Studio, Hangul & Journal',
            badgeEs: 'Idiomas, Hangul y Diario E2EE',
            icon: '📖',
            color: '#34d399',
            cards: [
                {
                    icon: '📚',
                    titleEn: 'Full Word Notebook (Book / Paged) & Music Lyrics',
                    titleEs: 'Cuaderno Completo (Libro/Páginas) y Música',
                    flowEn: [
                        '1. Open the full English_Learning_Notebook viewer in Full Book scroll mode or Paged mode (and skip/flag empty sections).',
                        '2. Browse Music by Artist → Album → Song folders, extract InnerTube / yt-dlp lyrics (0 KB stored in DB), and split EN/KO/JP/ES.',
                        '3. Sync updates atomically to .docx under MySQL GET_LOCK(pdh_docx_english) and optional Drive 2.'
                    ],
                    flowEs: [
                        '1. Abre el lector completo en modo Libro Completo o Por Páginas, saltando o marcando secciones vacías.',
                        '2. Organiza música en Artista → Álbum → Canción, extrae letras sin saturar MySQL y sepáralas por idioma.',
                        '3. Guarda atómicamente en Word bajo lock distribuido pdh_docx_english y respaldo en Drive 2.'
                    ],
                    keyRuleEn: 'Key rule: Track uniqueness verification prevents assigning mismatched song lyrics to the wrong track.',
                    keyRuleEs: 'Regla clave: Verifica coincidencia exacta de canción antes de guardar letras en el cuaderno.',
                    targetView: 'english',
                    tagEn: 'Full Book / Paged + Lock pdh_docx_english',
                    tagEs: 'Libro Completo/Páginas + Drive 2'
                },
                {
                    icon: '✍️',
                    titleEn: 'Zero-Save Hangul Trace Pad & Floating Translator',
                    titleEs: 'Pizarra Hangul sin Guardar y Traductor Flotante',
                    flowEn: [
                        '1. Practice all 40 Hangul Jamo on the offline canvas recognizer — nothing is saved to DB, localStorage, or disk.',
                        '2. Select any text or press Alt+T for EN↔ES / KO↔EN/ES / JP↔EN/ES with Hangul Romanization / Japanese Romaji.',
                        '3. Pop out /translator-popup.html alongside videos with global background scroll lock.'
                    ],
                    flowEs: [
                        '1. Practica los 40 Jamo Hangul en la pizarra offline con reconocedor en vivo — cero datos guardados en BD o disco.',
                        '2. Selecciona texto o presiona Alt+T para traducir EN/ES/KO/JP con Romanización y Romaji.',
                        '3. Abre ventana independiente /translator-popup.html con bloqueo de scroll del fondo.'
                    ],
                    keyRuleEn: 'Key rule: Hangul Trace Pad stays strictly ephemeral in RAM; your daily Journal reminders remain 100% separate from Languages.',
                    keyRuleEs: 'Regla clave: La pizarra Hangul es 100% efímera en RAM y sus recordatorios jamás se mezclan con los del Diario.',
                    targetAction: 'translator',
                    tagEn: 'Zero-persistence 40 Jamo canvas',
                    tagEs: '40 Jamo sin guardar · Alt+T'
                },
                {
                    icon: '🔐',
                    titleEn: 'Salted pdh-j2 Journal & Separated Reminders',
                    titleEs: 'Diario E2EE (pdh-j2) y Recordatorios Separados',
                    flowEn: [
                        '1. Encrypt journal entries in browser with pdh-j2 (PBKDF2 120k + AES-256-CBC + HMAC) -> OLE2 Diario.docx only.',
                        '2. Export decrypted .docx strictly through RAM using your 8–128 char download password (pdh-s1 protected).',
                        '3. Journal, Languages, Workout, and Meals/Breaks each fire their own isolated reminder rules.'
                    ],
                    flowEs: [
                        '1. Cifra tu Diario en navegador con pdh-j2 + sal aleatoria hacia Diario.docx OLE2 (nunca en MySQL ni Drive).',
                        '2. Descarga .docx en RAM con tu contraseña personal (8–128 chars) descifrada en tu dispositivo.',
                        '3. Los recordatorios de Diario, Idiomas, Entreno y Comidas están 100% separados.'
                    ],
                    keyRuleEn: 'Key rule: Diario.docx is never uploaded to Google Drive under any configuration.',
                    keyRuleEs: 'Regla clave: Diario.docx jamás se sube a Google Drive ni sale en texto plano a disco.',
                    targetView: 'journal',
                    tagEn: 'pdh-j2 RAM export · Zero cloud leak',
                    tagEs: 'Descarga segura RAM · Cero fuga Drive'
                }
            ]
        },
        {
            id: 'ntfy_security',
            badgeEn: 'ntfy, Security & Blue-Green',
            badgeEs: 'ntfy, Seguridad y Blue-Green',
            icon: '🔔',
            color: '#38bdf8',
            cards: [
                {
                    icon: '📲',
                    titleEn: 'Pre/Post ntfy Engine & Configurable Intervals',
                    titleEs: 'Motor ntfy Pre/Pos-Recordatorios e Intervalos',
                    flowEn: [
                        '1. Configure Agenda pre-reminder duration (e.g. 15m before), post-reminder duration (e.g. 30m after), and repeat interval (5/10/15m).',
                        '2. Every ntfy push uses valid buildNtfySequenceId keys (zero HTTP 40049) with HMAC buttons: OK, Mark Done, Snooze.',
                        '3. Check #ntfyDeliveryStatusBadge live in Settings to confirm last push status and timestamp.'
                    ],
                    flowEs: [
                        '1. Configura en Ajustes la ventana Pre-recordatorio, Pos-recordatorio y el intervalo de repetición en minutos.',
                        '2. Cada aviso usa claves sanitizadas buildNtfySequenceId (cero error 40049) con botones HMAC: OK, Marcar hecha y Posponer.',
                        '3. Consulta el estado real del último envío ntfy en vivo dentro de Ajustes.'
                    ],
                    keyRuleEn: 'Key rule: Tapping OK silences remaining escalations for that block/class today and dismisses tray banners.',
                    keyRuleEs: 'Regla clave: Tocar OK silencia avisos restantes de esa clase/bloque hoy en móvil y navegador.',
                    targetView: 'settings',
                    tagEn: 'EN/ES server-i18n · Retry OK ack',
                    tagEs: 'EN/ES server-i18n · Botón OK HMAC'
                },
                {
                    icon: '🚀',
                    titleEn: 'Double Encryption, SSE, Blue-Green & Dual Drive',
                    titleEs: 'Doble Cifrado, SSE, Blue-Green y Dual Drive',
                    flowEn: [
                        '1. Hybrid X25519 + HKDF-SHA256 + AES-256-CTR transport tunnel plus strict CSP script-src self and anti-autofill masking.',
                        '2. Live SyncRevisions SSE refreshes views across devices with 0 SQL queries when idle.',
                        '3. Caddy swaps app_blue (:3001) ↔ app_green (:3002) atomically with ~5s rollback and Dual Drive isolation.'
                    ],
                    flowEs: [
                        '1. Túnel híbrido X25519 + HKDF + AES-256-CTR, CSP estricto script-src self y bloqueo anti-autofill.',
                        '2. SyncRevisions SSE sincroniza PC y celular al instante (0 queries SQL por segundo en reposo).',
                        '3. Blue-Green en Caddy alterna app_blue ↔ app_green sin caída y con rollback en ~5 segundos.'
                    ],
                    keyRuleEn: 'Key rule: Drive 1 stores clinical SQL snapshots; Drive 2 optionally mirrors only Study Notebook.',
                    keyRuleEs: 'Regla clave: Drive 1 respalda SQL clínico; Drive 2 opcionalmente solo el Cuaderno de Idiomas.',
                    targetView: 'settings',
                    tagEn: '17 MySQL tables · Tailscale TLS 1.3',
                    tagEs: '17 tablas MySQL · Tailscale TLS 1.3'
                },
                {
                    icon: '💰',
                    titleEn: 'Simple Finance: Buckets, Recurring & Comparator (Admin Only)',
                    titleEs: 'Finanzas Simples: Apartados, Periódicos y Comparador (Solo Admin)',
                    flowEn: [
                        '1. See your real Global Total Money across all account buckets (Efectivo, Nu, Mercado Pago, GBM, or custom) with zero theoretical percentages.',
                        '2. Log Income, Expenses, Transfers between buckets, and Recurring Income rules (e.g. $9.03 daily yield or biweekly work pay).',
                        '3. Use the Balance Comparator to compare your registered balance vs real app balance and save the exact difference in 1 click as Income (Yield) or Expense.'
                    ],
                    flowEs: [
                        '1. Consulta tu Dinero Total real sumando todos tus apartados (Efectivo, Nu, Mercado Pago, GBM o propios) sin porcentajes teóricos.',
                        '2. Registra Ingresos, Egresos, Transferencias entre apartados e Ingresos Periódicos (ej. $9.03 diarios o pago de trabajo quincenal).',
                        '3. Usa el Comparador de Saldo para calcular cuánto te dieron de rendimiento real y guardarlo en 1 clic como Ingreso (Rendimiento) o Egreso.'
                    ],
                    keyRuleEn: 'Key rule: Strict DECIMAL(14,2) precision in MySQL and HTTP 403 for psychiatrist accounts on all /api/finance/* routes.',
                    keyRuleEs: 'Regla clave: Precisión estricta DECIMAL(14,2) en MySQL y HTTP 403 para cuentas psiquiatra en todas las rutas /api/finance/*.',
                    targetView: 'finance',
                    tagEn: 'Admin-only · Real balance comparator',
                    tagEs: 'Solo admin · Comparador real'
                }
            ]
        }
    ];

    var SHORTCUTS = [
        { key: 'Alt + T', en: 'Open / close floating Translator everywhere', es: 'Abrir / cerrar Traductor flotante donde sea' },
        { key: 'Ctrl + Enter', en: 'Quick save in Crisis Log box', es: 'Guardar rápido en Bitácora de Crisis' },
        { key: 'Enter / Shift+Enter', en: 'Translate / Ask AI (new line with Shift)', es: 'Traducir / Preguntar a IA (nueva línea con Shift)' },
        { key: '🌐 EN / ES', en: 'Instant full-system bilingual switch', es: 'Cambio total de idioma inglés/español' }
    ];

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function buildArchitectureFlow() {
        var flow = el('div', 'vg-arch-flow');
        var steps = [
            {
                icon: '🌐',
                title: tr('1. Phone / Browser', '1. Celular / Navegador'),
                sub: tr('Dark UI + EN/ES · Private 32-char lock', 'Oscuro + EN/ES · Protección privada 32 chars')
            },
            {
                arrow: true,
                label: tr('Encrypted', 'Cifrado')
            },
            {
                icon: '☁️',
                title: tr('2. Cloud Hub + Gemini', '2. Nube Privada + Gemini'),
                sub: tr('Mood, Sleep, Agenda & smart tutor', 'Ánimo, Sueño, Agenda y tutor inteligente')
            },
            {
                arrow: true,
                label: tr('Private Sync', 'Sync Seguro')
            },
            {
                icon: '💻',
                title: tr('3. PC Companion', '3. Tu Computadora'),
                sub: tr('Auto lyrics extraction & organized Word notebook', 'Extrae letras y organiza tu cuaderno Word')
            }
        ];

        steps.forEach(function (st) {
            if (st.arrow) {
                var arr = el('div', 'vg-flow-arrow');
                arr.appendChild(el('span', 'vg-flow-badge', st.label));
                arr.appendChild(el('span', 'vg-flow-chevron', '➔'));
                flow.appendChild(arr);
            } else {
                var box = el('div', 'vg-flow-node');
                box.appendChild(el('div', 'vg-flow-icon', st.icon));
                box.appendChild(el('strong', 'vg-flow-title', st.title));
                box.appendChild(el('span', 'vg-flow-sub', st.sub));
                flow.appendChild(box);
            }
        });
        return flow;
    }

    function render(container, opts) {
        if (!container) return;
        var options = opts || {};
        var isStandalone = Boolean(options.standalone);
        container.innerHTML = '';

        var rootWrap = el('div', 'vg-root');

        // Hero Banner (Visual, minimal text)
        var hero = el('div', 'vg-hero-card');
        var heroLeft = el('div', 'vg-hero-left');
        heroLeft.appendChild(el('span', 'vg-kicker', tr('⚡ VISUAL CHEAT SHEET · NO WALLS OF TEXT', '⚡ GUÍA VISUAL RÁPIDA · CERO TEXTOS LARGOS')));
        heroLeft.appendChild(el('h2', 'vg-title', tr('How Personal Daily Hub Works in 30 Seconds', 'Cómo funciona Personal Daily Hub en 30 segundos')));
        heroLeft.appendChild(el('p', 'vg-sub', tr('Tap any visual card to jump straight to that tool. Dark mode is permanent and EN/ES switches everything live.', 'Toca cualquier tarjeta para ir directo al módulo. Modo oscuro permanente e idioma EN/ES en tiempo real.')));
        hero.appendChild(heroLeft);

        var heroActions = el('div', 'vg-hero-actions');
        if (!isStandalone) {
            var popLink = el('a', 'btn-secondary btn-small vg-open-link', tr('🪟 Open Standalone Page', '🪟 Abrir en Pestaña Aparte'));
            popLink.href = 'guia-visual.html';
            popLink.target = '_blank';
            popLink.rel = 'noopener noreferrer';
            heroActions.appendChild(popLink);
        } else {
            var backHub = el('a', 'btn-primary btn-small vg-open-link', tr('🏠 Open Daily Hub', '🏠 Abrir Daily Hub'));
            backHub.href = '/#inicio';
            heroActions.appendChild(backHub);

            var langBtn = el('button', 'lang-toggle-pill', tr('🌐 EN · English', '🌐 ES · Español'));
            langBtn.type = 'button';
            langBtn.addEventListener('click', function () {
                if (root.DailyHubI18n) root.DailyHubI18n.toggleLang();
            });
            heroActions.appendChild(langBtn);
        }
        hero.appendChild(heroActions);
        rootWrap.appendChild(hero);

        // Visual Architecture Flow Diagram
        rootWrap.appendChild(buildArchitectureFlow());

        // Interactive Category Filter Bar
        var filterBar = el('div', 'vg-filter-bar');
        var allBtn = el('button', 'vg-filter-pill' + (activeCategory === 'all' ? ' active' : ''), tr('🌟 All Modules', '🌟 Todo el Sistema'));
        allBtn.type = 'button';
        allBtn.addEventListener('click', function () {
            activeCategory = 'all';
            render(container, opts);
        });
        filterBar.appendChild(allBtn);

        SECTIONS.forEach(function (sec) {
            var btn = el('button', 'vg-filter-pill' + (activeCategory === sec.id ? ' active' : ''), sec.icon + ' ' + tr(sec.badgeEn, sec.badgeEs));
            btn.type = 'button';
            btn.addEventListener('click', function () {
                activeCategory = sec.id;
                render(container, opts);
            });
            filterBar.appendChild(btn);
        });
        rootWrap.appendChild(filterBar);

        // Visual Card Groups
        var visibleSections = activeCategory === 'all'
            ? SECTIONS
            : SECTIONS.filter(function (s) { return s.id === activeCategory; });

        visibleSections.forEach(function (sec) {
            var secWrap = el('div', 'vg-section-block');
            var secHead = el('div', 'vg-section-head');
            var dot = el('span', 'vg-section-dot');
            dot.style.backgroundColor = sec.color;
            secHead.appendChild(dot);
            secHead.appendChild(el('h3', '', sec.icon + ' ' + tr(sec.badgeEn, sec.badgeEs)));
            secWrap.appendChild(secHead);

            var grid = el('div', 'vg-cards-grid');
            sec.cards.forEach(function (card) {
                var c = el('article', 'vg-feature-card');
                c.style.borderTopColor = sec.color;

                var cTop = el('div', 'vg-card-top');
                cTop.appendChild(el('span', 'vg-card-icon', card.icon));
                cTop.appendChild(el('h4', 'vg-card-title', tr(card.titleEn, card.titleEs)));
                c.appendChild(cTop);

                var stepsList = el('ul', 'vg-steps-list');
                var flow = root.DailyHubI18n && root.DailyHubI18n.getLang() === 'es' ? card.flowEs : card.flowEn;
                flow.forEach(function (step) {
                    stepsList.appendChild(el('li', '', step));
                });
                c.appendChild(stepsList);

                if (card.keyRuleEn && card.keyRuleEs) {
                    c.appendChild(el('div', 'vg-key-rule', tr(card.keyRuleEn, card.keyRuleEs)));
                }

                var footer = el('div', 'vg-card-footer');
                footer.appendChild(el('span', 'vg-tag-chip', tr(card.tagEn, card.tagEs)));

                var goBtn = el('button', 'vg-go-btn', tr('Open →', 'Ir →'));
                goBtn.type = 'button';
                goBtn.addEventListener('click', function () {
                    if (card.targetAction === 'translator') {
                        if (isStandalone) {
                            root.location.href = '/translator-popup.html';
                        } else if (typeof root.DailyHubOpenTranslator === 'function') {
                            root.DailyHubOpenTranslator({ toggle: false });
                        } else {
                            var navTr = document.getElementById('btnMobileTranslator') || document.getElementById('btnSidebarOpenTranslator');
                            if (navTr) navTr.click();
                        }
                        return;
                    }
                    if (isStandalone) {
                        root.location.href = '/#' + (card.targetView || 'inicio');
                        return;
                    }
                    if (typeof root.DailyHubNavigateView === 'function') {
                        root.DailyHubNavigateView(card.targetView || 'inicio');
                    } else {
                        var navBtn = document.querySelector('.nav-item[data-view="' + card.targetView + '"]');
                        if (navBtn) navBtn.click();
                    }
                });
                footer.appendChild(goBtn);
                c.appendChild(footer);
                grid.appendChild(c);
            });
            secWrap.appendChild(grid);
            rootWrap.appendChild(secWrap);
        });

        // Bottom Strip: Keyboard Shortcuts + Quick Word & Python Facts
        var bottomGrid = el('div', 'vg-bottom-grid');

        var keysCard = el('div', 'vg-mini-panel');
        keysCard.appendChild(el('h4', '', tr('⌨️ Quick Shortcuts', '⌨️ Atajos Rápidos')));
        var keysList = el('div', 'vg-keys-list');
        SHORTCUTS.forEach(function (sc) {
            var row = el('div', 'vg-key-row');
            row.appendChild(el('kbd', 'vg-kbd', sc.key));
            row.appendChild(el('span', '', tr(sc.en, sc.es)));
            keysList.appendChild(row);
        });
        keysCard.appendChild(keysList);
        bottomGrid.appendChild(keysCard);

        var pyCard = el('div', 'vg-mini-panel');
        pyCard.appendChild(el('h4', '', tr('📄 Private Word & Backup Facts', '📄 Cuaderno Word y Respaldos')));
        var pyUl = el('ul', 'vg-facts-list');
        [
            tr('Your Language Notebook stays synced automatically whenever updated on your computer.', 'Tu Cuaderno de Idiomas se sincroniza automáticamente cada vez que cambia en tu computadora.'),
            tr('Personal Journal stays strictly private on your computer.', 'Tu Diario Personal permanece estrictamente privado en tu computadora.'),
            tr('Single active tab prevents duplicates when opening notifications on mobile.', 'Una sola pestaña activa evita duplicados al abrir notificaciones en celular.'),
            tr('All local history loads immediately from your server database with unlimited local retention.', 'Todo tu historial local carga al instante desde tu base de datos local con retención ilimitada.'),
            tr('Visual Interactive Guide — tap any card above to open its tool directly.', 'Guía Visual Interactiva — toca cualquier tarjeta arriba para ir directo a esa función.')
        ].forEach(function (txt) {
            pyUl.appendChild(el('li', '', txt));
        });
        pyCard.appendChild(pyUl);
        bottomGrid.appendChild(pyCard);

        rootWrap.appendChild(bottomGrid);
        container.appendChild(rootWrap);
    }

    var mountedRegistry = [];

    function mount(targetElOrId, opts) {
        var elTarget = typeof targetElOrId === 'string'
            ? document.getElementById(targetElOrId)
            : targetElOrId;
        if (!elTarget) return;
        if (!mountedRegistry.some(function (x) { return x.el === elTarget; })) {
            mountedRegistry.push({ el: elTarget, opts: opts || {} });
        }
        render(elTarget, opts || {});
    }

    if (root.DailyHubI18n && typeof root.DailyHubI18n.onChange === 'function') {
        root.DailyHubI18n.onChange(function () {
            mountedRegistry.forEach(function (item) {
                if (item.el && item.el.isConnected !== false) {
                    render(item.el, item.opts);
                }
            });
        });
    }

    // Auto-mount if standalone host exists
    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', function () {
            var standaloneHost = document.getElementById('visualGuideStandaloneHost');
            if (standaloneHost) {
                mount(standaloneHost, { standalone: true });
            }
            var appHost = document.getElementById('visualGuideAppHost');
            if (appHost) {
                mount(appHost, { standalone: false });
            }
        });
    }

    root.DailyHubVisualGuide = {
        mount: mount,
        render: render,
        SECTIONS: SECTIONS
    };
})(typeof window !== 'undefined' ? window : globalThis);
