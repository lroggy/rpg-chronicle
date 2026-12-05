const { isIP } = require('node:net');

function isPublicWebHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host.includes('.') && !host.startsWith('[') && !isIP(host) &&
    !/\.(localhost|local|internal|lan|arpa|test|invalid)$/.test(host);
}

function audioSource(input) {
  if (typeof input !== 'string' || input.length > 8192) return null;
  const url = URL.parse(input.trim());
  if (url?.protocol !== 'https:' || url.username || url.password || url.port || !isPublicWebHost(url.hostname)) return null;
  return url;
}

module.exports = { audioSource, isPublicWebHost };
