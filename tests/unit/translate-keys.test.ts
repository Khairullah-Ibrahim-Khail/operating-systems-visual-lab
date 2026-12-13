import { describe, expect, it } from 'vitest';
import { translate } from '@/i18n/translate';
import { en, type UIMessages } from '@/i18n/locales/en/ui';

const fake = { a: { step: { 'start.three': 'three {n}', start: 'plain', 'pick.turn.look': 'look', pick: { fcfs: 'nested' } } } } as unknown as UIMessages;

describe('translate: message keys that contain dots', () => {
  it('finds a key with a dot in its name', () => {
    expect(translate(undefined, fake, 'a.step.start.three', { n: 3 })).toBe('three 3');
    expect(translate(undefined, fake, 'a.step.pick.turn.look')).toBe('look');
  });
  it('still finds plain and nested keys', () => {
    expect(translate(undefined, fake, 'a.step.start')).toBe('plain');
    expect(translate(undefined, fake, 'a.step.pick.fcfs')).toBe('nested');
  });
  it('shows the key itself when nothing matches', () => {
    expect(translate(undefined, fake, 'a.step.nothing.here')).toBe('a.step.nothing.here');
  });
  it('every dotted step text in the real English messages is found', () => {
    for (const key of [
      'bfl.step.start.double',
      'bfl.step.read.buf',
      'spl.step.start.three',
      'spl.step.send.spooler',
      'spl.step.close.shared',
      'dsk.step.pick.turn.look',
      'dsk.step.return.clook',
      'dsk.step.seek.zero',
    ])
      expect(translate(undefined, en, key)).not.toBe(key);
  });
});
