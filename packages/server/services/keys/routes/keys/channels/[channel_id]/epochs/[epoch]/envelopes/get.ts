import API from "@services/keys/keys.service"
import KeyEnvelopesModel from "@db/e2e_key_envelopes"
import { resolveChannelScope } from "@services/keys/utils/access"
import {
	optionalString,
	parseBoolean,
	requireInteger,
	requireString,
} from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const channel_id = requireString(req.params.channel_id, "channel_id", 128)
		const epoch = requireInteger(req.params.epoch, "epoch")
		const all = parseBoolean(req.query.all, false)

		await enforceRateLimit(
			ctx.redis,
			`keys:envelopes:get:${user_id}`,
			240,
			60,
		)

		await resolveChannelScope(channel_id, user_id, {
			group_id: optionalString(req.query.group_id, "group_id", 128),
			peer_user_id: optionalString(req.query.peer_user_id, "peer_user_id", 128),
		})

		const query: Record<string, any> = {
			channel_id,
			epoch,
		}

		if (!all) {
			query.user_id = user_id
		}

		return await KeyEnvelopesModel.find(query, { raw: true })
	},
})
