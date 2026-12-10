// Which browser the app runs in. Speech recognition (Web Speech API) worked
// clearly better in Chrome than in Edge in real lessons, so in Edge the app
// shows a one-time tip. The launchers already prefer Chrome
// (installer/open-browser.ps1); this covers someone opening the link in Edge.

export type BrowserKind = 'chrome' | 'edge' | 'other';

/** From navigator.userAgent. Opera, Brave-like and other Chromium browsers count as "other". */
export function browserKind(userAgent: string): BrowserKind {
  if (/\bEdg(?:e|A|iOS)?\//.test(userAgent)) return 'edge';
  if (/\b(?:OPR|Opera|YaBrowser|Vivaldi|SamsungBrowser)\//.test(userAgent)) return 'other';
  if (/\bChrome\/\d/.test(userAgent)) return 'chrome';
  return 'other';
}
