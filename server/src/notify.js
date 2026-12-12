// Точка расширения для уведомлений (e-mail / Telegram / Mattermost).
// Сейчас уведомления отключены и никуда не отправляются — включаются позже
// через настройку notifications_enabled и реализацию канала ниже.
export function createNotifier(store) {
  const enabled = () => {
    const row = store.get("SELECT value FROM settings WHERE key = 'notifications_enabled'");
    return row?.value === 'true';
  };

  const publish = (topic, payload) => {
    if (!enabled()) return;
    // TODO: реализовать канал доставки (SMTP, Telegram Bot API, вебхук Mattermost).
    console.log(`[notify:${topic}]`, JSON.stringify(payload));
  };

  return {
    eventCreated(event, actor) {
      publish('event.created', summarize(event, actor));
    },
    eventUpdated(event, actor) {
      publish('event.updated', summarize(event, actor));
    },
    eventMoved(event, actor, previousStartAt) {
      publish('event.moved', { ...summarize(event, actor), previousStartAt });
    },
    eventDeleted(event, actor) {
      publish('event.deleted', { id: event.id, title: event.title, actor: actor?.display_name });
    },
  };
}

function summarize(event, actor) {
  return {
    id: event.id,
    title: event.title,
    startAt: event.startAt,
    durationMinutes: event.durationMinutes,
    department: event.department?.name,
    impacts: event.impacts?.map((d) => d.name),
    actor: actor?.display_name || actor?.login || null,
  };
}
