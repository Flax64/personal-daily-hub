/* ==========================================================================
   lib/server-i18n.js — Backend Bilingual Engine (English <-> Español)
   Zero external dependencies. Keeps all DB enum keys and user-written text intact.
   ========================================================================== */
'use strict';

const SUPPORTED_UI_LANGS = ['en', 'es'];

function isValidStrictUiLang(raw) {
    if (typeof raw !== 'string') return false;
    const clean = raw.trim().toLowerCase();
    return clean === 'en' || clean === 'es';
}

function normalizeUiLang(raw, fallback = 'en') {
    const cleanFallback = fallback === 'es' ? 'es' : 'en';
    if (typeof raw !== 'string') return cleanFallback;
    const clean = raw.trim().toLowerCase();
    if (!clean) return cleanFallback;
    if (clean === 'es' || clean.startsWith('es-') || clean.startsWith('es_')) return 'es';
    if (clean === 'en' || clean.startsWith('en-') || clean.startsWith('en_')) return 'en';
    return cleanFallback;
}

function resolveRequestUiLang({ settings = null, req = null, explicitLang = null, hasSavedSettings = true } = {}) {
    if (isValidStrictUiLang(explicitLang)) {
        return normalizeUiLang(explicitLang);
    }
    if (req && req.query && isValidStrictUiLang(req.query.lang)) {
        return normalizeUiLang(req.query.lang);
    }
    if (hasSavedSettings !== false && settings && isValidStrictUiLang(settings.uiLanguage)) {
        return normalizeUiLang(settings.uiLanguage);
    }
    const headerLang = req && req.headers ? (req.headers['x-ui-lang'] || req.headers['X-UI-Lang']) : null;
    if (isValidStrictUiLang(headerLang)) {
        return normalizeUiLang(headerLang);
    }
    if (settings && isValidStrictUiLang(settings.uiLanguage)) {
        return normalizeUiLang(settings.uiLanguage);
    }
    return 'en';
}

