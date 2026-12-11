import API from "@services/keys/keys.service"
import { getDeviceBundles } from "@services/keys/utils/bundles"
import { parseBoolean, requireString } from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = requireString(req.params.user_id, "user_id", 128)
		// bundles consume one prekey per device by default, pass consume=false to only inspect
		const consume = parseBoolean(req.query.consume, true)

		await enforceRateLimit(
			ctx.redis,
			`keys:bundle:${req.auth.user_id}`,
			120,
			60,
		)

		const [bundle] = await getDeviceBundles([user_id], { consume })

		return bundle
	},
})
