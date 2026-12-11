import API from "@services/keys/keys.service"
import DevicesModel from "@db/e2e_devices"
import OneTimePrekeysModel from "@db/e2e_one_time_prekeys"
import {
	requireArray,
	requireObject,
	requireString,
} from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["scylla", "redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const device_id = requireString(req.params.device_id, "device_id", 128)
		const body = req.body ?? {}

		await enforceRateLimit(
			ctx.redis,
			`keys:prekeys:upload:${user_id}`,
			30,
			3600,
		)

		const device = await DevicesModel.findOne(
			{
				user_id,
				device_id,
			},
			{ raw: true },
		)

		if (!device || device.revoked === true) {
			throw new OperationError(404, "Device not found")
		}

		const prekeys = requireArray(body.prekeys, "prekeys", 100)
		const now = new Date()
		const rows = []

		for (const item of prekeys) {
			const entry = requireObject(item, "prekey")
			const prekey_id = requireString(entry.prekey_id, "prekey_id", 128)
			const public_key = requireString(entry.public_key, "public_key", 512)

			rows.push({
				user_id,
				device_id,
				prekey_id,
				public_key,
				created_at: now,
				used: false,
			})
		}

		const batch = ctx.scylla.batch()

		for (const row of rows) {
			OneTimePrekeysModel.batch.insert(batch, row)
		}

		await batch.execute()

		return {
			ok: true,
			count: rows.length,
		}
	},
})
