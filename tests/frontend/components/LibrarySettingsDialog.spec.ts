import axios from '@nextcloud/axios'
import { flushPromises, mount } from '@vue/test-utils'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LibrarySettingsDialog from '../../../src/components/LibrarySettingsDialog.vue'
import type { Library } from '../../../src/types/library'

vi.mock('@nextcloud/axios', () => ({
	default: {
		get: vi.fn(),
		put: vi.fn(),
		post: vi.fn(),
		delete: vi.fn(),
	},
}))

vi.mock('@nextcloud/router', () => ({
	generateOcsUrl: (path: string) => `/ocs/v2.php${path}`,
	generateUrl: (path: string) => `/index.php${path}`,
}))

vi.mock('@nextcloud/l10n', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@nextcloud/l10n')>()
	return {
		...actual,
		translate: vi.fn((_app: string, text: string, vars?: Record<string, unknown>) => {
			if (!vars) return text
			return text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`))
		}),
	}
})

const mountOptions = {
	global: {
		stubs: {
			teleport: true,
		},
	},
}

describe('LibrarySettingsDialog.vue', () => {
	const mockLibraries: Library[] = [
		{ id: 1, path: '/Noten/library.db', autoPaths: true, autoPdfMetadata: true },
		{ id: 2, path: '/Noten/other.db', autoPaths: false, autoPdfMetadata: false },
	]

	beforeEach(() => {
		vi.resetAllMocks()
		vi.mocked(axios.get).mockResolvedValue({
			data: {
				ocs: {
					data: {
						sublibraries: [],
					},
				},
			},
		} as any)
	})

	it('renders dialog with settings enabled for library 1', () => {
		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const checkboxes = wrapper.findAll('input[type="checkbox"]')
		expect(checkboxes).toHaveLength(3)
		expect((checkboxes[0].element as HTMLInputElement).checked).toBe(true)
		expect((checkboxes[1].element as HTMLInputElement).checked).toBe(true)
		expect((checkboxes[2].element as HTMLInputElement).checked).toBe(false)
	})

	it('renders dialog with settings disabled for library 2', () => {
		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 2,
				libraries: mockLibraries,
			},
		})

		const checkboxes = wrapper.findAll('input[type="checkbox"]')
		expect(checkboxes).toHaveLength(3)
		expect((checkboxes[0].element as HTMLInputElement).checked).toBe(false)
		expect((checkboxes[1].element as HTMLInputElement).checked).toBe(false)
		expect((checkboxes[2].element as HTMLInputElement).checked).toBe(false)
	})

	it('toggles mobilesheetsSyncEnabled and calls PUT endpoint', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						library: { id: 1, path: '/Noten/library.db', autoPaths: true, autoPdfMetadata: true, mobilesheetsSyncEnabled: true },
					},
				},
			},
		})

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const checkboxes = wrapper.findAll('input[type="checkbox"]')
		await checkboxes[2].setValue(true)

		expect(axios.put).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/libraries/1/settings',
			{ mobilesheetsSyncEnabled: true },
			expect.any(Object),
		)
	})

	it('toggles autoPaths and calls PUT endpoint, emitting updated libraries', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						library: { id: 1, path: '/Noten/library.db', autoPaths: false, autoPdfMetadata: true },
					},
				},
			},
		})

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const checkboxes = wrapper.findAll('input[type="checkbox"]')
		await checkboxes[0].setValue(false)

		expect(axios.put).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/libraries/1/settings',
			{ autoPaths: false },
			expect.objectContaining({
				headers: { 'OCS-APIREQUEST': 'true', Accept: 'application/json' },
			}),
		)

		expect(wrapper.emitted('update:libraries')).toBeTruthy()
		const emittedLibs = wrapper.emitted('update:libraries')![0][0] as Library[]
		expect(emittedLibs.find(l => l.id === 1)?.autoPaths).toBe(false)
	})

	it('toggles autoPdfMetadata and calls PUT endpoint, emitting updated libraries', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						library: { id: 1, path: '/Noten/library.db', autoPaths: true, autoPdfMetadata: false },
					},
				},
			},
		})

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const checkboxes = wrapper.findAll('input[type="checkbox"]')
		await checkboxes[1].setValue(false)

		expect(axios.put).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/libraries/1/settings',
			{ autoPdfMetadata: false },
			expect.objectContaining({
				headers: { 'OCS-APIREQUEST': 'true', Accept: 'application/json' },
			}),
		)

		expect(wrapper.emitted('update:libraries')).toBeTruthy()
		const emittedLibs = wrapper.emitted('update:libraries')![0][0] as Library[]
		expect(emittedLibs.find(l => l.id === 1)?.autoPdfMetadata).toBe(false)
	})

	it('handles save errors gracefully', async () => {
		vi.mocked(axios.put).mockRejectedValueOnce(new Error('Network error'))

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const checkbox = wrapper.find('input[type="checkbox"]')
		await checkbox.setValue(false)

		expect(axios.put).toHaveBeenCalled()
		const errorText = wrapper.find('[role="alert"]')
		expect(errorText.exists()).toBe(true)
		expect(errorText.text()).toContain('Could not save library settings.')
	})

	it('emits close when close button is clicked', async () => {
		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const closeButton = wrapper.findAll('button').find(b => b.text().trim() === 'Close')!
		await closeButton.trigger('click')

		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('updates namingRulePreset and calls PUT endpoint, emitting updated libraries', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						library: { id: 1, path: '/Noten/library.db', autoPaths: true, autoPdfMetadata: true, namingRulePreset: 'artist' },
					},
				},
			},
		})

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const select = wrapper.findComponent(NcSelect)
		const options = select.props('options') as Array<{ id: string; label: string }>
		select.vm.$emit('update:modelValue', options.find(o => o.id === 'artist'))
		await flushPromises()

		expect(axios.put).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/libraries/1/settings',
			{ namingRulePreset: 'artist' },
			expect.objectContaining({
				headers: { 'OCS-APIREQUEST': 'true', Accept: 'application/json' },
			}),
		)

		expect(wrapper.emitted('update:libraries')).toBeTruthy()
		const emittedLibs = wrapper.emitted('update:libraries')![0][0] as Library[]
		expect(emittedLibs.find(l => l.id === 1)?.namingRulePreset).toBe('artist')
	})

	it('updates namingRulePreset to disabled and calls PUT endpoint', async () => {
		vi.mocked(axios.put).mockResolvedValueOnce({
			data: {
				ocs: {
					data: {
						library: { id: 1, path: '/Noten/library.db', autoPaths: true, autoPdfMetadata: true, namingRulePreset: 'disabled' },
					},
				},
			},
		})

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const select = wrapper.findComponent(NcSelect)
		const options = select.props('options') as Array<{ id: string; label: string }>
		select.vm.$emit('update:modelValue', options.find(o => o.id === 'disabled'))
		await flushPromises()

		expect(axios.put).toHaveBeenCalledWith(
			'/ocs/v2.php/apps/sheetmusic/api/libraries/1/settings',
			{ namingRulePreset: 'disabled' },
			expect.objectContaining({
				headers: { 'OCS-APIREQUEST': 'true', Accept: 'application/json' },
			}),
		)

		const emittedLibs = wrapper.emitted('update:libraries')![0][0] as Library[]
		expect(emittedLibs.find(l => l.id === 1)?.namingRulePreset).toBe('disabled')
	})

	it('toggles naming rule help explanation box', async () => {
		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		expect(wrapper.text()).not.toContain('Understanding File Organization')

		const helpButton = wrapper.findAll('button').find(b => b.text().includes('Help & examples'))
		expect(helpButton).toBeDefined()
		await helpButton!.trigger('click')

		expect(wrapper.text()).toContain('Understanding File Organization')
		expect(wrapper.text()).toContain('Hide help')

		await helpButton!.trigger('click')
		expect(wrapper.text()).not.toContain('Understanding File Organization')
	})

	it('emits open-sublibraries when manage sub-libraries button is clicked', async () => {
		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		const manageButton = wrapper.findAll('button').find(b => b.text().includes('Manage Sub-Libraries'))
		expect(manageButton).toBeDefined()
		await manageButton!.trigger('click')

		expect(wrapper.emitted('open-sublibraries')).toBeTruthy()
	})

	it('displays current app version, release date, and build hash in settings', () => {
		document.body.innerHTML = '<div id="sheetmusic" data-app-version="0.0.3-rc6" data-release-date="2026-11-17" data-asset-version="18ef4f34a72c"></div>'

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: 1,
				libraries: mockLibraries,
			},
		})

		expect(wrapper.find('[data-test="app-version-value"]').text()).toBe('v0.0.3-rc6')
		expect(wrapper.find('[data-test="app-release-date"]').text()).toContain('2026-11-17')
		expect(wrapper.find('[data-test="app-asset-version"]').text()).toContain('18ef4f34a72c')
		expect(wrapper.find('[data-test="check-updates-btn"]').exists()).toBe(true)

		document.body.innerHTML = ''
	})

	it('still renders app version section when no library is selected', () => {
		document.body.innerHTML = '<div id="sheetmusic" data-app-version="0.0.3-rc6" data-release-date="2026-11-17" data-asset-version="18ef4f34a72c"></div>'

		const wrapper = mount(LibrarySettingsDialog, {
			...mountOptions,
			props: {
				selectedLibrary: -1,
				libraries: [],
			},
		})

		expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
		expect(wrapper.find('[data-test="app-version-value"]').text()).toBe('v0.0.3-rc6')

		document.body.innerHTML = ''
	})
})

