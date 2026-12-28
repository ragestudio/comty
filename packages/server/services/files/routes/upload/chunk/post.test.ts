import path from "node:path"
import { beforeEach, beforeAll, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	mkdir: vi.fn(),
	rm: vi.fn(),
	bufferToStream: vi.fn((buffer) => ({ buffer })),
	handleChunkFile: vi.fn(),
	fileHandle: vi.fn(),
}))

vi.mock("node:fs", () => ({
	default: {
		promises: {
			mkdir: mocks.mkdir,
			rm: mocks.rm,
		},
	},
}))

vi.mock("xxhash-addon", () => ({
	default: {
		XXHash64: class {},
	},
}))

vi.mock("@shared-utils/bufferToStream", () => ({
	default: mocks.bufferToStream,
}))

vi.mock("@classes/ChunkFile", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@classes/ChunkFile")>()

	return {
		...actual,
		handleChunkFile: mocks.handleChunkFile,
	}
})

vi.mock("@shared-classes/Upload", () => ({
	default: {
		fileHandle: mocks.fileHandle,
	},
}))

class MockOperationError extends Error {
	code: number

	constructor(code: number, message: string) {
		super(message)
		this.code = code
	}
}

let routeFn: (req: any, res: any, ctx: any) => Promise<any>

const cachePath = "/tmp/comty-files-cache"
const userId = "user123"
const fileId = "upload-abc"
const expectedWorkPath = path.join(cachePath, `${userId}-${fileId}`)

beforeAll(async () => {
	const globals = globalThis as any
	globals.OperationError = MockOperationError
	globals.defineRoute = () => (definition: any) => definition

	const routeModule = await import("./post")
	routeFn = (routeModule.default as any).fn
})

beforeEach(() => {
	vi.clearAllMocks()
	mocks.mkdir.mockResolvedValue(undefined)
	mocks.rm.mockResolvedValue(undefined)
	mocks.handleChunkFile.mockResolvedValue(null)
	mocks.fileHandle.mockResolvedValue({ url: "https://cdn/file" })
})

function createRequest(headers: Record<string, any> = {}) {
	return {
		headers: {
			"uploader-chunk-number": "0",
			"uploader-chunks-total": "2",
			"uploader-original-name": "file.bin",
			"uploader-file-id": fileId,
			...headers,
		},
		auth: {
			session: {
				user_id: userId,
			},
		},
		buffer: vi.fn(async () => Buffer.from("chunk-data")),
	}
}

function createContext(
	tasker = { createJob: vi.fn(async () => ({ id: "job-1" })) },
) {
	return {
		cache: {
			path: cachePath,
		},
		limits: {
			maxFileSizeInMB: "10",
			maxChunkSizeInMB: "2",
		},
		capabilities: {},
		tasker,
		s3: {},
	}
}

async function expectOperationError(promise: Promise<any>, code: number) {
	await expect(promise).rejects.toMatchObject({ code })
}

