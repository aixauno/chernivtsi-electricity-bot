export type Language = 'en' | 'uk';

export const messages = {
	en: {
		title: (group: string) => `Chernivtsi · Group ${group}`,
		updateTitle: 'Schedule update',
		todayButton: 'Today’s schedule',
		unknownStatus: 'Status unknown',
		unknownTransition: 'Next change unknown',
		noTransition: 'No more changes today',
		localTime: 'Kyiv time',
		alertsButton: 'Alerts',
		alertLabels: { updates: 'Schedule changes', cutoff: 'Upcoming outages', return: 'Power returns' },
		alertTiming: 'Remind me before an outage or power return',
		alertMinutes: (minutes: number) => `${minutes} min`,
		paused: 'Your preferences are saved.',
		noAlertTypes: 'Select at least one alert type to receive notifications.',
		inMinutes: (minutes: number) => `in ${minutes} min`,
		events: { '0': 'Outage expected', '1': 'Power expected back' },
		nextAt: { '0': 'Outage expected at', '1': 'Power expected back at', '3': 'Supply uncertain from' },
		possibleOutage: 'Possible outage',
		welcome:
			'<b>Welcome!</b> Check today’s outage schedule or choose what to get alerts about.\n\n<b>/status</b> — show today’s schedule\n<b>/alerts</b> — manage alerts\n<b>/language</b> — choose a language\n<b>/help</b> — show this guide',
		language: '<b>Choose your language</b>',
		saved: '<b>English selected</b>',
		nowShort: 'NOW',
		nextShort: 'NEXT',
		outageLabels: { '0': 'Outage', '3': 'Supply uncertain' },
		inProgress: 'now',
		noOutages: 'No outages scheduled.',
		noRemainingOutages: 'No more outages scheduled for today.',
		status: { '0': 'Outage expected', '1': 'Power expected', '3': 'Supply uncertain' },
		languageButton: 'Language',
		subscribeButton: 'Receive alerts',
		unsubscribeButton: 'Stop alerts',
		subscribed: '<b>Alerts are on</b>',
		unsubscribed: '<b>Alerts are off</b>',
	},
	uk: {
		title: (group: string) => `Чернівці · Група ${group}`,
		updateTitle: 'Оновлення графіка',
		todayButton: 'Графік на сьогодні',
		unknownStatus: 'Стан невідомий',
		unknownTransition: 'Час наступної зміни невідомий',
		noTransition: 'На сьогодні змін більше немає',
		localTime: 'Київський час',
		alertsButton: 'Сповіщення',
		alertLabels: { updates: 'Зміни графіка', cutoff: 'Майбутні відключення', return: 'Відновлення живлення' },
		alertTiming: 'Нагадувати до відключення або відновлення',
		alertMinutes: (minutes: number) => `${minutes} хв`,
		paused: 'Ваші налаштування збережено.',
		noAlertTypes: 'Оберіть хоча б один тип сповіщень, щоб їх отримувати.',
		inMinutes: (minutes: number) => `через ${minutes} хв`,
		events: { '0': 'Очікується відключення', '1': 'Очікується відновлення живлення' },
		nextAt: { '0': 'Відключення очікується о', '1': 'Відновлення живлення очікується о', '3': 'Електропостачання невизначене з' },
		possibleOutage: 'Можливе відключення',
		welcome:
			'<b>Вітаю!</b> Перегляньте графік відключень на сьогодні або оберіть, про що отримувати сповіщення.\n\n<b>/status</b> — графік на сьогодні\n<b>/alerts</b> — налаштувати сповіщення\n<b>/language</b> — вибрати мову\n<b>/help</b> — показати довідку',
		language: '<b>Оберіть мову</b>',
		saved: '<b>Обрано українську мову</b>',
		nowShort: 'ЗАРАЗ',
		nextShort: 'ДАЛІ',
		outageLabels: { '0': 'Відключення', '3': 'Електропостачання невизначене' },
		inProgress: 'зараз',
		noOutages: 'Відключень не заплановано.',
		noRemainingOutages: 'На сьогодні більше відключень не заплановано.',
		status: { '0': 'Очікується відключення', '1': 'Очікується електропостачання', '3': 'Електропостачання невизначене' },
		languageButton: 'Мова',
		subscribeButton: 'Отримувати сповіщення',
		unsubscribeButton: 'Вимкнути сповіщення',
		subscribed: '<b>Сповіщення увімкнено</b>',
		unsubscribed: '<b>Сповіщення вимкнено</b>',
	},
};

