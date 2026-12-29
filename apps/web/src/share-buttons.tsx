import type { PlayReceipt } from '@bms/shared';
import { useRef, useState } from 'react';
import { countShare } from './api.ts';
import { type ShareResult, shareFile, shareLink } from './share.ts';

const MESSAGES: Readonly<Record<ShareResult, string>> = {
  shared: '',
  cancelled: '',
  copied: 'Link copied. Go and paste it!',
  saved: 'Look in your downloads for the file!',
  failed: 'This browser cannot share. Copy the address of this page instead.',
};

interface Props {
  slug: string;
  text: string;
  /** With it, the link shows the score card of this fight. */
  receipt: PlayReceipt | null;
  card: File | null;
  clip: Blob | null;
  /** For the file, without its ending. */
  clipName: string;
}

/** Shares the link, and the score card and the clip when there are any. */
export function ShareButtons({ slug, text, receipt, card, clip, clipName }: Props) {
  const [message, setMessage] = useState('');
  // Not the address of this page, because that can be the frame on a maker's site.
  const url = new URL(`/g/${slug}`, location.origin);
  if (receipt?.accepted) url.searchParams.set('play', receipt.shareId);

  // A second tap while the share menu opens would fail, and then save a file behind the menu.
  const busy = useRef(false);
  const share = async (work: () => Promise<ShareResult>) => {
    if (busy.current) return;
    busy.current = true;
    const result = await work();
    busy.current = false;
    setMessage(MESSAGES[result]);
    if (result !== 'cancelled' && result !== 'failed') void countShare(slug);
  };
  const button = (label: string, work: () => Promise<ShareResult>) => (
    <button className="link" type="button" onClick={() => share(work)}>
      {label}
    </button>
  );

  return (
    <>
      <div className="actions">
        {button('Dare a friend', () => shareLink(text, url.href))}
        {card && button('Share the card', () => shareFile(card, text, url.href))}
        {clip &&
          button('Share the clip', () => shareFile(clipFile(clip, clipName), text, url.href))}
      </div>
      <p role="status">{message}</p>
    </>
  );
}

const clipFile = (video: Blob, name: string) =>
  new File([video], `${name}.${video.type === 'video/mp4' ? 'mp4' : 'webm'}`, {
    type: video.type,
  });
