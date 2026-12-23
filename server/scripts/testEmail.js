const { sendEmail } = require("../src/services/emailService");

const to = process.argv[2];
if (!to) {
  console.error("No recipient. Usage: npm run test:email -- you@example.com");
  process.exit(1);
}

sendEmail({
  to,
  subject: "SCNT.eg test email",
  text: "Brevo is sending SCNT.eg email.",
  html: "<p>Brevo is sending SCNT.eg email.</p>",
})
  .then((result) => {
    if (!result.sent) throw new Error(result.reason);
    console.log(`Accepted by Brevo for ${to}.`);
  })
  .catch((error) => {
    console.error("Email test failed:", error.message);
    process.exit(1);
  });
