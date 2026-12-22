import useIntlMessages from '@/hooks/useIntlMessages';
import {
  CheckCircleFilledSVG,
  CloseCircleFilledSVG,
  ExclamationCircleFilledSVG,
  PlayCircleFilledSVG,
} from '@/icons/generated';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from '../../index.less';
import {
  attachmentType,
  canPreviewImage,
  fileSize,
  isImageAttachment,
  isVideoAttachment,
} from '../../session/attachments';
import type { Upload } from '../../session/useConversation';

// 扩展名仅用于展示，不限制上传。未配置的文件统一显示 FILE。
const icons: [string[], string][] = [
  [['pdf'], 'pdf'],
  [['doc', 'docx'], 'doc'],
  [['xls', 'xlsx', 'csv'], 'xls'],
  [['ppt', 'pptx'], 'ppt'],
  [['stl', 'step', 'obj'], '3d'],
  [['dwg', 'dxf'], 'cad'],
  [['nc', 'tap', 'gcode'], 'toolpath'],
  [['zip', 'rar', '7z'], 'zip'],
  [['txt', 'log', 'md'], 'txt'],
];
const iconByExtension = new Map(
  icons.flatMap(([extensions, icon]) => extensions.map((ext) => [ext, icon] as const)),
);

function FileIcon({ name }: { name: string }) {
  const src = `/_assets/svg/support-chat/file-icons/${name}.svg`;
  return <img className={styles.typeIcon} src={src} alt="" />;
}

function VideoThumbnail({ poster }: { poster?: Promise<string> }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    setSrc('');
    void poster?.catch(() => '').then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [poster]);
  return src ? (
    <>
      <img src={src} alt="" onError={() => setSrc('')} />
      <PlayCircleFilledSVG className={styles.videoPlay} />
    </>
  ) : (
    <FileIcon name="mp4" />
  );
}

interface DetailsProps {
  name: string;
  size: number;
  image?: boolean;
  thumbnail?: ReactNode;
  poster?: Promise<string>;
  hint?: string;
}

export function AttachmentDetails({ name, size, image, thumbnail, poster, hint }: DetailsProps) {
  const dot = name.lastIndexOf('.');
  const suffix = dot > 0 && dot < name.length - 1 ? name.slice(dot) : '';
  const icon = iconByExtension.get(suffix.slice(1).toLowerCase());
  const fallback =
    image || attachmentType({ name }).startsWith('image/') ? (
      <FileIcon name="img" />
    ) : isVideoAttachment(name) ? (
      <VideoThumbnail poster={poster} />
    ) : (
      <FileIcon name="file" />
    );
  return (
    <>
      <span className={styles.fileIcon} aria-hidden>
        {icon ? <FileIcon name={icon} /> : (thumbnail ?? fallback)}
      </span>
      <span className={styles.fileInfo}>
        <span className={styles.fileName} title={name}>
          <span>{suffix ? name.slice(0, dot) : name}</span>
          {suffix && <span>{suffix}</span>}
        </span>
        <small>{hint || fileSize(size)}</small>
      </span>
    </>
  );
}

function LocalImage({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState<File>();
  const type = attachmentType(file);
  const preview = canPreviewImage(type) && broken !== file;
  useEffect(() => {
    const img = ref.current;
    if (!img || !preview) return;
    const url = URL.createObjectURL(file.slice(0, file.size, type));
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, preview, type]);
  return preview ? (
    <img ref={ref} alt="" onError={() => setBroken(file)} />
  ) : (
    <FileIcon name="img" />
  );
}

export function UploadCard({
  item,
  editable,
  remove,
}: {
  item: Upload;
  editable: boolean;
  remove: () => void;
}) {
  const { messages: m } = useIntlMessages();
  const { file, status, id } = item;
  return (
    <div className={styles.file}>
      <AttachmentDetails
        name={file.name}
        size={file.size}
        poster={item.poster}
        thumbnail={isImageAttachment(file) ? <LocalImage file={file} /> : undefined}
      />
      {status === 'uploading' ? (
        <span className={styles.fileSpinner} role="status" aria-label={m.supportChatUploading} />
      ) : status === 'failed' ? (
        <ExclamationCircleFilledSVG
          className={styles.fileError}
          aria-label={m.supportChatUploadError}
          width={16}
          height={16}
        />
      ) : id ? (
        <CheckCircleFilledSVG
          className={styles.fileSuccess}
          aria-label={m.supportChatUploaded}
          width={16}
          height={16}
        />
      ) : null}
      {editable && (
        <button
          className={styles.fileRemove}
          aria-label={m.supportChatRemove}
          type="button"
          onClick={remove}
        >
          <CloseCircleFilledSVG width={16} height={16} aria-hidden />
        </button>
      )}
    </div>
  );
}
