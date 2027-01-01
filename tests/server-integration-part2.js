const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

module.exports = function registerServerIntegrationPart2(ctx) {
    const {
        getState,
        activeAdvisoryLocks,
        agendaInserts,
        sleepInserts,
        workoutInserts,
        mealBreakInserts,
        habitConfigInserts,
        habitLogInserts,
        financeAccounts,
        financeFrozenBoxes,
        financeGbmAssets,
        financeGbmMovements,
        financeMovements,
        financeRecurringIncomes,
        userSettingsMap,
        reminderStatesMap,
        ROOT,
        request
    } = ctx;
    let port;
    let adminCookie;
    let medicoCookie;
    const it = (name, fn) => ctx.it(name, async (...args) => {
        ({ port, adminCookie, medicoCookie } = getState());
        return fn(...args);
    });

    it('crea series repetitivas estilo Google Calendar con serie_id, elimina solo esta o las siguientes y bloquea borrar anteriores', async () => {
        // 1. Crear actividad repetitiva de 4 días con repeatDays: 4
        const createSeriesRes = await request({
            port,
            method: 'POST',
            reqPath: '/api/insert-agenda',
            headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'agenda-gcal-series-4days' },
            body: {
                fecha: '2026-12-01',
                bloque: 'manana',
                hora: '09:30',
                titulo: 'Lectura matutina',
                descripcion: '20 minutos diarios',
                tipo: 'tarea',
                categoria: 'personal',
                estado: 'todo',
                repeatDays: 4
            }
        });
        assert.strictEqual(createSeriesRes.status, 201);
        const createdSeries = JSON.parse(createSeriesRes.body);
        assert.strictEqual(createdSeries.ok, true);
        assert.strictEqual(createdSeries.createdCount, 4);
        assert.strictEqual(createdSeries.repeatedCount, 4);
        assert.ok(createdSeries.serie_id && typeof createdSeries.serie_id === 'string');
        assert.deepStrictEqual(createdSeries.createdDates, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);

        const seriesRows = agendaInserts.filter((a) => a.serie_id === createdSeries.serie_id);
        assert.strictEqual(seriesRows.length, 4, 'Deben existir 4 filas en RegistrosAgenda compartiendo el mismo serie_id');
        assert.deepStrictEqual(
            seriesRows.map((r) => r.fecha).sort(),
            ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']
        );

        // GET /api/get-agenda debe incluir serie_id y followingCount exactos
        const listRes = await request({
            port,
            reqPath: '/api/get-agenda?begin=2026-12-01&end=2026-12-07',
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(listRes.status, 200);
        const listed = JSON.parse(listRes.body)
            .filter((r) => r.serie_id === createdSeries.serie_id)
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
        assert.strictEqual(listed.length, 4);
        assert.deepStrictEqual(listed.map((r) => r.followingCount), [3, 2, 1, 0]);

        const day1 = listed[0];
        const day2 = listed[1];

        // 2. Eliminar ocurrencia del día 2 con scope=following: borra días 2, 3 y 4; día 1 queda 100% intacto
        const delFollowingRes = await request({
            port,
            method: 'DELETE',
            reqPath: `/api/delete-agenda/${day2.id}?scope=following`,
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(delFollowingRes.status, 200);
        const delFollowingJson = JSON.parse(delFollowingRes.body);
        assert.strictEqual(delFollowingJson.ok, true);
        assert.strictEqual(delFollowingJson.scope, 'following');
        assert.strictEqual(delFollowingJson.deletedCount, 3);
        assert.strictEqual(delFollowingJson.deletedIds.length, 3);

        const remainingAfterFollowing = agendaInserts.filter((a) => a.serie_id === createdSeries.serie_id);
        assert.strictEqual(remainingAfterFollowing.length, 1);
        assert.strictEqual(remainingAfterFollowing[0].id, day1.id);
        assert.strictEqual(remainingAfterFollowing[0].fecha, '2026-12-01');

        // 3. Intentar borrar con scope=previous o scope=all devuelve HTTP 400 y no borra nada
        for (const forbiddenScope of ['previous', 'all']) {
            const badScopeRes = await request({
                port,
                method: 'DELETE',
                reqPath: `/api/delete-agenda/${day1.id}?scope=${forbiddenScope}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(badScopeRes.status, 400);
            assert.match(badScopeRes.body, /Past recurring occurrences cannot be deleted/i);
        }
        const badBodyScopeRes = await request({
            port,
            method: 'DELETE',
            reqPath: `/api/delete-agenda/${day1.id}`,
            headers: { Cookie: adminCookie },
            body: { scope: 'previous' }
        });
        assert.strictEqual(badBodyScopeRes.status, 400);
        assert.strictEqual(
            agendaInserts.some((a) => a.id === day1.id),
            true,
            'El día 1 debe permanecer intacto tras rechazar scope=previous/all'
        );

        // 4. Crear otra serie de 3 días y borrar el día 2 con scope=single: solo borra día 2
        const createSeries2Res = await request({
            port,
            method: 'POST',
            reqPath: '/api/insert-agenda',
            headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'agenda-gcal-series-single-3days' },
            body: {
                fecha: '2026-12-10',
                bloque: 'tarde',
                hora: '16:00',
                titulo: 'Práctica de Inglés',
                tipo: 'tarea',
                categoria: 'personal',
                repeatDays: 3
            }
        });
        assert.strictEqual(createSeries2Res.status, 201);
        const series2 = JSON.parse(createSeries2Res.body);
        const series2Rows = agendaInserts
            .filter((a) => a.serie_id === series2.serie_id)
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
        assert.strictEqual(series2Rows.length, 3);

        const delSingleRes = await request({
            port,
            method: 'DELETE',
            reqPath: `/api/delete-agenda/${series2Rows[1].id}?scope=single`,
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(delSingleRes.status, 200);
        const delSingleJson = JSON.parse(delSingleRes.body);
        assert.strictEqual(delSingleJson.ok, true);
        assert.strictEqual(delSingleJson.scope, 'single');
        assert.strictEqual(delSingleJson.deletedCount, 1);

        const remainingSeries2 = agendaInserts
            .filter((a) => a.serie_id === series2.serie_id)
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
        assert.deepStrictEqual(
            remainingSeries2.map((r) => r.fecha),
            ['2026-12-10', '2026-12-12']
        );
    });

    it('permite editar serie repetitiva estilo Google Calendar (single vs following, nunca anteriores) conservando fechas y estados futuros', async () => {
        // 1. Crear actividad repetitiva de 4 días (2026-12-15 .. 2026-12-18)
        const createSeriesRes = await request({
            port,
            method: 'POST',
            reqPath: '/api/insert-agenda',
            headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'agenda-gcal-edit-series-4days' },
            body: {
                fecha: '2026-12-15',
                bloque: 'manana',
                hora: '09:00',
                titulo: 'Rutina de Mañana',
                descripcion: 'Lectura técnica',
                tipo: 'tarea',
                categoria: 'personal',
                repeatMode: 'days_daily',
                repeatDays: 4,
                recordatorio_min: 15
            }
        });
        assert.strictEqual(createSeriesRes.status, 201);
        const createdSeries = JSON.parse(createSeriesRes.body);
        assert.strictEqual(createdSeries.createdCount, 4);

        const rows = agendaInserts
            .filter((a) => a.serie_id === createdSeries.serie_id)
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
        assert.strictEqual(rows.length, 4);
        const [day1, day2, day3, day4] = rows;

        // Sembrar estado previo en RecordatoriosEstado para el día 3 y verificar limpieza al editar following
        const seededRemKey = `1:agenda:${day3.id}:2026-12-17`;
        reminderStatesMap.set(seededRemKey, {
            usuario_id: 1,
            clave_unica: `agenda:${day3.id}:2026-12-17`,
            tipo: 'agenda',
            ref_id: day3.id,
            titulo: 'Rutina de Mañana',
            mensaje: '',
            estado: 'active',
            snooze_hasta: null,
            enviado_push_en: null
        });

        // 2. Editar día 2 con scope='following' cambiando título, descripción, hora y marcando día 2 como completada
        const editFollowingRes = await request({
            port,
            method: 'PUT',
            reqPath: `/api/update-agenda/${day2.id}`,
            headers: { Cookie: adminCookie },
            body: {
                fecha: '2026-12-16',
                bloque: 'manana',
                hora: '17:30',
                titulo: 'Rutina Actualizada',
                descripcion: 'Enfoque profundo',
                tipo: 'tarea',
                categoria: 'personal',
                estado: 'completada',
                recordatorio_min: 30,
                scope: 'following'
            }
        });
        assert.strictEqual(editFollowingRes.status, 200);
        const editFollowingJson = JSON.parse(editFollowingRes.body);
        assert.strictEqual(editFollowingJson.ok, true);
        assert.strictEqual(editFollowingJson.scope, 'following');
        assert.strictEqual(editFollowingJson.updatedCount, 3);
        assert.deepStrictEqual(editFollowingJson.updatedIds, [day2.id, day3.id, day4.id]);

        const afterFollowing = agendaInserts
            .filter((a) => a.serie_id === createdSeries.serie_id)
            .sort((a, b) => a.id - b.id);
        const [after1, after2, after3, after4] = afterFollowing;

        // Día 1 (anterior) 100% intacto
        assert.strictEqual(after1.fecha, '2026-12-15');
        assert.strictEqual(after1.hora, '09:00');
        assert.strictEqual(after1.bloque, 'manana');
        assert.strictEqual(after1.actividad, 'Rutina de Mañana — Lectura técnica');
        assert.strictEqual(after1.estado, 'todo');
        assert.strictEqual(Number(after1.completada), 0);

        // Días 2, 3 y 4 propagan título, descripción, hora y bloque ('tarde'), conservando sus fechas propias
        assert.deepStrictEqual([after2.fecha, after3.fecha, after4.fecha], ['2026-12-16', '2026-12-17', '2026-12-18']);
        for (const futureRow of [after2, after3, after4]) {
            assert.strictEqual(futureRow.actividad, 'Rutina Actualizada — Enfoque profundo');
            assert.strictEqual(futureRow.hora, '17:30');
            assert.strictEqual(futureRow.bloque, 'tarde');
            assert.strictEqual(Number(futureRow.recordatorio_min), 30);
        }
        // Solo día 2 quedó completada; días 3 y 4 conservan su propio estado ('todo')
        assert.strictEqual(after2.estado, 'done');
        assert.strictEqual(Number(after2.completada), 1);
        assert.strictEqual(after3.estado, 'todo');
        assert.strictEqual(Number(after3.completada), 0);
        assert.strictEqual(after4.estado, 'todo');
        assert.strictEqual(Number(after4.completada), 0);
        assert.strictEqual(reminderStatesMap.has(seededRemKey), false, 'El recordatorio del día 3 debe limpiarse al cambiar la serie');

        // 3. Desplazar fecha del día 2 (+1 día) con scope='following': días 2, 3 y 4 se recorren +1 día; día 1 intacto
        const shiftFollowingRes = await request({
            port,
            method: 'PUT',
            reqPath: `/api/update-agenda/${day2.id}?scope=following`,
            headers: { Cookie: adminCookie },
            body: {
                fecha: '2026-12-17',
                bloque: 'tarde',
                hora: '17:30',
                titulo: 'Rutina Actualizada',
                descripcion: 'Enfoque profundo',
                tipo: 'tarea',
                categoria: 'personal',
                estado: 'todo',
                recordatorio_min: 30
            }
        });
        assert.strictEqual(shiftFollowingRes.status, 200);
        const shiftJson = JSON.parse(shiftFollowingRes.body);
        assert.strictEqual(shiftJson.updatedCount, 3);
        const afterShift = agendaInserts
            .filter((a) => a.serie_id === createdSeries.serie_id)
            .sort((a, b) => a.id - b.id);
        assert.deepStrictEqual(
            afterShift.map((r) => r.fecha),
            ['2026-12-15', '2026-12-17', '2026-12-18', '2026-12-19']
        );

        // 4. scope='previous' y scope='all' devuelven HTTP 400 sin alterar nada
        for (const forbiddenScope of ['previous', 'all']) {
            const badQueryRes = await request({
                port,
                method: 'PUT',
                reqPath: `/api/update-agenda/${day2.id}?scope=${forbiddenScope}`,
                headers: { Cookie: adminCookie },
                body: {
                    fecha: '2026-12-17',
                    bloque: 'tarde',
                    hora: '17:30',
                    titulo: 'Intento Prohibido',
                    tipo: 'tarea',
                    categoria: 'personal'
                }
            });
            assert.strictEqual(badQueryRes.status, 400);
            assert.match(badQueryRes.body, /Past recurring occurrences cannot be edited/i);

            const badBodyRes = await request({
                port,
                method: 'PUT',
                reqPath: `/api/update-agenda/${day2.id}`,
                headers: { Cookie: adminCookie },
                body: {
                    fecha: '2026-12-17',
                    bloque: 'tarde',
                    hora: '17:30',
                    titulo: 'Intento Prohibido',
                    tipo: 'tarea',
                    categoria: 'personal',
                    scope: forbiddenScope
                }
            });
            assert.strictEqual(badBodyRes.status, 400);
        }
        assert.strictEqual(afterShift[0].actividad, 'Rutina de Mañana — Lectura técnica');

        // 5. Editar día 2 con scope='single': solo modifica el día 2; días 1, 3 y 4 permanecen intactos
        const editSingleRes = await request({
            port,
            method: 'PUT',
            reqPath: `/api/update-agenda/${day2.id}`,
            headers: { Cookie: adminCookie },
            body: {
                fecha: '2026-12-17',
                bloque: 'noche',
                hora: '20:15',
                titulo: 'Solo Día 2',
                descripcion: 'Ajuste puntual',
                tipo: 'tarea',
                categoria: 'personal',
                estado: 'todo',
                recordatorio_min: 10,
                scope: 'single'
            }
        });
        assert.strictEqual(editSingleRes.status, 200);
        const editSingleJson = JSON.parse(editSingleRes.body);
        assert.strictEqual(editSingleJson.scope, 'single');
        assert.strictEqual(editSingleJson.updatedCount, 1);

        const afterSingle = agendaInserts
            .filter((a) => a.serie_id === createdSeries.serie_id)
            .sort((a, b) => a.id - b.id);
        assert.strictEqual(afterSingle[0].actividad, 'Rutina de Mañana — Lectura técnica');
        assert.strictEqual(afterSingle[1].actividad, 'Solo Día 2 — Ajuste puntual');
        assert.strictEqual(afterSingle[1].hora, '20:15');
        assert.strictEqual(afterSingle[2].actividad, 'Rutina Actualizada — Enfoque profundo');
        assert.strictEqual(afterSingle[2].hora, '17:30');
        assert.strictEqual(afterSingle[3].actividad, 'Rutina Actualizada — Enfoque profundo');
        assert.strictEqual(afterSingle[3].hora, '17:30');
    });

    it('valida Pre-recordatorio, Pos-recordatorio, intervalo, computeAgendaReminderTimeline y disparo tolerante ntfy (+20s, retry 5xx, no-duplicación, OK/ack, completada y EN/ES)', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        assert.strictEqual(typeof srv.computeAgendaReminderTimeline, 'function');
        assert.strictEqual(typeof srv.runReminderSchedulerTick, 'function');
        assert.strictEqual(typeof srv.zonedDateTimeToUtcMs, 'function');

        // 1. Tests puros de computeAgendaReminderTimeline (Pre+Pos, solo Pre, solo Pos, aviso único y desactivado)
        assert.deepStrictEqual(
            srv.computeAgendaReminderTimeline({
                enabled: true,
                preEnabled: true,
                preDurationMinutes: 15,
                postEnabled: true,
                postDurationMinutes: 20,
                repeatIntervalMinutes: 5
            }),
            [-15, -10, -5, 0, 5, 10, 15, 20]
        );
        assert.deepStrictEqual(
            srv.computeAgendaReminderTimeline({
                enabled: true,
                preEnabled: true,
                preDurationMinutes: 20,
                postEnabled: false,
                postDurationMinutes: 30,
                repeatIntervalMinutes: 10
            }),
            [-20, -10, 0]
        );
        assert.deepStrictEqual(
            srv.computeAgendaReminderTimeline({
                enabled: true,
                preEnabled: false,
                preDurationMinutes: 15,
                postEnabled: true,
                postDurationMinutes: 30,
                repeatIntervalMinutes: 10
            }),
            [0, 10, 20, 30]
        );
        assert.deepStrictEqual(
            srv.computeAgendaReminderTimeline({
                enabled: false,
                preEnabled: true,
                preDurationMinutes: 15,
                postEnabled: true,
                postDurationMinutes: 30,
                repeatIntervalMinutes: 5
            }),
            []
        );
        assert.deepStrictEqual(
            srv.computeAgendaReminderTimeline({
                enabled: true,
                preEnabled: true,
                preDurationMinutes: 15,
                postEnabled: true,
                postDurationMinutes: 25,
                repeatIntervalMinutes: 0
            }),
            [-15, 0, 25]
        );

        // 2. Persistencia y validación de nuevos ajustes en PUT /api/settings y GET /api/settings
        const badIntervalRes = await request({
            port,
            method: 'PUT',
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie },
            body: { agendaRepeatIntervalMinutes: 95 }
        });
        assert.strictEqual(badIntervalRes.status, 400);

        const badPreDurRes = await request({
            port,
            method: 'PUT',
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie },
            body: { preReminderDurationMinutes: 0 }
        });
        assert.strictEqual(badPreDurRes.status, 400);

        const badPostDurRes = await request({
            port,
            method: 'PUT',
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie },
            body: { postReminderDurationMinutes: 300 }
        });
        assert.strictEqual(badPostDurRes.status, 400);

        const saveNewCfgRes = await request({
            port,
            method: 'PUT',
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie },
            body: {
                uiLanguage: 'es',
                timezone: 'America/Monterrey',
                phoneNotificationsEnabled: true,
                ntfyServerUrl: 'https://ntfy.sh',
                ntfyTopic: 'hub_flavio_prepost_26',
                ntfyPriority: 4,
                publicBaseUrl: 'https://hub.example.com',
                ntfyRemindersEnabled: true,
                agendaRemindersEnabled: true,
                agendaNotifyEvents: true,
                agendaNotifyTasks: true,
                agendaRepeatIntervalMinutes: 5,
                preReminderEnabled: true,
                preReminderDurationMinutes: 15,
                postReminderEnabled: true,
                postReminderDurationMinutes: 20,
                moodRemindersEnabled: false,
                sleepReminderEnabled: false,
                autoPostponeOverdueTodoEnabled: false,
                commuteRemindersEnabled: false,
                wordEodReminderEnabled: false,
                englishReminderEnabled: false
            }
        });
        assert.strictEqual(saveNewCfgRes.status, 200);

        const getSavedCfgRes = await request({
            port,
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(getSavedCfgRes.status, 200);
        const loadedCfg = JSON.parse(getSavedCfgRes.body).settings;
        assert.strictEqual(loadedCfg.ntfyRemindersEnabled, true);
        assert.strictEqual(loadedCfg.agendaRepeatIntervalMinutes, 5);
        assert.strictEqual(loadedCfg.preReminderEnabled, true);
        assert.strictEqual(loadedCfg.preReminderDurationMinutes, 15);
        assert.strictEqual(loadedCfg.postReminderEnabled, true);
        assert.strictEqual(loadedCfg.postReminderDurationMinutes, 20);
        assert.ok(loadedCfg.ntfyStatus && loadedCfg.ntfyStatus.configured === true);

        // 3. Ejecución real del scheduler con ventana tolerante (+20s después del minuto exacto), emojis/acentos en JSON, retry 5xx y parada en OK/completada
        const backupAgenda = [...agendaInserts];
        const backupStates = new Map(reminderStatesMap);
        const originalFetch = globalThis.fetch;
        const ntfyCalls = [];
        let failNextWith503 = false;

        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://ntfy.sh')) {
                ntfyCalls.push({ url, options });
                if (failNextWith503) {
                    failNextWith503 = false;
                    return { ok: false, status: 503, text: async () => 'upstream temporary error' };
                }
                return { ok: true, status: 200, text: async () => '{"id":"ntfy_step_ok"}' };
            }
            return { ok: true, status: 200, text: async () => '{}' };
        };

        try {
            agendaInserts.length = 0;
            reminderStatesMap.clear();

            const targetDate = '2026-11-25';
            const createTask1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'ntfy-step-task-1' },
                body: {
                    fecha: targetDate,
                    bloque: 'manana',
                    hora: '10:00',
                    titulo: 'Revisión de tesis 🚀 con acentos áéíóú ñ',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'todo'
                }
            });
            assert.strictEqual(createTask1.status, 201);
            const task1Id = JSON.parse(createTask1.body).item.id;

            // Tick a las 09:45:20 (+20 segundos desfasado del minuto exacto -15) + simular fallo 503 inicial para probar retry
            failNextWith503 = true;
            const tMinus15Plus20s = new Date(srv.zonedDateTimeToUtcMs(targetDate, '09:45', 'America/Monterrey', 20));
            await srv.runReminderSchedulerTick({ nowDate: tMinus15Plus20s, bypassSlotCheck: true });

            assert.strictEqual(ntfyCalls.length, 2, 'Debe reintentar 1 vez ante HTTP 503 y entregar la notificación');
            const prePayload = JSON.parse(ntfyCalls[1].options.body);
            assert.strictEqual(ntfyCalls[1].url, 'https://ntfy.sh/');
            assert.strictEqual(ntfyCalls[1].options.headers['Content-Type'], 'application/json');
            for (const [hKey, hVal] of Object.entries(ntfyCalls[1].options.headers)) {
                for (let idx = 0; idx < String(hVal).length; idx++) {
                    assert.ok(String(hVal).charCodeAt(idx) <= 127, `Header ${hKey} debe ser ASCII puro sin emojis crudos`);
                }
            }
            assert.strictEqual(prePayload.topic, 'hub_flavio_prepost_26');
            assert.ok(prePayload.message.startsWith('En 15 min: Revisión de tesis 🚀'), `Mensaje inesperado: ${prePayload.message}`);
            assert.deepStrictEqual(prePayload.actions.map((a) => a.label), ['Empezar', 'Posponer 15m', 'Skipear']);

            // Segundo tick en el mismo paso (09:46:10) -> NO debe duplicar envío del paso -15
            const tMinus14 = new Date(srv.zonedDateTimeToUtcMs(targetDate, '09:46', 'America/Monterrey', 10));
            await srv.runReminderSchedulerTick({ nowDate: tMinus14, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 2, 'Nunca debe enviar dos veces el mismo paso (-15)');

            // Tick en hora exacta +25s (10:00:25) -> dispara paso 0 (¡Es hora!)
            const tZeroPlus25s = new Date(srv.zonedDateTimeToUtcMs(targetDate, '10:00', 'America/Monterrey', 25));
            await srv.runReminderSchedulerTick({ nowDate: tZeroPlus25s, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 3);
            const zeroPayload = JSON.parse(ntfyCalls[2].options.body);
            assert.ok(zeroPayload.message.startsWith('¡Es hora! Revisión de tesis 🚀'), `Mensaje hora exacta inesperado: ${zeroPayload.message}`);

            // Cambiar idioma a EN y evaluar en ventana Pos (+10 min y 20s -> 10:10:20)
            const patchEn = await request({
                port,
                method: 'PATCH',
                reqPath: '/api/settings/language',
                headers: { Cookie: adminCookie },
                body: { uiLanguage: 'en' }
            });
            assert.strictEqual(patchEn.status, 200);

            const tPlus10Plus20s = new Date(srv.zonedDateTimeToUtcMs(targetDate, '10:10', 'America/Monterrey', 20));
            await srv.runReminderSchedulerTick({ nowDate: tPlus10Plus20s, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 4);
            const postEnPayload = JSON.parse(ntfyCalls[3].options.body);
            assert.ok(postEnPayload.title.includes('[Personal Task]'), `Título EN inesperado: ${postEnPayload.title}`);
            assert.ok(postEnPayload.message.startsWith('10 min overdue: Revisión de tesis 🚀'), `Mensaje pos EN inesperado: ${postEnPayload.message}`);

            // Verificar endpoint de diagnóstico GET /api/reminders/ntfy-status
            const ntfyDiagRes = await request({
                port,
                reqPath: '/api/reminders/ntfy-status',
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(ntfyDiagRes.status, 200);
            const ntfyDiag = JSON.parse(ntfyDiagRes.body).ntfyStatus;
            assert.strictEqual(ntfyDiag.configured, true);
            assert.strictEqual(ntfyDiag.enabled, true);
            assert.strictEqual(ntfyDiag.lastStatusCode, 200);
            assert.strictEqual(ntfyDiag.lastError, null);
            assert.ok(ntfyDiag.lastSuccessAt);

            // Pulsar botón Skipear desde ntfy (o confirmar OK vía /api/reminders/ack) -> detiene inmediatamente futuros pasos (+15, +20)
            const skipActionObj = postEnPayload.actions.find((a) => a.label === 'Skip' || a.label === 'Skipear');
            assert.ok(skipActionObj, 'Debe incluir acción Skip firmada en ntfy para todo');
            const ackHttpRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/ack',
                headers: { Cookie: adminCookie },
                body: { key: `agenda:${task1Id}:${targetDate}`, ackKey: `agenda:${task1Id}:${targetDate}`, type: 'agenda' }
            });
            assert.strictEqual(ackHttpRes.status, 200);
            assert.strictEqual(JSON.parse(ackHttpRes.body).action, 'acknowledged');

            const tPlus15 = new Date(srv.zonedDateTimeToUtcMs(targetDate, '10:15', 'America/Monterrey', 15));
            await srv.runReminderSchedulerTick({ nowDate: tPlus15, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 4, 'Tras presionar OK no debe enviar ningún pos-recordatorio adicional');

            // 4. Segunda tarea: verificar que marcar completada detiene los recordatorios y que al superar postDurationMinutes ya no notifica
            const createTask2 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'ntfy-step-task-2' },
                body: {
                    fecha: targetDate,
                    bloque: 'tarde',
                    hora: '14:00',
                    titulo: 'Entregar reporte final',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'todo'
                }
            });
            assert.strictEqual(createTask2.status, 201);
            const task2Id = JSON.parse(createTask2.body).item.id;

            // Fuera de postDuration (14:25 > 14:00 + 20m) -> 0 envíos
            const tPastPostWindow = new Date(srv.zonedDateTimeToUtcMs(targetDate, '14:25', 'America/Monterrey', 10));
            await srv.runReminderSchedulerTick({ nowDate: tPastPostWindow, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 4, 'No debe enviar recordatorios después de eventStartMs + postDurationMs');

            // Disparo en pre-ventana (13:55:10) -> envía 1 aviso, luego marcar completada -> detiene a las 14:00
            const t2Pre = new Date(srv.zonedDateTimeToUtcMs(targetDate, '13:55', 'America/Monterrey', 10));
            await srv.runReminderSchedulerTick({ nowDate: t2Pre, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 5);

            const completeT2 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${task2Id}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done' }
            });
            assert.strictEqual(completeT2.status, 200);

            const t2Zero = new Date(srv.zonedDateTimeToUtcMs(targetDate, '14:00', 'America/Monterrey', 15));
            await srv.runReminderSchedulerTick({ nowDate: t2Zero, bypassSlotCheck: true });
            assert.strictEqual(ntfyCalls.length, 5, 'Al marcar la tarea como completada no debe volver a notificar');

            // Verificar que el lock distribuido pdh_reminder_scheduler se liberó siempre en finally
            assert.strictEqual(activeAdvisoryLocks.has('pdh_reminder_scheduler'), false);
        } finally {
            globalThis.fetch = originalFetch;
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('valida duración opcional, bloqueo estricto 409 de empalmes (Personal/Universidad), aviso ntfy de fin de duración y posponer en cascada del mismo día', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        assert.strictEqual(typeof srv.findAgendaTimeConflict, 'function');
        assert.strictEqual(typeof srv.computeSameDayCascadePostpone, 'function');

        const backupAgenda = [...agendaInserts];
        const backupStates = new Map(reminderStatesMap);
        const originalFetch = globalThis.fetch;
        const ntfyEndCalls = [];

        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://ntfy.sh')) {
                ntfyEndCalls.push({ url, options });
                return { ok: true, status: 200, text: async () => '{"id":"ntfy_end_ok"}' };
            }
            return { ok: true, status: 200, text: async () => '{}' };
        };

        try {
            agendaInserts.length = 0;
            reminderStatesMap.clear();

            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    uiLanguage: 'es',
                    timezone: 'America/Monterrey',
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'hub_flavio_dur_99',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://hub.example.com',
                    ntfyRemindersEnabled: true,
                    agendaRemindersEnabled: true,
                    agendaNotifyEvents: true,
                    agendaNotifyTasks: true,
                    moodRemindersEnabled: false,
                    sleepReminderEnabled: false,
                    autoPostponeOverdueTodoEnabled: false,
                    commuteRemindersEnabled: false,
                    wordEodReminderEnabled: false,
                    englishReminderEnabled: false
                }
            });

            // 1. Duración opcional y bloqueo estricto de empalmes entre Personal y Universidad
            const conflictDate = '2026-12-21';

            const invalidDurRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: conflictDate,
                    bloque: 'manana',
                    hora: '08:00',
                    titulo: 'Duración inválida',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 3
                }
            });
            assert.strictEqual(invalidDurRes.status, 400);

            // Crear actividad Personal 10:00 con duracion_min: 60 (10:00–11:00) -> 201
            const createPersonal60 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-conflict-p60' },
                body: {
                    fecha: conflictDate,
                    bloque: 'manana',
                    hora: '10:00',
                    titulo: 'Estudio Intensivo',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 60
                }
            });
            assert.strictEqual(createPersonal60.status, 201);
            const p60Json = JSON.parse(createPersonal60.body);
            assert.strictEqual(p60Json.item.duracion_min, 60);
            assert.strictEqual(p60Json.item.endHora, '11:00');

            // Intentar crear actividad Universidad a las 10:00 (inicio exacto) -> HTTP 409
            const clash1000 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-conflict-u1000' },
                body: {
                    fecha: conflictDate,
                    bloque: 'escuela',
                    hora: '10:00',
                    titulo: 'Corregir RFP',
                    tipo: 'tarea',
                    categoria: 'universidad'
                }
            });
            assert.strictEqual(clash1000.status, 409);
            const clash1000Body = JSON.parse(clash1000.body);
            assert.strictEqual(clash1000Body.code, 'AGENDA_TIME_CONFLICT');
            assert.ok(clash1000Body.error.includes('Estudio Intensivo'));

            // Intentar crear actividad Universidad a las 10:30 (dentro del rango 10:00–11:00) -> HTTP 409
            const clash1030 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-conflict-u1030' },
                body: {
                    fecha: conflictDate,
                    bloque: 'escuela',
                    hora: '10:30',
                    titulo: 'Junta Scrum',
                    tipo: 'evento',
                    categoria: 'universidad',
                    duracion_min: 30
                }
            });
            assert.strictEqual(clash1030.status, 409);
            assert.strictEqual(JSON.parse(clash1030.body).code, 'AGENDA_TIME_CONFLICT');

            // Crear dos actividades sin duración a la misma hora 14:00 (Personal y Universidad) -> la 2da devuelve HTTP 409
            const createNoDur1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-nodur-p1400' },
                body: {
                    fecha: conflictDate,
                    bloque: 'tarde',
                    hora: '14:00',
                    titulo: 'Llamada rápida',
                    tipo: 'tarea',
                    categoria: 'personal'
                }
            });
            assert.strictEqual(createNoDur1.status, 201);

            const clashNoDur2 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-nodur-u1400' },
                body: {
                    fecha: conflictDate,
                    bloque: 'escuela',
                    hora: '14:00',
                    titulo: 'Subir tarea PDF',
                    tipo: 'tarea',
                    categoria: 'universidad'
                }
            });
            assert.strictEqual(clashNoDur2.status, 409);
            assert.strictEqual(JSON.parse(clashNoDur2.body).code, 'AGENDA_TIME_CONFLICT');

            // Crear actividad Universidad justo a las 11:00 (al terminar [10:00, 11:00)) -> HTTP 201 permitido
            const okAt1100 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-ok-u1100' },
                body: {
                    fecha: conflictDate,
                    bloque: 'escuela',
                    hora: '11:00',
                    titulo: 'Laboratorio Redes',
                    tipo: 'evento',
                    categoria: 'universidad',
                    duracion_min: 45
                }
            });
            assert.strictEqual(okAt1100.status, 201);
            const getAgendaCheck = JSON.parse((await request({
                port,
                reqPath: `/api/get-agenda?begin=${conflictDate}&end=${conflictDate}`,
                headers: { Cookie: adminCookie }
            })).body);
            assert.strictEqual(getAgendaCheck.find((x) => x.id === JSON.parse(okAt1100.body).item.id)?.duracion_min, 45);

            // 2. Notificación automática de fin de duración («¿Ya terminaste?» / «Time's up»)
            const endAlertDate = '2027-02-10';
            const createDur45 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-end-alert-45' },
                body: {
                    fecha: endAlertDate,
                    bloque: 'escuela',
                    hora: '09:00',
                    titulo: 'Práctica Kubernetes',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    estado: 'in_progress',
                    duracion_min: 45
                }
            });
            assert.strictEqual(createDur45.status, 201);
            const dur45Id = JSON.parse(createDur45.body).item.id;
            const dur45Row = agendaInserts.find((x) => x.id === dur45Id);
            if (dur45Row) {
                dur45Row.en_progreso_desde = new Date(srv.zonedDateTimeToUtcMs(endAlertDate, '09:00', 'America/Monterrey', 0)).toISOString();
            }

            ntfyEndCalls.length = 0;
            // Evaluar a las 09:45:15 (justo al terminar los 45 min, en Español)
            const tEndEs = new Date(srv.zonedDateTimeToUtcMs(endAlertDate, '09:45', 'America/Monterrey', 15));
            await srv.runReminderSchedulerTick({ nowDate: tEndEs, bypassSlotCheck: true });

            assert.strictEqual(ntfyEndCalls.length, 1, 'Debe enviar notificación de fin de duración al cumplirse start + 45m');
            const endPushEs = JSON.parse(ntfyEndCalls[0].options.body);
            assert.strictEqual(endPushEs.title, '⏱️ Tiempo terminado: Práctica Kubernetes');
            assert.ok(endPushEs.message.includes('09:00–09:45 (45 min)'));
            assert.ok(endPushEs.message.includes('¿Ya terminaste esta actividad?'));

            // Presionar OK (ack) detiene repetición del mismo fin de duración
            const okEndAction = endPushEs.actions.find((a) => a.label === 'OK');
            assert.ok(okEndAction);
            const okEndUrl = new URL(okEndAction.url);
            const ackEndRes = await request({
                port,
                method: 'POST',
                reqPath: `${okEndUrl.pathname}${okEndUrl.search}`
            });
            assert.strictEqual(ackEndRes.status, 200);

            const tEndEsRetry = new Date(srv.zonedDateTimeToUtcMs(endAlertDate, '09:50', 'America/Monterrey', 10));
            await srv.runReminderSchedulerTick({ nowDate: tEndEsRetry, bypassSlotCheck: true });
            assert.strictEqual(ntfyEndCalls.length, 1, 'No debe repetir aviso de fin de duración tras presionar OK');

            // Acción rápida "Marcar completada" desde el aviso de fin de duración funciona de extremo a extremo
            const completeEndAction = endPushEs.actions.find((a) => a.label.includes('Completar') || a.label.includes('completada') || a.url.includes('action=complete'));
            assert.ok(completeEndAction);
            const completeEndUrl = new URL(completeEndAction.url);
            const completeEndRes = await request({
                port,
                method: 'POST',
                reqPath: `${completeEndUrl.pathname}${completeEndUrl.search}`
            });
            assert.strictEqual(completeEndRes.status, 200);
            assert.strictEqual(agendaInserts.find((x) => x.id === dur45Id)?.estado, 'done');

            // Verificar en Inglés (pendiente / todo) y que NO dispare si ya está completada
            await request({
                port,
                method: 'PATCH',
                reqPath: '/api/settings/language',
                headers: { Cookie: adminCookie },
                body: { uiLanguage: 'en' }
            });

            const createTodo45 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-end-todo-en' },
                body: {
                    fecha: endAlertDate,
                    bloque: 'tarde',
                    hora: '13:00',
                    titulo: 'Write Architecture RFC',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'todo',
                    duracion_min: 45
                }
            });
            assert.strictEqual(createTodo45.status, 201);

            const createDone45 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'dur-end-done-en' },
                body: {
                    fecha: endAlertDate,
                    bloque: 'tarde',
                    hora: '15:00',
                    titulo: 'Already Finished Lab',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    estado: 'done',
                    duracion_min: 45
                }
            });
            assert.strictEqual(createDone45.status, 201);

            const tEndEnTodo = new Date(srv.zonedDateTimeToUtcMs(endAlertDate, '13:45', 'America/Monterrey', 20));
            await srv.runReminderSchedulerTick({ nowDate: tEndEnTodo, bypassSlotCheck: true });
            assert.strictEqual(ntfyEndCalls.length, 2);
            const endPushEn = JSON.parse(ntfyEndCalls[1].options.body);
            assert.strictEqual(endPushEn.title, "⏱️ Time's up: Write Architecture RFC");
            assert.ok(endPushEn.message.includes('Your 13:00–13:45 (45 min) block has ended. Did you finish this activity?'));

            const tEndEnDone = new Date(srv.zonedDateTimeToUtcMs(endAlertDate, '15:45', 'America/Monterrey', 20));
            await srv.runReminderSchedulerTick({ nowDate: tEndEnDone, bypassSlotCheck: true });
            assert.strictEqual(ntfyEndCalls.length, 2, 'No debe disparar aviso de fin de duración si la actividad ya está completada');

            // Cleanup dur45Id unused warning
            assert.ok(dur45Id > 0);

            // 3. Desplazamiento en cascada de actividades posteriores SOLO del mismo periodo al posponer
            assert.strictEqual(typeof srv.resolveAgendaCascadePeriod, 'function');
            assert.strictEqual(srv.resolveAgendaCascadePeriod({ categoria: 'personal', bloque: 'manana', hora: '09:00' }), 'manana');
            assert.strictEqual(srv.resolveAgendaCascadePeriod({ categoria: 'personal', bloque: 'tarde', hora: '14:00' }), 'tarde');
            assert.strictEqual(srv.resolveAgendaCascadePeriod({ categoria: 'personal', bloque: 'noche', hora: '20:00' }), 'noche');
            assert.strictEqual(srv.resolveAgendaCascadePeriod({ categoria: 'universidad', bloque: 'escuela', hora: '11:00' }), 'universidad');
            assert.strictEqual(srv.resolveAgendaCascadePeriod({ bloque: 'escuela', hora: '08:00' }), 'universidad');

            const cascadeDate = '2028-05-15';

            // Actividad previa (08:00, manana) y actividad completada (09:15, manana) -> NO deben moverse
            const createPrev = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-prev' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '08:00',
                    titulo: 'Desayuno previo',
                    tipo: 'evento',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createPrev.status, 201);
            const prevId = JSON.parse(createPrev.body).item.id;

            const createDoneFixed = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-done-fixed' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '09:15',
                    titulo: 'Trámite ya completado',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'done',
                    duracion_min: 10
                }
            });
            assert.strictEqual(createDoneFixed.status, 201);
            const doneFixedId = JSON.parse(createDoneFixed.body).item.id;

            // Crear actividades en distintos periodos del mismo día:
            // manana: M1 (09:00, 15m), M2 (10:00, 15m)
            // universidad: U1 (11:00, 30m), U2 (12:00, 30m)
            // tarde: T1 (14:00, 45m)
            // noche: N1 (20:00, sin duración)
            const resM1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-M1' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '09:00',
                    titulo: 'Actividad Mañana 1',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 15
                }
            });
            const resM2 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-M2' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '10:00',
                    titulo: 'Actividad Mañana 2',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 15
                }
            });
            const resU1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-U1' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'escuela',
                    hora: '11:00',
                    titulo: 'Actividad Uni 1',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    materia_nombre: 'Ingeniería de Software',
                    duracion_min: 30
                }
            });
            const resU2 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-U2' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'escuela',
                    hora: '12:00',
                    titulo: 'Actividad Uni 2',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    materia_nombre: 'Compiladores',
                    duracion_min: 30
                }
            });
            const resT1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-T1' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'tarde',
                    hora: '14:00',
                    titulo: 'Actividad Tarde 1',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 45
                }
            });
            const resN1 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'cascade-N1' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'noche',
                    hora: '20:00',
                    titulo: 'Actividad Noche 1',
                    tipo: 'tarea',
                    categoria: 'personal'
                }
            });
            assert.strictEqual(resM1.status, 201);
            assert.strictEqual(resM2.status, 201);
            assert.strictEqual(resU1.status, 201);
            assert.strictEqual(resU2.status, 201);
            assert.strictEqual(resT1.status, 201);
            assert.strictEqual(resN1.status, 201);
            const idM1 = JSON.parse(resM1.body).item.id;
            const idM2 = JSON.parse(resM2.body).item.id;
            const idU1 = JSON.parse(resU1.body).item.id;
            const idU2 = JSON.parse(resU2.body).item.id;
            const idT1 = JSON.parse(resT1.body).item.id;
            const idN1 = JSON.parse(resN1.body).item.id;

            // 3a. Posponer M1 (manana, 09:00–09:15) +30 min vía PATCH /api/postpone-agenda/:id -> 09:30–09:45
            // Como M2 está en 10:00–10:15 y NO hay colisión, M2 NO debe moverse (cascadedCount === 0)
            const postM1Res = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${idM1}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 30 }
            });
            assert.strictEqual(postM1Res.status, 200);
            const postM1Json = JSON.parse(postM1Res.body);
            assert.strictEqual(postM1Json.hora, '09:30');
            assert.strictEqual(postM1Json.cascadedCount, 0);

            assert.strictEqual(agendaInserts.find((x) => x.id === idM1).hora, '09:30');
            assert.strictEqual(agendaInserts.find((x) => x.id === idM2).hora, '10:00', 'M2 a las 10:00 no choca con M1 (09:30-09:45) y no debe moverse');
            assert.strictEqual(agendaInserts.find((x) => x.id === idU1).hora, '11:00', 'Universidad 11:00 no debe moverse al posponer mañana');
            assert.strictEqual(agendaInserts.find((x) => x.id === idU2).hora, '12:00', 'Universidad 12:00 no debe moverse al posponer mañana');
            assert.strictEqual(agendaInserts.find((x) => x.id === idT1).hora, '14:00', 'Tarde 14:00 no debe moverse al posponer mañana');
            assert.strictEqual(agendaInserts.find((x) => x.id === idN1).hora, '20:00', 'Noche 20:00 no debe moverse al posponer mañana');
            assert.strictEqual(agendaInserts.find((x) => x.id === prevId).hora, '08:00', 'Actividad previa no debe modificarse');
            assert.strictEqual(agendaInserts.find((x) => x.id === doneFixedId).hora, '09:15', 'Actividad completada no debe modificarse');

            // 3b. Posponer M1 +30 min vía POST /api/reminders/snooze -> 10:00–10:15 (ahora SÍ choca con M2 10:00–10:15 -> M2=10:15; otros periodos intactos)
            const snoozeM1Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: {
                    key: `agenda:${idM1}:${cascadeDate}:s0`,
                    action: 'snooze',
                    minutes: 30,
                    type: 'agenda',
                    refId: idM1,
                    title: '[Personal Task] 09:30',
                    message: 'Actividad Mañana 1'
                }
            });
            assert.strictEqual(snoozeM1Res.status, 200);
            const snoozeM1Json = JSON.parse(snoozeM1Res.body);
            assert.strictEqual(snoozeM1Json.newHora, '10:00');
            assert.strictEqual(snoozeM1Json.cascadedCount, 1);
            assert.strictEqual(agendaInserts.find((x) => x.id === idM1).hora, '10:00');
            assert.strictEqual(agendaInserts.find((x) => x.id === idM2).hora, '10:15');
            assert.strictEqual(agendaInserts.find((x) => x.id === idU1).hora, '11:00');
            assert.strictEqual(agendaInserts.find((x) => x.id === idT1).hora, '14:00');
            assert.strictEqual(agendaInserts.find((x) => x.id === idN1).hora, '20:00');

            // 3c. Posponer U1 (universidad, 11:00–11:30) +30 min -> 11:30–12:00 (toca justo inicio de U2 12:00–12:30 sin empalme -> U2=12:00, cascadedCount === 0)
            const postU1Res = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${idU1}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 30 }
            });
            assert.strictEqual(postU1Res.status, 200);
            const postU1Json = JSON.parse(postU1Res.body);
            assert.strictEqual(postU1Json.hora, '11:30');
            assert.strictEqual(postU1Json.bloque, 'escuela');
            assert.strictEqual(postU1Json.cascadedCount, 0);

            const itemU1After = agendaInserts.find((x) => x.id === idU1);
            const itemU2After = agendaInserts.find((x) => x.id === idU2);
            assert.strictEqual(itemU1After.hora, '11:30');
            assert.strictEqual(itemU1After.categoria, 'universidad');
            assert.strictEqual(itemU1After.bloque, 'escuela');
            assert.strictEqual(itemU1After.materia_nombre, 'Ingeniería de Software');
            assert.strictEqual(itemU2After.hora, '12:00');
            assert.strictEqual(itemU2After.categoria, 'universidad');
            assert.strictEqual(itemU2After.bloque, 'escuela');
            assert.strictEqual(agendaInserts.find((x) => x.id === idM1).hora, '10:00');
            assert.strictEqual(agendaInserts.find((x) => x.id === idM2).hora, '10:15');
            assert.strictEqual(agendaInserts.find((x) => x.id === idT1).hora, '14:00');
            assert.strictEqual(agendaInserts.find((x) => x.id === idN1).hora, '20:00');

            // 3d. Mover U2 a 13:00–13:30 (sin choque) y hacer snooze sobre U1 +105 min -> 13:15–13:45
            // Choca con U2 (13:00–13:30), recorre U2 a 13:45 que choca con T1 (14:00–14:45 fijo) -> U2 salta a 14:45 sin mover T1
            const postU2Res = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${idU2}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 60 }
            });
            assert.strictEqual(postU2Res.status, 200);
            assert.strictEqual(JSON.parse(postU2Res.body).hora, '13:00');

            const snoozeU1Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: {
                    key: `agenda:${idU1}:${cascadeDate}:s0`,
                    action: 'snooze',
                    minutes: 105,
                    type: 'agenda',
                    refId: idU1,
                    title: '[University Task] 11:30',
                    message: 'Actividad Uni 1'
                }
            });
            assert.strictEqual(snoozeU1Res.status, 200);
            const snoozeU1Json = JSON.parse(snoozeU1Res.body);
            assert.strictEqual(snoozeU1Json.newHora, '13:15');
            assert.strictEqual(snoozeU1Json.cascadedCount, 1);
            assert.strictEqual(agendaInserts.find((x) => x.id === idU1).hora, '13:15');
            assert.strictEqual(agendaInserts.find((x) => x.id === idU2).hora, '14:45', 'Debe saltar el bloque ocupado de tarde (14:00-14:45) sin empalmarse');
            assert.strictEqual(agendaInserts.find((x) => x.id === idT1).hora, '14:00', 'La tarea fija de tarde no debe moverse');
            assert.strictEqual(agendaInserts.find((x) => x.id === idN1).hora, '20:00', 'La tarea fija de noche no debe moverse');
        } finally {
            globalThis.fetch = originalFetch;
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('normaliza sequence_id en ntfy (buildNtfySequenceId), preserva ackKey con dos puntos en acciones OK y reintenta sin sequence_id ante HTTP 400 (40049)', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        assert.strictEqual(typeof srv.buildNtfySequenceId, 'function');
        assert.strictEqual(typeof srv.sendPhonePushViaNtfy, 'function');
        assert.strictEqual(typeof srv.getNtfyDiagnosticsSnapshot, 'function');

        // 1. Pruebas unitarias exhaustivas de buildNtfySequenceId
        const seqRegex = /^[a-z0-9-]{1,64}$/;
        const realKeys = [
            'agenda:42:2026-11-30',
            'agenda-end:42:2026-11-30:10:00:60',
            'class:sem_2026_ago_dic_super_largo:SCC1019_prog_logica_funcional_gpo_a:2026-11-30',
            'class:sem_2026_ago_dic_super_largo:SCC1019_prog_logica_funcional_gpo_a:2026-12-01',
            'residencias:2026-11-30:08:00',
            'work:2026-11-30:09:00',
            'agenda:99:2026-11-30 / revisión áéíóú ñ'
        ];

        const generatedIds = new Set();
        for (const rawKey of realKeys) {
            const seq1 = srv.buildNtfySequenceId(rawKey);
            const seq2 = srv.buildNtfySequenceId(rawKey);
            assert.strictEqual(typeof seq1, 'string');
            assert.strictEqual(seq1, seq2, `Debe ser 100% determinista para ${rawKey}`);
            assert.match(seq1, seqRegex, `sequence_id inválido para ${rawKey}: ${seq1}`);
            assert.strictEqual(seq1.includes(':'), false, 'Nunca debe contener dos puntos (:)');
            assert.ok(seq1.length >= 1 && seq1.length <= 64, `Longitud fuera de rango: ${seq1.length}`);
            assert.strictEqual(seq1.startsWith('-'), false);
            assert.strictEqual(seq1.endsWith('-'), false);
            assert.strictEqual(generatedIds.has(seq1), false, `No debe haber colisiones entre claves distintas (${rawKey})`);
            generatedIds.add(seq1);
        }
        assert.ok(srv.buildNtfySequenceId('agenda:42:2026-11-30').startsWith('pdh-agenda-42-2026-11-30-'));

        for (const invalidVal of ['', '   ', null, undefined, false, true, {}, [], NaN]) {
            assert.strictEqual(srv.buildNtfySequenceId(invalidVal), null);
        }

        // 2. Integración en sendPhonePushViaNtfy (Agenda y Clase/Maps) + preservación de ackKey original + fallback 40049
        const originalFetch = globalThis.fetch;
        const backupStates = new Map(reminderStatesMap);
        const capturedBodies = [];
        let mode = 'ok';

        globalThis.fetch = async (_url, options) => {
            const parsed = JSON.parse(options.body);
            capturedBodies.push(parsed);
            if (mode === 'fail_hard_400') {
                return {
                    ok: false,
                    status: 400,
                    text: async () => '{"code":40002,"http":400,"error":"bad request"}'
                };
            }
            if (mode === 'fail_40049_once') {
                mode = 'ok';
                return {
                    ok: false,
                    status: 400,
                    text: async () => '{"code":40049,"http":400,"error":"invalid request: sequence ID invalid","link":"https://ntfy.sh/docs/publish/#updating-deleting-notifications"}'
                };
            }
            return { ok: true, status: 200, text: async () => '{"id":"ntfy_seq_ok"}' };
        };

        const testSettings = {
            uiLanguage: 'es',
            phoneNotificationsEnabled: true,
            ntfyServerUrl: 'https://ntfy.sh',
            ntfyTopic: 'hub_flavio_seq_test',
            ntfyPriority: 4,
            ntfyRemindersEnabled: true
        };

        try {
            // 2a. Provocar error previo en diagnóstico y confirmar que el siguiente 2xx limpia lastError a null
            mode = 'fail_hard_400';
            await assert.rejects(
                () => srv.sendPhonePushViaNtfy({
                    settings: testSettings,
                    reminder: { type: 'test', title: 'Test fail', message: 'fail' },
                    baseUrl: 'https://hub.example.com',
                    userId: 1
                }),
                /HTTP 400/
            );
            assert.ok(srv.getNtfyDiagnosticsSnapshot(1, testSettings).lastError, 'Debe registrar el error tras un fallo');

            // 2b. Alerta de Agenda: sequence_id normalizado, ackKey original con ':' intacto en acción OK
            mode = 'ok';
            capturedBodies.length = 0;
            const agendaOriginalAckKey = 'agenda:42:2026-11-30';
            const agendaRes = await srv.sendPhonePushViaNtfy({
                settings: testSettings,
                reminder: {
                    key: `${agendaOriginalAckKey}:s0`,
                    ackKey: agendaOriginalAckKey,
                    type: 'agenda',
                    refId: 42,
                    canSnooze: true,
                    canComplete: true,
                    title: '[Tarea Personal] 10:00',
                    message: '¡Es hora! Estudiar',
                    targetView: 'agenda',
                    targetDate: '2026-11-30'
                },
                baseUrl: 'https://hub.example.com',
                userId: 1
            });
            assert.strictEqual(agendaRes.sent, true);
            assert.strictEqual(capturedBodies.length, 1);
            const agendaPayload = capturedBodies[0];
            assert.match(agendaPayload.sequence_id, seqRegex);
            assert.strictEqual(agendaPayload.sequence_id, srv.buildNtfySequenceId(agendaOriginalAckKey));

            const agendaOkAction = agendaPayload.actions.find((a) => a.label === 'OK');
            assert.ok(agendaOkAction);
            const agendaOkBody = JSON.parse(agendaOkAction.body);
            const agendaOkUrl = new URL(agendaOkAction.url);
            assert.strictEqual(agendaOkBody.key, agendaOriginalAckKey, 'ackPayload.key debe conservar el ackKey original con ":"');
            assert.strictEqual(agendaOkUrl.searchParams.get('key'), agendaOriginalAckKey, 'query key debe conservar el ackKey original con ":"');

            // Confirmar que el diagnóstico se limpió automáticamente tras el 200 OK
            const cleanedDiag = srv.getNtfyDiagnosticsSnapshot(1, testSettings);
            assert.strictEqual(cleanedDiag.lastStatusCode, 200);
            assert.strictEqual(cleanedDiag.lastError, null);

            // Verificar que el botón OK firmado sigue funcionando contra /api/reminders/action
            const agendaAckHttp = await request({
                port,
                method: 'POST',
                reqPath: `${agendaOkUrl.pathname}${agendaOkUrl.search}`
            });
            assert.strictEqual(agendaAckHttp.status, 200);
            assert.strictEqual(JSON.parse(agendaAckHttp.body).action, 'acknowledged');

            // 2c. Alerta de Clase/Maps: sequence_id normalizado (<64 chars, sin ':') y ackKey original intacto
            capturedBodies.length = 0;
            const classOriginalAckKey = 'class:sem_2026_ago_dic_super_largo:SCC1019_prog_logica_funcional_gpo_a:2026-11-30';
            const classRes = await srv.sendPhonePushViaNtfy({
                settings: testSettings,
                reminder: {
                    key: `${classOriginalAckKey}:m30`,
                    ackKey: classOriginalAckKey,
                    seriesKey: classOriginalAckKey,
                    type: 'class',
                    title: 'Salida hacia clase',
                    message: 'Tráfico moderado (25 min)',
                    mapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=TecNM',
                    targetView: 'universidad'
                },
                baseUrl: 'https://hub.example.com',
                userId: 1
            });
            assert.strictEqual(classRes.sent, true);
            assert.strictEqual(capturedBodies.length, 1);
            const classPayload = capturedBodies[0];
            assert.match(classPayload.sequence_id, seqRegex);
            assert.strictEqual(classPayload.sequence_id, srv.buildNtfySequenceId(classOriginalAckKey));
            const classOkAction = classPayload.actions.find((a) => a.label === 'OK');
            assert.ok(classOkAction);
            assert.strictEqual(JSON.parse(classOkAction.body).key, classOriginalAckKey);
            assert.strictEqual(new URL(classOkAction.url).searchParams.get('key'), classOriginalAckKey);

            // 2d. Fallback automático ante HTTP 400 con code 40049 ("sequence ID invalid"): reintenta 1 vez omitiendo sequence_id
            capturedBodies.length = 0;
            mode = 'fail_40049_once';
            const fallbackRes = await srv.sendPhonePushViaNtfy({
                settings: testSettings,
                reminder: {
                    key: 'residencias:2026-11-30:08:00:m20',
                    ackKey: 'residencias:2026-11-30:08:00',
                    type: 'residencias',
                    title: 'Salida a Residencias',
                    message: 'Sal en 5 min'
                },
                baseUrl: 'https://hub.example.com',
                userId: 1
            });
            assert.strictEqual(fallbackRes.sent, true);
            assert.strictEqual(fallbackRes.attempts, 2);
            assert.strictEqual(capturedBodies.length, 2, 'Debe realizar exactamente 2 intentos al recibir 40049');
            assert.match(capturedBodies[0].sequence_id, seqRegex, 'El 1er intento incluye sequence_id');
            assert.strictEqual('sequence_id' in capturedBodies[1], false, 'El 2do intento debe omitir sequence_id');
            assert.strictEqual(srv.getNtfyDiagnosticsSnapshot(1, testSettings).lastError, null);
        } finally {
            globalThis.fetch = originalFetch;
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('módulo workout: RBAC, configuración de horarios variables, ciclo completo, skip y conflicto bidireccional con Agenda', async () => {
        const backupAgenda = [...agendaInserts];
        const backupWorkout = [...workoutInserts];
        const backupStates = new Map(reminderStatesMap);
        const origSettingsRes = await request({ port, reqPath: '/api/settings', headers: { Cookie: adminCookie } });
        assert.strictEqual(origSettingsRes.status, 200);
        const origSettings = JSON.parse(origSettingsRes.body).settings;

        const pad2 = (n) => String(n).padStart(2, '0');
        const fmtLocalSql = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

        try {
            // 1. RBAC: psiquiatra recibe 403 en todos los endpoints de workout y no ve el scope 'workout' en sync
            const psychGet = await request({
                port,
                reqPath: '/api/get-workout?begin=2027-01-11&end=2027-01-17',
                headers: { Cookie: medicoCookie }
            });
            assert.strictEqual(psychGet.status, 403);

            for (const [reqPath, body] of [
                ['/api/workout/save-day', { fecha: '2027-01-11', hora_programada: '18:00' }],
                ['/api/workout/1/start', {}],
                ['/api/workout/1/pause', {}],
                ['/api/workout/1/resume', {}],
                ['/api/workout/1/finish', {}],
                ['/api/workout/1/skip', {}],
                ['/api/workout/1/postpone', { offsetMinutes: 30 }]
            ]) {
                const forbiddenRes = await request({
                    port,
                    method: 'POST',
                    reqPath,
                    headers: { Cookie: medicoCookie },
                    body
                });
                assert.strictEqual(forbiddenRes.status, 403, `Psiquiatra debe recibir 403 en ${reqPath}`);
            }

            const adminRevs = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;
            const psychRevs = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: medicoCookie } })).body).revisions;
            assert.strictEqual(typeof adminRevs.workout, 'number');
            assert.strictEqual(psychRevs.workout, undefined, 'Psiquiatra no debe recibir scope workout');

            // 2. Configuración de workoutSchedule, workoutDefaultDurationMin y workoutRemindersPaused vía PUT /api/settings
            const badDurRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: { workoutDefaultDurationMin: 5 }
            });
            assert.strictEqual(badDurRes.status, 400);

            const badSchedRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    workoutSchedule: [
                        { id: 'bad', titulo: 'Gym', days: [9], hora: '18:00', duracionMin: 60, paused: false }
                    ]
                }
            });
            assert.strictEqual(badSchedRes.status, 400);

            const saveSettingsRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    workoutRemindersEnabled: true,
                    workoutRemindersPaused: true,
                    workoutDefaultDurationMin: 75,
                    workoutSchedule: [
                        { id: 'wk-lw', titulo: 'Fuerza Tren Superior', days: [1, 3], hora: '18:00', duracionMin: 60, paused: false },
                        { id: 'wk-sat', titulo: 'Cardio + Pierna', days: [6], hora: '09:00', duracionMin: 90, paused: true }
                    ]
                }
            });
            assert.strictEqual(saveSettingsRes.status, 200);
            const savedSettings = JSON.parse(saveSettingsRes.body).settings;
            assert.strictEqual(savedSettings.workoutRemindersEnabled, true);
            assert.strictEqual(savedSettings.workoutRemindersPaused, true);
            assert.strictEqual(savedSettings.workoutDefaultDurationMin, 75);
            assert.strictEqual(savedSettings.workoutSchedule.length, 2);
            assert.deepStrictEqual(savedSettings.workoutSchedule[0].days, [1, 3]);
            assert.strictEqual(savedSettings.workoutSchedule[1].duracionMin, 90);

            // GET /api/get-workout genera sesiones virtuales para Lunes (2027-01-11), Miércoles (2027-01-13) y Sábado (2027-01-16)
            const weekRes = await request({
                port,
                reqPath: '/api/get-workout?begin=2027-01-11&end=2027-01-17',
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(weekRes.status, 200);
            const weekItems = JSON.parse(weekRes.body);
            assert.strictEqual(weekItems.length, 3);
            assert.strictEqual(weekItems[0].fecha, '2027-01-11');
            assert.strictEqual(weekItems[0].hora, '18:00');
            assert.strictEqual(weekItems[0].duracion_programada_min, 60);
            assert.strictEqual(weekItems[0].isScheduledTemplate, true);
            assert.strictEqual(weekItems[2].fecha, '2027-01-16');
            assert.strictEqual(weekItems[2].hora, '09:00');
            assert.strictEqual(weekItems[2].duracion_programada_min, 90);

            // 3. Ciclo completo: save-day -> start -> pause -> resume -> finish antes de tiempo
            const cycleDate = '2027-01-12'; // Martes (sin plantilla)
            const saveDayRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: cycleDate,
                    titulo: 'Entrenamiento Funcional',
                    hora_programada: '17:30',
                    duracion_programada_min: 60,
                    notas: 'Enfoque movilidad'
                }
            });
            assert.strictEqual(saveDayRes.status, 201);
            const createdWorkout = JSON.parse(saveDayRes.body).item;
            const workoutId = createdWorkout.id;
            assert.ok(workoutId > 0);
            assert.strictEqual(createdWorkout.estado, 'programado');
            assert.strictEqual(createdWorkout.hora_programada, '17:30:00');

            const startRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${workoutId}/start`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(startRes.status, 200);
            const startJson = JSON.parse(startRes.body);
            assert.strictEqual(startJson.item.estado, 'en_progreso');
            assert.ok(startJson.item.hora_inicio_real);
            assert.ok(startJson.item.en_progreso_desde);
            assert.strictEqual(startJson.item.pausado_desde, null);
            assert.strictEqual(typeof startJson.elapsedSeconds, 'number');
            assert.strictEqual(typeof startJson.remainingSeconds, 'number');

            const pauseRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${workoutId}/pause`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(pauseRes.status, 200);
            const pauseJson = JSON.parse(pauseRes.body);
            assert.strictEqual(pauseJson.item.estado, 'pausado');
            assert.ok(pauseJson.item.pausado_desde);

            // Simular que inició hace 35 min y estuvo pausado durante 10 min (25 min activos reales)
            const dbRowForCycle = workoutInserts.find((w) => w.id === workoutId);
            const nowMs = Date.now();
            dbRowForCycle.hora_inicio_real = fmtLocalSql(new Date(nowMs - 35 * 60 * 1000));
            dbRowForCycle.en_progreso_desde = dbRowForCycle.hora_inicio_real;
            dbRowForCycle.pausado_desde = fmtLocalSql(new Date(nowMs - 10 * 60 * 1000));

            const resumeRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${workoutId}/resume`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(resumeRes.status, 200);
            const resumeJson = JSON.parse(resumeRes.body);
            assert.strictEqual(resumeJson.item.estado, 'en_progreso');
            assert.strictEqual(resumeJson.item.pausado_desde, null);
            assert.ok(resumeJson.item.segundos_pausados >= 595 && resumeJson.item.segundos_pausados <= 605);

            const finishRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${workoutId}/finish`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(finishRes.status, 200);
            const finishJson = JSON.parse(finishRes.body);
            assert.strictEqual(finishJson.item.estado, 'completado');
            assert.ok(finishJson.item.hora_inicio_real);
            assert.ok(finishJson.item.hora_fin_real);
            assert.strictEqual(finishJson.item.duracion_real_min, 25, 'Debe descontar los 10 min pausados de los 35 min transcurridos');
            assert.strictEqual(finishJson.remainingSeconds, 0);

            // Arrancar directo desde una plantilla virtual del lunes (2027-01-11)
            const tplStartRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${encodeURIComponent(weekItems[0].id)}/start`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(tplStartRes.status, 200);
            const tplStarted = JSON.parse(tplStartRes.body).item;
            assert.strictEqual(tplStarted.fecha, '2027-01-11');
            assert.strictEqual(tplStarted.estado, 'en_progreso');

            // 4. Skip del día: cambia a omitido y libera el horario para RegistrosAgenda sin conflicto
            const skipDate = '2027-01-13'; // Miércoles (tiene plantilla a las 18:00 60m)
            const agendaConflictBeforeSkip = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'wk-before-skip-ag' },
                body: {
                    fecha: skipDate,
                    bloque: 'tarde',
                    hora: '18:15',
                    actividad: 'Reunión sobre horario de entrenamiento programado',
                    duracion_min: 30
                }
            });
            assert.strictEqual(agendaConflictBeforeSkip.status, 409);
            assert.strictEqual(JSON.parse(agendaConflictBeforeSkip.body).code, 'AGENDA_TIME_CONFLICT');

            const skipRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/skip',
                headers: { Cookie: adminCookie },
                body: { fecha: skipDate }
            });
            assert.strictEqual(skipRes.status, 200);
            const skippedItem = JSON.parse(skipRes.body).item;
            assert.strictEqual(skippedItem.estado, 'omitido');
            assert.strictEqual(skippedItem.duracion_real_min, 0);

            const agendaAfterSkip = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'wk-after-skip-ag' },
                body: {
                    fecha: skipDate,
                    bloque: 'tarde',
                    hora: '18:15',
                    actividad: 'Reunión tras omitir entrenamiento',
                    duracion_min: 30
                }
            });
            assert.strictEqual(agendaAfterSkip.status, 201);

            // 5. Conflicto bidireccional con RegistrosAgenda (2027-01-14, Jueves sin plantilla)
            const biDate = '2027-01-14';
            const mkAgenda = async (key, payload) => {
                const r = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/insert-agenda',
                    headers: { Cookie: adminCookie, 'X-Idempotency-Key': key },
                    body: { fecha: biDate, tipo: 'tarea', ...payload }
                });
                assert.strictEqual(r.status, 201);
                return JSON.parse(r.body).item.id;
            };

            const idManana = await mkAgenda('bi-manana', { bloque: 'manana', hora: '09:00', actividad: 'Desayuno', categoria: 'personal', duracion_min: 30 });
            const idUni = await mkAgenda('bi-uni', { bloque: 'escuela', hora: '11:00', actividad: 'Clase Redes', categoria: 'universidad', duracion_min: 60 });
            const idTarde1 = await mkAgenda('bi-tarde-1', { bloque: 'tarde', hora: '16:00', actividad: 'Lectura técnica', categoria: 'personal', duracion_min: 45 });
            const idTarde2 = await mkAgenda('bi-tarde-2', { bloque: 'tarde', hora: '17:00', actividad: 'Repaso inglés', categoria: 'personal', duracion_min: 30 });
            const idNoche = await mkAgenda('bi-noche', { bloque: 'noche', hora: '20:00', actividad: 'Cena ligera', categoria: 'personal', duracion_min: 30 });

            // 5a. Intentar programar entrenamiento en 16:00 (60m) sin conflictResolution -> 409 WORKOUT_AGENDA_CONFLICT
            const conflict409Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: biDate,
                    titulo: 'Entrenamiento Tarde',
                    hora_programada: '16:00',
                    duracion_programada_min: 60
                }
            });
            assert.strictEqual(conflict409Res.status, 409);
            const conflict409Json = JSON.parse(conflict409Res.body);
            assert.strictEqual(conflict409Json.code, 'WORKOUT_AGENDA_CONFLICT');
            assert.strictEqual(conflict409Json.affectedPeriod, 'tarde');
            assert.ok(Array.isArray(conflict409Json.conflicts) && conflict409Json.conflicts.length === 1);
            assert.ok(Array.isArray(conflict409Json.suggestedWorkoutSlots) && conflict409Json.suggestedWorkoutSlots.length > 0);

            // 5b. conflictResolution: 'keep_agenda' mantiene Agenda intacta
            const keepAgendaRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: biDate,
                    titulo: 'Entrenamiento Tarde',
                    hora_programada: '16:00',
                    duracion_programada_min: 60,
                    conflictResolution: 'keep_agenda'
                }
            });
            assert.strictEqual(keepAgendaRes.status, 200);
            assert.strictEqual(JSON.parse(keepAgendaRes.body).action, 'kept_agenda');
            assert.strictEqual(agendaInserts.find((a) => a.id === idTarde1).hora, '16:00');

            // 5c. conflictResolution: 'shift_agenda_block' guarda workout y recorre SOLO el bloque tarde
            const revBeforeShift = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;
            const shiftRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: biDate,
                    titulo: 'Entrenamiento Tarde',
                    hora_programada: '16:00',
                    duracion_programada_min: 60,
                    conflictResolution: 'shift_agenda_block'
                }
            });
            assert.strictEqual(shiftRes.status, 201);
            const shiftJson = JSON.parse(shiftRes.body);
            assert.strictEqual(shiftJson.action, 'shifted_agenda_block');
            assert.strictEqual(shiftJson.item.hora, '16:00');
            const biWorkoutId = shiftJson.item.id;

            assert.strictEqual(agendaInserts.find((a) => a.id === idTarde1).hora, '17:00', 'Tarde 1 debe recorrerse después del workout (17:00–17:45)');
            assert.strictEqual(agendaInserts.find((a) => a.id === idTarde2).hora, '17:45', 'Tarde 2 (17:00) choca con Tarde 1 (17:00–17:45) y se recorre únicamente lo necesario a 17:45');
            assert.strictEqual(agendaInserts.find((a) => a.id === idManana).hora, '09:00', 'Mañana no debe modificarse');
            assert.strictEqual(agendaInserts.find((a) => a.id === idUni).hora, '11:00', 'Universidad no debe modificarse');
            assert.strictEqual(agendaInserts.find((a) => a.id === idNoche).hora, '20:00', 'Noche no debe modificarse');

            const revAfterShift = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;
            assert.ok(revAfterShift.agenda > revBeforeShift.agenda);
            assert.ok(revAfterShift.workout > revBeforeShift.workout);

            // 5d. Posponer workout sobre una actividad existente en Agenda (20:00) -> 409 WORKOUT_AGENDA_CONFLICT
            const postConflictRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${biWorkoutId}/postpone`,
                headers: { Cookie: adminCookie },
                body: { hora_programada: '19:45' }
            });
            assert.strictEqual(postConflictRes.status, 409);
            assert.strictEqual(JSON.parse(postConflictRes.body).code, 'WORKOUT_AGENDA_CONFLICT');

            // Posponer pasando medianoche -> avanza al día siguiente (200) y luego se restaura a biDate 16:00 para pruebas 5e
            const midnightRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${biWorkoutId}/postpone`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 540 }
            });
            assert.strictEqual(midnightRes.status, 200);
            const midnightJson = JSON.parse(midnightRes.body);
            assert.strictEqual(midnightJson.crossedMidnight, true);
            assert.strictEqual(midnightJson.item.fecha, '2027-01-15');
            assert.strictEqual(midnightJson.item.hora, '01:00');

            const restoreWkRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    id: biWorkoutId,
                    fecha: biDate,
                    titulo: 'Entrenamiento Tarde',
                    hora_programada: '16:00',
                    duracion_programada_min: 60,
                    conflictResolution: 'shift_agenda_block'
                }
            });
            assert.strictEqual(restoreWkRes.status, 200);

            // 5e. Protección en RegistrosAgenda: insert, update y postpone sobre workout activo (16:00-17:00) devuelven 409 AGENDA_TIME_CONFLICT
            const insertOverWorkout = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'bi-over-wk-insert' },
                body: {
                    fecha: biDate,
                    bloque: 'tarde',
                    hora: '16:30',
                    actividad: 'Actividad empalmada con workout',
                    duracion_min: 20
                }
            });
            assert.strictEqual(insertOverWorkout.status, 409);
            assert.strictEqual(JSON.parse(insertOverWorkout.body).code, 'AGENDA_TIME_CONFLICT');

            const updateOverWorkout = await request({
                port,
                method: 'PUT',
                reqPath: `/api/update-agenda/${idManana}`,
                headers: { Cookie: adminCookie },
                body: {
                    fecha: biDate,
                    bloque: 'tarde',
                    hora: '16:15',
                    actividad: 'Desayuno movido sobre workout',
                    duracion_min: 30
                }
            });
            assert.strictEqual(updateOverWorkout.status, 409);
            assert.strictEqual(JSON.parse(updateOverWorkout.body).code, 'AGENDA_TIME_CONFLICT');

            const idTardeBeforeWk = await mkAgenda('bi-tarde-before', {
                bloque: 'tarde',
                hora: '15:30',
                actividad: 'Lectura previa',
                categoria: 'personal',
                duracion_min: 20
            });
            const postponeOverWorkout = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${idTardeBeforeWk}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 45 }
            });
            assert.strictEqual(postponeOverWorkout.status, 409);
            assert.strictEqual(JSON.parse(postponeOverWorkout.body).code, 'AGENDA_TIME_CONFLICT');
        } finally {
            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    workoutRemindersEnabled: origSettings.workoutRemindersEnabled ?? false,
                    workoutRemindersPaused: origSettings.workoutRemindersPaused ?? false,
                    workoutDefaultDurationMin: origSettings.workoutDefaultDurationMin ?? 60,
                    workoutSchedule: origSettings.workoutSchedule ?? []
                }
            }).catch(() => {});
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('Etapa 3 Entrenamiento: evalúa avisos 15m/exacta/10m-fin en ntfy, separa Diario vs Idiomas y soporta acciones remotas + conflicto 409', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        assert.strictEqual(typeof srv.evaluateWorkoutReminders, 'function');
        assert.strictEqual(typeof srv.evaluateAndDispatchUserReminders, 'function');

        const backupAgenda = [...agendaInserts];
        const backupWorkout = [...workoutInserts];
        const backupStates = new Map(reminderStatesMap);
        const origSettingsRes = await request({ port, reqPath: '/api/settings', headers: { Cookie: adminCookie } });
        const origSettings = JSON.parse(origSettingsRes.body).settings;
        const origFetch = global.fetch;

        const testDate = '2027-03-01'; // Lunes
        const tz = origSettings.timezone || 'America/Monterrey';
        const mkLocal = (hhmm, dateOverride = testDate) => {
            const utcMs = srv.zonedDateTimeToUtcMs(dateOverride, hhmm, tz, 0);
            return {
                dateStr: dateOverride,
                weekday: 1,
                hhmm,
                minutesOfDay: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)),
                timeZone: tz,
                nowMs: utcMs
            };
        };

        // 1. Separación completa: word (Journal), english (Idiomas) y workout (Entrenamiento)
        const sepCandidates = srv.computeCandidateReminders({
            settings: {
                ...srv.getDefaultUserSettings(),
                timezone: tz,
                uiLanguage: 'es',
                moodRemindersEnabled: false,
                sleepReminderEnabled: false,
                agendaRemindersEnabled: false,
                commuteRemindersEnabled: false,
                wordEodReminderEnabled: true,
                wordEodReminderTime: '21:00',
                englishReminderEnabled: true,
                englishReminderDays: [1],
                englishReminderTime: '19:00',
                englishReminderTopic: 'Repasar vocabulario coreano',
                workoutRemindersEnabled: true,
                workoutRemindersPaused: false,
                workoutSchedule: [
                    { id: 'wk-sep', titulo: 'Boxeo', days: [1], hora: '21:30', duracionMin: 60, paused: false }
                ]
            },
            localNow: mkLocal('21:30'),
            lang: 'es',
            queueCounts: { journal: 0, english: 5 }
        });

        const wordRem = sepCandidates.find((c) => c.type === 'word');
        const engRem = sepCandidates.find((c) => c.type === 'english');
        const wkRem = sepCandidates.find((c) => c.type === 'workout');
        assert.ok(wordRem && engRem && wkRem, 'Los 3 recordatorios independientes deben co-existir sin interferir');
        assert.strictEqual(wordRem.targetView, 'journal', 'word debe apuntar SIEMPRE a journal aunque solo haya pendientes en english');
        assert.strictEqual(wordRem.message.toLowerCase().includes('idioma'), false);
        assert.strictEqual(engRem.targetView, 'english');
        assert.strictEqual(wkRem.targetView, 'workout');

        // 2. Pruebas puras de evaluateWorkoutReminders (disabled, paused global/individual, 15m, hora exacta, 10m antes con pausas, congelado en pausado, omitido, completado)
        const baseWkSettings = {
            ...srv.getDefaultUserSettings(),
            timezone: tz,
            uiLanguage: 'es',
            workoutRemindersEnabled: true,
            workoutRemindersPaused: false,
            workoutSchedule: [
                { id: 'wk-lun', titulo: 'Pesas Upper', days: [1], hora: '18:00', duracionMin: 60, paused: false }
            ]
        };

        assert.deepStrictEqual(
            srv.evaluateWorkoutReminders({
                settings: { ...baseWkSettings, workoutRemindersEnabled: false },
                scheduledTemplates: baseWkSettings.workoutSchedule,
                localNow: mkLocal('17:45'),
                uiLang: 'es'
            }),
            []
        );
        assert.deepStrictEqual(
            srv.evaluateWorkoutReminders({
                settings: { ...baseWkSettings, workoutRemindersPaused: true },
                scheduledTemplates: baseWkSettings.workoutSchedule,
                localNow: mkLocal('18:00'),
                uiLang: 'es'
            }),
            []
        );
        assert.deepStrictEqual(
            srv.evaluateWorkoutReminders({
                settings: {
                    ...baseWkSettings,
                    workoutSchedule: [{ id: 'wk-lun', titulo: 'Pesas Upper', days: [1], hora: '18:00', duracionMin: 60, paused: true }]
                },
                scheduledTemplates: [{ id: 'wk-lun', titulo: 'Pesas Upper', days: [1], hora: '18:00', duracionMin: 60, paused: true }],
                localNow: mkLocal('18:00'),
                uiLang: 'es'
            }),
            []
        );

        const pre15 = srv.evaluateWorkoutReminders({
            settings: baseWkSettings,
            scheduledTemplates: baseWkSettings.workoutSchedule,
            localNow: mkLocal('17:45'),
            uiLang: 'es'
        });
        assert.strictEqual(pre15.length, 1);
        assert.strictEqual(pre15[0].key, `workout-pre:wk-lun:${testDate}:18:00`);
        assert.strictEqual(pre15[0].ackKey, `workout:wk-lun:${testDate}`);
        assert.ok(pre15[0].title.includes('15 min'));

        const exactStart = srv.evaluateWorkoutReminders({
            settings: baseWkSettings,
            scheduledTemplates: baseWkSettings.workoutSchedule,
            localNow: mkLocal('18:00'),
            uiLang: 'en'
        });
        assert.strictEqual(exactStart.length, 1);
        assert.strictEqual(exactStart[0].key, `workout-start:wk-lun:${testDate}:18:00`);
        assert.ok(exactStart[0].title.includes('Workout time!'));

        // Sesión en_progreso de 60 min iniciada a 18:00 con 5 min pausados:
        // A las 18:54 (wall=54m, paused=5m -> elapsed=49m, remaining=11m) NO debe avisar aún.
        // A las 18:56 (wall=56m, paused=5m -> elapsed=51m, remaining=9m) SÍ debe avisar 10m-ending.
        const start1800Iso = new Date(srv.zonedDateTimeToUtcMs(testDate, '18:00', tz, 0)).toISOString();
        const inProgRow = {
            id: 777,
            usuario_id: 1,
            fecha: testDate,
            titulo: 'Pesas Upper',
            hora_programada: '18:00:00',
            duracion_programada_min: 60,
            estado: 'en_progreso',
            hora_inicio_real: start1800Iso,
            en_progreso_desde: start1800Iso,
            segundos_pausados: 300
        };
        assert.strictEqual(
            srv.evaluateWorkoutReminders({
                settings: baseWkSettings,
                todaySessions: [inProgRow],
                localNow: mkLocal('18:54'),
                uiLang: 'es'
            }).length,
            0,
            'Con 11 min activos restantes aún no dispara workout-ending-10m'
        );
        const endingAlerts = srv.evaluateWorkoutReminders({
            settings: baseWkSettings,
            todaySessions: [inProgRow],
            localNow: mkLocal('18:56'),
            uiLang: 'es'
        });
        assert.strictEqual(endingAlerts.length, 1);
        assert.strictEqual(endingAlerts[0].key, `workout-ending-10m:777:${testDate}`);
        assert.strictEqual(endingAlerts[0].ackKey, `workout-end:777:${testDate}`);
        assert.ok(endingAlerts[0].title.includes('Quedan 10 min de entrenamiento'));

        // Congelado mientras está pausado y silenciado en omitido/completado
        assert.deepStrictEqual(
            srv.evaluateWorkoutReminders({
                settings: baseWkSettings,
                todaySessions: [{ ...inProgRow, estado: 'pausado', pausado_desde: new Date(srv.zonedDateTimeToUtcMs(testDate, '18:55', tz, 0)).toISOString() }],
                localNow: mkLocal('18:56'),
                uiLang: 'es'
            }),
            []
        );
        assert.deepStrictEqual(
            srv.evaluateWorkoutReminders({
                settings: baseWkSettings,
                todaySessions: [{ ...inProgRow, estado: 'omitido' }],
                localNow: mkLocal('18:00'),
                uiLang: 'es'
            }),
            []
        );

        // 3. Scheduler + ntfy fetch mockeado + botones de acción + secuencia + OK ack + acciones remotas y conflicto 409
        const ntfyCalls = [];
        try {
            workoutInserts.length = 0;
            agendaInserts.length = 0;
            reminderStatesMap.clear();

            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'hub_flavio_workout_s3',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://dailyhub.example.test',
                    uiLanguage: 'es',
                    moodRemindersEnabled: false,
                    sleepReminderEnabled: false,
                    agendaRemindersEnabled: false,
                    commuteRemindersEnabled: false,
                    wordEodReminderEnabled: false,
                    englishReminderEnabled: false,
                    workoutRemindersEnabled: true,
                    workoutRemindersPaused: false,
                    workoutDefaultDurationMin: 60,
                    workoutSchedule: [
                        { id: 'wk-s3', titulo: 'Saco y Boxeo', days: [1], hora: '18:00', duracionMin: 60, paused: false }
                    ]
                }
            });

            global.fetch = async (url, options = {}) => {
                if (String(url).startsWith('https://ntfy.sh')) {
                    ntfyCalls.push({ url, options });
                    return { ok: true, status: 200, text: async () => '{"id":"ntfy_wk_ok"}' };
                }
                return origFetch(url, options);
            };

            const adminUser = { id: 1, rol: 'admin', estado: 'activo' };
            const preTickTime = new Date(srv.zonedDateTimeToUtcMs(testDate, '17:45', tz, 0));
            const preRes = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: preTickTime
            });
            assert.ok(preRes.active.some((r) => r.key === `workout-pre:wk-s3:${testDate}:18:00`));
            assert.strictEqual(ntfyCalls.length, 1);
            const prePush = JSON.parse(ntfyCalls[0].options.body);
            assert.deepStrictEqual(prePush.tags, ['muscle']);
            assert.match(prePush.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.strictEqual(prePush.actions.length, 3);
            assert.strictEqual(prePush.actions[0].label, 'Empezar');
            assert.strictEqual(prePush.actions[1].label, 'Posponer 15m');
            assert.strictEqual(prePush.actions[2].label, 'Skipear');

            // Acción remota "Iniciar" desde botón ntfy (usando la URL firmada del push)
            const startActionObj = prePush.actions[0];
            const startUrlPath = new URL(startActionObj.url).pathname + new URL(startActionObj.url).search;
            const startRemoteRes = await request({
                port,
                method: 'POST',
                reqPath: startUrlPath,
                body: JSON.parse(startActionObj.body)
            });
            assert.strictEqual(startRemoteRes.status, 200);
            const startRemoteData = JSON.parse(startRemoteRes.body);
            assert.strictEqual(startRemoteData.ok, true);
            assert.strictEqual(startRemoteData.action, 'start_workout');
            assert.strictEqual(startRemoteData.item.estado, 'en_progreso');
            const startedId = Number(startRemoteData.item.id);
            assert.ok(startedId > 0);

            // Ajustar hora_inicio_real al reloj simulado para comprobar aviso 10m antes de terminar en ntfy
            const startedDbRow = workoutInserts.find((w) => w.id === startedId);
            startedDbRow.hora_inicio_real = new Date(srv.zonedDateTimeToUtcMs(testDate, '18:00', tz, 0)).toISOString();
            startedDbRow.en_progreso_desde = startedDbRow.hora_inicio_real;
            startedDbRow.segundos_pausados = 0;

            const endTickTime = new Date(srv.zonedDateTimeToUtcMs(testDate, '18:52', tz, 0));
            const endRes = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: endTickTime
            });
            assert.ok(endRes.active.some((r) => r.key === `workout-ending-10m:${startedId}:${testDate}`));
            assert.strictEqual(ntfyCalls.length, 2);
            const endPush = JSON.parse(ntfyCalls[1].options.body);
            assert.deepStrictEqual(endPush.actions.map((a) => a.label), ['Extender 10m', 'Completar', 'OK']);

            // Pulsar OK en el aviso de cierre evita que vuelva a dispararse
            const ackBtn = endPush.actions[2];
            const ackRemoteRes = await request({
                port,
                method: 'POST',
                reqPath: new URL(ackBtn.url).pathname + new URL(ackBtn.url).search,
                body: JSON.parse(ackBtn.body)
            });
            assert.strictEqual(ackRemoteRes.status, 200);
            const afterAckRes = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: endTickTime
            });
            assert.strictEqual(afterAckRes.active.some((r) => r.type === 'workout'), false);
            assert.strictEqual(ntfyCalls.length, 2);

            // Acción remota "Completar" guarda estado completado
            const finishBtn = endPush.actions[1];
            const finishRemoteRes = await request({
                port,
                method: 'POST',
                reqPath: new URL(finishBtn.url).pathname + new URL(finishBtn.url).search,
                body: JSON.parse(finishBtn.body)
            });
            assert.strictEqual(finishRemoteRes.status, 200);
            assert.strictEqual(JSON.parse(finishRemoteRes.body).item.estado, 'completado');

            // Nuevo día (Martes 2027-03-02): probar snooze desde bandeja (#reminderTray) y remoto (ntfy) con conflicto Agenda
            const conflictDate = '2027-03-02';
            const wk2Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: conflictDate, titulo: 'Cardio', hora_programada: '18:00', duracion_programada_min: 60 }
            });
            assert.ok(wk2Res.status === 200 || wk2Res.status === 201);
            const wk2Id = JSON.parse(wk2Res.body).item.id;

            const agendaClashRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 's3-wk-agenda-clash' },
                body: {
                    fecha: conflictDate,
                    bloque: 'tarde',
                    hora: '19:00',
                    actividad: 'Reunión inamovible',
                    duracion_min: 30
                }
            });
            assert.strictEqual(agendaClashRes.status, 201);
            const agendaClashId = JSON.parse(agendaClashRes.body).item.id;

            // Bandeja (/api/reminders/snooze +15m -> 18:15..19:15 choca con 19:00..19:30) devuelve 409 WORKOUT_AGENDA_CONFLICT
            const traySnoozeConflict = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: {
                    key: `workout-start:${wk2Id}:${conflictDate}:18:00`,
                    action: 'snooze',
                    minutes: 15,
                    type: 'workout',
                    refId: wk2Id,
                    workoutTargetId: String(wk2Id)
                }
            });
            assert.strictEqual(traySnoozeConflict.status, 409);
            const trayConflictData = JSON.parse(traySnoozeConflict.body);
            assert.strictEqual(trayConflictData.code, 'WORKOUT_AGENDA_CONFLICT');
            // Verifica que RegistrosAgenda sigue intacta en 19:00
            const untouchedAgenda = agendaInserts.find((a) => a.id === agendaClashId);
            assert.strictEqual(untouchedAgenda.hora, '19:00');

            // Acción remota ntfy snooze (/api/reminders/action) devuelve conflict: true sin corromper Agenda
            const wkKeyRem = `workout-start:${wk2Id}:${conflictDate}:18:00`;
            const remoteConflictRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/action',
                headers: { Cookie: adminCookie },
                body: {
                    key: wkKeyRem,
                    action: 'snooze',
                    minutes: 15,
                    type: 'workout',
                    refId: wk2Id,
                    workoutTargetId: String(wk2Id)
                }
            });
            assert.strictEqual(remoteConflictRes.status, 200);
            const remoteConflictData = JSON.parse(remoteConflictRes.body);
            assert.strictEqual(remoteConflictData.ok, false);
            assert.strictEqual(remoteConflictData.conflict, true);
            assert.strictEqual(remoteConflictData.code, 'WORKOUT_AGENDA_CONFLICT');
            assert.strictEqual(agendaInserts.find((a) => a.id === agendaClashId).hora, '19:00');

            const signedActionRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: {
                    key: wkKeyRem,
                    action: 'skip_workout',
                    type: 'workout',
                    refId: wk2Id,
                    workoutTargetId: String(wk2Id)
                }
            });
            assert.strictEqual(signedActionRes.status, 200);
            assert.strictEqual(JSON.parse(signedActionRes.body).item.estado, 'omitido');
        } finally {
            global.fetch = origFetch;
            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: origSettings
            }).catch(() => {});
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('guarda workoutSchedule vía PUT /api/settings sin error hhmmToMinutes is not defined y proyecta sesiones en GET /api/get-workout', async () => {
        const origRes = await request({
            port,
            reqPath: '/api/settings',
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(origRes.status, 200);
        const origSettings = JSON.parse(origRes.body);

        try {
            const putRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    workoutSchedule: [
                        { titulo: 'Box', days: [4, 0], hora: '20:00', duracionMin: 60 }
                    ]
                }
            });
            assert.strictEqual(putRes.status, 200);
            assert.strictEqual(putRes.body.includes('hhmmToMinutes is not defined'), false);
            const putJson = JSON.parse(putRes.body);
            assert.ok(Array.isArray(putJson.settings?.workoutSchedule));
            assert.strictEqual(putJson.settings.workoutSchedule.length, 1);
            assert.strictEqual(putJson.settings.workoutSchedule[0].titulo, 'Box');
            assert.deepStrictEqual(putJson.settings.workoutSchedule[0].days, [0, 4]);
            assert.strictEqual(putJson.settings.workoutSchedule[0].hora, '20:00');
            assert.strictEqual(putJson.settings.workoutSchedule[0].duracionMin, 60);
            assert.strictEqual(putJson.settings.workoutSchedule[0].paused, false);

            // Domingo 2027-01-10 y Jueves 2027-01-14 deben proyectarse a las 20:00–21:00
            const wkRes = await request({
                port,
                reqPath: '/api/get-workout?begin=2027-01-10&end=2027-01-16',
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(wkRes.status, 200);
            const wkItems = JSON.parse(wkRes.body);
            assert.strictEqual(wkItems.length, 2);
            assert.strictEqual(wkItems[0].fecha, '2027-01-10');
            assert.strictEqual(wkItems[0].titulo, 'Box');
            assert.strictEqual(wkItems[0].hora, '20:00');
            assert.strictEqual(wkItems[0].endHora, '21:00');
            assert.strictEqual(wkItems[1].fecha, '2027-01-14');
            assert.strictEqual(wkItems[1].hora, '20:00');
            assert.strictEqual(wkItems[1].endHora, '21:00');
        } finally {
            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    workoutSchedule: origSettings.workoutSchedule ?? []
                }
            }).catch(() => {});
        }
    });

    it('Módulo Comer, Breaks y Siestas (meals): RBAC, 3 comidas obligatorias, siestas como break, anti-empalmes 3 vías y ntfy EN/ES', async () => {
        const srv = require('../server.js');
        const origFetch = global.fetch;
        const backupAgenda = agendaInserts.map((x) => ({ ...x }));
        const backupWorkout = workoutInserts.map((x) => ({ ...x }));
        const backupMealBreak = mealBreakInserts.map((x) => ({ ...x }));
        const backupStates = new Map([...reminderStatesMap.entries()].map(([k, v]) => [k, { ...v }]));
        const origSettingsRes = await request({ port, reqPath: '/api/settings', headers: { Cookie: adminCookie } });
        assert.strictEqual(origSettingsRes.status, 200);
        const origSettings = JSON.parse(origSettingsRes.body);

        try {
            // 1. RBAC: psiquiatra recibe 403 en todos los endpoints de meals y sync/revisions oculta meals
            const psychChecks = [
                { method: 'GET', reqPath: '/api/get-meals-breaks?begin=2027-04-05&end=2027-04-05' },
                { method: 'POST', reqPath: '/api/meals-breaks/save-day', body: { fecha: '2027-04-05', tipo: 'break', hora_programada: '16:00' } },
                { method: 'POST', reqPath: '/api/meals-breaks/1/start', body: {} },
                { method: 'POST', reqPath: '/api/meals-breaks/1/complete', body: {} },
                { method: 'POST', reqPath: '/api/meals-breaks/1/postpone', body: { offsetMinutes: 15 } },
                { method: 'POST', reqPath: '/api/meals-breaks/1/skip', body: {} },
                { method: 'DELETE', reqPath: '/api/meals-breaks/1' }
            ];
            for (const chk of psychChecks) {
                const forb = await request({ port, method: chk.method, reqPath: chk.reqPath, headers: { Cookie: medicoCookie }, body: chk.body ?? null });
                assert.strictEqual(forb.status, 403, `Psiquiatra debe recibir 403 en ${chk.method} ${chk.reqPath}`);
            }
            const adminRevs = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;
            const psychRevs = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: medicoCookie } })).body).revisions;
            assert.strictEqual(typeof adminRevs.meals, 'number');
            assert.strictEqual(psychRevs.meals, undefined, 'Psiquiatra no debe recibir scope meals');

            // 2. Obligatoriedad de 3 comidas diarias: rechazar < 3 comidas o comidas empalmadas
            const lessThan3Res = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    mandatoryMealsSchedule: [
                        { slot: 'breakfast', titulo: 'Desayuno', hora: '08:00', duracionMin: 40 },
                        { slot: 'lunch', titulo: 'Comida', hora: '14:00', duracionMin: 50 }
                    ]
                }
            });
            assert.strictEqual(lessThan3Res.status, 400);

            const overlapMealsRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    mandatoryMealsSchedule: [
                        { slot: 'breakfast', titulo: 'Desayuno', hora: '08:30', duracionMin: 60 },
                        { slot: 'lunch', titulo: 'Comida', hora: '09:00', duracionMin: 45 },
                        { slot: 'dinner', titulo: 'Cena', hora: '20:30', duracionMin: 40 }
                    ]
                }
            });
            assert.strictEqual(overlapMealsRes.status, 400);

            // Guardar 3 comidas obligatorias + 1 break (YouTube) + 1 siesta (nap, cuenta como break)
            const saveCfgRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    mealRemindersEnabled: true,
                    mealRemindersPaused: false,
                    mandatoryMealsSchedule: [
                        { slot: 'breakfast', titulo: 'Desayuno', hora: '08:30', duracionMin: 40 },
                        { slot: 'lunch', titulo: 'Comida', hora: '14:00', duracionMin: 50 },
                        { slot: 'dinner', titulo: 'Cena', hora: '20:30', duracionMin: 40 }
                    ],
                    breakAndNapSchedule: [
                        { id: 'brk-yt', tipo: 'break', titulo: 'Ver YouTube / Despeje', days: [1, 3, 5], hora: '16:30', duracionMin: 20, paused: false },
                        { id: 'nap-pm', tipo: 'nap', titulo: 'Siesta breve', days: [1], hora: '15:30', duracionMin: 25, paused: false }
                    ]
                }
            });
            assert.strictEqual(saveCfgRes.status, 200);
            const savedCfg = JSON.parse(saveCfgRes.body).settings;
            assert.strictEqual(savedCfg.mandatoryMealsSchedule.length, 3);
            assert.strictEqual(savedCfg.breakAndNapSchedule.length, 2);
            assert.strictEqual(savedCfg.breakAndNapSchedule[1].tipo, 'nap');
            assert.strictEqual(savedCfg.breakAndNapSchedule[1].countsAsBreak, true);

            // Lunes 2027-04-05: 3 comidas + 1 siesta (25m) + 1 break (20m) => breaksCount=2, totalBreakMinutes=45
            const testMonday = '2027-04-05';
            const getDayRes = await request({
                port,
                reqPath: `/api/get-meals-breaks?begin=${testMonday}&end=${testMonday}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(getDayRes.status, 200);
            const getDayJson = JSON.parse(getDayRes.body);
            assert.strictEqual(getDayJson.summary.mealsTotal, 3);
            assert.strictEqual(getDayJson.summary.breaksOnlyCount, 1);
            assert.strictEqual(getDayJson.summary.napsCount, 1);
            assert.strictEqual(getDayJson.summary.breaksCount, 2);
            assert.strictEqual(getDayJson.summary.totalBreakMinutes, 45);

            // Prohibido skipear o eliminar comidas obligatorias (400), permitido para break y nap (200)
            const skipMealRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/meal:${testMonday}:lunch/skip`,
                headers: { Cookie: adminCookie },
                body: {}
            });
            assert.strictEqual(skipMealRes.status, 400);

            const delMealRes = await request({
                port,
                method: 'DELETE',
                reqPath: `/api/meals-breaks/meal:${testMonday}:breakfast`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(delMealRes.status, 400);

            const startLunchRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/meal:${testMonday}:lunch/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${testMonday}T14:00:00` }
            });
            assert.strictEqual(startLunchRes.status, 200);
            const lunchRowId = JSON.parse(startLunchRes.body).item.id;
            assert.ok(lunchRowId > 0);
            assert.strictEqual((await request({ port, method: 'DELETE', reqPath: `/api/meals-breaks/${lunchRowId}`, headers: { Cookie: adminCookie } })).status, 400);

            // 3. Anti-empalmes de 3 vías (Agenda ↔ Workout ↔ Meal/Break/Nap)
            // 3a. Agenda sobre comida obligatoria (08:40), break (16:35) y siesta (15:40) => 409 AGENDA_TIME_CONFLICT
            for (const clashHora of ['08:40', '16:35', '15:40']) {
                const agClash = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/insert-agenda',
                    headers: { Cookie: adminCookie, 'X-Idempotency-Key': `ag-mb-${clashHora}` },
                    body: { fecha: testMonday, hora: clashHora, actividad: 'Reunión choque', duracion_min: 20 }
                });
                assert.strictEqual(agClash.status, 409, `Agenda a las ${clashHora} debe devolver 409`);
                assert.strictEqual(JSON.parse(agClash.body).code, 'AGENDA_TIME_CONFLICT');
            }

            // 3b. Workout sobre comida (14:15), break (16:30) y siesta (15:30) => 409 WORKOUT_MEAL_BREAK_CONFLICT
            for (const wkHora of ['14:15', '16:30', '15:30']) {
                const wkClash = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/workout/save-day',
                    headers: { Cookie: adminCookie },
                    body: { fecha: testMonday, titulo: 'Cardio', hora_programada: wkHora, duracion_programada_min: 45 }
                });
                assert.strictEqual(wkClash.status, 409, `Workout a las ${wkHora} debe devolver 409`);
                assert.strictEqual(JSON.parse(wkClash.body).code, 'WORKOUT_MEAL_BREAK_CONFLICT');
            }

            // 3c. Skip + Delete válidos para break/nap puntuales
            const saveAdHocBreak = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: testMonday, tipo: 'break', titulo: 'Café breve', hora_programada: '11:00', duracion_min: 15 }
            });
            assert.strictEqual(saveAdHocBreak.status, 201);
            const adHocId = JSON.parse(saveAdHocBreak.body).item.id;
            assert.strictEqual((await request({ port, method: 'POST', reqPath: `/api/meals-breaks/${adHocId}/skip`, headers: { Cookie: adminCookie }, body: {} })).status, 200);
            assert.strictEqual((await request({ port, method: 'DELETE', reqPath: `/api/meals-breaks/${adHocId}`, headers: { Cookie: adminCookie } })).status, 200);

            // 3d. Posponer cena (20:30 -> 21:00, 40m) choca con Agenda 21:15 -> 409 MEAL_BREAK_AGENDA_CONFLICT; shift_agenda_block recorre Agenda
            const agNightRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'ag-night-meal-shift' },
                body: { fecha: testMonday, bloque: 'noche', hora: '21:15', actividad: 'Lectura noche', duracion_min: 30 }
            });
            assert.strictEqual(agNightRes.status, 201);
            const agNightId = JSON.parse(agNightRes.body).item.id;

            const dinnerPostponeConflict = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/meal:${testMonday}:dinner/postpone`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 30 }
            });
            assert.strictEqual(dinnerPostponeConflict.status, 409);
            assert.strictEqual(JSON.parse(dinnerPostponeConflict.body).code, 'MEAL_BREAK_AGENDA_CONFLICT');

            const dinnerPostponeShift = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/meal:${testMonday}:dinner/postpone`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 30, conflictResolution: 'shift_agenda_block' }
            });
            assert.strictEqual(dinnerPostponeShift.status, 201);
            const shiftBody = JSON.parse(dinnerPostponeShift.body);
            assert.strictEqual(shiftBody.action, 'shifted_agenda_block');
            assert.strictEqual(shiftBody.item.hora, '21:00');
            assert.strictEqual(agendaInserts.find((a) => a.id === agNightId).hora, '21:40');

            // 4. Recordatorios evaluateMealBreakReminders + ntfy sequence_id válido en EN y ES
            const ntfyCalls = [];
            global.fetch = async (url, options = {}) => {
                if (String(url).startsWith('https://ntfy.sh')) {
                    ntfyCalls.push({ url, options });
                    return { ok: true, status: 200, text: async () => '{"id":"ntfy_meal_ok"}' };
                }
                return origFetch(url, options);
            };

            const tz = 'America/Monterrey';
            const enCands = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false },
                todayItems: mealBreakInserts.filter((m) => m.fecha === testMonday),
                nowMs: srv.zonedDateTimeToUtcMs(testMonday, '15:15', tz, 0),
                uiLang: 'en'
            });
            assert.ok(enCands.some((c) => c.mealKind === 'nap' && c.mealStage === 'pre' && c.title.includes('Nap')));

            const esCands = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false },
                todayItems: mealBreakInserts.filter((m) => m.fecha === testMonday),
                nowMs: srv.zonedDateTimeToUtcMs(testMonday, '16:30', tz, 0),
                uiLang: 'es'
            });
            assert.ok(esCands.some((c) => c.mealKind === 'break' && c.mealStage === 'start' && c.title.includes('Break')));

            const breakStartCand = esCands.find((c) => c.mealKind === 'break' && c.mealStage === 'start');
            assert.ok(breakStartCand, 'Debe existir break en etapa start a las 16:30');

            await srv.sendPhonePushViaNtfy({
                settings: {
                    ...savedCfg,
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'dailyhub_test_meals_topic_2027',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://dailyhub.example.test'
                },
                reminder: { ...breakStartCand, lang: 'es' },
                baseUrl: 'https://dailyhub.example.test',
                userId: 1,
                lang: 'es'
            });
            assert.strictEqual(ntfyCalls.length, 1);
            const mealPush = JSON.parse(ntfyCalls[0].options.body);
            assert.match(mealPush.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.strictEqual(mealPush.actions[0].label, 'Empezar');

            // 5. mealBreakEndingLeadMinutes en settings + hora_fin calculando duracion_min + aviso antes de terminar
            for (const validLead of [5, 10, 0]) {
                const leadRes = await request({
                    port,
                    method: 'PUT',
                    reqPath: '/api/settings',
                    headers: { Cookie: adminCookie },
                    body: { mealBreakEndingLeadMinutes: validLead }
                });
                assert.strictEqual(leadRes.status, 200);
                assert.strictEqual(JSON.parse(leadRes.body).settings.mealBreakEndingLeadMinutes, validLead);
                const getLeadRes = await request({ port, reqPath: '/api/settings', headers: { Cookie: adminCookie } });
                assert.strictEqual(JSON.parse(getLeadRes.body).settings.mealBreakEndingLeadMinutes, validLead);
            }
            for (const badLead of [99, -5, 'abc']) {
                const badLeadRes = await request({
                    port,
                    method: 'PUT',
                    reqPath: '/api/settings',
                    headers: { Cookie: adminCookie },
                    body: { mealBreakEndingLeadMinutes: badLead }
                });
                assert.strictEqual(badLeadRes.status, 400);
            }

            // 5a. Guardar bloque con hora_programada + hora_fin (sin duracion_min) y validar <= 400 + anti-empalmes
            const endTimeSaveRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: testMonday, tipo: 'break', titulo: 'Descanso calculado', hora_programada: '17:00', hora_fin: '17:45' }
            });
            assert.strictEqual(endTimeSaveRes.status, 201);
            const endTimeItem = JSON.parse(endTimeSaveRes.body).item;
            assert.strictEqual(endTimeItem.duracion_min, 45);
            assert.strictEqual(endTimeItem.hora_fin, '17:45');

            for (const badEnd of ['17:00', '16:30']) {
                const badSave = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/meals-breaks/save-day',
                    headers: { Cookie: adminCookie },
                    body: { fecha: testMonday, tipo: 'break', titulo: 'Rango invalido', hora_programada: '17:00', hora_fin: badEnd }
                });
                assert.strictEqual(badSave.status, 400);
            }

            // Anti-empalmes de 3 vías usando hora_programada + hora_fin (choca con Agenda a las 17:30)
            const agSlotCheck = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'ag-mb-endtime-clash' },
                body: { fecha: testMonday, hora: '17:30', actividad: 'Choque con break endTime', duracion_min: 15 }
            });
            assert.strictEqual(agSlotCheck.status, 409);
            assert.strictEqual(JSON.parse(agSlotCheck.body).code, 'AGENDA_TIME_CONFLICT');

            // 5b. evaluateMealBreakReminders + ntfy para aviso configurable antes de terminar el bloque
            const endingMonday = '2027-04-12';
            const evalItems = [
                {
                    id: 901,
                    usuario_id: 1,
                    fecha: endingMonday,
                    tipo: 'break',
                    slot_clave: 'brk-end-test',
                    titulo: 'YouTube Break',
                    hora_programada: '16:00:00',
                    duracion_min: 20,
                    estado: 'programado'
                },
                {
                    id: 902,
                    usuario_id: 1,
                    fecha: endingMonday,
                    tipo: 'meal',
                    slot_clave: 'lunch',
                    titulo: 'Comida',
                    hora_programada: '14:00:00',
                    duracion_min: 45,
                    estado: 'programado'
                },
                {
                    id: 903,
                    usuario_id: 1,
                    fecha: endingMonday,
                    tipo: 'break',
                    slot_clave: 'brk-short-10',
                    titulo: 'Break corto',
                    hora_programada: '18:00:00',
                    duracion_min: 10,
                    estado: 'programado'
                },
                {
                    id: 904,
                    usuario_id: 1,
                    fecha: endingMonday,
                    tipo: 'break',
                    slot_clave: 'brk-done',
                    titulo: 'Break listo',
                    hora_programada: '19:00:00',
                    duracion_min: 20,
                    estado: 'completado'
                }
            ];

            // Con lead = 5 y break 16:00-16:20: a 16:10 no dispara; a 16:15 y 16:16 sí dispara en EN y ES
            const at1610 = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 5 },
                todayItems: evalItems,
                nowMs: srv.zonedDateTimeToUtcMs(endingMonday, '16:10', tz, 0),
                uiLang: 'en'
            });
            assert.strictEqual(at1610.some((c) => c.mealStage === 'ending'), false);

            for (const hhmmCheck of ['16:15', '16:16']) {
                const endingEn = srv.evaluateMealBreakReminders({
                    settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 5 },
                    todayItems: evalItems,
                    nowMs: srv.zonedDateTimeToUtcMs(endingMonday, hhmmCheck, tz, 0),
                    uiLang: 'en'
                });
                const candEn = endingEn.find((c) => c.mealStage === 'ending' && c.refId === 901);
                assert.ok(candEn, `Debe disparar meal-ending EN a las ${hhmmCheck}`);
                assert.match(candEn.title, /5 min left in break: YouTube Break/);
                assert.match(candEn.message, /16:20/);

                const endingEs = srv.evaluateMealBreakReminders({
                    settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 5 },
                    todayItems: evalItems,
                    nowMs: srv.zonedDateTimeToUtcMs(endingMonday, hhmmCheck, tz, 0),
                    uiLang: 'es'
                });
                const candEs = endingEs.find((c) => c.mealStage === 'ending' && c.refId === 901);
                assert.ok(candEs, `Debe disparar meal-ending ES a las ${hhmmCheck}`);
                assert.match(candEs.title, /Quedan 5 min de break: YouTube Break/);
                assert.match(candEs.message, /16:20/);

                ntfyCalls.length = 0;
                await srv.sendPhonePushViaNtfy({
                    settings: {
                        ...savedCfg,
                        phoneNotificationsEnabled: true,
                        ntfyServerUrl: 'https://ntfy.sh',
                        ntfyTopic: 'dailyhub_test_meals_topic_2027',
                        ntfyPriority: 4,
                        publicBaseUrl: 'https://dailyhub.example.test'
                    },
                    reminder: { ...candEs, lang: 'es' },
                    baseUrl: 'https://dailyhub.example.test',
                    userId: 1,
                    lang: 'es'
                });
                assert.strictEqual(ntfyCalls.length, 1);
                const endPush = JSON.parse(ntfyCalls[0].options.body);
                assert.match(endPush.sequence_id, /^[a-z0-9-]{1,64}$/);
                assert.deepStrictEqual(endPush.actions.map((a) => a.label), ['Extender 10m', 'Completar', 'OK']);
            }

            // Con lead = 10 y comida 14:00-14:45: dispara a las 14:35
            const lunchEnding = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 10 },
                todayItems: evalItems,
                nowMs: srv.zonedDateTimeToUtcMs(endingMonday, '14:35', tz, 0),
                uiLang: 'es'
            });
            assert.ok(lunchEnding.some((c) => c.mealStage === 'ending' && c.refId === 902 && /10 min/.test(c.title)));

            // Break de 10 min con leadMin = 10 NO dispara (duracion_min <= leadMin)
            const shortNoFire = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 10 },
                todayItems: evalItems,
                nowMs: srv.zonedDateTimeToUtcMs(endingMonday, '18:05', tz, 0),
                uiLang: 'en'
            });
            assert.strictEqual(shortNoFire.some((c) => c.mealStage === 'ending' && c.refId === 903), false);

            // lead = 0 o bloque completado NO dispara
            const disabledFire = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 0 },
                todayItems: evalItems,
                nowMs: srv.zonedDateTimeToUtcMs(endingMonday, '16:15', tz, 0),
                uiLang: 'en'
            });
            assert.strictEqual(disabledFire.some((c) => c.mealStage === 'ending'), false);

            const completedNoFire = srv.evaluateMealBreakReminders({
                settings: { ...savedCfg, timezone: tz, mealRemindersEnabled: true, mealRemindersPaused: false, mealBreakEndingLeadMinutes: 5 },
                todayItems: evalItems,
                nowMs: srv.zonedDateTimeToUtcMs(endingMonday, '19:16', tz, 0),
                uiLang: 'en'
            });
            assert.strictEqual(completedNoFire.some((c) => c.mealStage === 'ending' && c.refId === 904), false);

            // Al editar/posponer un bloque con nueva hora_fin, limpia claves previas meal-end:* / meal-ending:*
            const staleEndKey = `1:meal-end:${endTimeItem.id}:${testMonday}:17:45`;
            reminderStatesMap.set(staleEndKey, {
                usuario_id: 1,
                clave_unica: `meal-end:${endTimeItem.id}:${testMonday}:17:45`,
                tipo: 'meals',
                ref_id: endTimeItem.id,
                titulo: 'Descanso calculado',
                mensaje: '',
                estado: 'dismissed',
                snooze_hasta: null,
                enviado_push_en: null
            });
            const updateEndRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { id: endTimeItem.id, fecha: testMonday, tipo: 'break', titulo: 'Descanso ajustado', hora_programada: '17:00', hora_fin: '17:55' }
            });
            assert.strictEqual(updateEndRes.status, 200);
            assert.strictEqual(JSON.parse(updateEndRes.body).item.duracion_min, 55);
            assert.strictEqual(reminderStatesMap.has(staleEndKey), false);
        } finally {
            global.fetch = origFetch;
            await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    ...origSettings,
                    mealRemindersEnabled: origSettings.mealRemindersEnabled ?? false,
                    mealRemindersPaused: origSettings.mealRemindersPaused ?? false,
                    mealBreakEndingLeadMinutes: origSettings.mealBreakEndingLeadMinutes ?? 5,
                    mandatoryMealsConfigured: origSettings.mandatoryMealsConfigured ?? false,
                    mandatoryMealsSchedule: origSettings.mandatoryMealsSchedule,
                    breakAndNapSchedule: origSettings.breakAndNapSchedule ?? []
                }
            }).catch(() => {});
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('libera horarios de tareas completadas y skipeadas en Agenda/Entrenamiento, bloquea reactivación en conflicto (409) y respeta isFixedBlocker en cascada', async () => {
        const backupAgenda = [...agendaInserts];
        const backupWorkout = [...workoutInserts];
        const backupMealBreak = [...mealBreakInserts];
        const backupStates = new Map(reminderStatesMap);

        try {
            agendaInserts.length = 0;
            workoutInserts.length = 0;
            mealBreakInserts.length = 0;
            reminderStatesMap.clear();

            const testDate = '2027-06-14';
            const cascadeDate = '2027-06-15';

            // 1. Agenda: tarea completada (done) y skipeada (skipped) liberan su horario; reactivar en conflicto -> 409 AGENDA_TIME_CONFLICT
            const createA = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-A' },
                body: {
                    fecha: testDate,
                    bloque: 'manana',
                    hora: '10:00',
                    titulo: 'Tarea A Personal',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 60
                }
            });
            assert.strictEqual(createA.status, 201);
            const idA = JSON.parse(createA.body).item.id;

            const markADone = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idA}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', completada: 1 }
            });
            assert.strictEqual(markADone.status, 200);
            assert.strictEqual(JSON.parse(markADone.body).estado, 'done');

            // Crear actividad B (10:30, 30m, Universidad) sobre A ya completada -> HTTP 201
            const createB = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-B' },
                body: {
                    fecha: testDate,
                    bloque: 'escuela',
                    hora: '10:30',
                    titulo: 'Actividad B Universidad',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createB.status, 201, 'Horario de actividad done debe quedar libre');
            const idB = JSON.parse(createB.body).item.id;
            assert.ok(idB > 0);

            // Crear actividad C (15:00, 30m), marcarla skipped y crear D (15:00, 30m) -> HTTP 201
            const createC = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-C' },
                body: {
                    fecha: testDate,
                    bloque: 'tarde',
                    hora: '15:00',
                    titulo: 'Tarea C Omitible',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createC.status, 201);
            const idC = JSON.parse(createC.body).item.id;

            const markCSkipped = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idC}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'skipped' }
            });
            assert.strictEqual(markCSkipped.status, 200);

            const createD = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-D' },
                body: {
                    fecha: testDate,
                    bloque: 'tarde',
                    hora: '15:00',
                    titulo: 'Actividad D Tarde',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createD.status, 201, 'Horario de actividad skipped debe quedar libre');
            const idD = JSON.parse(createD.body).item.id;

            // Crear E activa (10:30, todo) sobre B activa -> HTTP 409 AGENDA_TIME_CONFLICT
            const clashE = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-E' },
                body: {
                    fecha: testDate,
                    bloque: 'manana',
                    hora: '10:30',
                    titulo: 'Actividad E Choque',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 20
                }
            });
            assert.strictEqual(clashE.status, 409);
            assert.strictEqual(JSON.parse(clashE.body).code, 'AGENDA_TIME_CONFLICT');

            // Reactivar A (done -> todo) mientras B (10:30-11:00) ocupa su horario -> HTTP 409 AGENDA_TIME_CONFLICT
            const reactivateAToggle = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idA}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'todo', completada: 0 }
            });
            assert.strictEqual(reactivateAToggle.status, 409);
            assert.strictEqual(JSON.parse(reactivateAToggle.body).code, 'AGENDA_TIME_CONFLICT');
            assert.strictEqual(agendaInserts.find((a) => a.id === idA).estado, 'done', 'Estado de A no debe mutar tras 409');

            const reactivateAPut = await request({
                port,
                method: 'PUT',
                reqPath: `/api/update-agenda/${idA}`,
                headers: { Cookie: adminCookie },
                body: {
                    fecha: testDate,
                    bloque: 'manana',
                    hora: '10:00',
                    titulo: 'Tarea A Personal',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'todo',
                    duracion_min: 60
                }
            });
            assert.strictEqual(reactivateAPut.status, 409);
            assert.strictEqual(JSON.parse(reactivateAPut.body).code, 'AGENDA_TIME_CONFLICT');

            // Reactivar C (skipped -> todo) mientras D (15:00) ocupa ese horario -> HTTP 409 AGENDA_TIME_CONFLICT
            const reactivateCToggle = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idC}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'todo' }
            });
            assert.strictEqual(reactivateCToggle.status, 409);
            assert.strictEqual(JSON.parse(reactivateCToggle.body).code, 'AGENDA_TIME_CONFLICT');

            // 2. Cruces con Entrenamiento: workout sobre Agenda done/skipped -> 201; Agenda sobre workout completado/omitido -> 201
            assert.strictEqual((await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idD}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', completada: 1 }
            })).status, 200);

            const wkOverDoneAndSkipped = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: testDate,
                    titulo: 'Fuerza 15h',
                    hora_programada: '15:00',
                    duracion_programada_min: 60
                }
            });
            assert.strictEqual(wkOverDoneAndSkipped.status, 201, 'Workout no debe chocar con tareas done/skipped');
            const wkId1 = JSON.parse(wkOverDoneAndSkipped.body).item.id;

            assert.strictEqual((await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId1}/start`,
                headers: { Cookie: adminCookie },
                body: {}
            })).status, 200);
            assert.strictEqual((await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId1}/finish`,
                headers: { Cookie: adminCookie },
                body: {}
            })).status, 200);

            const agOverCompletedWk = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-ag-over-done-wk' },
                body: {
                    fecha: testDate,
                    bloque: 'tarde',
                    hora: '15:15',
                    titulo: 'Lectura tras workout completado',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(agOverCompletedWk.status, 201, 'Entrenamiento completado debe liberar su horario');

            const skipWkDate = '2027-06-16';
            const wkToSkipRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: skipWkDate,
                    titulo: 'Cardio 18h',
                    hora_programada: '18:00',
                    duracion_programada_min: 45
                }
            });
            assert.strictEqual(wkToSkipRes.status, 201);
            const wkId2 = JSON.parse(wkToSkipRes.body).item.id;

            assert.strictEqual((await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId2}/skip`,
                headers: { Cookie: adminCookie },
                body: {}
            })).status, 200);

            const agOverSkippedWk = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-ag-over-skip-wk' },
                body: {
                    fecha: skipWkDate,
                    bloque: 'tarde',
                    hora: '18:00',
                    titulo: 'Revisión tras workout omitido',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(agOverSkippedWk.status, 201, 'Entrenamiento omitido debe liberar su horario');

            // 3. Cascada al posponer: tarea done conserva su hora intacta pero no bloquea que otra tarea pospuesta ocupe esa hora;
            //    y bloque fijo sintético isFixedBlocker: true de Entrenamiento sí bloquea durante shift_agenda_block.
            const createDoneFixed = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-casc-done' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '09:15',
                    titulo: 'Histórico Completado',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'done',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createDoneFixed.status, 201);
            const doneFixedId = JSON.parse(createDoneFixed.body).item.id;

            const createMovable = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-casc-move' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'manana',
                    hora: '09:00',
                    titulo: 'Tarea Pospuesta',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 15
                }
            });
            assert.strictEqual(createMovable.status, 201);
            const movableId = JSON.parse(createMovable.body).item.id;

            const postponeIntoDone = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${movableId}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 15 }
            });
            assert.strictEqual(postponeIntoDone.status, 200);
            assert.strictEqual(JSON.parse(postponeIntoDone.body).hora, '09:15', 'Tarea pospuesta debe poder ocupar las 09:15 liberadas por la tarea done');
            assert.strictEqual(agendaInserts.find((a) => a.id === doneFixedId).hora, '09:15', 'Tarea done histórica debe mantener intacta su hora original');

            // shift_agenda_block con isFixedBlocker: true empuja actividad activa fuera de 16:00-17:00 hacia hueco libre de tarea done en 17:00
            const createDone1700 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-shift-done17' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'tarde',
                    hora: '17:00',
                    titulo: 'Done a las 17:00',
                    tipo: 'tarea',
                    categoria: 'personal',
                    estado: 'done',
                    duracion_min: 45
                }
            });
            assert.strictEqual(createDone1700.status, 201);
            const done1700Id = JSON.parse(createDone1700.body).item.id;

            const createTodo1615 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'nonblock-shift-todo1615' },
                body: {
                    fecha: cascadeDate,
                    bloque: 'tarde',
                    hora: '16:15',
                    titulo: 'Activa tarde',
                    tipo: 'tarea',
                    categoria: 'personal',
                    duracion_min: 30
                }
            });
            assert.strictEqual(createTodo1615.status, 201);
            const todo1615Id = JSON.parse(createTodo1615.body).item.id;

            const wkShiftRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: cascadeDate,
                    titulo: 'Entrenamiento 16h',
                    hora_programada: '16:00',
                    duracion_programada_min: 60,
                    conflictResolution: 'shift_agenda_block'
                }
            });
            assert.strictEqual(wkShiftRes.status, 201);
            assert.strictEqual(JSON.parse(wkShiftRes.body).action, 'shifted_agenda_block');
            assert.strictEqual(agendaInserts.find((a) => a.id === todo1615Id).hora, '17:00', 'isFixedBlocker de workout debe empujar la tarea activa fuera de 16:00-17:00 hacia 17:00 libre');
            assert.strictEqual(agendaInserts.find((a) => a.id === done1700Id).hora, '17:00', 'Tarea done en 17:00 debe conservar su hora histórica');
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            reminderStatesMap.clear();
            for (const [k, v] of backupStates.entries()) {
                reminderStatesMap.set(k, v);
            }
        }
    });

    it('aplica rate limit contra fuerza bruta en login y saturación DoS en endpoints API', async () => {
        // 1. Fuerza bruta en login (10 intentos fallidos -> el 11° devuelve 429 con Retry-After)
        let blockedLoginRes = null;
        for (let i = 1; i <= 12; i++) {
            const res = await request({
                port,
                method: 'POST',
                reqPath: '/api/auth/login',
                body: { email: 'medico@example.com', password: `WrongAttempt${i}!` }
            });
            if (res.status === 429) {
                blockedLoginRes = res;
                break;
            }
            assert.strictEqual(res.status, 401);
        }
        assert.ok(blockedLoginRes, 'Debe activar 429 Too Many Requests tras múltiples intentos fallidos de login');
        assert.ok(Number(blockedLoginRes.headers['retry-after']) >= 1, 'Debe incluir cabecera Retry-After');
        assert.ok(blockedLoginRes.headers['x-ratelimit-limit'], 'Debe incluir X-RateLimit-Limit');
        assert.strictEqual(blockedLoginRes.headers['x-ratelimit-remaining'], '0');

        // 2. Protección contra saturación en /api/pull-text (pcPullLimiter = 60 req/min por IP)
        let blockedPullRes = null;
        for (let i = 1; i <= 65; i++) {
            const res = await request({ port, reqPath: '/api/pull-text' });
            if (res.status === 429) {
                blockedPullRes = res;
                break;
            }
            assert.strictEqual(res.status, 200);
        }
        assert.ok(blockedPullRes, 'Debe devolver 429 al exceder el límite de peticiones en /api/pull-text');
        assert.ok(Number(blockedPullRes.headers['retry-after']) >= 1);
        assert.strictEqual(blockedPullRes.headers['x-ratelimit-remaining'], '0');
    });

    it('mantiene visibles bloques en_progreso del día anterior con isCarryOverFromPreviousDay hasta completarse y respeta cascada estricta por colisión en dominó', async () => {
        const srv = require('../server');
        const backupAgenda = agendaInserts.map((x) => ({ ...x }));
        const backupWorkout = workoutInserts.map((x) => ({ ...x }));
        const backupMealBreak = mealBreakInserts.map((x) => ({ ...x }));

        const yesterday = '2027-06-10';
        const today = '2027-06-11';
        const dominoDate = '2027-06-12';

        try {
            // =========================================================================
            // PARTE 1: Bloques en_progreso del día anterior (Meals/Breaks/Siestas)
            // =========================================================================
            const saveYesterdayBreak = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: yesterday,
                    tipo: 'break',
                    titulo: 'YouTube Nocturno',
                    hora_programada: '23:45',
                    hora_fin: '00:10'.length ? undefined : '23:55',
                    duracion_min: 30
                }
            });
            assert.strictEqual(saveYesterdayBreak.status, 201);
            const carryBreakId = JSON.parse(saveYesterdayBreak.body).item.id;

            const startYesterdayBreak = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${carryBreakId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: yesterday }
            });
            assert.strictEqual(startYesterdayBreak.status, 200);
            assert.strictEqual(JSON.parse(startYesterdayBreak.body).item.estado, 'en_progreso');

            // Consultar HOY -> debe incluir carry-over en_progreso de ayer sin romper conteo 0/3 de comidas
            const getTodayRes = await request({
                port,
                reqPath: `/api/get-meals-breaks?begin=${today}&end=${today}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(getTodayRes.status, 200);
            const todayJson = JSON.parse(getTodayRes.body);
            assert.strictEqual(todayJson.summary.mealsTotal, 3);
            assert.strictEqual(todayJson.summary.mealsCompleted, 0);
            assert.ok(Array.isArray(todayJson.carryOverInProgress));
            const carryEntry = todayJson.carryOverInProgress.find((i) => Number(i.id) === Number(carryBreakId));
            assert.ok(carryEntry, 'Debe exponer el bloque en_progreso de ayer en carryOverInProgress');
            assert.strictEqual(carryEntry.isCarryOverFromPreviousDay, true);
            assert.strictEqual(carryEntry.fechaOriginal, yesterday);
            const carryInItems = todayJson.items.find((i) => Number(i.id) === Number(carryBreakId));
            assert.ok(carryInItems && carryInItems.isCarryOverFromPreviousDay === true);

            // Mientras sigue en_progreso puede posponerse; luego al completarse debe desaparecer de hoy
            const completeCarry = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${carryBreakId}/complete`,
                headers: { Cookie: adminCookie },
                body: { fecha: yesterday }
            });
            assert.strictEqual(completeCarry.status, 200);
            assert.strictEqual(JSON.parse(completeCarry.body).item.estado, 'completado');

            const getTodayAfterRes = await request({
                port,
                reqPath: `/api/get-meals-breaks?begin=${today}&end=${today}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(getTodayAfterRes.status, 200);
            const todayAfterJson = JSON.parse(getTodayAfterRes.body);
            assert.strictEqual(todayAfterJson.carryOverInProgress.length, 0, 'Ya completado no debe aparecer como carry-over hoy');
            assert.strictEqual(
                todayAfterJson.items.some((i) => Number(i.id) === Number(carryBreakId)),
                false,
                'El bloque completado de ayer no debe seguir listado hoy'
            );

            // Debe conservarse completado en su fecha original
            const getYesterdayRes = await request({
                port,
                method: 'GET',
                reqPath: `/api/get-meals-breaks?begin=${yesterday}&end=${yesterday}`,
                headers: { Cookie: adminCookie }
            });
            const yJson = JSON.parse(getYesterdayRes.body);
            const ySaved = yJson.items.find((i) => Number(i.id) === Number(carryBreakId));
            assert.ok(ySaved && ySaved.estado === 'completado' && ySaved.fecha === yesterday);

            // =========================================================================
            // PARTE 2: Efecto dominó ESTRICTO por colisión (unit + HTTP + shift_agenda_block)
            // =========================================================================
            // 2a. Unit computeSameDayCascadePostpone: A (09:00-09:15) +30m -> 09:30-09:45, B (10:00-10:15) -> NO se mueve
            const planNoClash = srv.computeSameDayCascadePostpone({
                targetItem: { id: 901, fecha: dominoDate, hora: '09:00', duracion_min: 15, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                newStartMin: 9 * 60 + 30,
                sameDayItems: [
                    { id: 901, fecha: dominoDate, hora: '09:00', duracion_min: 15, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                    { id: 902, fecha: dominoDate, hora: '10:00', duracion_min: 15, categoria: 'personal', bloque: 'manana', estado: 'todo' }
                ]
            });
            assert.strictEqual(planNoClash.targetFinalHora, '09:30');
            assert.strictEqual(planNoClash.cascadedCount, 0);

            // 2b. HTTP PATCH /api/postpone-agenda/:id:
            // A (09:00-09:30) +30m -> 09:30-10:00 choca B (09:45-10:15) -> 10:00-10:30 choca C (10:20-10:40) -> 10:30-10:50; D (11:00-11:30) NO choca -> queda en 11:00
            const mkItem = async (key, payload) => {
                const r = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/insert-agenda',
                    headers: { Cookie: adminCookie, 'X-Idempotency-Key': key },
                    body: { fecha: dominoDate, bloque: 'manana', categoria: 'personal', tipo: 'tarea', ...payload }
                });
                assert.strictEqual(r.status, 201);
                return JSON.parse(r.body).item.id;
            };
            const idA = await mkItem('domino-A', { hora: '09:00', duracion_min: 30, titulo: 'Domino A' });
            const idB = await mkItem('domino-B', { hora: '09:45', duracion_min: 30, titulo: 'Domino B' });
            const idC = await mkItem('domino-C', { hora: '10:20', duracion_min: 20, titulo: 'Domino C' });
            const idD = await mkItem('domino-D', { hora: '11:00', duracion_min: 30, titulo: 'Domino D' });

            const postponeARes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/postpone-agenda/${idA}`,
                headers: { Cookie: adminCookie },
                body: { offsetMinutes: 30 }
            });
            assert.strictEqual(postponeARes.status, 200);
            const postponeAJson = JSON.parse(postponeARes.body);
            assert.strictEqual(postponeAJson.hora, '09:30');
            assert.strictEqual(postponeAJson.cascadedCount, 2);
            assert.strictEqual(agendaInserts.find((a) => a.id === idA).hora, '09:30');
            assert.strictEqual(agendaInserts.find((a) => a.id === idB).hora, '10:00');
            assert.strictEqual(agendaInserts.find((a) => a.id === idC).hora, '10:30');
            assert.strictEqual(agendaInserts.find((a) => a.id === idD).hora, '11:00', 'D en 11:00 no choca con C movida a 10:30-10:50 y debe permanecer en 11:00');

            // Verificar también directamente la cadena exacta A(09:00-09:30)->B(09:45-10:15)->C(10:10-10:30)->D(11:00-11:30)
            const unitDominoPlan = srv.computeSameDayCascadePostpone({
                targetItem: { id: 911, fecha: dominoDate, hora: '09:00', duracion_min: 30, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                newStartMin: 9 * 60 + 30,
                sameDayItems: [
                    { id: 911, fecha: dominoDate, hora: '09:00', duracion_min: 30, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                    { id: 912, fecha: dominoDate, hora: '09:45', duracion_min: 30, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                    { id: 913, fecha: dominoDate, hora: '10:10', duracion_min: 20, categoria: 'personal', bloque: 'manana', estado: 'todo' },
                    { id: 914, fecha: dominoDate, hora: '11:00', duracion_min: 30, categoria: 'personal', bloque: 'manana', estado: 'todo' }
                ]
            });
            assert.strictEqual(unitDominoPlan.targetFinalHora, '09:30');
            assert.strictEqual(unitDominoPlan.cascadedCount, 2);
            assert.strictEqual(unitDominoPlan.cascadedItems.find((x) => x.id === 912)?.newHora, '10:00');
            assert.strictEqual(unitDominoPlan.cascadedItems.find((x) => x.id === 913)?.newHora, '10:30');

            // 2c. shift_agenda_block solo-por-colisión en Workout (16:00-17:00) y en Comida/Break (21:00-21:40)
            const idT1 = await mkItem('domino-T1', { bloque: 'tarde', hora: '16:15', duracion_min: 30, titulo: 'Tarde 1' });
            const idT2 = await mkItem('domino-T2', { bloque: 'tarde', hora: '17:15', duracion_min: 20, titulo: 'Tarde 2 Libre' });
            const wkDominoRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dominoDate, titulo: 'Workout Domino', hora_programada: '16:00', duracion_programada_min: 60, conflictResolution: 'shift_agenda_block' }
            });
            assert.strictEqual(wkDominoRes.status, 201);
            assert.strictEqual(agendaInserts.find((a) => a.id === idT1).hora, '17:00');
            assert.strictEqual(agendaInserts.find((a) => a.id === idT2).hora, '17:30', 'Tarde 2 (17:15) chocó con T1 movida a 17:00-17:30 -> pasa a 17:30');

            const idT3Far = await mkItem('domino-T3', { bloque: 'tarde', hora: '18:15', duracion_min: 20, titulo: 'Tarde 3 Sin Choque' });
            const idN1 = await mkItem('domino-N1', { bloque: 'noche', hora: '21:15', duracion_min: 25, titulo: 'Noche 1 Choca Cena' });
            const idN2Far = await mkItem('domino-N2', { bloque: 'noche', hora: '22:15', duracion_min: 30, titulo: 'Noche 2 Sin Choque' });
            const dinnerShiftRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/meal:${dominoDate}:dinner/postpone`,
                headers: { Cookie: adminCookie },
                body: { hora_programada: '21:00', duracion_min: 40, conflictResolution: 'shift_agenda_block' }
            });
            assert.strictEqual(dinnerShiftRes.status, 201);
            assert.strictEqual(agendaInserts.find((a) => a.id === idN1).hora, '21:40');
            assert.strictEqual(agendaInserts.find((a) => a.id === idN2Far).hora, '22:15', 'Noche 2 (22:15) no choca con N1 (21:40-22:05) y queda intacta');
            assert.strictEqual(agendaInserts.find((a) => a.id === idT3Far).hora, '18:15');
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
        }
    });

    it('control de ejecución en tiempo real: sesión única activa (409 ACTIVE_SESSION_CONFLICT), Play exacto, /extend, redondeo a 5 min + dominó y defaultAgendaLayout unified', async () => {
        const srv = require('../server');
        const backupAgenda = agendaInserts.map((x) => ({ ...x }));
        const backupWorkout = workoutInserts.map((x) => ({ ...x }));
        const backupMealBreak = mealBreakInserts.map((x) => ({ ...x }));
        const backupSettings = userSettingsMap.get(1);

        try {
            // Limpiar sesiones previas residuales del store compartido en memoria
            agendaInserts.forEach((a) => {
                if (String(a.estado || '').toLowerCase() === 'in_progress') {
                    a.estado = 'done';
                    a.completada = 1;
                }
            });
            workoutInserts.forEach((w) => {
                if (['en_progreso', 'pausado'].includes(String(w.estado || '').toLowerCase())) {
                    w.estado = 'completado';
                }
            });
            mealBreakInserts.forEach((m) => {
                if (String(m.estado || '').toLowerCase() === 'en_progreso') {
                    m.estado = 'completado';
                }
            });

            // 1. Unit tests de roundUpMinutesToNext5
            assert.strictEqual(srv.roundUpMinutesToNext5(22 * 60 + 18), 22 * 60 + 20, '22:18 -> 22:20');
            assert.strictEqual(srv.roundUpMinutesToNext5(23 * 60 + 12), 23 * 60 + 15, '23:12 -> 23:15');
            assert.strictEqual(srv.roundUpMinutesToNext5(22 * 60 + 15), 22 * 60 + 15, '22:15 -> 22:15');
            assert.strictEqual(srv.roundUpMinutesToNext5(22 * 60 + 16), 22 * 60 + 20, '22:16 -> 22:20');

            // 2. Exclusividad de sesión única activa (409 ACTIVE_SESSION_CONFLICT)
            const exDate = '2027-08-10';
            const ag1Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'excl-ag-1' },
                body: { fecha: exDate, bloque: 'manana', hora: '09:00', actividad: 'Estudio Activo', tipo: 'tarea', categoria: 'personal', duracion_min: 30, estado: 'in_progress' }
            });
            assert.strictEqual(ag1Res.status, 201);
            const ag1Id = JSON.parse(ag1Res.body).item.id;
            assert.ok(JSON.parse(ag1Res.body).item.en_progreso_desde, 'in_progress debe guardar en_progreso_desde');

            const ag2Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'excl-ag-2' },
                body: { fecha: exDate, bloque: 'manana', hora: '10:00', actividad: 'Otra Actividad', tipo: 'tarea', categoria: 'personal', duracion_min: 30 }
            });
            assert.strictEqual(ag2Res.status, 201);
            const ag2Id = JSON.parse(ag2Res.body).item.id;

            const wkExclRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: exDate, titulo: 'Fuerza Vespertina', hora_programada: '18:00', duracion_programada_min: 60 }
            });
            assert.strictEqual(wkExclRes.status, 201);
            const wkExclId = JSON.parse(wkExclRes.body).item.id;

            const brkExclRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: exDate, tipo: 'break', titulo: 'Break Café', hora_programada: '11:30', duracion_min: 20 }
            });
            assert.strictEqual(brkExclRes.status, 201);
            const brkExclId = JSON.parse(brkExclRes.body).item.id;

            // Mientras Agenda ag1 está in_progress -> iniciar Workout, Break u otra Agenda devuelve 409 ACTIVE_SESSION_CONFLICT
            const clashWk = await request({ port, method: 'POST', reqPath: `/api/workout/${wkExclId}/start`, headers: { Cookie: adminCookie }, body: {} });
            assert.strictEqual(clashWk.status, 409);
            assert.strictEqual(JSON.parse(clashWk.body).code, 'ACTIVE_SESSION_CONFLICT');
            assert.strictEqual(JSON.parse(clashWk.body).activeSession.domain, 'agenda');

            const clashBrk = await request({ port, method: 'POST', reqPath: `/api/meals-breaks/${brkExclId}/start`, headers: { Cookie: adminCookie }, body: {} });
            assert.strictEqual(clashBrk.status, 409);
            assert.strictEqual(JSON.parse(clashBrk.body).code, 'ACTIVE_SESSION_CONFLICT');
            assert.strictEqual(JSON.parse(clashBrk.body).activeSession.domain, 'agenda');

            const clashAg2 = await request({ port, method: 'PATCH', reqPath: `/api/agenda/${ag2Id}/estado`, headers: { Cookie: adminCookie }, body: { estado: 'in_progress' } });
            assert.strictEqual(clashAg2.status, 409);
            assert.strictEqual(JSON.parse(clashAg2.body).code, 'ACTIVE_SESSION_CONFLICT');

            // Extender ag1 en curso (+15m y targetEndTime)
            const agExtRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/agenda/${ag1Id}/extend`,
                headers: { Cookie: adminCookie },
                body: { extraMinutes: 15 }
            });
            assert.strictEqual(agExtRes.status, 200);
            assert.strictEqual(JSON.parse(agExtRes.body).duracion_min, 45);
            assert.strictEqual(JSON.parse(agExtRes.body).endHora, '09:45');

            // Completar ag1 -> ahora permite iniciar el Break
            const doneAg1 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${ag1Id}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', completada: 1 }
            });
            assert.strictEqual(doneAg1.status, 200);

            // 3. Play guarda hora exacta + Extender (+5, +10, targetEndTime) y bloqueo desde meals
            const startBrk = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${brkExclId}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${exDate}T14:12:25` }
            });
            assert.strictEqual(startBrk.status, 200);
            const brkStarted = JSON.parse(startBrk.body).item;
            assert.ok(brkStarted.hora_inicio_real, 'Debe guardar hora_inicio_real');
            assert.strictEqual(brkStarted.hora, '14:12', 'hora_programada debe actualizarse a la hora exacta del Play');
            assert.strictEqual(brkStarted.hora_fin, '14:32', 'hora_fin debe recalcularse a playStart + 20m');

            // Con Break en curso -> Agenda y Workout devuelven 409 ACTIVE_SESSION_CONFLICT
            const clashAg2FromMeal = await request({ port, method: 'PATCH', reqPath: `/api/toggle-agenda/${ag2Id}`, headers: { Cookie: adminCookie }, body: { estado: 'in_progress' } });
            assert.strictEqual(clashAg2FromMeal.status, 409);
            assert.strictEqual(JSON.parse(clashAg2FromMeal.body).code, 'ACTIVE_SESSION_CONFLICT');
            assert.strictEqual(JSON.parse(clashAg2FromMeal.body).activeSession.domain, 'meals');

            const clashWkFromMeal = await request({ port, method: 'POST', reqPath: `/api/workout/${wkExclId}/start`, headers: { Cookie: adminCookie }, body: {} });
            assert.strictEqual(clashWkFromMeal.status, 409);
            assert.strictEqual(JSON.parse(clashWkFromMeal.body).code, 'ACTIVE_SESSION_CONFLICT');

            // Extender break +5, +10 y targetEndTime
            const brkExt5 = await request({ port, method: 'POST', reqPath: `/api/meals-breaks/${brkExclId}/extend`, headers: { Cookie: adminCookie }, body: { extraMinutes: 5 } });
            assert.strictEqual(brkExt5.status, 200);
            assert.strictEqual(JSON.parse(brkExt5.body).duracion_min, 25);
            assert.strictEqual(JSON.parse(brkExt5.body).hora_fin, '14:37');

            const brkExt10 = await request({ port, method: 'POST', reqPath: `/api/meals-breaks/${brkExclId}/extend`, headers: { Cookie: adminCookie }, body: { extraMinutes: 10 } });
            assert.strictEqual(brkExt10.status, 200);
            assert.strictEqual(JSON.parse(brkExt10.body).duracion_min, 35);
            assert.strictEqual(JSON.parse(brkExt10.body).hora_fin, '14:47');

            const brkExtTarget = await request({ port, method: 'POST', reqPath: `/api/meals-breaks/${brkExclId}/extend`, headers: { Cookie: adminCookie }, body: { targetEndTime: '15:00' } });
            assert.strictEqual(brkExtTarget.status, 200);
            assert.strictEqual(JSON.parse(brkExtTarget.body).duracion_min, 48);
            assert.strictEqual(JSON.parse(brkExtTarget.body).hora_fin, '15:00');

            // Terminar break -> ya permite iniciar Workout y extenderlo
            const doneBrk = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${brkExclId}/complete`,
                headers: { Cookie: adminCookie },
                body: {}
            });
            assert.strictEqual(doneBrk.status, 200);

            const startWk = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkExclId}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${exDate}T18:10:00` }
            });
            assert.strictEqual(startWk.status, 200);
            assert.strictEqual(JSON.parse(startWk.body).item.hora, '18:10');
            assert.strictEqual(JSON.parse(startWk.body).item.endHora, '19:10');

            const wkExt10 = await request({ port, method: 'POST', reqPath: `/api/workout/${wkExclId}/extend`, headers: { Cookie: adminCookie }, body: { extraMinutes: 10 } });
            assert.strictEqual(wkExt10.status, 200);
            assert.strictEqual(JSON.parse(wkExt10.body).duracion_programada_min, 70);
            assert.strictEqual(JSON.parse(wkExt10.body).endHora, '19:20');

            const wkExtTarget = await request({ port, method: 'POST', reqPath: `/api/workout/${wkExclId}/extend`, headers: { Cookie: adminCookie }, body: { targetEndTime: '19:35' } });
            assert.strictEqual(wkExtTarget.status, 200);
            assert.strictEqual(JSON.parse(wkExtTarget.body).duracion_programada_min, 85);
            assert.strictEqual(JSON.parse(wkExtTarget.body).endHora, '19:35');

            assert.strictEqual((await request({ port, method: 'POST', reqPath: `/api/workout/${wkExclId}/finish`, headers: { Cookie: adminCookie }, body: {} })).status, 200);

            // 4. Redondeo a múltiplos de 5 min al terminar tarde + corrimiento dominó en los 3 módulos
            // Caso A: Atrasada 08:00 (no tocar), en progreso 21:30 termina 22:18 -> 22:00 (30m) pasa a 22:20-22:50, 22:40 (20m) pasa a 22:50-23:10, 23:30 (20m) queda intacta
            const ovDate = '2027-08-15';
            const mkAg = async (key, payload) => {
                const r = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/insert-agenda',
                    headers: { Cookie: adminCookie, 'X-Idempotency-Key': key },
                    body: { fecha: ovDate, categoria: 'personal', tipo: 'tarea', ...payload }
                });
                assert.strictEqual(r.status, 201);
                return JSON.parse(r.body).item.id;
            };
            const idOverdue08 = await mkAg('ov-08', { bloque: 'manana', hora: '08:00', duracion_min: 20, actividad: 'Atrasada 8 AM' });
            const idActive2130 = await mkAg('ov-2130', { bloque: 'noche', hora: '21:30', duracion_min: 30, actividad: 'Trabajo 21:30', estado: 'in_progress' });
            const idNext2200 = await mkAg('ov-2200', { bloque: 'noche', hora: '22:00', duracion_min: 30, actividad: 'Tarea 22:00' });
            const idDomino2240 = await mkAg('ov-2240', { bloque: 'noche', hora: '22:40', duracion_min: 20, actividad: 'Tarea 22:40' });
            const idFar2330 = await mkAg('ov-2330', { bloque: 'noche', hora: '23:30', duracion_min: 20, actividad: 'Tarea Lejana 23:30' });

            const finishLateRes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${idActive2130}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', finishTime: '22:18' }
            });
            assert.strictEqual(finishLateRes.status, 200);
            const finishLateJson = JSON.parse(finishLateRes.body);
            assert.strictEqual(finishLateJson.overrunShiftedCount, 2);
            assert.strictEqual(finishLateJson.roundedFinishHora, '22:20');
            assert.strictEqual(agendaInserts.find((a) => a.id === idOverdue08).hora, '08:00', 'Atrasada de 08:00 NO debe moverse');
            assert.strictEqual(agendaInserts.find((a) => a.id === idNext2200).hora, '22:20', '22:00 debe recorrerse a 22:20');
            assert.strictEqual(agendaInserts.find((a) => a.id === idDomino2240).hora, '22:50', '22:40 debe recorrerse en dominó a 22:50');
            assert.strictEqual(agendaInserts.find((a) => a.id === idFar2330).hora, '23:30', '23:30 sin choque NO debe moverse');

            // Caso B: 23:12 -> redondea a 23:15 y recorre pendiente de 23:00 a 23:15
            const ovDateB = '2027-08-16';
            const idRun2230 = await mkAg('ovB-2230', { fecha: ovDateB, bloque: 'noche', hora: '22:30', duracion_min: 30, actividad: 'Bloque 22:30', estado: 'in_progress' });
            const idPending2300 = await mkAg('ovB-2300', { fecha: ovDateB, bloque: 'noche', hora: '23:00', duracion_min: 20, actividad: 'Cierre 23:00' });
            const finish2312 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${idRun2230}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', finishTime: '23:12' }
            });
            assert.strictEqual(finish2312.status, 200);
            const finish2312Json = JSON.parse(finish2312.body);
            assert.strictEqual(finish2312Json.overrunShiftedCount, 1);
            assert.strictEqual(finish2312Json.roundedFinishHora, '23:15');
            assert.strictEqual(agendaInserts.find((a) => a.id === idPending2300).hora, '23:15');

            // 5. Configuración defaultAgendaLayout: 'unified' en PUT/GET /api/settings
            const putUnified = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: { defaultAgendaLayout: 'unified' }
            });
            assert.strictEqual(putUnified.status, 200);
            assert.strictEqual(JSON.parse(putUnified.body).settings.defaultAgendaLayout, 'unified');

            const getUnified = await request({ port, reqPath: '/api/settings', headers: { Cookie: adminCookie } });
            assert.strictEqual(getUnified.status, 200);
            assert.strictEqual(JSON.parse(getUnified.body).settings.defaultAgendaLayout, 'unified');
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('zero-collision /extend, exact completion timing y reanudación inteligente (Agenda, Meals, Workout)', async () => {
        const srv = require('../server');
        const backupAgenda = agendaInserts.map((x) => ({ ...x }));
        const backupWorkout = workoutInserts.map((x) => ({ ...x }));
        const backupMealBreak = mealBreakInserts.map((x) => ({ ...x }));
        const backupReminders = new Map(
            Array.from(reminderStatesMap.entries()).map(([k, v]) => [k, v ? { ...v } : v])
        );
        const backupSettings = userSettingsMap.get(1);

        try {
            // Limpiar sesiones previas residuales para iniciar sin conflictos de sesión única activa
            agendaInserts.forEach((a) => {
                if (String(a.estado || '').toLowerCase() === 'in_progress') {
                    a.estado = 'done';
                    a.completada = 1;
                }
            });
            workoutInserts.forEach((w) => {
                if (['en_progreso', 'pausado'].includes(String(w.estado || '').toLowerCase())) {
                    w.estado = 'completado';
                }
            });
            mealBreakInserts.forEach((m) => {
                if (String(m.estado || '').toLowerCase() === 'en_progreso') {
                    m.estado = 'completado';
                }
            });

            const tz = 'America/Monterrey';
            const setSettingsRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    timezone: tz,
                    workoutSchedule: [],
                    breakAndNapSchedule: [],
                    mandatoryMealsSchedule: [
                        { slot: 'breakfast', titulo: 'Desayuno', hora: '08:00', duracionMin: 30 },
                        { slot: 'lunch', titulo: 'Comida', hora: '15:00', duracionMin: 30 },
                        { slot: 'dinner', titulo: 'Cena', hora: '21:00', duracionMin: 30 }
                    ]
                }
            });
            assert.strictEqual(setSettingsRes.status, 200);

            // A. Unit tests sobre computeCompletedExactTiming y computeReopenedCompletedTiming
            const s0500 = srv.zonedDateTimeToUtcMs('2028-03-06', '05:00', tz, 0);
            const exactEarly = srv.computeCompletedExactTiming({
                startMs: s0500,
                currentDurMin: 30,
                originalDurMin: null,
                nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', '05:25', tz, 0)
            });
            assert.strictEqual(exactEarly.applied, true);
            assert.strictEqual(exactEarly.elapsedMin, 25);
            assert.strictEqual(exactEarly.nextDurationMin, 25);
            assert.strictEqual(exactEarly.nextOriginalDurMin, 30);

            const exactSubMin = srv.computeCompletedExactTiming({
                startMs: s0500,
                currentDurMin: 30,
                originalDurMin: null,
                nowMs: s0500 + 20 * 1000
            });
            assert.strictEqual(exactSubMin.applied, true);
            assert.strictEqual(exactSubMin.nextDurationMin, 1);

            const exactBeforeStart = srv.computeCompletedExactTiming({
                startMs: s0500,
                currentDurMin: 30,
                originalDurMin: null,
                nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', '04:50', tz, 0)
            });
            assert.strictEqual(exactBeforeStart.applied, false);
            assert.strictEqual(exactBeforeStart.nextDurationMin, 30);

            const exactDistant = srv.computeCompletedExactTiming({
                startMs: s0500,
                currentDurMin: 30,
                originalDurMin: null,
                nowMs: s0500 + 800 * 60000
            });
            assert.strictEqual(exactDistant.applied, false);
            assert.strictEqual(exactDistant.nextDurationMin, 30);

            const reopen0527 = srv.computeReopenedCompletedTiming({
                startMs: s0500,
                currentDurMin: 25,
                originalDurMin: 30,
                nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', '05:27', tz, 0),
                timeZone: tz
            });
            assert.strictEqual(reopen0527.mode, 'resume_original');
            assert.strictEqual(reopen0527.nextDurationMin, 30);
            assert.strictEqual(reopen0527.nextEndHora, '05:30');
            assert.strictEqual(reopen0527.hora_fin_real, null);
            assert.strictEqual(reopen0527.duracion_original_min, null);

            for (const hhmm of ['05:30', '05:32', '05:34']) {
                const r = srv.computeReopenedCompletedTiming({
                    startMs: s0500,
                    currentDurMin: 28,
                    originalDurMin: 30,
                    nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', hhmm, tz, 0),
                    timeZone: tz
                });
                assert.strictEqual(r.mode, 'extend_5m', `${hhmm} -> extend_5m`);
                assert.strictEqual(r.nextDurationMin, 35, `${hhmm} -> 35 min`);
                assert.strictEqual(r.nextEndHora, '05:35', `${hhmm} -> 05:35`);
            }
            for (const hhmm of ['05:35', '05:36']) {
                const r = srv.computeReopenedCompletedTiming({
                    startMs: s0500,
                    currentDurMin: 28,
                    originalDurMin: 30,
                    nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', hhmm, tz, 0),
                    timeZone: tz
                });
                assert.strictEqual(r.mode, 'extend_5m', `${hhmm} -> extend_5m`);
                assert.strictEqual(r.nextDurationMin, 40, `${hhmm} -> 40 min`);
                assert.strictEqual(r.nextEndHora, '05:40', `${hhmm} -> 05:40`);
            }

            const s2330 = srv.zonedDateTimeToUtcMs('2028-03-06', '23:30', tz, 0);
            const reopenMidnight = srv.computeReopenedCompletedTiming({
                startMs: s2330,
                currentDurMin: 25,
                originalDurMin: 25,
                nowMs: srv.zonedDateTimeToUtcMs('2028-03-06', '23:57', tz, 0),
                timeZone: tz
            });
            assert.strictEqual(reopenMidnight.mode, 'extend_5m');
            assert.strictEqual(reopenMidnight.nextEndHora, '00:00');
            assert.strictEqual(reopenMidnight.nextDurationMin, 30);

            const reopenDistant = srv.computeReopenedCompletedTiming({
                startMs: s0500,
                currentDurMin: 25,
                originalDurMin: 30,
                nowMs: s0500 + 600 * 60000,
                timeZone: tz
            });
            assert.strictEqual(reopenDistant.mode, 'outside_window');

            // B. Fix /api/agenda/:id/extend sin choques (Take a shower 13:58 -> 14:18 empuja Start the pickup truck 14:15 -> 14:23 sin tocar Comida 15:00 ni done/skipped)
            const d1 = '2028-03-06';
            const showerCreate = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d1, bloque: 'tarde', hora: '13:58', actividad: 'Take a shower', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(showerCreate.status, 201);
            const showerId = JSON.parse(showerCreate.body).item.id;

            const showerStart = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${showerId}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'in_progress', simulatedNow: `${d1}T13:58:00` }
            });
            assert.strictEqual(showerStart.status, 200);

            const pickupCreate = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d1, bloque: 'tarde', hora: '14:15', actividad: 'Start the pickup truck', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(pickupCreate.status, 201);
            const pickupId = JSON.parse(pickupCreate.body).item.id;

            const doneCreate = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d1, bloque: 'tarde', hora: '14:16', actividad: 'Done Static', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'done' }
            });
            assert.strictEqual(doneCreate.status, 201);
            const doneStaticId = JSON.parse(doneCreate.body).item.id;

            const skipCreate = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d1, bloque: 'tarde', hora: '14:17', actividad: 'Skipped Static', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'skipped' }
            });
            assert.strictEqual(skipCreate.status, 201);
            const skipStaticId = JSON.parse(skipCreate.body).item.id;

            const showerExt = await request({
                port,
                method: 'POST',
                reqPath: `/api/agenda/${showerId}/extend`,
                headers: { Cookie: adminCookie },
                body: { extraMinutes: 5, simulatedNow: `${d1}T14:10:00` }
            });
            assert.strictEqual(showerExt.status, 200);
            const showerExtBody = JSON.parse(showerExt.body);
            assert.strictEqual(showerExtBody.duracion_min, 20);
            assert.strictEqual(showerExtBody.endHora, '14:18');
            assert.strictEqual(showerExtBody.shiftedCount, 1);

            const pickupRowAfterExt = agendaInserts.find((r) => Number(r.id) === Number(pickupId));
            assert.strictEqual(String(pickupRowAfterExt.hora).slice(0, 5), '14:23');
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(doneStaticId)).hora).slice(0, 5), '14:16');
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(skipStaticId)).hora).slice(0, 5), '14:17');
            const d1SettingsRes = await request({
                port,
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(d1SettingsRes.status, 200);
            assert.strictEqual(
                JSON.parse(d1SettingsRes.body).settings.mandatoryMealsSchedule.find((m) => m.slot === 'lunch').hora,
                '15:00'
            );

            const showerDone = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${showerId}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d1}T14:18:00` }
            });
            assert.strictEqual(showerDone.status, 200);

            // C. /api/meals-breaks/:id/extend con cruce de medianoche (23:50 -> 00:10 empuja agenda 00:00 del día siguiente a 00:15)
            const d2 = '2028-03-07';
            const d2Next = '2028-03-08';
            const mbSave = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: d2, tipo: 'break', titulo: 'Descanso Nocturno', hora_programada: '23:50', duracion_min: 15 }
            });
            assert.ok(mbSave.status === 200 || mbSave.status === 201);
            const mbId = JSON.parse(mbSave.body).item.id;

            const mbStart = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mbId}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d2}T23:50:00` }
            });
            assert.strictEqual(mbStart.status, 200);

            const nextDayAgRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d2Next, bloque: 'noche', hora: '00:06', actividad: 'Cierre Nocturno', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(nextDayAgRes.status, 201);
            const nextDayAgId = JSON.parse(nextDayAgRes.body).item.id;

            const mbExt = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mbId}/extend`,
                headers: { Cookie: adminCookie },
                body: { extraMinutes: 5, simulatedNow: `${d2}T23:58:00` }
            });
            assert.strictEqual(mbExt.status, 200);
            const mbExtBody = JSON.parse(mbExt.body);
            assert.strictEqual(mbExtBody.duracion_min, 20);
            assert.strictEqual(mbExtBody.endHora, '00:10');
            assert.strictEqual(mbExtBody.shiftedCount, 1);

            const shiftedNextDayRow = agendaInserts.find((r) => Number(r.id) === Number(nextDayAgId));
            assert.strictEqual(String(shiftedNextDayRow.fecha).slice(0, 10), d2Next);
            assert.strictEqual(String(shiftedNextDayRow.hora).slice(0, 5), '00:15');

            const mbDone = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mbId}/complete`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d2Next}T00:10:00` }
            });
            assert.strictEqual(mbDone.status, 200);

            // D. /api/workout/:id/extend con dominó cruzado
            const d3 = '2028-03-09';
            const wkSave = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: d3, titulo: 'Fuerza Tarde', hora_programada: '18:00', duracion_programada_min: 60 }
            });
            assert.ok(wkSave.status === 200 || wkSave.status === 201);
            const wkId = JSON.parse(wkSave.body).item.id;

            const wkStart = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d3}T18:00:00` }
            });
            assert.strictEqual(wkStart.status, 200);

            const wkNextAg = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d3, bloque: 'noche', hora: '19:00', actividad: 'Cena Ligera Estudio', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(wkNextAg.status, 201);
            const wkNextAgId = JSON.parse(wkNextAg.body).item.id;

            const wkExt = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId}/extend`,
                headers: { Cookie: adminCookie },
                body: { extraMinutes: 10, simulatedNow: `${d3}T18:50:00` }
            });
            assert.strictEqual(wkExt.status, 200);
            const wkExtBody = JSON.parse(wkExt.body);
            assert.strictEqual(wkExtBody.duracion_programada_min, 70);
            assert.strictEqual(wkExtBody.endHora, '19:10');
            assert.strictEqual(wkExtBody.shiftedCount, 1);

            const shiftedWkAg = agendaInserts.find((r) => Number(r.id) === Number(wkNextAgId));
            assert.strictEqual(String(shiftedWkAg.hora).slice(0, 5), '19:15');

            const wkFinish = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId}/finish`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d3}T19:10:00` }
            });
            assert.strictEqual(wkFinish.status, 200);

            // E. Agenda: completar exacto (05:25 -> 25m), reabrir a 05:27 (30m) y reabrir a 05:32 (05:35 + empuja 05:33 -> 05:40)
            const d4 = '2028-03-10';
            const ag500Create = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d4, bloque: 'manana', hora: '05:00', actividad: 'Lectura Temprana', tipo: 'tarea', categoria: 'personal', duracion_min: 30, estado: 'todo' }
            });
            assert.strictEqual(ag500Create.status, 201);
            const ag500Id = JSON.parse(ag500Create.body).item.id;

            const ag500Start = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'in_progress', simulatedNow: `${d4}T05:00:00` }
            });
            assert.strictEqual(ag500Start.status, 200);

            const ag500Complete = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d4}T05:25:00` }
            });
            assert.strictEqual(ag500Complete.status, 200);
            const ag500DoneBody = JSON.parse(ag500Complete.body);
            assert.strictEqual(ag500DoneBody.duracion_min, 25);
            assert.strictEqual(ag500DoneBody.duracion_original_min, 30);
            assert.strictEqual(ag500DoneBody.endHora, '05:25');
            assert.ok(ag500DoneBody.hora_fin_real);

            const ag500Reopen0527 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'in_progress', simulatedNow: `${d4}T05:27:00` }
            });
            assert.strictEqual(ag500Reopen0527.status, 200);
            const ag500Reopen27Body = JSON.parse(ag500Reopen0527.body);
            assert.strictEqual(ag500Reopen27Body.reopenMode, 'resume_original');
            assert.strictEqual(ag500Reopen27Body.hora, '05:00');
            assert.strictEqual(ag500Reopen27Body.duracion_min, 30);
            assert.strictEqual(ag500Reopen27Body.duracion_original_min, null);

            const ag500Complete28 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d4}T05:28:00` }
            });
            assert.strictEqual(ag500Complete28.status, 200);
            assert.strictEqual(JSON.parse(ag500Complete28.body).duracion_min, 28);

            const ag533Create = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d4, bloque: 'manana', hora: '05:33', actividad: 'Cafecito', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(ag533Create.status, 201);
            const ag533Id = JSON.parse(ag533Create.body).item.id;

            const ag500Reopen0532 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'in_progress', simulatedNow: `${d4}T05:32:00` }
            });
            assert.strictEqual(ag500Reopen0532.status, 200);
            const ag500Reopen32Body = JSON.parse(ag500Reopen0532.body);
            assert.strictEqual(ag500Reopen32Body.reopenMode, 'extend_5m');
            assert.strictEqual(ag500Reopen32Body.hora, '05:00');
            assert.strictEqual(ag500Reopen32Body.duracion_min, 35);
            assert.strictEqual(ag500Reopen32Body.endHora, '05:35');
            assert.strictEqual(ag500Reopen32Body.shiftedCount, 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(ag533Id)).hora).slice(0, 5), '05:40');

            // Completar para dejar limpia la sesión activa y probar reapertura done -> todo a las 05:41 (extiende a 05:45 y empuja 05:40 -> 05:50)
            const ag500Close = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d4}T05:35:00` }
            });
            assert.strictEqual(ag500Close.status, 200);

            const ag500ReopenTodo41 = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${ag500Id}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'todo', simulatedNow: `${d4}T05:41:00` }
            });
            assert.strictEqual(ag500ReopenTodo41.status, 200);
            const ag500Todo41Body = JSON.parse(ag500ReopenTodo41.body);
            assert.strictEqual(ag500Todo41Body.reopenMode, 'extend_5m');
            assert.strictEqual(ag500Todo41Body.duracion_min, 45);
            assert.strictEqual(ag500Todo41Body.endHora, '05:45');
            assert.strictEqual(ag500Todo41Body.shiftedCount, 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(ag533Id)).hora).slice(0, 5), '05:50');

            // F. Meals/Breaks: completar exacto + /reopen (05:27 -> 30m, 05:32 -> 05:35 con dominó, 409 conflict, 403 RBAC)
            const d5 = '2028-03-11';
            const mb500Save = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: d5, tipo: 'break', titulo: 'Break 05:00', hora_programada: '05:00', duracion_min: 30 }
            });
            assert.ok(mb500Save.status === 200 || mb500Save.status === 201);
            const mb500Id = JSON.parse(mb500Save.body).item.id;

            const mb500Start = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d5}T05:00:00` }
            });
            assert.strictEqual(mb500Start.status, 200);

            const mb500Done = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/complete`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d5}T05:25:00` }
            });
            assert.strictEqual(mb500Done.status, 200);
            const mb500DoneBody = JSON.parse(mb500Done.body);
            assert.strictEqual(mb500DoneBody.item.duracion_min, 25);
            assert.strictEqual(mb500DoneBody.item.duracion_original_min, 30);
            assert.strictEqual(mb500DoneBody.item.endHora, '05:25');

            const mb500Reopen27 = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'en_progreso', simulatedNow: `${d5}T05:27:00` }
            });
            assert.strictEqual(mb500Reopen27.status, 200);
            const mbReopen27Body = JSON.parse(mb500Reopen27.body);
            assert.strictEqual(mbReopen27Body.reopenMode, 'resume_original');
            assert.strictEqual(mbReopen27Body.duracion_min, 30);
            assert.strictEqual(mbReopen27Body.endHora, '05:30');

            const mb500Done28 = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/complete`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d5}T05:28:00` }
            });
            assert.strictEqual(mb500Done28.status, 200);

            // RBAC psiquiatra -> 403
            const mbRbacRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/reopen`,
                headers: { Cookie: medicoCookie },
                body: { targetEstado: 'programado', simulatedNow: `${d5}T05:29:00` }
            });
            assert.strictEqual(mbRbacRes.status, 403);

            // Sesión activa simultánea -> 409 ACTIVE_SESSION_CONFLICT
            const mbBlockerAg = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d5, bloque: 'manana', hora: '09:00', actividad: 'Bloqueador Activo', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'in_progress' }
            });
            assert.strictEqual(mbBlockerAg.status, 201);
            const mbBlockerId = JSON.parse(mbBlockerAg.body).item.id;

            const mbConflictRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'en_progreso', simulatedNow: `${d5}T05:29:00` }
            });
            assert.strictEqual(mbConflictRes.status, 409);
            assert.strictEqual(JSON.parse(mbConflictRes.body).code, 'ACTIVE_SESSION_CONFLICT');

            const mbBlockerDone = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${mbBlockerId}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d5}T09:10:00` }
            });
            assert.strictEqual(mbBlockerDone.status, 200);

            // Colisión a las 05:33 -> al reabrir a las 05:32 como programado extiende 05:00-05:35 y mueve 05:33 -> 05:40
            const mbAg533 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d5, bloque: 'manana', hora: '05:33', actividad: 'Tarea Colision Break', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(mbAg533.status, 201);
            const mbAg533Id = JSON.parse(mbAg533.body).item.id;

            const mb500Reopen32 = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${mb500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'programado', simulatedNow: `${d5}T05:32:00` }
            });
            assert.strictEqual(mb500Reopen32.status, 200);
            const mbReopen32Body = JSON.parse(mb500Reopen32.body);
            assert.strictEqual(mbReopen32Body.reopenMode, 'extend_5m');
            assert.strictEqual(mbReopen32Body.duracion_min, 35);
            assert.strictEqual(mbReopen32Body.endHora, '05:35');
            assert.strictEqual(mbReopen32Body.shiftedCount, 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(mbAg533Id)).hora).slice(0, 5), '05:40');

            // G. Workout: finish exacto + /reopen (05:27 -> 30m, 05:32 -> 05:35 con dominó, 409 conflict, 403 RBAC)
            const d6 = '2028-03-12';
            const wk500Save = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: d6, titulo: 'Entreno 05:00', hora_programada: '05:00', duracion_programada_min: 30 }
            });
            assert.ok(wk500Save.status === 200 || wk500Save.status === 201);
            const wk500Id = JSON.parse(wk500Save.body).item.id;

            const wk500Start = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/start`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d6}T05:00:00` }
            });
            assert.strictEqual(wk500Start.status, 200);

            const wk500Finish25 = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/finish`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d6}T05:25:00` }
            });
            assert.strictEqual(wk500Finish25.status, 200);
            const wkFinish25Body = JSON.parse(wk500Finish25.body);
            assert.strictEqual(wkFinish25Body.item.duracion_programada_min, 25);
            assert.strictEqual(wkFinish25Body.item.duracion_original_min, 30);
            assert.strictEqual(wkFinish25Body.item.endHora, '05:25');

            const wk500Reopen27 = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'en_progreso', simulatedNow: `${d6}T05:27:00` }
            });
            assert.strictEqual(wk500Reopen27.status, 200);
            const wkReopen27Body = JSON.parse(wk500Reopen27.body);
            assert.strictEqual(wkReopen27Body.reopenMode, 'resume_original');
            assert.strictEqual(wkReopen27Body.duracion_programada_min, 30);
            assert.strictEqual(wkReopen27Body.endHora, '05:30');

            const wk500Finish28 = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/finish`,
                headers: { Cookie: adminCookie },
                body: { simulatedNow: `${d6}T05:28:00` }
            });
            assert.strictEqual(wk500Finish28.status, 200);

            // RBAC psiquiatra -> 403
            const wkRbacRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/reopen`,
                headers: { Cookie: medicoCookie },
                body: { targetEstado: 'programado', simulatedNow: `${d6}T05:29:00` }
            });
            assert.strictEqual(wkRbacRes.status, 403);

            // 409 ACTIVE_SESSION_CONFLICT
            const wkBlockerAg = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d6, bloque: 'manana', hora: '10:00', actividad: 'Bloqueador Workout', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'in_progress' }
            });
            assert.strictEqual(wkBlockerAg.status, 201);
            const wkBlockerId = JSON.parse(wkBlockerAg.body).item.id;

            const wkConflictRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'en_progreso', simulatedNow: `${d6}T05:29:00` }
            });
            assert.strictEqual(wkConflictRes.status, 409);
            assert.strictEqual(JSON.parse(wkConflictRes.body).code, 'ACTIVE_SESSION_CONFLICT');

            const wkBlockerDone = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${wkBlockerId}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${d6}T10:10:00` }
            });
            assert.strictEqual(wkBlockerDone.status, 200);

            const wkAg533 = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie },
                body: { fecha: d6, bloque: 'manana', hora: '05:33', actividad: 'Tarea Colision Workout', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            });
            assert.strictEqual(wkAg533.status, 201);
            const wkAg533Id = JSON.parse(wkAg533.body).item.id;

            const wk500Reopen32 = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wk500Id}/reopen`,
                headers: { Cookie: adminCookie },
                body: { targetEstado: 'programado', simulatedNow: `${d6}T05:32:00` }
            });
            assert.strictEqual(wk500Reopen32.status, 200);
            const wkReopen32Body = JSON.parse(wk500Reopen32.body);
            assert.strictEqual(wkReopen32Body.reopenMode, 'extend_5m');
            assert.strictEqual(wkReopen32Body.duracion_programada_min, 35);
            assert.strictEqual(wkReopen32Body.endHora, '05:35');
            assert.strictEqual(wkReopen32Body.shiftedCount, 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(wkAg533Id)).hora).slice(0, 5), '05:40');
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            reminderStatesMap.clear();
            for (const [k, v] of backupReminders.entries()) {
                reminderStatesMap.set(k, v);
            }
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('acciones unificadas por estado (todo vs in_progress) en ntfy y /api/reminders/action con protección de 3 comidas obligatorias', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        const origFetch = globalThis.fetch;
        const ntfyCalls = [];
        globalThis.fetch = async (url, options = {}) => {
            if (String(url).startsWith('https://ntfy.sh')) {
                ntfyCalls.push({ url: String(url), options });
                return { ok: true, status: 200, text: async () => 'ok', json: async () => ({ id: 'ntfy-uni' }) };
            }
            return origFetch(url, options);
        };

        const backupAgenda = agendaInserts.map((r) => ({ ...r }));
        const backupWorkout = workoutInserts.map((r) => ({ ...r }));
        const backupMealBreak = mealBreakInserts.map((r) => ({ ...r }));
        const backupHabitCfg = habitConfigInserts.map((r) => ({ ...r }));
        const backupHabitLogs = habitLogInserts.map((r) => ({ ...r }));
        const backupReminders = new Map(reminderStatesMap);
        const backupSettings = userSettingsMap.has(1) ? { ...userSettingsMap.get(1) } : undefined;

        try {
            agendaInserts.length = 0;
            workoutInserts.length = 0;
            mealBreakInserts.length = 0;
            habitConfigInserts.length = 0;
            habitLogInserts.length = 0;
            reminderStatesMap.clear();

            const cfgRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    uiLanguage: 'es',
                    timezone: 'America/Monterrey',
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'pdh_unified_actions_2027',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://dailyhub.example.test',
                    notificationDefaultSnoozeMinutes: 20,
                    notificationDefaultExtendMinutes: 15,
                    workoutRemindersEnabled: true,
                    workoutRemindersPaused: false,
                    mealRemindersEnabled: true,
                    mealRemindersPaused: false,
                    habitRemindersEnabled: true,
                    habitRemindersPaused: false
                }
            });
            assert.strictEqual(cfgRes.status, 200);
            const cfg = JSON.parse(cfgRes.body).settings;
            assert.strictEqual(cfg.notificationDefaultSnoozeMinutes, 20);
            assert.strictEqual(cfg.notificationDefaultExtendMinutes, 15);

            const dTest = '2027-07-12'; // Lunes
            const tz = 'America/Monterrey';

            // 1. Agenda todo + Break programado + Meal programado + Habit programado + Workout programado (07:00 lejos de Desayuno 09:00)
            const agTodoId = JSON.parse((await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'uni-ag-todo' },
                body: { fecha: dTest, bloque: 'manana', hora: '07:00', actividad: 'Revisar reportes', tipo: 'tarea', categoria: 'personal', duracion_min: 30, estado: 'todo' }
            })).body).item.id;

            const agLaterId = JSON.parse((await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'uni-ag-later' },
                body: { fecha: dTest, bloque: 'manana', hora: '07:36', actividad: 'Llamada cliente', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            })).body).item.id;

            const brkTodoId = JSON.parse((await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dTest, tipo: 'break', titulo: 'Pausa café', hora_programada: '10:00', duracion_min: 15 }
            })).body).item.id;

            const habTodoRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/habits',
                headers: { Cookie: adminCookie },
                body: { titulo: 'Meditación guiada', hora_programada: '11:00', duracion_min: 15, dias_semana: '0,1,2,3,4,5,6', fecha_inicio: dTest }
            });
            assert.strictEqual(habTodoRes.status, 201);
            const habTodoId = JSON.parse(habTodoRes.body).habit.id;

            const wkTodoId = JSON.parse((await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dTest, bloque: 'tarde', hora_programada: '16:00', duracion_programada_min: 40, actividad: 'Cardio' }
            })).body).item.id;

            // Verificar payload ntfy en estado todo/programado -> Empezar, Posponer 20m, Skipear
            const todoReminders = [
                { key: `agenda:${agTodoId}`, type: 'agenda', itemStatus: 'todo', refId: agTodoId, title: 'Revisar reportes', message: '07:00', targetView: 'agenda', targetDate: dTest, targetTime: '07:00', canSnooze: true },
                { key: `meal-start:${brkTodoId}:${dTest}:10:00`, type: 'meals', mealKind: 'break', mealStage: 'start', itemStatus: 'programado', refId: brkTodoId, mealTargetId: String(brkTodoId), title: 'Pausa café', message: '10:00', targetView: 'meals', targetDate: dTest, targetTime: '10:00' },
                { key: `habit-start:${habTodoId}:${dTest}`, type: 'habit', itemStatus: 'programado', refId: habTodoId, habitTargetId: `${habTodoId}:${dTest}`, title: 'Meditación guiada', message: '11:00', targetView: 'habits', targetDate: dTest, targetTime: '11:00' },
                { key: `workout-start:${wkTodoId}:${dTest}:16:00`, type: 'workout', workoutStage: 'start', itemStatus: 'programado', refId: wkTodoId, workoutTargetId: String(wkTodoId), title: 'Cardio', message: '16:00', targetView: 'workout', targetDate: dTest, targetTime: '16:00' }
            ];

            for (const rem of todoReminders) {
                ntfyCalls.length = 0;
                await srv.sendPhonePushViaNtfy({
                    settings: cfg,
                    reminder: rem,
                    baseUrl: 'https://dailyhub.example.test',
                    userId: 1,
                    lang: 'es'
                });
                assert.strictEqual(ntfyCalls.length, 1);
                const push = JSON.parse(ntfyCalls[0].options.body);
                assert.deepStrictEqual(push.actions.map((a) => a.label), ['Empezar', 'Posponer 20m', 'Skipear'], `Tipo ${rem.type} todo debe usar botones unificados`);
            }

            // Comida obligatoria programada -> Empezar, Posponer 20m, OK (NUNCA Skipear)
            ntfyCalls.length = 0;
            const mandatoryMealKey = `meal-start:breakfast:${dTest}:09:00`;
            await srv.sendPhonePushViaNtfy({
                settings: cfg,
                reminder: {
                    key: mandatoryMealKey,
                    ackKey: `meals:breakfast:${dTest}`,
                    type: 'meals',
                    mealKind: 'meal',
                    mealStage: 'start',
                    itemStatus: 'programado',
                    mealTargetId: `meal:${dTest}:breakfast`,
                    title: 'Desayuno',
                    message: '09:00',
                    targetView: 'meals',
                    targetDate: dTest
                },
                baseUrl: 'https://dailyhub.example.test',
                userId: 1,
                lang: 'es'
            });
            const mandatoryPush = JSON.parse(ntfyCalls[0].options.body);
            assert.deepStrictEqual(mandatoryPush.actions.map((a) => a.label), ['Empezar', 'Posponer 20m', 'OK']);

            // Intentar skip_meal sobre comida obligatoria -> 400 MANDATORY_MEAL_CANNOT_SKIP
            const adminSkipMealRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: {
                    key: mandatoryMealKey,
                    action: 'skip_meal',
                    type: 'meals',
                    mealTargetId: `meal:${dTest}:breakfast`
                }
            });
            assert.strictEqual(adminSkipMealRes.status, 400);
            assert.strictEqual(JSON.parse(adminSkipMealRes.body).code, 'MANDATORY_MEAL_CANNOT_SKIP');

            // 2. Invocar start_agenda remoto desde botón ntfy -> in_progress -> payload en_progreso ['Extender 15m', 'Completar', 'OK'] -> extend_agenda (domino 5m) -> complete_agenda
            ntfyCalls.length = 0;
            await srv.sendPhonePushViaNtfy({
                settings: cfg,
                reminder: todoReminders[0],
                baseUrl: 'https://dailyhub.example.test',
                userId: 1,
                lang: 'es'
            });
            const agTodoPush = JSON.parse(ntfyCalls[0].options.body);
            const agStartUrl = new URL(agTodoPush.actions[0].url);
            const agStartRes = await request({
                port,
                method: 'POST',
                reqPath: agStartUrl.pathname + agStartUrl.search,
                body: JSON.parse(agTodoPush.actions[0].body)
            });
            assert.strictEqual(agStartRes.status, 200);
            const startedAgRow = agendaInserts.find((r) => Number(r.id) === Number(agTodoId));
            assert.strictEqual(startedAgRow.estado, 'in_progress');
            // Fijar anclaje determinista 07:00 para probar extend +15m (07:00-07:45 choca con 07:36 -> empujada a 07:50)
            startedAgRow.fecha = dTest;
            startedAgRow.hora = '07:00';
            startedAgRow.duracion_min = 30;
            startedAgRow.en_progreso_desde = new Date(srv.zonedDateTimeToUtcMs(dTest, '07:00', tz, 0)).toISOString();

            // Payload en progreso para Agenda / Workout / Break / Habit
            const inProgReminders = [
                { key: `agenda-in-progress:${agTodoId}`, type: 'agenda', itemStatus: 'in_progress', refId: agTodoId, title: 'Revisar reportes', message: 'En progreso', targetView: 'agenda', targetDate: dTest },
                { key: `workout-ending-10m:${wkTodoId}:${dTest}`, type: 'workout', workoutStage: 'ending', itemStatus: 'en_progreso', refId: wkTodoId, workoutTargetId: String(wkTodoId), title: 'Cardio', message: '16:30', targetView: 'workout', targetDate: dTest },
                { key: `meal-ending:${brkTodoId}:${dTest}:10:15:m5`, type: 'meals', mealKind: 'break', mealStage: 'ending', itemStatus: 'en_progreso', refId: brkTodoId, mealTargetId: String(brkTodoId), title: 'Pausa café', message: '10:15', targetView: 'meals', targetDate: dTest },
                { key: `habit-ending:${habTodoId}:${dTest}`, type: 'habit', habitStage: 'ending', itemStatus: 'en_progreso', refId: habTodoId, habitTargetId: `${habTodoId}:${dTest}`, title: 'Meditación guiada', message: '11:15', targetView: 'habits', targetDate: dTest }
            ];

            let agExtendAct = null;
            let agCompleteAct = null;
            for (const rem of inProgReminders) {
                ntfyCalls.length = 0;
                await srv.sendPhonePushViaNtfy({
                    settings: cfg,
                    reminder: rem,
                    baseUrl: 'https://dailyhub.example.test',
                    userId: 1,
                    lang: 'es'
                });
                assert.strictEqual(ntfyCalls.length, 1);
                const p = JSON.parse(ntfyCalls[0].options.body);
                assert.deepStrictEqual(p.actions.map((a) => a.label), ['Extender 15m', 'Completar', 'OK'], `Tipo ${rem.type} in_progress debe mostrar Extender 15m / Completar / OK`);
                if (rem.type === 'agenda') {
                    agExtendAct = p.actions[0];
                    agCompleteAct = p.actions[1];
                }
            }

            // Ejecutar extend_agenda (+15m -> 08:45, empuja agLaterId de 08:36 a 08:50 por margen de 5m)
            const extUrl = new URL(agExtendAct.url);
            const extRes = await request({
                port,
                method: 'POST',
                reqPath: extUrl.pathname + extUrl.search,
                body: JSON.parse(agExtendAct.body)
            });
            assert.strictEqual(extRes.status, 200);
            const extData = JSON.parse(extRes.body);
            assert.strictEqual(extData.ok, true);
            assert.strictEqual(extData.duracion_min, 45);
            assert.ok(extData.shiftedCount >= 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(agLaterId)).hora).slice(0, 5), '07:50');

            // Ejecutar complete_agenda remoto
            const compUrl = new URL(agCompleteAct.url);
            const compRes = await request({
                port,
                method: 'POST',
                reqPath: compUrl.pathname + compUrl.search,
                body: JSON.parse(agCompleteAct.body)
            });
            assert.strictEqual(compRes.status, 200);
            assert.strictEqual(agendaInserts.find((r) => Number(r.id) === Number(agTodoId)).estado, 'done');

            // Probar skip_agenda vía /api/reminders/snooze
            const skipAgRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/snooze',
                headers: { Cookie: adminCookie },
                body: { key: `agenda:${agLaterId}`, action: 'skip_agenda', type: 'agenda', refId: agLaterId }
            });
            assert.strictEqual(skipAgRes.status, 200);
            assert.strictEqual(agendaInserts.find((r) => Number(r.id) === Number(agLaterId)).estado, 'skipped');
        } finally {
            globalThis.fetch = origFetch;
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            habitConfigInserts.length = 0;
            habitConfigInserts.push(...backupHabitCfg);
            habitLogInserts.length = 0;
            habitLogInserts.push(...backupHabitLogs);
            reminderStatesMap.clear();
            for (const [k, v] of backupReminders.entries()) {
                reminderStatesMap.set(k, v);
            }
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('módulo de Hábitos de largo plazo: RBAC, CRUD, anti-empalmes, ciclo start/extend/complete/skip/reopen, racha y pausa de recordatorios', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        const backupAgenda = agendaInserts.map((r) => ({ ...r }));
        const backupWorkout = workoutInserts.map((r) => ({ ...r }));
        const backupMealBreak = mealBreakInserts.map((r) => ({ ...r }));
        const backupHabitCfg = habitConfigInserts.map((r) => ({ ...r }));
        const backupHabitLogs = habitLogInserts.map((r) => ({ ...r }));
        const backupReminders = new Map(reminderStatesMap);
        const backupSettings = userSettingsMap.has(1) ? { ...userSettingsMap.get(1) } : undefined;

        try {
            agendaInserts.length = 0;
            workoutInserts.length = 0;
            mealBreakInserts.length = 0;
            habitConfigInserts.length = 0;
            habitLogInserts.length = 0;
            reminderStatesMap.clear();

            const cfgRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    uiLanguage: 'es',
                    timezone: 'America/Monterrey',
                    habitRemindersEnabled: true,
                    habitRemindersPaused: false,
                    habitEndingLeadMinutes: 5
                }
            });
            assert.strictEqual(cfgRes.status, 200);
            const cfg = JSON.parse(cfgRes.body).settings;

            const dHab = '2027-07-13'; // Martes
            const tz = 'America/Monterrey';

            // 1. RBAC: psiquiatra recibe 403 en /api/habits y /api/get-habits-day
            for (const ep of [
                { method: 'GET', reqPath: '/api/habits' },
                { method: 'POST', reqPath: '/api/habits', body: { titulo: 'Leer', duracion_min: 20 } },
                { method: 'GET', reqPath: `/api/get-habits-day?begin=${dHab}&end=${dHab}` }
            ]) {
                const rbacRes = await request({
                    port,
                    method: ep.method,
                    reqPath: ep.reqPath,
                    headers: { Cookie: medicoCookie },
                    ...(ep.body ? { body: ep.body } : {})
                });
                assert.strictEqual(rbacRes.status, 403, `Psiquiatra debe recibir 403 en ${ep.method} ${ep.reqPath}`);
            }

            // 2. CRUD: hábito con hora fija "Leer" (07:00, 20m, meta 30 días) y hábito flexible "Estudiar Duolingo" (sin hora)
            const leerRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/habits',
                headers: { Cookie: adminCookie },
                body: { titulo: 'Leer', icono: '📚', categoria: 'lectura', hora_programada: '07:00', duracion_min: 20, meta_dias: 30, dias_semana: '0,1,2,3,4,5,6', fecha_inicio: dHab }
            });
            assert.strictEqual(leerRes.status, 201);
            const leerId = JSON.parse(leerRes.body).habit.id;

            const duoRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/habits',
                headers: { Cookie: adminCookie },
                body: { titulo: 'Estudiar Duolingo', icono: '🦉', categoria: 'idiomas', hora_programada: null, duracion_min: 15, meta_dias: 60, dias_semana: '0,1,2,3,4,5,6', fecha_inicio: dHab }
            });
            assert.strictEqual(duoRes.status, 201);
            const duoId = JSON.parse(duoRes.body).habit.id;

            // Hábito fijo bloquea empalme en Agenda (07:10 choca con 07:00-07:20)
            const agClashRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'hab-ag-clash' },
                body: { fecha: dHab, bloque: 'manana', hora: '07:10', actividad: 'Choque con Leer', tipo: 'tarea', categoria: 'personal', duracion_min: 20 }
            });
            assert.strictEqual(agClashRes.status, 409);
            assert.strictEqual(JSON.parse(agClashRes.body).code, 'AGENDA_TIME_CONFLICT');

            // 3. Bloqueo de sesión única activa (409 ACTIVE_SESSION_CONFLICT)
            const agBlockerRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'hab-ag-blocker' },
                body: { fecha: dHab, bloque: 'manana', hora: '12:00', actividad: 'Sesión activa', tipo: 'tarea', categoria: 'personal', duracion_min: 20, estado: 'in_progress' }
            });
            assert.strictEqual(agBlockerRes.status, 201);
            const agBlockerId = JSON.parse(agBlockerRes.body).item.id;

            const habConflictRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab, simulatedNow: `${dHab}T07:00:00` }
            });
            assert.strictEqual(habConflictRes.status, 409);
            assert.strictEqual(JSON.parse(habConflictRes.body).code, 'ACTIVE_SESSION_CONFLICT');

            await request({
                port,
                method: 'PATCH',
                reqPath: `/api/agenda/${agBlockerId}/estado`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${dHab}T12:15:00` }
            });

            // 4. Ciclo completo: start (07:00) -> actividad pendiente a las 07:26 -> extend +10m (07:00-07:30 empuja 07:26 a 07:35) -> complete (07:25 exacto) -> reopen
            const agPostId = JSON.parse((await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'hab-post-task' },
                body: { fecha: dHab, bloque: 'manana', hora: '07:26', actividad: 'Correo matutino', tipo: 'tarea', categoria: 'personal', duracion_min: 15, estado: 'todo' }
            })).body).item.id;

            const startHabRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab, simulatedNow: `${dHab}T07:00:00` }
            });
            assert.strictEqual(startHabRes.status, 200);
            assert.strictEqual(JSON.parse(startHabRes.body).item.estado, 'en_progreso');

            const extHabRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/extend`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab, extraMinutes: 10 }
            });
            assert.strictEqual(extHabRes.status, 200);
            const extHabData = JSON.parse(extHabRes.body);
            assert.strictEqual(extHabData.item.duracion_min, 30);
            assert.ok(extHabData.shiftedCount >= 1);
            assert.strictEqual(String(agendaInserts.find((r) => Number(r.id) === Number(agPostId)).hora).slice(0, 5), '07:35');

            const compHabRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/complete`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab, simulatedNow: `${dHab}T07:25:00` }
            });
            assert.strictEqual(compHabRes.status, 200);
            const compHabItem = JSON.parse(compHabRes.body).item;
            assert.strictEqual(compHabItem.estado, 'completado');
            assert.strictEqual(compHabItem.duracion_min, 25);
            assert.strictEqual(compHabItem.duracion_original_min, 30);

            // Verificar racha y estadísticas en GET /api/habits y resumen en GET /api/get-habits-day
            const listHabRes = await request({ port, reqPath: `/api/habits?fecha=${dHab}`, headers: { Cookie: adminCookie } });
            assert.strictEqual(listHabRes.status, 200);
            const leerSummary = JSON.parse(listHabRes.body).habits.find((h) => Number(h.id) === Number(leerId));
            assert.ok(leerSummary.currentStreak >= 1);
            assert.ok(leerSummary.totalCompletedDays >= 1);

            const dayHabRes = await request({ port, reqPath: `/api/get-habits-day?begin=${dHab}&end=${dHab}`, headers: { Cookie: adminCookie } });
            assert.strictEqual(dayHabRes.status, 200);
            const dayData = JSON.parse(dayHabRes.body);
            assert.strictEqual(dayData.summary.completed, 1);
            assert.strictEqual(dayData.summary.total, 2);

            // Reopen dentro de la hora fin planeada (07:27 < 07:30) -> restaura 30 min
            const reopenHabRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/reopen`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab, targetEstado: 'programado', simulatedNow: `${dHab}T07:27:00` }
            });
            assert.strictEqual(reopenHabRes.status, 200);
            assert.strictEqual(JSON.parse(reopenHabRes.body).item.duracion_min, 30);

            // 5. Skip libera franja horaria y silencia recordatorio del día
            const skipHabRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${leerId}/skip`,
                headers: { Cookie: adminCookie },
                body: { fecha: dHab }
            });
            assert.strictEqual(skipHabRes.status, 200);
            assert.strictEqual(JSON.parse(skipHabRes.body).item.estado, 'omitido');

            // Ahora 07:05 en Agenda ya NO choca con el hábito omitido
            const agFreeRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'hab-slot-freed' },
                body: { fecha: dHab, bloque: 'manana', hora: '07:05', actividad: 'Franja liberada', tipo: 'tarea', categoria: 'personal', duracion_min: 15 }
            });
            assert.strictEqual(agFreeRes.status, 201);

            // 6. Pausa individual y global de recordatorios en evaluateHabitReminders
            const habAlertRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/habits',
                headers: { Cookie: adminCookie },
                body: { titulo: 'Estirar espalda', hora_programada: '18:00', duracion_min: 15, dias_semana: '0,1,2,3,4,5,6', fecha_inicio: dHab }
            });
            assert.strictEqual(habAlertRes.status, 201);
            const habAlertId = JSON.parse(habAlertRes.body).habit.id;

            const activeNow = srv.zonedDateTimeToUtcMs(dHab, '18:00', tz, 0);
            const getCands = (customSettings, customItems) => srv.evaluateHabitReminders({
                settings: customSettings,
                todayItems: customItems,
                localNow: { dateStr: dHab, nowMs: activeNow, hhmm: '18:00', minutesOfDay: 18 * 60 },
                nowMs: activeNow,
                uiLang: 'es'
            });

            const itemsBeforePause = srv.buildEffectiveHabitsForRange({
                configRows: habitConfigInserts,
                logRows: habitLogInserts,
                beginDate: dHab,
                endDate: dHab,
                timezone: tz
            });
            assert.ok(getCands(cfg, itemsBeforePause).some((c) => Number(c.refId) === Number(habAlertId)), 'Debe disparar aviso de hábito a las 18:00');
            assert.strictEqual(getCands(cfg, itemsBeforePause).some((c) => Number(c.refId) === Number(leerId)), false, 'Hábito skippeado no debe disparar');

            // Pausa individual via PATCH /api/habits/:id/pause-reminders
            const pauseOneRes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/habits/${habAlertId}/pause-reminders`,
                headers: { Cookie: adminCookie },
                body: { paused: true }
            });
            assert.strictEqual(pauseOneRes.status, 200);
            const itemsAfterPause = srv.buildEffectiveHabitsForRange({
                configRows: habitConfigInserts,
                logRows: habitLogInserts,
                beginDate: dHab,
                endDate: dHab,
                timezone: tz
            });
            assert.strictEqual(getCands(cfg, itemsAfterPause).some((c) => Number(c.refId) === Number(habAlertId)), false);

            // Reanudar individual pero activar pausa global habitRemindersPaused
            await request({
                port,
                method: 'PATCH',
                reqPath: `/api/habits/${habAlertId}/pause-reminders`,
                headers: { Cookie: adminCookie },
                body: { paused: false }
            });
            const itemsUnpaused = srv.buildEffectiveHabitsForRange({
                configRows: habitConfigInserts,
                logRows: habitLogInserts,
                beginDate: dHab,
                endDate: dHab,
                timezone: tz
            });
            assert.strictEqual(
                getCands({ ...cfg, habitRemindersPaused: true }, itemsUnpaused).some((c) => Number(c.refId) === Number(habAlertId)),
                false
            );
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            habitConfigInserts.length = 0;
            habitConfigInserts.push(...backupHabitCfg);
            habitLogInserts.length = 0;
            habitLogInserts.push(...backupHabitLogs);
            reminderStatesMap.clear();
            for (const [k, v] of backupReminders.entries()) {
                reminderStatesMap.set(k, v);
            }
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('botón OK (Enterado) para Diario (word) y Estudio de Idiomas (english) silencia ambos el resto del día', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        const origFetch = globalThis.fetch;
        const ntfyCalls = [];
        globalThis.fetch = async (url, options = {}) => {
            if (String(url).startsWith('https://ntfy.sh')) {
                ntfyCalls.push({ url: String(url), options });
                return { ok: true, status: 200, text: async () => 'ok', json: async () => ({ id: 'ntfy-ok-word-eng' }) };
            }
            return origFetch(url, options);
        };

        const backupReminders = new Map(reminderStatesMap);
        const backupSettings = userSettingsMap.has(1) ? { ...userSettingsMap.get(1) } : undefined;

        try {
            reminderStatesMap.clear();
            const dDay = '2027-07-14'; // Miércoles (weekday 3)
            const tz = 'America/Monterrey';

            const cfgRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    uiLanguage: 'es',
                    timezone: tz,
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'pdh_word_english_ack_2027',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://dailyhub.example.test',
                    wordEodReminderEnabled: true,
                    wordEodReminderTime: '09:00',
                    englishReminderEnabled: true,
                    englishReminderDays: [0, 1, 2, 3, 4, 5, 6],
                    englishReminderTime: '10:00',
                    moodRemindersEnabled: false,
                    sleepReminderEnabled: false,
                    agendaRemindersEnabled: false,
                    workoutRemindersEnabled: false,
                    mealRemindersEnabled: false,
                    habitRemindersEnabled: false
                }
            });
            assert.strictEqual(cfgRes.status, 200);
            const saved = JSON.parse(cfgRes.body).settings;
            const adminUser = { id: 1, usuario: 'admin', rol: 'admin' };
            const checkNow = new Date(srv.zonedDateTimeToUtcMs(dDay, '10:15', tz, 0));

            ntfyCalls.length = 0;
            const firstEval = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: checkNow
            });
            const wordCand = firstEval.active.find((r) => r.type === 'word');
            const engCand = firstEval.active.find((r) => r.type === 'english');
            assert.ok(wordCand, 'Debe generar recordatorio de Diario (word)');
            assert.ok(engCand, 'Debe generar recordatorio de Idiomas (english)');
            assert.strictEqual(wordCand.ackKey, `word:${dDay}`);
            assert.strictEqual(wordCand.seriesKey, `word:${dDay}`);
            assert.strictEqual(engCand.ackKey, `english:${dDay}:10:00`);
            assert.strictEqual(engCand.seriesKey, `english:${dDay}:10:00`);

            // Ambos envíos ntfy incluyen sequence_id válido y botón OK como primera acción
            assert.strictEqual(ntfyCalls.length, 2);
            const wordPush = JSON.parse(ntfyCalls[0].options.body);
            const engPush = JSON.parse(ntfyCalls[1].options.body);
            assert.match(wordPush.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.match(engPush.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.strictEqual(wordPush.actions[0].label, 'OK');
            assert.strictEqual(engPush.actions[0].label, 'OK');

            // 1. Confirmar OK en Diario vía /api/reminders/ack
            const wordAckRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/reminders/ack',
                headers: { Cookie: adminCookie },
                body: { key: wordCand.key, ackKey: wordCand.ackKey, type: 'word' }
            });
            assert.strictEqual(wordAckRes.status, 200);
            const wordAckBody = JSON.parse(wordAckRes.body);
            assert.strictEqual(wordAckBody.ok, true);
            assert.match(wordAckBody.message, /Diario/i);

            // 2. Confirmar OK en Idiomas vía acción remota firmada ntfy (/api/reminders/action)
            const engOkBtn = engPush.actions[0];
            const engOkUrl = new URL(engOkBtn.url);
            const engAckRes = await request({
                port,
                method: 'POST',
                reqPath: engOkUrl.pathname + engOkUrl.search,
                body: JSON.parse(engOkBtn.body)
            });
            assert.strictEqual(engAckRes.status, 200);
            const engAckBody = JSON.parse(engAckRes.body);
            assert.strictEqual(engAckBody.ok, true);
            assert.match(engAckBody.message, /Idiomas/i);

            // 3. No deben volver a aparecer en ticks posteriores ni en GET /api/reminders/active el resto del día
            ntfyCalls.length = 0;
            const laterEval = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dDay, '12:30', tz, 0))
            });
            assert.strictEqual(laterEval.active.some((r) => r.type === 'word' || r.type === 'english'), false);
            assert.strictEqual(ntfyCalls.length, 0);
            assert.strictEqual(Boolean(saved), true);
        } finally {
            globalThis.fetch = origFetch;
            reminderStatesMap.clear();
            for (const [k, v] of backupReminders.entries()) {
                reminderStatesMap.set(k, v);
            }
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('check-in automático de sueño cada 5 min («Me voy durmiendo»): 2 avisos ntfy con sequence_id distinto, hora del 1er aviso sin respuesta y activación en desvelo_tarde', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        const origFetch = globalThis.fetch;
        const ntfyCalls = [];
        globalThis.fetch = async (url, options = {}) => {
            if (String(url).startsWith('https://ntfy.sh')) {
                ntfyCalls.push({ url: String(url), options });
                return { ok: true, status: 200, text: async () => 'ok', json: async () => ({ id: 'ntfy-sleep-checkin' }) };
            }
            return origFetch(url, options);
        };

        const backupSleep = sleepInserts.map((r) => ({ ...r }));
        const backupReminders = new Map(reminderStatesMap);
        const backupSettings = userSettingsMap.has(1) ? { ...userSettingsMap.get(1) } : undefined;

        try {
            sleepInserts.length = 0;
            reminderStatesMap.clear();

            assert.strictEqual(srv.getDefaultUserSettings().sleepCheckinMaxUnanswered, 2);

            const tz = 'America/Monterrey';
            const dSleep = '2027-08-10';
            const dNext = '2027-08-11';

            // Mantener sleepCheckinMaxUnanswered por defecto (2) y probar ntfy aun con sleepReminderEnabled = false
            const cfgRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie },
                body: {
                    uiLanguage: 'es',
                    timezone: tz,
                    phoneNotificationsEnabled: true,
                    ntfyServerUrl: 'https://ntfy.sh',
                    ntfyTopic: 'pdh_sleep_checkin_2027',
                    ntfyPriority: 4,
                    publicBaseUrl: 'https://dailyhub.example.test',
                    sleepReminderEnabled: false,
                    sleepReminderTime: '07:30',
                    sleepDesveloBedtimeTime: '01:00',
                    sleepCheckinIntervalMinutes: 5,
                    moodRemindersEnabled: false,
                    agendaRemindersEnabled: false,
                    workoutRemindersEnabled: false,
                    mealRemindersEnabled: false,
                    habitRemindersEnabled: false,
                    wordEodReminderEnabled: false,
                    englishReminderEnabled: false
                }
            });
            assert.strictEqual(cfgRes.status, 200);
            const savedCfg = JSON.parse(cfgRes.body).settings;
            assert.strictEqual(savedCfg.sleepCheckinIntervalMinutes, 5);
            assert.strictEqual(savedCfg.sleepCheckinMaxUnanswered, 2);

            // 1. Verificar que siesta, desvelo_total y sueño normal completo NO activan sleep_checkin_active
            await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: { fecha: dSleep, horaDormir: '15:00', horaDespertar: '15:30', horas: 0.5, calidad: 'Good', tipoRegistro: 'siesta' }
            });
            await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: { fecha: dSleep, horas: 0, calidad: 'Bad', tipoRegistro: 'desvelo_total' }
            });
            await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: { fecha: dSleep, horaDormir: '22:00', horaDespertar: '06:00', horas: 8, calidad: 'Good', tipoRegistro: 'normal' }
            });
            assert.strictEqual(sleepInserts.every((r) => Number(r.sleep_checkin_active) === 0), true);

            // 1b. Registro pendiente a las 07:28 con sleepReminderTime = 07:30 (sin calidad explícita -> default Regular) y en desvelo_tarde SÍ activan check-in y NO expiran a las 07:30
            const morning0728Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: '2027-08-09',
                    horaDormir: '07:28',
                    horaDespertar: '',
                    horas: 0,
                    tipoRegistro: 'desvelo_tarde',
                    enableSleepCheckin: true,
                    now: '2027-08-09T07:28:00'
                }
            });
            assert.strictEqual(morning0728Res.status, 200);
            const m0728Row = sleepInserts.find((r) => r.fecha === '2027-08-09' && r.hora_dormir === '07:28');
            assert.ok(m0728Row);
            assert.strictEqual(m0728Row.calidad, 'Regular');
            assert.strictEqual(Number(m0728Row.sleep_checkin_active), 1);

            const adminUser = { id: 1, usuario: 'admin', rol: 'admin' };
            ntfyCalls.length = 0;
            const at0733Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs('2027-08-09', '07:33', tz, 0))
            });
            assert.ok(at0733Res.active.some((r) => r.key === `sleep-checkin:${m0728Row.id}:s0`));
            assert.strictEqual(ntfyCalls.length, 1);

            // 2. Escenario 1: Registro a las 23:00 -> #1 a 23:05 (sin respuesta) -> #2 a 23:10 (sequence_id distinto) -> usuario responde No a 23:11 -> pasa a 23:16 y reinicia ciclo
            const pendRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: dSleep,
                    horaDormir: '23:00',
                    horaDespertar: '',
                    horas: 0,
                    tipoRegistro: 'normal',
                    enableSleepCheckin: true,
                    now: `${dSleep}T23:00:00`
                }
            });
            assert.strictEqual(pendRes.status, 200);
            assert.match(pendRes.body, /every 5 min/i);
            const sRow = sleepInserts.find((r) => r.fecha === dSleep && r.hora_dormir === '23:00' && !r.hora_despertar);
            assert.ok(sRow);
            assert.strictEqual(Number(sRow.sleep_checkin_active), 1);
            assert.strictEqual(Number(sRow.sleep_checkin_unanswered), 0);
            assert.strictEqual(Number(m0728Row.sleep_checkin_active), 0, 'Registrar nueva sesión debe apagar la anterior');

            // RBAC: psiquiatra recibe 403 en endpoints sleep check-in
            for (const ep of [`/api/sleep/${sRow.id}/not-asleep`, `/api/sleep/${sRow.id}/checkin-stop`]) {
                const rbacRes = await request({
                    port,
                    method: 'POST',
                    reqPath: ep,
                    headers: { Cookie: medicoCookie },
                    body: {}
                });
                assert.strictEqual(rbacRes.status, 403);
            }

            // +4 min (23:04) -> no dispara aún
            ntfyCalls.length = 0;
            const at4Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:04', tz, 0))
            });
            assert.strictEqual(at4Res.active.some((r) => r.sleepCheckin), false);
            assert.strictEqual(ntfyCalls.length, 0);

            // Notificación #1 a las 23:05 (s0)
            const at2305Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:05', tz, 0))
            });
            const s0Cand = at2305Res.active.find((r) => r.key === `sleep-checkin:${sRow.id}:s0`);
            assert.ok(s0Cand, 'A las 23:05 debe disparar 1ª notificación s0');
            assert.strictEqual(ntfyCalls.length, 1);
            const s0Push = JSON.parse(ntfyCalls[0].options.body);
            assert.match(s0Push.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.strictEqual(s0Push.title, '🌙 ¿Ya te dormiste?');
            assert.strictEqual(s0Push.actions[0].label, 'No (Sigo despierto)');
            assert.strictEqual(s0Push.actions[1].label, 'Detener avisos');
            assert.strictEqual(Number(sRow.sleep_checkin_active), 1);

            // Usuario NO contesta #1 -> a las 23:10 dispara Notificación #2 (s1) con sequence_id DISTINTO al de s0
            const at2310Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:10', tz, 0))
            });
            const s1Cand = at2310Res.active.find((r) => r.key === `sleep-checkin:${sRow.id}:s1`);
            assert.ok(s1Cand, 'A las 23:10 debe disparar 2ª notificación s1');
            assert.strictEqual(ntfyCalls.length, 2);
            const s1Push = JSON.parse(ntfyCalls[1].options.body);
            assert.match(s1Push.sequence_id, /^[a-z0-9-]{1,64}$/);
            assert.notStrictEqual(s1Push.sequence_id, s0Push.sequence_id, '2º aviso ntfy debe tener sequence_id distinto para volver a sonar');
            assert.strictEqual(Number(sRow.sleep_checkin_active), 1);

            // Usuario SÍ responde "No" en s1 a las 23:11 -> hora_dormir = 23:16, unanswered = 0, sigue activo
            const noBtn = s1Push.actions[0];
            const noUrl = new URL(noBtn.url);
            const noRemoteRes = await request({
                port,
                method: 'POST',
                reqPath: noUrl.pathname + noUrl.search,
                body: { ...JSON.parse(noBtn.body), now: `${dSleep}T23:11:00` }
            });
            assert.strictEqual(noRemoteRes.status, 200);
            const noRemoteData = JSON.parse(noRemoteRes.body);
            assert.strictEqual(noRemoteData.hora_dormir, '23:16');
            assert.strictEqual(sRow.hora_dormir, '23:16');
            assert.strictEqual(Number(sRow.sleep_checkin_active), 1);
            assert.strictEqual(Number(sRow.sleep_checkin_unanswered), 0);

            // 3. Escenario 2: Nuevo ciclo con next_at = 23:16 -> dispara #1 (23:16) y #2 (23:21) sin respuesta -> a 23:26 (stepIdx=2) detiene y deja hora_dormir = '23:16'
            ntfyCalls.length = 0;
            const at2316Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:16', tz, 0))
            });
            assert.ok(at2316Res.active.some((r) => r.key === `sleep-checkin:${sRow.id}:s0`));
            assert.strictEqual(ntfyCalls.length, 1);

            const at2321Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:21', tz, 0))
            });
            assert.ok(at2321Res.active.some((r) => r.key === `sleep-checkin:${sRow.id}:s1`));
            assert.strictEqual(ntfyCalls.length, 2);

            // Al llegar a 23:26 (5 min después de la 2ª notificación sin contestar) -> apaga y guarda '23:16' (1er recordatorio sin contestar)
            const at2326Res = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dSleep, '23:26', tz, 0))
            });
            assert.strictEqual(at2326Res.active.some((r) => r.sleepCheckin), false);
            assert.strictEqual(ntfyCalls.length, 2, 'No debe enviar 3ª notificación tras 2 avisos sin respuesta');
            assert.strictEqual(Number(sRow.sleep_checkin_active), 0);
            assert.strictEqual(sRow.hora_dormir, '23:16');

            // 4. Cruce de medianoche y desvelo: registro 00:58 -> 1er aviso 01:03 y 2do 01:08 sin contestar -> 01:13 guarda '01:03' con es_desvelo = 1
            const latePendRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: dNext,
                    horaDormir: '00:58',
                    horaDespertar: '',
                    horas: 0,
                    tipoRegistro: 'normal',
                    enableSleepCheckin: true,
                    now: `${dNext}T00:58:00`
                }
            });
            assert.strictEqual(latePendRes.status, 200);
            const lateRow = sleepInserts.find((r) => r.fecha === dNext && r.hora_dormir === '00:58');
            assert.ok(lateRow);
            assert.strictEqual(Number(lateRow.es_desvelo), 0);

            ntfyCalls.length = 0;
            await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dNext, '01:03', tz, 0))
            });
            await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dNext, '01:08', tz, 0))
            });
            assert.strictEqual(ntfyCalls.length, 2);
            const expireLateRes = await srv.evaluateAndDispatchUserReminders(adminUser, {
                dispatchPush: true,
                nowDate: new Date(srv.zonedDateTimeToUtcMs(dNext, '01:13', tz, 0))
            });
            assert.strictEqual(expireLateRes.active.some((r) => r.sleepCheckin), false);
            assert.strictEqual(Number(lateRow.sleep_checkin_active), 0);
            assert.strictEqual(lateRow.hora_dormir, '01:03');
            assert.strictEqual(Number(lateRow.es_desvelo), 1);
            assert.strictEqual(lateRow.tipo_registro, 'desvelo_tarde');

            // 5. Detener manualmente conserva hora_dormir; PATCH despertar apaga check-in
            const pend2Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: '2027-08-12',
                    horaDormir: '23:15',
                    horaDespertar: '',
                    horas: 0,
                    calidad: 'Good',
                    tipoRegistro: 'normal',
                    now: '2027-08-12T23:15:00'
                }
            });
            assert.strictEqual(pend2Res.status, 200);
            const sRow2 = sleepInserts.find((r) => r.fecha === '2027-08-12' && r.hora_dormir === '23:15');
            assert.strictEqual(Number(sRow2.sleep_checkin_active), 1);

            const stopRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/sleep/${sRow2.id}/checkin-stop`,
                headers: { Cookie: adminCookie },
                body: {}
            });
            assert.strictEqual(stopRes.status, 200);
            assert.strictEqual(Number(sRow2.sleep_checkin_active), 0);
            assert.strictEqual(sRow2.hora_dormir, '23:15');

            const pend3Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-sleep',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: '2027-08-13',
                    horaDormir: '23:10',
                    horaDespertar: '',
                    horas: 0,
                    calidad: 'Good',
                    tipoRegistro: 'normal',
                    now: '2027-08-13T23:10:00'
                }
            });
            assert.strictEqual(pend3Res.status, 200);
            const sRow3 = sleepInserts.find((r) => r.fecha === '2027-08-13' && r.hora_dormir === '23:10');
            assert.strictEqual(Number(sRow3.sleep_checkin_active), 1);

            const wakePatchRes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/update-sleep/${sRow3.id}`,
                headers: { Cookie: adminCookie },
                body: { horaDespertar: '07:10', horas: 8, calidad: 'Good', tipoRegistro: 'normal' }
            });
            assert.strictEqual(wakePatchRes.status, 200);
            assert.strictEqual(Number(sRow3.sleep_checkin_active), 0);
            assert.strictEqual(sRow3.sleep_checkin_next_at, null);
        } finally {
            globalThis.fetch = origFetch;
            sleepInserts.length = 0;
            sleepInserts.push(...backupSleep);
            reminderStatesMap.clear();
            for (const [k, v] of backupReminders.entries()) {
                reminderStatesMap.set(k, v);
            }
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('agendaHideCompleted inicia en false y persiste entre logout y re-login por usuario', async () => {
        const srv = require(path.join(ROOT, 'server.js'));
        const backupSettings = userSettingsMap.has(1) ? { ...userSettingsMap.get(1) } : undefined;

        try {
            userSettingsMap.delete(1);
            assert.strictEqual(srv.getDefaultUserSettings().agendaHideCompleted, false);

            // 1. Verificar default false en GET /api/settings
            const defGetRes = await request({
                port,
                method: 'GET',
                reqPath: '/api/settings',
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(defGetRes.status, 200);
            assert.strictEqual(JSON.parse(defGetRes.body).settings.agendaHideCompleted, false);

            // 2. Iniciar sesión dedicada para no invalidar adminCookie compartida
            const login1Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/auth/login',
                body: { email: 'admin@example.com', password: 'ClavePrueba2026!' }
            });
            assert.strictEqual(login1Res.status, 200);
            const tok1Match = (login1Res.headers['set-cookie'] || []).join('; ').match(/mt_session=([^;]+)/);
            assert.ok(tok1Match, 'Debe entregar cookie mt_session al iniciar sesión 1');
            const sess1Cookie = `mt_session=${tok1Match[1]}`;

            // 3. Guardar agendaHideCompleted: true y verificar respuesta
            const putTrueRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: sess1Cookie },
                body: { agendaHideCompleted: true }
            });
            assert.strictEqual(putTrueRes.status, 200);
            assert.strictEqual(JSON.parse(putTrueRes.body).settings.agendaHideCompleted, true);

            // 4. Cerrar sesión y confirmar que la cookie cerrada queda rechazada (401)
            const logoutRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/auth/logout',
                headers: { Cookie: sess1Cookie }
            });
            assert.strictEqual(logoutRes.status, 200);
            const afterLogoutGet = await request({
                port,
                method: 'GET',
                reqPath: '/api/settings',
                headers: { Cookie: sess1Cookie }
            });
            assert.strictEqual(afterLogoutGet.status, 401);

            // 5. Volver a iniciar sesión y comprobar que persiste agendaHideCompleted: true
            const login2Res = await request({
                port,
                method: 'POST',
                reqPath: '/api/auth/login',
                body: { email: 'admin@example.com', password: 'ClavePrueba2026!' }
            });
            assert.strictEqual(login2Res.status, 200);
            const tok2Match = (login2Res.headers['set-cookie'] || []).join('; ').match(/mt_session=([^;]+)/);
            assert.ok(tok2Match, 'Debe entregar cookie mt_session al iniciar sesión 2');
            const sess2Cookie = `mt_session=${tok2Match[1]}`;

            const persistedGetRes = await request({
                port,
                method: 'GET',
                reqPath: '/api/settings',
                headers: { Cookie: sess2Cookie }
            });
            assert.strictEqual(persistedGetRes.status, 200);
            assert.strictEqual(JSON.parse(persistedGetRes.body).settings.agendaHideCompleted, true);

            // 6. Restaurar agendaHideCompleted: false
            const putFalseRes = await request({
                port,
                method: 'PUT',
                reqPath: '/api/settings',
                headers: { Cookie: sess2Cookie },
                body: { agendaHideCompleted: false }
            });
            assert.strictEqual(putFalseRes.status, 200);
            assert.strictEqual(JSON.parse(putFalseRes.body).settings.agendaHideCompleted, false);

            await request({
                port,
                method: 'POST',
                reqPath: '/api/auth/logout',
                headers: { Cookie: sess2Cookie }
            });
        } finally {
            if (backupSettings !== undefined) {
                userSettingsMap.set(1, backupSettings);
            } else {
                userSettingsMap.delete(1);
            }
        }
    });

    it('Agenda acciones completas y reschedule: POST /api/habits/:habitoId/reschedule, skip desde en_progreso, DELETE workout y protección 3 comidas', async () => {
        const dResch = '2028-04-12';
        const dReschNext = '2028-04-13';
        const backupAgenda = agendaInserts.map((r) => ({ ...r }));
        const backupWorkout = workoutInserts.map((r) => ({ ...r }));
        const backupMealBreak = mealBreakInserts.map((r) => ({ ...r }));
        const backupHabitCfg = habitConfigInserts.map((r) => ({ ...r }));
        const backupHabitLogs = habitLogInserts.map((r) => ({ ...r }));

        try {
            agendaInserts.length = 0;
            workoutInserts.length = 0;
            mealBreakInserts.length = 0;
            habitConfigInserts.length = 0;
            habitLogInserts.length = 0;

            // 1. Hábito flexible -> reschedule a hora fija (09:30, sin chocar con desayuno 08:30-09:10) y choque 409 + shift_agenda_block
            const habFlexRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/habits',
                headers: { Cookie: adminCookie },
                body: { titulo: 'Leer flexible', icono: '📚', categoria: 'lectura', hora_programada: null, duracion_min: 30, dias_semana: '0,1,2,3,4,5,6', fecha_inicio: dResch }
            });
            assert.strictEqual(habFlexRes.status, 201);
            const habId = JSON.parse(habFlexRes.body).habit.id;

            const moveToFixed = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/reschedule`,
                headers: { Cookie: adminCookie },
                body: { sourceFecha: dResch, targetFecha: dResch, hora_programada: '09:30' }
            });
            assert.strictEqual(moveToFixed.status, 200);
            const fixedJson = JSON.parse(moveToFixed.body);
            assert.strictEqual(fixedJson.item.hora, '09:30');
            assert.strictEqual(fixedJson.item.isFlexible, false);

            // Crear actividad de Agenda a las 10:15 - 10:45 y tratar de mover el hábito a 10:00 (30m -> choca 10:15)
            const agRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'hab-resch-clash-ag' },
                body: { fecha: dResch, bloque: 'manana', hora: '10:15', duracion_min: 30, titulo: 'Reunión', tipo: 'tarea', categoria: 'personal' }
            });
            assert.strictEqual(agRes.status, 201);

            const clashRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/reschedule`,
                headers: { Cookie: adminCookie },
                body: { sourceFecha: dResch, targetFecha: dResch, hora_programada: '10:00' }
            });
            assert.strictEqual(clashRes.status, 409);
            assert.strictEqual(JSON.parse(clashRes.body).code, 'HABIT_AGENDA_CONFLICT');

            const shiftRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/reschedule`,
                headers: { Cookie: adminCookie },
                body: { sourceFecha: dResch, targetFecha: dResch, hora_programada: '10:00', conflictResolution: 'shift_agenda_block' }
            });
            assert.strictEqual(shiftRes.status, 200);
            const shiftJson = JSON.parse(shiftRes.body);
            assert.strictEqual(shiftJson.action, 'shifted_agenda_block');
            assert.ok(shiftJson.cascadedCount >= 1);

            // Mover hábito al día siguiente -> libera el día origen como omitido
            const nextDayRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/reschedule`,
                headers: { Cookie: adminCookie },
                body: { sourceFecha: dResch, targetFecha: dReschNext, hora_programada: '11:00' }
            });
            assert.strictEqual(nextDayRes.status, 200);
            const srcLog = habitLogInserts.find(l => Number(l.habito_id) === Number(habId) && l.fecha === dResch);
            assert.strictEqual(srcLog.estado, 'omitido');

            // 2. Skip desde en_progreso en Break, Workout y Hábito
            const brkSave = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dResch, tipo: 'break', titulo: 'Pausa café', hora_programada: '16:00', duracion_min: 20 }
            });
            assert.strictEqual(brkSave.status, 201);
            const brkId = JSON.parse(brkSave.body).item.id;
            const brkStart = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${brkId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: dResch, simulatedNow: `${dResch}T16:00:00` }
            });
            assert.strictEqual(brkStart.status, 200);
            const brkSkip = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${brkId}/skip`,
                headers: { Cookie: adminCookie },
                body: { fecha: dResch }
            });
            assert.strictEqual(brkSkip.status, 200);
            assert.strictEqual(JSON.parse(brkSkip.body).item.estado, 'omitido');

            const wkSave = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dResch, titulo: 'Cardio corto', hora_programada: '18:00', duracion_programada_min: 30 }
            });
            assert.strictEqual(wkSave.status, 201);
            const wkId = JSON.parse(wkSave.body).item.id;
            const wkStart = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: dResch, simulatedNow: `${dResch}T18:00:00` }
            });
            assert.strictEqual(wkStart.status, 200);
            const wkSkip = await request({
                port,
                method: 'POST',
                reqPath: `/api/workout/${wkId}/skip`,
                headers: { Cookie: adminCookie },
                body: { fecha: dResch }
            });
            assert.strictEqual(wkSkip.status, 200);
            assert.strictEqual(JSON.parse(wkSkip.body).item.estado, 'omitido');

            const wkDel = await request({
                port,
                method: 'DELETE',
                reqPath: `/api/workout/${wkId}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(wkDel.status, 200);

            const habStart = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/start`,
                headers: { Cookie: adminCookie },
                body: { fecha: dReschNext, simulatedNow: `${dReschNext}T11:00:00` }
            });
            assert.strictEqual(habStart.status, 200);
            const habSkip = await request({
                port,
                method: 'POST',
                reqPath: `/api/habits/${habId}/skip`,
                headers: { Cookie: adminCookie },
                body: { fecha: dReschNext }
            });
            assert.strictEqual(habSkip.status, 200);
            assert.strictEqual(JSON.parse(habSkip.body).item.estado, 'omitido');

            // 3. Protección intacta: las 3 comidas obligatorias rechazan skip y DELETE con 400
            for (const slot of ['breakfast', 'lunch', 'dinner']) {
                const mSave = await request({
                    port,
                    method: 'POST',
                    reqPath: '/api/meals-breaks/save-day',
                    headers: { Cookie: adminCookie },
                    body: { fecha: dResch, tipo: 'meal', slot_clave: slot, titulo: slot, hora_programada: slot === 'breakfast' ? '07:30' : (slot === 'lunch' ? '13:30' : '20:30'), duracion_min: 40 }
                });
                assert.strictEqual(mSave.status, 201);
                const mId = JSON.parse(mSave.body).item.id;
                const mSkip = await request({
                    port,
                    method: 'POST',
                    reqPath: `/api/meals-breaks/${mId}/skip`,
                    headers: { Cookie: adminCookie },
                    body: { fecha: dResch, slot_clave: slot }
                });
                assert.strictEqual(mSkip.status, 400, `Comida obligatoria ${slot} debe rechazar skip con 400`);
                const mDel = await request({
                    port,
                    method: 'DELETE',
                    reqPath: `/api/meals-breaks/${mId}`,
                    headers: { Cookie: adminCookie }
                });
                assert.strictEqual(mDel.status, 400, `Comida obligatoria ${slot} debe rechazar DELETE con 400`);
            }
        } finally {
            agendaInserts.length = 0; agendaInserts.push(...backupAgenda);
            workoutInserts.length = 0; workoutInserts.push(...backupWorkout);
            mealBreakInserts.length = 0; mealBreakInserts.push(...backupMealBreak);
            habitConfigInserts.length = 0; habitConfigInserts.push(...backupHabitCfg);
            habitLogInserts.length = 0; habitLogInserts.push(...backupHabitLogs);
        }
    });

    it('Finanzas simplificadas (#view-finance): RBAC 403, apartados sin rendimiento, ingresos/egresos/transferencias, ingresos periódicos ($9.03/d) y comparador de saldo', async () => {
        const srv = require(path.join(ROOT, 'server.js'));

        // 1. Helpers puros
        assert.strictEqual(srv.computeFinanceNextRecurringDate('2027-01-01', 'diario'), '2027-01-02');
        assert.strictEqual(srv.computeFinanceNextRecurringDate('2027-01-01', 'semanal'), '2027-01-08');
        assert.strictEqual(srv.computeFinanceNextRecurringDate('2027-01-01', 'quincenal'), '2027-01-16');
        assert.strictEqual(srv.computeFinanceNextRecurringDate('2027-01-31', 'mensual'), '2027-02-28');
        assert.strictEqual(srv.computeFinanceNextRecurringDate('2027-01-01', 'cada_n_dias', 10), '2027-01-11');

        const recPos = srv.computeFinanceBalanceReconciliation({ previousBalance: 10000, currentActualBalance: 10128.45 });
        assert.deepStrictEqual(recPos, { diff: 128.45, direction: 'income', suggestedType: 'ingreso', suggestedCategory: 'Rendimiento', absAmount: 128.45 });
        const recNeg = srv.computeFinanceBalanceReconciliation({ previousBalance: 500, currentActualBalance: 475.25 });
        assert.deepStrictEqual(recNeg, { diff: -24.75, direction: 'expense', suggestedType: 'gasto', suggestedCategory: 'Ajuste', absAmount: 24.75 });
        const recZero = srv.computeFinanceBalanceReconciliation({ previousBalance: 300.1, currentActualBalance: 300.1 });
        assert.deepStrictEqual(recZero, { diff: 0, direction: 'none', suggestedType: null, suggestedCategory: null, absAmount: 0 });

        // 2. RBAC estricto: psiquiatra recibe 403 en todos los endpoints /api/finance/* y no ve finance en sync/revisions
        const psychEndpoints = [
            { method: 'GET', reqPath: '/api/finance/summary' },
            { method: 'POST', reqPath: '/api/finance/accounts', body: { nombre: 'Test', plataforma: 'efectivo', saldo: 100 } },
            { method: 'PUT', reqPath: '/api/finance/accounts/1', body: { saldo: 500 } },
            { method: 'DELETE', reqPath: '/api/finance/accounts/1' },
            { method: 'POST', reqPath: '/api/finance/movements', body: { cuenta_id: 1, tipo: 'ingreso', monto: 100 } },
            { method: 'DELETE', reqPath: '/api/finance/movements/1' },
            { method: 'POST', reqPath: '/api/finance/recurring-incomes', body: { cuenta_id: 1, titulo: 'X', monto: 9.03, frecuencia: 'diario', fecha_inicio: '2027-01-01' } },
            { method: 'PUT', reqPath: '/api/finance/recurring-incomes/1', body: { titulo: 'Y' } },
            { method: 'PATCH', reqPath: '/api/finance/recurring-incomes/1/toggle', body: { activo: false } },
            { method: 'DELETE', reqPath: '/api/finance/recurring-incomes/1' },
            { method: 'POST', reqPath: '/api/finance/reconcile', body: { cuenta_id: 1, saldo_actual_real: 200 } }
        ];
        for (const ep of psychEndpoints) {
            const r = await request({ port, method: ep.method, reqPath: ep.reqPath, headers: { Cookie: medicoCookie }, body: ep.body || null });
            assert.strictEqual(r.status, 403, `Psiquiatra debe recibir 403 en ${ep.method} ${ep.reqPath}`);
        }
        const psychRevs = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: medicoCookie } })).body).revisions;
        assert.strictEqual(psychRevs.finance, undefined, 'Psiquiatra no debe ver scope finance en /api/sync/revisions');
        const revBefore = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;

        // Limpiar estado de prueba previo
        financeAccounts.length = 0;
        financeFrozenBoxes.length = 0;
        financeGbmAssets.length = 0;
        financeGbmMovements.length = 0;
        financeMovements.length = 0;
        financeRecurringIncomes.length = 0;

        // 3. Auto-siembra de 4 apartados base sin tasas
        const initRes = await request({ port, reqPath: '/api/finance/summary', headers: { Cookie: adminCookie } });
        assert.strictEqual(initRes.status, 200);
        const initSum = JSON.parse(initRes.body);
        assert.strictEqual(initSum.accounts.length, 4);
        assert.strictEqual(initSum.totalBalanceMxn, 0);
        const cashAcc = initSum.accounts.find((a) => a.clave === 'cash');
        const nuAcc = initSum.accounts.find((a) => a.clave === 'nu_liquido');
        const mpAcc = initSum.accounts.find((a) => a.clave === 'mercadopago');
        assert.ok(cashAcc && nuAcc && mpAcc);
        assert.strictEqual(nuAcc.tasa_anual, 0);
        assert.strictEqual(mpAcc.tasa_anual, 0);

        // 4. Ingreso +$5,000 en Nu, Egreso -$1,200 en Nu, Transferencia Nu -> Efectivo $1,000 -> total sigue $3,800
        assert.strictEqual((await request({
            port, method: 'POST', reqPath: '/api/finance/movements', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, tipo: 'ingreso', monto: 5000, fecha: initSum.today, categoria: 'Trabajo' }
        })).status, 201);
        assert.strictEqual((await request({
            port, method: 'POST', reqPath: '/api/finance/movements', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, tipo: 'gasto', monto: 1200, fecha: initSum.today, categoria: 'Comida' }
        })).status, 201);
        const trRes = await request({
            port, method: 'POST', reqPath: '/api/finance/movements', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, cuenta_destino_id: cashAcc.id, tipo: 'transferencia', monto: 1000, fecha: initSum.today }
        });
        assert.strictEqual(trRes.status, 201);
        const trId = JSON.parse(trRes.body).movement.id;

        const sumMid = JSON.parse((await request({ port, reqPath: '/api/finance/summary', headers: { Cookie: adminCookie } })).body);
        assert.strictEqual(sumMid.accounts.find(a => a.id === nuAcc.id).saldo, 2800);
        assert.strictEqual(sumMid.accounts.find(a => a.id === cashAcc.id).saldo, 1000);
        assert.strictEqual(sumMid.totalBalanceMxn, 3800);

        // Revertir transferencia
        assert.strictEqual((await request({ port, method: 'DELETE', reqPath: `/api/finance/movements/${trId}`, headers: { Cookie: adminCookie } })).status, 200);
        const sumAfterRev = JSON.parse((await request({ port, reqPath: '/api/finance/summary', headers: { Cookie: adminCookie } })).body);
        assert.strictEqual(sumAfterRev.accounts.find(a => a.id === nuAcc.id).saldo, 3800);
        assert.strictEqual(sumAfterRev.accounts.find(a => a.id === cashAcc.id).saldo, 0);

        // 5. Ingresos Periódicos: $9.03 diario (3 días vencidos) y $3,000 quincenal (2 ocurrencias vencidas)
        const dailyStart = srv.computeFinanceNextRecurringDate ? (() => {
            const dt = new Date(`${initSum.today}T00:00:00Z`);
            dt.setUTCDate(dt.getUTCDate() - 2);
            return dt.toISOString().slice(0, 10);
        })() : initSum.today;
        const biweeklyStart = (() => {
            const dt = new Date(`${initSum.today}T00:00:00Z`);
            dt.setUTCDate(dt.getUTCDate() - 15);
            return dt.toISOString().slice(0, 10);
        })();

        const recDailyRes = await request({
            port, method: 'POST', reqPath: '/api/finance/recurring-incomes', headers: { Cookie: adminCookie },
            body: { cuenta_id: mpAcc.id, titulo: 'Rendimiento diario MP', monto: 9.03, frecuencia: 'diario', categoria: 'Rendimiento', fecha_inicio: dailyStart }
        });
        assert.strictEqual(recDailyRes.status, 201);
        const recDailyId = JSON.parse(recDailyRes.body).recurringIncome.id;

        const recWorkRes = await request({
            port, method: 'POST', reqPath: '/api/finance/recurring-incomes', headers: { Cookie: adminCookie },
            body: { cuenta_id: cashAcc.id, titulo: 'Pago Trabajo', monto: 3000, frecuencia: 'quincenal', categoria: 'Trabajo', fecha_inicio: biweeklyStart }
        });
        assert.strictEqual(recWorkRes.status, 201);

        // Llamar GET /api/finance/summary aplica exactamente 3 * 9.03 = 27.09 y 2 * 3000 = 6000
        const sumRec1 = JSON.parse((await request({ port, reqPath: '/api/finance/summary', headers: { Cookie: adminCookie } })).body);
        assert.strictEqual(sumRec1.accounts.find(a => a.id === mpAcc.id).saldo, 27.09);
        assert.strictEqual(sumRec1.accounts.find(a => a.id === cashAcc.id).saldo, 6000);
        assert.strictEqual(sumRec1.recurringAppliedCount, 5);

        // Segunda llamada es 100% idempotente (0 nuevos abonos)
        const sumRec2 = JSON.parse((await request({ port, reqPath: '/api/finance/summary', headers: { Cookie: adminCookie } })).body);
        assert.strictEqual(sumRec2.accounts.find(a => a.id === mpAcc.id).saldo, 27.09);
        assert.strictEqual(sumRec2.accounts.find(a => a.id === cashAcc.id).saldo, 6000);
        assert.strictEqual(sumRec2.recurringAppliedCount, 0);

        // Pausar regla diaria detiene futuros abonos
        const pauseRes = await request({
            port, method: 'PATCH', reqPath: `/api/finance/recurring-incomes/${recDailyId}/toggle`, headers: { Cookie: adminCookie },
            body: { activo: false }
        });
        assert.strictEqual(pauseRes.status, 200);
        assert.strictEqual(JSON.parse(pauseRes.body).activo, false);
        const futureApply = await srv.applyDueRecurringFinanceIncomes({ userId: 1, todayIso: '2099-01-10' });
        // Solo aplica la de trabajo que sigue activa (con tope seguro de 90)
        const mpAfterPause = financeAccounts.find(a => a.id === mpAcc.id);
        assert.strictEqual(Number(mpAfterPause.saldo), 27.09);
        assert.ok(futureApply.appliedCount > 0);

        // 6. Comparador de Saldo (POST /api/finance/reconcile)
        // Fijar Nu exactamente en 10,000.00
        await request({ port, method: 'PUT', reqPath: `/api/finance/accounts/${nuAcc.id}`, headers: { Cookie: adminCookie }, body: { saldo: 10000 } });

        const reconUp = await request({
            port, method: 'POST', reqPath: '/api/finance/reconcile', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, saldo_actual_real: 10128.45, fecha: initSum.today }
        });
        assert.strictEqual(reconUp.status, 200);
        const upJson = JSON.parse(reconUp.body);
        assert.strictEqual(upJson.previousBalance, 10000);
        assert.strictEqual(upJson.newBalance, 10128.45);
        assert.strictEqual(upJson.difference, 128.45);
        assert.strictEqual(upJson.movementType, 'ingreso');
        assert.strictEqual(upJson.movement.categoria, 'Rendimiento');

        const reconDown = await request({
            port, method: 'POST', reqPath: '/api/finance/reconcile', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, saldo_actual_real: 10100.00, fecha: initSum.today }
        });
        assert.strictEqual(reconDown.status, 200);
        const downJson = JSON.parse(reconDown.body);
        assert.strictEqual(downJson.difference, -28.45);
        assert.strictEqual(downJson.movementType, 'gasto');

        const reconSame = await request({
            port, method: 'POST', reqPath: '/api/finance/reconcile', headers: { Cookie: adminCookie },
            body: { cuenta_id: nuAcc.id, saldo_actual_real: 10100.00, fecha: initSum.today }
        });
        assert.strictEqual(reconSame.status, 200);
        const sameJson = JSON.parse(reconSame.body);
        assert.strictEqual(sameJson.difference, 0);
        assert.strictEqual(sameJson.direction, 'none');
        assert.strictEqual(sameJson.movement, null);

        const revAfter = JSON.parse((await request({ port, reqPath: '/api/sync/revisions', headers: { Cookie: adminCookie } })).body).revisions;
        assert.ok(revAfter.finance > revBefore.finance, 'La revisión SSE finance debe incrementarse tras escrituras');
    });

    it('Agenda Overdue / Retrasada y reagendamiento aislado sin afectar ni mover otras actividades', async () => {
        const tz = 'America/Monterrey';
        const dTest = '2028-03-15';
        const mkAg = async (key, payload) => {
            const r = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': key },
                body: { fecha: dTest, bloque: 'tarde', categoria: 'personal', tipo: 'tarea', ...payload }
            });
            assert.strictEqual(r.status, 201);
            return JSON.parse(r.body).item.id;
        };

        const idA = await mkAg('overdue-A', { hora: '10:00', bloque: 'manana', duracion_min: 30, titulo: 'Overdue Task A', estado: 'todo' });
        const idFuture = await mkAg('overdue-Fut', { hora: '21:00', bloque: 'noche', duracion_min: 30, titulo: 'Future Task', estado: 'todo' });
        const idDone = await mkAg('overdue-Done', { hora: '09:00', bloque: 'manana', duracion_min: 30, titulo: 'Done Task', estado: 'done' });
        const idSkip = await mkAg('overdue-Skip', { hora: '09:30', bloque: 'manana', duracion_min: 30, titulo: 'Skipped Task', estado: 'skipped' });
        const idInProg = await mkAg('overdue-InProg', { hora: '11:00', bloque: 'manana', duracion_min: 30, titulo: 'InProg Task', estado: 'in_progress' });
        const idB = await mkAg('overdue-B', { hora: '16:00', duracion_min: 30, titulo: 'Block B', estado: 'todo' });
        const idC = await mkAg('overdue-C', { hora: '17:00', duracion_min: 30, titulo: 'Block C', estado: 'todo' });

        // 1. Verificar isOverdue en GET /api/get-agenda usando simulatedNow=12:00
        const listRes = await request({
            port,
            reqPath: `/api/get-agenda?begin=${dTest}&end=${dTest}&simulatedNow=${encodeURIComponent(`${dTest}T12:00:00`)}`,
            headers: { Cookie: adminCookie }
        });
        assert.strictEqual(listRes.status, 200);
        const list = JSON.parse(listRes.body);
        const byId = new Map(list.map((i) => [Number(i.id), i]));
        assert.strictEqual(byId.get(idA).isOverdue, true, 'Actividad todo vencida debe tener isOverdue: true');
        assert.strictEqual(byId.get(idFuture).isOverdue, false);
        assert.strictEqual(byId.get(idDone).isOverdue, false);
        assert.strictEqual(byId.get(idSkip).isOverdue, false);
        assert.strictEqual(byId.get(idInProg).isOverdue, false);

        // 2. Reagendar A a 16:15 (choca con B 16:00-16:30) con noCascade: true -> 409 AGENDA_TIME_CONFLICT con suggestedSlots y B/C intactas
        const conflictRes = await request({
            port,
            method: 'PATCH',
            reqPath: `/api/postpone-agenda/${idA}`,
            headers: { Cookie: adminCookie },
            body: { targetDate: dTest, targetTime: '16:15', noCascade: true, simulatedNow: `${dTest}T12:00:00` }
        });
        assert.strictEqual(conflictRes.status, 409);
        const conflictJson = JSON.parse(conflictRes.body);
        assert.strictEqual(conflictJson.code, 'AGENDA_TIME_CONFLICT');
        assert.ok(Array.isArray(conflictJson.suggestedSlots) && conflictJson.suggestedSlots.length >= 1);
        assert.strictEqual(agendaInserts.find((x) => x.id === idB).hora, '16:00');
        assert.strictEqual(agendaInserts.find((x) => x.id === idC).hora, '17:00');

        // 3. Reagendar A con noCascade: true + findNextFreeSlot: true -> hueco libre tras B (16:30), cascadedCount === 0, B y C intactas
        const autoRes = await request({
            port,
            method: 'PATCH',
            reqPath: `/api/postpone-agenda/${idA}`,
            headers: { Cookie: adminCookie },
            body: { targetDate: dTest, targetTime: '16:15', noCascade: true, findNextFreeSlot: true, simulatedNow: `${dTest}T12:00:00` }
        });
        assert.strictEqual(autoRes.status, 200);
        const autoJson = JSON.parse(autoRes.body);
        assert.strictEqual(autoJson.autoFoundFreeSlot, true);
        assert.strictEqual(autoJson.cascadedCount, 0);
        assert.ok(autoJson.hora === '16:30' || autoJson.hora === '16:35', `Se esperaba hueco libre 16:30/16:35, recibido ${autoJson.hora}`);
        assert.strictEqual(agendaInserts.find((x) => x.id === idB).hora, '16:00');
        assert.strictEqual(agendaInserts.find((x) => x.id === idC).hora, '17:00');

        // 4. Reagendar A a 18:00 libre -> 200, isOverdue: false, B y C intactas
        const freeRes = await request({
            port,
            method: 'PATCH',
            reqPath: `/api/postpone-agenda/${idA}`,
            headers: { Cookie: adminCookie },
            body: { targetDate: dTest, targetTime: '18:00', noCascade: true, simulatedNow: `${dTest}T12:00:00` }
        });
        assert.strictEqual(freeRes.status, 200);
        const freeJson = JSON.parse(freeRes.body);
        assert.strictEqual(freeJson.hora, '18:00');
        assert.strictEqual(freeJson.cascadedCount, 0);
        assert.strictEqual(freeJson.item.isOverdue, false);
        assert.strictEqual(agendaInserts.find((x) => x.id === idB).hora, '16:00');
        assert.strictEqual(agendaInserts.find((x) => x.id === idC).hora, '17:00');
        assert.strictEqual(tz, 'America/Monterrey');
    });

    it('Agenda ampliada: tareas flexibles (es_flexible), comida extra opcional y workout con hora_fin', async () => {
        const tz = 'America/Monterrey';
        const dFlex = '2028-04-10';
        const backupAgenda = agendaInserts.map((x) => ({ ...x }));
        const backupMealBreak = mealBreakInserts.map((x) => ({ ...x }));
        const backupWorkout = workoutInserts.map((x) => ({ ...x }));

        try {
            agendaInserts.length = 0;
            mealBreakInserts.length = 0;
            workoutInserts.length = 0;

            // 1. Validación estricta: hora vacía SIN es_flexible sigue devolviendo 400
            const noFlexErr = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'flex-err-1' },
                body: { fecha: dFlex, bloque: 'manana', hora: '', titulo: 'Sin hora', tipo: 'tarea', categoria: 'personal' }
            });
            assert.strictEqual(noFlexErr.status, 400);
            assert.match(noFlexErr.body, /HH:MM/);

            // es_flexible en tipo 'evento' debe devolver 400
            const eventFlexErr = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'flex-err-2' },
                body: { fecha: dFlex, hora: '', es_flexible: true, titulo: 'Evento flex', tipo: 'evento', categoria: 'personal' }
            });
            assert.strictEqual(eventFlexErr.status, 400);

            // 2. Crear tarea flexible -> 201 con hora: null, es_flexible: 1
            const flexRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'flex-ok-1' },
                body: {
                    fecha: dFlex,
                    hora: '',
                    es_flexible: true,
                    titulo: 'Organizar apuntes flex',
                    tipo: 'tarea',
                    categoria: 'universidad',
                    duracion_min: 30
                }
            });
            assert.strictEqual(flexRes.status, 201, flexRes.body);
            const flexItem = JSON.parse(flexRes.body).item;
            assert.strictEqual(flexItem.hora, null);
            assert.strictEqual(flexItem.es_flexible, 1);

            // 3. No choca con tareas con hora fija del mismo día (ni a las 00:00 ni a las 10:15)
            const fixedRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'flex-peer-1' },
                body: {
                    fecha: dFlex,
                    bloque: 'manana',
                    hora: '10:15',
                    duracion_min: 30,
                    titulo: 'Tarea fija colisionadora',
                    tipo: 'tarea',
                    categoria: 'personal'
                }
            });
            assert.strictEqual(fixedRes.status, 201);
            const fixedId = JSON.parse(fixedRes.body).item.id;

            // isOverdue en mismo día = false, día siguiente = true
            const sameDayGet = JSON.parse((await request({
                port,
                reqPath: `/api/get-agenda?begin=${dFlex}&end=${dFlex}&simulatedNow=${encodeURIComponent(`${dFlex}T23:55:00`)}`,
                headers: { Cookie: adminCookie }
            })).body);
            assert.strictEqual(sameDayGet.find((i) => i.id === flexItem.id).isOverdue, false);

            const nextDayGet = JSON.parse((await request({
                port,
                reqPath: `/api/get-agenda?begin=${dFlex}&end=${dFlex}&simulatedNow=${encodeURIComponent('2028-04-11T08:00:00')}`,
                headers: { Cookie: adminCookie }
            })).body);
            assert.strictEqual(nextDayGet.find((i) => i.id === flexItem.id).isOverdue, true);

            // 4. Pasar tarea flexible a in_progress -> ancla hora actual y corre dominó (10:00 + 30m choca con 10:15 -> mueve a 10:30)
            const startFlexRes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${flexItem.id}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'in_progress', simulatedNow: `${dFlex}T10:00:00` }
            });
            assert.strictEqual(startFlexRes.status, 200, startFlexRes.body);
            const startFlexJson = JSON.parse(startFlexRes.body);
            assert.strictEqual(startFlexJson.hora, '10:00');
            assert.strictEqual(startFlexJson.estado, 'in_progress');
            assert.strictEqual(startFlexJson.shiftedCount, 1);
            assert.strictEqual(agendaInserts.find((a) => a.id === fixedId).hora, '10:30');

            // Completar tarea flexible
            const doneFlexRes = await request({
                port,
                method: 'PATCH',
                reqPath: `/api/toggle-agenda/${flexItem.id}`,
                headers: { Cookie: adminCookie },
                body: { estado: 'done', simulatedNow: `${dFlex}T10:25:00` }
            });
            assert.strictEqual(doneFlexRes.status, 200);
            assert.strictEqual(JSON.parse(doneFlexRes.body).estado, 'done');
            assert.ok(JSON.parse(doneFlexRes.body).hora_fin_real);

            // 5. Comida extra desde Agenda: se crea, participa en anti-empalmes, no altera X/3, permite skip y DELETE
            const extraRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: dFlex,
                    tipo: 'meal',
                    isExtraMeal: true,
                    titulo: 'Colación vespertina',
                    hora_programada: '17:00',
                    hora_fin: '17:30'
                }
            });
            assert.strictEqual(extraRes.status, 201, extraRes.body);
            const extraItem = JSON.parse(extraRes.body).item;
            assert.strictEqual(extraItem.slot_clave, 'extra_meal');
            assert.strictEqual(extraItem.isExtraMeal, true);
            assert.strictEqual(extraItem.isMandatoryMeal, false);

            // Summary conserva mealsTotal === 3
            const mbSummaryRes = JSON.parse((await request({
                port,
                reqPath: `/api/get-meals-breaks?begin=${dFlex}&end=${dFlex}`,
                headers: { Cookie: adminCookie }
            })).body);
            assert.strictEqual(mbSummaryRes.summary.mealsTotal, 3);
            assert.strictEqual(mbSummaryRes.summary.extraMealsCount, 1);

            // Empalme contra comida extra -> 409 MEAL_BREAK_TIME_CONFLICT
            const clashExtraRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/meals-breaks/save-day',
                headers: { Cookie: adminCookie },
                body: {
                    fecha: dFlex,
                    tipo: 'break',
                    titulo: 'Break choca extra',
                    hora_programada: '17:10',
                    hora_fin: '17:30'
                }
            });
            assert.strictEqual(clashExtraRes.status, 409);
            assert.strictEqual(JSON.parse(clashExtraRes.body).code, 'MEAL_BREAK_TIME_CONFLICT');

            // Skip y DELETE permitidos en comida extra
            const skipExtraRes = await request({
                port,
                method: 'POST',
                reqPath: `/api/meals-breaks/${extraItem.id}/skip`,
                headers: { Cookie: adminCookie },
                body: { fecha: dFlex }
            });
            assert.strictEqual(skipExtraRes.status, 200);
            assert.strictEqual(JSON.parse(skipExtraRes.body).item.estado, 'omitido');

            const delExtraRes = await request({
                port,
                method: 'DELETE',
                reqPath: `/api/meals-breaks/${extraItem.id}`,
                headers: { Cookie: adminCookie }
            });
            assert.strictEqual(delExtraRes.status, 200);

            // Comidas obligatorias siguen protegidas (400 en skip y delete)
            for (const slot of ['breakfast', 'lunch', 'dinner']) {
                const sRes = await request({
                    port,
                    method: 'POST',
                    reqPath: `/api/meals-breaks/meal:${dFlex}:${slot}/skip`,
                    headers: { Cookie: adminCookie },
                    body: { fecha: dFlex }
                });
                assert.strictEqual(sRes.status, 400);
                const dRes = await request({
                    port,
                    method: 'DELETE',
                    reqPath: `/api/meals-breaks/meal:${dFlex}:${slot}`,
                    headers: { Cookie: adminCookie }
                });
                assert.strictEqual(dRes.status, 400);
            }

            // 6. Workout con hora_programada + hora_fin calcula duracion_programada_min y valida conflictos
            const wkRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dFlex, titulo: 'Fuerza Superior', hora_programada: '18:00', hora_fin: '19:15' }
            });
            assert.strictEqual(wkRes.status, 201, wkRes.body);
            assert.strictEqual(JSON.parse(wkRes.body).item.duracion_programada_min, 75);

            const wkBadRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: dFlex, titulo: 'Corto', hora_programada: '19:00', hora_fin: '19:05' }
            });
            assert.strictEqual(wkBadRes.status, 400);

            const wkConflictAgenda = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: '2028-04-11', titulo: 'Choque Agenda', hora_programada: '15:00', hora_fin: '16:00' }
            });
            assert.strictEqual(wkConflictAgenda.status, 201);
            const agBlockRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/insert-agenda',
                headers: { Cookie: adminCookie, 'X-Idempotency-Key': 'wk-ag-clash' },
                body: { fecha: '2028-04-12', bloque: 'tarde', hora: '15:00', duracion_min: 45, titulo: 'Clase Fija', tipo: 'evento', categoria: 'universidad' }
            });
            assert.strictEqual(agBlockRes.status, 201);
            const wkAgClashRes = await request({
                port,
                method: 'POST',
                reqPath: '/api/workout/save-day',
                headers: { Cookie: adminCookie },
                body: { fecha: '2028-04-12', titulo: 'Cardio', hora_programada: '15:10', hora_fin: '15:50' }
            });
            assert.strictEqual(wkAgClashRes.status, 409);
            assert.strictEqual(JSON.parse(wkAgClashRes.body).code, 'WORKOUT_AGENDA_CONFLICT');

            assert.strictEqual(tz, 'America/Monterrey');
        } finally {
            agendaInserts.length = 0;
            agendaInserts.push(...backupAgenda);
            mealBreakInserts.length = 0;
            mealBreakInserts.push(...backupMealBreak);
            workoutInserts.length = 0;
            workoutInserts.push(...backupWorkout);
        }
    });
};
