import type { SVGProps } from 'react';
const SvgCheckCircleFilled = (props: SVGProps<SVGSVGElement>) => (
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
      fillRule="evenodd"
      d="M8 1.333a6.667 6.667 0 1 0 0 13.334A6.667 6.667 0 0 0 8 1.333"
    />
    <path
      fill="#FFF"
      fillRule="evenodd"
      d="M11.427 5.155a.667.667 0 0 1 .085.938l-3.333 4a.667.667 0 0 1-.96.067l-2-1.818a.667.667 0 1 1 .896-.987L7.6 8.705l2.888-3.465a.667.667 0 0 1 .939-.085"
    />
  </svg>
);
export default SvgCheckCircleFilled;
