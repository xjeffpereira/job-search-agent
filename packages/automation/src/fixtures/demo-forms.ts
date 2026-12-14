export type DemoFormKind =
  | 'valid'
  | 'captcha'
  | 'expired'
  | 'inconclusive';

export function buildDemoFormHtml(kind: DemoFormKind): string {
  if (kind === 'expired') {
    return `<!doctype html>
<html lang="pt-BR">
  <body>
    <h1>Vaga encerrada</h1>
    <p>Esta oportunidade não está mais aceitando candidaturas.</p>
  </body>
</html>`;
  }

  if (kind === 'captcha') {
    return `<!doctype html>
<html lang="pt-BR">
  <body>
    <h1>Candidatura — Product Owner</h1>
    <form id="apply-form">
      <input name="name" type="text" />
      <input name="email" type="email" />
      <div class="g-recaptcha" data-sitekey="demo-site-key"></div>
      <button type="submit">Enviar</button>
    </form>
  </body>
</html>`;
  }

  if (kind === 'inconclusive') {
    return `<!doctype html>
<html lang="pt-BR">
  <body>
    <h1>Candidatura — Product Owner</h1>
    <form id="apply-form" onsubmit="event.preventDefault(); document.getElementById('status').textContent = 'Processando...';">
      <input name="name" type="text" required />
      <input name="email" type="email" required />
      <textarea name="coverLetter"></textarea>
      <button type="submit">Enviar</button>
      <div id="status"></div>
    </form>
  </body>
</html>`;
  }

  return `<!doctype html>
<html lang="pt-BR">
  <body>
    <h1>Candidatura — Product Owner</h1>
    <form id="apply-form" onsubmit="event.preventDefault(); document.getElementById('confirmation').textContent = 'CONF-DEMO-2026-001'; document.getElementById('confirmation').style.display = 'block';">
      <input name="name" type="text" required />
      <input name="email" type="email" required />
      <textarea name="coverLetter"></textarea>
      <button type="submit">Enviar candidatura</button>
    </form>
    <div id="confirmation" data-confirmation="true" style="display:none"></div>
  </body>
</html>`;
}
