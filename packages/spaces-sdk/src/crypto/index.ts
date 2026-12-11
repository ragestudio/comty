export {
	CRYPTO_SCHEME_X25519_XCHACHA20,
	CRYPTO_ENVELOPE_VERSION,
	AEAD_KEY_BYTES,
	AEAD_NONCE_BYTES,
	X25519_KEY_BYTES,
	DEVICE_ID_BYTES,
	DEFAULT_KDF_LENGTH,
	DEFAULT_KDF_INFO,
	KEY_STORE_NAMESPACE,
	DEVICE_IDENTITY_KEY,
	CHANNEL_KEY_PREFIX,
} from "./constants"

export {
	utf8ToBytes,
	bytesToUtf8,
	bytesToBase64,
	base64ToBytes,
	bytesToHex,
	hexToBytes,
	concatBytes,
	bytesEqual,
	assertBytes,
	assertLength,
	isPlainObject,
} from "./encoding"

export { randomBytes, randomId } from "./random"

export {
	encryptAEAD,
	decryptAEAD,
	decryptAEADToText,
	encryptTextAEAD,
	type EncryptedPayload,
} from "./aead"

export { deriveKey, deriveSharedKey, type DeriveKeyOptions } from "./kdf"

export {
	generateDeviceId,
	createDeviceIdentity,
	getDeviceFingerprint,
	computeDeviceFingerprint,
	getDeviceBundle,
	signPayload,
	verifyPayloadSignature,
	signDeviceRegistration,
	type DeviceRegistrationOptions,
	deriveDeviceSharedKey,
	computeSafetyNumber,
	serializeDeviceIdentity,
	parseDeviceIdentity,
	isDeviceIdentity,
	type DeviceIdentity,
} from "./identity"

export {
	encodeEnvelopeHeader,
	decodeEnvelopeHeader,
	createEnvelope,
	isEncryptionEnvelope,
	assertEncryptionEnvelope,
	serializeEnvelope,
	parseEnvelope,
	type CreateEnvelopeInput,
} from "./envelope"

export {
	configureE2E,
	isE2EGloballyEnabled,
	isEncryptionEnabledForScope,
	resetE2EConfig,
	type E2EConfig,
	type EncryptionScope,
} from "./flags"

export {
	registerCryptoProvider,
	unregisterCryptoProvider,
	getCryptoProvider,
	hasCryptoProvider,
	listCryptoProviders,
	type CryptoProvider,
	type EncryptMessageInput,
	type DecryptMessageContext,
	type DecryptedMessage,
} from "./registry"

export * from "./storage"

export {
	DM_SCHEME,
	DM_ENVELOPE_VERSION,
	DM_WRAP_INFO,
	encryptDm,
	decryptDm,
	type DmAttachmentMeta,
	type DmPlaintextPayload,
	type DmDeviceTarget,
	type DmEncryptInput,
	type DmEncryptedMessage,
	type DmDecryptInput,
	type DmDecryptResult,
	type DmHeader,
} from "./dm"

export {
	GROUP_SCHEME,
	GROUP_ENVELOPE_VERSION,
	GROUP_WRAP_INFO,
	createChannelKey,
	channelKeyEnvelopeAad,
	sealChannelKeyForDevice,
	unsealChannelKeyForDevice,
	encryptGroup,
	decryptGroup,
	type GroupDeviceTarget,
	type GroupEncryptedMessage,
	type GroupHeader,
	type GroupEncryptInput,
	type GroupDecryptInput,
} from "./group"

export { sealKeyForDevice, unsealKeyForDevice, type SealedKey } from "./sealed"

export {
	BACKUP_SALT_BYTES,
	BACKUP_AAD_PREFIX,
	deriveBackupKey,
	encryptIdentityBackup,
	decryptIdentityBackup,
	type EncryptedIdentityBackup,
} from "./backup"

export {
	passthroughAttachmentCipher,
	registerAttachmentCipher,
	getAttachmentCipher,
	resetAttachmentCipher,
	type AttachmentCipher,
	type AttachmentCipherInput,
	type AttachmentCipherOutput,
} from "./attachments"
