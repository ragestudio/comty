import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EChannelScope = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_channel_scopes",
		keys: ["channel_id"],
	},
	{
		channel_id: defineColumn<string>()({
			type: ColumnTypes.Text,
			required: true,
		}),
		// group or dm
		kind: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		group_id: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		pair_key: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		created_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_channel_scopes", schema)

export default model
