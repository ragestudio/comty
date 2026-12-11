import ChatActionsBase from "../base"

import send from "./send"
import sendReadAck from "./sendReadAck"
import getById from "./getById"

class MessagingActions extends ChatActionsBase {
	send: OmitThisParameter<typeof send> = send.bind(this)
	sendReadAck: OmitThisParameter<typeof sendReadAck> = sendReadAck.bind(this)
	getById: OmitThisParameter<typeof getById> = getById.bind(this)
}

export default MessagingActions
