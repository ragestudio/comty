import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EDevice = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_devices",
		keys: [["user_id"], "device_id"],
	},
	{
		user_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		device_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		signing_public_key: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		ecdh_public_key: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		signed_prekey: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		signed_prekey_signature: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		fingerprint: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		label: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		platform: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		supported_schemes: defineColumn<Array<string>>()({
			type: "frozen<list<Text>>",
		}),
		created_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
		updated_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
		revoked: defineColumn<boolean>()({
			type: ColumnTypes.Boolean,
		}),
		revoked_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_devices", schema)

export default model