const DICTIONARIES = {
    en: {
        // --- Push & Tray Actions ---
        'action.ok': 'OK',
        'action.mark_done': 'Mark done',
        'action.snooze_15m': 'Snooze 15m',
        'action.snooze_30m': 'Snooze 30m',
        'action.snooze_1h': 'Snooze 1h',
        'action.skip': 'Skip',
        'action.dismiss': 'Dismiss',
        'action.ok_dismiss': 'OK / Dismiss',
        'action.open_app': 'Open App',
        'action.open_agenda': 'Open Agenda',
        'action.open_schedule': 'Open Schedule',
        'action.open_journal': 'Open Journal',
        'action.open_english': 'Open Language Studio',
        'action.open_workout': 'Open Workout',
        'action.open_meals': 'Open Meals & Breaks',
        'action.start_workout': 'Start',
        'action.complete_meal': 'Complete',
        'action.skip_today': 'Skip today',
        'action.finish_now': 'Finish now',
        'action.start_now': 'Start',
        'action.snooze_xm': 'Snooze {minutes}m',
        'action.extend_xm': 'Extend {minutes}m',
        'action.complete': 'Complete',
        'action.skip_item': 'Skip',
        'action.sleep_not_asleep': 'No (Still awake)',
        'action.sleep_checkin_stop': 'Stop alerts',
        'action.open_habits': 'Open Habits',
        'action.log_mood': 'Log Mood',
        'action.log_sleep': 'Log Sleep',
        'action.update_gps': 'Update GPS',
        'action.maps_route': 'Google Maps Route',

        // --- Category Labels ---
        'category.mood': 'Mood',
        'category.sleep': 'Sleep',
        'category.agenda': 'Agenda',
        'category.class': 'Class',
        'category.residencias': 'Internships',
        'category.work': 'Work',
        'category.workout': 'Workout',
        'category.meals': 'Meals & Breaks',
        'category.habit': 'Habits',
        'category.habits': 'Habits',
        'category.word': 'Journal',
        'category.english': 'Languages',
        'category.test': 'Test',
        'category.general': 'Reminder',

        // --- Mood Windows & Reminders ---
        'mood.moment.Morning': 'Morning',
        'mood.moment.Noon': 'Noon',
        'mood.moment.Afternoon': 'Afternoon',
        'mood.moment.Night': 'Night',
        'mood.moment.Madrugada': 'Late Night',
        'mood.mid_title': 'Mood Check-in ({moment})',
        'mood.mid_message': 'Mid-{momentLower} check-in: log how you feel right now in Daily Hub.',
        'mood.pending_title': 'Pending Mood Check-in ({moments})',
        'mood.pending_message': 'You still have unlogged mood block(s) for today ({moments}). Tap to record your mood in Daily Hub.',
        'mood.error_invalid_reason': 'Mood reason (motivo) must be a string up to 255 characters.',
        'mood.error_reason_too_long': 'Mood reason cannot exceed 255 characters.',

        // --- Sleep Reminders ---
        'sleep.wakeup_title': 'Finish Morning Sleep Log',
        'sleep.wakeup_desvelo_message': 'You logged bedtime at {bedtime} (Desvelo). Tap to record when you woke up.',
        'sleep.wakeup_normal_message': 'You logged bedtime at {bedtime}. Tap to record when you woke up.',
        'sleep.morning_title': 'Morning Sleep Log',
        'sleep.morning_message': 'Remember to log last night’s bedtime, wake-up time, and rest quality. You can snooze if needed.',
        'sleep.checkin_title': '🌙 Are you asleep yet?',
        'sleep.checkin_message': 'Logged bedtime: {bedtime}. If you are still awake, tap No to move it +5 min from now.',
        'sleep.not_asleep_updated': 'Still awake — bedtime updated to {bedtime}. Next check-in in {minutes} min.',
        'sleep.checkin_stopped': 'Sleep check-ins stopped. Bedtime kept at {bedtime}.',

        // --- Agenda Reminders & 1h In-Progress Follow-up ---
        'agenda.cat.universidad': 'University',
        'agenda.cat.personal': 'Personal',
        'agenda.cat.meal': 'Mandatory Meal',
        'agenda.cat.break': 'Break',
        'agenda.cat.nap': 'Nap (Break)',
        'agenda.cat.workout': 'Workout',
        'agenda.cat.habit': 'Habit',
        'agenda.type.task': 'Task',
        'agenda.type.pending_task': 'Pending Task',
        'agenda.type.event': 'Event',
        'agenda.item_title': '[{category} {typeLabel}] {time}',
        'agenda.starts_at_suffix': ' (starts at {time})',
        'agenda.overdue_suffix': ' — Pending completion',
        'agenda.step_pre_message': 'In {minutes} min: {activity}',
        'agenda.step_now_message': 'Starting now: {activity}',
        'agenda.step_post_message': '{minutes} min overdue: {activity}',
        'agenda.duration_end_title': "⏱️ Time's up: {activity}",
        'agenda.duration_end_message': 'Your {startHora}–{endHora} ({durationMin} min) block has ended. Did you finish this activity?',
        'agenda.duration_ending_title': '⏱️ {leadMin} min left: {activity}',
        'agenda.duration_ending_message': 'Your activity ends at {endHora}.',
        'agenda.error_invalid_ending_lead': 'Agenda ending alert margin (agendaEndingLeadMinutes) must be an integer between 0 and 60 minutes.',
        'agenda.conflict_with_range': 'Conflicts with "{activity}" ({category} · {startHora}–{endHora})',
        'agenda.conflict_exact_time': 'Conflicts with "{activity}" ({category} · {startHora})',
        'agenda.postponed_with_cascade': 'Task postponed to {hora} and {count} upcoming activities shifted.',
        'agenda.pending_title': '[Pending {category} Task] {when}',
        'agenda.pending_message': '{activity} (To Do — tap Mark done when finished)',
        'agenda.in_progress_title': '⏳ 1 hour in progress: {activity}',
        'agenda.in_progress_message': '⏳ 1 hour in progress: {activity}. Have you finished it or need to snooze it?',
        'agenda.default_task_name': 'Task',
        'agenda.auto_postponed_overdue': 'Overdue To Do "{activity}" auto-postponed to {hora}.',
        'agenda.auto_postponed_overdue_domino': 'Overdue To Do "{activity}" auto-postponed to {hora} ({count} colliding item(s) shifted with 5 min buffer).',
        'agenda.rescheduled_no_cascade': 'Activity rescheduled to {fecha} at {hora} without affecting other items.',
        'agenda.rescheduled_free_slot': 'Activity placed in next free slot ({fecha} at {hora}) without shifting other items.',

        // --- Finance ---
        'finance.error_insufficient_funds': 'Insufficient balance in the selected account.',
        'finance.error_insufficient_shares': 'Insufficient shares available for sale (available: {available}).',
        'finance.error_base_account_delete': 'Base system accounts cannot be deleted.',
        'finance.error_invalid_recurring': 'Invalid recurring income data. Check bucket, title, amount, frequency, and start date.',
        'finance.error_invalid_reconcile': 'Enter a valid bucket and non-negative current real balance.',
        'habit.rescheduled': 'Habit rescheduled to {fecha} at {hora}.',
        'habit.rescheduled_flexible': 'Habit moved to flexible schedule on {fecha}.',

        // --- Commute & ITS Class / Internships / Work ---
        'commute.origin_room': 'Room {room} ({campus})',
        'commute.origin_gps': 'your live GPS location',
        'commute.origin_home': 'your Home',
        'commute.origin_campus': 'ITS Campus',
        'commute.origin_generic': 'your location',
        'commute.route_near': 'On campus / nearby (~{walkMin} min walk from {origin})',
        'commute.route_drive': 'From {origin}: ~{driveMin} min drive ({traffic}, {distanceKm} km)',
        'commute.class_title': '[ITS Class {time}] {course} · Room {room}',
        'commute.class_message': '{campus} ({plano} · {building}). {route}. Alert {stageMin} min before.',
        'commute.residencias_default_place': 'Professional Internships',
        'commute.residencias_title': '[Internships {time}] {place}',
        'commute.residencias_remote': 'Remote mode — get ready to sign in.',
        'commute.residencias_near': 'Near {place} (~{walkMin} min walk). Alert {stageMin} min before.',
        'commute.residencias_drive': 'Car commute: ~{driveMin} min ({traffic}) to {place}. Alert {stageMin} min before.',
        'commute.work_default_place': 'Work',
        'commute.work_shift_full': 'Full-Time',
        'commute.work_shift_part': 'Part-Time',
        'commute.work_shift_rot': 'Shift',
        'commute.work_title': '[Work {shiftType} {time}] {company}',
        'commute.work_remote': 'Remote shift starting soon.',
        'commute.work_near': 'Near {company} (~{walkMin} min walk). Alert {stageMin} min before.',
        'commute.work_drive': 'Drive route: ~{driveMin} min ({traffic}) to {company}. Alert {stageMin} min before.',

        // --- End-of-Day Journal Check & Independent Language Study ---
        'word.eod_title': '📓 Daily Journal Check',
        'word.eod_pending_message': 'You have {journalCount} pending Journal sync item(s). Check your Journal notes before ending the day.',
        'word.eod_clear_message': 'Take a moment to review or write in your Personal Journal before ending the day.',
        'english.study_title': '📚 Language Study Session',
        'english.default_topic': 'Practice vocabulary, grammar notes, and phrasal verbs.',

        // --- Workout Reminders ---
        'workout.pre_title': '🏋️ Get ready to work out in 15 min: {titulo} ({hora})',
        'workout.pre_message': '🏋️ Get ready to work out in 15 min: {titulo} ({hora}) · {duracion} min',
        'workout.start_title': '🏋️ Workout time! {titulo} ({duracion} min)',
        'workout.start_message': '🏋️ Workout time! {titulo} ({duracion} min) · Scheduled at {hora}',
        'workout.ending_title': '⏱️ 10 min left in your workout: {titulo}',
        'workout.ending_message': '⏱️ 10 min left in your workout: {titulo} ({remainingMin} min remaining)',
        'workout.ended_title': "⏱️ Workout time's up: {titulo}",
        'workout.ended_message': 'Your {titulo} session ended at {endHHMM} ({duracion} min). Did you finish?',

        // --- Meals, Breaks & Naps Reminders ---
        'meals.kind.meal': 'meal',
        'meals.kind.break': 'break',
        'meals.kind.nap': 'nap',
        'meals.meal_pre_title': '🍽️ Meal in 15 min: {titulo} ({hora})',
        'meals.meal_pre_message': '🍽️ Upcoming mandatory meal in 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.meal_start_title': '🍽️ Meal time: {titulo} ({duracion} min)',
        'meals.meal_start_message': '🍽️ Mandatory meal scheduled at {hora}: {titulo} ({duracion} min)',
        'meals.break_pre_title': '☕ Break in 15 min: {titulo} ({hora})',
        'meals.break_pre_message': '☕ Upcoming break in 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.break_start_title': '☕ Break time: {titulo} ({duracion} min)',
        'meals.break_start_message': '☕ Break / recharge block at {hora}: {titulo} ({duracion} min)',
        'meals.nap_pre_title': '💤 Scheduled Nap (Break) in 15 min: {titulo} ({hora})',
        'meals.nap_pre_message': '💤 Rest nap (counts as break) in 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.nap_start_title': '💤 Nap time (Break): {titulo} ({duracion} min)',
        'meals.nap_start_message': '💤 Scheduled nap (counts as break) at {hora}: {titulo} ({duracion} min)',
        'meals.ending_title': '⏱️ {leadMin} min left in {kind}: {titulo}',
        'meals.ending_message': 'Your {titulo} block ends at {endHHMM}. Get ready to resume your schedule.',
        'meals.ended_title': "⏱️ Time's up ({kind}): {titulo}",
        'meals.ended_message': 'Your {titulo} block ended at {endHHMM} ({duracion} min). Did you finish?',
        'meals.error_invalid_end_time': 'End time (hora_fin) must use HH:MM format (00:00 - 23:59).',
        'meals.error_end_not_after_start': 'End time (hora_fin) must be after start time within the same day.',
        'meals.error_duration_range': 'Duration for {tipo} must be an integer between {minDur} and {maxDur} minutes.',
        'meals.error_invalid_ending_lead': 'Meal/break ending alert margin (mealBreakEndingLeadMinutes) must be an integer between 0 and 60 minutes.',
        'meals.error_cannot_skip_mandatory': 'The 3 daily mandatory meals cannot be skipped.',

        // --- Long-Term Habits Reminders ---
        'habits.pre_title': '🌱 Habit in 15 min: {titulo} ({hora})',
        'habits.pre_message': '🌱 Upcoming habit in 15 min: {titulo} ({hora} · {duracion} min)',
        'habits.start_title': '🌱 Habit time: {titulo} ({duracion} min)',
        'habits.start_message': '🌱 Scheduled at {hora}: {titulo} ({duracion} min)',
        'habits.ending_title': '⏱️ {leadMin} min left in habit: {titulo}',
        'habits.ending_message': 'Your {titulo} habit block ends at {endHHMM}.',
        'habits.ended_title': "⏱️ Habit time's up: {titulo}",
        'habits.ended_message': 'Your {titulo} block ended at {endHHMM} ({duracion} min). Did you finish?',
        'habits.error_invalid_ending_lead': 'Habit ending alert margin (habitEndingLeadMinutes) must be an integer between 0 and 60 minutes.',

        // --- Test Push & Phone GPS Request ---
        'test_push.title': 'Personal Daily Hub - Phone Connected',
        'test_push.message': 'Test alert delivered! Reminders for Mood, Sleep, Agenda, Word Notes, and Language Study will appear here.',
        'test_push.sent_response': 'Test notification sent to your phone notification channel.',
        'gps_ping.title': '📍 Send Your Phone GPS to Daily Hub',
        'gps_ping.message': 'Tap to capture your OPPO A79 location (or paste a Maps link) and update campus commute times.',
        'gps_ping.sent_response': 'GPS request sent to your phone via ntfy! Tap the notification on your phone to send its location.',

        // --- Settings & Reminder Action Responses ---
        'error.invalid_ui_language': 'Interface language must be "en" or "es".',
        'response.settings_saved': 'Settings saved successfully.',
        'response.lang_saved': 'Interface language updated.',
        'reminder.default_title': 'Reminder',
        'reminder.ack_success': 'Got it (OK). No more alerts will be sent for this class/shift today.',
        'reminder.agenda_ack_success': 'Got it (OK). Reminders stopped for this activity.',
        'reminder.workout_started': 'Workout started! Live timer is now running.',
        'reminder.workout_finished': 'Workout completed and real training time saved.',
        'reminder.workout_skipped': 'Workout skipped for today.',
        'reminder.workout_ack_success': 'Got it (OK). Workout alert acknowledged.',
        'reminder.workout_conflict': 'Postponing this workout conflicts with a scheduled Agenda activity. Open Workout Tracker to resolve.',
        'reminder.meal_completed': 'Meal/Break marked as completed!',
        'reminder.meal_skipped': 'Break/Nap skipped for today.',
        'reminder.meal_ack_success': 'Got it (OK). Meal/Break alert acknowledged.',
        'reminder.meal_conflict': 'Postponing this meal/break conflicts with a scheduled Agenda activity. Open Meals, Breaks & Naps to resolve.',
        'reminder.skipped': 'Reminder skipped.',
        'reminder.dismissed': 'Reminder dismissed.',
        'reminder.postponed': 'Reminder postponed for {minutes} minutes.',
        'reminder.postponed_short': 'Postponed for {minutes} minutes.',
        'reminder.complete_agenda': 'Agenda item marked as Done.',
        'reminder.agenda_started': 'Agenda activity started!',
        'reminder.agenda_extended': 'Agenda activity extended +{minutes} min.',
        'reminder.agenda_skipped': 'Agenda activity skipped.',
        'reminder.workout_extended': 'Workout extended +{minutes} min.',
        'reminder.meal_started': 'Meal/Break started!',
        'reminder.meal_extended': 'Meal/Break extended +{minutes} min.',
        'reminder.habit_started': 'Habit started! Live timer is running.',
        'reminder.habit_extended': 'Habit extended +{minutes} min.',
        'reminder.habit_completed': 'Habit marked as completed!',
        'reminder.habit_skipped': 'Habit skipped for today.',
        'reminder.habit_ack_success': 'Got it (OK). Habit alert acknowledged.',
        'reminder.habit_conflict': 'Postponing this habit conflicts with another scheduled block. Open Habits to resolve.',
        'reminder.word_ack_success': 'Got it (OK). Daily Journal reminder acknowledged for today.',
        'reminder.english_ack_success': 'Got it (OK). Language Study reminder acknowledged for today.',
        'reminder.test_skipped': 'Test notification skipped.',
        'reminder.test_snoozed': 'Test notification snoozed for {minutes} minutes.',
        'reminder.invalid_token': 'Invalid or expired reminder action token.',
        'reminder.invalid_key': 'Invalid reminder key.',
        'reminder.unauthorized': 'Account not authorized for this action.',
        'reminder.action_error': 'Error applying reminder action.',
        'reminder.state_error': 'Error updating reminder state.',

        // --- Single Active Session Lock, Live Extend & Overrun Domino ---
        'session.domain.agenda': 'Agenda activity',
        'session.domain.workout': 'Workout',
        'session.domain.meals': 'Meal / Break',
        'session.domain.habit': 'Habit',
        'session.active_conflict': 'You already have "{titulo}" in progress. Finish it before starting another activity.',
        'session.extended_ok': 'Block extended +{extraMinutes} min (now ends at {endHora}).',
        'session.extended_shifted': 'Extended +{extraMinutes} min (ends at {endHora}) · {count} item(s) shifted to avoid overlap.',
        'session.reopened_original': 'Resumed in original schedule ({startHora} – {endHora}).',
        'session.reopened_original_shifted': 'Resumed in original schedule ({startHora} – {endHora}) · {count} item(s) shifted.',
        'session.reopened_extended': 'Resumed until {endHora}.',
        'session.reopened_extended_shifted': 'Resumed until {endHora} · {count} item(s) shifted.',
        'session.overrun_shifted': 'Finished at {finishHora} · {count} upcoming item(s) shifted starting at {roundedHora}.',
        'session.started_shifted': 'Started at {startHora} · {count} item(s) shifted.'
    },
    es: {
        // --- Acciones Push y Bandeja ---
        'action.ok': 'OK',
        'action.mark_done': 'Marcar hecha',
        'action.snooze_15m': 'Posponer 15m',
        'action.snooze_30m': 'Posponer 30m',
        'action.snooze_1h': 'Posponer 1h',
        'action.skip': 'Omitir',
        'action.dismiss': 'Ocultar',
        'action.ok_dismiss': 'OK / Ocultar',
        'action.open_app': 'Abrir App',
        'action.open_agenda': 'Abrir Agenda',
        'action.open_schedule': 'Abrir Horario',
        'action.open_journal': 'Abrir Diario',
        'action.open_english': 'Abrir Idiomas',
        'action.open_workout': 'Abrir Entrenamiento',
        'action.open_meals': 'Abrir Comidas y Breaks',
        'action.start_workout': 'Iniciar',
        'action.complete_meal': 'Completar',
        'action.skip_today': 'Skipear hoy',
        'action.finish_now': 'Terminar ahora',
        'action.start_now': 'Empezar',
        'action.snooze_xm': 'Posponer {minutes}m',
        'action.extend_xm': 'Extender {minutes}m',
        'action.complete': 'Completar',
        'action.skip_item': 'Skipear',
        'action.sleep_not_asleep': 'No (Sigo despierto)',
        'action.sleep_checkin_stop': 'Detener avisos',
        'action.open_habits': 'Abrir Hábitos',
        'action.log_mood': 'Registrar Ánimo',
        'action.log_sleep': 'Registrar Sueño',
        'action.update_gps': 'Actualizar GPS',
        'action.maps_route': 'Ruta Google Maps',

        // --- Categorías ---
        'category.mood': 'Ánimo',
        'category.sleep': 'Sueño',
        'category.agenda': 'Agenda',
        'category.class': 'Clase',
        'category.residencias': 'Residencias',
        'category.work': 'Trabajo',
        'category.workout': 'Entrenamiento',
        'category.meals': 'Comidas y Breaks',
        'category.habit': 'Hábitos',
        'category.habits': 'Hábitos',
        'category.word': 'Diario',
        'category.english': 'Idiomas',
        'category.test': 'Prueba',
        'category.general': 'Aviso',

        // --- Estado de Ánimo ---
        'mood.moment.Morning': 'Mañana',
        'mood.moment.Noon': 'Mediodía',
        'mood.moment.Afternoon': 'Tarde',
        'mood.moment.Night': 'Noche',
        'mood.moment.Madrugada': 'Madrugada',
        'mood.mid_title': 'Registro de Ánimo ({moment})',
        'mood.mid_message': 'Recordatorio de {momentLower}: registra cómo te sientes ahora en Daily Hub.',
        'mood.pending_title': 'Ánimo pendiente por registrar ({moments})',
        'mood.pending_message': 'Aún tienes bloque(s) sin registrar hoy ({moments}). Toca aquí para registrar tu ánimo en Daily Hub.',
        'mood.error_invalid_reason': 'El motivo del estado de ánimo debe ser un texto de máximo 255 caracteres.',
        'mood.error_reason_too_long': 'El motivo del estado de ánimo no puede superar los 255 caracteres.',

        // --- Control de Sueño ---
        'sleep.wakeup_title': 'Completar Registro Matutino de Sueño',
        'sleep.wakeup_desvelo_message': 'Registraste tu hora de dormir a las {bedtime} (Desvelo). Toca para registrar a qué hora despertaste.',
        'sleep.wakeup_normal_message': 'Registraste tu hora de dormir a las {bedtime}. Toca para registrar a qué hora despertaste.',
        'sleep.morning_title': 'Registro Matutino de Sueño',
        'sleep.morning_message': 'Recuerda registrar a qué hora te dormiste anoche, cuándo despertaste y la calidad de tu descanso.',
        'sleep.checkin_title': '🌙 ¿Ya te dormiste?',
        'sleep.checkin_message': 'Hora de dormir registrada: {bedtime}. Si sigues despierto presiona No para actualizarla a +5 min.',
        'sleep.not_asleep_updated': 'Sigues despierto — hora de dormir actualizada a {bedtime}. Siguiente revisión en {minutes} min.',
        'sleep.checkin_stopped': 'Avisos de sueño detenidos. Hora de dormir conservada en {bedtime}.',

        // --- Agenda y Seguimiento de 1h En Progreso ---
        'agenda.cat.universidad': 'Universidad',
        'agenda.cat.personal': 'Personal',
        'agenda.cat.meal': 'Comida obligatoria',
        'agenda.cat.break': 'Break',
        'agenda.cat.nap': 'Siesta (Break)',
        'agenda.cat.workout': 'Entrenamiento',
        'agenda.cat.habit': 'Hábito',
        'agenda.type.task': 'Tarea',
        'agenda.type.pending_task': 'Tarea Pendiente',
        'agenda.type.event': 'Evento',
        'agenda.item_title': '[{category} · {typeLabel}] {time}',
        'agenda.starts_at_suffix': ' (inicia a las {time})',
        'agenda.overdue_suffix': ' — Pendiente por completar',
        'agenda.step_pre_message': 'En {minutes} min: {activity}',
        'agenda.step_now_message': '¡Es hora! {activity}',
        'agenda.step_post_message': 'Hace {minutes} min (pendiente): {activity}',
        'agenda.duration_end_title': '⏱️ Tiempo terminado: {activity}',
        'agenda.duration_end_message': 'Terminó el bloque de {startHora}–{endHora} ({durationMin} min). ¿Ya terminaste esta actividad?',
        'agenda.duration_ending_title': '⏱️ Quedan {leadMin} min: {activity}',
        'agenda.duration_ending_message': 'Tu actividad termina a las {endHora}.',
        'agenda.error_invalid_ending_lead': 'El margen de aviso antes de terminar en Agenda (agendaEndingLeadMinutes) debe ser un entero entre 0 y 60 minutos.',
        'agenda.conflict_with_range': 'Choca con "{activity}" ({category} · {startHora}–{endHora})',
        'agenda.conflict_exact_time': 'Choca con "{activity}" ({category} · {startHora})',
        'agenda.postponed_with_cascade': 'Tarea pospuesta a {hora} y {count} actividades siguientes recorridas.',
        'agenda.pending_title': '[Tarea Pendiente · {category}] {when}',
        'agenda.pending_message': '{activity} (Por hacer — toca Marcar hecha al terminar)',
        'agenda.in_progress_title': '⏳ Llevas 1 hora en progreso: {activity}',
        'agenda.in_progress_message': '⏳ Llevas 1 hora en progreso: {activity}. ¿Ya la terminaste o necesitas posponerla?',
        'agenda.default_task_name': 'Tarea',
        'agenda.auto_postponed_overdue': 'Actividad pendiente "{activity}" reprogramada automáticamente a las {hora}.',
        'agenda.auto_postponed_overdue_domino': 'Actividad pendiente "{activity}" reprogramada a las {hora} ({count} elemento(s) recorrido(s) con 5 min de margen).',
        'agenda.rescheduled_no_cascade': 'Actividad reagendada al {fecha} a las {hora} sin afectar otras actividades.',
        'agenda.rescheduled_free_slot': 'Actividad ubicada en el siguiente hueco libre ({fecha} a las {hora}) sin mover otras actividades.',

        // --- Finanzas ---
        'finance.error_insufficient_funds': 'Saldo insuficiente en la cuenta seleccionada.',
        'finance.error_insufficient_shares': 'Títulos insuficientes disponibles para venta (disponibles: {available}).',
        'finance.error_base_account_delete': 'Las cuentas base del sistema no se pueden eliminar.',
        'finance.error_invalid_recurring': 'Datos inválidos para ingreso periódico. Revisa apartado, título, monto, frecuencia y fecha de inicio.',
        'finance.error_invalid_reconcile': 'Ingresa un apartado válido y un saldo real actual no negativo.',
        'habit.rescheduled': 'Hábito reprogramado al {fecha} a las {hora}.',
        'habit.rescheduled_flexible': 'Hábito pasado a horario flexible el {fecha}.',

        // --- Traslado Inteligente, Clases ITS, Residencias y Trabajo ---
        'commute.origin_room': 'Aula {room} ({campus})',
        'commute.origin_gps': 'tu ubicación GPS actual',
        'commute.origin_home': 'tu Casa',
        'commute.origin_campus': 'Campus ITS',
        'commute.origin_generic': 'tu ubicación',
        'commute.route_near': 'En el Tec / cerca (~{walkMin} min caminando desde {origin})',
        'commute.route_drive': 'Desde {origin}: ~{driveMin} min en carro ({traffic}, {distanceKm} km)',
        'commute.class_title': '[Clase ITS {time}] {course} · Aula {room}',
        'commute.class_message': '{campus} ({plano} · {building}). {route}. Aviso {stageMin} min antes.',
        'commute.residencias_default_place': 'Residencias Profesionales',
        'commute.residencias_title': '[Residencias {time}] {place}',
        'commute.residencias_remote': 'Modalidad remota — prepárate para iniciar sesión.',
        'commute.residencias_near': 'Cerca de {place} (~{walkMin} min caminando). Aviso {stageMin} min antes.',
        'commute.residencias_drive': 'Traslado en carro: ~{driveMin} min ({traffic}) hacia {place}. Aviso {stageMin} min antes.',
        'commute.work_default_place': 'Trabajo',
        'commute.work_shift_full': 'Tiempo Completo',
        'commute.work_shift_part': 'Medio Tiempo',
        'commute.work_shift_rot': 'Por Turnos',
        'commute.work_title': '[Trabajo {shiftType} {time}] {company}',
        'commute.work_remote': 'Turno remoto por iniciar.',
        'commute.work_near': 'Cerca de {company} (~{walkMin} min caminando). Aviso {stageMin} min antes.',
        'commute.work_drive': 'Ruta en carro: ~{driveMin} min ({traffic}) hacia {company}. Aviso {stageMin} min antes.',

        // --- Revisión Nocturna de Diario e Idiomas Independiente ---
        'word.eod_title': '📓 Revisar Diario del día',
        'word.eod_pending_message': 'Tienes {journalCount} nota(s) pendiente(s) de sincronizar en tu Diario. Revisa tu Diario antes de cerrar el día.',
        'word.eod_clear_message': 'Toma un momento para revisar o escribir en tu Diario Personal antes de terminar el día.',
        'english.study_title': '📚 Sesión de Estudio de Idiomas',
        'english.default_topic': 'Practica vocabulario, notas de gramática y phrasal verbs.',

        // --- Recordatorios de Entrenamiento ---
        'workout.pre_title': '🏋️ Prepárate para entrenar en 15 min: {titulo} ({hora})',
        'workout.pre_message': '🏋️ Prepárate para entrenar en 15 min: {titulo} ({hora}) · {duracion} min',
        'workout.start_title': '🏋️ ¡Hora de entrenar! {titulo} ({duracion} min)',
        'workout.start_message': '🏋️ ¡Hora de entrenar! {titulo} ({duracion} min) · Programado a las {hora}',
        'workout.ending_title': '⏱️ Quedan 10 min de entrenamiento: {titulo}',
        'workout.ending_message': '⏱️ Quedan 10 min de entrenamiento: {titulo} ({remainingMin} min restantes)',
        'workout.ended_title': '⏱️ Tiempo de entrenamiento terminado: {titulo}',
        'workout.ended_message': 'Tu sesión de {titulo} terminó a las {endHHMM} ({duracion} min). ¿Ya terminaste?',

        // --- Recordatorios de Comidas, Breaks y Siestas ---
        'meals.kind.meal': 'comida',
        'meals.kind.break': 'break',
        'meals.kind.nap': 'siesta',
        'meals.meal_pre_title': '🍽️ Comida en 15 min: {titulo} ({hora})',
        'meals.meal_pre_message': '🍽️ Comida obligatoria en 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.meal_start_title': '🍽️ ¡Hora de comer! {titulo} ({duracion} min)',
        'meals.meal_start_message': '🍽️ Comida obligatoria programada a las {hora}: {titulo} ({duracion} min)',
        'meals.break_pre_title': '☕ Break en 15 min: {titulo} ({hora})',
        'meals.break_pre_message': '☕ Próximo bloque de break en 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.break_start_title': '☕ ¡Hora de Break! {titulo} ({duracion} min)',
        'meals.break_start_message': '☕ Bloque de despeje / break a las {hora}: {titulo} ({duracion} min)',
        'meals.nap_pre_title': '💤 Siesta (Break) en 15 min: {titulo} ({hora})',
        'meals.nap_pre_message': '💤 Siesta programada (cuenta como break) en 15 min: {titulo} ({hora} · {duracion} min)',
        'meals.nap_start_title': '💤 ¡Hora de Siesta (Break)! {titulo} ({duracion} min)',
        'meals.nap_start_message': '💤 Siesta programada (cuenta como break) a las {hora}: {titulo} ({duracion} min)',
        'meals.ending_title': '⏱️ Quedan {leadMin} min de {kind}: {titulo}',
        'meals.ending_message': 'Tu bloque de {titulo} termina a las {endHHMM}. Prepárate para retomar tus actividades.',
        'meals.ended_title': '⏱️ Tiempo terminado ({kind}): {titulo}',
        'meals.ended_message': 'Tu bloque de {titulo} terminó a las {endHHMM} ({duracion} min). ¿Ya terminaste?',
        'meals.error_invalid_end_time': 'La hora de fin (hora_fin) debe usar formato HH:MM (00:00 - 23:59).',
        'meals.error_end_not_after_start': 'La hora de fin (hora_fin) debe ser posterior a la hora de inicio dentro del mismo día.',
        'meals.error_duration_range': 'La duración para {tipo} debe ser un entero entre {minDur} y {maxDur} minutos.',
        'meals.error_invalid_ending_lead': 'El margen de aviso antes de terminar (mealBreakEndingLeadMinutes) debe ser un entero entre 0 y 60 minutos.',
        'meals.error_cannot_skip_mandatory': 'Las 3 comidas obligatorias diarias no se pueden skipear ni omitir.',

        // --- Recordatorios de Hábitos a Largo Plazo ---
        'habits.pre_title': '🌱 Hábito en 15 min: {titulo} ({hora})',
        'habits.pre_message': '🌱 Hábito programado en 15 min: {titulo} ({hora} · {duracion} min)',
        'habits.start_title': '🌱 Hora de tu hábito: {titulo} ({duracion} min)',
        'habits.start_message': '🌱 Programado a las {hora}: {titulo} ({duracion} min)',
        'habits.ending_title': '⏱️ Quedan {leadMin} min en tu hábito: {titulo}',
        'habits.ending_message': 'Tu bloque de hábito {titulo} termina a las {endHHMM}.',
        'habits.ended_title': '⏱️ Tiempo terminado (hábito): {titulo}',
        'habits.ended_message': 'Tu bloque {titulo} terminó a las {endHHMM} ({duracion} min). ¿Ya terminaste?',
        'habits.error_invalid_ending_lead': 'El margen de aviso antes de terminar en Hábitos (habitEndingLeadMinutes) debe ser un entero entre 0 y 60 minutos.',

        // --- Push de Prueba y Petición GPS ---
        'test_push.title': 'Personal Daily Hub - Celular Conectado',
        'test_push.message': '¡Alerta de prueba entregada! Aquí aparecerán tus avisos de Ánimo, Sueño, Agenda, Diario e Idiomas.',
        'test_push.sent_response': 'Notificación de prueba enviada al canal de tu celular.',
        'gps_ping.title': '📍 Envía el GPS de tu Celular a Daily Hub',
        'gps_ping.message': 'Toca para capturar tu ubicación en OPPO A79 (o pega un enlace de Maps) y actualizar los traslados al campus.',
        'gps_ping.sent_response': '¡Solicitud GPS enviada a tu celular vía ntfy! Toca la notificación en tu teléfono para enviar su ubicación.',

        // --- Respuestas de Ajustes y Acciones de Recordatorio ---
        'error.invalid_ui_language': 'El idioma de la interfaz debe ser "en" o "es".',
        'response.settings_saved': 'Ajustes guardados correctamente.',
        'response.lang_saved': 'Idioma de la interfaz actualizado.',
        'reminder.default_title': 'Recordatorio',
        'reminder.ack_success': 'Entendido (OK). No se enviarán más avisos para esta clase/turno hoy.',
        'reminder.agenda_ack_success': 'Entendido (OK). Recordatorios detenidos para esta actividad.',
        'reminder.workout_started': '¡Entrenamiento iniciado! El cronómetro en vivo está corriendo.',
        'reminder.workout_finished': 'Entrenamiento terminado y tiempo real guardado.',
        'reminder.workout_skipped': 'Entrenamiento omitido por hoy.',
        'reminder.workout_ack_success': 'Entendido (OK). Aviso de entrenamiento confirmado.',
        'reminder.workout_conflict': 'Posponer este entrenamiento choca con una actividad de tu Agenda. Abre Entrenamiento para resolverlo.',
        'reminder.meal_completed': '¡Bloque marcado como completado!',
        'reminder.meal_skipped': 'Break/Siesta omitido por hoy.',
        'reminder.meal_ack_success': 'Entendido (OK). Aviso de comida/break confirmado.',
        'reminder.meal_conflict': 'Posponer esta comida/break choca con una actividad de tu Agenda. Abre Comidas y Breaks para resolverlo.',
        'reminder.skipped': 'Recordatorio omitido.',
        'reminder.dismissed': 'Recordatorio ocultado.',
        'reminder.postponed': 'Recordatorio pospuesto por {minutes} minutos.',
        'reminder.postponed_short': 'Pospuesto por {minutes} minutos.',
        'reminder.complete_agenda': 'Actividad marcada como Completada.',
        'reminder.agenda_started': '¡Actividad de Agenda iniciada!',
        'reminder.agenda_extended': 'Actividad de Agenda extendida +{minutes} min.',
        'reminder.agenda_skipped': 'Actividad de Agenda omitida.',
        'reminder.workout_extended': 'Entrenamiento extendido +{minutes} min.',
        'reminder.meal_started': '¡Comida/Break iniciado!',
        'reminder.meal_extended': 'Comida/Break extendido +{minutes} min.',
        'reminder.habit_started': '¡Hábito iniciado! Cronómetro en curso.',
        'reminder.habit_extended': 'Hábito extendido +{minutes} min.',
        'reminder.habit_completed': '¡Hábito completado!',
        'reminder.habit_skipped': 'Hábito omitido por hoy.',
        'reminder.habit_ack_success': 'Entendido (OK). Aviso de hábito confirmado.',
        'reminder.habit_conflict': 'Posponer este hábito choca con otro bloque programado. Abre Hábitos para resolverlo.',
        'reminder.word_ack_success': 'Entendido (OK). Recordatorio del Diario confirmado por hoy.',
        'reminder.english_ack_success': 'Entendido (OK). Recordatorio de Estudio de Idiomas confirmado por hoy.',
        'reminder.test_skipped': 'Notificación de prueba omitida.',
        'reminder.test_snoozed': 'Notificación de prueba pospuesta {minutes} minutos.',
        'reminder.invalid_token': 'Token de acción de recordatorio inválido o expirado.',
        'reminder.invalid_key': 'Clave de recordatorio inválida.',
        'reminder.unauthorized': 'Cuenta no autorizada para esta acción.',
        'reminder.action_error': 'Error al aplicar la acción del recordatorio.',
        'reminder.state_error': 'Error al actualizar el estado del recordatorio.',

        // --- Sesión Única Activa, Extensión en Vivo y Corrimiento Dominó ---
        'session.domain.agenda': 'actividad de Agenda',
        'session.domain.workout': 'Entrenamiento',
        'session.domain.meals': 'Comida / Break',
        'session.domain.habit': 'Hábito',
        'session.active_conflict': 'Ya tienes "{titulo}" en progreso. Termínala antes de iniciar otra actividad.',
        'session.extended_ok': 'Bloque extendido +{extraMinutes} min (ahora termina a las {endHora}).',
        'session.extended_shifted': 'Extendida +{extraMinutes} min (termina a las {endHora}) · {count} elemento(s) recorrido(s) para evitar choques.',
        'session.reopened_original': 'Reanudada en su horario original ({startHora} – {endHora}).',
        'session.reopened_original_shifted': 'Reanudada en su horario original ({startHora} – {endHora}) · {count} elemento(s) recorrido(s).',
        'session.reopened_extended': 'Reanudada hasta las {endHora}.',
        'session.reopened_extended_shifted': 'Reanudada hasta las {endHora} · {count} elemento(s) recorrido(s).',
        'session.overrun_shifted': 'Finalizado a las {finishHora} · {count} elemento(s) siguiente(s) recorrido(s) a partir de las {roundedHora}.',
        'session.started_shifted': 'Iniciada a las {startHora} · {count} elemento(s) recorrido(s).'
    }
};

