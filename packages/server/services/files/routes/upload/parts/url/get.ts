import type { API } from "@services/files/files.service"

import { isSafePathSegment } from "@shared-utils/safePath"

const MAX_UPLOAD_CHUNKS = 10000

export default defineRoute<API>()({
	useContexts: ["multipartUpload"] as const,
	useMiddlewares: ["withAuthentication"],
	fn: async (req, res, ctx) => {
		const userId = req.auth.session.user_id
		const fileHashStr = req.headers["uploader-file-hash"]
		const fileNameStr = req.headers["uploader-file-name"]
		const fileChunksStr = req.headers["uploader-file-chunks"]
		const fileMimeStr = req.headers["uploader-file-mime"]
		const fileSizeStr = req.headers["uploader-file-size"]

		if (!isSafePathSegment(fileHashStr)) {
			throw new OperationError(400, "Invalid uploader-file-hash")
		}

		if (typeof fileNameStr !== "string" || fileNameStr.length === 0) {
			throw new OperationError(400, "Invalid uploader-file-name")
		}

		if (
			typeof fileChunksStr !== "string" ||
			!/^\d+$/.test(fileChunksStr)
		) {
			throw new OperationError(400, "Invalid uploader-file-chunks")
		}

		if (
			typeof fileSizeStr !== "string" ||
			!/^\d+$/.test(fileSizeStr)
		) {
			throw new OperationError(400, "Invalid uploader-file-size")
		}

		const totalChunks = Number(fileChunksStr)
		const fileSize = Number(fileSizeStr)

		if (
			!Number.isSafeInteger(totalChunks) ||
			totalChunks <= 0 ||
			totalChunks > MAX_UPLOAD_CHUNKS
		) {
			throw new OperationError(400, "Invalid uploader-file-chunks")
		}

		if (!Number.isSafeInteger(fileSize) || fileSize <= 0) {
			throw new OperationError(400, "Invalid uploader-file-size")
		}

		return await ctx.multipartUpload.start({
			user_id: userId,
			file_hash: fileHashStr,
			file_name: fileNameStr,
			file_size: fileSize,
			mime_type:
				typeof fileMimeStr === "string" ? fileMimeStr : undefined,
			total_chunks: totalChunks,
		})
	},
})
