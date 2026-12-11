import API from "@services/keys/keys.service"
import ChannelKeysModel from "@db/e2e_channel_keys"
import { resolveChannelScope } from "@services/keys/utils/access"
import { requireString, optionalString } from "@services/keys/utils/validation"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	fn: async (req) => {
		const user_id = req.auth.user_id
		const channel_id = requireString(req.params.channel_id, "channel_id", 128)

		await resolveChannelScope(channel_id, user_id, {
			group_id: optionalString(req.query.group_id, "group_id", 128),
			peer_user_id: optionalString(req.query.peer_user_id, "peer_user_id", 128),
		})

		const [latest] = await ChannelKeysModel.find(
			{
				channel_id,
			},
			{
				orderBy: {
					epoch: "desc",
				},
				limit: 1,
				raw: true,
			},
		)

		return latest ?? null
	},
})
