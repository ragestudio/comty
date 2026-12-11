import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EKeyBackup = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_key_backups",
		keys: ["user_id"],
	},
	{
		user_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		version: defineColumn<number>()({
			type: ColumnTypes.Int,
			required: true,
		}),
		kdf: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		salt: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		nonce: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		ciphertext: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		updated_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_key_backups", schema)

export default model
