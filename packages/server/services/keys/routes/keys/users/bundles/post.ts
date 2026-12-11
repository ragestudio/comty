import API from "@services/keys/keys.service"
import { getDeviceBundles } from "@services/keys/utils/bundles"
import { parseBoolean, requireArray } from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const body = req.body ?? {}
		const user_ids = requireArray(body.user_ids, "user_ids", 100)
		const consume = parseBoolean(body.consume, true)

		await enforceRateLimit(
			ctx.redis,
			`keys:bundles:${req.auth.user_id}`,
			60,
			60,
		)

		if (user_ids.some((user_id) => typeof user_id !== "string")) {
			throw new OperationError(400, "user_ids must contain strings")
		}

		return await getDeviceBundles(user_ids as string[], { consume })
	},
})
