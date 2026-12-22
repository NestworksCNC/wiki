import type { SVGProps } from 'react';
const SvgPlusOutlined = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="1em"
    height="1em"
    fill="none"
    viewBox="0 0 16 16"
    {...props}
  >
    <path
      fill="currentColor"
      d="M2.667 7.333a.667.667 0 1 0 0 1.334zm10.666 1.334a.667.667 0 1 0 0-1.334zm-10.666 0h10.666V7.333H2.667z"
    />
    <path
      fill="currentColor"
      d="M8.667 2.667a.667.667 0 1 0-1.334 0zM7.333 13.333a.667.667 0 1 0 1.334 0zm0-10.666v10.666h1.334V2.667z"
    />
  </svg>
);
export default SvgPlusOutlined;
