export const DATA_BROKERS = [
  {
    id: 'whitepages',
    serviceName: 'Whitepages',
    domain: 'whitepages.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Full Name', 'Home Address', 'Phone Numbers', 'Relatives'],
    deleteUrl: 'https://www.whitepages.com/suppression-requests',
    privacyEmail: 'privacy@whitepages.com',
    description: 'Major US people-search directory aggregating addresses, phone records, and background profiles.',
  },
  {
    id: 'spokeo',
    serviceName: 'Spokeo',
    domain: 'spokeo.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Email', 'Phone Numbers', 'Address History', 'Social Profiles'],
    deleteUrl: 'https://www.spokeo.com/optout',
    privacyEmail: 'privacy@spokeo.com',
    description: 'People search aggregator indexing social profiles, public records, and contact history.',
  },
  {
    id: 'beenverified',
    serviceName: 'BeenVerified',
    domain: 'beenverified.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Full Name', 'Email', 'Phone Numbers', 'Address History'],
    deleteUrl: 'https://www.beenverified.com/app/optout/search',
    privacyEmail: 'privacy@beenverified.com',
    description: 'Background check and people-finder service that also feeds subsidiary broker sites.',
  },
  {
    id: 'truepeoplesearch',
    serviceName: 'TruePeopleSearch',
    domain: 'truepeoplesearch.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Phone Numbers', 'Current Address', 'Email Addresses', 'Associates'],
    deleteUrl: 'https://www.truepeoplesearch.com/removal',
    privacyEmail: 'support@truepeoplesearch.com',
    description: 'Free public people-search engine exposing current and past addresses and phone numbers.',
  },
  {
    id: 'fastpeoplesearch',
    serviceName: 'FastPeopleSearch',
    domain: 'fastpeoplesearch.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Home Address', 'Phone Numbers', 'Relatives'],
    deleteUrl: 'https://www.fastpeoplesearch.com/removal',
    privacyEmail: 'support@fastpeoplesearch.com',
    description: 'High-visibility free directory publishing residential addresses and phone numbers.',
  },
  {
    id: 'intelius',
    serviceName: 'Intelius',
    domain: 'intelius.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Full Name', 'Address History', 'Phone Numbers', 'Public Records'],
    deleteUrl: 'https://suppression.peopleconnect.us/login',
    privacyEmail: 'privacy@peopleconnect.us',
    description: 'PeopleConnect network broker (also covers TruthFinder and Instant Checkmate).',
  },
  {
    id: 'radaris',
    serviceName: 'Radaris',
    domain: 'radaris.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Full Name', 'Email', 'Address', 'Employment', 'Social Links'],
    deleteUrl: 'https://radaris.com/control/privacy',
    privacyEmail: 'privacy@radaris.com',
    description: 'Public records dossier builder compiling career, property, and contact information.',
  },
  {
    id: 'lexisnexis',
    serviceName: 'LexisNexis',
    domain: 'lexisnexis.com',
    category: 'broker',
    severity: 'high',
    exposedData: ['Identity Graph', 'Property Records', 'Address History', 'Public Filings'],
    deleteUrl: 'https://optout.lexisnexis.com/',
    privacyEmail: 'privacy@lexisnexis.com',
    description: 'Enterprise data broker supplying consumer risk, identity, and public-record profiles.',
  },
  {
    id: 'acxiom',
    serviceName: 'Acxiom',
    domain: 'acxiom.com',
    category: 'broker',
    severity: 'medium',
    exposedData: ['Marketing Profile', 'Demographics', 'Purchase Behavior', 'Email'],
    deleteUrl: 'https://www.acxiom.com/optout/',
    privacyEmail: 'privacy@acxiom.com',
    description: 'Large marketing data broker aggregating consumer demographics and ad-targeting profiles.',
  },
  {
    id: 'peoplefinders',
    serviceName: 'PeopleFinders',
    domain: 'peoplefinders.com',
    category: 'broker',
    severity: 'medium',
    exposedData: ['Full Name', 'Address', 'Phone Numbers', 'Age'],
    deleteUrl: 'https://www.peoplefinders.com/opt-out',
    privacyEmail: 'privacy@peoplefinders.com',
    description: 'Consumer directory listing residential addresses, phone numbers, and known relatives.',
  },
  {
    id: 'mylife',
    serviceName: 'MyLife',
    domain: 'mylife.com',
    category: 'broker',
    severity: 'medium',
    exposedData: ['Reputation Profile', 'Address', 'Age', 'Work History'],
    deleteUrl: 'https://www.mylife.com/ccpa/index.pubview',
    privacyEmail: 'privacy@mylife.com',
    description: 'Public background profile site publishing automated reputation summaries.',
  },
  {
    id: 'peekyou',
    serviceName: 'PeekYou',
    domain: 'peekyou.com',
    category: 'broker',
    severity: 'medium',
    exposedData: ['Social Profiles', 'Usernames', 'Web Mentions', 'Location'],
    deleteUrl: 'https://www.peekyou.com/about/contact/optout/',
    privacyEmail: 'privacy@peekyou.com',
    description: 'Web-crawling people search engine linking usernames, social accounts, and real names.',
  },
];

