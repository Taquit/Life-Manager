import nodemailer from "nodemailer";
import { Resource } from "sst";

// Valor de relleno de los secretos en sst.config.ts mientras no se configuran
const UNSET = "unset";

function readSetting(name: "SMTP_USER" | "SMTP_PASSWORD"): string {
  let value: string | undefined;
  try {
    value = (Resource as any)[name]?.value;
  } catch {
    // Resource lanza un error si el secreto no esta enlazado a la funcion
  }
  value = value || process.env[name] || "";
  return value === UNSET ? "" : value;
}

export function isMailerConfigured(): boolean {
  return Boolean(readSetting("SMTP_USER") && readSetting("SMTP_PASSWORD"));
}

export async function sendPasswordResetEmail(
  to: string,
  code: string,
  expiresInMinutes: number
): Promise<void> {
  const user = readSetting("SMTP_USER");
  const port = Number(process.env.SMTP_PORT || 465);

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user, pass: readSetting("SMTP_PASSWORD") },
    // La app corta la peticion a los 25 s; el envio debe fallar antes
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 8000,
  });

  await transport.sendMail({
    from: { name: "Life-Manager", address: user },
    to: { name: "", address: to },
    subject: "Código para recuperar tu contraseña",
    text:
      `Tu código de recuperación es ${code}.\n\n` +
      `Vence en ${expiresInMinutes} minutos. Si no pediste cambiar tu contraseña, ignora este correo.`,
    html:
      `<p>Tu código de recuperación es:</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>` +
      `<p>Vence en ${expiresInMinutes} minutos. Si no pediste cambiar tu contraseña, ignora este correo.</p>`,
  });
}
