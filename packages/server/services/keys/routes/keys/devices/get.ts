import API from "@services/keys/keys.service"
import DevicesModel from "@db/e2e_devices"
import { toPublicDevice } from "@services/keys/utils/devices"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	fn: async (req) => {
		const user_id = req.auth.user_id

		const devices = await DevicesModel.find(
			{
				user_id,
			},
			{ raw: true },
		)

		return devices.map(toPublicDevice)
	},
})
