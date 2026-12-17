/** A short two-tone chime for rotation alerts (Web Audio, no asset download). */
let context: AudioContext | null = null;

export function chime(times = 2): void {
	if (typeof window === 'undefined') return;
	const Ctor =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Ctor) return;
	context ??= new Ctor();
	const ctx = context;
	if (ctx.state === 'suspended') void ctx.resume();
	const start = ctx.currentTime + 0.02;
	for (let i = 0; i < times; i++) {
		for (const [offset, freq] of [
			[0, 880],
			[0.18, 1175]
		] as const) {
			const t = start + i * 0.55 + offset;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'sine';
			osc.frequency.value = freq;
			gain.gain.setValueAtTime(0.0001, t);
			gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
			osc.connect(gain).connect(ctx.destination);
			osc.start(t);
			osc.stop(t + 0.34);
		}
	}
	navigator.vibrate?.([180, 80, 180]);
}
