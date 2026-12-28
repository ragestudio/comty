import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	existsSync: vi.fn(),
	mkdir: vi.fn(),
	rm: vi.fn(),
	transform: vi.fn(),
	putObject: vi.fn(),
	getDefaultService: vi.fn(),
}))

vi.mock("node:fs", () => ({
	default: {
		existsSync: mocks.existsSync,
		promises: {
			mkdir: mocks.mkdir,
			rm: mocks.rm,
		},
	},
}))

vi.mock("@shared-classes/CacheService", () => ({
	default: {
		cachePath: "/tmp/comty-cache",
	},
}))

vi.mock("@shared-classes/Transformation", () => ({
	default: {
		transform: mocks.transform,
	},
}))

vi.mock("@shared-classes/Upload/putObject", () => ({
	default: mocks.putObject,
}))

import worker from "./index"

class MockOperationError extends Error {
	code: number

	constructor(code: number, message: string) {
		super(message)
		this.code = code
	}
}

beforeAll(() => {
	const globals = globalThis as any
	globals.OperationError = MockOperationError
	globals.storages = {
		getDefaultService: mocks.getDefaultService,
	}
})

beforeEach(() => {
	vi.clearAllMocks()
	mocks.existsSync.mockReturnValue(true)
	mocks.mkdir.mockResolvedValue(undefined)
	mocks.rm.mockResolvedValue(undefined)
	mocks.transform.mockResolvedValue(null)
	mocks.putObject.mockResolvedValue({ url: "https://cdn/processed" })
	mocks.getDefaultService.mockReturnValue({})
})

function createJob(overrides: Record<string, any> = {}) {
	return {
		data: {
			transformations: ["optimize"],
			prevResult: { metadata: {} },
			workPath: "/tmp/comty-cache/safe-work",
			objectPath: "user123/abc123",
			filePath: "https://cdn.example.com/user123/abc123",
			capabilities: {},
			...overrides,
		},
		updateProgress: vi.fn(),
	}
}

async function expectOperationError(promise: Promise<any>, code: number) {
	await expect(promise).rejects.toMatchObject({ code })
}

describe("transformations worker", () => {
	it("rejects a workPath outside the cache before touching disk", async () => {
		const job = createJob({ workPath: "/tmp/victim-dir" })

		await expectOperationError(
			worker.process(job as any),
			400,
		)

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.rm).not.toHaveBeenCalled()
		expect(mocks.transform).not.toHaveBeenCalled()
	})

	it("rejects unsafe objectPath values", async () => {
		const job = createJob({ objectPath: "../victim/object;id" })

		await expect(worker.process(job as any)).rejects.toThrow(
			"Invalid object path",
		)

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.rm).not.toHaveBeenCalled()
		expect(mocks.transform).not.toHaveBeenCalled()
	})

	it("processes and cleans only the validated workPath", async () => {
		const job = createJob({ workPath: "/tmp/comty-cache/safe-work" })

		const result = await worker.process(job as any)

		expect(mocks.transform).toHaveBeenCalledWith(
			expect.objectContaining({
				handler: "optimize",
				workPath: "/tmp/comty-cache/safe-work",
			}),
		)
		expect(mocks.rm).toHaveBeenCalledWith("/tmp/comty-cache/safe-work", {
			recursive: true,
			force: true,
		})
		expect(result).toEqual(job.data.prevResult)
	})
})
