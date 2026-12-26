export function buildErasureLetter({
  framework = 'combined',
  serviceName,
  email,
  fullName = '',
  exposedData = [],
}) {
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const senderLine = fullName ? `${fullName} (${email})` : email;
  const exposedLine = exposedData.length
    ? `\nSpecifically, I am aware that the following data categories may be held or were exposed: ${exposedData.join(', ')}.`
    : '';

  if (framework === 'gdpr') {
    return {
      subject: `GDPR Article 17 Erasure Request — ${email}`,
      body: `Date: ${today}

To the Data Protection Officer / Privacy Team at ${serviceName},

I am writing to formally exercise my Right to Erasure ("Right to be Forgotten") under Article 17 of the General Data Protection Regulation (GDPR).

Please permanently delete all personal data you hold associated with my email address (${email}), including any account records, profile data, behavioral logs, backups where feasible, and third-party data broker transfers.${exposedLine}

Under GDPR Article 12(3), please confirm in writing that my personal data has been erased within one (1) month of receiving this request. If you have shared my personal data with any third parties or sub-processors, please notify them of this erasure request pursuant to Article 19.

Sincerely,
${senderLine}`,
    };
  }

  if (framework === 'ccpa') {
    return {
      subject: `CCPA / CPRA Right to Delete Request — ${email}`,
      body: `Date: ${today}

To the Privacy Team at ${serviceName},

Pursuant to the California Consumer Privacy Act (CCPA) and California Privacy Rights Act (CPRA), Cal. Civ. Code § 1798.105, I hereby request that you permanently delete all personal information you have collected or maintain about me associated with ${email}.${exposedLine}

In addition, please direct any service providers, contractors, or third parties with whom you have shared or sold my personal information to delete it from their records as required by law, and add my information to your suppression list so it is not re-collected.

Please confirm completion of this request within the statutory period (45 days).

Sincerely,
${senderLine}`,
    };
  }

  return {
    subject: `Formal Data Deletion & Account Erasure Request — ${email}`,
    body: `Date: ${today}

To the Privacy Team / Data Protection Officer at ${serviceName},

I am submitting a formal request to permanently delete my account and erase all personal data associated with my email address (${email}) under applicable data protection laws, including GDPR Article 17 and CCPA/CPRA § 1798.105.${exposedLine}

Please:
1. Permanently delete any account, profile, or marketing records tied to ${email}.
2. Notify any third-party processors or data partners to erase copies of this data.
3. Confirm completion in writing to ${email} within 30 days.

Thank you,
${senderLine}`,
  };
}

export function buildGmailComposeUrl({ to, subject, body }) {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: to || '',
    su: subject || '',
    body: body || '',
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildMailtoUrl({ to, subject, body }) {
  return `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
}
