import API from "@services/keys/keys.service"
import ChannelKeysModel from "@db/e2e_channel_keys"
import DevicesModel from "@db/e2e_devices"
import { resolveChannelScope } from "@services/keys/utils/access"
import {
	optionalString,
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
		const body = req.body ?? {}

		await enforceRateLimit(
			ctx.redis,
			`keys:epochs:create:${user_id}`,
			30,
			3600,
		)

		const epoch = requireInteger(body.epoch, "epoch")
		const scheme = requireString(body.scheme, "scheme", 80)
		const creator_device_id = requireString(
			body.creator_device_id,
			"creator_device_id",
			128,
		)

		if (epoch < 1) {
			throw new OperationError(400, "epoch must be greater than zero")
		}

		await resolveChannelScope(channel_id, user_id, {
			group_id: optionalString(body.group_id, "group_id", 128),
			peer_user_id: optionalString(body.peer_user_id, "peer_user_id", 128),
		})

		const device = await DevicesModel.findOne(
			{
				user_id,
				device_id: creator_device_id,
			},
			{ raw: true },
		)

		if (!device || device.revoked === true) {
			throw new OperationError(403, "Creator device is not registered")
		}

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

		if (latest && epoch <= latest.epoch) {
			throw new OperationError(409, "Epoch must be greater than the current one")
		}

		const record = {
			channel_id,
			epoch,
			scheme,
			creator_user_id: user_id,
			creator_device_id,
			stale: false,
			created_at: new Date(),
		}

		await ChannelKeysModel.insert(record)

		return record
	},
})
