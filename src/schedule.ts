import { defaultAlerts, formatMessage, messages, type AlertPreferences, type Language } from './messages';
import { kyiv, readEnergyUa, scheduleDate, type Day, type Schedule } from './energy-ua';
import { readMirror } from './schedule-backup';

export type Snapshot = { schedule: Schedule; warning?: string; warnings?: string[] };
export type VerifiedSchedule = {
	schedule: Schedule;
	source?: 'energy-ua' | 'mirror';
};

export async function loadSchedule(
	group: string,
	now: Date,
	readInBrowser?: (date: string) => Promise<Schedule | undefined>,
): Promise<VerifiedSchedule> {
	const date = scheduleDate(now);
	try {
		return { schedule: await readEnergyUa(group, date), source: 'energy-ua' };
	} catch (error) {
		try {
			const schedule = await readInBrowser?.(date);
			if (schedule) return { schedule, source: 'energy-ua' };
		} catch (browserError) {
			console.warn('Energy UA Browser Run failed', browserError instanceof Error ? browserError.message : browserError);
		}
		try {
			return { schedule: await readMirror(group, date), source: 'mirror' };
		} catch (backupError) {
			console.warn('Schedule backup failed', backupError instanceof Error ? backupError.message : backupError);
			throw error;
		}
	}
}

type Status = keyof typeof messages.en.status;
const statusMarker = { '0': '🔴', '1': '🟢', '3': '🟡' };

const dateFormat = {
	en: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Kyiv' }),
	uk: new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'Europe/Kyiv' }),
};

function time(slot: number): string {
	const hour = String(Math.floor(slot / 2)).padStart(2, '0');
	return hour + (slot % 2 === 0 ? ':00' : ':30');
}

function range(start: number, end: number): string {
	return `<b>${time(start)}–${time(end)}</b>`;
}

function clockMinute(now: Date): number {
	const [, clock] = kyiv.format(now).split(' ');
	const [hours, minutes] = clock.split(':').map(Number);
	return hours * 60 + minutes;
}

export function currentSchedule(result: VerifiedSchedule | undefined, now: Date, group: string, language: Language): string {
	const copy = messages[language];
	const date = scheduleDate(now);
	const today = result?.schedule.today.date === date ? result.schedule.today : undefined;
	const minute = clockMinute(now);
	const slot = Math.floor(minute / 30);
	const scheduled = today ? outageIntervals(today) : [];
	const current = today?.slots[slot] as Status | undefined;
	let next = copy.unknownTransition;
	if (today && current) {
		let transition = slot + 1;
		while (today.slots[transition] === current) transition++;
		const status = today.slots[transition] as Status | undefined;
		next = copy.noTransition;
		if (status) {
			const minutes = transition * 30 - minute;
			const countdown = status === '0' && minutes <= defaultAlerts.minutes ? ` · <i>${copy.inMinutes(minutes)}</i>` : '';
			next = `${copy.nextAt[status]} <b>${time(transition)}</b>${countdown}`;
		}
	}
	const currentStatus = current ? statusMarker[current] + ' ' + copy.status[current] : copy.unknownStatus;
	const summary = `<b>${copy.nowShort}</b> · ${currentStatus}\n<b>${copy.nextShort}</b> · ${next}`;
	const scheduleLines = [`<b>${dateFormat[language].format(now)}</b> · <i>${copy.localTime}</i>`];
	const remaining = scheduled.filter(({ end }) => end > slot);
	for (const { start, end, status } of remaining) {
		const active = start <= slot ? ` · <i>${copy.inProgress}</i>` : '';
		scheduleLines.push(`${range(start, end)} · ${copy.outageLabels[status]}${active}`);
	}
	if (today && !remaining.length) scheduleLines.push(scheduled.length ? copy.noRemainingOutages : copy.noOutages);
	return formatMessage(group, language, summary + '\n\n' + scheduleLines.join('\n'));
}

type Interval = { start: number; end: number; status: '0' | '3' };

