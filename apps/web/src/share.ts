export type ShareResult = 'shared' | 'copied' | 'saved' | 'cancelled' | 'failed';

/** Opens the share menu of the device. Without one, copies the link. */
export async function shareLink(text: string, url: string): Promise<ShareResult> {
  if ('share' in navigator) {
    const result = await openMenu({ text, url });
    if (result !== 'failed') return result;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Shares a picture or a video with the link. Without a share menu for files, saves the file. */
export async function shareFile(file: File, text: string, url: string): Promise<ShareResult> {
  // Many apps drop `url` when there is a file, so the link is part of the text.
  const data = { files: [file], text: `${text} ${url}` };
  if (navigator.canShare?.(data)) {
    const result = await openMenu(data);
    if (result !== 'failed') return result;
  }
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = file.name;
  link.click();
  // Safari reads the file a moment after the click.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
  return 'saved';
}

async function openMenu(data: ShareData): Promise<ShareResult> {
  try {
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    // The person closed the menu, so doing something else instead would be a surprise.
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}
