<script lang="ts">
import { ref as vueRef } from 'vue'

const TOUCH_PRIMARY_QUERY = '(hover: none), (pointer: coarse)'
const isTouchPrimary = vueRef(false)

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
	const mql = window.matchMedia(TOUCH_PRIMARY_QUERY)
	isTouchPrimary.value = mql.matches
	const onMediaChange = (event: MediaQueryListEvent) => {
		isTouchPrimary.value = event.matches
	}
	if (typeof mql.addEventListener === 'function') {
		mql.addEventListener('change', onMediaChange)
	}
}
</script>

<script setup lang="ts">
import { translate as t } from '@nextcloud/l10n'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import { computed, nextTick, ref, useId } from 'vue'
import DurationInput from '../song-editor/DurationInput.vue'
import type { InlineEditableField } from './song-view-columns'

const props = withDefaults(
	defineProps<{
		tag?: 'td' | 'div'
		field: InlineEditableField
		value: string | number | null | undefined
		displayText?: string
		ariaLabel: string
		editTitle: string
		placeholder?: string
		mode?: 'text' | 'select' | 'entity' | 'duration'
		options?: Array<{ value: number, label: string }>
		suggestions?: string[]
		entityOptions?: any[]
		entityLabelKey?: string
		entityTrackBy?: string
		createEntityTag?: (val: string) => any
		initialEntities?: any[]
		variant?: 'table-title' | 'table-meta' | 'card-title' | 'list-title'
		allowEmpty?: boolean
		canWrite?: boolean
	}>(),
	{
		tag: 'div',
		displayText: undefined,
		placeholder: undefined,
		mode: 'text',
		options: () => [],
		suggestions: () => [],
		entityOptions: () => [],
		entityLabelKey: 'name',
		entityTrackBy: undefined,
		createEntityTag: undefined,
		initialEntities: () => [],
		variant: 'table-meta',
		allowEmpty: true,
		canWrite: true,
	},
)

const emit = defineEmits<{
	save: [value: string | number | any[]]
}>()

const datalistId = `inline-datalist-${props.field}-${useId()}`
const isEditing = ref(false)
const draftText = ref('')
const draftNumber = ref(0)
const draftDuration = ref<number | null>(null)
const draftEntities = ref<any[]>([])
const initialEntitiesSnapshot = ref<any[]>([])
const inputRef = ref<HTMLInputElement | null>(null)
const selectRef = ref<any>(null)
const entitySelectRef = ref<any>(null)

const selectedNumberOption = computed(() =>
	props.options.find((opt) => opt.value === draftNumber.value) ?? null,
)

function onNumberSelect(opt: { value: number, label: string } | null) {
	if (!opt) return
	draftNumber.value = opt.value
	commitEdit()
}
const durationInputRef = ref<InstanceType<typeof DurationInput> | null>(null)

function defaultCreateEntityTag(name: string): any {
	const trimmed = name.trim()
	if (!trimmed) return null
	const labelKey = props.entityLabelKey || 'name'
	const normalized = trimmed.toLocaleLowerCase()
	const existing = props.entityOptions.find((opt) => String(opt[labelKey] ?? '').trim().toLocaleLowerCase() === normalized)
	if (existing) return existing
	return { [labelKey]: trimmed }
}

function resolveCreateOption(val: string): any {
	if (props.createEntityTag) {
		return props.createEntityTag(val)
	}
	return defaultCreateEntityTag(val)
}

function areEntitiesEqual(a: any[], b: any[], labelKey: string): boolean {
	if (a.length !== b.length) return false
	for (let i = 0; i < a.length; i++) {
		const idA = a[i]?.id
		const idB = b[i]?.id
		if (idA !== undefined && idB !== undefined) {
			if (idA !== idB) return false
		} else {
			const labelA = String(a[i]?.[labelKey] ?? '').trim().toLocaleLowerCase()
			const labelB = String(b[i]?.[labelKey] ?? '').trim().toLocaleLowerCase()
			if (labelA !== labelB) return false
		}
	}
	return true
}

let lastPointerWasTouch = false

