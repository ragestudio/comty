import API from "@services/keys/keys.service"
import DevicesModel from "@db/e2e_devices"
import { buildDeviceRegistrationPayload } from "@comty/shared/utils/e2e"
import { toPublicDevice } from "@services/keys/utils/devices"
import {
	computeDeviceFingerprint,
	verifySignature,
} from "@services/keys/utils/signature"
import {
	optionalString,
	optionalStringArray,
	requireString,
} from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const body = req.body ?? {}

		await enforceRateLimit(
			ctx.redis,
			`keys:devices:register:${user_id}`,
			20,
			3600,
		)

		const device_id = requireString(body.device_id, "device_id", 128)
		const signing_public_key = requireString(
			body.signing_public_key,
			"signing_public_key",
			512,
		)
		const ecdh_public_key = requireString(
			body.ecdh_public_key,
			"ecdh_public_key",
			512,
		)
		const signature = requireString(body.signature, "signature", 512)
		const signed_prekey = optionalString(body.signed_prekey, "signed_prekey", 512)
		const signed_prekey_signature = optionalString(
			body.signed_prekey_signature,
			"signed_prekey_signature",
			512,
		)
		const supported_schemes = optionalStringArray(
			body.supported_schemes,
			"supported_schemes",
			20,
		)
		const label = optionalString(body.label, "label", 120)
		const platform = optionalString(body.platform, "platform", 60)

		const canonical = buildDeviceRegistrationPayload({
			user_id,
			device_id,
			signing_public_key,
			ecdh_public_key,
			signed_prekey,
			supported_schemes,
		})

		if (!verifySignature(canonical, signature, signing_public_key)) {
			throw new OperationError(400, "Invalid device registration signature")
		}

		const existing = await DevicesModel.findOne(
			{
				user_id,
				device_id,
			},
			{ raw: true },
		)

		if (existing?.revoked === true) {
			throw new OperationError(403, "Device is revoked")
		}

		if (
			existing &&
			(existing.signing_public_key !== signing_public_key ||
				existing.ecdh_public_key !== ecdh_public_key)
		) {
			throw new OperationError(409, "Device keys are already registered")
		}

		const now = new Date()
		const device = {
			user_id,
			device_id,
			signing_public_key,
			ecdh_public_key,
			signed_prekey,
			signed_prekey_signature,
			fingerprint: computeDeviceFingerprint(
				signing_public_key,
				ecdh_public_key,
			),
			label,
			platform,
			supported_schemes,
			created_at: existing?.created_at ?? now,
			updated_at: now,
			revoked: false,
		}

		await DevicesModel.insert(device)

		return toPublicDevice(device)
	},
})
