import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const modelMocks = vi.hoisted(() => ({
	findOne: vi.fn(),
	create: vi.fn(),
	update: vi.fn(),
	save: vi.fn(),
}))

vi.mock("@db/multipart_uploads", () => ({
	default: modelMocks,
}))

import startHandler from "./start"
import completeHandler from "./complete"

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
})

beforeEach(() => {
	vi.clearAllMocks()
	modelMocks.findOne.mockResolvedValue(null)
	modelMocks.update.mockResolvedValue(undefined)
	modelMocks.save.mockResolvedValue(undefined)
	modelMocks.create.mockReturnValue({ save: modelMocks.save })
})

function createStorageClient() {
	return {
		defaultBucket: "bucket",
		initiateNewMultipartUpload: vi.fn(async () => "new-upload-id"),
		presignedUrl: vi.fn(
			async (_method, _bucket, objectPath, _expiration, options) =>
				`https://upload.example.com/${objectPath}?part=${options.partNumber}`,
		),
		completeMultipartUpload: vi.fn(async () => {}),
		removeObject: vi.fn(async () => {}),
	}
}

function createContext() {
	return {
		maxFilesizeInBytes: 1024 * 1024,
		storageClient: createStorageClient(),
		composeObjectData: vi.fn(async (objectPath, stat) => ({
			object_path: objectPath,
			url: `https://cdn.example.com/${objectPath}`,
			metadata: stat.metaData,
			stat,
		})),
		entryToStat: vi.fn((entry) => ({
			size: Number(entry.file_size),
			etag: entry.etag,
			metaData: {},
		})),
		getObjectStatFromS3: vi.fn(async () => ({
			size: 10,
			etag: "etag",
			metaData: { "content-type": "application/octet-stream" },
		})),
	}
}

function createEntry(overrides: Record<string, any> = {}) {
	return {
		user_id: "user123",
		file_hash: "abc123",
		upload_id: "upload-id",
		object_path: "user123/abc123",
		status: "UPLOADING",
		uploaded_parts: "[]",
		file_size: 10,
		etag: "etag",
		metadata: "{}",
		...overrides,
	}
}

function startParams(overrides: Record<string, any> = {}) {
	return {
		user_id: "user123",
		file_name: "file.bin",
		file_size: 100,
		file_hash: "abc123",
		total_chunks: 2,
		mime_type: "application/octet-stream",
		...overrides,
	}
}

function completeParams(overrides: Record<string, any> = {}) {
	return {
		user_id: "user123",
		file_hash: "abc123",
		upload_id: "upload-id",
		object_path: "user123/abc123",
		parts: [{ PartNumber: 1, ETag: "etag-1" }],
		...overrides,
	}
}

async function expectOperationError(promise: Promise<any>, code: number) {
	await expect(promise).rejects.toMatchObject({ code })
}