function tServer(lang, key, vars = {}) {
    const cleanLang = normalizeUiLang(lang, 'en');
    const dict = DICTIONARIES[cleanLang] || DICTIONARIES.en;
    const rawTemplate = Object.prototype.hasOwnProperty.call(dict, key)
        ? dict[key]
        : (Object.prototype.hasOwnProperty.call(DICTIONARIES.en, key) ? DICTIONARIES.en[key] : String(key || ''));
    return String(rawTemplate).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token) => {
        if (vars && Object.prototype.hasOwnProperty.call(vars, token) && vars[token] !== undefined && vars[token] !== null) {
            return String(vars[token]);
        }
        return '';
    });
}

function getReminderCategoryLabel(lang, type) {
    const cleanType = String(type || 'general').trim().toLowerCase();
    const mapKey = Object.prototype.hasOwnProperty.call(DICTIONARIES.en, `category.${cleanType}`)
        ? `category.${cleanType}`
        : 'category.general';
    return tServer(lang, mapKey);
}

const TRAFFIC_LABEL_MAP = {
    low: { en: 'Light traffic', es: 'Tráfico ligero' },
    'tráfico ligero': { en: 'Light traffic', es: 'Tráfico ligero' },
    high: { en: 'Rush-hour traffic', es: 'Tráfico hora pico' },
    'tráfico hora pico': { en: 'Rush-hour traffic', es: 'Tráfico hora pico' },
    moderate: { en: 'Moderate traffic', es: 'Tráfico moderado' },
    'tráfico moderado': { en: 'Moderate traffic', es: 'Tráfico moderado' },
    'tráfico fluido': { en: 'Smooth traffic', es: 'Tráfico fluido' },
    'ruta estándar': { en: 'Standard route', es: 'Ruta estándar' },
    'en campus / cerca': { en: 'On campus / nearby', es: 'En campus / cerca' },
    'estimado desde casa (sin gps activo)': { en: 'Estimated from home (no live GPS)', es: 'Estimado desde casa (sin GPS activo)' }
};

