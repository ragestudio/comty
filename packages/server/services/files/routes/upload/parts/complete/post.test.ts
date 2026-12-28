import { createHash } from "node:crypto"
import path from "node:path"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	complete: vi.fn(),
	createJob: vi.fn(),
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

beforeAll(async () => {
	const globals = globalThis as any
	globals.OperationError = MockOperationError
	globals.defineRoute = () => (definition: any) => definition

	const routeModule = await import("./post")
	routeFn = (routeModule.default as any).fn
})

beforeEach(() => {
	vi.clearAllMocks()
	mocks.complete.mockResolvedValue({
		status: "completed",
		object_path: `${userId}/safe-hash`,
		url: `https://cdn.example.com/bucket/${userId}/safe-hash`,
		metadata: {},
		stat: {},
	})
	mocks.createJob.mockResolvedValue({ id: "job-1" })
})

function createRequest(overrides: Record<string, any> = {}, headers: Record<string, any> = {}) {
	return {
		headers,
		body: {
			task_id: "task-1",
			file_hash: "safe-hash",
			upload_id: "upload-id",
			object_path: `${userId}/safe-hash`,
			parts: [{ PartNumber: 1, ETag: "etag-1" }],
			...overrides,
		},
		auth: {
			session: {
				user_id: userId,
			},
		},
	}
}

function createContext() {
	return {
		cache: {
			path: cachePath,
		},
		capabilities: {},
		tasker: {
			createJob: mocks.createJob,
		},
		multipartUpload: {
			complete: mocks.complete,
		},
	}
}

async function expectOperationError(promise: Promise<any>, code: number) {
	await expect(promise).rejects.toMatchObject({ code })
}

describe("POST /upload/parts/complete", () => {
	it("requires task_id", async () => {
		const req = createRequest({ task_id: undefined })

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.complete).not.toHaveBeenCalled()
	})

	it("returns the completion result when transformations are not requested", async () => {
		const req = createRequest()
		const ctx = createContext()

		const result = await routeFn(req, {}, ctx)

		expect(mocks.complete).toHaveBeenCalledWith({
			user_id: userId,
			file_hash: "safe-hash",
			upload_id: "upload-id",
			object_path: `${userId}/safe-hash`,
			parts: [{ PartNumber: 1, ETag: "etag-1" }],
		})
		expect(mocks.createJob).not.toHaveBeenCalled()
		expect(result.object_path).toBe(`${userId}/safe-hash`)
	})

	it("creates a safe work path even with a malicious upload_id", async () => {
		const maliciousUploadId = "/../../../victim-dir"
		const req = createRequest(
			{ upload_id: maliciousUploadId },
			{ transformations: "mq-hls" },
		)
		const ctx = createContext()

		await routeFn(req, {}, ctx)

		expect(mocks.createJob).toHaveBeenCalledTimes(1)

		const jobPayload = mocks.createJob.mock.calls[0][1]
		const expectedWorkId = createHash("sha256")
			.update(`${userId}:${maliciousUploadId}`)
			.digest("hex")
		const expectedWorkPath = path.join(cachePath, expectedWorkId)

		expect(jobPayload.workPath).toBe(expectedWorkPath)
		expect(path.dirname(jobPayload.workPath)).toBe(cachePath)
		expect(
			path.relative(cachePath, jobPayload.workPath).startsWith(".."),
		).toBe(false)
	})

	it("uses the completed result object_path instead of the request body", async () => {
		const req = createRequest(
			{ object_path: "../victim/object;id" },
			{ transformations: "mq-hls" },
		)
		const ctx = createContext()

		await routeFn(req, {}, ctx)

		const jobPayload = mocks.createJob.mock.calls[0][1]
		expect(jobPayload.objectPath).toBe(`${userId}/safe-hash`)
		expect(jobPayload.filePath).toBe(
			`https://cdn.example.com/bucket/${userId}/safe-hash`,
		)
	})
})
