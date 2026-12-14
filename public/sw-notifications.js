/* Personal Daily Hub — Dedicated Same-Origin Desktop Notification Service Worker */
'use strict';

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

async function broadcastToClients(message) {
    const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
    });
    for (const client of clientList) {
        try {
            client.postMessage(message);
        } catch (_) {}
    }
    return clientList;
}

async function focusOrOpenView(targetView = 'inicio', navMessage = null) {
    const safeView = String(targetView || 'inicio').replace(/[^a-z0-9_-]/gi, '') || 'inicio';
    const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
    });

    for (const client of clientList) {
        if (!client || typeof client.focus !== 'function') continue;
        try {
            await client.focus();
            if (navMessage) {
                client.postMessage(navMessage);
            }
            return client;
        } catch (_) {}
    }

    if (typeof self.clients.openWindow === 'function') {
        const opened = await self.clients.openWindow(`/#${safeView}`);
        return opened;
    }
    return null;
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const data = (event.notification && event.notification.data && typeof event.notification.data === 'object')
        ? event.notification.data
        : {};
    const clickedActionId = String(event.action || '').trim();
    const targetView = String(data.targetView || 'inicio').trim() || 'inicio';

    if (!clickedActionId) {
        event.waitUntil(
            focusOrOpenView(targetView, {
                type: 'PDH_SW_NAVIGATE',
                targetView,
                targetDate: data.targetDate || null,
                targetTime: data.targetTime || null,
                targetTab: data.targetTab || null,
                reminderKey: data.key || ''
            })
        );
        return;
    }

    event.waitUntil((async () => {
        const actionMap = (data.actionMap && typeof data.actionMap === 'object') ? data.actionMap : {};
        const mapped = actionMap[clickedActionId] || {};
        const effectiveAction = String(mapped.action || clickedActionId).trim().toLowerCase();
        const effectiveKey = String(mapped.key || (effectiveAction === 'ack' ? (data.ackKey || data.key) : data.key) || '').trim();

        const payload = {
            key: effectiveKey,
            action: effectiveAction,
            type: data.type || 'general',
            refId: data.refId || null,
            title: data.title || '',
            message: data.message || '',
            ...(data.workoutTargetId ? { workoutTargetId: data.workoutTargetId } : {}),
            ...(data.mealTargetId ? { mealTargetId: data.mealTargetId } : {}),
            ...(data.habitTargetId ? { habitTargetId: data.habitTargetId } : {})
        };

        if (mapped.minutes !== undefined && mapped.minutes !== null && Number(mapped.minutes) > 0) {
            payload.minutes = Number(mapped.minutes);
        } else if (effectiveAction === 'snooze') {
            payload.minutes = Number(data.defaultSnoozeMin) || 15;
        } else if (effectiveAction.startsWith('extend_')) {
            payload.minutes = Number(data.defaultExtendMin) || 10;
        }

        let res = null;
        let responseData = null;
        try {
            res = await fetch('/api/reminders/snooze', {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
                responseData = await res.json().catch(() => null);
            } else {
                const textMsg = await res.text().catch(() => '');
                responseData = textMsg ? { message: textMsg } : null;
            }
        } catch (err) {
            responseData = { message: err && err.message ? err.message : 'Notification action failed' };
        }

        const msgPayload = {
            type: 'PDH_SW_REMINDER_ACTION_DONE',
            ok: Boolean(res && res.ok),
            status: res ? res.status : 0,
            action: effectiveAction,
            sleepCheckin: Boolean(data.sleepCheckin),
            reminderKey: data.key || '',
            targetView,
            targetDate: data.targetDate || null,
            responseData
        };

        await broadcastToClients(msgPayload);

        if (!res || !res.ok || res.status === 409) {
            await focusOrOpenView(targetView, {
                type: 'PDH_SW_NAVIGATE',
                targetView,
                targetDate: data.targetDate || null,
                reminderKey: data.key || ''
            });
        }
    })());
});
