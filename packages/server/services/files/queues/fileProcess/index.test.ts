import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	existsSync: vi.fn(),
	mkdir: vi.fn(),
	rm: vi.fn(),
	fileHandle: vi.fn(),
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

vi.mock("@shared-classes/Upload", () => ({
	default: {
		fileHandle: mocks.fileHandle,
	},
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
	globals.storages = {}
})

beforeEach(() => {
	vi.clearAllMocks()
	mocks.existsSync.mockReturnValue(true)
	mocks.mkdir.mockResolvedValue(undefined)
	mocks.rm.mockResolvedValue(undefined)
	mocks.fileHandle.mockResolvedValue({ url: "https://cdn/file" })
})

function createJob(overrides: Record<string, any> = {}) {
	return {
		data: {
			user_id: "user123",
			filePath: "/tmp/comty-cache/safe-work/assembled/file",
			workPath: "/tmp/comty-cache/safe-work",
			...overrides,
		},
		updateProgress: vi.fn(),
	}
}

describe("fileProcess worker", () => {
	it("rejects a workPath outside the cache before touching disk", async () => {
		const job = createJob({ workPath: "/tmp/victim-dir" })

		await expect(worker.process(job as any)).rejects.toMatchObject({
			code: 400,
		})

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.rm).not.toHaveBeenCalled()
		expect(mocks.fileHandle).not.toHaveBeenCalled()
	})

	it("processes and cleans only the validated workPath", async () => {
		const job = createJob()

		await worker.process(job as any)

		expect(mocks.fileHandle).toHaveBeenCalledWith(
			expect.objectContaining({
				workPath: "/tmp/comty-cache/safe-work",
			}),
			expect.anything(),
		)
		expect(mocks.rm).toHaveBeenCalledWith("/tmp/comty-cache/safe-work", {
			recursive: true,
			force: true,
		})
	})
})
