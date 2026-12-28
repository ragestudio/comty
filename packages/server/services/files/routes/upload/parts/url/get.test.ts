import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	start: vi.fn(),
}))

class MockOperationError extends Error {
	code: number

	constructor(code: number, message: string) {
		super(message)
		this.code = code
	}
}

let routeFn: (req: any, res: any, ctx: any) => Promise<any>

beforeAll(async () => {
	const globals = globalThis as any
	globals.OperationError = MockOperationError
	globals.defineRoute = () => (definition: any) => definition

	const routeModule = await import("./get")
	routeFn = (routeModule.default as any).fn
})

beforeEach(() => {
	vi.clearAllMocks()
	mocks.start.mockResolvedValue({
		upload_id: "upload-id",
		object_path: "user123/hash",
		part_urls: [],
	})
})

function createRequest(headers: Record<string, any> = {}) {
	return {
		headers: {
			"uploader-file-hash": "abc123def",
			"uploader-file-name": "file.bin",
			"uploader-file-chunks": "2",
			"uploader-file-mime": "application/octet-stream",
			"uploader-file-size": "1024",
			...headers,
		},
		auth: {
			session: {
				user_id: "user123",
			},
		},
	}
}

function createContext() {
	return {
		multipartUpload: {
			start: mocks.start,
		},
	}
}

async function expectOperationError(promise: Promise<any>, code: number) {
	await expect(promise).rejects.toMatchObject({ code })
}

describe("GET /upload/parts/url", () => {
	it("starts a multipart upload with parsed headers", async () => {
		const req = createRequest()
		const ctx = createContext()

		const result = await routeFn(req, {}, ctx)

		expect(mocks.start).toHaveBeenCalledWith({
			user_id: "user123",
			file_hash: "abc123def",
			file_name: "file.bin",
			file_size: 1024,
			mime_type: "application/octet-stream",
			total_chunks: 2,
		})
		expect(result.object_path).toBe("user123/hash")
	})

	it.each(["../victim", "a/b", "a\\b", "a;id", "a\u0000b", "x".repeat(129)])(
		"rejects unsafe uploader-file-hash %j",
		async (hash) => {
			const req = createRequest({ "uploader-file-hash": hash })

			await expectOperationError(
				routeFn(req, {}, createContext()),
				400,
			)

			expect(mocks.start).not.toHaveBeenCalled()
		},
	)

	it.each([
		["uploader-file-name", ""],
		["uploader-file-name", undefined],
		["uploader-file-chunks", "0"],
		["uploader-file-chunks", "10001"],
		["uploader-file-chunks", "-1"],
		["uploader-file-chunks", "abc"],
		["uploader-file-size", "0"],
		["uploader-file-size", "-5"],
		["uploader-file-size", "1.5"],
		["uploader-file-size", "abc"],
	])("rejects invalid %s header %j", async (header, value) => {
		const req = createRequest({ [header]: value })

		await expectOperationError(routeFn(req, {}, createContext()), 400)

		expect(mocks.start).not.toHaveBeenCalled()
	})
})