describe("Multipart.start", () => {
	it("creates a safe object path and presigned urls", async () => {
		const ctx = createContext()

		const result = await startHandler.call(ctx as any, startParams() as any)

		expect(result.object_path).toBe("user123/abc123")
		expect(ctx.storageClient.initiateNewMultipartUpload).toHaveBeenCalledWith(
			"bucket",
			"user123/abc123",
			{
				"content-type": "application/octet-stream",
			},
		)
		expect(ctx.storageClient.presignedUrl).toHaveBeenCalledTimes(2)
		expect(modelMocks.create).toHaveBeenCalledWith(
			expect.objectContaining({
				user_id: "user123",
				file_hash: "abc123",
				object_path: "user123/abc123",
				upload_id: "new-upload-id",
			}),
		)
		expect(modelMocks.save).toHaveBeenCalledTimes(1)
	})

	it.each(["../victim", "a/b", "a\\b", "a;id", "a\u0000b", "x".repeat(129)])(
		"rejects unsafe file_hash %j",
		async (fileHash) => {
			const ctx = createContext()

			await expectOperationError(
				startHandler.call(
					ctx as any,
					startParams({ file_hash: fileHash }) as any,
				),
				400,
			)

			expect(modelMocks.findOne).not.toHaveBeenCalled()
			expect(
				ctx.storageClient.initiateNewMultipartUpload,
			).not.toHaveBeenCalled()
		},
	)

	it.each([
		["file_size", 0],
		["file_size", -1],
		["file_size", 1.5],
		["total_chunks", 0],
		["total_chunks", -1],
		["total_chunks", 1.5],
		["total_chunks", 10001],
	])("rejects invalid %s %j", async (key, value) => {
		const ctx = createContext()

		await expectOperationError(
			startHandler.call(ctx as any, startParams({ [key]: value }) as any),
			400,
		)

		expect(ctx.storageClient.presignedUrl).not.toHaveBeenCalled()
	})

	it("returns completed status using the stored object path", async () => {
		const ctx = createContext()
		modelMocks.findOne.mockResolvedValue(
			createEntry({ status: "COMPLETED", metadata: "{}" }),
		)

		const result = await startHandler.call(ctx as any, startParams() as any)

		expect(result.status).toBe("completed")
		expect(result.object_path).toBe("user123/abc123")
		expect(ctx.storageClient.presignedUrl).not.toHaveBeenCalled()
	})
})

describe("Multipart.complete", () => {
	it("rejects unsafe file_hash before querying", async () => {
		const ctx = createContext()

		await expectOperationError(
			completeHandler.call(
				ctx as any,
				completeParams({ file_hash: "../victim" }) as any,
			),
			400,
		)

		expect(modelMocks.findOne).not.toHaveBeenCalled()
	})

	it("rejects invalid parts", async () => {
		const ctx = createContext()

		await expectOperationError(
			completeHandler.call(
				ctx as any,
				completeParams({
					parts: [{ PartNumber: 0, ETag: "" }],
				}) as any,
			),
			400,
		)

		expect(modelMocks.findOne).not.toHaveBeenCalled()
	})

	it("rejects unknown uploads", async () => {
		const ctx = createContext()

		await expectOperationError(
			completeHandler.call(ctx as any, completeParams() as any),
			404,
		)

		expect(ctx.storageClient.completeMultipartUpload).not.toHaveBeenCalled()
	})

	it.each([
		["upload_id", "/../../../victim"],
		["object_path", "../victim/object;id"],
	])("rejects mismatched %s against the stored upload", async (key, value) => {
		const ctx = createContext()
		modelMocks.findOne.mockResolvedValue(createEntry())

		await expectOperationError(
			completeHandler.call(ctx as any, completeParams({ [key]: value }) as any),
			400,
		)

		expect(ctx.storageClient.completeMultipartUpload).not.toHaveBeenCalled()
		expect(ctx.composeObjectData).not.toHaveBeenCalled()
	})

	it("returns completed status using stored object path", async () => {
		const ctx = createContext()
		modelMocks.findOne.mockResolvedValue(createEntry({ status: "COMPLETED" }))

		const result = await completeHandler.call(
			ctx as any,
			completeParams() as any,
		)

		expect(result.status).toBe("completed")
		expect(result.object_path).toBe("user123/abc123")
		expect(ctx.storageClient.completeMultipartUpload).not.toHaveBeenCalled()
	})

	it("completes an uploading entry using stored upload_id and object_path", async () => {
		const ctx = createContext()
		modelMocks.findOne
			.mockResolvedValueOnce(createEntry())
			.mockResolvedValueOnce(createEntry({ status: "COMPLETED" }))

		const result = await completeHandler.call(
			ctx as any,
			completeParams() as any,
		)

		expect(ctx.storageClient.completeMultipartUpload).toHaveBeenCalledWith(
			"bucket",
			"user123/abc123",
			"upload-id",
			[{ part: 1, etag: "etag-1" }],
		)
		expect(modelMocks.update).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "COMPLETED",
				user_id: "user123",
				file_hash: "abc123",
			}),
			{ raw: true },
		)
		expect(result.status).toBe("completed")
		expect(result.object_path).toBe("user123/abc123")
	})
})
