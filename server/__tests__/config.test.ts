import { afterEach, describe, expect, it } from 'vitest';
import { getServerConfig, normalizeHttpOrigin } from '../config';

const ORIGINAL_APP_URL = process.env.APP_URL;
const ORIGINAL_ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS;

afterEach(() => {
  if (ORIGINAL_APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = ORIGINAL_APP_URL;
  if (ORIGINAL_ALLOWED_ORIGINS === undefined) delete process.env.ALLOWED_ORIGINS;
  else process.env.ALLOWED_ORIGINS = ORIGINAL_ALLOWED_ORIGINS;
});

describe('Configuration des origines publiques', () => {
  it('normalise une origine HTTP(S) valide vers son origine canonique', () => {
    expect(normalizeHttpOrigin('https://scooter.example.org/')).toBe(
      'https://scooter.example.org'
    );
    expect(normalizeHttpOrigin('  HTTPS://Scooter.Example.org:8443/app?x=1  ')).toBe(
      'https://scooter.example.org:8443'
    );
    expect(normalizeHttpOrigin('http://192.168.100.24:8080')).toBe(
      'http://192.168.100.24:8080'
    );
  });

  it.each([
    ['https://', 'schema sans hote (cas APP_URL=https://${DOMAIN} avec DOMAIN vide)'],
    ['http://', 'http sans hote'],
    ['scooter.example.org', 'origine sans schema'],
    ['//scooter.example.org', 'URL relative'],
    ['javascript:alert(1)', 'schema non HTTP'],
    ['ftp://scooter.example.org', 'schema FTP refuse'],
    ['', 'valeur vide'],
    ['   ', 'espaces uniquement'],
  ])('ignore la valeur invalide %j (%s)', (value) => {
    expect(normalizeHttpOrigin(value)).toBe('');
  });

  it('expose une APP_URL vide plutot qu une origine cassee', () => {
    process.env.APP_URL = 'https://';
    expect(getServerConfig().appUrl).toBe('');

    process.env.APP_URL = 'https://scooter-network.tail9ac582.ts.net/';
    expect(getServerConfig().appUrl).toBe('https://scooter-network.tail9ac582.ts.net');
  });

  it('filtre les entrees invalides de ALLOWED_ORIGINS sans perdre les valides', () => {
    process.env.ALLOWED_ORIGINS =
      'https://, https://scooter.example.org/path, ,bad-value,http://192.168.1.10:8080, javascript:alert(1)';
    expect(getServerConfig().allowedOrigins).toEqual([
      'https://scooter.example.org',
      'http://192.168.1.10:8080',
    ]);
  });
});
