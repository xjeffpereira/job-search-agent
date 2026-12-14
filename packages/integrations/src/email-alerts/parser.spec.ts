import { describe, expect, it } from 'vitest';
import {
  canonicalizeJobAlertUrl,
  parseJobAlertEmail,
} from './parser';

describe('Job Alert Email Parser', () => {
  it('canonicalizes LinkedIn, Indeed, and Gupy job URLs and strips tracking params', () => {
    expect(
      canonicalizeJobAlertUrl(
        'https://www.linkedin.com/comm/jobs/view/4123456789/?trackingId=abc&trk=eml',
      ),
    ).toEqual({
      provider: 'LINKEDIN',
      url: 'https://www.linkedin.com/jobs/view/4123456789/',
      externalId: '4123456789',
    });

    expect(
      canonicalizeJobAlertUrl(
        'https://br.indeed.com/rc/clk?jk=abc123def456&from=ja&utm_source=email',
      ),
    ).toEqual({
      provider: 'INDEED',
      url: 'https://br.indeed.com/viewjob?jk=abc123def456',
      externalId: 'abc123def456',
    });

    expect(
      canonicalizeJobAlertUrl(
        'https://nubank.gupy.io/jobs/987654?jobBoardSource=gupy_portal',
      ),
    ).toEqual({
      provider: 'GUPY',
      url: 'https://nubank.gupy.io/jobs/987654',
      externalId: '987654',
      fallbackCompany: 'Nubank',
    });
  });

  it('extracts deduplicated jobs from LinkedIn, Indeed, and Gupy HTML/text alerts while ignoring unsubscribe links', () => {
    const html = `
      <div>
        <p>Novas vagas para você:</p>
        <a href="https://www.linkedin.com/comm/jobs/view/4000111222/?trk=eml">Product Owner Pleno - Stone • Remoto</a>
        <a href="https://www.linkedin.com/jobs/view/4000111222/">Product Owner Pleno - Stone</a>
        <a href="https://br.indeed.com/viewjob?jk=ind998877&amp;utm_medium=email">Analista de Requisitos CLT - Totvs</a>
        <a href="https://www.linkedin.com/comm/psettings/email-frequency">Gerenciar alertas</a>
        <a href="https://br.indeed.com/preferences?unsubscribe=1">Unsubscribe</a>
      </div>
    `;

    const parsed = parseJobAlertEmail({
      from: 'jobalerts-noreply@linkedin.com',
      subject: 'Alerta de vagas: Product Owner',
      html,
      text: 'Gupy vaga: https://bancointer.gupy.io/jobs/554433',
    });

    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      provider: 'LINKEDIN',
      job: {
        externalId: '4000111222',
        url: 'https://www.linkedin.com/jobs/view/4000111222/',
        title: 'Product Owner Pleno',
        company: 'Stone',
        modality: 'REMOTE',
        seniority: 'PLENO',
      },
    });
    expect(parsed[1]).toMatchObject({
      provider: 'INDEED',
      job: {
        externalId: 'ind998877',
        url: 'https://br.indeed.com/viewjob?jk=ind998877',
        title: 'Analista de Requisitos CLT',
        company: 'Totvs',
        contractType: 'CLT',
      },
    });
    expect(parsed[2]).toMatchObject({
      provider: 'GUPY',
      job: {
        externalId: '554433',
        url: 'https://bancointer.gupy.io/jobs/554433',
        company: 'Bancointer',
      },
    });
  });
});
