import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SongAnnotationStampPicker from '../../../src/components/song-viewer/SongAnnotationStampPicker.vue'
import { resetCustomStampsCacheForTests, useCustomStamps } from '../../../src/composables/useCustomStamps'

const mockOcsGet = vi.fn()
const mockOcsPut = vi.fn()

vi.mock('../../../src/api/ocs', () => ({
	ocsGet: (...args: unknown[]) => mockOcsGet(...args),
	ocsPut: (...args: unknown[]) => mockOcsPut(...args),
}))

describe('SongAnnotationStampPicker custom stamps tab', () => {
	beforeEach(() => {
		window.localStorage.clear()
		resetCustomStampsCacheForTests()
		mockOcsGet.mockReset()
		mockOcsPut.mockReset()
		mockOcsGet.mockResolvedValue({ stamps: [] })
		mockOcsPut.mockImplementation(async (_url: string, body: { stamps: unknown[] }) => ({
			stamps: body.stamps,
		}))
	})

	it('displays saved custom stamps grouped by category, emits select-custom and manage-custom', async () => {
		const store = useCustomStamps()
		const s1 = await store.saveStamp({
			name: 'Breath',
			category: 'Choir',
			kind: 'svg',
			content: '<svg viewBox="0 0 24 24"><path d="M12 4 L12 20"/></svg>',
			aspectRatio: 1,
			tintable: true,
		})
		const s2 = await store.saveStamp({
			name: 'Up-Bow',
			category: 'Strings',
			kind: 'svg',
			content: '<svg viewBox="0 0 24 24"><path d="M4 4 L12 20 L20 4"/></svg>',
			aspectRatio: 1,
			tintable: true,
		})

		const wrapper = mount(SongAnnotationStampPicker, {
			props: {
				active: true,
				open: true,
				stampSymbol: '\uE52F',
				customStamp: s1,
				stampColor: '#e53935',
			},
			global: { stubs: { teleport: true } },
		})

		// Trigger button previews active custom stamp
		expect(wrapper.find('[data-test="tool-stamp-custom-preview"]').exists()).toBe(true)

		// Open Custom tab
		await wrapper.find('[data-test="stamp-tab-custom"]').trigger('click')
		expect(wrapper.find(`[data-test="custom-stamp-option-${s1.id}"]`).exists()).toBe(true)
		expect(wrapper.find(`[data-test="custom-stamp-option-${s2.id}"]`).exists()).toBe(true)

		// Filter by category
		await wrapper.find('[data-test="stamp-custom-cat-Strings"]').trigger('click')
		expect(wrapper.find(`[data-test="custom-stamp-option-${s1.id}"]`).exists()).toBe(false)
		expect(wrapper.find(`[data-test="custom-stamp-option-${s2.id}"]`).exists()).toBe(true)

		// Select custom stamp
		await wrapper.find(`[data-test="custom-stamp-option-${s2.id}"]`).trigger('click')
		expect(wrapper.emitted('select-custom')?.[0]?.[0]).toMatchObject({ id: s2.id })

		// Open Manage dialog
		await wrapper.find('[data-test="manage-custom-stamps-btn"]').trigger('click')
		expect(wrapper.emitted('manage-custom')).toBeTruthy()
	})
})