function localizeTrafficLabel(lang, levelOrLabel) {
    const uiLang = normalizeUiLang(lang, 'en');
    const raw = String(levelOrLabel || '').trim();
    const hit = TRAFFIC_LABEL_MAP[raw.toLowerCase()];
    if (hit) return hit[uiLang];
    return raw || (uiLang === 'es' ? 'Tráfico moderado' : 'Moderate traffic');
}

const DEFAULT_ORIGIN_LABELS = {
    'tu ubicación gps actual': { en: 'your live GPS location', es: 'tu ubicación GPS actual' },
    'your live gps location': { en: 'your live GPS location', es: 'tu ubicación GPS actual' },
    'ubicación actual': { en: 'current location', es: 'Ubicación actual' },
    'current location': { en: 'current location', es: 'Ubicación actual' },
    'tu casa': { en: 'your Home', es: 'tu Casa' },
    'your home': { en: 'your Home', es: 'tu Casa' },
    'mi casa': { en: 'My Home', es: 'Mi Casa' },
    'my home': { en: 'My Home', es: 'Mi Casa' },
    'campus its': { en: 'ITS Campus', es: 'Campus ITS' },
    'its campus': { en: 'ITS Campus', es: 'Campus ITS' },
    'tu ubicación': { en: 'your location', es: 'tu ubicación' },
    'your location': { en: 'your location', es: 'tu ubicación' },
    'teléfono gps (http webhook)': { en: 'Phone GPS (HTTP Webhook)', es: 'Teléfono GPS (HTTP Webhook)' },
    'phone/browser gps': { en: 'Phone/Browser GPS', es: 'GPS del Celular/Navegador' }
};

