export function invitationEditorEntryUrl(launchUrl: string, token: string): string {
  const base = launchUrl.split('#')[0]?.split('?')[0] ?? launchUrl;
  return `${base}#token=${encodeURIComponent(token)}`;
}