import useIntlMessages from '@/hooks/useIntlMessages';
import { Image } from 'antd';
import { useEffect, useState } from 'react';
import styles from '../../index.less';
import { attachmentType, canPreviewImage, download } from '../../session/attachments';
import type { BlockContext, BlockDataMap } from '../types';
import { AttachmentDetails } from './AttachmentCard';

type Props = BlockDataMap['attachment'] &
  Pick<BlockContext, 'access'> & { poster?: Promise<string> };

// 保留原来小图的自动预览，大图等用户点击后再取，避免打开历史时批量拉取大文件。
const AUTO_PREVIEW_BYTES = 10 * 1024 * 1024;

function downloadFile(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  try {
    downloadFile(url, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AttachmentBlock({ item, access, poster }: Props) {
  const { messages: m } = useIntlMessages();
  const [request, setRequest] = useState<'thumbnail' | 'open' | undefined>(() =>
    item.kind === 'image' &&
    item.size_bytes <= AUTO_PREVIEW_BYTES &&
    canPreviewImage(attachmentType({ name: item.filename }))
      ? 'thumbnail'
      : undefined,
  );
  const [src, setSrc] = useState('');
  const [broken, setBroken] = useState(false);
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const { id, kind, filename, size_bytes } = item;
  const available = item.available && !item.expired && Date.parse(item.expires_at) > Date.now();
  useEffect(() => {
    if (!available || !request) return;
    const controller = new AbortController();
    let url: string;
    setSrc('');
    setLoading(true);
    setFailed(false);
    download(access, { id, kind, size_bytes }, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        if (canPreviewImage(blob.type)) {
          url = URL.createObjectURL(blob);
          setSrc(url);
        } else {
          if (request === 'open') downloadBlob(blob, filename);
          setRequest(undefined);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRequest(undefined);
          setFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, kind, filename, size_bytes, access, available, request]);
  const image = available && src && !broken;
  const hint = !available ? m.supportChatUnavailable : failed ? m.supportChatRetry : undefined;
  return (
    <>
      <button
        type="button"
        disabled={loading || !available}
        aria-busy={loading}
        className={styles.file}
        onClick={() => {
          if (image) setPreview(true);
          else if (src && broken) downloadFile(src, item.filename);
          else setRequest('open');
        }}
      >
        <AttachmentDetails
          name={item.filename}
          size={item.size_bytes}
          image={item.kind === 'image'}
          hint={hint}
          poster={available ? poster : undefined}
          thumbnail={
            image ? (
              <img
                src={src}
                alt=""
                onLoad={() => {
                  if (request === 'open') setPreview(true);
                }}
                onError={() => setBroken(true)}
              />
            ) : undefined
          }
        />
        {loading && <span className={styles.fileSpinner} aria-hidden />}
      </button>
      {image && (
        <Image.PreviewGroup
          items={[{ src, alt: item.filename }]}
          preview={{ open: preview, onOpenChange: setPreview }}
        />
      )}
    </>
  );
}