function localizeOriginLabel(lang, rawLabel) {
    const uiLang = normalizeUiLang(lang, 'en');
    const raw = String(rawLabel || '').trim();
    const hit = DEFAULT_ORIGIN_LABELS[raw.toLowerCase()];
    return hit ? hit[uiLang] : raw;
}

function localizeItsBuildingLabel(lang, rawBuilding) {
    const uiLang = normalizeUiLang(lang, 'en');
    const raw = String(rawBuilding || '').trim();
    if (!raw || uiLang === 'es') return raw;
    if (raw === 'Salón personalizado') return 'Custom classroom';
    let out = raw
        .replace(/^Edif\.\s*(\d+)\s*Sistemas y Computación/i, 'Bldg. $1 Systems & Computing')
        .replace(/^Edif\.\s*(\d+)\s*Ingeniería Mecatrónica/i, 'Bldg. $1 Mechatronics Eng.')
        .replace(/^Edif\.\s*(\d+)\s*Educación a Distancia/i, 'Bldg. $1 Distance Education')
        .replace(/^Edif\.\s*(\d+)\s*Gestión Tecnológica y Vinculación/i, 'Bldg. $1 Tech Management & Outreach')
        .replace(/^Edif\.\s*([\d-]+)\b/i, 'Bldg. $1')
        .replace(/Laboratorios y Aulas Especializadas Campus Miravalle/i, 'Miravalle Campus Specialized Labs & Classrooms')
        .replace(/Campus Principal ITS/i, 'ITS Main Campus')
        .replace(/\bAulas\b/g, 'Rooms')
        .replace(/\bPiso\s+(\d+)/gi, 'Floor $1')
        .replace(/\b(\w+-\d+)\s+a\s+(\w+-\d+)\b/gi, '$1 to $2');
    return out;
}

module.exports = {
    SUPPORTED_UI_LANGS,
    DICTIONARIES,
    isValidStrictUiLang,
    normalizeUiLang,
    resolveRequestUiLang,
    tServer,
    getReminderCategoryLabel,
    localizeTrafficLabel,
    localizeOriginLabel,
    localizeItsBuildingLabel
};