type AlertKind = keyof typeof messages.en.alertLabels;
const reminderOptions = [5, 15, 30] as const;
export type AlertPreferences = Record<AlertKind, boolean> & { minutes: (typeof reminderOptions)[number] };
export const defaultAlerts: AlertPreferences = { updates: true, cutoff: true, return: true, minutes: 15 };
const alertKinds = Object.keys(messages.en.alertLabels) as AlertKind[];
const legacyAlertLabels = {
	updates: ['schedule changes', 'зміни графіка'],
	cutoff: ['outage reminder', 'нагадування про відключення'],
	return: ['power return reminder', 'нагадування про відновлення'],
};

export function alertPanel(group: string, language: Language, preferences: AlertPreferences, active: boolean) {
	const copy = messages[language];
	const timing = preferences.cutoff || preferences.return;
	const button = (text: string, action: string) => ({ text, callback_data: 'alerts:' + action });
	const master = [button(active ? copy.unsubscribeButton : copy.subscribeButton, active ? 'off' : 'on')];
	const choices = alertKinds.map((kind) => [
		button((preferences[kind] ? '✓ ' : '○ ') + copy.alertLabels[kind], kind + ':' + (preferences[kind] ? 'off' : 'on')),
	]);
	const minutes = reminderOptions.map((option) =>
		button((preferences.minutes === option ? '✓ ' : '') + copy.alertMinutes(option), 'minutes:' + option),
	);
	const lines = [active ? copy.subscribed : copy.unsubscribed];
	if (!active) lines.push(copy.paused);
	else if (timing) lines.push(copy.alertTiming);
	else if (!preferences.updates) lines.push(copy.noAlertTypes);
	return {
		text: formatMessage(group, language, lines.join('\n')),
		markup: { inline_keyboard: active ? [...choices, ...(timing ? [minutes] : []), master] : [master] },
	};
}

export function parseAlertAction(data: string) {
	if (data === 'alerts:on' || data === 'alerts:off') return data === 'alerts:on';
	const [prefix, action, value, extra] = data.split(':');
	if (prefix !== 'alerts' || extra !== undefined) return;
	if (action === 'minutes') {
		const minutes = reminderOptions.find((option) => String(option) === value);
		if (minutes) return { type: 'leadTime' as const, minutes };
	}
	const kind = alertKinds.find((option) => option === action);
	if (kind && (value === 'on' || value === 'off')) return { type: 'alertKind' as const, kind, enabled: value === 'on' };
}

export function formatMessage(group: string, language: Language, body: string): string {
	const title = messages[language].title(group).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	return `<b>${title}</b>\n────────────────────\n\n${body}`;
}

export function menu(language: Language) {
	const copy = messages[language];
	return {
		keyboard: [[{ text: copy.todayButton }], [{ text: copy.alertsButton }, { text: copy.languageButton }]],
		resize_keyboard: true,
	};
}

export const languageMenu = {
	keyboard: [[{ text: 'Українська' }, { text: 'English' }]],
	resize_keyboard: true,
	one_time_keyboard: true,
};

export function parseCommand(text: string) {
	const input = text.trim().toLowerCase();
	const command = input.startsWith('/') ? input.split(/[\s@]/, 1)[0] : input;
	const label = command.replace(/^[✓○] /u, '');
	const minutes = reminderOptions.find((option) => label === option + ' min before' || label === 'за ' + option + ' хв');
	if (minutes) return { type: 'leadTime' as const, minutes };
	const kind = alertKinds.find((option) => legacyAlertLabels[option].includes(label));
	if (kind) return { type: 'alertKind' as const, kind, enabled: !command.startsWith('✓ ') };
	switch (command) {
		case '/today':
		case 'today’s schedule':
		case 'графік на сьогодні':
		case 'today':
		case 'сьогодні':
		case 'hoy':
			return 'status';
		case '/alerts':
		case 'alerts':
		case 'сповіщення':
		case 'alert settings':
		case 'налаштування сповіщень':
			return 'alerts';
		case 'back':
		case 'назад':
			return 'back';
		case '/start':
		case '/help':
			return 'help';
		case '/subscribe':
		case 'receive alerts':
		case 'отримувати сповіщення':
			return 'subscribe';
		case '/unsubscribe':
		case 'stop alerts':
		case 'вимкнути сповіщення':
			return 'unsubscribe';
		case '/status':
		case '/estado':
		case 'power status':
		case 'стан живлення':
		case '⚡ power status':
		case '⚡ стан живлення':
			return 'status';
		case '/language':
		case 'language':
		case 'idioma':
		case 'мова':
		case '🌐 language':
		case '🌐 мова':
			return 'language';
		case '/uk':
		case 'українська':
		case '🇺🇦 українська':
			return 'uk';
		case '/en':
		case 'english':
		case '🇬🇧 english':
			return 'en';
	}
}
