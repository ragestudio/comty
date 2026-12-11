import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EKeyEnvelope = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_key_envelopes",
		keys: [["channel_id"], "epoch", "user_id", "device_id"],
	},
	{
		channel_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		epoch: defineColumn<number>()({
			type: ColumnTypes.Int,
			required: true,
		}),
		user_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		device_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		scheme: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		// opaque wrapped key, the server never decrypts it
		envelope: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		created_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_key_envelopes", schema)

export default model
