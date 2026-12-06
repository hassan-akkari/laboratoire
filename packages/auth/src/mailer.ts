import { Resend } from "resend";

export type Mailer = { sendSignInCode(to: string, code: string): Promise<void> };

export function createResendMailer({
  apiKey,
  from,
  appName,
}: {
  apiKey: string;
  from: string;
  appName: string;
}): Mailer {
  const resend = new Resend(apiKey);
  return {
    async sendSignInCode(to, code) {
      const { error } = await resend.emails.send({
        from,
        to,
        subject: `Your ${appName} sign-in code`,
        text: [
          `Your ${appName} sign-in code is ${code}.`,
          "It expires in a few minutes and works once.",
          "If you did not ask for it, you can ignore this email.",
        ].join("\n\n"),
      });
      // The code is never part of the error or the log.
      if (error) throw new Error(`Resend could not send the sign-in email: ${error.name}`);
    },
  };
}

/** Development stand-in: prints the code instead of emailing it. Refuses in production. */
export function createConsoleMailer(): Mailer {
  return {
    async sendSignInCode(to, code) {
      if (process.env.NODE_ENV === "production") {
        throw new Error(
          "No email provider configured: set RESEND_API_KEY. Sign-in codes are not logged in production.",
        );
      }
      console.info(`[auth] sign-in code for ${to}: ${code}`);
    },
  };
}