describe("POST /upload/chunk", () => {
	it("rejects path traversal in uploader-file-id before touching the filesystem", async () => {
		const req = createRequest({
			"uploader-file-id": "/../../../victim-dir",
		})

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.handleChunkFile).not.toHaveBeenCalled()
		expect(mocks.rm).not.toHaveBeenCalled()
	})

	it.each([
		"..",
		"a/b",
		"a\\b",
		"a\u0000b",
		"x".repeat(129),
	])("rejects unsafe uploader-file-id value %j", async (fileIdValue) => {
		const req = createRequest({
			"uploader-file-id": fileIdValue,
		})

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.handleChunkFile).not.toHaveBeenCalled()
	})

	it.each([
		["uploader-chunk-number", "abc"],
		["uploader-chunks-total", "-1"],
		["uploader-original-name", ""],
		["uploader-file-id", ""],
	])("rejects invalid %s header", async (header, value) => {
		const req = createRequest({ [header]: value })

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.mkdir).not.toHaveBeenCalled()
	})

	it("rejects traversal through user_id as defense in depth", async () => {
		const req = createRequest()
		req.auth.session.user_id = "/../../../victim"

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.mkdir).not.toHaveBeenCalled()
		expect(mocks.handleChunkFile).not.toHaveBeenCalled()
	})

	it("creates work directories inside the cache path and returns next for non-last chunk", async () => {
		const req = createRequest()
		const ctx = createContext()

		const result = await routeFn(req, {}, ctx)

		expect(result).toEqual({
			next: true,
			chunkNumber: "0",
			config: {
				maxFileSize: 10 * 1024 * 1024,
				maxChunkSize: 2 * 1024 * 1024,
				useCompression: true,
				useProvider: "standard",
			},
		})

		expect(mocks.mkdir).toHaveBeenNthCalledWith(1, expectedWorkPath, {
			recursive: true,
		})
		expect(mocks.mkdir).toHaveBeenNthCalledWith(
			2,
			path.join(expectedWorkPath, "chunks"),
			{ recursive: true },
		)
		expect(mocks.mkdir).toHaveBeenNthCalledWith(
			3,
			path.join(expectedWorkPath, "assembled"),
			{ recursive: true },
		)

		expect(mocks.handleChunkFile).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				chunksPath: path.join(expectedWorkPath, "chunks"),
				outputDir: path.join(expectedWorkPath, "assembled"),
				headers: req.headers,
				maxFileSize: 10 * 1024 * 1024,
				maxChunkSize: 2 * 1024 * 1024,
			}),
		)
		expect(mocks.rm).not.toHaveBeenCalled()
	})

	it("creates a background job for the last chunk", async () => {
		const req = createRequest({
			"uploader-chunks-total": "1",
		})
		const ctx = createContext()

		mocks.handleChunkFile.mockResolvedValue(async () => ({
			filePath: path.join(expectedWorkPath, "assembled", "file"),
			fileHash: "file-hash",
		}))

		const result = await routeFn(req, {}, ctx)

		expect(ctx.tasker.createJob).toHaveBeenCalledWith(
			"file-process",
			expect.objectContaining({
				user_id: userId,
				uploadId: fileId,
				workPath: expectedWorkPath,
				fileHash: "file-hash",
				originalFilename: "file.bin",
			}),
		)
		expect(result).toEqual({
			uploadId: fileId,
			jobId: "job-1",
			useWebsocketEvents: true,
		})
		expect(mocks.rm).not.toHaveBeenCalled()
	})

	it("handles the last chunk without background job when prefer-no-job is set", async () => {
		const req = createRequest({
			"uploader-chunks-total": "1",
			"prefer-no-job": "true",
		})
		const ctx = createContext()

		mocks.handleChunkFile.mockResolvedValue(async () => ({
			filePath: path.join(expectedWorkPath, "assembled", "file"),
			fileHash: "file-hash",
		}))

		const result = await routeFn(req, {}, ctx)

		expect(ctx.tasker.createJob).not.toHaveBeenCalled()
		expect(mocks.fileHandle).toHaveBeenCalledWith(
			expect.objectContaining({
				workPath: expectedWorkPath,
				uploadId: fileId,
			}),
			ctx.s3,
		)
		expect(result).toEqual({ url: "https://cdn/file" })
	})

	it("removes only the safe work path when assembly fails", async () => {
		const req = createRequest({
			"uploader-chunks-total": "1",
		})

		mocks.handleChunkFile.mockResolvedValue(async () => {
			throw new MockOperationError(400, "Invalid file hash check")
		})

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.rm).toHaveBeenCalledTimes(1)
		expect(mocks.rm).toHaveBeenCalledWith(expectedWorkPath, {
			recursive: true,
		})
		expect(
			path.relative(cachePath, mocks.rm.mock.calls[0][0]).startsWith(
				"..",
			),
		).toBe(false)
	})
})
