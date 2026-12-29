import { useRef, useState } from 'react';
import { type ShareResult, shareFile, shareLink } from './share.ts';

const MESSAGES: Readonly<Record<ShareResult, string>> = {
  shared: '',
  cancelled: '',
  copied: 'Link copied. Go and paste it!',
  saved: 'Look in your downloads for the clip!',
  failed: 'This browser cannot share. Copy the address of this page instead.',
};

/** Shares the page, and the clip when there is one. */
export function ShareButtons({ text, clip }: { text: string; clip: Blob | null }) {
  const [message, setMessage] = useState('');
  // An embedded boss has its own address, which only works inside a frame.
  const url = location.origin + location.pathname.replace(/^\/embed\//, '/g/');

  // A second tap while the share menu opens would fail, and then save a file behind the menu.
  const busy = useRef(false);
  const share = async (work: () => Promise<ShareResult>) => {
    if (busy.current) return;
    busy.current = true;
    setMessage(MESSAGES[await work()]);
    busy.current = false;
  };
  const shareClip = (video: Blob) => {
    const name = video.type === 'video/mp4' ? 'boss-fight.mp4' : 'boss-fight.webm';
    return share(() => shareFile(new File([video], name, { type: video.type }), text, url));
  };

  return (
    <>
      <div className="actions">
        <button className="link" type="button" onClick={() => share(() => shareLink(text, url))}>
          Dare a friend
        </button>
        {clip && (
          <button className="link" type="button" onClick={() => shareClip(clip)}>
            Share the clip
          </button>
        )}
      </div>
      <p role="status">{message}</p>
    </>
  );
}
