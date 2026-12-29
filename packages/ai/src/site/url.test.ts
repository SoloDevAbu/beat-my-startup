import { describe, expect, it } from 'vitest';
import { isPublicIp, parseSiteUrl, SiteError, siteCacheKey } from './url.ts';

describe('parseSiteUrl', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['  http://example.com/a?b=1#c ', 'http://example.com/a?b=1'],
    ['example.com/?ref=https://evil.com&UTM_source=x&id=1', 'https://example.com/?id=1'],
    ['HTTPS://Example.COM:443', 'https://example.com/'],
    ['bücher.example', 'https://xn--bcher-kva.example/'],
  ])('reads %s', (input, expected) => {
    expect(parseSiteUrl(input).href).toBe(expected);
  });

  it.each([
    'ftp://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://user:secret@example.com',
    'https://example.com:8443',
    'example.com:22',
    'localhost',
    'http://localhost.',
    'http://app.localhost',
    'http://metadata.google.internal',
    'http://metadata.google.internal.',
    'http://printer.local',
    'http://router.home.arpa',
    'http://intranet',
    'http://127.0.0.1',
    'http://127.1',
    'http://2130706433',
    'http://0x7f000001',
    'http://0177.0.0.1',
    'http://169.254.169.254/latest/meta-data',
    'http://169.254.169.254.',
    'http://１２７.0.0.1',
    'http://8.8.8.8',
    'http://localhost..',
    'http://169.254.169.254..',
    'http://[::1]',
    'http://[::ffff:127.0.0.1]',
    'https://',
    '',
    `https://example.com/${'a'.repeat(2_100)}`,
  ])('refuses %s', (input) => {
    expect(() => parseSiteUrl(input)).toThrow(SiteError);
  });
});

describe('isPublicIp', () => {
  it.each(['8.8.8.8', '104.16.1.1', '2606:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:10.0.0.1',
    '64:ff9b::a00:1',
    '2002:a00:1::',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '::7f00:1',
    '::a9fe:a9fe',
    '200::1',
    '4000::1',
    'not-an-ip',
    '',
  ])('refuses %s', (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });
});

describe('siteCacheKey', () => {
  const key = (url: string) => siteCacheKey(parseSiteUrl(url));

  it('treats small differences as the same page', () => {
    const same = [
      'example.com',
      'http://www.example.com/',
      'https://EXAMPLE.com/?utm_source=x&ref=producthunt',
      'https://example.com./#pricing',
    ];
    expect(new Set(same.map(key))).toEqual(new Set(['example.com']));
    expect(key('example.com/?b=2&a=1')).toBe(key('example.com/?a=1&b=2'));
    expect(key('example.com/a//')).toBe('example.com/a');
  });

  it('keeps different pages apart', () => {
    const pages = ['example.com', 'app.example.com', 'example.com/App', 'example.com/?id=1'];
    expect(new Set(pages.map(key)).size).toBe(pages.length);
  });
});