function handlePointerDown(event: PointerEvent) {
	lastPointerWasTouch = event.pointerType === 'touch'
}

function handleTouchStart() {
	lastPointerWasTouch = true
}

function isTouchEvent(event: MouseEvent): boolean {
	if (lastPointerWasTouch) {
		return true
	}
	return 'pointerType' in event && (event as PointerEvent).pointerType === 'touch'
}

function handleTriggerClick(event: MouseEvent) {
	if (isTouchEvent(event)) {
		lastPointerWasTouch = false
		return
	}
	event.stopPropagation()
	void startEdit()
}

function handleDblClick(event: MouseEvent) {
	if (isTouchEvent(event)) {
		lastPointerWasTouch = false
		return
	}
	event.stopPropagation()
	void startEdit()
}

async function startEdit() {
	if (props.canWrite === false || isTouchPrimary.value) return
	if (isEditing.value) return
	isEditing.value = true
	if (props.mode === 'select') {
		draftNumber.value = Number(props.value ?? 0)
	} else if (props.mode === 'duration') {
		const num = Number(props.value ?? 0)
		draftDuration.value = num > 0 ? num : null
	} else if (props.mode === 'entity') {
		const initial = props.initialEntities ?? []
		const options = props.entityOptions ?? []
		const labelKey = props.entityLabelKey || 'name'
		const mapped = initial.map((item) => {
			const label = String((item as any)[labelKey] ?? '').trim().toLocaleLowerCase()
			const found = options.find((opt) => String((opt as any)[labelKey] ?? '').trim().toLocaleLowerCase() === label)
			return found ?? item
		})
		draftEntities.value = [...mapped]
		initialEntitiesSnapshot.value = [...mapped]
	} else {
		draftText.value = String(props.value ?? '')
	}
	await nextTick()
	if (inputRef.value) {
		inputRef.value.focus()
		inputRef.value.select?.()
	}
	if (selectRef.value) {
		const searchInput = (selectRef.value as any).$el?.querySelector?.('input')
		searchInput?.focus?.()
	}
	if (entitySelectRef.value) {
		const searchInput = (entitySelectRef.value as any).$el?.querySelector?.('input')
		searchInput?.focus?.()
	}
	if (durationInputRef.value) {
		durationInputRef.value.focus()
	}
}

function cancelEdit() {
	isEditing.value = false
	draftText.value = ''
	draftDuration.value = null
	draftEntities.value = []
	initialEntitiesSnapshot.value = []
}

function commitEdit() {
	if (!isEditing.value) return

	if (props.mode === 'select') {
		const nextNum = Math.max(0, Math.min(5, Number(draftNumber.value) || 0))
		const prevNum = Number(props.value ?? 0)
		cancelEdit()
		if (nextNum !== prevNum) {
			emit('save', nextNum)
		}
		return
	}

	if (props.mode === 'duration') {
		const nextSeconds = draftDuration.value && draftDuration.value > 0 ? draftDuration.value : 0
		const prevSeconds = Number(props.value ?? 0) > 0 ? Number(props.value) : 0
		cancelEdit()
		if (nextSeconds !== prevSeconds) {
			emit('save', nextSeconds)
		}
		return
	}

	if (props.mode === 'entity') {
		const result = [...draftEntities.value]
		const labelKey = props.entityLabelKey || 'name'
		const unchanged = areEntitiesEqual(initialEntitiesSnapshot.value, result, labelKey)
		cancelEdit()
		if (!unchanged) {
			emit('save', result)
		}
		return
	}

	const trimmed = draftText.value.trim()
	if (!props.allowEmpty && !trimmed) {
		return
	}

	const prevVal = String(props.value ?? '').trim()
	cancelEdit()
	if (trimmed !== prevVal) {
		emit('save', trimmed)
	}
}

interface EntitySelectVm {
	search?: string
	open?: boolean
	isComposing?: boolean
	isKeyboardNavigation?: boolean
}

