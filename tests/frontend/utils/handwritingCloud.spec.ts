import { describe, expect, it } from 'vitest'
import {
	computeNormalizedCloudDistance,
	dist2D,
	prepareCloud,
	SAMPLE_COUNT,
	strokePathLength,
} from '../../../src/utils/handwritingCloud'

describe('handwritingCloud utilities', () => {
	it('computes 2D Euclidean distance and stroke path length', () => {
		expect(dist2D({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
		expect(strokePathLength([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }])).toBe(7)
		expect(strokePathLength([{ x: 1, y: 1 }])).toBe(0)
	})

	it('prepares a normalized point cloud and scores identical shapes closer than different shapes', () => {
		const horizontal = [[{ x: 0, y: 0 }, { x: 100, y: 0 }]]
		const horizontalScaled = [[{ x: 10, y: 20 }, { x: 210, y: 20 }]]
		const vertical = [[{ x: 0, y: 0 }, { x: 0, y: 100 }]]

		const cloudA = prepareCloud(horizontal)
		const cloudB = prepareCloud(horizontalScaled)
		const cloudC = prepareCloud(vertical)

		expect(cloudA.points).toHaveLength(SAMPLE_COUNT)
		const sameDist = computeNormalizedCloudDistance(cloudA, cloudB)
		const diffDist = computeNormalizedCloudDistance(cloudA, cloudC)

		expect(sameDist).toBeLessThan(0.05)
		expect(diffDist).toBeGreaterThan(sameDist)
	})
})
