import { MAX_MAIL_LINK } from '../config';
import type { Letter } from './letters';

export const isEmail = (s: string): boolean => /^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(s.trim());

export interface MailLink {
  href: string;
  /** True when the letter was too long for a link, so the borrower has to paste it. */
  short: boolean;
}
export function mailLink(to: string, letter: Letter, cc?: string): MailLink {
  const address = (a: string) => encodeURIComponent(a.trim()).replace(/%40/g, '@');
  const link = (body: string) => `mailto:${address(to)}?${cc ? `cc=${address(cc)}&` : ''}subject=${
    encodeURIComponent(letter.subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
  const full = link(letter.body);
  return full.length <= MAX_MAIL_LINK
    ? { href: full, short: false }
    : { href: link('My letter is attached or pasted below.\n\n'), short: true };
}
