import API from "@services/keys/keys.service"
import ChannelKeysModel from "@db/e2e_channel_keys"
import DevicesModel from "@db/e2e_devices"
import GroupMembershipsRefModel from "@db/group_memberships_ref"
import { resolveChannelScope } from "@services/keys/utils/access"
import { optionalString, requireString } from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const channel_id = requireString(req.params.channel_id, "channel_id", 128)

		await enforceRateLimit(ctx.redis, `keys:context:${user_id}`, 120, 60)

		const scope = await resolveChannelScope(channel_id, user_id, {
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

		let user_ids: string[] = []

		if (scope.kind === "group") {
			const refs = await GroupMembershipsRefModel.find(
				{
					group_id: scope.group_id,
				},
				{ raw: true },
			)

			user_ids = refs.map((ref) => ref.user_id).filter(Boolean)
		} else {
			user_ids = (scope.pair_key ?? "").split("-").filter(Boolean)
		}

		user_ids = Array.from(new Set(user_ids))

		const members = await Promise.all(
			user_ids.map(async (member_user_id) => {
				const devices = await DevicesModel.find(
					{
						user_id: member_user_id,
					},
					{ raw: true },
				)

				return {
					user_id: member_user_id,
					devices: devices
						.filter((device) => device.revoked !== true)
						.map((device) => ({
							device_id: device.device_id,
							ecdh_public_key: device.ecdh_public_key,
							signing_public_key: device.signing_public_key,
						})),
				}
			}),
		)

		return {
			channel_id,
			kind: scope.kind,
			group_id: scope.group_id,
			epoch: latest ?? null,
			members,
		}
	},
})
