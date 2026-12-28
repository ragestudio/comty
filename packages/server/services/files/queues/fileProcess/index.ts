import type { Job } from "bullmq"
import type { S3Manager } from "@shared-classes/StorageClient"

import fs from "node:fs"
import CacheService from "@shared-classes/CacheService"
import Upload from "@shared-classes/Upload"
import { assertPathInside } from "@shared-utils/safePath"

export default {
	id: "file-process",
	//maxJobs: 2,
	process: async (job: Job) => {
		console.log("[JOB][file-process] running... >", job.data)
		const s3manager = global.storages as S3Manager
		const workPath = assertPathInside(
			CacheService.cachePath,
			job.data?.workPath,
		)

		try {
			// check if workPath exists, if not create it
			if (!fs.existsSync(workPath)) {
				await fs.promises.mkdir(workPath, { recursive: true })
			}

			return await Upload.fileHandle(
				{
					...job.data,
					workPath,
					onProgress: (progress) => job.updateProgress(progress),
				},
				s3manager,
			)
		} catch (error) {
			console.error(error)

			throw new Error(
				`Failed to process file > ${error.message ?? error}`,
			)
		} finally {
			// cleanup workPath
			await fs.promises
				.rm(workPath, { recursive: true, force: true })
				.catch(() => null)
		}
	},
}
