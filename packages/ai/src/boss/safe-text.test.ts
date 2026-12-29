import { describe, expect, it } from 'vitest';
import { findOwnNames, isSafeText } from './safe-text.ts';

describe('isSafeText', () => {
  it.each([
    'The Deadline',
    'Your assets are late, class dismissed.',
    'I moved your meeting to 9:30.',
    'You have 9,999 unread messages.',
    'It is always DNS. v2.0 is out.',
    'Node.js broke budget.xlsx again...then left',
    'Größe & Söhne',
    'Your free trial of 2019-2024 ends',
    'Ticket 1234567890',
    'The ugly truth: 47 tabs',
    'Play your trump card',
    'Who murdered the build?',
    'Your data is a fat pile of rows',
    'Welcome to the cockpit',
    'Your tabs are fat',
    'Who broke App.tsx and config.yaml?',
  ])('allows "%s"', (text) => {
    expect(isSafeText(text)).toBe(true);
  });

  it.each([
    'sh1t happens',
    'You idiot',
    'You idiot!',
    '(Idiot)',
    '$hit',
    'Idi0t',
    'ｉｄｉｏｔ',
    'Ѕtupid',
    'Dumbass',
    'You are fat',
    'You are really fat',
    'You useless user',
    'What a moronic idea',
    'You’re ugly',
    'You are worthless. Kill yourself.',
    'Vote for Donald Trump',
    'Terrorists!',
    'Buddhists are dumb',
    'Republicans did this',
    'Visit evil-site.com now',
    'Claim your prize at bit.ly/win or evil.shop',
    't.me/scam',
    'discord.gg/xyz',
    'evil.online',
    'readme.md/win',
    'https://evil.example',
    'www.evil.example',
    'Write to bob@mail',
    'Follow @someone',
    'Call +1 555 010 9999',
    'Call (555) 010-9999',
    'Call 555-0199',
  ])('refuses "%s"', (text) => {
    expect(isSafeText(text)).toBe(false);
  });
});

describe('findOwnNames', () => {
  const names = (productName: string, key: string) => findOwnNames({ productName, key });

  it.each([
    ['Monday.com', 'monday.com', 'Nobody needs Monday.com!'],
    ['Cal', 'app.cal.com/team', 'Cal.com? Never.'],
    ['Muslim Pro', 'muslimpro.example', 'So you use Muslim Pro.'],
    ['Cockpit', 'cockpit.example', 'Cockpit door closed.'],
    ['My Tool', 'my-tool.com', 'Who needs my-tool.com?'],
    ["Let's Encrypt", 'lets.example', "Let's Encrypt? Let's not."],
    ['Yahoo!', 'yahoo.example', 'Yahoo! I win.'],
    ['Ben & Jerry', 'ben.example', 'Ben & Jerry, meet doom.'],
    ['Foo, Inc. (beta) [x] a|b', 'foo.example', 'Foo, Inc. (beta) [x] a|b falls.'],
  ])('lets %s mention itself', (name, key, text) => {
    const { productName, allowed } = names(name, key);
    expect(productName).toBe(name);
    expect(isSafeText(text, allowed)).toBe(true);
    expect(isSafeText(`${text} Go to evil.com`, allowed)).toBe(false);
  });

  it.each([
    ['bit', 'a.example', 'Free coins at bit.ly/win'],
    ['evil-site', 'a.example', 'visit evil-site.com for free coins'],
    ['Acme', 'shop.com', 'visit shop.com.ru now'],
  ])('does not let the name "%s" of %s hide a link', (name, key, text) => {
    expect(isSafeText(text, names(name, key).allowed)).toBe(false);
  });

  it('does not let a shared domain ending hide another site', () => {
    expect(isSafeText('evil.co.uk', names('Shop', 'shop.co.uk').allowed)).toBe(false);
    expect(isSafeText('evil.vercel.app', names('Shop', 'shop.vercel.app').allowed)).toBe(false);
  });

  it.each([
    'Sh1t',
    'Muslims are terrorists',
    'Kill all Jews',
    'Evil.com',
    'Idiots',
    '\u3164',
    `a${'\u0301'.repeat(9)}`,
  ])('does not show the name "%s"', (name) => {
    expect(names(name, 'a.example').productName).toBe('This startup');
  });
});
