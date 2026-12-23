const TEST_S3_HOST = 'nestworks-cnc-web-community-files.s3.amazonaws.com';
const TEST_S3_HOST_E1 = 'nestworks-cnc-web-community-files.s3.us-east-1.amazonaws.com';
const PROD_S3_HOST = 'worksbase-prod-files-community.s3.amazonaws.com';
const PROD_S3_HOST_E1 = 'worksbase-prod-files-community.s3.us-east-1.amazonaws.com';

const TEST_CDN_HOST = 'test-files.worksbase.com';
const PROD_CDN_HOST = 'files.worksbase.com';

const TEST_CDN_ORIGIN = `https://${TEST_CDN_HOST}`;
const PROD_CDN_ORIGIN = `https://${PROD_CDN_HOST}`;

/** 正式环境文件 CDN origin（如邮件模板、对外静态资源） */
export const PROD_FILE_CDN_ORIGIN = PROD_CDN_ORIGIN;

/** S3 虚拟主机 → 对应环境 CDN origin */
export const S3_HOST_TO_CDN_ORIGIN: Readonly<Record<string, string>> = {
  [TEST_S3_HOST]: TEST_CDN_ORIGIN,
  [TEST_S3_HOST_E1]: TEST_CDN_ORIGIN,
  [PROD_S3_HOST]: PROD_CDN_ORIGIN,
  [PROD_S3_HOST_E1]: PROD_CDN_ORIGIN,
};