function mapEntityKeydown(
	map: Record<number, (event: KeyboardEvent) => void>,
	vm: EntitySelectVm,
): Record<number, (event: KeyboardEvent) => void> {
	return {
		...map,
		13: (event: KeyboardEvent) => {
			if (vm.isComposing) {
				return
			}
			const hasSearchText = String(vm.search ?? '').trim().length > 0
			if (event.ctrlKey || event.metaKey || (!hasSearchText && (!vm.open || !vm.isKeyboardNavigation))) {
				event.preventDefault()
				event.stopPropagation()
				vm.open = false
				commitEdit()
				return
			}
			map[13]?.(event)
		},
		27: (event: KeyboardEvent) => {
			if (vm.isComposing) {
				return
			}
			event.preventDefault()
			event.stopPropagation()
			vm.open = false
			cancelEdit()
		},
	}
}

defineExpose({
	startEdit,
	cancelEdit,
	isEditing,
})
</script>

<template>
	<component
		:is="tag"
		@pointerdown="handlePointerDown"
		@touchstart.passive="handleTouchStart"
		@dblclick="handleDblClick">
		<div
			v-if="isEditing"
			:class="[$style.inlineEditContainer, mode === 'entity' && $style.inlineEditEntityContainer]"
			@click.stop
			@dblclick.stop
			@keydown.esc.prevent="cancelEdit">
			<NcSelect
				v-if="mode === 'select'"
				ref="selectRef"
				:model-value="selectedNumberOption"
				:options="options"
				:clearable="false"
				label="label"
				:input-label="ariaLabel"
				:class="$style.inlineEditSelect"
				data-test="inline-edit-select"
				@update:model-value="onNumberSelect" />
			<div
				v-else-if="mode === 'entity'"
				:class="$style.entitySelectWrapper"
				data-test="inline-edit-entity-container"
				@keydown.enter.ctrl.prevent="commitEdit"
				@keydown.enter.meta.prevent="commitEdit"
				@keydown.esc.prevent="cancelEdit">
				<NcSelect
					ref="entitySelectRef"
					v-model="draftEntities"
					:options="entityOptions"
					:multiple="true"
					:taggable="true"
					:create-option="resolveCreateOption"
					:close-on-select="false"
					:label-outside="true"
					:aria-label-combobox="ariaLabel"
					:label="entityLabelKey"
					:track-by="entityTrackBy || entityLabelKey"
					:placeholder="placeholder || t('sheetmusic', 'Select or type…')"
					:append-to-body="true"
					:map-keydown="mapEntityKeydown"
					data-test="inline-edit-entity-select" />
			</div>
			<DurationInput
				v-else-if="mode === 'duration'"
				ref="durationInputRef"
				v-model="draftDuration"
				:compact="true"
				@keydown.enter.prevent="commitEdit"
				@keydown.esc.prevent="cancelEdit" />
			<template v-else>
				<input
					ref="inputRef"
					v-model="draftText"
					type="text"
					:class="$style.inlineEditInput"
					data-test="inline-edit-input"
					:aria-label="ariaLabel"
					:placeholder="placeholder"
					:list="suggestions.length > 0 ? datalistId : undefined"
					@keydown.enter.prevent="commitEdit"
					@keydown.esc.prevent="cancelEdit">
				<datalist v-if="suggestions.length > 0" :id="datalistId">
					<option v-for="s in suggestions" :key="s" :value="s" />
				</datalist>
			</template>
			<button
				v-if="mode === 'text' || mode === 'entity' || mode === 'duration'"
				type="button"
				:class="[$style.inlineActionBtn, $style.inlineSaveBtn]"
				data-test="inline-edit-save"
				:title="t('sheetmusic', 'Save')"
				:aria-label="t('sheetmusic', 'Save')"
				@click.stop="commitEdit">
				<CheckIcon :size="14" />
			</button>
			<button
				type="button"
				:class="[$style.inlineActionBtn, $style.inlineCancelBtn]"
				data-test="inline-edit-cancel"
				:title="t('sheetmusic', 'Cancel')"
				:aria-label="t('sheetmusic', 'Cancel')"
				@click.stop="cancelEdit">
				<CloseIcon :size="14" />
			</button>
		</div>
		<div v-else :class="$style.editableCellContent">
			<slot>
				<span
					:class="[
						variant === 'table-title' && $style.tableTitle,
						variant === 'card-title' && $style.cardTitle,
						variant === 'list-title' && $style.listTitle,
					]">
					{{ displayText ?? (value ? String(value) : '—') }}
				</span>
			</slot>
			<button
				v-if="canWrite !== false && !isTouchPrimary"
				type="button"
				:class="[$style.inlineEditTrigger, 'sheetmusic-inline-edit-trigger']"
				:data-test="`inline-edit-${field}-btn`"
				:title="editTitle"
				:aria-label="editTitle"
				@click="handleTriggerClick">
				<PencilIcon :size="14" />
			</button>
		</div>
	</component>
