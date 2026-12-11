import { Model, Schema, ColumnTypes } from "@ragestudio/scylla-odm"
import { defineColumn, type InferDoc } from "@ragestudio/scylla-odm/types"

export type E2EChannelKey = InferDoc<typeof schema>

export const schema = new Schema(
	{
		table_name: "e2e_channel_keys",
		keys: [["channel_id"], "epoch"],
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
		scheme: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		creator_user_id: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		creator_device_id: defineColumn<string>()({
			type: ColumnTypes.Text,
		}),
		// set when membership changes and a new epoch is required
		stale: defineColumn<boolean>()({
			type: ColumnTypes.Boolean,
		}),
		created_at: defineColumn<Date>()({
			type: ColumnTypes.Timestamp,
		}),
	},
)

export const model = new Model("e2e_channel_keys", schema)

export default model
