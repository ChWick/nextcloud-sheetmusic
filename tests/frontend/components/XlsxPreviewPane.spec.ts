/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import XlsxPreviewPane from '../../../src/components/file-preview/XlsxPreviewPane.vue'

describe('XlsxPreviewPane', () => {
	it('renders a single sheet without tabs', () => {
		const wrapper = mount(XlsxPreviewPane, {
			props: {
				sheets: [{ name: 'Sheet1', html: '<table><tr><td>A1</td></tr></table>' }],
			},
		})

		expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
		expect(wrapper.html()).toContain('<td>A1</td>')
	})

	it('switches between multiple sheets and resets to first sheet when sheets prop changes', async () => {
		const wrapper = mount(XlsxPreviewPane, {
			props: {
				sheets: [
					{ name: 'Program', html: '<table><tr><td>Op. 1</td></tr></table>' },
					{ name: 'Notes', html: '<table><tr><td>Encore</td></tr></table>' },
				],
			},
		})

		const tabs = wrapper.findAll('[role="tab"]')
		expect(tabs).toHaveLength(2)
		expect(wrapper.html()).toContain('Op. 1')

		await tabs[1].trigger('click')
		expect(tabs[1].attributes('aria-selected')).toBe('true')
		expect(wrapper.html()).toContain('Encore')

		await wrapper.setProps({
			sheets: [
				{ name: 'New1', html: '<table><tr><td>Fresh</td></tr></table>' },
				{ name: 'New2', html: '<table><tr><td>Second</td></tr></table>' },
			],
		})
		expect(wrapper.html()).toContain('Fresh')
	})

	it('renders structured rows directly and strips unsafe HTML/scripts without v-html', () => {
		const wrapper = mount(XlsxPreviewPane, {
			props: {
				sheets: [
					{
						name: 'Structured',
						rows: [['Title', 'Composer'], ['<img src=x onerror=alert(1)>', 'J.S. Bach']],
					},
					{
						name: 'LegacyUntrustedHtml',
						html: '<script>window.__xss = 1</script><table><tr><td><a href="javascript:alert(1)">Click</a></td><td><img src=x onerror=alert(1)>Safe</td></tr></table>',
					},
				],
			},
		})

		expect(wrapper.find('script').exists()).toBe(false)
		expect(wrapper.find('img').exists()).toBe(false)
		expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>')
		expect(wrapper.text()).toContain('J.S. Bach')

		// Switch to legacy HTML fallback tab and ensure no raw anchor/img/script elements are mounted
		wrapper.findAll('[role="tab"]')[1].trigger('click')
		return wrapper.vm.$nextTick().then(() => {
			expect(wrapper.find('a').exists()).toBe(false)
			expect(wrapper.find('img').exists()).toBe(false)
			expect(wrapper.find('script').exists()).toBe(false)
			expect(wrapper.text()).toContain('Click')
			expect(wrapper.text()).toContain('Safe')
		})
	})
})