</template>

<style module>
.editableCellContent {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 100%;
	min-width: 0;
}

.tableTitle {
	color: var(--color-main-text);
	font-weight: 600;
}

.cardTitle {
	color: var(--color-main-text);
	text-align: left;
	min-width: 0;
	overflow-wrap: break-word;
	font-weight: 600;
}

.listTitle {
	font-weight: 600;
	font-size: 0.95rem;
	color: var(--color-main-text);
	text-align: left;
}

.inlineEditTrigger {
	appearance: none;
	-webkit-appearance: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	padding: 0;
	margin: 0;
	border: 1px solid transparent;
	border-radius: 4px;
	background: transparent;
	color: var(--color-text-maxcontrast);
	cursor: pointer;
	opacity: 0;
	pointer-events: none;
	flex-shrink: 0;
	transition: opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}

.inlineEditTrigger:focus-visible {
	opacity: 0.75;
	pointer-events: auto;
}

@media (hover: hover) and (pointer: fine) {
	.editableCellContent:hover .inlineEditTrigger {
		opacity: 0.75;
		pointer-events: auto;
	}

	.inlineEditTrigger:hover {
		opacity: 1 !important;
		pointer-events: auto;
		color: var(--color-primary-element);
		background-color: var(--color-main-background);
		border-color: var(--color-border);
	}
}

@media (hover: none), (pointer: coarse) {
	.inlineEditTrigger {
		/* stylelint-disable-next-line declaration-no-important -- ensure Nextcloud global button styles cannot override */
		display: none !important;
	}
}

.inlineEditContainer {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	width: 100%;
	min-width: 140px;
}

.inlineEditEntityContainer {
	min-width: 220px;
	max-width: 440px;
}

.entitySelectWrapper {
	flex: 1;
	min-width: 170px;
}

.entitySelectWrapper :global(.multiselect),
.entitySelectWrapper :global(.select),
.entitySelectWrapper :global(.nc-select) {
	width: 100%;
	min-height: 32px;
	background-color: var(--color-main-background);
}

.entitySelectWrapper :global(.vs__dropdown-toggle) {
	border-color: var(--color-primary-element);
	border-radius: 4px;
	padding: 2px 4px;
	background-color: var(--color-main-background);
}

.inlineEditInput {
	flex: 1;
	min-width: 100px;
	padding: 4px 8px;
	border: 1px solid var(--color-primary-element);
	border-radius: 4px;
	font: inherit;
	font-weight: 500;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	box-sizing: border-box;
}

.inlineEditSelect {
	padding: 4px 6px;
	border: 1px solid var(--color-primary-element);
	border-radius: 4px;
	font: inherit;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
}

.inlineActionBtn {
	appearance: none;
	-webkit-appearance: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	padding: 0;
	margin: 0;
	border: 1px solid var(--color-border);
	border-radius: 4px;
	background-color: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
	flex-shrink: 0;
}

.inlineSaveBtn {
	color: var(--color-element-success, #16a34a);
}

.inlineSaveBtn:hover {
	background-color: var(--color-background-hover);
	border-color: var(--color-element-success, #16a34a);
}

.inlineCancelBtn {
	color: var(--color-text-maxcontrast);
}

.inlineCancelBtn:hover {
	background-color: var(--color-background-hover);
	color: var(--color-error-text);
	border-color: var(--color-border-error, var(--color-element-error));
}
</style>
