import { S3_HOST_TO_CDN_ORIGIN } from '@/constants/fileOrigins';
import { ChatError, chatJson, type Attachment, type ChatAccess } from '@/services/supportChat';
import { createRandomId } from '@/utils/createRandomId';

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const TRANSFER_BYTES_PER_SECOND = 256 * 1024;
const BINARY = 'application/octet-stream';
// 仅在浏览器没有提供具体 MIME 时推断，不作为上传白名单。
const mediaTypes = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
  ['pdf', 'application/pdf'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['mp3', 'audio/mpeg'],
  ['mp4', 'video/mp4'],
  ['zip', 'application/zip'],
  ['json', 'application/json'],
  ['txt', 'text/plain'],
  ['avif', 'image/avif'],
  ['bmp', 'image/bmp'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
  ['tif', 'image/tiff'],
  ['tiff', 'image/tiff'],
  ['ico', 'image/x-icon'],
  ['jfif', 'image/jpeg'],
]);

// 文件选择、签名和 PUT 共用类型。系统未识别的扩展名和无后缀文件按二进制上传。
export function attachmentType({ name, type: rawType = '' }: { name: string; type?: string }) {
  const type = rawType.trim().toLowerCase();
  if (type && type !== BINARY && type.length <= 128 && !/[\r\n]/.test(type)) return type;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? mediaTypes.get(name.slice(dot + 1).toLowerCase()) ?? BINARY : BINARY;
}

// 部分系统把 CAD 图纸和 TAP 刀路标为 image/*，这些工程文件仍按普通文件发送。
export function isImageAttachment(file: File) {
  const type = attachmentType(file);
  return (
    type.startsWith('image/') &&
    !/\.(dxf|dwg|dwt|dwf|nc|tap|gcode)$/i.test(file.name) &&
    !/^image\/(vnd\.|x-)?(dxf|dwg)$/.test(type)
  );
}

export function isVideoAttachment(name: string) {
  return /\.(mp4|mov|webm|live|avi|mkv|m4v|flv|wmv|mpeg|mpg|3gp|ogv)$/i.test(name);
}

// 任意附件都可以下载。只有可预览的位图允许以内联图片显示。
export function canPreviewImage(type: string) {
  return /^image\/(png|jpeg|jpg|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon)$/i.test(type);
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + 'B';
  return bytes >= 1048576
    ? Number((bytes / 1048576).toFixed(1)) + 'MB'
    : Math.ceil(bytes / 1024) + 'KB';
}

export function selectionError(files: File[]) {
  if (files.length > 3 || (files.length > 1 && !files.every(isImageAttachment)))
    return 'supportChatFileLimit';
  for (const { name, size } of files) {
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_BYTES) return 'supportChatFileSize';
    if (
      !name ||
      name === '.' ||
      name === '..' ||
      name !== name.trim() ||
      /[\\/\p{C}]|[^\S ]/u.test(name) ||
      new TextEncoder().encode(name).length > 255
    )
      return 'supportChatFileName';
  }
}

interface Link {
  id: string;
  url: string;
  expires_at: string;
  required_headers?: Record<string, string>;
}
export function storagePath(link: Link) {
  const url = new URL(link.url);
  if (
    !link.id ||
    !(Date.parse(link.expires_at) > Date.now()) ||
    url.protocol !== 'https:' ||
    url.port ||
    !Object.prototype.hasOwnProperty.call(S3_HOST_TO_CDN_ORIGIN, url.hostname) ||
    url.username ||
    url.password ||
    url.hash ||
    url.href !== link.url ||
    !url.pathname.startsWith('/support/') ||
    !url.search
  )
    throw new ChatError(502);
  return '/storage' + url.pathname + url.search;
}
async function transfer(link: Link, signal: AbortSignal, size: number, file?: File) {
  const headers = link.required_headers;
  if (
    file &&
    (!headers ||
      Object.keys(headers).length !== 2 ||
      headers['Content-Type'] !== attachmentType(file) ||
      headers['If-None-Match'] !== '*')
  )
    throw new ChatError(502);
  // 给大文件预留传输时间，小文件仍按两分钟超时。
  const timeout = Math.max(120000, Math.ceil((size / TRANSFER_BYTES_PER_SECOND) * 1000));
  const res = await fetch(storagePath(link), {
    method: file ? 'PUT' : 'GET',
    headers: file ? headers : undefined,
    body: file,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  });
  if (!res.ok) throw new ChatError(res.status);
  return res;
}

export async function download(
  access: ChatAccess,
  item: Pick<Attachment, 'id' | 'kind' | 'size_bytes'>,
  signal: AbortSignal,
) {
  const { attachments } = await chatJson<{ attachments: Link[] }>(
    'attachments/downloads',
    access,
    { attachment_ids: [item.id] },
    signal,
  );
  if (attachments.length !== 1 || attachments[0].id !== item.id) throw new ChatError(502);
  const blob = await (await transfer(attachments[0], signal, item.size_bytes)).blob();
  if (blob.size !== item.size_bytes) throw new ChatError(502);
  return item.kind === 'image' && canPreviewImage(blob.type)
    ? blob
    : blob.slice(0, blob.size, BINARY);
}

export function prepareUpload(file: File) {
  const kind = isImageAttachment(file) ? 'image' : 'file';
  const spec = {
    kind,
    filename: file.name,
    content_type: attachmentType(file),
    size_bytes: file.size,
  };
  let requestId = createRandomId();
  let reserved: string | undefined;
  async function complete(access: ChatAccess, signal: AbortSignal) {
    const { attachments } = await chatJson<{
      attachments: (Attachment & { status: string })[];
    }>('attachments/complete', access, { attachment_ids: [reserved] }, signal);
    const item = attachments[0];
    if (
      !item ||
      item.id !== reserved ||
      item.kind !== kind ||
      item.status !== 'uploaded' ||
      !(Date.parse(item.expires_at) > Date.now())
    )
      throw new ChatError(502);
    return item.id;
  }
  // PUT 或完成回执丢失时先核实已有对象，只有服务端确认未完成才重新申请。
  return async (access: ChatAccess, signal: AbortSignal) => {
    if (reserved) {
      try {
        return await complete(access, signal);
      } catch (e) {
        if (!(e instanceof ChatError) || e.status !== 409) throw e;
        requestId = createRandomId();
        reserved = undefined;
      }
    }
    const { attachments } = await chatJson<{ attachments: Link[] }>(
      'attachments/uploads',
      access,
      { request_id: requestId, files: [spec] },
      signal,
    );
    const link = attachments[0];
    if (attachments.length !== 1 || !link.id) throw new ChatError(502);
    reserved = link.id;
    await transfer(link, signal, file.size, file);
    return complete(access, signal);
  };
}
