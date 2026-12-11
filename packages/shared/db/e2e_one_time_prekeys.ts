import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EOneTimePrekey = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_one_time_prekeys",
		keys: [["user_id"], "device_id", "prekey_id"],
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
		prekey_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		public_key: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		created_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
		used: defineColumn<boolean>()({
			type: ColumnTypes.Boolean,
		}),
		used_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_one_time_prekeys", schema)

export default model
