import API from "@services/keys/keys.service"
import DevicesModel from "@db/e2e_devices"
import GroupMembershipsModel from "@db/group_memberships"
import { markGroupChannelEpochsStale } from "@shared-utils/e2eChannelKeys"
import { requireString } from "@services/keys/utils/validation"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	fn: async (req) => {
		const user_id = req.auth.user_id
		const device_id = requireString(req.params.device_id, "device_id", 128)

		const device = await DevicesModel.findOne(
			{
				user_id,
				device_id,
			},
			{ raw: true },
		)

		if (!device) {
			throw new OperationError(404, "Device not found")
		}

		const revoked_at = new Date()

		await DevicesModel.update({
			user_id,
			device_id,
			revoked: true,
			revoked_at,
			updated_at: revoked_at,
		})

		// a revoked device must not keep reading the current epoch
		try {
			const memberships = await GroupMembershipsModel.find(
				{
					user_id,
				},
				{ raw: true },
			)

			for (const membership of memberships) {
				await markGroupChannelEpochsStale(membership.group_id)
			}
		} catch (error) {
			console.error("Failed to update e2e epochs after device revoke", error)
		}

		return {
			ok: true,
			device_id,
			revoked_at,
		}
	},
})
