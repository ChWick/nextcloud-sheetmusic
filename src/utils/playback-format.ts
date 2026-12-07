export const PLAYBACK_SPEED_PRESETS = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5] as const

export function formatPlaybackClock(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
	const m = Math.floor(seconds / 60)
	const s = Math.floor(seconds % 60)
	return `${m}:${String(s).padStart(2, '0')}`
}

export function formatStereoBalanceLabel(balance: number): 'L' | 'R' | 'L+R' {
	if (balance <= -0.9) return 'L'
	if (balance >= 0.9) return 'R'
	return 'L+R'
}

export function nextStereoBalance(balance: number): -1 | 0 | 1 {
	if (Math.abs(balance) < 0.1) return -1
	if (balance < 0) return 1
	return 0
}
