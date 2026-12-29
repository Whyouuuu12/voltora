declare module "nodemailer" {
  interface TransportAuth {
    user: string;
    pass: string;
  }
  interface TransportOptions {
    host?: string;
    port?: number;
    secure?: boolean;
    auth?: TransportAuth;
  }
  interface MailOptions {
    from?: string;
    to?: string;
    subject?: string;
    text?: string;
    html?: string;
  }
  interface Transporter {
    sendMail(options: MailOptions): Promise<unknown>;
  }
  export function createTransport(options: TransportOptions): Transporter;
}
