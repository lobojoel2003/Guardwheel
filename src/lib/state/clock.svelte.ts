import { isoDate, minutesOfDay, toMinutes } from '../domain/time.ts';

/**
 * Wall clock for the deck. A simulated time (for demos, training and tests)
 * keeps ticking at real speed from the chosen start.
 */
class Clock {
	now = $state(Date.now());
	simulated = $state(false);
	#offset = 0;
	#timer: ReturnType<typeof setInterval> | null = null;

	start() {
		if (this.#timer || typeof window === 'undefined') return;
		this.#timer = setInterval(() => {
			this.now = Date.now() + this.#offset;
		}, 250);
	}

	/** Pretend it is `time` ("HH:MM") today, or return to real time with null. */
	simulate(time: string | null, date?: string) {
		if (time === null) {
			this.#offset = 0;
			this.simulated = false;
		} else {
			const minutes = toMinutes(time);
			if (Number.isNaN(minutes)) return;
			// A throwaway Date used only to compute the offset; it is never reactive state.
			// eslint-disable-next-line svelte/prefer-svelte-reactivity
			const target = new Date();
			if (date) {
				const [y, m, d] = date.split('-').map(Number);
				target.setFullYear(y, m - 1, d);
			}
			target.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
			this.#offset = target.getTime() - Date.now();
			this.simulated = true;
		}
		this.now = Date.now() + this.#offset;
	}

	get minute(): number {
		return minutesOfDay(new Date(this.now));
	}

	get date(): string {
		return isoDate(new Date(this.now));
	}
}

export const clock = new Clock();
