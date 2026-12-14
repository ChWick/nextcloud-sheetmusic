import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Song, SongFile, Voice } from '../types/song'
import { fetchCachedBinaryFile } from '../utils/file-binary'
import { getFileVersionToken, getVersionedFileUrl } from '../utils/file-version'
import { getFileName, isMidiFile } from '../utils/file'
import { AudioStemEngine, type AudioStemDescriptor, type AudioStemEngineSnapshot } from '../utils/audio-stem-engine'
import { clampPitchSemitones } from '../utils/audio-pitch-shifter'
import { MidiPlayerEngine, type MidiEngineSnapshot } from '../utils/midi-player-engine'
import { isEffectivelyOffline } from './useOnlineStatus'
import { formatFileVoicesLabel, resolveSongPlaybackFiles } from './useActiveVoicePreference'

export interface PlaybackSourceOption {
	key: string
	label: string
	kind: 'midi' | 'audio' | 'stems'
	file?: SongFile
}

export interface PlaybackMixerChannel {
	id: string
	label: string
	sublabel?: string
	voiceIds: number[]
	volume: number
	muted: boolean
	solo: boolean
	isPercussion?: boolean
	fileId?: number
}

export interface UseSongPlaybackOptions {
	song: () => Song | null | undefined
	activeVoiceId?: () => number | null | undefined
	voicesCatalog?: () => Voice[]
}

