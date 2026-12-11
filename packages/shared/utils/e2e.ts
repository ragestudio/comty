export const DEVICE_REGISTRATION_CONTEXT = "comty-e2e-device-v1"

export interface DeviceRegistrationPayloadInput {
	user_id: string
	device_id: string
	signing_public_key: string
	ecdh_public_key: string
	signed_prekey?: string
	supported_schemes?: string[]
}

// canonical string signed by the device signing key on registration
export function buildDeviceRegistrationPayload(
	input: DeviceRegistrationPayloadInput,
): string {
	const schemes = [...(input.supported_schemes ?? [])].sort().join(",")

	return [
		DEVICE_REGISTRATION_CONTEXT,
		input.user_id,
		input.device_id,
		input.signing_public_key,
		input.ecdh_public_key,
		input.signed_prekey ?? "",
		schemes,
	].join("|")
}
