import type { SVGProps } from 'react';
const SvgCloseCircleFilled = (props: SVGProps<SVGSVGElement>) => (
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
      d="M5.529 5.529a.667.667 0 0 0 0 .942L7.057 8 5.53 9.529a.667.667 0 1 0 .942.942L8 8.943l1.529 1.528a.667.667 0 0 0 .942-.942L8.943 8l1.528-1.529a.667.667 0 0 0-.942-.942L8 7.057 6.471 5.53a.667.667 0 0 0-.942 0"
    />
  </svg>
);
export default SvgCloseCircleFilled;