export const SERVICE_DIRECTORY = {
  adobe: {
    domain: 'adobe.com',
    deleteUrl: 'https://account.adobe.com/privacy',
    privacyEmail: 'dpo@adobe.com',
  },
  linkedin: {
    domain: 'linkedin.com',
    deleteUrl: 'https://www.linkedin.com/mypreferences/d/close-account',
    privacyEmail: 'privacy@linkedin.com',
  },
  canva: {
    domain: 'canva.com',
    deleteUrl: 'https://www.canva.com/settings/your-account',
    privacyEmail: 'privacy@canva.com',
  },
  dropbox: {
    domain: 'dropbox.com',
    deleteUrl: 'https://www.dropbox.com/account/delete',
    privacyEmail: 'privacy@dropbox.com',
  },
  trello: {
    domain: 'trello.com',
    deleteUrl: 'https://id.atlassian.com/manage-profile/account-preferences',
    privacyEmail: 'privacy@atlassian.com',
  },
  myfitnesspal: {
    domain: 'myfitnesspal.com',
    deleteUrl: 'https://www.myfitnesspal.com/account/delete-account',
    privacyEmail: 'privacy@myfitnesspal.com',
  },
  ticketmaster: {
    domain: 'ticketmaster.com',
    deleteUrl: 'https://privacy.ticketmaster.com/privacy-policy',
    privacyEmail: 'privacy@ticketmaster.com',
  },
  '23andme': {
    domain: '23andme.com',
    deleteUrl: 'https://you.23andme.com/user/delete/',
    privacyEmail: 'privacy@23andme.com',
  },
  lastpass: {
    domain: 'lastpass.com',
    deleteUrl: 'https://lastpass.com/delete_account.php',
    privacyEmail: 'privacy@lastpass.com',
  },
  twitter: {
    domain: 'x.com',
    deleteUrl: 'https://x.com/settings/deactivate',
    privacyEmail: 'dpo@x.com',
  },
  facebook: {
    domain: 'facebook.com',
    deleteUrl: 'https://accountscenter.facebook.com/personal_info/account_ownership_and_control',
    privacyEmail: 'datarequests@support.facebook.com',
  },
  yahoo: {
    domain: 'yahoo.com',
    deleteUrl: 'https://edit.yahoo.com/config/delete_user',
    privacyEmail: 'privacy@yahooinc.com',
  },
  zynga: {
    domain: 'zynga.com',
    deleteUrl: 'https://www.zynga.com/privacy/policy',
    privacyEmail: 'privacy@zynga.com',
  },
  deezer: {
    domain: 'deezer.com',
    deleteUrl: 'https://www.deezer.com/account/delete',
    privacyEmail: 'dpo@deezer.com',
  },
  wattpad: {
    domain: 'wattpad.com',
    deleteUrl: 'https://www.wattpad.com/settings',
    privacyEmail: 'privacy@wattpad.com',
  },
  gravatar: {
    domain: 'gravatar.com',
    deleteUrl: 'https://wordpress.com/me/account/close',
    privacyEmail: 'privacylink@automattic.com',
  },
  patreon: {
    domain: 'patreon.com',
    deleteUrl: 'https://privacy.patreon.com/',
    privacyEmail: 'privacy@patreon.com',
  },
  disqus: {
    domain: 'disqus.com',
    deleteUrl: 'https://disqus.com/home/settings/account/',
    privacyEmail: 'privacy@disqus.com',
  },
  chegg: {
    domain: 'chegg.com',
    deleteUrl: 'https://www.chegg.com/my/account',
    privacyEmail: 'privacy@chegg.com',
  },
  duolingo: {
    domain: 'duolingo.com',
    deleteUrl: 'https://drive-thru.duolingo.com/',
    privacyEmail: 'privacy@duolingo.com',
  },
  stockx: {
    domain: 'stockx.com',
    deleteUrl: 'https://stockx.com/privacy',
    privacyEmail: 'privacy@stockx.com',
  },
  evite: {
    domain: 'evite.com',
    deleteUrl: 'https://www.evite.com/settings',
    privacyEmail: 'privacy@evite.com',
  },
  imgur: {
    domain: 'imgur.com',
    deleteUrl: 'https://imgur.com/account/settings/account',
    privacyEmail: 'privacy@imgur.com',
  },
  dailymotion: {
    domain: 'dailymotion.com',
    deleteUrl: 'https://www.dailymotion.com/settings/account',
    privacyEmail: 'dpo@dailymotion.com',
  },
  bitly: {
    domain: 'bitly.com',
    deleteUrl: 'https://app.bitly.com/settings/profile/',
    privacyEmail: 'privacy@bitly.com',
  },
  unsplash: {
    domain: 'unsplash.com',
    deleteUrl: 'https://unsplash.com/account/close',
    privacyEmail: 'privacy@unsplash.com',
  },
  tumblr: {
    domain: 'tumblr.com',
    deleteUrl: 'https://www.tumblr.com/settings/account',
    privacyEmail: 'privacy@tumblr.com',
  },
  myspace: {
    domain: 'myspace.com',
    deleteUrl: 'https://myspace.com/settings/account',
    privacyEmail: 'privacy@myspace.com',
  },
  quora: {
    domain: 'quora.com',
    deleteUrl: 'https://www.quora.com/settings/privacy',
    privacyEmail: 'privacy@quora.com',
  },
  pinterest: {
    domain: 'pinterest.com',
    deleteUrl: 'https://www.pinterest.com/settings/account-settings/',
    privacyEmail: 'privacy-support@pinterest.com',
  },
  reddit: {
    domain: 'reddit.com',
    deleteUrl: 'https://www.reddit.com/settings/account',
    privacyEmail: 'redditdatarequests@reddit.com',
  },
  spotify: {
    domain: 'spotify.com',
    deleteUrl: 'https://www.spotify.com/account/close/',
    privacyEmail: 'privacy@spotify.com',
  },
  notion: {
    domain: 'notion.so',
    deleteUrl: 'https://www.notion.so/my-account',
    privacyEmail: 'privacy@makenotion.com',
  },
  figma: {
    domain: 'figma.com',
    deleteUrl: 'https://www.figma.com/settings',
    privacyEmail: 'privacy@figma.com',
  },
  slack: {
    domain: 'slack.com',
    deleteUrl: 'https://my.slack.com/account/settings',
    privacyEmail: 'privacy@slack.com',
  },
  zoom: {
    domain: 'zoom.us',
    deleteUrl: 'https://zoom.us/account',
    privacyEmail: 'privacy@zoom.us',
  },
  github: {
    domain: 'github.com',
    deleteUrl: 'https://github.com/settings/admin',
    privacyEmail: 'privacy@github.com',
  },
};

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\.(com|org|net|io|co|us|so|app)$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export function enrichServiceInfo(serviceName, rawDomain = '') {
  const key = normalizeKey(serviceName);
  const domainKey = normalizeKey(rawDomain);
  const brokerMatch = DATA_BROKERS.find(
    (b) =>
      normalizeKey(b.serviceName) === key ||
      (domainKey && normalizeKey(b.domain) === domainKey)
  );
  const matched =
    brokerMatch ||
    SERVICE_DIRECTORY[key] ||
    SERVICE_DIRECTORY[domainKey] ||
    Object.entries(SERVICE_DIRECTORY).find(
      ([k]) => key.includes(k) || (domainKey && domainKey.includes(k))
    )?.[1];

  const cleanDomain = (
    matched?.domain ||
    String(rawDomain || '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .trim()
  ).toLowerCase();

  const deleteUrl =
    matched?.deleteUrl ||
    (cleanDomain
      ? `https://${cleanDomain}/privacy`
      : `https://www.google.com/search?q=${encodeURIComponent(`"${serviceName}" delete account privacy request`)}`);

  const privacyEmail =
    matched?.privacyEmail || (cleanDomain ? `privacy@${cleanDomain}` : '');

  return {
    domain: cleanDomain,
    deleteUrl,
    privacyEmail,
  };
}

export function classifySeverity(exposedData = []) {
  const joined = exposedData.join(' ').toLowerCase();
  if (
    /password|ssn|social security|credit card|bank|financial|passport|driver|gov|biometric|dna|secret/.test(
      joined
    )
  ) {
    return 'high';
  }
  const withoutEmailAddress = joined.replace(/email\s+address(?:es)?/g, 'email');
  if (/phone|address|dob|birth|ip address|location|private/.test(withoutEmailAddress)) {
    return 'medium';
  }
  return 'low';
}
