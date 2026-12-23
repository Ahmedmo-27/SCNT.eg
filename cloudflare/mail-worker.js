/**
 * Cloudflare Email Worker: forwards each incoming email to the current inbox,
 * then stores a copy in the admin mailbox.
 *
 * Settings: MAIL_WEBHOOK_SECRET (secret, same value as on the server)
 *           FORWARD_TO (a verified Email Routing destination address)
 */
// www is required: the bare domain redirects, which would drop the email.
const INBOUND_URL = "https://www.scnt-eg.me/api/mail/inbound";

export default {
  async email(message, env) {
    // First, because message.raw can only be read once.
    await message.forward(env.FORWARD_TO);

    const response = await fetch(INBOUND_URL, {
      method: "POST",
      headers: {
        "content-type": "message/rfc822",
        "x-mail-secret": env.MAIL_WEBHOOK_SECRET,
        "x-mail-to": message.to,
      },
      body: await new Response(message.raw).arrayBuffer(),
      redirect: "manual",
    });
    // Throwing makes the sender's server retry. The mailbox ignores repeats.
    if (!response.ok) throw new Error(`The mailbox answered ${response.status}`);
  },
};