export function useSongPlayback(options: UseSongPlaybackOptions) {
	const currentSong = computed(() => options.song() ?? null)
	const activeVoiceId = computed(() => options.activeVoiceId?.() ?? null)
	const voicesCatalog = computed(() => options.voicesCatalog?.() ?? currentSong.value?.voices ?? [])

	const playbackFiles = computed(() => resolveSongPlaybackFiles(currentSong.value, activeVoiceId.value))
	const hasPlayback = computed(() => playbackFiles.value.all.length > 0)

	const availableSources = computed<PlaybackSourceOption[]>(() => {
		const resolved = playbackFiles.value
		const list: PlaybackSourceOption[] = []
		if (resolved.stemFiles.length >= 2) {
			list.push({
				key: 'stems',
				label: `Multi-Stem Mix (${resolved.stemFiles.length})`,
				kind: 'stems',
			})
		}
		for (const f of resolved.all) {
			const isMidi = isMidiFile(f.path) || f.audioRole === 'midi'
			const voiceTag = (f.voiceIds?.length ?? 0) > 0
				? ` [${formatFileVoicesLabel(f, voicesCatalog.value)}]`
				: ''
			list.push({
				key: String(f.id),
				label: `${getFileName(f.path)}${voiceTag}`,
				kind: isMidi ? 'midi' : 'audio',
				file: f,
			})
		}
		return list
	})

	const selectedSourceKey = ref<string>('')
	const loadedSourceSignature = ref<string>('')
	const isLoading = ref(false)
	const loadError = ref<string | null>(null)

	const isPlaying = ref(false)
	const currentTime = ref(0)
	const duration = ref(0)
	const playbackRate = ref(1.0)
	const pitchSemitones = ref(0)
	const bpm = ref<number | null>(null)
	const stereoBalance = ref(0)
	const loopA = ref<number | null>(null)
	const loopB = ref<number | null>(null)
	const loopEnabled = ref(false)
	const playAlongMuteMyVoice = ref(false)
	const channels = ref<PlaybackMixerChannel[]>([])

	let blobUrlsToRevoke: string[] = []
	let loadRequestId = 0

	function revokeBlobUrls() {
		for (const url of blobUrlsToRevoke) {
			if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
				try {
					URL.revokeObjectURL(url)
				} catch {
					// Ignore
				}
			}
		}
		blobUrlsToRevoke = []
	}

	const midiEngine = new MidiPlayerEngine((snap: MidiEngineSnapshot) => {
		if (activeEngineKind.value !== 'midi') return
		isPlaying.value = snap.isPlaying
		currentTime.value = snap.currentTime
		duration.value = snap.duration
		playbackRate.value = snap.playbackRate
		pitchSemitones.value = snap.pitchSemitones
		bpm.value = snap.bpm
		loopA.value = snap.loopA
		loopB.value = snap.loopB
		loopEnabled.value = snap.loopEnabled
		channels.value = snap.channels.map((ch) => ({
			id: ch.id,
			label: ch.name,
			sublabel: ch.instrumentName,
			voiceIds: ch.matchedVoiceId ? [ch.matchedVoiceId] : [],
			volume: ch.volume,
			muted: ch.muted,
			solo: ch.solo,
			isPercussion: ch.isPercussion,
		}))
	})

	const stemFileIdByChannelId = new Map<string, number>()

	const audioEngine = new AudioStemEngine((snap: AudioStemEngineSnapshot) => {
		if (activeEngineKind.value !== 'audio') return
		isPlaying.value = snap.isPlaying
		currentTime.value = snap.currentTime
		duration.value = snap.duration
		playbackRate.value = snap.playbackRate
		pitchSemitones.value = snap.pitchSemitones
		bpm.value = null
		stereoBalance.value = snap.stereoBalance
		loopA.value = snap.loopA
		loopB.value = snap.loopB
		loopEnabled.value = snap.loopEnabled
		channels.value = snap.channels.map((ch) => ({
			id: ch.id,
			label: ch.label,
			voiceIds: ch.voiceIds,
			volume: ch.volume,
			muted: ch.muted,
			solo: ch.solo,
			fileId: stemFileIdByChannelId.get(ch.id),
		}))
	})

	const selectedSource = computed<PlaybackSourceOption | null>(() => {
		const list = availableSources.value
		if (list.length === 0) return null
		return list.find((s) => s.key === selectedSourceKey.value) ?? list[0]
	})

	const activeEngineKind = computed<'midi' | 'audio' | null>(() => {
		const src = selectedSource.value
		if (!src) return null
		return src.kind === 'midi' ? 'midi' : 'audio'
	})

	function pickDefaultSourceKey(): string {
		const def = playbackFiles.value.defaultSource
		if (!def) return ''
		if (def === 'stems') return 'stems'
		return String(def.id)
	}

	function stopAllEngines() {
		midiEngine.stop()
		audioEngine.stop()
		revokeBlobUrls()
		isPlaying.value = false
		currentTime.value = 0
		duration.value = 0
		channels.value = []
		loadedSourceSignature.value = ''
	}

	async function resolveAudioUrl(file: SongFile, song: Song | null): Promise<string> {
		const versioned = getVersionedFileUrl(file.path, getFileVersionToken(file, song))
		if (isEffectivelyOffline() && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
			const bytes = await fetchCachedBinaryFile(versioned)
			if (bytes) {
				const blob = new Blob([bytes as unknown as BlobPart])
				const objUrl = URL.createObjectURL(blob)
				blobUrlsToRevoke.push(objUrl)
				return objUrl
			}
		}
		return versioned
	}

	async function ensureSourceLoaded(): Promise<boolean> {
		const src = selectedSource.value
		const song = currentSong.value
		if (!src || !song) return false

		const signature = `${song.id}:${src.key}:${voicesCatalog.value.map((v) => `${v.id}:${v.name}`).join(',')}`
		if (loadedSourceSignature.value === signature) {
			return true
		}

		const reqId = ++loadRequestId
		isLoading.value = true
		loadError.value = null
		midiEngine.stop()
		audioEngine.stop()
		revokeBlobUrls()
		stemFileIdByChannelId.clear()

		try {
			if (src.kind === 'midi' && src.file) {
				const url = getVersionedFileUrl(src.file.path, getFileVersionToken(src.file, song))
				const bytes = await fetchCachedBinaryFile(url, { isStale: () => reqId !== loadRequestId })
				if (!bytes || reqId !== loadRequestId) return false
				midiEngine.loadMidiBytes(bytes, voicesCatalog.value)
				midiEngine.setPlaybackRate(playbackRate.value)
				midiEngine.setPitchSemitones(pitchSemitones.value)
				midiEngine.setLoop(loopA.value, loopB.value, loopEnabled.value)
				if (playAlongMuteMyVoice.value && activeVoiceId.value) {
					midiEngine.applyPlayAlongMuteForVoice(activeVoiceId.value, true)
				}
			} else {
				const filesToLoad = src.kind === 'stems'
					? playbackFiles.value.stemFiles
					: (src.file ? [src.file] : [])
				if (filesToLoad.length === 0) return false

				const descriptors: AudioStemDescriptor[] = []
				for (const f of filesToLoad) {
					const url = await resolveAudioUrl(f, song)
					if (reqId !== loadRequestId) return false
					const chanId = `stem-${f.id}`
					stemFileIdByChannelId.set(chanId, f.id)
					descriptors.push({
						id: chanId,
						label: getFileName(f.path),
						url,
						voiceIds: f.voiceIds ?? [],
					})
				}
				audioEngine.loadTracks(descriptors)
				audioEngine.setPlaybackRate(Math.max(0.5, Math.min(1.5, playbackRate.value)))
				audioEngine.setPitchSemitones(pitchSemitones.value)
				audioEngine.setStereoBalance(stereoBalance.value)
				audioEngine.setLoop(loopA.value, loopB.value, loopEnabled.value)
				if (playAlongMuteMyVoice.value && activeVoiceId.value) {
					audioEngine.applyPlayAlongMuteForVoice(activeVoiceId.value, true)
				}
			}
			loadedSourceSignature.value = signature
			return true
		} catch (err) {
			loadError.value = err instanceof Error ? err.message : 'Failed to load playback track'
			return false
		} finally {
			if (reqId === loadRequestId) {
				isLoading.value = false
			}
		}
	}

	async function play(): Promise<void> {
		const ok = await ensureSourceLoaded()
		if (!ok) return
		if (activeEngineKind.value === 'midi') {
			midiEngine.play()
		} else if (activeEngineKind.value === 'audio') {
			await audioEngine.play()
		}
	}

	function pause(): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.pause()
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.pause()
		}
	}

	function stop(): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.stop()
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.stop()
		}
	}

	async function togglePlay(): Promise<void> {
		if (isPlaying.value) {
			pause()
		} else {
			await play()
		}
	}

	async function selectSource(key: string, autoPlay = false): Promise<void> {
		if (selectedSourceKey.value !== key) {
			stopAllEngines()
			selectedSourceKey.value = key
		}
		const ok = await ensureSourceLoaded()
		if (ok && autoPlay) {
			await play()
		}
	}

	async function playFile(file: SongFile): Promise<void> {
		const key = String(file.id)
		if (selectedSourceKey.value === key && isPlaying.value) {
			pause()
			return
		}
		await selectSource(key, true)
	}

	function seek(seconds: number): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.seek(seconds)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.seek(seconds)
		}
	}

	function setPlaybackRate(rate: number): void {
		playbackRate.value = rate
		if (activeEngineKind.value === 'midi') {
			midiEngine.setPlaybackRate(rate)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.setPlaybackRate(rate)
		}
	}

	function setPitchSemitones(semitones: number): void {
		const clamped = clampPitchSemitones(semitones)
		pitchSemitones.value = clamped
		if (activeEngineKind.value === 'midi') {
			midiEngine.setPitchSemitones(clamped)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.setPitchSemitones(clamped)
		}
	}

	function setStereoBalance(balance: number): void {
		stereoBalance.value = balance
		audioEngine.setStereoBalance(balance)
	}

	function syncLoopToEngine() {
		if (activeEngineKind.value === 'midi') {
			midiEngine.setLoop(loopA.value, loopB.value, loopEnabled.value)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.setLoop(loopA.value, loopB.value, loopEnabled.value)
		}
	}

	function markLoopA(atTime?: number): void {
		const t = atTime ?? currentTime.value
		loopA.value = Math.max(0, t)
		if (loopB.value !== null && loopB.value <= loopA.value) {
			loopB.value = null
			loopEnabled.value = false
		}
		syncLoopToEngine()
	}

	function markLoopB(atTime?: number): void {
		const t = atTime ?? currentTime.value
		if (loopA.value === null) {
			loopA.value = 0
		}
		if (t > loopA.value + 0.1) {
			loopB.value = t
			loopEnabled.value = true
			syncLoopToEngine()
		}
	}

	function clearLoop(): void {
		loopA.value = null
		loopB.value = null
		loopEnabled.value = false
		syncLoopToEngine()
	}

	function toggleLoop(): void {
		if (loopA.value !== null && loopB.value !== null) {
			loopEnabled.value = !loopEnabled.value
			syncLoopToEngine()
		}
	}

	function setChannelVolume(channelId: string, volume: number): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.setChannelVolume(channelId, volume)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.setChannelVolume(channelId, volume)
		}
	}

	function toggleChannelMute(channelId: string): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.toggleChannelMute(channelId)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.toggleChannelMute(channelId)
		}
	}

	function toggleChannelSolo(channelId: string): void {
		if (activeEngineKind.value === 'midi') {
			midiEngine.toggleChannelSolo(channelId)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.toggleChannelSolo(channelId)
		}
	}

	function setPlayAlongMuteMyVoice(mute: boolean): void {
		playAlongMuteMyVoice.value = mute
		if (activeEngineKind.value === 'midi') {
			midiEngine.applyPlayAlongMuteForVoice(activeVoiceId.value, mute)
		} else if (activeEngineKind.value === 'audio') {
			audioEngine.applyPlayAlongMuteForVoice(activeVoiceId.value, mute)
		}
	}

	function togglePlayAlongMuteMyVoice(): void {
		setPlayAlongMuteMyVoice(!playAlongMuteMyVoice.value)
	}

	// Reset and pick best default source whenever the song changes
	watch(
		() => currentSong.value?.id,
		() => {
			stopAllEngines()
			loopA.value = null
			loopB.value = null
			loopEnabled.value = false
			pitchSemitones.value = 0
			midiEngine.setPitchSemitones(0)
			audioEngine.setPitchSemitones(0)
			selectedSourceKey.value = pickDefaultSourceKey()
		},
		{ immediate: true },
	)

	// Keep selectedSourceKey valid when files of the current song change
	watch(
		availableSources,
		(sources) => {
			if (sources.length === 0) {
				selectedSourceKey.value = ''
				return
			}
			if (!sources.some((s) => s.key === selectedSourceKey.value)) {
				selectedSourceKey.value = pickDefaultSourceKey() || sources[0].key
			}
		},
		{ immediate: true },
	)

	// Re-apply Play-Along mute when "My Voice" changes
	watch(activeVoiceId, (nextVoice) => {
		if (playAlongMuteMyVoice.value) {
			if (activeEngineKind.value === 'midi') {
				midiEngine.applyPlayAlongMuteForVoice(nextVoice, true)
			} else if (activeEngineKind.value === 'audio') {
				audioEngine.applyPlayAlongMuteForVoice(nextVoice, true)
			}
		}
	})

	onBeforeUnmount(() => {
		midiEngine.destroy()
		audioEngine.destroy()
		revokeBlobUrls()
	})

	return {
		playbackFiles,
		hasPlayback,
		availableSources,
		selectedSourceKey,
		selectedSource,
		activeEngineKind,
		isLoading,
		loadError,
		isPlaying,
		currentTime,
		duration,
		playbackRate,
		pitchSemitones,
		bpm,
		stereoBalance,
		loopA,
		loopB,
		loopEnabled,
		playAlongMuteMyVoice,
		channels,
		ensureSourceLoaded,
		selectSource,
		playFile,
		play,
		pause,
		stop,
		togglePlay,
		seek,
		setPlaybackRate,
		setPitchSemitones,
		setStereoBalance,
		markLoopA,
		markLoopB,
		clearLoop,
		toggleLoop,
		setChannelVolume,
		toggleChannelMute,
		toggleChannelSolo,
		setPlayAlongMuteMyVoice,
		togglePlayAlongMuteMyVoice,
	}
}