function outageIntervals(day: Day): Interval[] {
	const intervals: Interval[] = [];
	for (let start = 0; start < day.slots.length;) {
		const status = day.slots[start];
		let end = start + 1;
		while (day.slots[end] === status) end++;
		if (status === '0' || status === '3') intervals.push({ start, end, status });
		start = end;
	}
	return intervals;
}

function describeUpdate(before: Day, after: Day, language: Language, currentSlot: number): string[] {
	const copy = messages[language];
	const changes = new Map<Status, string[]>();
	for (let start = 0; start < after.slots.length;) {
		const status = after.slots[start] as Status;
		if (before.slots[start] === status) {
			start++;
			continue;
		}
		let end = start + 1;
		while (after.slots[end] === status && before.slots[end] !== status) end++;
		if (end > currentSlot) {
			const ranges = changes.get(status) ?? [];
			ranges.push(range(start, end));
			changes.set(status, ranges);
		}
		start = end;
	}
	return Array.from(changes, ([status, ranges]) => {
		const label = status === '3' ? copy.possibleOutage : copy.status[status];
		return [`<b>${label}</b>`, ...ranges].join('\n');
	});
}

const legacyReminderLabels = { '0': '🔴 Corte previsto', '1': '🟢 Suministro previsto' };

function reminderStatus(slots: string, slot: number) {
	const status = slots[slot];
	if ((status === '0' || status === '1') && status !== slots[slot - 1]) return status;
}

function reminderKey(day: Day, slot: number): string {
	return day.date + ' ' + time(slot) + ' · ';
}

function retainWarnings(day: Day, warnings: string[]): string[] {
	const retained: string[] = [];
	for (let slot = 1; slot < day.slots.length; slot++) {
		const status = reminderStatus(day.slots, slot);
		if (!status) continue;
		const key = reminderKey(day, slot);
		if (warnings.includes(key + status) || warnings.includes(key + legacyReminderLabels[status])) retained.push(key + status);
	}
	return retained;
}

export function notification(
	result: VerifiedSchedule,
	now: Date,
	group: string,
	language: Language,
	previous?: Snapshot,
	preferences: AlertPreferences = defaultAlerts,
) {
	const copy = messages[language];
	const messagesToSend: { text: string; snapshot: Snapshot; kind: 'update' | 'reminder' }[] = [];
	const old = previous?.schedule.today;
	const { schedule } = result;
	const day = schedule.today;
	const sameDay = old?.date === day.date;
	const changed = sameDay && old.slots !== day.slots;
	const sent = sameDay ? (previous?.warnings ?? (previous?.warning ? [previous.warning] : [])) : [];
	const warnings = changed && sent.length ? retainWarnings(day, sent) : sent;
	const minute = clockMinute(now);
	const slot = Math.floor(minute / 30);
	let snapshot: Snapshot = {
		schedule,
		...(warnings.length > 0 && { warnings }),
	};
	if (preferences.updates && changed) {
		const changes = describeUpdate(old, day, language, slot);
		if (changes.length) {
			const body = `<b>${copy.updateTitle}</b> · <b>${dateFormat[language].format(now)}</b>\n\n${changes.join('\n\n')}`;
			messagesToSend.push({ text: formatMessage(group, language, body), snapshot, kind: 'update' });
		}
	}
	for (let next = slot + 1; next < day.slots.length && next * 30 - minute <= preferences.minutes; next++) {
		const status = reminderStatus(day.slots, next);
		if (!status) continue;
		const key = reminderKey(day, next);
		const enabled = status === '1' ? preferences.return : preferences.cutoff;
		if (enabled && !warnings.includes(key + status) && !warnings.includes(key + legacyReminderLabels[status])) {
			const minutes = next * 30 - minute;
			const body = `<b>${copy.events[status]}</b>\n<b>${time(next)}</b> · <i>${copy.inMinutes(minutes)}</i>`;
			snapshot = { ...snapshot, warnings: [...warnings, key + status] };
			messagesToSend.push({ text: formatMessage(group, language, body), snapshot, kind: 'reminder' });
		}
		break;
	}
	return { snapshot, messages: messagesToSend };
}
