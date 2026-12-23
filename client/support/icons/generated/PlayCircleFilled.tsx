import type { SVGProps } from 'react';
const SvgPlayCircleFilled = (props: SVGProps<SVGSVGElement>) => (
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
      d="M6 9.732a1 1 0 0 0 1.5.866l3-1.732a1 1 0 0 0 0-1.732l-3-1.732a1 1 0 0 0-1.5.866z"
    />
  </svg>
);
export default SvgPlayCircleFilled;
