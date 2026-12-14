export interface EmailTemplateInput {
  recipientName: string;
  type: string;
  title: string;
  body: string;
  appUrl?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderNotificationEmail(input: EmailTemplateInput): {
  subject: string;
  text: string;
  html: string;
} {
  const appUrl = input.appUrl ?? process.env.APP_URL ?? 'http://localhost:3000';
  const subject = `[Job Search Agent] ${input.title}`;
  const text = [
    `Olá, ${input.recipientName},`,
    '',
    input.body,
    '',
    `Acesse o painel: ${appUrl}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="pt-BR">
  <body style="font-family: Inter, Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 600px; margin: 0 auto; padding: 24px;">
    <h2 style="margin: 0 0 12px 0; color: #1e293b;">${escapeHtml(input.title)}</h2>
    <p>Olá, ${escapeHtml(input.recipientName)},</p>
    <p>${escapeHtml(input.body)}</p>
    <p style="margin-top: 24px;">
      <a href="${escapeHtml(appUrl)}" style="background: #2563eb; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; display: inline-block;">
        Abrir Dashboard
      </a>
    </p>
    <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
    <small style="color: #64748b;">Evento: ${escapeHtml(input.type)} • Job Search Agent</small>
  </body>
</html>`;

  return { subject, text, html };
}
