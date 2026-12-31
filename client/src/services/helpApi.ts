import { apiPostCartData } from './api'

export type HelpTopic = 'delivery' | 'change' | 'damaged' | 'return' | 'points' | 'scent' | 'other'

/** Puts the message in the shop's mailbox. Works for members and guests. */
export function sendHelpRequest(request: {
  topic: HelpTopic
  name: string
  email: string
  order: string
  message: string
}): Promise<unknown> {
  return apiPostCartData('/mail/requests', request)
}
